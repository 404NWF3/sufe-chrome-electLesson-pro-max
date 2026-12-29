(function initSwap(global) {
  var Api = global.MYRatingEamsApi;
  var Q = global.MYRatingQueue;
  var S = global.MYRatingSchedule;
  var D = global.MYRatingDialog;
  var icon = global.MYRatingIcons.icon;

  function describe(id, name, teacher) {
    return [name, teacher, "#" + id].filter(Boolean).join(" · ");
  }

  function confirmStart(swaps) {
    var ordinary = Q.list().filter(function (task) { return task.type !== "swap" && task.status !== "已完成"; }).length;
    var pairs = swaps.map(function (task) {
      return "选入　" + describe(task.electId, task.electName, task.electTeacher) +
        "\n退选　" + describe(task.withdrawId, task.withdrawName, task.withdrawTeacher);
    });
    return D.confirm({
      title: "确认启动 " + swaps.length + " 项换课" + (ordinary ? "和 " + ordinary + " 项选课" : "") + "？",
      message: pairs.join("\n\n") +
        "\n\n请核对当前账号的已选课表和教学班 ID。目标课有余量时会同时提交选课和退课。停止抢课无法撤回已发出的请求。",
      buttons: [
        { text: "取消", value: null },
        { text: "确认并开始", value: true, variant: "primary" }
      ]
    });
  }

  // 课表通常只有名称和节次，即使唯一匹配也只用于推荐，绝不代填退选 ID。
  function matchesSlot(lesson, hit) {
    return lesson.name === hit.name && lesson.schedules.some(function (s) {
      return s.weekday === hit.weekday && s.startUnit != null && s.startUnit <= hit.unit && s.endUnit >= hit.unit;
    });
  }

  function showConflict(body, conflict) {
    var notice = document.createElement("div");
    notice.className = "myrating-swap-conflict";
    notice.innerHTML = icon("swap") + "<div><strong>与已选课程时间重叠</strong><span></span></div>";
    notice.querySelector("span").textContent = S.formatConflicts(conflict);
    body.appendChild(notice);
  }

  function makeField(body, withdraw) {
    var section = document.createElement("section");
    section.className = "myrating-pair-field";
    section.dataset.kind = withdraw ? "withdraw" : "elect";
    var label = withdraw ? "退选" : "选入";
    section.innerHTML =
      '<div class="myrating-pair-label"><strong>' + label + '</strong>' +
        (withdraw ? "当前已选的课程" : "想换入的课程") + '</div>' +
      '<label class="myrating-pair-input">' + icon("search") +
        '<input type="search" autocomplete="off" aria-label="' + label + '教学班" placeholder="教学班 ID、课名或教师"></label>' +
      '<div class="myrating-pair-details"></div>' +
      '<div class="myrating-pair-list" role="group" aria-label="' + label + '候选教学班"></div>';
    body.appendChild(section);
    return {
      input: section.querySelector("input"),
      details: section.querySelector(".myrating-pair-details"),
      list: section.querySelector(".myrating-pair-list")
    };
  }

  function showLesson(container, lesson) {
    var title = document.createElement("strong");
    title.textContent = describe(lesson.id, lesson.name, lesson.teachers);
    var details = document.createElement("span");
    details.textContent = lesson.manual ? "未在本轮课程库中匹配，请核对手填 ID" :
      [lesson.no && "序号 " + lesson.no, S.formatSchedules(lesson.schedules), lesson.campusName].filter(Boolean).join(" · ");
    container.append(title, details);
  }

  function open(seed, rowConflict) {
    seed = seed || {};
    var runner = global.MYRatingRunner;
    var profileId = global.MYRatingSession.getProfileId();
    var existing = Q.list().find(function (t) { return t.electId === seed.electId; });
    var blocked = "";
    if (!profileId) blocked = "请进入具体的选课轮次后设置换课。";
    else if (existing && existing.status === "已完成") blocked = "此任务已完成，请先核对课表。";
    else if (runner.isSubmitting()) blocked = "请求正在提交，请等回执返回后再设置换课。";
    if (blocked || runner.isRunning()) {
      var reason = blocked || "请先停止抢课，再设置换课。";
      if (!rowConflict) { D.toast(reason); return; }
      var actions = [{ text: "关闭", value: null }];
      if (!blocked) actions.push({ text: "停止抢课并换课", value: true, variant: "primary" });
      D.confirm({
        title: "上课时间冲突",
        message: "「" + (seed.electName || seed.electId) + "」与以下课程冲突\n" +
          S.formatConflicts(rowConflict) + "\n\n" + reason,
        buttons: actions
      }).then(function (stop) {
        if (!stop) return;
        runner.stop();
        open(seed, rowConflict);
      });
      return;
    }
    var editing = existing && existing.type === "swap";
    var draft = null;

    D.confirm({
      title: rowConflict ? "上课时间冲突 · 换课" : editing ? "编辑换课" : "添加换课",
      buttons: [
        { text: "取消", value: null },
        { text: existing ? "保存换课" : "加入队列", value: true, variant: "primary" }
      ],
      setup: function (body, submit) {
        body.closest("dialog").classList.add("myrating-swap-dialog");
        if (rowConflict) showConflict(body, rowConflict);
        var elect = makeField(body, false);
        var withdraw = makeField(body, true);
        var notice = document.createElement("div");
        notice.className = "myrating-pair-notice";
        notice.setAttribute("role", "status");
        var check = document.createElement("label");
        check.className = "myrating-pair-check";
        check.innerHTML = '<input type="checkbox"><span>我已核对教学班 ID，并确认退选课程在我的已选课表中。</span>';
        var verified = check.querySelector("input");
        body.append(notice, check);

        var occupied = S.getOccupiedSlots(document);
        var catalog = null;
        var ready = false;
        var suggestions = [];
        if (seed.electId) {
          elect.input.value = seed.electId;
          elect.input.parentElement.hidden = true;
          elect.details.textContent = describe(seed.electId, seed.electName, seed.electTeacher);
        }
        if (editing && existing.profileId === profileId) withdraw.input.value = existing.withdrawId || "";
        (seed.electId ? withdraw : elect).input.autofocus = true;
        submit.disabled = true;
        notice.textContent = "正在读取本轮课程…";

        function reset() {
          verified.checked = false;
          update();
        }

        // 只接受完整 ID 或用户点选的具体教学班。检索词绝不会直接作为退选请求参数。
        function resolve(field, suggested) {
          var kw = field.input.value.trim().toLowerCase().replace(/^#/, "");
          var numeric = /^[1-9]\d*$/.test(kw);
          var selected = numeric && catalog && catalog.byId[kw];
          field.details.replaceChildren();
          field.list.replaceChildren();
          if (!selected) {
            var matches = !kw ? suggested : catalog ? catalog.lessons.filter(function (l) {
              return Api.matchLesson(l, kw);
            }) : [];
            // 信息缺失时保留手填入口。已有检索结果时先让用户选择，避免误用代码或序号。
            var preset = field === elect && seed.electId === kw;
            if (numeric && (preset || (!matches.length && /^\d{4,8}$/.test(kw)))) {
              selected = { id: kw, manual: true, name: field === elect && seed.electId === kw ? seed.electName : "" };
            } else if (matches.length) {
              field.details.textContent = (kw ? "选择教学班" : rowConflict ? "与冲突时段匹配，请选择已选班次" : "按课表推荐，请核对班次") +
                (matches.length > 8 ? " · 显示前 8 项，可缩小范围" : "");
              matches.slice(0, 8).forEach(function (lesson) {
                var option = document.createElement("button");
                option.type = "button";
                option.className = "myrating-pair-option";
                showLesson(option, lesson);
                option.addEventListener("click", function () {
                  field.input.value = lesson.id;
                  reset();
                  (field === elect ? withdraw : field).input.focus();
                });
                field.list.appendChild(option);
              });
            } else if (kw) {
              field.details.textContent = catalog ? "未找到教学班，请调整关键词或输入完整 ID。" : "请手填 4 至 8 位教学班 ID。";
            }
          }
          if (selected) showLesson(field.details, selected);
          return selected;
        }

        function update() {
          if (!ready) return;
          draft = null;
          var target = resolve(elect, []);
          var conflict = rowConflict || S.findConflicts(S.expandSchedules(target && target.schedules), occupied);
          var candidates = suggestions.filter(function (l) {
            return (!target || l.id !== target.id) &&
              (!conflict.hasConflict || conflict.hits.every(function (hit) { return matchesSlot(l, hit); }));
          });
          var old = resolve(withdraw, candidates);
          var error = "";
          var hint = "加入队列只保存设置。启动后，目标课有余量时才会提交换课。";
          if (conflict.hasConflict && !rowConflict) hint = "课表时间冲突 · " + conflict.conflictNames.join("、") + "，请核对要退的教学班。";
          if (rowConflict && !candidates.length && !old) hint = "请对照已选课表，搜索冲突课程或填写其教学班 ID。";
          if (existing && existing.status === "待核对") hint = "上次结果未确认。请核对教务课表，保存后可重新启动。";
          if (target && !existing && Q.has(target.id)) error = "目标课已在队列，请从队列内编辑换课。";
          if (conflict.conflictNames.length > 1) error = "与多门已选课程冲突，一次只能换出一门。请先调整课表。";
          if (target && old && !error) {
            var pair = {
              type: "swap", profileId: profileId,
              electId: target.id, electName: target.name, electTeacher: target.teachers,
              withdrawId: old.id, withdrawName: old.name, withdrawTeacher: old.teachers
            };
            error = Q.problem(pair);
            if (!error && conflict.hasConflict && !old.manual &&
                conflict.conflictNames[0] !== "已选课程" && old.schedules.length &&
                !conflict.hits.every(function (h) { return matchesSlot(old, h); })) {
              error = "退选该教学班仍有时间冲突，请核对课表和班次。";
            }
            if (!error) draft = pair;
          }
          if (!catalog) hint = "未能读取本轮课程，请对照教务系统手填教学班 ID。";
          notice.textContent = error || hint;
          notice.classList.toggle("myrating-pair-error", !!error);
          submit.disabled = !draft || !verified.checked;
        }

        elect.input.addEventListener("input", reset);
        withdraw.input.addEventListener("input", reset);
        verified.addEventListener("change", function () { submit.disabled = !draft || !verified.checked; });
        Api.fetchAllLessons(false).then(function (data) {
          if (!body.isConnected || data.profileId !== profileId) return;
          catalog = data;
          suggestions = data.lessons.filter(function (l) {
            return S.findConflicts(S.expandSchedules(l.schedules), occupied).hits.some(function (h) { return matchesSlot(l, h); });
          });
        }).catch(function () {
          catalog = null;
        }).finally(function () {
          if (!body.isConnected) return;
          ready = true;
          reset();
        });
      }
    }).then(function (save) {
      if (!save || !draft) return;
      if (!Q.add(draft)) { D.toast(Q.problem(draft) || "队列已变化，请重新设置换课。"); return; }
      global.MYRatingPanel.showQueue();
      D.toast(existing ? "已更新换课任务" : "已加入换课任务", "success");
    });
  }

  global.MYRatingSwap = { open: open, confirmStart: confirmStart };
})(window);
