(function initQueue(global) {
  // 选课队列：悬浮窗（Phase 2）渲染的数据源；本模块负责增删/持久化/去重。
  // 任务结构：
  //   { electId, electName, withdrawId, withdrawName, type: 'elect'|'swap',
  //     status: '等待中', addedAt }
  // type='swap' 表示换课：选 electId 的同时退 withdrawId（withdrawId 可能为空，待面板补填）。

  var STORAGE_KEY = "myrating_queue";
  var items = [];
  var listeners = [];

  function hasStorage() {
    return typeof chrome !== "undefined" && chrome.storage && chrome.storage.local;
  }

  function load() {
    if (!hasStorage()) {
      notify();
      return;
    }
    chrome.storage.local.get([STORAGE_KEY], function (data) {
      var saved = data && data[STORAGE_KEY];
      items = Array.isArray(saved) ? saved : [];
      notify();
    });
  }

  function persist() {
    if (hasStorage()) {
      var payload = {};
      payload[STORAGE_KEY] = items;
      chrome.storage.local.set(payload);
    }
    notify();
  }

  function notify() {
    listeners.forEach(function (cb) {
      try { cb(items.slice()); } catch (e) { /* 监听器异常不影响其他 */ }
    });
  }

  function find(electId) {
    for (var i = 0; i < items.length; i += 1) {
      if (items[i].electId === electId) return i;
    }
    return -1;
  }

  function has(electId) {
    return find(electId) !== -1;
  }

  // 加入队列；按 electId 去重。已存在则用新数据覆盖（例如从 elect 升级为 swap）。
  function add(task) {
    if (!task || !task.electId) return false;
    var item = {
      electId: String(task.electId),
      electName: task.electName || "",
      withdrawId: task.withdrawId ? String(task.withdrawId) : "",
      withdrawName: task.withdrawName || "",
      type: task.type === "swap" ? "swap" : "elect",
      status: "等待中",
      addedAt: Date.now()
    };
    var idx = find(item.electId);
    if (idx === -1) {
      items.push(item);
    } else {
      item.addedAt = items[idx].addedAt;
      items[idx] = item;
    }
    persist();
    return true;
  }

  function remove(electId) {
    var idx = find(String(electId));
    if (idx === -1) return false;
    items.splice(idx, 1);
    persist();
    return true;
  }

  // 更新某任务状态（执行器驱动：等待中/抢课中/已完成/已满/待指定/失败）。
  function setStatus(electId, status) {
    var idx = find(String(electId));
    if (idx === -1) return false;
    if (items[idx].status === status) return true;
    items[idx].status = status;
    persist();
    return true;
  }

  function clear() {
    items = [];
    persist();
  }

  function list() {
    return items.slice();
  }

  function onChange(cb) {
    if (typeof cb === "function") {
      listeners.push(cb);
      cb(items.slice());
    }
  }

  load();

  global.MYRatingQueue = {
    STORAGE_KEY: STORAGE_KEY,
    add: add,
    remove: remove,
    setStatus: setStatus,
    clear: clear,
    list: list,
    has: has,
    onChange: onChange,
    reload: load
  };
})(window);
