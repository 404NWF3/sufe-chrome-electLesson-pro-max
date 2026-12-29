(function initQueue(global) {
  // 每个目标教学班对应一个任务。换课额外绑定原教学班和选课轮次。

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
      // 刷新页面会丢失在途请求的回执，不能据此重发退选指令。
      items.forEach(function (item) {
        if (item.type === "swap" && /^(抢课中|换课中)$/.test(item.status)) item.status = "待核对";
      });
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

  function inFlight(electId) {
    var runner = global.MYRatingRunner;
    return runner && runner.isSubmitting(electId);
  }

  // 编辑和执行使用同一份校验。任何待执行的任务都不能依赖另一项任务去退课。
  function problem(task) {
    var swap = task.type === "swap";
    if (swap) {
      if (!/^[1-9]\d*$/.test(task.electId) || !/^[1-9]\d*$/.test(task.withdrawId)) {
        return "请选择一个选入教学班和一个退选教学班。";
      }
      if (String(task.electId) === String(task.withdrawId)) return "选入和退选不能是同一个教学班。";
      var profile = global.MYRatingSession.getProfileId();
      if (!profile || task.profileId !== profile) return "选课轮次不匹配，请在当前轮次重新设置换课。";
    }
    for (var i = 0; i < items.length; i += 1) {
      var other = items[i];
      if (other.status === "已完成" || other.electId === task.electId) continue;
      if (other.type === "swap" && other.withdrawId === task.electId) return "该教学班已在另一项换课任务中设为退选。";
      if (!swap) continue;
      if (other.electId === task.withdrawId) return "要退的课已在选课队列中，请先移除对应任务。";
      if (other.type === "swap" && other.withdrawId === task.withdrawId) return "同一个教学班不能在两项任务中重复退选。";
    }
    return "";
  }

  // 加入队列；按 electId 去重。已存在则用新数据覆盖（例如从 elect 升级为 swap）。
  function add(task) {
    if (!task || !task.electId) return false;
    var item = {
      electId: String(task.electId),
      electName: task.electName || "",
      type: task.type === "swap" ? "swap" : "elect",
      status: "等待中",
      addedAt: Date.now()
    };
    if (item.type === "swap") {
      if (global.MYRatingRunner && global.MYRatingRunner.isRunning()) return false;
      item.profileId = task.profileId;
      item.electTeacher = task.electTeacher || "";
      item.withdrawId = String(task.withdrawId || "");
      item.withdrawName = task.withdrawName || "";
      item.withdrawTeacher = task.withdrawTeacher || "";
    }
    if (inFlight(item.electId) || problem(item)) return false;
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
    if (idx === -1 || inFlight(String(electId))) return false;
    items.splice(idx, 1);
    persist();
    return true;
  }

  // 更新某任务状态（执行器驱动）。
  function setStatus(electId, status) {
    var idx = find(String(electId));
    if (idx === -1) return false;
    if (items[idx].status === status) return true;
    items[idx].status = status;
    persist();
    return true;
  }

  function clear() {
    if (inFlight()) return false;
    items = [];
    persist();
    return true;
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
    problem: problem,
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
