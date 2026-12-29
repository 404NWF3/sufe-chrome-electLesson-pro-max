(function initObserver(global) {
  function createObserver(onChange, options) {
    var config = options || {};
    var debounceMs = typeof config.debounceMs === "number" ? config.debounceMs : 180;
    var target = config.target || document.body;
    if (!target) return null;

    var timer = null;
    // Polling, tooltips and search results must not trigger another scan of the host grid.
    var ui = ".myrating-panel,.myrating-launcher,.myrating-control,.myrating-modal,.myrating-tip,.myrating-toast,.myrating-teachers";
    function isUi(node) {
      var el = node.nodeType === 1 ? node : node.parentElement;
      return el && el.closest(ui);
    }
    var observer = new MutationObserver(function (mutations) {
      var changed = mutations.some(function (m) {
        // 原站有时只切换已选单元格的 class 或 title，不替换任何节点。
        if (m.type === "attributes") {
          return !!m.target.closest("#courseTable") ||
            (m.attributeName === "title" && m.target.matches("#electableLessonList_data td"));
        }
        if (isUi(m.target)) return false;
        return m.type === "characterData" ||
          Array.from(m.addedNodes).some(function (node) { return !isUi(node); }) ||
          Array.from(m.removedNodes).some(function (node) { return !isUi(node); });
      });
      if (!changed) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () {
        timer = null;
        onChange();
      }, debounceMs);
    });

    observer.observe(target, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "title", "weekday", "unit"],
      characterData: true
    });

    return observer;
  }

  global.MYRatingObserver = {
    createObserver: createObserver
  };
})(window);
