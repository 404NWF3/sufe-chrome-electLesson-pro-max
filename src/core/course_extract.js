(function initCourseExtract(global) {
  // 选课列表表体：tbody#electableLessonList_data，每门课一行 <tr id="lessonNNNNNN">。
  // electLessonId（唯一标识）= 6 位数字、通常 4 开头，出现在三处且一致：
  //   1. tr 的 id：  id="lesson416794"          → 去掉 "lesson" 前缀
  //   2. 操作链接：  <a id="416794" class="lessonListOperator" ...>
  //   3. onclick：   electCourseTable.tip.submit({lessonId: 416794, ...})
  // 注意：行内第 2 个 <td>（如 100976，1 开头）是「课程代码」，不是 electLessonId，必须避开。
  // 本模块只从 tr.id / 操作链接取 id，从不读那个 td，因此天生不会取错。

  var LESSON_TBODY_ID = "electableLessonList_data";
  var ROW_SELECTOR = 'tr[id^="lesson"]';
  var OPERATOR_SELECTOR = '.lessonListOperator, [onclick*="electCourseTable.tip.submit"]';
  var ELECT_ID_REGEX = /^\d{6}$/;
  var COURSE_NAME_LINK = 'a[href*="allTeachTaskSearch!info.action"]';

  function getRows(root) {
    var scope = (root && root.querySelectorAll) ? root : document;
    var tbody = scope.querySelector("#" + LESSON_TBODY_ID) ||
                document.getElementById(LESSON_TBODY_ID);
    var container = tbody || scope;
    return Array.prototype.slice.call(container.querySelectorAll(ROW_SELECTOR));
  }

  // 从单行解析 electLessonId：tr.id 为准，再用操作链接交叉校验。
  function extractLessonId(row, operator) {
    if (!row) return "";

    var fromTr = "";
    var idAttr = row.id || "";
    var m = idAttr.match(/lesson(\d{4,8})/i);
    if (m) fromTr = m[1];

    var fromOperator = "";
    var op = operator || row.querySelector(OPERATOR_SELECTOR);
    if (op) {
      if (op.id && ELECT_ID_REGEX.test(op.id)) {
        fromOperator = op.id;
      } else {
        var onclick = op.getAttribute("onclick") || "";
        var om = onclick.match(/lessonId\s*:\s*(\d{4,8})/);
        if (om) fromOperator = om[1];
      }
    }

    // tr.id 优先；缺失时退回操作链接。两者都在时以操作链接为准（它直接驱动选课请求）。
    var id = fromOperator || fromTr;
    return ELECT_ID_REGEX.test(id) ? id : (fromTr || fromOperator || "");
  }

  function extractCourseName(row) {
    if (!row) return "";
    var link = row.querySelector(COURSE_NAME_LINK);
    if (link) {
      var text = (link.textContent || "").trim();
      if (text) return text;
      var titleHost = link.closest("td");
      if (titleHost && titleHost.getAttribute("title")) {
        return titleHost.getAttribute("title").trim();
      }
    }
    return "";
  }

  // 定位「教师」列相对于首个有标签列（如「课程序号」）的可视列偏移，按表缓存。
  // 表头可能有 body 行没有的隐藏前导列（如 gridselect 复选框，colspan=2），
  // 故以「首个非空表头列」为锚点做相对定位，避免表头/表体列错位。
  function teacherColForTable(table) {
    if (!table) return -1;
    if (table.__myrTeacherCol !== undefined) return table.__myrTeacherCol;
    var result = -1;
    var headerRows = table.querySelectorAll("thead tr, tr");
    for (var r = 0; r < headerRows.length; r += 1) {
      var ths = headerRows[r].querySelectorAll(":scope > th");
      if (!ths.length) continue;
      var c = 0, anchor = -1, teacher = -1;
      for (var i = 0; i < ths.length; i += 1) {
        var span = parseInt(ths[i].getAttribute("colspan") || "1", 10) || 1;
        var txt = (ths[i].textContent || "").replace(/\s+/g, "");
        if (txt) {
          if (anchor < 0) anchor = c;
          if (txt === "教师") teacher = c;
        }
        c += span;
      }
      if (teacher >= 0 && anchor >= 0) { result = teacher - anchor; break; }
    }
    table.__myrTeacherCol = result;
    return result;
  }

  // 取本行教师单元格（按可视列号映射，计入 colspan，避免被「课程类别」等误命中）。
  function getTeacherCell(row) {
    var table = row.closest ? row.closest("table") : null;
    if (!table) return null;
    var target = teacherColForTable(table);
    if (target < 0) return null;
    var c = 0;
    var children = row.children;
    for (var i = 0; i < children.length; i += 1) {
      var el = children[i];
      if (el.tagName !== "TD") continue;
      var span = parseInt(el.getAttribute("colspan") || "1", 10) || 1;
      if (c <= target && target < c + span) return el;
      c += span;
    }
    return null;
  }

  // 操作链接所在的 td 即「操作」列，按钮注入点；课程名链接可作为「查课」注入点。
  function extractRow(row, operator) {
    operator = operator || row.querySelector(OPERATOR_SELECTOR);
    var lessonId = extractLessonId(row, operator);
    if (!lessonId) return null;

    var nameLink = row.querySelector(COURSE_NAME_LINK);

    return {
      lessonId: lessonId,
      courseName: extractCourseName(row),
      rowEl: row,
      nameLinkEl: nameLink || null,     // 「查课」按钮注入参考点
      teacherCellEl: getTeacherCell(row), // 教师「锐评」按钮注入参考点
      operatorEl: operator || null      // 「+加入队列」按钮注入参考点
    };
  }

  function extractAll(root) {
    var result = [];
    getRows(root).forEach(function (row) {
      var info = extractRow(row);
      if (info) result.push(info);
    });
    return result;
  }

  // 原站选课与退课可能共用操作列和样式，只有明确表示选入的操作才能进入换课。
  function getElectAction(target) {
    var op = target && target.closest && target.closest(OPERATOR_SELECTOR);
    if (!op || !op.closest("#" + LESSON_TBODY_ID) || op.matches(":disabled, [disabled], .disabled, [aria-disabled='true']")) return null;
    var image = op.querySelector("img");
    var label = op.textContent.trim() || op.value || op.alt || (image && (image.alt || image.title)) ||
      op.getAttribute("aria-label") || op.title || "";
    if (!/^(选课|选入|加选|选)$/.test(label.replace(/[\s\[\]【】]/g, ""))) return null;
    var row = op.closest(ROW_SELECTOR);
    return row && extractRow(row, op);
  }

  global.MYRatingCourseExtract = {
    LESSON_TBODY_ID: LESSON_TBODY_ID,
    getRows: getRows,
    extractLessonId: extractLessonId,
    extractCourseName: extractCourseName,
    getTeacherCell: getTeacherCell,
    getElectAction: getElectAction,
    extractRow: extractRow,
    extractAll: extractAll
  };
})(window);
