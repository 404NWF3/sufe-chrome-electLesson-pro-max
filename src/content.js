(function contentBootstrap(global) {
  var CONTROL_CLASS = "myrating-control";
  var BUTTON_CLASS = "myrating-btn";
  var SIGNATURE_ATTR = "data-myrating-signature";
  var ALLOWED_PATH_PATTERNS = [
    /\/eams\/stdElectCourse!defaultPage\.action/i,
    /\/eams\/allTeachTaskSearch!info\.action/i
  ];

  function init() {
    if (!global.MYRatingNameExtract || !global.MYRatingOpen || !global.MYRatingObserver) {
      return;
    }
    if (!isAllowedPage()) return;

    scanAndInject(document);
    injectCourseButtons(document);
    mountPanel();

    global.MYRatingObserver.createObserver(function () {
      scanAndInject(document);
      injectCourseButtons(document);
    });
  }

  // 挂载抢课台悬浮面板（Phase 2）；模块缺失时静默跳过。
  function mountPanel() {
    if (global.MYRatingPanel) global.MYRatingPanel.mount();
  }

  // 注入「+选课队列」按钮（愿望二）；模块缺失时静默跳过，不影响教师锐评注入。
  function injectCourseButtons(root) {
    if (global.MYRatingInjectButtons) {
      global.MYRatingInjectButtons.injectCourseButtons(root);
    }
  }

  function isAllowedPage() {
    var url = global.location ? global.location.href : "";
    return ALLOWED_PATH_PATTERNS.some(function (pattern) {
      return pattern.test(url);
    });
  }

  function scanAndInject(root) {
    var extractor = global.MYRatingNameExtract;
    var elements = extractor.getCandidateElements(root);

    elements.forEach(function (el) {
      if (!el || el.closest("." + CONTROL_CLASS)) return;

      var names = extractor.extractTeachersFromElement(el);
      if (!names.length) return;

      var signature = names.join("|");
      if (el.getAttribute(SIGNATURE_ATTR) === signature) return;
      el.setAttribute(SIGNATURE_ATTR, signature);

      removeExistingControl(el);
      injectControl(el, names);
    });
  }

  function injectControl(hostElement, names) {
    var control = document.createElement("span");
    control.className = CONTROL_CLASS;

    names.forEach(function (name) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = BUTTON_CLASS;
      btn.dataset.teacher = name;
      btn.title = "查看「" + name + "」在上财锐评的评价";
      btn.setAttribute("aria-label", "查看教师" + name + "在上财锐评的评价");
      btn.textContent = "锐评";

      btn.addEventListener("click", function (event) {
        event.preventDefault();
        event.stopPropagation();
        global.MYRatingOpen.openRating(name, "post");
      });

      control.appendChild(btn);
    });

    hostElement.appendChild(control);
  }

  function removeExistingControl(hostElement) {
    var current = hostElement.querySelector("." + CONTROL_CLASS);
    if (current) current.remove();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})(window);
