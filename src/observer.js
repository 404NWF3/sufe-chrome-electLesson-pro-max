(function initObserver(global) {
  function createObserver(onChange, options) {
    var config = options || {};
    var debounceMs = typeof config.debounceMs === "number" ? config.debounceMs : 180;
    var target = config.target || document.body;
    if (!target) return null;

    var timer = null;
    var observer = new MutationObserver(function (mutations) {
      if (!mutations || mutations.length === 0) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(function () {
        timer = null;
        onChange();
      }, debounceMs);
    });

    observer.observe(target, {
      childList: true,
      subtree: true,
      characterData: true
    });

    return observer;
  }

  global.MYRatingObserver = {
    createObserver: createObserver
  };
})(window);
