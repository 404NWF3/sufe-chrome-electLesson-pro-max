(function initInjectButtons(global) {
  var icon = global.MYRatingIcons.icon;
  var queueBound = false;
  var tooltip;
  var tooltipTarget;

  function injectCourseButtons(root) {
    if (!global.MYRatingCourseExtract || !global.MYRatingQueue) return;
    if (!queueBound) {
      queueBound = true;
      global.MYRatingQueue.onChange(function () { refreshButtons(document); });
      // 选课列表会被原站分页、筛选重建。用一次捕获监听，在行内 onclick 之前判断。
      document.addEventListener("click", onElectAction, true);
      document.addEventListener("scroll", hideTip, true);
      window.addEventListener("resize", hideTip);
      document.addEventListener("keydown", function (event) {
        if (event.key === "Escape") hideTip();
      });
    }

    if (tooltipTarget && !tooltipTarget.isConnected) hideTip();
    decorateFilters(root);
    var occupied = global.MYRatingSchedule.getOccupiedSlots(root);
    global.MYRatingCourseExtract.extractAll(root).forEach(function (course) {
      injectCourseActions(course, root, occupied);
      injectTeacherRating(course.teacherCellEl);
    });
  }

  function onElectAction(event) {
    if (event.defaultPrevented) return;
    var course = global.MYRatingCourseExtract.getElectAction(event.target);
    if (!course) return;
    // 点击时重新读课表，避免沿用刚选课或退课之前的图标状态。
    var conflict = global.MYRatingSchedule.checkRowConflict(course.rowEl, document);
    if (!conflict.hasConflict) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    hideTip();
    openSwap(course, conflict);
  }

  function openSwap(course, conflict) {
    global.MYRatingSwap.open({ electId: course.lessonId, electName: course.courseName }, conflict);
  }

  // Keep the site's original element, event handlers, form submission and Enter shortcut.
  function decorateFilters(root) {
    var body = root.querySelector("#electableLessonList_data");
    var table = body && body.closest("table");
    if (!table) return;
    table.classList.add("myrating-lesson-grid");
    table.querySelectorAll('tr:not([id^="lesson"])').forEach(function (row) {
      if (row.closest("table") !== table) return;
      var inputs = row.querySelectorAll('input:not([type]), input[type="text"], input[type="search"], select');
      if (!inputs.length && !row.closest("thead")) return;
      if (inputs.length) row.classList.add("myrating-filter-row");
      row.querySelectorAll('button, a, input[type="button"], input[type="submit"], input[type="image"], img, [role="button"], .gridfilter').forEach(function (el) {
        var label = (el.value || el.textContent || "").replace(/\s+/g, "");
        var hint = [label, el.title, el.alt, el.getAttribute("aria-label"), el.getAttribute("src"), el.className].join(" ");
        var firstIcon = inputs.length > 1 && row.cells[0] && row.cells[0].contains(el) && el.matches('img, input[type="image"]');
        if (!firstIcon && !/查询|搜索|查找|search|query|gridfilter/i.test(hint)) return;
        if (el.matches('img, input[type="image"]') || (!label && !el.querySelector('img, input'))) {
          el.classList.add("myrating-query-icon");
          if (el.matches("img[onclick]") && !el.closest("a, button") && !el.hasAttribute("tabindex")) {
            el.tabIndex = 0;
            el.setAttribute("role", "button");
            el.addEventListener("keydown", function (event) {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              event.stopPropagation();
              el.click();
            });
          }
          if (!el.title) el.title = "查询课程";
          if (!el.getAttribute("aria-label")) el.setAttribute("aria-label", "查询课程");
        } else if (/^(查询|搜索|查找)(课程)?$/.test(label)) {
          el.classList.add("myrating-query-text");
        }
      });
    });
  }

  function injectCourseActions(course, root, occupied) {
    var link = course.nameLinkEl;
    if (!link) return;
    var cell = link.closest("td") || link.parentElement;
    var group = cell.querySelector(":scope > .myrating-course-actions");
    var key = course.lessonId + "|" + course.courseName;
    var conflict = global.MYRatingSchedule.checkRowConflict(course.rowEl, root, occupied);
    var conflictLabel = conflict.conflictNames.join("、");
    if (group && group.dataset.course === key) {
      var current = group.querySelector(".myrating-queue-btn");
      if (current && current.dataset.conflict !== conflictLabel) {
        current.dataset.conflict = conflictLabel;
        reflectState(current);
      }
      return;
    }
    if (group) group.remove();

    cell.classList.add("myrating-course-cell");
    if (!link.title || link.title === link.dataset.myratingTitle) {
      link.title = course.courseName;
      link.dataset.myratingTitle = course.courseName;
    }
    group = document.createElement("span");
    group.className = "myrating-control myrating-course-actions";
    group.dataset.course = key;
    if (course.courseName) group.appendChild(makeRatingButton([course.courseName], "课程", true));

    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "myrating-queue-btn";
    btn.dataset.lessonId = course.lessonId;
    btn.dataset.courseName = course.courseName || course.lessonId;
    btn.dataset.conflict = conflictLabel;
    reflectState(btn);
    addTip(btn);
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      hideTip();
      onClick(course, root);
    });
    group.appendChild(btn);
    cell.appendChild(group);
  }

  function injectTeacherRating(cell) {
    if (!cell) return;
    var control = cell.querySelector(":scope > .myrating-teacher-actions");
    var names = global.MYRatingNameExtract.extractTeachersFromElement(cell);
    if (!names.length) {
      if (control) control.remove();
      cell.classList.remove("myrating-teacher-cell");
      return;
    }
    if (control && control.dataset.teachers === names.join("|")) return;
    if (control) control.remove();
    cell.classList.add("myrating-teacher-cell");
    control = document.createElement("span");
    control.className = "myrating-control myrating-teacher-actions";
    control.dataset.teachers = names.join("|");
    control.appendChild(makeRatingButton(names, "教师", true));
    cell.appendChild(control);
  }

  // One affordance per cell, even when a course has several instructors.
  function makeRatingButton(names, type, compact) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "myrating-btn";
    b.innerHTML = icon("rating") + (compact ? "" : "锐评" + icon("external"));
    var multiple = names.length > 1;
    if (multiple) {
      b.setAttribute("aria-haspopup", "dialog");
      b.setAttribute("aria-expanded", "false");
    } else if (type === "教师") b.dataset.teacher = names[0];
    var label = multiple ? "选择教师查锐评 · " + names.join("、") : type + "锐评 · " + names[0];
    b.setAttribute("aria-label", label + (multiple ? "" : "（新标签页）"));
    b.dataset.tip = label;
    addTip(b);
    b.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      hideTip();
      if (multiple) chooseTeacher(b, names);
      else global.MYRatingOpen.openRating(names[0], "post");
    });
    return b;
  }

  function positionAt(el, btn, preferAbove) {
    var r = btn.getBoundingClientRect();
    var above = preferAbove ? r.top >= el.offsetHeight + 12 : r.bottom + el.offsetHeight + 12 > window.innerHeight;
    var x = r.left + (r.width - el.offsetWidth) / 2;
    var y = above ? r.top - el.offsetHeight - 6 : r.bottom + 6;
    el.style.left = Math.max(6, Math.min(x, window.innerWidth - el.offsetWidth - 6)) + "px";
    el.style.top = Math.max(6, Math.min(y, window.innerHeight - el.offsetHeight - 6)) + "px";
  }

  function chooseTeacher(btn, names) {
    var menu = document.createElement("div");
    menu.className = "myrating-teachers";
    menu.setAttribute("popover", "auto");
    menu.setAttribute("role", "dialog");
    menu.setAttribute("aria-label", "选择教师查锐评");
    menu.innerHTML = "<strong>选择教师查锐评</strong>";
    names.forEach(function (name) {
      var entry = document.createElement("button");
      entry.type = "button";
      entry.textContent = name;
      entry.insertAdjacentHTML("beforeend", icon("external"));
      entry.addEventListener("click", function () {
        menu.hidePopover();
        global.MYRatingOpen.openRating(name, "post");
      });
      menu.appendChild(entry);
    });
    document.body.appendChild(menu);
    btn.setAttribute("aria-expanded", "true");
    menu.addEventListener("toggle", function (e) {
      if (e.newState !== "closed") return;
      btn.setAttribute("aria-expanded", "false");
      document.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
      menu.remove();
    });
    function dismiss(event) {
      if (event.target !== menu && menu.matches(":popover-open")) menu.hidePopover();
    }
    document.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    menu.showPopover();
    positionAt(menu, btn, false);
    menu.querySelector("button").focus({ preventScroll: true });
  }

  // The grid clips its cells. Place hints outside the table without altering column widths.
  function addTip(btn) {
    function show() {
      if (btn.getAttribute("aria-expanded") === "true") return;
      if (!tooltip) {
        tooltip = document.createElement("div");
        tooltip.className = "myrating-tip";
        tooltip.setAttribute("aria-hidden", "true");
        document.body.appendChild(tooltip);
      }
      tooltipTarget = btn;
      tooltip.textContent = btn.dataset.tip;
      tooltip.hidden = false;
      positionAt(tooltip, btn, true);
    }
    btn.addEventListener("pointerenter", function (e) { if (e.pointerType !== "touch") show(); });
    btn.addEventListener("pointerleave", hideTip);
    btn.addEventListener("focus", function () { if (btn.matches(":focus-visible")) show(); });
    btn.addEventListener("blur", hideTip);
  }

  function hideTip() {
    if (tooltip) tooltip.hidden = true;
    tooltipTarget = null;
  }

  function reflectState(btn) {
    var added = global.MYRatingQueue.has(btn.dataset.lessonId);
    var swap = !added && !!btn.dataset.conflict;
    var action = added ? "从队列移除" : swap ? "设置换课 · 与「" + btn.dataset.conflict + "」时间冲突" : "加入选课队列";
    var tip = action + " · " + btn.dataset.courseName;
    if (btn.dataset.tip === tip) return;
    btn.classList.toggle("myrating-queue-btn-added", added);
    btn.classList.toggle("myrating-queue-btn-swap", swap);
    btn.setAttribute("aria-pressed", String(added));
    if (swap || added) btn.setAttribute("aria-haspopup", "dialog");
    else btn.removeAttribute("aria-haspopup");
    btn.innerHTML = icon(added ? "check" : swap ? "swap" : "plus");
    btn.dataset.tip = tip;
    btn.setAttribute("aria-label", btn.dataset.tip);
    if (btn === tooltipTarget) hideTip();
  }

  function onClick(course, root) {
    var Q = global.MYRatingQueue;
    var D = global.MYRatingDialog;

    if (Q.has(course.lessonId)) {
      D.confirm({
        title: "已在队列",
        message: "「" + (course.courseName || course.lessonId) + "」已经在选课队列中。是否移除？",
        buttons: [
          { text: "保留", value: null, variant: "default" },
          { text: "移除", value: "remove", variant: "danger" }
        ]
      }).then(function (v) {
        if (v === "remove") {
          D.toast(Q.remove(course.lessonId) ? "已从队列移除" : "请求正在提交，请稍后再移除。", "info");
        }
      });
      return;
    }

    var conflict = global.MYRatingSchedule.checkRowConflict(course.rowEl, root);

    if (conflict.hasConflict) {
      openSwap(course, conflict);
      return;
    }

    var task = { electId: course.lessonId, electName: course.courseName, type: "elect" };
    if (!Q.add(task)) { D.toast(Q.problem(task) || "暂时无法加入，请稍后再试。"); return; }
    D.toast("已加入选课队列：" + (course.courseName || course.lessonId), "success");
  }

  function refreshButtons(root) {
    (root || document).querySelectorAll(".myrating-queue-btn").forEach(reflectState);
  }

  global.MYRatingInjectButtons = {
    injectCourseButtons: injectCourseButtons,
    makeRatingButton: makeRatingButton,
    refreshButtons: refreshButtons
  };
})(window);
