(function initPanel(global) {
  // 抢课台悬浮面板（Phase 2 UI）。渲染选课队列、日志与控制，向执行器暴露
  // log/setRunning 等钩子。本文件只负责 UI 与读取类操作（刷新余量），
  // 真正的选/换课执行由 MYRatingRunner 接入（下一步）。

  var POS_KEY = "myrating_panel_ui";
  var seatMap = {};        // { lessonId: {sc, lc} }
  var running = false;
  var els = {};
  var mounted = false;
  var devMode = false;     // 开发者模式：显示实时查询控制台
  var pollSeq = 0;         // 已完成的轮询次数（开发者控制台计数）

  function hasStorage() {
    return typeof chrome !== "undefined" && chrome.storage && chrome.storage.local;
  }

  function mount() {
    if (mounted) return;
    if (!global.MYRatingQueue) return;
    mounted = true;

    buildLauncher();
    buildPanel();
    document.body.appendChild(els.launcher);
    document.body.appendChild(els.panel);

    global.MYRatingQueue.onChange(function () { render(); });
    restoreUiState();
    setState("ready", "就绪");
    log("抢课台已就绪，队列里的课程可在此查看与执行。");
  }

  /* —— 折叠态启动器 —— */
  function buildLauncher() {
    var l = document.createElement("div");
    l.className = "myrating-launcher"; // 默认显示启动器（面板默认收起）
    l.innerHTML = '<span class="myrating-launcher-dot"></span>' +
      '<span>抢课台</span>' +
      '<span class="myrating-launcher-count myrating-mono">0</span>';
    l.addEventListener("click", function () { setCollapsed(false); });
    els.launcher = l;
    els.launcherCount = l.querySelector(".myrating-launcher-count");
  }

  /* —— 展开态面板 —— */
  function buildPanel() {
    var p = document.createElement("div");
    p.className = "myrating-panel myrating-state-ready myrating-hidden"; // 默认收起

    var profileId = (global.MYRatingSession && global.MYRatingSession.getProfileId()) || "未知";

    var head = document.createElement("div");
    head.className = "myrating-panel-head";
    head.innerHTML =
      '<div class="myrating-panel-head-row">' +
        '<span class="myrating-dev-trigger" title="开发者模式"></span>' +
        '<span class="myrating-panel-brand">抢课台</span>' +
        '<span class="myrating-panel-profile myrating-mono">profile ' + escapeHtml(profileId) + '</span>' +
        '<button type="button" class="myrating-panel-collapse" title="收起">—</button>' +
      '</div>' +
      '<div class="myrating-panel-status">' +
        '<span class="myrating-status-dot"></span>' +
        '<span class="myrating-status-text">就绪</span>' +
      '</div>';

    var tabs = document.createElement("div");
    tabs.className = "myrating-panel-tabs";
    tabs.innerHTML =
      '<button type="button" class="myrating-tab myrating-tab-active" data-tab="queue">选课队列</button>' +
      '<button type="button" class="myrating-tab" data-tab="search">查课</button>';

    var list = document.createElement("ul");
    list.className = "myrating-panel-list";

    var controls = document.createElement("div");
    controls.className = "myrating-panel-controls";
    controls.innerHTML =
      '<button type="button" class="myrating-ctl myrating-ctl-primary" data-act="start">开始抢课</button>' +
      '<button type="button" class="myrating-ctl myrating-ctl-stop myrating-hidden" data-act="stop">停止</button>' +
      '<button type="button" class="myrating-ctl myrating-ctl-ghost" data-act="refresh">刷新余量</button>' +
      '<button type="button" class="myrating-ctl myrating-ctl-ghost" data-act="clear">清空</button>';

    var devConsole = document.createElement("div");
    devConsole.className = "myrating-panel-dev myrating-hidden";
    devConsole.innerHTML =
      '<div class="myrating-dev-head"><span>开发者控制台 · 实时人数查询</span>' +
      '<span class="myrating-dev-poll myrating-mono">#0</span></div>' +
      '<table class="myrating-dev-table"><tbody></tbody></table>';

    // 队列区：包裹列表 + 控制区 + 开发者控制台，便于和「查课」区互斥切换。
    var queueSection = document.createElement("div");
    queueSection.className = "myrating-panel-section";
    queueSection.appendChild(list);
    queueSection.appendChild(controls);
    queueSection.appendChild(devConsole);

    // 查课区：由 MYRatingSearch 负责内部构建（搜索框 + 结果列表）。
    var searchSection = document.createElement("div");
    searchSection.className = "myrating-panel-section myrating-hidden";
    if (global.MYRatingSearch) global.MYRatingSearch.mount(searchSection);

    var logBox = document.createElement("div");
    logBox.className = "myrating-panel-log";

    p.appendChild(head);
    p.appendChild(tabs);
    p.appendChild(queueSection);
    p.appendChild(searchSection);
    p.appendChild(logBox);

    els.panel = p;
    els.head = head;
    els.tabs = tabs;
    els.queueSection = queueSection;
    els.searchSection = searchSection;
    els.list = list;
    els.statusDot = head.querySelector(".myrating-status-dot");
    els.statusText = head.querySelector(".myrating-status-text");
    els.controls = controls;
    els.devConsole = devConsole;
    els.devBody = devConsole.querySelector("tbody");
    els.devPoll = devConsole.querySelector(".myrating-dev-poll");
    els.logBox = logBox;
    els.startBtn = controls.querySelector('[data-act="start"]');
    els.stopBtn = controls.querySelector('[data-act="stop"]');

    head.querySelector(".myrating-panel-collapse")
      .addEventListener("click", function () { setCollapsed(true); });
    head.querySelector(".myrating-dev-trigger")
      .addEventListener("click", requestDevMode);
    tabs.addEventListener("click", onTabClick);
    controls.addEventListener("click", onControlClick);
    enableDrag(head, p);
  }

  /* —— 标签页切换 —— */
  function onTabClick(e) {
    var btn = e.target.closest("[data-tab]");
    if (!btn) return;
    switchTab(btn.getAttribute("data-tab"));
  }

  function switchTab(name) {
    var isSearch = name === "search";
    els.tabs.querySelectorAll(".myrating-tab").forEach(function (t) {
      t.classList.toggle("myrating-tab-active", t.getAttribute("data-tab") === name);
    });
    els.queueSection.classList.toggle("myrating-hidden", isSearch);
    els.searchSection.classList.toggle("myrating-hidden", !isSearch);
    if (isSearch && global.MYRatingSearch && global.MYRatingSearch.focusInput) {
      global.MYRatingSearch.focusInput();
    }
  }

  /* —— 渲染队列 —— */
  function render() {
    var items = global.MYRatingQueue.list();
    if (els.launcherCount) els.launcherCount.textContent = String(items.length);

    els.list.innerHTML = "";
    if (!items.length) {
      var empty = document.createElement("li");
      empty.className = "myrating-panel-empty";
      empty.textContent = "队列为空。在课程列表点「+选课队列」即可加入。";
      els.list.appendChild(empty);
      return;
    }
    items.forEach(function (item) { els.list.appendChild(renderRow(item)); });
  }

  function renderRow(item) {
    var li = document.createElement("li");
    li.className = "myrating-queue-row " + rowStateClass(item.status);

    var rail = document.createElement("span");
    rail.className = "myrating-rail";

    var main = document.createElement("div");
    main.className = "myrating-row-main";

    var line1 = document.createElement("div");
    line1.className = "myrating-row-line1";
    var badge = document.createElement("span");
    badge.className = "myrating-type-badge" + (item.type === "swap" ? " myrating-type-swap" : "");
    badge.textContent = item.type === "swap" ? "换" : "选";
    var name = document.createElement("span");
    name.className = "myrating-row-name";
    name.textContent = item.electName || item.electId;
    line1.appendChild(badge);
    line1.appendChild(name);
    main.appendChild(line1);

    var line2 = document.createElement("div");
    line2.className = "myrating-row-line2 myrating-mono";
    var sub = "#" + item.electId;
    if (item.type === "swap") {
      sub += "  →退 " + (item.withdrawName || (item.withdrawId ? ("#" + item.withdrawId) : "待指定"));
    }
    sub += "  · " + (item.status || "等待中");
    line2.textContent = sub;
    main.appendChild(line2);

    var seat = document.createElement("span");
    seat.className = "myrating-seat myrating-mono";
    applySeat(seat, seatMap[item.electId]);

    var remove = document.createElement("button");
    remove.type = "button";
    remove.className = "myrating-row-remove";
    remove.title = "从队列移除";
    remove.textContent = "✕";
    remove.addEventListener("click", function () {
      global.MYRatingQueue.remove(item.electId);
      log("移除：" + (item.electName || item.electId));
    });

    li.appendChild(rail);
    li.appendChild(main);
    li.appendChild(seat);
    li.appendChild(remove);
    return li;
  }

  function applySeat(seatEl, count) {
    if (!count || count.sc == null || count.lc == null) {
      seatEl.textContent = "—";
      seatEl.className = "myrating-seat myrating-mono";
      return;
    }
    seatEl.textContent = count.sc + "/" + count.lc;
    var open = Number(count.sc) < Number(count.lc);
    seatEl.className = "myrating-seat myrating-mono " +
      (open ? "myrating-seat-open" : "myrating-seat-full");
  }

  function rowStateClass(status) {
    switch (status) {
      case "抢课中": return "myrating-row-running";
      case "已完成": return "myrating-row-done";
      case "已满": return "myrating-row-full";
      case "失败": return "myrating-row-failed";
      default: return "";
    }
  }

  /* —— 控制按钮 —— */
  function onControlClick(e) {
    var btn = e.target.closest("[data-act]");
    if (!btn) return;
    var act = btn.getAttribute("data-act");
    if (act === "start") startRun();
    else if (act === "stop") stopRun();
    else if (act === "refresh") refreshSeats();
    else if (act === "clear") clearQueue();
  }

  function startRun() {
    if (!global.MYRatingQueue.list().length) {
      log("队列为空，先去课程列表加入课程。", "warn");
      return;
    }
    if (global.MYRatingRunner && global.MYRatingRunner.start) {
      setRunning(true);
      global.MYRatingRunner.start();
    } else {
      log("抢课执行器尚未接入（下一步实现）。当前可用「刷新余量」预览空位。", "warn");
    }
  }

  function stopRun() {
    if (global.MYRatingRunner && global.MYRatingRunner.stop) global.MYRatingRunner.stop();
    setRunning(false);
  }

  function refreshSeats() {
    if (!global.MYRatingEamsApi || !global.MYRatingEamsApi.queryStdCount) {
      log("无法刷新余量：接口模块缺失。", "error");
      return;
    }
    log("正在刷新余量…");
    global.MYRatingEamsApi.queryStdCount().then(function (counts) {
      seatMap = counts || {};
      render();
      if (devMode) renderDev(seatMap);
      var n = Object.keys(seatMap).length;
      log("余量已更新（" + n + " 门课）。", "success");
    }).catch(function (err) {
      log("刷新余量失败：" + err.message, "error");
    });
  }

  function clearQueue() {
    if (!global.MYRatingQueue.list().length) return;
    if (global.MYRatingDialog) {
      global.MYRatingDialog.confirm({
        title: "清空队列",
        message: "确定清空选课队列里的全部课程？",
        buttons: [
          { text: "清空", value: true, variant: "danger" },
          { text: "取消", value: null, variant: "default" }
        ]
      }).then(function (v) { if (v) { global.MYRatingQueue.clear(); log("队列已清空。"); } });
    } else {
      global.MYRatingQueue.clear();
    }
  }

  /* —— 对外钩子（供执行器驱动）—— */
  function log(message, level) {
    if (!els.logBox) return;
    var time = new Date().toTimeString().slice(0, 8);
    var line = document.createElement("div");
    line.className = "myrating-log-line";
    var t = document.createElement("span");
    t.className = "myrating-log-time myrating-mono";
    t.textContent = time;
    var body = document.createElement("span");
    if (level) body.className = "myrating-log-" + level;
    body.textContent = message;
    line.appendChild(t);
    line.appendChild(body);
    els.logBox.appendChild(line);
    els.logBox.scrollTop = els.logBox.scrollHeight;
  }

  function setRunning(isRunning) {
    running = !!isRunning;
    els.startBtn.classList.toggle("myrating-hidden", running);
    els.stopBtn.classList.toggle("myrating-hidden", !running);
    if (running) setState("running", "抢课中");
    else setState("ready", "就绪");
  }

  function setState(state, text) {
    if (!els.panel) return;
    // 只切换 state-* 类，保留 myrating-hidden 等其它类（避免误展开已收起的面板）。
    ["ready", "running", "stopped", "done"].forEach(function (s) {
      els.panel.classList.remove("myrating-state-" + s);
    });
    els.panel.classList.add("myrating-state-" + state);
    if (els.statusText) {
      var count = global.MYRatingQueue ? global.MYRatingQueue.list().length : 0;
      els.statusText.textContent = text + " · 队列 " + count + " 门";
    }
  }

  function updateSeat(lessonId, sc, lc) {
    seatMap[lessonId] = { sc: sc, lc: lc };
    render();
  }

  /* —— 开发者模式 —— */
  function requestDevMode() {
    if (!global.MYRatingDialog) { setDevMode(!devMode); return; }
    if (devMode) {
      global.MYRatingDialog.confirm({
        title: "开发者模式",
        message: "当前已在开发者模式。是否退出？",
        buttons: [
          { text: "退出", value: true, variant: "danger" },
          { text: "取消", value: null, variant: "default" }
        ]
      }).then(function (v) { if (v) setDevMode(false); });
      return;
    }
    global.MYRatingDialog.confirm({
      title: "进入开发者模式？",
      message: "开发者模式会显示一个实时查询控制台，列出选课队列中每门课当前的人数与人数上限（sc/lc），用于核对抢课逻辑。",
      buttons: [
        { text: "进入", value: true, variant: "primary" },
        { text: "取消", value: null, variant: "default" }
      ]
    }).then(function (v) { if (v) setDevMode(true); });
  }

  function setDevMode(on) {
    devMode = !!on;
    if (els.devConsole) els.devConsole.classList.toggle("myrating-hidden", !devMode);
    saveUiState({ dev: devMode });
    if (devMode) { log("已进入开发者模式：控制台显示实时人数查询。", "success"); renderDev(seatMap); }
    else { log("已退出开发者模式。"); }
  }

  // 每轮轮询由执行器调用，刷新控制台并累计轮询计数。
  function devTick(counts) {
    if (!devMode) return;
    pollSeq += 1;
    if (els.devPoll) els.devPoll.textContent = "#" + pollSeq;
    renderDev(counts || {});
  }

  function renderDev(counts) {
    if (!els.devBody) return;
    var items = global.MYRatingQueue.list();
    els.devBody.innerHTML = "";
    if (!items.length) {
      var tr0 = document.createElement("tr");
      var td0 = document.createElement("td");
      td0.className = "myrating-dev-empty";
      td0.colSpan = 3;
      td0.textContent = "队列为空";
      tr0.appendChild(td0);
      els.devBody.appendChild(tr0);
      return;
    }
    items.forEach(function (it) {
      var c = counts[it.electId];
      var tr = document.createElement("tr");

      var nameTd = document.createElement("td");
      nameTd.className = "myrating-dev-name";
      nameTd.textContent = it.electName || it.electId;

      var idTd = document.createElement("td");
      idTd.className = "myrating-dev-id myrating-mono";
      idTd.textContent = "#" + it.electId;

      var seatTd = document.createElement("td");
      seatTd.className = "myrating-dev-seat myrating-mono";
      if (c && c.sc != null && c.lc != null) {
        seatTd.textContent = c.sc + "/" + c.lc;
        seatTd.classList.add(Number(c.sc) < Number(c.lc) ? "myrating-dev-open" : "myrating-dev-full");
      } else {
        seatTd.textContent = "—";
      }

      tr.appendChild(nameTd);
      tr.appendChild(idTd);
      tr.appendChild(seatTd);
      els.devBody.appendChild(tr);
    });
  }

  /* —— 折叠 / 拖拽 / 位置持久化 —— */
  function setCollapsed(collapsed) {
    els.panel.classList.toggle("myrating-hidden", collapsed);
    els.launcher.classList.toggle("myrating-hidden", !collapsed);
    saveUiState({ collapsed: collapsed });
  }

  function enableDrag(handle, target) {
    var startX, startY, originLeft, originTop, dragging = false;
    handle.addEventListener("pointerdown", function (e) {
      if (e.target.closest(".myrating-panel-collapse")) return;
      dragging = true;
      var rect = target.getBoundingClientRect();
      originLeft = rect.left; originTop = rect.top;
      startX = e.clientX; startY = e.clientY;
      target.style.right = "auto";
      target.style.left = originLeft + "px";
      target.style.top = originTop + "px";
      handle.setPointerCapture(e.pointerId);
    });
    handle.addEventListener("pointermove", function (e) {
      if (!dragging) return;
      var left = clamp(originLeft + (e.clientX - startX), 0, window.innerWidth - target.offsetWidth);
      var top = clamp(originTop + (e.clientY - startY), 0, window.innerHeight - 60);
      target.style.left = left + "px";
      target.style.top = top + "px";
    });
    handle.addEventListener("pointerup", function (e) {
      if (!dragging) return;
      dragging = false;
      handle.releasePointerCapture(e.pointerId);
      saveUiState({ left: target.style.left, top: target.style.top });
    });
  }

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function saveUiState(partial) {
    if (!hasStorage()) return;
    chrome.storage.local.get([POS_KEY], function (data) {
      var state = (data && data[POS_KEY]) || {};
      Object.keys(partial).forEach(function (k) { state[k] = partial[k]; });
      var payload = {}; payload[POS_KEY] = state;
      chrome.storage.local.set(payload);
    });
  }

  function restoreUiState() {
    if (!hasStorage()) { render(); return; }
    chrome.storage.local.get([POS_KEY], function (data) {
      var state = (data && data[POS_KEY]) || {};
      if (state.left && state.top) {
        els.panel.style.right = "auto";
        els.panel.style.left = state.left;
        els.panel.style.top = state.top;
      }
      // 默认收起；仅当用户曾主动展开过（collapsed===false）才展开。
      if (state.collapsed === false) setCollapsed(false);
      if (state.dev) {
        devMode = true;
        if (els.devConsole) els.devConsole.classList.remove("myrating-hidden");
        renderDev(seatMap);
      }
      render();
    });
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  global.MYRatingPanel = {
    mount: mount,
    log: log,
    setRunning: setRunning,
    setState: setState,
    updateSeat: updateSeat,
    devTick: devTick,
    setDevMode: setDevMode,
    isRunning: function () { return running; }
  };
})(window);
