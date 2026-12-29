// Run from a local static server. No cookies, network API calls or form submissions.
(async function testUi() {
  const $ = selector => document.querySelector(selector);
  const $$ = selector => Array.from(document.querySelectorAll(selector));
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  function check(condition, description) {
    if (!condition) throw Error(description);
    const li = document.createElement("li");
    li.textContent = description;
    $("#checks").append(li);
  }
  async function waitFor(predicate) {
    for (let i = 0; i < 60; i++) {
      if (predicate()) return;
      await delay(30);
    }
    throw Error("超时 " + predicate);
  }
  function load(tag, url) {
    return new Promise((resolve, reject) => {
      const el = document.createElement(tag);
      if (tag === "script") el.src = "../" + url;
      else { el.rel = "stylesheet"; el.href = "../" + url; }
      el.onload = resolve;
      el.onerror = () => reject(Error("加载失败 " + url));
      document.head.append(el);
    });
  }

  location.hash = "/eams/stdElectCourse!defaultPage.action";
  let queries = 0;
  const nativeButton = $("input[type=submit]");
  nativeButton.addEventListener("click", () => queries++);
  const manifest = await (await fetch("../manifest.json")).json();
  const scripts = manifest.content_scripts[0];
  for (const path of scripts.css) await load("link", path);
  for (const path of scripts.js) await load("script", path);

  const rating = [];
  HTMLFormElement.prototype.submit = function () {
    rating.push([this.target, this.method, this.action, new FormData(this).get("searchterm")]);
  };
  const api = window.MYRatingEamsApi;
  api.queryStdCount = async () => ({ 410001: {sc: 38, lc: 40}, 410002: {sc: 40, lc: 40} });
  api.batchOperator = async () => { throw Error("意外提交"); };
  api.fetchAllLessons = async () => ({ lessons: [
    {id: "410001", name: "信息图表中的数据可视化", teachers: "陈明", code: "103469"},
    {id: "410002", name: "随机过程", teachers: "王林", code: "101000", schedules: [{weekday: 1, startUnit: 1, endUnit: 2}]}
  ] });
  const queue = window.MYRatingQueue;
  const first = "#lesson410001 ";
  const second = "#lesson410002 ";
  const button = first + ".myrating-queue-btn";
  const press = selector => $(selector).click();

  nativeButton.click();
  check(queries === 1 && nativeButton.matches(".myrating-query-text") && !$("#unrelated").className, "保留原生查询行为，样式仅作用于选课表");
  check($$(".myrating-course-actions").length === 2 && $$(".myrating-teacher-actions").length === 2,
    "每门课和教师列各有一组操作");
  check($$(".teacher .myrating-btn").length === 1 && $$(".myrating-btn").length === 5, "课程详情仅在教师姓名旁注入");
  const cell = $(button).closest("td").getBoundingClientRect();
  const control = $(first + ".myrating-course-actions").getBoundingClientRect();
  check(control.right <= cell.right && control.left >= $(first + "a").getBoundingClientRect().right,
    "长课名和操作区互不遮挡");
  press(first + ".myrating-btn");
  press(first + ".myrating-teacher-actions button");
  press(second + ".myrating-teacher-actions button");
  $$(".myrating-teachers button")[1].click();
  await waitFor(() => !$(".myrating-teachers"));
  press(second + ".myrating-teacher-actions button");
  window.dispatchEvent(new Event("resize"));
  check(!$(".myrating-teachers:popover-open"), "改变窗口尺寸后教师菜单关闭，不遗留悬浮项");
  press(".teacher button");
  check(rating.every(([target, method, action]) => target === "_blank" && method === "post" && action === MYRatingOpen.RESULTS_URL) &&
    rating.map(r => r[3]).join("|") === "信息图表中的数据可视化|陈明|林雨|李华", "课程、单教师、多教师、详情页的锐评表单目标和参数正确");

  press(".myrating-launcher");
  check(!!$(".myrating-panel-empty") && !$(".myrating-panel-controls").offsetHeight,
    "空队列只显示查课引导");
  press(second + ".myrating-queue-btn");
  check(!queue.list().length && $("dialog[open]").textContent.includes("宏观经济学"), "冲突课程不加入队列");
  press("dialog button");
  press(button);
  check($(button).getAttribute("aria-pressed") === "true" && $(".myrating-tab-count").textContent === "1", "表格加入同步更新勾选和计数");
  press('[data-act="refresh"]');
  await waitFor(() => $(".myrating-seat-open"));
  check($(".myrating-seat").textContent.includes("余 2 位"), "余量与已选人数分开显示");
  press('[data-tab="search"]');
  const input = $(".myrating-search-input");
  input.value = "陈明";
  input.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", isComposing: true}));
  check(!$(".myrating-search-btn").disabled, "输入法确认候选字不触发查课");
  input.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter"}));
  await waitFor(() => $(".myrating-search-add"));
  check($$(".myrating-search-row").length === 1 && $(".myrating-search-add").textContent === "已加入", "按教师查课并同步已加入状态");
  press(".myrating-search-add");
  check(!queue.list().length && $(button).getAttribute("aria-pressed") === "false", "从查课结果移除时原表复位");
  input.value = "101000";
  press(".myrating-search-btn");
  await waitFor(() => $(".myrating-search-add"));
  press(".myrating-search-add");
  check($("dialog[open]").textContent.includes("随机过程") && !queue.list().length, "按代码查询时同样检测时间冲突");
  press("dialog[open] button");
  input.value = "无此课程";
  press(".myrating-search-btn");
  await waitFor(() => $(".myrating-search-empty"));
  check($(".myrating-search-empty").textContent.includes("没有找到"), "无匹配时提示更换关键词");
  api.fetchAllLessons = async () => { throw Error("演示异常"); };
  press(".myrating-search-btn");
  await waitFor(() => $(".myrating-search-status-error"));
  check(!$(".myrating-search-btn").disabled, "查询失败后可以重试");

  press('[data-tab="queue"]');
  press(button);
  press('[data-act="clear"]');
  press("dialog[open] .myrating-modal-btn-default");
  await waitFor(() => !$("dialog"));
  check(queue.has("410001"), "取消清空时队列保持不变");
  press(".myrating-row-remove");
  check(!queue.list().length && $(button).getAttribute("aria-pressed") === "false", "面板移除同步原表");
  const teacher = $(first + ".myrating-teacher-cell");
  teacher.textContent = "新教师";
  await waitFor(() => teacher.querySelector("button"));
  teacher.append("、吴欣");
  await waitFor(() => teacher.querySelector('[aria-haspopup="dialog"]'));
  check(teacher.querySelectorAll("button").length === 1, "异步替换教师时去重并更新查询项");

  queue.add({electId: "410002", electName: "模拟满员课程"});
  press('[data-act="start"]');
  await waitFor(() => $(".myrating-seat-full"));
  press('[data-tab="search"]');
  check($('[data-act="stop"]').offsetHeight > 0, "查课过程中仍可停止");
  press('[data-act="stop"]');
  check(!MYRatingPanel.isRunning() && !MYRatingRunner.isRunning(), "运行状态与停止操作同步");
  $("#summary").textContent = "全部通过 · " + $$("#checks li").length + " 项";
})().catch(error => {
  document.querySelector("#summary").textContent = "失败 · " + error.message;
  console.error(error);
});
