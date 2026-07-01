(function initSearch(global) {
  // 课程搜索区（嵌入抢课台面板）。每次搜索强制重新请求 data.action 拿最新课程，
  // 按关键词本地过滤后渲染列表；每条结果可一键加入选课队列（含时间冲突检测，
  // 行为与 inject_buttons 一致）。数据层复用 MYRatingEamsApi.fetchAllLessons(true)。

  var WD_TEXT = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"];

  var els = {};
  var mounted = false;
  var lastResults = [];

  function mount(container) {
    if (mounted) return;
    mounted = true;

    var bar = document.createElement("div");
    bar.className = "myrating-search-bar";
    bar.innerHTML =
      '<input type="text" class="myrating-search-input" placeholder="课程名 / 教师 / 课程代码" />' +
      '<button type="button" class="myrating-search-btn">搜索</button>';

    var input = bar.querySelector(".myrating-search-input");
    var btn = bar.querySelector(".myrating-search-btn");
    btn.addEventListener("click", function () { doSearch(input.value); });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); doSearch(input.value); }
    });

    var status = document.createElement("div");
    status.className = "myrating-search-status";

    var list = document.createElement("ul");
    list.className = "myrating-search-list";

    container.appendChild(bar);
    container.appendChild(status);
    container.appendChild(list);

    els.input = input;
    els.btn = btn;
    els.status = status;
    els.list = list;

    setStatus("输入关键词后回车或点「搜索」即可查询。");
    renderEmpty();

    // 队列变化时刷新结果行的「已加入」状态（从别处移除/加入也能同步）。
    if (global.MYRatingQueue && global.MYRatingQueue.onChange) {
      global.MYRatingQueue.onChange(function () {
        if (lastResults.length) render(lastResults);
      });
    }
  }

  // 每次搜索都强制刷新 data.action（force=true），保证课程/余量为最新。
  function doSearch(keyword) {
    var kw = String(keyword || "").trim().toLowerCase();
    var Api = global.MYRatingEamsApi;
    if (!Api || !Api.fetchAllLessons) {
      setStatus("接口模块缺失，无法搜索。", "error");
      return;
    }

    setLoading(true);
    setStatus("正在刷新课程数据…");
    Api.fetchAllLessons(true).then(function (cache) {
      setLoading(false);
      var lessons = cache.lessons || [];
      var filtered = kw ? lessons.filter(function (l) { return matchLesson(l, kw); }) : lessons;
      lastResults = filtered;
      render(filtered);
      setStatus("已加载 " + lessons.length + " 门课程" +
        (kw ? "，匹配 " + filtered.length + " 门" : "") + "。");
    }).catch(function (err) {
      setLoading(false);
      lastResults = [];
      renderEmpty();
      setStatus("搜索失败：" + err.message, "error");
    });
  }

  // 匹配字段：课程名 + 教师 + 课程代码（用户确认）。
  function matchLesson(lesson, kw) {
    var name = String(lesson.name || "").toLowerCase();
    var teachers = String(lesson.teachers || "").toLowerCase();
    var code = String(lesson.code || "").toLowerCase();
    return name.indexOf(kw) !== -1 || teachers.indexOf(kw) !== -1 || code.indexOf(kw) !== -1;
  }

  function render(lessons) {
    els.list.innerHTML = "";
    if (!lessons.length) { renderEmpty(); return; }
    lessons.forEach(function (l) { els.list.appendChild(renderRow(l)); });
  }

  function renderEmpty() {
    els.list.innerHTML = "";
    var li = document.createElement("li");
    li.className = "myrating-search-empty";
    li.textContent = "暂无结果";
    els.list.appendChild(li);
  }

  function renderRow(lesson) {
    var li = document.createElement("li");
    li.className = "myrating-search-row";

    var main = document.createElement("div");
    main.className = "myrating-search-main";

    var line1 = document.createElement("div");
    line1.className = "myrating-search-line1";
    var name = document.createElement("span");
    name.className = "myrating-search-name";
    name.textContent = lesson.name || lesson.id;
    line1.appendChild(name);
    if (lesson.credits != null) {
      var cred = document.createElement("span");
      cred.className = "myrating-search-cred";
      cred.textContent = lesson.credits + "学分";
      line1.appendChild(cred);
    }
    main.appendChild(line1);

    var line2 = document.createElement("div");
    line2.className = "myrating-search-line2";
    var sub = [lesson.teachers, lesson.type].filter(Boolean).join(" · ");
    line2.textContent = sub;
    main.appendChild(line2);

    var line3 = document.createElement("div");
    line3.className = "myrating-search-line3 myrating-mono";
    line3.textContent = formatSchedules(lesson.schedules);
    main.appendChild(line3);

    var add = document.createElement("button");
    add.type = "button";
    add.className = "myrating-search-add";
    reflectAddState(add, lesson);
    add.addEventListener("click", function () { onAdd(lesson); });

    li.appendChild(main);
    li.appendChild(add);
    return li;
  }

  // 加入队列；已存在则移除。加入前做时间冲突检测，与课程列表按钮行为一致。
  function onAdd(lesson) {
    var Q = global.MYRatingQueue;
    var D = global.MYRatingDialog;
    if (!Q) return;

    if (Q.has(lesson.id)) {
      Q.remove(lesson.id);
      if (D) D.toast("已从队列移除：" + (lesson.name || lesson.id), "info");
      return;
    }

    var S = global.MYRatingSchedule;
    if (S && S.getOccupiedSlots && S.findConflicts) {
      var slots = expandSchedules(lesson.schedules);
      var occupied = S.getOccupiedSlots(document);
      var conflict = S.findConflicts(slots, occupied);
      if (conflict.hasConflict) {
        if (D) {
          D.confirm({
            title: "时间冲突，无法加入",
            message: "「" + (lesson.name || lesson.id) + "」与课表上已选课程时间冲突，已禁止加入选课队列。\n" +
              "冲突课程：" + conflict.conflictNames.join("、") + "\n" +
              "冲突节次：" + describeHits(conflict.hits),
            buttons: [{ text: "知道了", value: null, variant: "primary" }]
          });
        }
        return;
      }
    }

    Q.add({ electId: lesson.id, electName: lesson.name, type: "elect" });
    if (D) D.toast("已加入选课队列：" + (lesson.name || lesson.id), "success");
  }

  function reflectAddState(btn, lesson) {
    var inQueue = global.MYRatingQueue && global.MYRatingQueue.has(lesson.id);
    if (inQueue) {
      btn.classList.add("myrating-search-added");
      btn.textContent = "✓";
      btn.title = "已在队列（点击移除）";
    } else {
      btn.classList.remove("myrating-search-added");
      btn.textContent = "+";
      btn.title = "加入选课队列";
    }
  }

  // 把 {weekday, startUnit, endUnit} 展开成 findConflicts 需要的 [{weekday, unit}]。
  function expandSchedules(schedules) {
    var slots = [];
    (schedules || []).forEach(function (s) {
      if (s.weekday == null || s.startUnit == null || s.endUnit == null) return;
      for (var u = s.startUnit; u <= s.endUnit; u += 1) {
        slots.push({ weekday: s.weekday, unit: u });
      }
    });
    return slots;
  }

  function formatSchedules(schedules) {
    if (!schedules || !schedules.length) return "时间未排";
    return schedules.map(function (s) {
      var wd = WD_TEXT[s.weekday] || ("周" + s.weekday);
      var unit = s.startUnit === s.endUnit
        ? (s.startUnit + "节")
        : (s.startUnit + "-" + s.endUnit + "节");
      var room = s.rooms ? (" " + s.rooms) : "";
      return wd + " " + unit + room;
    }).join("；");
  }

  function describeHits(hits) {
    return hits.map(function (h) {
      return (WD_TEXT[h.weekday] || ("周" + h.weekday)) + "第" + h.unit + "节";
    }).join("、");
  }

  function setLoading(on) {
    if (!els.btn) return;
    els.btn.disabled = !!on;
    els.btn.textContent = on ? "搜索中…" : "搜索";
  }

  function setStatus(msg, kind) {
    if (!els.status) return;
    els.status.textContent = msg || "";
    els.status.className = "myrating-search-status" + (kind ? " myrating-search-status-" + kind : "");
  }

  function focusInput() {
    if (els.input) els.input.focus();
  }

  global.MYRatingSearch = {
    mount: mount,
    focusInput: focusInput
  };
})(window);
