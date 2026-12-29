(function initEamsApi(global) {
  // eams 选课接口封装（移植自 SUFE-elect-lesson-UI/main.py，作为悬浮窗与换课的核心层）。
  // 全部为同源带 Cookie 请求（见 session.getText），无需用户粘贴 Cookie。

  var BASE = "https://eams.sufe.edu.cn/eams";
  var lessonCache = null; // { lessons, byId, profileId }

  function api(name) {
    return BASE + "/stdElectCourse!" + name + ".action";
  }

  // 解析响应里的 var lessonJSONs = [...]; —— 页面 CSP 禁止 unsafe-eval，不能用
  // new Function/eval；正则把单引号/裸 key 转 JSON 又会被字符串内的 " { , : 等字符误伤
  // （实测 'An Introduction to \"The Analects\"' 这类嵌套引号会让 JSON.parse 在
  // position 29164 报错）。这里用自写的状态机 tokenizer 逐字符扫描 JS 字面量，
  // 正确处理单/双引号字符串与转义，直接产出原生对象，既不触发 CSP 又不惧特殊字符。
  function parseLessonJSONs(text) {
    var match = text.match(/var\s+lessonJSONs\s*=\s*(\[[\s\S]*?\])\s*;/);
    if (!match) {
      throw new Error("未找到课程数据 lessonJSONs（Cookie 失效或 profileId 错误？）");
    }
    return parseJsLiteral(match[1]);
  }

  // JS 字面量 tokenizer：支持对象/数组/字符串(单/双引号+转义)/数字/bool/null。
  function parseJsLiteral(s) {
    var i = 0, n = s.length;

    function err(msg) {
      throw new Error("课程数据解析失败：" + msg + " @pos " + i +
        " near: " + s.substr(Math.max(0, i - 20), 40));
    }
    function skipWs() { while (i < n && /\s/.test(s[i])) i += 1; }
    function parseValue() {
      skipWs();
      var c = s[i];
      if (c === "{") return parseObj();
      if (c === "[") return parseArr();
      if (c === '"' || c === "'") return parseStr(c);
      if (c === "t" || c === "f") return parseBool();
      if (c === "n") return parseNull();
      if (c === "-" || c === "+" || (c >= "0" && c <= "9")) return parseNum();
      err("Unexpected char '" + c + "'");
    }
    function parseArr() {
      i += 1; var arr = []; skipWs();
      if (s[i] === "]") { i += 1; return arr; }
      while (true) {
        arr.push(parseValue());
        skipWs();
        if (s[i] === ",") { i += 1; continue; }
        if (s[i] === "]") { i += 1; return arr; }
        err("expected , or ]");
      }
    }
    function parseObj() {
      i += 1; var obj = {}; skipWs();
      if (s[i] === "}") { i += 1; return obj; }
      while (true) {
        skipWs();
        var key;
        if (s[i] === '"' || s[i] === "'") key = parseStr(s[i]);
        else { key = ""; while (i < n && /[A-Za-z0-9_$]/.test(s[i])) key += s[i++]; }
        skipWs();
        if (s[i] !== ":") err("expected : after key '" + key + "'");
        i += 1;
        obj[key] = parseValue();
        skipWs();
        if (s[i] === ",") { i += 1; continue; }
        if (s[i] === "}") { i += 1; return obj; }
        err("expected , or }");
      }
    }
    function parseStr(quote) {
      i += 1; var out = "";
      while (i < n) {
        var c = s[i++];
        if (c === quote) return out;
        if (c === "\\") {
          var next = s[i++];
          if (next === "n") out += "\n";
          else if (next === "t") out += "\t";
          else if (next === "r") out += "\r";
          else if (next === "\\") out += "\\";
          else if (next === "'") out += "'";
          else if (next === '"') out += '"';
          else if (next === "/") out += "/";
          else if (next === "u") {
            out += String.fromCharCode(parseInt(s.substr(i, 4), 16));
            i += 4;
          } else out += next;
        } else out += c;
      }
      err("unterminated string");
    }
    function parseBool() {
      if (s.substr(i, 4) === "true") { i += 4; return true; }
      if (s.substr(i, 5) === "false") { i += 5; return false; }
      err("bad bool");
    }
    function parseNull() {
      if (s.substr(i, 4) === "null") { i += 4; return null; }
      err("bad null");
    }
    function parseNum() {
      var start = i;
      if (s[i] === "-" || s[i] === "+") i += 1;
      while (i < n && /[\d.eE+\-]/.test(s[i])) i += 1;
      return Number(s.substring(start, i));
    }

    return parseValue();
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
      no: lesson.no || "",
      code: lesson.code || "",
      name: lesson.name || "",
      teachers: lesson.teachers || "",
      credits: lesson.credits,
      type: lesson.courseTypeName || "",
      campusName: lesson.campusName || "",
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
    return session.getText(url, 15000).then(function (text) {
      var raw = parseLessonJSONs(text);
      var lessons = raw.map(normalizeLesson);
      lessonCache = { lessons: lessons, byId: buildIndex(lessons), profileId: profileId };
      return lessonCache;
    });
  }

  // 查课与换课共用检索条件。只有 lesson.id 可以用来提交选退请求。
  function matchLesson(lesson, keyword) {
    return [lesson.id, lesson.name, lesson.teachers, lesson.code, lesson.no].some(function (v) {
      return String(v || "").toLowerCase().indexOf(keyword) !== -1;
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
    // 超时只表示浏览器未拿到最终结果，换课由执行器转为人工核对。
    return session.getText(url, withdrawLessonIds ? 15000 : undefined);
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
    matchLesson: matchLesson,
    batchOperator: batchOperator,
    queryStdCount: queryStdCount,
    _clearCache: function () { lessonCache = null; }
  };
})(window);
