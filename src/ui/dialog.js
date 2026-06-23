(function initDialog(global) {
  // 通用模态弹窗 + 轻提示（toast）。仅用插件自有命名空间样式，不污染选课页。

  var OVERLAY_CLASS = "myrating-modal-overlay";
  var activeOverlay = null;

  // confirm({title, message(html-safe text), buttons:[{text,value,variant}]}) → Promise<value>
  // variant: 'primary' | 'default' | 'danger'。点遮罩/Esc 视为取消（resolve null）。
  function confirm(options) {
    var opts = options || {};
    closeActive();

    return new Promise(function (resolve) {
      var overlay = document.createElement("div");
      overlay.className = OVERLAY_CLASS;

      var box = document.createElement("div");
      box.className = "myrating-modal";

      if (opts.title) {
        var h = document.createElement("div");
        h.className = "myrating-modal-title";
        h.textContent = opts.title;
        box.appendChild(h);
      }

      var body = document.createElement("div");
      body.className = "myrating-modal-body";
      // 支持多行：用文本节点 + <br>，避免 innerHTML 注入。
      String(opts.message || "").split("\n").forEach(function (line, i) {
        if (i > 0) body.appendChild(document.createElement("br"));
        body.appendChild(document.createTextNode(line));
      });
      box.appendChild(body);

      var footer = document.createElement("div");
      footer.className = "myrating-modal-footer";

      var buttons = opts.buttons && opts.buttons.length
        ? opts.buttons
        : [{ text: "确定", value: true, variant: "primary" }];

      buttons.forEach(function (btnDef) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "myrating-modal-btn myrating-modal-btn-" + (btnDef.variant || "default");
        btn.textContent = btnDef.text;
        btn.addEventListener("click", function () {
          cleanup();
          resolve(btnDef.value);
        });
        footer.appendChild(btn);
      });
      box.appendChild(footer);

      overlay.appendChild(box);
      document.body.appendChild(overlay);
      activeOverlay = overlay;

      function cleanup() {
        document.removeEventListener("keydown", onKey, true);
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        if (activeOverlay === overlay) activeOverlay = null;
      }
      function onKey(e) {
        if (e.key === "Escape") { cleanup(); resolve(null); }
      }
      overlay.addEventListener("click", function (e) {
        if (e.target === overlay) { cleanup(); resolve(null); }
      });
      document.addEventListener("keydown", onKey, true);
    });
  }

  function closeActive() {
    if (activeOverlay && activeOverlay.parentNode) {
      activeOverlay.parentNode.removeChild(activeOverlay);
    }
    activeOverlay = null;
  }

  function toast(message, kind) {
    var el = document.createElement("div");
    el.className = "myrating-toast myrating-toast-" + (kind || "info");
    el.textContent = message;
    document.body.appendChild(el);
    // 触发进入动画
    requestAnimationFrame(function () { el.classList.add("myrating-toast-show"); });
    setTimeout(function () {
      el.classList.remove("myrating-toast-show");
      setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 250);
    }, 2200);
  }

  global.MYRatingDialog = {
    confirm: confirm,
    toast: toast
  };
})(window);
