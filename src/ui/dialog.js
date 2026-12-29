(function initDialog(global) {
  // Native modal focus containment, Escape and focus return to the opening button.
  var active = null;
  var currentToast = null;

  function confirm(options) {
    var opts = options || {};
    if (active) active.close();
    return new Promise(function (resolve) {
      var box = document.createElement("dialog");
      box.className = "myrating-modal";
      box.setAttribute("aria-labelledby", "myrating-modal-title");
      box.setAttribute("aria-describedby", "myrating-modal-body");
      box.innerHTML =
        '<div class="myrating-modal-title" id="myrating-modal-title"></div>' +
        '<div class="myrating-modal-body" id="myrating-modal-body"></div>' +
        '<div class="myrating-modal-footer"></div>';
      box.querySelector(".myrating-modal-title").textContent = opts.title || "请确认";
      box.querySelector(".myrating-modal-body").textContent = opts.message || "";
      var footer = box.querySelector(".myrating-modal-footer");
      var buttons = opts.buttons && opts.buttons.length
        ? opts.buttons
        : [{ text: "确定", value: true, variant: "primary" }];
      var choice = null;
      buttons.forEach(function (def) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "myrating-modal-btn myrating-modal-btn-" + (def.variant || "default");
        btn.textContent = def.text;
        if (def.value == null && !opts.setup) btn.autofocus = true;
        btn.addEventListener("click", function () {
          choice = def.value;
          box.close();
        });
        footer.appendChild(btn);
      });
      if (opts.setup) opts.setup(box.querySelector(".myrating-modal-body"), footer.lastElementChild);
      box.addEventListener("close", function () {
        box.remove();
        if (active === box) active = null;
        resolve(choice);
      });
      box.addEventListener("click", function (e) {
        if (e.target !== box) return;
        var rect = box.getBoundingClientRect();
        if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) box.close();
      });
      document.body.appendChild(box);
      active = box;
      box.showModal();
    });
  }

  function showConflict(course, conflict, lessonId) {
    var weekdays = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"];
    var times = conflict.hits.map(function (hit) {
      return (weekdays[hit.weekday] || ("周" + hit.weekday)) + "第 " + hit.unit + " 节";
    });
    return confirm({
      title: "上课时间冲突",
      message: "「" + course + "」与已选的「" + conflict.conflictNames.join("」「") +
        "」上课时间重叠。\n" + times.join("、"),
      buttons: [
        { text: "取消", value: null },
        { text: "设置换课", value: true, variant: "primary" }
      ]
    }).then(function (ok) {
      if (ok) global.MYRatingSwap.open({ electId: lessonId, electName: course }, conflict);
    });
  }

  function toast(message, kind) {
    if (currentToast) currentToast.remove();
    var el = document.createElement("div");
    el.className = "myrating-toast myrating-toast-" + (kind || "info");
    el.setAttribute("role", "status");
    if (kind === "success") el.innerHTML = global.MYRatingIcons.icon("check");
    el.appendChild(document.createTextNode(message));
    document.body.appendChild(el);
    currentToast = el;
    setTimeout(function () {
      el.remove();
      if (currentToast === el) currentToast = null;
    }, 2200);
  }

  global.MYRatingDialog = { confirm: confirm, showConflict: showConflict, toast: toast };
})(window);
