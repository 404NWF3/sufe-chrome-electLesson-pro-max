(function initSchedule(global) {
  // 解析「时间安排」并与课表（#courseTable）已占用格子比对，检测时间冲突。
  //
  // 课程列表行的时间单元格示例（innerText）：
  //   "1-16周\n星期三 11-12节 科研实验大楼B105"
  // 课表已选格子示例：
  //   <td class="electableCell defaultElected" unit="6" weekday="1" title="货币银行学（选修）">…</td>
  //   → weekday=1..7（一~日），unit=1..14（第几节）

  var WD_TEXT = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"];

  var WEEKDAY_MAP = {
    "一": 1, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "日": 7, "天": 7
  };

  // 列表可能显示“星期三 11-12节”“周五第 3 至 4 节”或“星期一 6节”。
  var ARRANGE_REGEX = /(?:星期|周)\s*([一二三四五六日天])\s*第?\s*(\d{1,2})(?:\s*[-–—~～至]\s*(\d{1,2}))?\s*节/g;

  // 把时间文本解析成占用单元 [{weekday, unit}, ...]
  function parseScheduleText(text) {
    var slots = [];
    if (!text) return slots;
    var s = String(text);
    var m;
    ARRANGE_REGEX.lastIndex = 0;
    while ((m = ARRANGE_REGEX.exec(s)) !== null) {
      var weekday = WEEKDAY_MAP[m[1]];
      if (!weekday) continue;
      var start = parseInt(m[2], 10);
      var end = m[3] ? parseInt(m[3], 10) : start;
      if (isNaN(start)) continue;
      if (isNaN(end) || end < start) end = start;
      for (var u = start; u <= end; u += 1) {
        slots.push({ weekday: weekday, unit: u });
      }
    }
    return slots;
  }

  // 把 {weekday, startUnit, endUnit} 展开成 findConflicts 需要的 [{weekday, unit}]。
  function expandSchedules(schedules) {
    var slots = [];
    (schedules || []).forEach(function (s) {
      if (s.weekday == null || s.startUnit == null || s.endUnit == null) return;
      for (var u = s.startUnit; u <= s.endUnit; u += 1) {
        slots.push({ weekday: s.weekday, unit: u });
      }
    });
    return slots;
  }

  function formatSchedules(schedules) {
    if (!schedules || !schedules.length) return "时间未排";
    return schedules.map(function (s) {
      var wd = WD_TEXT[s.weekday] || ("周" + s.weekday);
      var unit = s.startUnit === s.endUnit
        ? (s.startUnit + "节")
        : (s.startUnit + "-" + s.endUnit + "节");
      var room = s.rooms ? (" " + s.rooms) : "";
      return wd + " " + unit + room;
    }).join("；");
  }

  // 课次可能分列展示，title 有时存放完整安排，有时只有地点。
  function getRowScheduleText(row) {
    if (!row) return "";
    var cells = row.querySelectorAll("td");
    var parts = new Set();
    for (var i = 0; i < cells.length; i += 1) {
      [cells[i].title, cells[i].textContent].forEach(function (text) {
        if (text && text.includes("节") && /(?:星期|周)\s*[一二三四五六日天]/.test(text)) parts.add(text.trim());
      });
    }
    return Array.from(parts).join("\n");
  }

  // 读取课表已占用格子：返回 { "weekday-unit": 课程名 }
  function getOccupiedSlots(root) {
    var scope = (root && root.querySelectorAll) ? root : document;
    var grid = scope.querySelector("#courseTable") || document.getElementById("courseTable");
    var occupied = {};
    if (!grid) return occupied;
    var cells = grid.querySelectorAll(".electableCell.defaultElected, .electableCell.elected");
    Array.prototype.forEach.call(cells, function (cell) {
      var weekday = cell.getAttribute("weekday");
      var unit = cell.getAttribute("unit");
      if (!weekday || !unit) return;
      var name = (cell.getAttribute("title") || cell.textContent || "").trim();
      occupied[weekday + "-" + unit] = name.replace(/[（(](必修|选修|限选|任选|公选)[)）]\s*$/, "").trim() || "已选课程";
    });
    return occupied;
  }

  // 检测候选课程与课表的冲突，返回冲突课程名列表（去重）+ 命中格子。
  function findConflicts(scheduleSlots, occupiedMap) {
    var hits = [];
    var seenNames = new Set();
    var seenSlots = new Set();
    (scheduleSlots || []).forEach(function (slot) {
      var key = slot.weekday + "-" + slot.unit;
      if (!seenSlots.has(key) && occupiedMap && Object.prototype.hasOwnProperty.call(occupiedMap, key)) {
        var name = occupiedMap[key];
        hits.push({ weekday: slot.weekday, unit: slot.unit, name: name });
        seenNames.add(name);
        seenSlots.add(key);
      }
    });
    return {
      hasConflict: hits.length > 0,
      hits: hits,
      conflictNames: Array.from(seenNames)
    };
  }

  // 仅合并同一门课、同一天的连续节次，避免把不相邻的冲突拼成一个时间段。
  function formatConflicts(conflict) {
    var ranges = [];
    var sorted = conflict.hits.slice().sort(function (a, b) {
      return a.weekday - b.weekday || a.unit - b.unit;
    });
    sorted.forEach(function (hit) {
      var last = ranges[ranges.length - 1];
      if (last && last.name === hit.name && last.weekday === hit.weekday && last.end + 1 === hit.unit) {
        last.end = hit.unit;
      } else {
        ranges.push({ name: hit.name, weekday: hit.weekday, start: hit.unit, end: hit.unit });
      }
    });
    return ranges.map(function (r) {
      var units = r.start === r.end ? r.start : r.start + "–" + r.end;
      return r.name + " · " + WD_TEXT[r.weekday] + "第 " + units + " 节";
    }).join("\n");
  }

  // 便捷入口：给一行，直接判断它与当前课表是否冲突。
  function checkRowConflict(row, root, occupied) {
    var text = getRowScheduleText(row);
    var slots = parseScheduleText(text);
    var result = findConflicts(slots, occupied || getOccupiedSlots(root));
    result.scheduleText = text;
    result.slots = slots;
    return result;
  }

  global.MYRatingSchedule = {
    WEEKDAY_MAP: WEEKDAY_MAP,
    parseScheduleText: parseScheduleText,
    expandSchedules: expandSchedules,
    formatSchedules: formatSchedules,
    formatConflicts: formatConflicts,
    getRowScheduleText: getRowScheduleText,
    getOccupiedSlots: getOccupiedSlots,
    findConflicts: findConflicts,
    checkRowConflict: checkRowConflict
  };
})(window);
