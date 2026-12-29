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

  // 匹配 "星期三 11-12节" / "周五 3-4节" / "星期一 6节"
  var ARRANGE_REGEX = /(?:星期|周)([一二三四五六日天])\s*(\d{1,2})(?:\s*-\s*(\d{1,2}))?\s*节/g;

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

  // 从课程列表行里取出时间文本（含 "节" 的单元格）。
  function getRowScheduleText(row) {
    if (!row) return "";
    var cells = row.querySelectorAll("td");
    for (var i = 0; i < cells.length; i += 1) {
      var t = (cells[i].getAttribute("title") || cells[i].textContent || "");
      if (/节/.test(t) && /(星期|周)[一二三四五六日天]/.test(t)) {
        return t;
      }
    }
    return "";
  }

  // 读取课表已占用格子：返回 { "weekday-unit": 课程名 }
  function getOccupiedSlots(root) {
    var scope = (root && root.querySelectorAll) ? root : document;
    var grid = scope.querySelector("#courseTable") || document.getElementById("courseTable");
    var occupied = {};
    if (!grid) return occupied;
    var cells = grid.querySelectorAll(".electableCell.defaultElected");
    Array.prototype.forEach.call(cells, function (cell) {
      var weekday = cell.getAttribute("weekday");
      var unit = cell.getAttribute("unit");
      if (!weekday || !unit) return;
      var name = (cell.getAttribute("title") || cell.textContent || "").trim();
      occupied[weekday + "-" + unit] = name || "已选课程";
    });
    return occupied;
  }

  // 检测候选课程与课表的冲突，返回冲突课程名列表（去重）+ 命中格子。
  function findConflicts(scheduleSlots, occupiedMap) {
    var hits = [];
    var seenNames = {};
    (scheduleSlots || []).forEach(function (slot) {
      var key = slot.weekday + "-" + slot.unit;
      if (occupiedMap && Object.prototype.hasOwnProperty.call(occupiedMap, key)) {
        var name = occupiedMap[key];
        hits.push({ weekday: slot.weekday, unit: slot.unit, name: name });
        seenNames[name] = true;
      }
    });
    return {
      hasConflict: hits.length > 0,
      hits: hits,
      conflictNames: Object.keys(seenNames)
    };
  }

  // 便捷入口：给一行，直接判断它与当前课表是否冲突。
  function checkRowConflict(row, root) {
    var text = getRowScheduleText(row);
    var slots = parseScheduleText(text);
    var occupied = getOccupiedSlots(root);
    var result = findConflicts(slots, occupied);
    result.scheduleText = text;
    result.slots = slots;
    return result;
  }

  global.MYRatingSchedule = {
    WEEKDAY_MAP: WEEKDAY_MAP,
    parseScheduleText: parseScheduleText,
    expandSchedules: expandSchedules,
    formatSchedules: formatSchedules,
    getRowScheduleText: getRowScheduleText,
    getOccupiedSlots: getOccupiedSlots,
    findConflicts: findConflicts,
    checkRowConflict: checkRowConflict
  };
})(window);
