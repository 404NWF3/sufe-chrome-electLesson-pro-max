(function initEamsApi(global) {
  // eams 选课接口封装（移植自 SUFE-elect-lesson-UI/main.py，作为悬浮窗与换课的核心层）。
  // 全部为同源带 Cookie 请求（见 session.getText），无需用户粘贴 Cookie。
  //
  // 关键能力：拉取 data.action 的全部课程（含已选），用「课程名+节次」反查
  // 要退课程的 lessonId —— 这是换课全自动的前提。

  var BASE = "https://eams.sufe.edu.cn/eams";
  var lessonCache = null; // { lessons, byId, profileId }

  function api(name) {
    return BASE + "/stdElectCourse!" + name + ".action";
  }

  // 解析响应里的 var lessonJSONs = [...]; —— JS 字面量，需转成合法 JSON。
  // 相比 main.py 的「先替换单引号再给所有 key 加引号」，这里只给紧跟 { 或 , 的
  // 裸 key 加引号，避免误伤字符串内的冒号（如 "11:00"）。
  function parseLessonJSONs(text) {
    var match = text.match(/var\s+lessonJSONs\s*=\s*(\[[\s\S]*?\]);/);
    if (!match) {
      throw new Error("未找到课程数据 lessonJSONs（Cookie 失效或 profileId 错误？）");
    }
    var jsonStr = match[1];
    // 单引号字符串 → 双引号字符串
    jsonStr = jsonStr.replace(/'((?:[^'\\]|\\.)*)'/g, function (_, c) {
      return '"' + c.replace(/"/g, '\\"') + '"';
    });
    // 紧跟 { 或 , 的裸 key 加引号：{id: → {"id":
    jsonStr = jsonStr.replace(/([{,]\s*)([A-Za-z_$][\w$]*)\s*:/g, '$1"$2":');
    return JSON.parse(jsonStr);
  }

  function normalizeLesson(lesson) {
    var arrange = lesson.arrangeInfo || [];
    var schedules = [];
    for (var i = 0; i < arrange.length; i += 1) {
      var a = arrange[i];
      schedules.push({
        weekday: toInt(a.weekDay),
        startUnit: toInt(a.startUnit),
        endUnit: toInt(a.endUnit),
        rooms: a.rooms || ""
      });
    }
    return {
      id: String(lesson.id == null ? "" : lesson.id),
      name: lesson.name || "",
      teachers: lesson.teachers || "",
      credits: lesson.credits,
      type: lesson.courseTypeName || "",
      schedules: schedules
    };
  }

  function toInt(v) {
    var n = parseInt(v, 10);
    return isNaN(n) ? null : n;
  }

  function buildIndex(lessons) {
    var byId = {};
    lessons.forEach(function (l) { byId[l.id] = l; });
    return byId;
  }

  // 拉取并缓存全部课程。force=true 时强制刷新。
  function fetchAllLessons(force) {
    var session = global.MYRatingSession;
    if (!session) return Promise.reject(new Error("session 模块缺失"));

    var profileId = session.getProfileId();
    if (!profileId) return Promise.reject(new Error("未能获取 profileId（请在选课轮次页面打开）"));

    if (!force && lessonCache && lessonCache.profileId === profileId) {
      return Promise.resolve(lessonCache);
    }

    var url = api("data") + "?profileId=" + encodeURIComponent(profileId);
    return session.getText(url).then(function (text) {
      var raw = parseLessonJSONs(text);
      var lessons = raw.map(normalizeLesson);
      lessonCache = { lessons: lessons, byId: buildIndex(lessons), profileId: profileId };
      return lessonCache;
    });
  }

  // 课表占用 (weekday, unit) 是否落在某 schedule 段内。
  function scheduleCoversSlot(schedule, weekday, unit) {
    if (schedule.weekday !== weekday) return false;
    if (schedule.startUnit == null || schedule.endUnit == null) return false;
    return unit >= schedule.startUnit && unit <= schedule.endUnit;
  }

  // 去掉课程名尾部的类别括注，如「货币银行学（选修）」→「货币银行学」。
  function stripCategory(name) {
    return String(name || "").replace(/[（(][^（）()]*[)）]\s*$/, "").trim();
  }

  function nameMatches(lessonName, cellName) {
    var a = stripCategory(lessonName);
    var b = stripCategory(cellName);
    if (!a || !b) return false;
    return a === b || a.indexOf(b) !== -1 || b.indexOf(a) !== -1;
  }

  // 用「课程名 + 节次」反查要退的已选课程 lessonId。
  // 节次决定唯一性（已选课在该格子只有一门），课名用于在同格多课时消歧。
  function findLessonBySlot(cellName, weekday, unit, lessons) {
    var bySlot = [];
    lessons.forEach(function (l) {
      for (var i = 0; i < l.schedules.length; i += 1) {
        if (scheduleCoversSlot(l.schedules[i], weekday, unit)) {
          bySlot.push(l);
          break;
        }
      }
    });
    if (bySlot.length === 0) return null;

    var named = bySlot.filter(function (l) { return nameMatches(l.name, cellName); });
    if (named.length === 1) return named[0];
    if (named.length > 1) return named[0]; // 同名同格多 section：取第一门（已尽力）
    if (bySlot.length === 1) return bySlot[0];
    return null; // 该格多门候选且名字都对不上 → 无法确定，交回调用方降级
  }

  // 针对一组冲突命中（来自 schedule.findConflicts 的 hits），返回要退的课程集合。
  // 返回 [{ id, name }]（去重）。需先 fetchAllLessons。
  function resolveWithdrawTargets(hits) {
    return fetchAllLessons(false).then(function (cache) {
      var seen = {};
      var result = [];
      (hits || []).forEach(function (h) {
        var lesson = findLessonBySlot(h.name, h.weekday, h.unit, cache.lessons);
        if (lesson && !seen[lesson.id]) {
          seen[lesson.id] = true;
          result.push({ id: lesson.id, name: lesson.name });
        }
      });
      return result;
    });
  }

  // 选/退课：electLessonIds / withdrawLessonIds 可为逗号分隔多个。
  function batchOperator(electLessonIds, withdrawLessonIds) {
    var session = global.MYRatingSession;
    var profileId = session.getProfileId();
    var now = Date.now();
    var url = api("batchOperator") +
      "?profileId=" + encodeURIComponent(profileId) +
      "&electLessonIds=" + encodeURIComponent(electLessonIds || "") +
      "&withdrawLessonIds=" + encodeURIComponent(withdrawLessonIds || "") +
      "&v=" + now + "&_=" + now;
    return session.getText(url);
  }

  // 各课限额 { lessonId: {sc, lc} }（sc=已选, lc=上限）。
  function queryStdCount() {
    var session = global.MYRatingSession;
    var profileId = session.getProfileId();
    var url = api("queryStdCount") + "?profileId=" + encodeURIComponent(profileId);
    return session.getText(url).then(function (text) {
      var m = text.match(/=\s*(\{[\s\S]*\})/);
      if (!m) return {};
      var obj = m[1]
        .replace(/(\W)(sc|lc)\s*:/g, '$1"$2":')
        .replace(/'/g, '"');
      var data = JSON.parse(obj);
      var out = {};
      Object.keys(data).forEach(function (k) {
        out[k] = { sc: data[k].sc, lc: data[k].lc };
      });
      return out;
    });
  }

  global.MYRatingEamsApi = {
    parseLessonJSONs: parseLessonJSONs,
    normalizeLesson: normalizeLesson,
    fetchAllLessons: fetchAllLessons,
    findLessonBySlot: findLessonBySlot,
    resolveWithdrawTargets: resolveWithdrawTargets,
    batchOperator: batchOperator,
    queryStdCount: queryStdCount,
    stripCategory: stripCategory,
    _clearCache: function () { lessonCache = null; }
  };
})(window);
