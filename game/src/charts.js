// BotArena — small inline-SVG charts (no library, no network).
// Each builder returns an SVG string the screens drop into the page.
(function (global) {
  'use strict';
  var BA = global.BotArena = global.BotArena || {};

  function esc(text) {
    return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  // Score race: running total per bot across all 60 orders of a duel
  // (playing 1 then the seat-swapped playing 2), with a marker at the
  // current step. seriesX / seriesY are cumulative totals per step,
  // starting at 0. The vertical divider is the seat swap.
  function scoreRaceChart(seriesX, seriesY, colorX, colorY, nameX, nameY, step) {
    var w = 560, h = 150, padL = 34, padR = 10, padT = 14, padB = 20;
    var maxV = 10;
    seriesX.concat(seriesY).forEach(function (v) { if (v > maxV) maxV = v; });
    maxV = Math.ceil(maxV / 10) * 10;
    var n = seriesX.length - 1; // steps 0..60
    function px(i) { return padL + (w - padL - padR) * (i / n); }
    function py(v) { return padT + (h - padT - padB) * (1 - v / maxV); }
    function line(series, color, upto) {
      var pts = [];
      for (var i = 0; i <= upto && i < series.length; i++) pts.push(px(i).toFixed(1) + ',' + py(series[i]).toFixed(1));
      return '<polyline fill="none" stroke="' + color + '" stroke-width="2.5" ' +
        'stroke-linejoin="round" points="' + pts.join(' ') + '"/>';
    }
    var grid = '';
    for (var g = 0; g <= maxV; g += Math.max(10, maxV / 4)) {
      grid += '<line x1="' + padL + '" y1="' + py(g) + '" x2="' + (w - padR) + '" y2="' + py(g) +
        '" stroke="#2a3350" stroke-width="1"/>' +
        '<text x="' + (padL - 5) + '" y="' + (py(g) + 4) + '" fill="#8fa3c8" font-size="10" text-anchor="end">' + g + '</text>';
    }
    var swapX = px(30);
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" class="chart" role="img" ' +
      'aria-label="Running score: ' + esc(nameX) + ' vs ' + esc(nameY) + '">' + grid +
      '<line x1="' + swapX + '" y1="' + padT + '" x2="' + swapX + '" y2="' + (h - padB) +
      '" stroke="#54628c" stroke-dasharray="4 4"/>' +
      '<text x="' + (swapX + 4) + '" y="' + (padT + 2) + '" fill="#8fa3c8" font-size="10">seats swap</text>' +
      '<text x="' + padL + '" y="' + (h - 5) + '" fill="#8fa3c8" font-size="10">playing 1 · orders 1-30</text>' +
      '<text x="' + (w - padR) + '" y="' + (h - 5) + '" fill="#8fa3c8" font-size="10" text-anchor="end">playing 2 · seats swapped</text>' +
      line(seriesX, colorX, step) + line(seriesY, colorY, step) +
      '<circle cx="' + px(step) + '" cy="' + py(seriesX[step]) + '" r="4" fill="' + colorX + '"/>' +
      '<circle cx="' + px(step) + '" cy="' + py(seriesY[step]) + '" r="4" fill="' + colorY + '"/>' +
      '</svg>';
  }

  // Bid bars for one order: cost line, ceiling line, both bids as bars.
  // Invalid bids are hatched by colour (muted red) and labelled.
  function bidBarsChart(rec, nameA, nameB, colorA, colorB) {
    var w = 560, h = 118, padL = 92, padR = 46;
    var maxV = Math.max(rec.ceiling, rec.bidA || 0, rec.bidB || 0, rec.cost) + 2;
    function px(v) { return padL + (w - padL - padR) * (v / maxV); }
    function bar(y, label, bid, valid, color, won) {
      var out = '<text x="' + (padL - 8) + '" y="' + (y + 15) + '" fill="#dbe6ff" font-size="12" ' +
        'text-anchor="end" font-weight="600">' + esc(label) + '</text>';
      if (bid === null) {
        out += '<text x="' + (padL + 4) + '" y="' + (y + 15) + '" fill="#8fa3c8" font-size="12">pass — no bid</text>';
        return out;
      }
      var fill = valid ? color : '#5a3040';
      out += '<rect x="' + padL + '" y="' + y + '" width="' + Math.max(2, px(bid) - padL) +
        '" height="20" rx="4" fill="' + fill + '"' + (won ? ' stroke="#ffffff" stroke-width="2"' : '') + '/>' +
        '<text x="' + (px(bid) + 6) + '" y="' + (y + 15) + '" fill="' + (valid ? '#ffffff' : '#ff9db0') +
        '" font-size="13" font-weight="700">' + bid + (valid ? '' : ' invalid') + (won ? ' ★ wins' : '') + '</text>';
      return out;
    }
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" class="chart" role="img" aria-label="Bid comparison">' +
      bar(8, nameA + ' (A)', rec.bidA, rec.validA, colorA, rec.winnerSeat === 'A') +
      bar(40, nameB + ' (B)', rec.bidB, rec.validB, colorB, rec.winnerSeat === 'B') +
      '<line x1="' + px(rec.cost) + '" y1="2" x2="' + px(rec.cost) + '" y2="68" stroke="#ff7a7a" stroke-width="2" stroke-dasharray="4 3"/>' +
      '<line x1="' + px(rec.ceiling) + '" y1="2" x2="' + px(rec.ceiling) + '" y2="68" stroke="#7dffcb" stroke-width="2" stroke-dasharray="4 3"/>' +
      '<text x="' + px(rec.cost) + '" y="84" fill="#ff9d9d" font-size="11" text-anchor="middle">cost ' + rec.cost + ' (bid must be above)</text>' +
      '<text x="' + px(rec.ceiling) + '" y="100" fill="#7dffcb" font-size="11" text-anchor="middle">ceiling ' + rec.ceiling + '</text>' +
      '</svg>';
  }

  // Capacity pips: 24 slots, filled = remaining, spent shown dimmed with
  // the just-spent units highlighted when `spentNow` is given.
  function capacityPips(capacityLeft, capacityStart, color, spentNow) {
    var out = '<span class="pips" aria-label="capacity ' + capacityLeft + ' of ' + capacityStart + '">';
    for (var i = 0; i < capacityStart; i++) {
      var cls = 'pip';
      var style = '';
      if (i < capacityLeft) { cls += ' pip-on'; style = ' style="background:' + color + '"'; }
      else if (spentNow && i < capacityLeft + spentNow) cls += ' pip-just-spent';
      out += '<span class="' + cls + '"' + style + '></span>';
    }
    return out + '</span>';
  }

  // Horizontal score bars for the leaderboard / comparison tables.
  function scoreBar(value, maxValue, color) {
    var pct = maxValue > 0 ? Math.max(0, Math.min(100, (value / maxValue) * 100)) : 0;
    return '<span class="score-bar"><span class="score-bar-fill" style="width:' +
      pct.toFixed(1) + '%;background:' + color + '"></span></span>';
  }

  BA.escapeHtml = esc;
  BA.scoreRaceChart = scoreRaceChart;
  BA.bidBarsChart = bidBarsChart;
  BA.capacityPips = capacityPips;
  BA.scoreBar = scoreBar;
})(typeof window !== 'undefined' ? window : globalThis);
