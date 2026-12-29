(function initPanel(global) {
  var POS_KEY = "myrating_panel_ui";
  var icon = global.MYRatingIcons.icon;
  var seatMap = {};
  var seatNodes = new Map();
  var running = false;
  var els = {};
  var mounted = false;
  var devMode = false;
  var pollSeq = 0;

  function hasStorage() {
    return typeof chrome !== "undefined" && chrome.storage && chrome.storage.local;
  }

  function mount() {
    if (mounted || !global.MYRatingQueue) return;
    mounted = true;
    buildLauncher();
    buildPanel();
    document.body.append(els.launcher, els.panel);
    global.MYRatingQueue.onChange(render);
    restoreUiState();
    setState("ready", "就绪");
    log("抢课台已就绪");
  }

  function buildLauncher() {
    var l = document.createElement("button");
    l.type = "button";
    l.className = "myrating-launcher";
    l.setAttribute("aria-controls", "myrating-panel");
    l.setAttribute("aria-expanded", "false");
    l.innerHTML = icon("book") + '<span>抢课台</span>' +
      '<span class="myrating-launcher-count">0</span>';
    l.addEventListener("click", function () { setCollapsed(false, true); });
    els.launcher = l;
    els.launcherCount = l.querySelector(".myrating-launcher-count");
  }

  function buildPanel() {
    var p = document.createElement("aside");
    p.id = "myrating-panel";
    p.className = "myrating-panel myrating-hidden";
    p.setAttribute("aria-label", "抢课台");
    var head = document.createElement("div");
    head.className = "myrating-panel-head";
    head.innerHTML = global.MYRatingIcons.campus() +
      '<div class="myrating-panel-brand">抢课台</div>' +
      '<div class="myrating-panel-status">' +
        '<span class="myrating-status-dot"></span>' +
        '<span class="myrating-status-text" role="status"></span>' +
        '<span class="myrating-panel-profile"></span>' +
      '</div>' +
      '<div class="myrating-window-tools">' +
        '<button type="button" class="myrating-dev-trigger" aria-label="开发者模式" title="开发者模式" aria-pressed="false">' + icon("terminal") + '</button>' +
        '<button type="button" class="myrating-panel-collapse" aria-label="收起抢课台" title="收起抢课台">' + icon("minus") + '</button>' +
      '</div>';
    var profileId = global.MYRatingSession && global.MYRatingSession.getProfileId();
    if (profileId) head.querySelector(".myrating-panel-profile").textContent = "选课轮次 " + profileId;

    var tabs = document.createElement("div");
    tabs.className = "myrating-panel-tabs";
    tabs.innerHTML =
      '<button type="button" class="myrating-tab" data-tab="queue" aria-pressed="true" aria-controls="myrating-queue">' +
        icon("queue") + '选课队列<span class="myrating-tab-count">0</span></button>' +
      '<button type="button" class="myrating-tab" data-tab="search" aria-pressed="false" aria-controls="myrating-search">' + icon("search") + '查课</button>' +
      '<button type="button" class="myrating-swap-action" data-act="swap" aria-haspopup="dialog" title="添加换课任务">' + icon("swap") + '换课</button>' +
      '<button type="button" class="myrating-clear" data-act="clear" aria-label="清空队列">' + icon("trash") + '清空</button>';

    var list = document.createElement("ul");
    list.className = "myrating-panel-list";
    list.setAttribute("aria-label", "选课队列");

    var controls = document.createElement("div");
    controls.className = "myrating-panel-controls";
    controls.innerHTML =
      '<button type="button" class="myrating-ctl myrating-primary" data-act="start">' + icon("play") + '开始抢课</button>' +
      '<button type="button" class="myrating-ctl myrating-stop myrating-hidden" data-act="stop">' + icon("stop") + '停止抢课</button>' +
      '<button type="button" class="myrating-ctl myrating-refresh" data-act="refresh">' + icon("refresh") + '<span>刷新余量</span></button>';

    var devConsole = document.createElement("div");
    devConsole.className = "myrating-panel-dev myrating-hidden";
    devConsole.innerHTML =
      '<div class="myrating-dev-head"><span>开发者控制台 · 实时人数</span>' +
      '<span class="myrating-dev-poll myrating-mono">#0</span></div>' +
      '<table class="myrating-dev-table"><tbody></tbody></table>';

    var queueSection = document.createElement("div");
    queueSection.id = "myrating-queue";
    queueSection.className = "myrating-panel-section";
    queueSection.append(list, devConsole);

    var searchSection = document.createElement("div");
    searchSection.id = "myrating-search";
    searchSection.className = "myrating-panel-section myrating-hidden";
    if (global.MYRatingSearch) global.MYRatingSearch.mount(searchSection);

    var history = document.createElement("div");
    history.className = "myrating-history";
    history.innerHTML =
      '<button type="button" class="myrating-log-toggle" aria-expanded="false" aria-controls="myrating-log">' +
        icon("history") + '<span>运行记录</span><span class="myrating-log-latest" role="status"></span>' + icon("chevron") +
      '</button><div class="myrating-panel-log myrating-hidden" id="myrating-log" tabindex="0" role="log" aria-label="运行记录"></div>';
    p.append(head, tabs, queueSection, searchSection, controls, history);

    els.panel = p;
    els.tabs = tabs;
    els.tabCount = tabs.querySelector(".myrating-tab-count");
    els.queueSection = queueSection;
    els.searchSection = searchSection;
    els.list = list;
    els.statusText = head.querySelector(".myrating-status-text");
    els.controls = controls;
    els.devConsole = devConsole;
    els.devBody = devConsole.querySelector("tbody");
    els.devPoll = devConsole.querySelector(".myrating-dev-poll");
    els.devTrigger = head.querySelector(".myrating-dev-trigger");
    els.logBox = history.querySelector(".myrating-panel-log");
    els.latest = history.querySelector(".myrating-log-latest");
    els.startBtn = controls.querySelector('[data-act="start"]');
    els.stopBtn = controls.querySelector('[data-act="stop"]');
    els.refreshBtn = controls.querySelector('[data-act="refresh"]');
    els.clearBtn = tabs.querySelector('[data-act="clear"]');

    head.querySelector(".myrating-panel-collapse").addEventListener("click", function () { setCollapsed(true, true); });
    els.devTrigger.addEventListener("click", requestDevMode);
    p.addEventListener("click", onControlClick);
    history.querySelector("button").addEventListener("click", function () {
      var closed = els.logBox.classList.toggle("myrating-hidden");
      this.setAttribute("aria-expanded", String(!closed));
      if (!closed) els.logBox.scrollTop = els.logBox.scrollHeight;
    });
    enableDrag(head, p);
  }

  function switchTab(name) {
    var isSearch = name === "search";
    els.tabs.querySelectorAll(".myrating-tab").forEach(function (t) {
      t.setAttribute("aria-pressed", String(t.dataset.tab === name));
    });
    els.queueSection.classList.toggle("myrating-hidden", isSearch);
    els.searchSection.classList.toggle("myrating-hidden", !isSearch);
    syncControls();
    if (isSearch && global.MYRatingSearch) global.MYRatingSearch.focusInput();
  }

  // Keep stop within reach, even when searching or removing the last item.
  function syncControls() {
    var empty = !seatNodes.size;
    var searching = !els.searchSection.classList.contains("myrating-hidden");
    els.controls.classList.toggle("myrating-hidden", !running && (searching || empty));
    els.startBtn.classList.toggle("myrating-hidden", running);
    els.stopBtn.classList.toggle("myrating-hidden", !running);
    els.refreshBtn.classList.toggle("myrating-hidden", searching || empty);
    els.clearBtn.classList.toggle("myrating-hidden", searching || empty);
  }

  function render(items) {
    if (items.length !== seatNodes.size) {
      if (items.length > seatNodes.size) {
        var added = items.find(function (item) { return !seatNodes.has(item.electId); });
        if (added && items.length === seatNodes.size + 1) log("已加入「" + (added.electName || added.electId) + "」");
        else log("已加载 " + items.length + " 门课程");
      } else {
        log(items.length ? "队列剩余 " + items.length + " 门课程" : "队列已清空");
      }
    }
    var count = String(items.length);
    els.launcherCount.textContent = count;
    els.tabCount.textContent = count;
    var focused = els.list.contains(document.activeElement);
    var focusedSwap = focused && document.activeElement.classList.contains("myrating-swap-action");
    var index = focused ? Array.from(els.list.children).indexOf(document.activeElement.closest("li")) : -1;
    seatNodes.clear();
    if (items.length) {
      els.list.replaceChildren(...items.map(renderRow));
    } else {
      els.list.innerHTML =
        '<li class="myrating-panel-empty">' +
          '<span class="myrating-empty-book">' + icon("book") + '</span>' +
          '<strong>队列里还没有课程</strong>' +
          '<span>点课程名旁的加号，或在这里查课。</span>' +
          '<button type="button" class="myrating-primary" data-tab="search">' + icon("search") + '查找课程</button>' +
        '</li>';
    }
    syncControls();
    if (devMode) renderDev(seatMap);
    if (focused) {
      var row = els.list.children[Math.max(0, Math.min(index, items.length - 1))];
      var next = row.querySelector(focusedSwap ? ".myrating-swap-action" : ".myrating-row-remove");
      (next || row.querySelector("button")).focus({ preventScroll: true });
    }
  }

  function renderRow(item) {
    var li = document.createElement("li");
    li.className = "myrating-queue-row";
    var title = item.electName || item.electId;
    var main = document.createElement("div");
    main.className = "myrating-row-main";
    var name = document.createElement("div");
    name.className = "myrating-row-name";
    name.textContent = item.type === "swap" ? "选入 " + [title, item.electTeacher].filter(Boolean).join(" · ") : title;
    name.title = name.textContent;
    var meta = document.createElement("div");
    meta.className = "myrating-row-meta";
    var id = document.createElement("span");
    id.className = "myrating-mono";
    id.textContent = "#" + item.electId;
    var status = document.createElement("span");
    status.className = "myrating-row-status";
    status.dataset.status = item.status || "等待中";
    // Capacity is shown in the right column. Keep task progress distinct from seat state.
    status.textContent = item.status === "已满" ? "等待中" : status.dataset.status;
    meta.append(id, status);
    if (item.status !== "已完成") {
      var edit = document.createElement("button");
      edit.type = "button";
      edit.className = "myrating-swap-action";
      edit.setAttribute("aria-haspopup", "dialog");
      var action = item.type === "swap" ? "编辑换课" : "换课";
      edit.setAttribute("aria-label", action + " · " + title);
      edit.innerHTML = icon("swap") + action;
      edit.addEventListener("click", function () { global.MYRatingSwap.open(item); });
      meta.appendChild(edit);
    }
    main.append(name, meta);
    if (item.type === "swap") {
      var swap = document.createElement("div");
      swap.className = "myrating-swap";
      swap.textContent = "退选 " + [item.withdrawName, item.withdrawTeacher, item.withdrawId ? "#" + item.withdrawId : "待指定课程"].filter(Boolean).join(" · ");
      main.appendChild(swap);
    }

    var seat = document.createElement("div");
    seat.className = "myrating-seat";
    seatNodes.set(item.electId, seat);
    applySeat(seat, seatMap[item.electId]);

    var remove = document.createElement("button");
    remove.type = "button";
    remove.className = "myrating-row-remove";
    remove.title = "从队列移除「" + title + "」";
    remove.setAttribute("aria-label", remove.title);
    remove.innerHTML = icon("close");
    remove.addEventListener("click", function () {
      if (!global.MYRatingQueue.remove(item.electId)) global.MYRatingDialog.toast("请求正在提交，请稍后再移除。");
    });

    li.append(main, seat, remove);
    return li;
  }

  function applySeat(seat, count) {
    if (!count || count.sc == null || count.lc == null) {
      seat.textContent = "未刷新";
      seat.title = "点击“刷新余量”查看已选人数和上限";
      return;
    }
    var remaining = Number(count.lc) - Number(count.sc);
    var label = document.createElement("strong");
    label.className = remaining > 0 ? "myrating-seat-open" : "myrating-seat-full";
    label.textContent = remaining > 0 ? "余 " + remaining + " 位" : "已满";
    var total = document.createElement("span");
    total.className = "myrating-mono";
    total.textContent = count.sc + " / " + count.lc;
    seat.title = "已选 " + count.sc + " 人，上限 " + count.lc + " 人";
    seat.replaceChildren(label, total);
  }

  function onControlClick(e) {
    var btn = e.target.closest("button");
    if (!btn || btn.disabled) return;
    if (btn.dataset.tab) switchTab(btn.dataset.tab);
    var act = btn.dataset.act;
    if (act === "start") startRun();
    else if (act === "stop") stopRun();
    else if (act === "refresh") refreshSeats();
    else if (act === "swap") global.MYRatingSwap.open();
    else if (act === "clear") clearQueue();
  }

  function startRun() {
    if (!global.MYRatingQueue.list().length) return;
    if (global.MYRatingRunner) global.MYRatingRunner.start();
    else log("执行器未加载，请刷新页面。", "warn");
  }

  function stopRun() {
    if (global.MYRatingRunner) global.MYRatingRunner.stop();
  }

  function refreshSeats() {
    if (!global.MYRatingEamsApi) {
      log("余量查询模块未加载，请刷新页面。", "error");
      return;
    }
    var btn = els.refreshBtn;
    btn.disabled = true;
    btn.setAttribute("aria-busy", "true");
    btn.querySelector("span").textContent = "刷新中";
    global.MYRatingEamsApi.queryStdCount().then(function (counts) {
      seatMap = counts || {};
      var found = 0;
      seatNodes.forEach(function (seat, id) {
        var count = seatMap[id];
        if (count && count.sc != null && count.lc != null) found++;
        applySeat(seat, count);
      });
      if (devMode) renderDev(seatMap);
      log(found ? "已更新 " + found + " 门课程的余量" : "暂未查到队列课程的余量", found ? "success" : "warn");
    }).catch(function (err) {
      log("刷新余量失败：" + err.message, "error");
    }).finally(function () {
      btn.disabled = false;
      btn.removeAttribute("aria-busy");
      btn.querySelector("span").textContent = "刷新余量";
    });
  }

  function clearQueue() {
    var count = global.MYRatingQueue.list().length;
    if (!count) return;
    global.MYRatingDialog.confirm({
      title: "清空选课队列？",
      message: "将从队列移除全部 " + count + " 门课程。此操作不会退选已选课程。",
      buttons: [
        { text: "取消", value: null, variant: "default" },
        { text: "清空队列", value: true, variant: "danger" }
      ]
    }).then(function (v) {
      if (v) {
        if (global.MYRatingQueue.clear()) els.list.querySelector("button").focus();
        else global.MYRatingDialog.toast("请求正在提交，请稍后再清空。");
      }
    });
  }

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
    line.append(t, body);
    els.latest.className = "myrating-log-latest " + body.className;
    els.latest.textContent = message;
    els.latest.title = time + " " + message;
    els.logBox.appendChild(line);
    els.logBox.scrollTop = els.logBox.scrollHeight;
  }

  function setRunning(isRunning) {
    running = !!isRunning;
    var focused = document.activeElement === els.startBtn || document.activeElement === els.stopBtn;
    syncControls();
    setState(running ? "running" : "ready", running ? "抢课中" : "就绪");
    if (focused) {
      var next = running ? els.stopBtn : els.startBtn;
      if (els.controls.classList.contains("myrating-hidden")) next = els.tabs.querySelector('[aria-pressed="true"]');
      next.focus({ preventScroll: true });
    }
  }

  function setState(state, text) {
    if (!els.panel) return;
    els.panel.dataset.state = state;
    els.launcher.dataset.state = state;
    els.statusText.textContent = text;
    els.launcher.title = "展开抢课台 · " + text;
  }

  function updateSeat(lessonId, sc, lc) {
    var count = { sc: sc, lc: lc };
    seatMap[lessonId] = count;
    var seat = seatNodes.get(lessonId);
    if (seat) applySeat(seat, count);
  }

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
    els.devTrigger.setAttribute("aria-pressed", String(devMode));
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

  function setCollapsed(collapsed, userAction) {
    els.panel.classList.toggle("myrating-hidden", collapsed);
    els.launcher.classList.toggle("myrating-hidden", !collapsed);
    els.launcher.setAttribute("aria-expanded", String(!collapsed));
    if (!collapsed) keepInView();
    if (!userAction) return;
    saveUiState({ collapsed: collapsed });
    var next = collapsed ? els.launcher : els.tabs.querySelector('[aria-pressed="true"]');
    next.focus({ preventScroll: true });
  }

  function keepInView() {
    var p = els.panel;
    if (!p.offsetWidth) return;
    // Leave default right alignment responsive until the user moves the window.
    if (p.style.left) p.style.left = clamp(p.offsetLeft, 0, window.innerWidth - p.offsetWidth - 6) + "px";
    if (p.style.top) p.style.top = clamp(p.offsetTop, 0, window.innerHeight - p.offsetHeight - 6) + "px";
  }

  function enableDrag(handle, target) {
    var startX, startY, originLeft, originTop, pointer;
    handle.addEventListener("pointerdown", function (e) {
      if (e.button !== 0 || e.target.closest("button")) return;
      pointer = e.pointerId;
      originLeft = target.offsetLeft;
      originTop = target.offsetTop;
      startX = e.clientX;
      startY = e.clientY;
      handle.setPointerCapture(pointer);
    });
    handle.addEventListener("pointermove", function (e) {
      if (e.pointerId !== pointer) return;
      target.style.right = "auto";
      target.style.left = clamp(originLeft + e.clientX - startX, 0, window.innerWidth - target.offsetWidth - 6) + "px";
      target.style.top = clamp(originTop + e.clientY - startY, 0, window.innerHeight - target.offsetHeight - 6) + "px";
    });
    handle.addEventListener("lostpointercapture", function (e) {
      if (e.pointerId !== pointer) return;
      pointer = null;
      if (target.style.left) saveUiState({ left: target.style.left, top: target.style.top });
    });
    window.addEventListener("resize", keepInView);
    new ResizeObserver(keepInView).observe(target);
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
    if (!hasStorage()) return;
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
        els.devTrigger.setAttribute("aria-pressed", "true");
        if (els.devConsole) els.devConsole.classList.remove("myrating-hidden");
        renderDev(seatMap);
      }
    });
  }

  global.MYRatingPanel = {
    mount: mount,
    showQueue: function () { switchTab("queue"); setCollapsed(false, true); },
    log: log,
    setRunning: setRunning,
    setState: setState,
    updateSeat: updateSeat,
    devTick: devTick,
    setDevMode: setDevMode,
    isRunning: function () { return running; }
  };
})(window);
