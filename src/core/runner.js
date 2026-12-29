(function initRunner(global) {
  // 查询与提交分别计时。每轮仅在有空位时提交，最多操作一门课。
  var POLL_INTERVAL_MS = 1000;    // 相邻两次余量查询的目标启动间隔
  var OPERATE_COOLDOWN_MS = 3000; // 同一门课两次提交之间的最小间隔
  var MAX_CONSECUTIVE_ERRORS = 5; // 连续查询失败上限，超过则停止（多半登录失效）

  var running = false;
  var runId = 0;
  var timer = null;
  var lastOperateAt = {};
  var submitting = new Set();
  var approvedSwaps = new Map();
  var errorStreak = 0;

  function panel() { return global.MYRatingPanel; }
  function log(msg, level) { if (panel()) panel().log(msg, level); }

  function start() {
    if (running) return;
    var Api = global.MYRatingEamsApi;
    var Q = global.MYRatingQueue;
    if (!Api || !Q) { log("执行器依赖缺失，无法启动。", "error"); return; }
    if (!Q.list().length) { log("队列为空，无法开始抢课。", "warn"); return; }

    var swaps = pendingTasks().filter(function (t) { return t.type === "swap"; });
    if (!swaps.length) { begin(new Map()); return; }
    var pairs = new Map();
    for (var i = 0; i < swaps.length; i += 1) {
      var task = swaps[i];
      var reason = Q.problem(task);
      if (submitting.has(task.electId)) reason = "换课请求仍在处理中，请稍后再启动。";
      if (task.status === "待核对") reason = "请先核对教务课表，再编辑或移除待核对的换课任务。";
      if (reason) {
        log("「" + label(task) + "」" + reason, "warn");
        global.MYRatingDialog.toast(reason);
        return;
      }
      pairs.set(task.electId, task.withdrawId);
    }
    global.MYRatingSwap.confirmStart(swaps).then(function (ok) {
      if (ok && !running) begin(pairs);
    });
  }

  function begin(pairs) {
    approvedSwaps = pairs;
    running = true;
    runId += 1;
    errorStreak = 0;
    if (panel()) panel().setRunning(true);
    log(approvedSwaps.size ? "开始抢课，含 " + approvedSwaps.size + " 项换课" : "开始抢课", "success");
    tick();
  }

  function stop(reason) {
    if (!running) return;
    running = false;
    approvedSwaps.clear();
    if (timer) { clearTimeout(timer); timer = null; }
    if (panel()) panel().setRunning(false);
    if (reason) log(reason);
  }

  function scheduleNext(startedAt) {
    if (!running) return;
    // 扣除本轮耗时。慢请求结束后再继续，不并发查询或补发错过的轮次。
    var delay = Math.max(0, Math.ceil(POLL_INTERVAL_MS - (performance.now() - startedAt)));
    timer = setTimeout(tick, delay);
  }

  function pendingTasks() {
    return global.MYRatingQueue.list().filter(function (t) {
      return t.status !== "已完成";
    });
  }

  function tick() {
    if (!running) return;
    var startedAt = performance.now();
    var id = runId;
    global.MYRatingEamsApi.queryStdCount().then(function (counts) {
      if (!running || id !== runId) return;
      errorStreak = 0;
      counts = counts || {};

      // 1) 刷新面板余量显示 + 开发者控制台实时查询状态
      global.MYRatingQueue.list().forEach(function (t) {
        var c = counts[t.electId];
        if (c && panel()) panel().updateSeat(t.electId, c.sc, c.lc);
      });
      if (panel() && panel().devTick) panel().devTick(counts);

      // 2) 全部完成 → 自动停止
      var pend = pendingTasks();
      if (!pend.length) {
        log("🎉 队列全部完成。", "success");
        stop("已自动停止。");
        return;
      }

      // 3) 取首个「有空位且不在冷却」的任务，提交一次操作（每轮至多一次，降低风控）
      // 换课回执到达前只更新余量，不继续提交队列中的其他任务。
      if (pend.some(function (task) { return task.type === "swap" && submitting.has(task.electId); })) {
        scheduleNext(startedAt);
        return;
      }
      var now = Date.now();
      for (var i = 0; i < pend.length; i += 1) {
        var t = pend[i];
        if (submitting.has(t.electId)) continue;
        if (t.type === "swap") {
          var reason = global.MYRatingQueue.problem(t);
          if (reason || t.status === "待核对" || approvedSwaps.get(t.electId) !== t.withdrawId) {
            stop(reason || "换课任务需重新核对，请确认后再启动。");
            return;
          }
        }
        var c = counts[t.electId];
        // 未公布人数、空字符串或异常值不能当作有空位。
        if (!c || !/^\d+$/.test(c.sc) || !/^\d+$/.test(c.lc)) continue;

        if (Number(c.sc) < Number(c.lc)) {
          if (t.type === "swap" && submitting.size) continue;
          if (now - (lastOperateAt[t.electId] || 0) < OPERATE_COOLDOWN_MS) continue;
          lastOperateAt[t.electId] = now;
          operate(t, c);
          break; // 每轮只提交一次操作
        } else if (t.status !== "已满") {
          global.MYRatingQueue.setStatus(t.electId, "已满");
        }
      }

      scheduleNext(startedAt);
    }).catch(function (err) {
      if (!running || id !== runId) return;
      errorStreak += 1;
      log("查询余量失败(" + errorStreak + "/" + MAX_CONSECUTIVE_ERRORS + ")：" + err.message, "error");
      if (errorStreak >= MAX_CONSECUTIVE_ERRORS) {
        stop("连续多次失败，已停止（可能登录失效，请刷新页面后重试）。");
        return;
      }
      scheduleNext(startedAt);
    });
  }

  function operate(task, count) {
    var Api = global.MYRatingEamsApi;
    var Q = global.MYRatingQueue;
    var swap = task.type === "swap";
    submitting.add(task.electId);
    Q.setStatus(task.electId, swap ? "换课中" : "抢课中");
    var what = swap
      ? "换课「" + (task.withdrawName || task.withdrawId) + " → " + label(task) + "」"
      : "选课「" + label(task) + "」";
    log(what + " 有空位(" + count.sc + "/" + count.lc + ")，提交中…");

    function needsReview(detail) {
      Q.setStatus(task.electId, "待核对");
      stop();
      log(what + " 未确认完成，已暂停。请核对已选课表。返回：" + detail, "warn");
      global.MYRatingDialog.toast("换课结果待核对，已暂停。请查看教务课表和运行记录。");
    }

    // 换课只发一条同时带选、退 ID 的请求，绝不拆分为独立退课。
    Api.batchOperator(task.electId, swap ? task.withdrawId : "").then(function (resp) {
      if (swap ? isSwapSuccess(resp) : isSuccess(resp)) {
        Q.setStatus(task.electId, "已完成");
        log(what + (swap ? " 接口返回成功，请核对课表。" : " 成功！"), "success");
      } else if (swap) {
        needsReview(snippet(resp));
      } else {
        Q.setStatus(task.electId, "等待中");
        log("⚠ " + what + " 未成功，冷却后重试。返回：" + snippet(resp), "warn");
      }
    }).catch(function (err) {
      if (swap) { needsReview(err.message); return; }
      Q.setStatus(task.electId, "等待中");
      log("✖ " + what + " 请求出错：" + err.message, "error");
    }).finally(function () {
      submitting.delete(task.electId);
    });
  }

  function label(task) { return task.electName || task.electId; }

  // 仅有单边成功、混合结果或无法识别的页面均需人工核对，避免重复退选。
  function isSwapSuccess(resp) {
    var s = String(resp || "").trim();
    if (/失败|部分成功|不成功|未成功|错误|异常|未能|不能|无法|不允许|[:=]\s*false/i.test(s)) return false;
    try {
      var result = JSON.parse(s);
      if (result && result.success === false) return false;
      if (result && result.success === true && !/(?:选课|退选|退课)成功/.test(s)) return true;
    } catch (_) { /* 也可能返回文本或 HTML */ }
    var message = s.replace(/<[^>]+>/g, "").replace(/\s+/g, "");
    return /换课成功|^操作成功[！!。]?$/.test(message) ||
      (/选课成功/.test(message) && /退课成功|退选成功/.test(message));
  }

  // 成功判定为启发式：eams batchOperator 的真实返回格式需在真机核对后微调。
  // 非成功时一律记录返回片段，方便你核对并调整这里的关键字。
  function isSuccess(resp) {
    var s = String(resp || "");
    if (/成功/.test(s) && !/不成功|未成功|失败/.test(s)) return true;
    if (/"?success"?\s*[:=]\s*true/i.test(s)) return true;
    return false;
  }

  function snippet(resp) {
    return String(resp || "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80) || "(空)";
  }

  global.MYRatingRunner = {
    start: start,
    stop: function () { stop("已手动停止。"); },
    isSubmitting: function (id) { return id == null ? submitting.size > 0 : submitting.has(id); },
    isRunning: function () { return running; }
  };
})(window);
