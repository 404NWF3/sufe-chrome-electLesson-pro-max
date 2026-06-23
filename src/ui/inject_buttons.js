(function initInjectButtons(global) {
  // 在「课程列表」每行课程名旁注入「+选课队列」按钮（愿望二）。
  // 点击：先做时间冲突检测；无冲突直接入队，有冲突弹窗提醒并提供换课/仍加入/取消。

  var BTN_CLASS = "myrating-queue-btn";
  var MARK_ATTR = "data-myrating-queue-injected";
  var RUI_MARK = "data-myrating-rui-injected"; // 锐评按钮去重标记

  function ensureDeps() {
    return global.MYRatingCourseExtract && global.MYRatingSchedule &&
           global.MYRatingQueue && global.MYRatingDialog;
  }

  function injectCourseButtons(root) {
    if (!ensureDeps()) return;
    var courses = global.MYRatingCourseExtract.extractAll(root);
    courses.forEach(function (course) {
      injectQueueButton(course, root);   // 课程名旁：+选课队列
      injectCourseRating(course);        // 课程名旁：锐评（查课）
      injectTeacherRating(course);       // 教师列：锐评（查老师）
    });
  }

  // 课程名旁的绿色「+」选课队列按钮。
  function injectQueueButton(course, root) {
    if (!course.nameLinkEl) return;
    if (course.nameLinkEl.getAttribute(MARK_ATTR) === course.lessonId) return;
    course.nameLinkEl.setAttribute(MARK_ATTR, course.lessonId);

    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = BTN_CLASS;
    btn.textContent = "+";
    btn.title = "将「" + (course.courseName || course.lessonId) + "」加入选课队列";
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      onClick(course, root);
    });

    var host = course.nameLinkEl;
    if (host.parentNode) host.parentNode.insertBefore(btn, host.nextSibling);
    reflectState(btn, course.lessonId);
  }

  // 锐评按钮：与教师锐评相同的表单（POST results.php，字段 searchterm）。
  function makeRatingButton(term) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "myrating-btn";
    b.style.marginLeft = "6px";
    b.textContent = "锐评";
    b.title = "查看「" + term + "」在上财锐评的评价";
    b.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (global.MYRatingOpen) global.MYRatingOpen.openRating(term, "post");
    });
    return b;
  }

  // 课程名旁注入「锐评」（按课程名查）。顺序：课程名 → 锐评 → +队列。
  function injectCourseRating(course) {
    var link = course.nameLinkEl;
    if (!link || !course.courseName) return;
    if (link.getAttribute(RUI_MARK) === "1") return;
    link.setAttribute(RUI_MARK, "1");
    var b = makeRatingButton(course.courseName);
    if (link.parentNode) link.parentNode.insertBefore(b, link.nextSibling);
  }

  // 教师列注入「锐评」（按教师名查）；多教师拆分后各生成一个。
  function injectTeacherRating(course) {
    var cell = course.teacherCellEl;
    if (!cell) return;
    if (cell.getAttribute(RUI_MARK) === "1") return;
    var splitter = global.MYRatingNameExtract && global.MYRatingNameExtract.splitTeacherNames;
    var names = splitter ? splitter(cell.textContent || "") : [];
    if (!names.length) return;
    cell.setAttribute(RUI_MARK, "1");
    names.forEach(function (n) { cell.appendChild(makeRatingButton(n)); });
  }

  function reflectState(btn, lessonId) {
    if (global.MYRatingQueue.has(lessonId)) {
      btn.classList.add("myrating-queue-btn-added");
      btn.textContent = "✓";
      btn.title = "已在选课队列（点击可移除）";
    } else {
      btn.classList.remove("myrating-queue-btn-added");
      btn.textContent = "+";
      btn.title = "加入选课队列";
    }
  }

  function onClick(course, root) {
    var Q = global.MYRatingQueue;
    var D = global.MYRatingDialog;

    if (Q.has(course.lessonId)) {
      D.confirm({
        title: "已在队列",
        message: "「" + (course.courseName || course.lessonId) + "」已经在选课队列中。是否移除？",
        buttons: [
          { text: "移除", value: "remove", variant: "danger" },
          { text: "保留", value: null, variant: "default" }
        ]
      }).then(function (v) {
        if (v === "remove") {
          Q.remove(course.lessonId);
          D.toast("已从队列移除", "info");
          refreshButtons(root);
        }
      });
      return;
    }

    var conflict = global.MYRatingSchedule.checkRowConflict(course.rowEl, root);

    if (conflict.hasConflict) {
      // 与课表时间冲突 → 禁止加入，并说明冲突原因。
      D.confirm({
        title: "时间冲突，无法加入",
        message: "「" + (course.courseName || course.lessonId) + "」与课表上已选课程时间冲突，已禁止加入选课队列。\n" +
          "冲突课程：" + conflict.conflictNames.join("、") + "\n" +
          "冲突节次：" + describeHits(conflict.hits),
        buttons: [{ text: "知道了", value: null, variant: "primary" }]
      });
      return;
    }

    Q.add({ electId: course.lessonId, electName: course.courseName, type: "elect" });
    D.toast("已加入选课队列：" + (course.courseName || course.lessonId), "success");
    refreshButtons(root);
  }

  function describeHits(hits) {
    var WD = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"];
    return hits.map(function (h) {
      return (WD[h.weekday] || ("周" + h.weekday)) + "第" + h.unit + "节";
    }).join("、");
  }

  function refreshButtons(root) {
    var scope = (root && root.querySelectorAll) ? root : document;
    var btns = scope.querySelectorAll("." + BTN_CLASS);
    Array.prototype.forEach.call(btns, function (btn) {
      var link = btn.previousSibling;
      var lessonId = link && link.getAttribute ? link.getAttribute(MARK_ATTR) : null;
      if (lessonId) reflectState(btn, lessonId);
    });
  }

  global.MYRatingInjectButtons = {
    injectCourseButtons: injectCourseButtons,
    refreshButtons: refreshButtons
  };
})(window);
