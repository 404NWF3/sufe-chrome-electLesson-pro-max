(function initSearch(global) {
  // 课程搜索区（嵌入抢课台面板）。每次搜索强制重新请求 data.action 拿最新课程，
  // 按关键词本地过滤后渲染列表；每条结果可一键加入选课队列（含时间冲突检测，
  // 行为与 inject_buttons 一致）。数据层复用 MYRatingEamsApi.fetchAllLessons(true)。

  var WD_TEXT = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"];

  var els = {};
  var mounted = false;
  var icon = global.MYRatingIcons.icon;

  function mount(container) {
    if (mounted) return;
    mounted = true;

    var bar = document.createElement("div");
    bar.className = "myrating-search-bar";
    bar.innerHTML =
      '<label class="myrating-search-field">' + icon("search") +
      '<input type="search" class="myrating-search-input" aria-label="课程名、教师或课程代码" placeholder="课程名、教师或课程代码" /></label>' +
      '<button type="button" class="myrating-search-btn myrating-primary">查询</button>';

    els.input = bar.querySelector("input");
    els.btn = bar.querySelector("button");
    els.btn.addEventListener("click", function () { doSearch(els.input.value); });
    els.input.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      e.stopPropagation();
      doSearch(els.input.value);
    });

    els.status = document.createElement("div");
    els.status.className = "myrating-search-status";
    els.status.setAttribute("role", "status");
    els.list = document.createElement("ul");
    els.list.className = "myrating-search-list";
    els.list.setAttribute("aria-label", "查询结果");
    container.append(bar, els.status, els.list);
    renderEmpty("查找本轮课程", "直接按回车可查看全部课程");

    // Preserve scroll position and keyboard focus when only the queue changes.
    global.MYRatingQueue.onChange(function () {
      els.list.querySelectorAll(".myrating-search-add").forEach(reflectAddState);
    });
  }

  function doSearch(keyword) {
    if (els.btn.disabled) return;
    var kw = String(keyword || "").trim().toLowerCase();
    var Api = global.MYRatingEamsApi;
    if (!Api || !Api.fetchAllLessons) {
      setStatus("课程查询模块未加载，请刷新页面。", "error");
      return;
    }

    setLoading(true);
    setStatus("正在查询课程…");
    els.list.replaceChildren();
    Api.fetchAllLessons(true).then(function (cache) {
      var lessons = cache.lessons || [];
      var filtered = kw ? lessons.filter(function (l) { return matchLesson(l, kw); }) : lessons;
      render(filtered);
      setStatus(kw ? "找到 " + filtered.length + " 门课程" : "全部课程 · " + lessons.length + " 门");
    }).catch(function (err) {
      renderEmpty("暂时无法查课", "请确认已登录并进入选课轮次后重试");
      setStatus("查询失败：" + err.message, "error");
    }).finally(function () { setLoading(false); });
  }

  // 匹配字段：课程名 + 教师 + 课程代码（用户确认）。
  function matchLesson(lesson, kw) {
    var name = String(lesson.name || "").toLowerCase();
    var teachers = String(lesson.teachers || "").toLowerCase();
    var code = String(lesson.code || "").toLowerCase();
    return name.indexOf(kw) !== -1 || teachers.indexOf(kw) !== -1 || code.indexOf(kw) !== -1;
  }

  function render(lessons) {
    if (!lessons.length) {
      renderEmpty("没有找到匹配的课程", "试试更短的课名、教师姓名或课程代码");
      return;
    }
    var rows = document.createDocumentFragment();
    lessons.forEach(function (l) { rows.appendChild(renderRow(l)); });
    els.list.replaceChildren(rows);
    els.list.scrollTop = 0;
  }

  function renderEmpty(title, hint) {
    var li = document.createElement("li");
    li.className = "myrating-search-empty";
    li.innerHTML = icon("search") + "<strong></strong><span></span>";
    li.querySelector("strong").textContent = title;
    li.querySelector("span").textContent = hint;
    els.list.replaceChildren(li);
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
    name.title = name.textContent;
    line1.appendChild(name);
    if (lesson.credits != null) {
      var cred = document.createElement("span");
      cred.className = "myrating-search-cred";
      cred.textContent = lesson.credits + " 学分";
      line1.appendChild(cred);
    }
    main.appendChild(line1);

    var line2 = document.createElement("div");
    line2.className = "myrating-search-line2";
    var sub = [lesson.teachers, lesson.type, lesson.code].filter(Boolean).join(" · ");
    line2.title = line2.textContent = sub;
    main.appendChild(line2);

    var line3 = document.createElement("div");
    line3.className = "myrating-search-line3";
    line3.title = line3.textContent = formatSchedules(lesson.schedules);
    main.appendChild(line3);

    var add = document.createElement("button");
    add.type = "button";
    add.className = "myrating-search-add";
    add.dataset.lessonId = lesson.id;
    add.dataset.courseName = lesson.name || lesson.id;
    reflectAddState(add);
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
        if (D) D.showConflict(lesson.name || lesson.id, conflict);
        return;
      }
    }

    Q.add({ electId: lesson.id, electName: lesson.name, type: "elect" });
    if (D) D.toast("已加入选课队列：" + (lesson.name || lesson.id), "success");
  }

  function reflectAddState(btn) {
    var added = global.MYRatingQueue.has(btn.dataset.lessonId);
    if (btn.getAttribute("aria-pressed") === String(added)) return;
    btn.setAttribute("aria-pressed", String(added));
    btn.innerHTML = added ? icon("check") + "已加入" : icon("plus") + "加入";
    btn.title = (added ? "从队列移除" : "加入选课队列") + " · " + btn.dataset.courseName;
    btn.setAttribute("aria-label", btn.title);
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

  function setLoading(on) {
    if (!els.btn) return;
    els.btn.disabled = !!on;
    els.list.setAttribute("aria-busy", String(on));
    els.btn.textContent = on ? "查询中" : "查询";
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
