(function initRunner(global) {
  // 抢课执行器（Phase 3 loop）。把队列变成真实的选/换课动作。
  //
  // 设计依据（用户确认的风控机制）：
  //   · 高频查询 stdElectCourse!queryStdCount.action 是安全的，不会触发风控；
  //   · 频繁提交真正的「抢/换课」(batchOperator) 才会触发风控。
  // 因此：高频轮询余量；仅当「确有空位 (sc<lc)」才提交操作；每轮至多提交一次，
  //       且同一门课设冷却，避免重复抢换课。换课同样遵守「仅有空位才提交」，
  //       绝不为抢不到的课白退旧课。

  var POLL_INTERVAL_MS = 5000;     // 余量轮询间隔（激进高频；查询安全，不触发风控）
  var POLL_JITTER_MS = 500;        // 抖动，避免完全规律的请求
  var OPERATE_COOLDOWN_MS = 3000; // 同一门课两次「提交操作」之间的最小间隔（防风控）
  var MAX_CONSECUTIVE_ERRORS = 5; // 连续查询失败上限，超过则停止（多半登录失效）

  var running = false;
  var timer = null;
  var lastOperateAt = {};
  var errorStreak = 0;

  function panel() { return global.MYRatingPanel; }
  function log(msg, level) { if (panel()) panel().log(msg, level); }

  function start() {
    if (running) return;
    var Api = global.MYRatingEamsApi;
    var Q = global.MYRatingQueue;
    if (!Api || !Q) { log("执行器依赖缺失，无法启动。", "error"); return; }
    if (!Q.list().length) { log("队列为空，无法开始抢课。", "warn"); return; }

    running = true;
    errorStreak = 0;
    lastOperateAt = {};
    if (panel()) panel().setRunning(true);
    log("开始抢课", "success");
    tick();
  }

  function stop(reason) {
    if (!running) return;
    running = false;
    if (timer) { clearTimeout(timer); timer = null; }
    if (panel()) panel().setRunning(false);
    if (reason) log(reason);
  }

  function scheduleNext() {
    if (!running) return;
    var delay = POLL_INTERVAL_MS + Math.floor(Math.random() * POLL_JITTER_MS);
    timer = setTimeout(tick, delay);
  }

  function pendingTasks() {
    return global.MYRatingQueue.list().filter(function (t) {
      return t.status !== "已完成";
    });
  }

  function tick() {
    if (!running) return;
    global.MYRatingEamsApi.queryStdCount().then(function (counts) {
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
      var now = Date.now();
      for (var i = 0; i < pend.length; i += 1) {
        var t = pend[i];
        var c = counts[t.electId];
        if (!c) continue; // 该课不在限额表（可能未开放/已退出列表）

        if (Number(c.sc) < Number(c.lc)) {
          if (t.type === "swap" && !t.withdrawId) {
            if (t.status !== "待指定") {
              global.MYRatingQueue.setStatus(t.electId, "待指定");
              log("换课「" + label(t) + "」缺少退课编号，已跳过（请重新加入或在面板指定）。", "warn");
            }
            continue;
          }
          if (now - (lastOperateAt[t.electId] || 0) < OPERATE_COOLDOWN_MS) continue;
          lastOperateAt[t.electId] = now;
          operate(t, c);
          break; // 每轮只提交一次操作
        } else if (t.status !== "已满") {
          global.MYRatingQueue.setStatus(t.electId, "已满");
        }
      }

      scheduleNext();
    }).catch(function (err) {
      errorStreak += 1;
      log("查询余量失败(" + errorStreak + "/" + MAX_CONSECUTIVE_ERRORS + ")：" + err.message, "error");
      if (errorStreak >= MAX_CONSECUTIVE_ERRORS) {
        stop("连续多次失败，已停止（可能登录失效，请刷新页面后重试）。");
        return;
      }
      scheduleNext();
    });
  }

  function operate(task, count) {
    var Api = global.MYRatingEamsApi;
    var Q = global.MYRatingQueue;
    Q.setStatus(task.electId, "抢课中");
    var what = (task.type === "swap" ? "换课" : "选课") + "「" + label(task) + "」";
    log(what + " 有空位(" + count.sc + "/" + count.lc + ")，提交中…");

    var withdrawIds = task.type === "swap" ? task.withdrawId : "";
    Api.batchOperator(task.electId, withdrawIds).then(function (resp) {
      if (isSuccess(resp)) {
        Q.setStatus(task.electId, "已完成");
        var extra = task.type === "swap"
          ? "（已退 " + (task.withdrawName || task.withdrawId) + "）" : "";
        log("✅ " + what + " 成功！" + extra, "success");
      } else {
        Q.setStatus(task.electId, "等待中");
        log("⚠ " + what + " 未成功，冷却后重试。返回：" + snippet(resp), "warn");
      }
    }).catch(function (err) {
      Q.setStatus(task.electId, "等待中");
      log("✖ " + what + " 请求出错：" + err.message, "error");
    });
  }

  function label(task) { return task.electName || task.electId; }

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
    isRunning: function () { return running; }
  };
})(window);
