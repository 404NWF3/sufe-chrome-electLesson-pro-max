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
    runId += 1;
    errorStreak = 0;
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
      var now = Date.now();
      for (var i = 0; i < pend.length; i += 1) {
        var t = pend[i];
        if (submitting.has(t.electId)) continue;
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
    Q.setStatus(task.electId, "抢课中");
    var what = (task.type === "swap" ? "换课" : "选课") + "「" + label(task) + "」";
    log(what + " 有空位(" + count.sc + "/" + count.lc + ")，提交中…");

    var withdrawIds = task.type === "swap" ? task.withdrawId : "";
    submitting.add(task.electId);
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
    }).finally(function () {
      submitting.delete(task.electId);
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
