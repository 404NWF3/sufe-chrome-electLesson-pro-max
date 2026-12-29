(function initIcons(global) {
  // Only static, local artwork. Never interpolate lesson data into SVG.
  var paths = {
    rating: '<path d="M7 19.2 3 22l.8-5.8A8.6 8.6 0 0 1 2 11C2 5.9 6.2 2.5 12 2.5S22 5.9 22 11s-4.2 8.5-10 8.5a13 13 0 0 1-5-.3Z"/>' +
      '<path d="m12 5.4 1.65 3.38 3.75.55-2.7 2.63.63 3.72-3.33-1.76-3.33 1.76.63-3.72-2.7-2.63 3.75-.55Z" fill="currentColor" stroke="none"/>',
    plus: '<path d="M5 12h14M12 5v14"/>',
    swap: '<path d="M3 7h17l-4-4M21 17H4l4 4"/>',
    check: '<path d="m4 12 5 5L20 6"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    search: '<circle cx="10.6" cy="10.6" r="7.5"/><path d="m16.2 16.2 5 5"/>',
    refresh: '<path d="M20 4v6h-6M4 20v-6h6M4.2 9A8.3 8.3 0 0 1 20 10M4 14a8.3 8.3 0 0 0 15.8 1"/>',
    trash: '<path d="M3 6h18M6 6l1 14a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-14M9 6V3h6v3m-5 4v7m4-7v7"/>',
    play: '<path d="M6 4.7a1 1 0 0 1 1.55-.84l12 7.3a1 1 0 0 1 0 1.68l-12 7.3A1 1 0 0 1 6 19.3Z" fill="currentColor" stroke="currentColor"/>',
    stop: '<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/>',
    minus: '<path d="M5 12h14"/>',
    terminal: '<path d="m4 6 6 6-6 6m9 0h7"/>',
    queue: '<path d="M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1" stroke-width="2.2"/>',
    history: '<path d="M3 11a9 9 0 1 1 2.3 7M3 5v6h5M12 7v5l3 2"/>',
    chevron: '<path d="m6 9 6 6 6-6"/>',
    external: '<path d="M6 18 18 6M7 6h11v11"/>',
    book: '<path fill="currentColor" stroke="none" d="M1 5.1c4.3.1 7.3 1.1 10 3.3v13C8 19.6 5.3 18.8 1 18.8ZM23 5.1c-4.3.1-7.3 1.1-10 3.3v13c3-1.8 5.7-2.6 10-2.6Z"/><path stroke-width="1.7" d="M5 2.5a15 15 0 0 1 7 3.2 15 15 0 0 1 7-3.2"/>'
  };

  function icon(name) {
    return '<svg class="myrating-icon" aria-hidden="true" focusable="false" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
      paths[name] + '</svg>';
  }

  // A small engraved campus skyline for the draggable masthead.
  function campus() {
    var windows = "";
    for (var x = 43; x <= 245; x += 11) {
      if (x >= 100 && x <= 180) continue;
      windows += '<path transform="translate(' + x + ' 0)" d="M0 89V78a2.5 2.5 0 0 1 5 0v11ZM0 69V59h5v10Zm2.5 0V59m0 30V76M0 63h5M0 81h5"/>';
    }
    var columns = "";
    for (var i = 0; i < 6; i++) {
      columns += '<g transform="translate(' + (105 + i * 13) + ' 0)"><path fill="#f7fbff" d="M0 55h7v3H6l.5 28H7v3H0v-3h.5L1 58H0Z"/><path d="M1 58h5M0 86h7M4 60v24"/></g>';
    }
    var tree = '<path fill="#d4e4ff" d="M0 85q-6-3-3-8-4-4 1-8-1-6 5-6 3-8 9-2 7-2 7 5 6 2 4 9 5 6-1 9-2 5-10 2-7 4-12-1Z"/><path d="M10 96V72m0 11-6-7m6 5 6-10m-6 17 8-7"/>';
    return '<svg class="myrating-campus" aria-hidden="true" viewBox="0 0 250 98" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width=".92">' +
      '<path opacity=".55" d="M11 50h64m-51-4h12q1-4 6-3 6-10 16 0 6-1 7 3h6m101-16h49m-56 3h27M2 90h34"/>' +
      '<path stroke-width="1.3" d="M78 25q3-1 6 2 2-5 7-5m-31 9q3-1 5 2 1-3 5-4m25-15q2 0 4 2 1-3 4-3"/>' +
      '<path fill="#deebff" d="M35 98V52h215v46ZM28 52l20-10h183l23 10Z"/>' +
      '<path d="M32 55h218M35 72h215M35 91h215M42 48h190M48 45h177"/>' + windows +
      '<path fill="#c8dcff" d="M98 51h86v43H98Z"/><path fill="#8dacdf" stroke="none" d="M108 89V67a6 6 0 0 1 12 0v22Zm13 0V67a6 6 0 0 1 12 0v22Zm13 0V67a6 6 0 0 1 12 0v22Zm14 0V67a6 6 0 0 1 12 0v22Zm14 0V67a6 6 0 0 1 12 0v22Z"/>' +
      '<path fill="#eef5ff" d="M94 50l47-22 47 22-4 5H98Z"/><path d="M94 50h94m-80-3 33-15 33 15Zm-9 5h84M141 28V9"/>' +
      '<path fill="currentColor" d="M141 9c6-5 10 4 17 0v9c-5 4-12-4-17 0Z"/><circle cx="141" cy="41" r="3.3"/>' + columns +
      '<path fill="#ecf4ff" d="M100 89h82v3h4v3h5v3H90v-3h5v-3h5Z"/><path d="M100 92h82m-87 3h91M6 96h83m103 0h58"/>' +
      '<g transform="translate(17 9) scale(.9)">' + tree + '</g><g transform="translate(52 -12) scale(1.15)">' + tree +
      '</g><g transform="translate(195 7) scale(.94)">' + tree + '</g><g transform="translate(221 -15) scale(1.17)">' + tree + '</g></svg>';
  }

  global.MYRatingIcons = { icon: icon, campus: campus };
})(window);
