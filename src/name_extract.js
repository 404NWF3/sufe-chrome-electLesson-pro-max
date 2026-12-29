(function initNameExtract(global) {
  var IGNORE_TOKENS = [
    "课程", "学分", "周次", "教室", "容量", "学院", "上课", "时间", "考试", "专业", "班级"
  ];

  var DEFAULT_SPLIT_REGEX = /[\n,，、;/；|]+/g;
  var BRACKET_CONTENT_REGEX = /[（(][^()（）]{0,20}[)）]/g;
  var MULTI_SPACE_REGEX = /\s+/g;
  var LEADING_TEACHER_LABEL_REGEX = /^(授课教师|任课教师|教师|老师)\s*[:：]\s*/;

  // High-confidence selectors first, with broad fallbacks for unknown table structures.
  var TEACHER_CONTAINER_SELECTORS = [
    'td.content[colspan="5"]',
    '[data-title*="教师"]',
    '[data-label*="教师"]',
    '[title*="教师"]',
    'td[aria-label*="教师"]',
    'th[aria-label*="教师"]',
    '.teacher',
    '.teacher-name',
    '.course-teacher',
    '.grid .cell'
  ];

  function normalizeTeacherFragment(rawText) {
    if (!rawText) return "";
    var text = String(rawText).replace(LEADING_TEACHER_LABEL_REGEX, "");
    text = text.replace(BRACKET_CONTENT_REGEX, "");
    text = text.replace(/[^\S\n]+/g, " ").trim();
    return text;
  }

  function splitTeacherNames(rawText) {
    var cleaned = normalizeTeacherFragment(rawText);
    if (!cleaned) return [];

    return cleaned
      .split(DEFAULT_SPLIT_REGEX)
      .map(function (part) {
        return part.trim();
      })
      .filter(Boolean)
      .map(function (part) {
        return part.replace(/^[-:：]+/, "").trim();
      })
      .filter(Boolean)
      .filter(isLikelyTeacherName);
  }

  function isLikelyTeacherName(text) {
    if (!text) return false;
    if (text.length < 2 || text.length > 16) return false;
    if (/\d/.test(text)) return false;

    var hasChinese = /[\u4e00-\u9fff]/.test(text);
    var hasLatin = /[A-Za-z]/.test(text);
    if (!hasChinese && !hasLatin) return false;

    var normalized = text.replace(MULTI_SPACE_REGEX, "").trim();
    if (normalized.length < 2 || /^(授课教师|任课教师|教师|老师)[:：]?$/.test(normalized)) return false;

    for (var i = 0; i < IGNORE_TOKENS.length; i += 1) {
      if (text.indexOf(IGNORE_TOKENS[i]) !== -1) return false;
    }

    if (/^[A-Za-z\s.]{2,20}$/.test(text)) return true;
    return /[\u4e00-\u9fff]{2,6}/.test(text);
  }

  function extractTeachersFromElement(element) {
    if (!element || element.nodeType !== 1) return [];

    // Avoid reading rendered line wraps or button labels as part of a teacher's name.
    var text = Array.from(element.childNodes).map(function (child) {
      if (child.nodeType === 1 && child.classList.contains("myrating-control")) return "";
      return child.nodeName === "BR" ? "\n" : child.textContent;
    }).join("").trim();
    if (!text) return [];

    var names = splitTeacherNames(text);
    return unique(names);
  }

  function getCandidateElements(root) {
    var scope = root && root.querySelectorAll ? root : document;
    var selector = TEACHER_CONTAINER_SELECTORS.join(",");
    var nodes = Array.prototype.slice.call(scope.querySelectorAll(selector));
    var tableTeacherCells = getTeacherCellsFromTables(scope);
    nodes = uniqueElements(nodes.concat(tableTeacherCells));

    return Array.prototype.filter.call(nodes, function (el) {
      if (!el || !el.textContent) return false;
      if (el.closest(".myrating-control, .myrating-panel, .myrating-modal, .myrating-teachers")) return false;
      // 选课列表行（tr#lessonNNN）的教师/课程锐评由 inject_buttons 统一处理，避免重复注入。
      if (el.closest && el.closest('tr[id^="lesson"]')) return false;
      var text = el.textContent.trim();
      if (!text || text.length > 64) return false;

      if (/教师|老师/.test(text)) return true;
      if (!hasTeacherContext(el)) return false;
      var names = splitTeacherNames(text);
      return names.length > 0;
    });
  }

  function getTeacherCellsFromTables(scope) {
    var tables = scope.querySelectorAll("table");
    var result = [];

    Array.prototype.forEach.call(tables, function (table) {
      var teacherIndex = findTeacherColumnIndex(table);
      if (teacherIndex < 0) return;

      var rows = table.querySelectorAll("tr");
      Array.prototype.forEach.call(rows, function (row) {
        var cells = row.querySelectorAll("td");
        if (!cells || cells.length === 0) return;
        if (teacherIndex >= cells.length) return;
        var cell = cells[teacherIndex];
        if (cell) result.push(cell);
      });
    });

    return result;
  }

  function findTeacherColumnIndex(table) {
    if (!table) return -1;
    var headerRows = table.querySelectorAll("thead tr, tr");

    for (var r = 0; r < headerRows.length; r += 1) {
      var row = headerRows[r];
      var headerCells = row.querySelectorAll("th, td");
      if (!headerCells || headerCells.length === 0) continue;

      for (var i = 0; i < headerCells.length; i += 1) {
        var text = (headerCells[i].textContent || "").replace(/\s+/g, "");
        if (text === "教师" || text.indexOf("教师") !== -1) return i;
      }

      // Stop early once non-header body rows start.
      if (row.querySelectorAll("td").length > 0 && row.querySelectorAll("th").length === 0) break;
    }

    return -1;
  }

  function hasTeacherContext(el) {
    if (!el || el.nodeType !== 1) return false;
    var current = el;
    var depth = 0;
    while (current && depth < 4) {
      var text = (current.textContent || "").slice(0, 120);
      if (/教师|老师|任课/.test(text)) return true;

      var attrs = [
        current.getAttribute("data-title"),
        current.getAttribute("data-label"),
        current.getAttribute("title"),
        current.getAttribute("aria-label"),
        current.className
      ]
        .filter(Boolean)
        .join(" ");
      if (/教师|老师|teacher/i.test(attrs)) return true;

      current = current.parentElement;
      depth += 1;
    }
    return false;
  }

  function unique(arr) {
    var set = new Set();
    var result = [];
    arr.forEach(function (item) {
      if (!set.has(item)) {
        set.add(item);
        result.push(item);
      }
    });
    return result;
  }

  function uniqueElements(arr) {
    var set = new Set();
    var result = [];
    arr.forEach(function (item) {
      if (!item || item.nodeType !== 1) return;
      if (!set.has(item)) {
        set.add(item);
        result.push(item);
      }
    });
    return result;
  }

  global.MYRatingNameExtract = {
    getCandidateElements: getCandidateElements,
    extractTeachersFromElement: extractTeachersFromElement,
    normalizeTeacherFragment: normalizeTeacherFragment,
    splitTeacherNames: splitTeacherNames
  };
})(window);
