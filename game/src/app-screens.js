// BotArena — the five screens, all driven live by the duel engine.
// Arena (live duel), Replay (move by move, with reasons), Leaderboard
// (round-robin), Version comparison, Developer (interface + log JSON).
// Nothing is hard-coded: every number on screen comes from runDuel /
// runLeaderboard / runVersionComparison on the stated seeds.
(function (global) {
  'use strict';
  var BA = global.BotArena;
  var esc = BA.escapeHtml;
  var doc = global.document;

  /* ---------------- shared helpers ---------------- */

  function botOptions(selectedId) {
    return BA.listBots().map(function (b) {
      return '<option value="' + b.id + '"' + (b.id === selectedId ? ' selected' : '') + '>' +
        esc(b.name) + '</option>';
    }).join('');
  }
  function botName(id) { return BA.getBot(id).name; }
  function botColor(id) { return BA.getBot(id).color; }

  // Flatten a duel log to 60 records in play order, and precompute the
  // running totals per bot (not per seat) after each step 0..60.
  function flatten(log) {
    var records = log.playings[0].records.concat(log.playings[1].records);
    var totalX = [0], totalY = [0];
    records.forEach(function (r, i) {
      var x = totalX[i], y = totalY[i];
      if (r.winnerBotId === log.botX) x += r.earned;
      if (r.winnerBotId === log.botY) y += r.earned;
      totalX.push(x); totalY.push(y);
    });
    return { records: records, totalX: totalX, totalY: totalY };
  }

  // Seat assignment at a step: playing 1 seats X=A, Y=B; playing 2 swaps.
  function seatsAt(log, step) {
    var playing = step <= 30 ? 1 : 2;
    return playing === 1
      ? { playing: 1, seatA: log.botX, seatB: log.botY }
      : { playing: 2, seatA: log.botY, seatB: log.botX };
  }

  // Capacity / score / wins inside the current playing, after `step` orders.
  function playingState(log, flat, step) {
    var s = seatsAt(log, step);
    var doneInPlaying = s.playing === 1 ? step : step - 30;
    var base = s.playing === 1 ? 0 : 30;
    var capA = BA.RULES.capacityStart, capB = BA.RULES.capacityStart;
    var scoreA = 0, scoreB = 0, wonA = 0, wonB = 0;
    if (doneInPlaying > 0) {
      var last = flat.records[base + doneInPlaying - 1];
      capA = last.capacityAfterA; capB = last.capacityAfterB;
      scoreA = last.scoreAfterA; scoreB = last.scoreAfterB;
      for (var i = 0; i < doneInPlaying; i++) {
        if (flat.records[base + i].winnerSeat === 'A') wonA++;
        if (flat.records[base + i].winnerSeat === 'B') wonB++;
      }
    }
    return { playing: s.playing, seatA: s.seatA, seatB: s.seatB, doneInPlaying: doneInPlaying,
      capA: capA, capB: capB, scoreA: scoreA, scoreB: scoreB, wonA: wonA, wonB: wonB };
  }

  function orderStrip(log, flat, step, dataAttr) {
    var chips = '';
    flat.records.forEach(function (r, i) {
      var cls = 'chip';
      if (i < step) cls += r.winnerBotId === log.botX ? ' done-x' : r.winnerBotId === log.botY ? ' done-y' : ' done-none';
      if (i === step - 1) cls += ' current';
      var label = (i % 30) + 1;
      chips += '<button class="' + cls + '" ' + dataAttr + '="' + (i + 1) + '" title="Playing ' +
        r.playing + ', order ' + label + ' (size ' + r.size + ', ceiling ' + r.ceiling + ')">' + label + '</button>';
    });
    return '<div class="order-strip">' + chips + '</div>' +
      '<div class="strip-legend">' +
      '<span><span class="sw" style="background:rgba(77,216,255,.55)"></span>' + esc(botName(log.botX)) + ' won</span>' +
      '<span><span class="sw" style="background:rgba(255,180,84,.55)"></span>' + esc(botName(log.botY)) + ' won</span>' +
      '<span><span class="sw" style="background:#232f57"></span>nobody (no valid bid)</span>' +
      '<span>rows: playing 1 (orders 1–30) then playing 2, seats swapped · click a chip to jump</span></div>';
  }

  function verdictLine(log, rec) {
    if (!rec) return 'Press play or step forward — both bots bid in secret on each order.';
    var head;
    if (rec.winnerBotId) {
      head = '<strong>' + esc(botName(rec.winnerBotId)) + '</strong> wins order ' + (rec.orderIndex + 1) +
        ' for <strong>+' + rec.earned + ' pts</strong> (bid ' +
        (rec.winnerSeat === 'A' ? rec.bidA : rec.bidB) + ' − cost ' + rec.cost + '), spends ' +
        rec.size + ' capacity.';
    } else {
      head = '<strong>Nobody</strong> wins order ' + (rec.orderIndex + 1) + ' — no points, no capacity spent.';
    }
    return head + ' <span class="why">Why: ' + esc(BA.reasonText(rec.reason)) + '.</span>';
  }

  function bidExplanation(log, rec, seat) {
    var botId = seat === 'A' ? (rec.playing === 1 ? log.botX : log.botY)
                             : (rec.playing === 1 ? log.botY : log.botX);
    var bid = seat === 'A' ? rec.bidA : rec.bidB;
    var valid = seat === 'A' ? rec.validA : rec.validB;
    var invalidReason = seat === 'A' ? rec.invalidReasonA : rec.invalidReasonB;
    var capBefore = seat === 'A' ? rec.capacityBeforeA : rec.capacityBeforeB;
    var won = rec.winnerSeat === seat;
    var text;
    if (bid === null) text = 'passed — submitted no bid.';
    else if (!valid) text = 'bid ' + bid + ' — ' + BA.reasonText(invalidReason) + '.';
    else if (won) text = 'bid ' + bid + ' (valid: cost ' + rec.cost + ' < ' + bid + ' ≤ ceiling ' +
      rec.ceiling + ', capacity ' + capBefore + ' ≥ size ' + rec.size + ') — wins, earns ' +
      rec.earned + ' pts.';
    else text = 'bid ' + bid + ' (valid) — beaten by ' +
      (rec.reason === 'tie-seat-priority' ? 'the fixed seat priority (Seat A wins equal bids).'
                                           : 'the lower valid bid.');
    return { botId: botId, won: won, valid: valid, bid: bid, text: text };
  }

  function orderStageHtml(log, flat, step, opts) {
    var rec = step > 0 ? flat.records[step - 1] : null;
    var next = step < 60 ? flat.records[step] : null;
    var shown = rec || next;
    var s = seatsAt(log, Math.max(step, 1));
    var title = rec
      ? 'Playing ' + rec.playing + ' · Order ' + (rec.orderIndex + 1) + ' of 30'
      : 'Ready — Playing 1 · Order 1 of 30 is next';
    var facts = shown
      ? '<span class="fact">size <strong>' + shown.size + '</strong> <span class="size-blocks">' +
        '▮'.repeat(shown.size) + '</span></span>' +
        '<span class="fact">ceiling <strong>' + shown.ceiling + ' pts</strong></span>' +
        '<span class="fact">cost <strong>' + shown.cost + ' pts</strong> (3/unit)</span>' +
        '<span class="fact">valid bid <strong>' + (shown.cost + 1) + '–' + shown.ceiling + '</strong></span>'
      : '';
    var chart = rec
      ? BA.bidBarsChart(rec, botName(s.seatA), botName(s.seatB), botColor(s.seatA), botColor(s.seatB))
      : '<p class="sub">Sealed bids appear here once the order is played. Neither bot sees the other\'s bid first.</p>';
    return '<div class="order-head"><span class="order-title">' + title + '</span>' +
      '<span class="order-facts">' + facts + '</span></div>' + chart +
      '<p class="verdict">' + verdictLine(log, rec) + '</p>' +
      (opts && opts.why && rec ? whyListHtml(log, rec) : '');
  }

  function whyListHtml(log, rec) {
    var a = bidExplanation(log, rec, 'A');
    var b = bidExplanation(log, rec, 'B');
    function li(x, seat) {
      var cls = x.won ? 'won' : (!x.valid && x.bid !== null ? 'invalid' : '');
      return '<li class="' + cls + '"><span class="who" style="color:' + botColor(x.botId) + '">' +
        esc(botName(x.botId)) + '</span> <span class="seat-badge' + (seat === 'A' ? ' tie' : '') +
        '">Seat ' + seat + (seat === 'A' ? ' · wins ties' : '') + '</span> ' +
        '<span class="reason">' + esc(x.text) + '</span></li>';
    }
    return '<ul class="why-list">' + li(a, 'A') + li(b, 'B') + '</ul>';
  }

  function botCardHtml(log, flat, step, which) {
    // which: 'X' (left) or 'Y' (right); cards stay with the bot, seats swap.
    var botId = which === 'X' ? log.botX : log.botY;
    var bot = BA.getBot(botId);
    var ps = playingState(log, flat, Math.max(step, 0));
    var inSeatA = ps.seatA === botId;
    var total = which === 'X' ? flat.totalX[step] : flat.totalY[step];
    var cap = inSeatA ? ps.capA : ps.capB;
    var playScore = inSeatA ? ps.scoreA : ps.scoreB;
    var won = inSeatA ? ps.wonA : ps.wonB;
    var rec = step > 0 ? flat.records[step - 1] : null;
    var spentNow = rec && rec.winnerBotId === botId ? rec.size : 0;
    var finished = step >= 60;
    var isWinner = finished && log.winnerBotId === botId;
    return '<div class="bot-card' + (isWinner ? ' is-winner' : '') + '" style="--bot-color:' + bot.color + '">' +
      '<div class="bc-head"><span class="bot-name">' + esc(bot.name) + (isWinner ? ' 🏆' : '') + '</span>' +
      '<span class="seat-badge' + (inSeatA ? ' tie' : '') + '">Seat ' + (inSeatA ? 'A · wins ties' : 'B') +
      ' · playing ' + ps.playing + '</span></div>' +
      '<div class="bot-tag">' + esc(bot.tagline) + '</div>' +
      '<div class="bc-score"><span class="bc-total">' + total + '</span>' +
      '<span class="bc-total-label">total pts<br>(both playings)</span>' +
      '<span class="bc-detail">this playing <strong>' + playScore + ' pts</strong> · ' +
      '<strong>' + won + '</strong> orders won</span></div>' +
      '<div class="capacity-row"><span>capacity</span>' +
      BA.capacityPips(cap, BA.RULES.capacityStart, bot.color, spentNow) +
      '<strong>' + cap + ' / ' + BA.RULES.capacityStart + '</strong></div></div>';
  }

  function scoreboardHtml(log, flat, step) {
    var ps = playingState(log, flat, step);
    var pct = Math.round((step / 60) * 100);
    var banner = '';
    if (step >= 60) {
      banner = log.result === 'draw'
        ? '<div class="result-banner">Draw — ' + log.totals.botX + ' : ' + log.totals.botY +
          ' after both playings. Equal totals, no winner.</div>'
        : '<div class="result-banner">🏆 ' + esc(botName(log.winnerBotId)) + ' wins the duel ' +
          Math.max(log.totals.botX, log.totals.botY) + ' : ' +
          Math.min(log.totals.botX, log.totals.botY) +
          ' — totals across playing 1 + seat-swapped playing 2.</div>';
    }
    return '<div class="scoreboard">' + botCardHtml(log, flat, step, 'X') +
      '<div class="vs-core"><span class="vs">VS</span>' +
      '<span class="progress-label">Playing <strong>' + ps.playing + ' of 2</strong>' +
      (ps.playing === 2 ? ' (seats swapped)' : '') + '<br>order <strong>' +
      Math.min(ps.doneInPlaying + (step >= 60 ? 0 : 1), 30) + ' / 30</strong> · step ' + step + ' / 60</span>' +
      '<div class="progress-track"><div class="progress-fill" style="width:' + pct + '%"></div></div>' +
      '<span class="progress-label">' + flat.totalX[step] + ' : ' + flat.totalY[step] + '</span></div>' +
      botCardHtml(log, flat, step, 'Y') + '</div>' + banner;
  }

  function transportHtml(prefix, step, playing) {
    return '<div class="transport">' +
      '<button class="btn" data-' + prefix + '="start" title="Back to start">⏮</button>' +
      '<button class="btn" data-' + prefix + '="back" title="Step back (←)">◀ Step</button>' +
      '<button class="btn btn-primary" data-' + prefix + '="play" title="Play / pause (space)">' +
      (playing ? '⏸ Pause' : '▶ Play') + '</button>' +
      '<button class="btn" data-' + prefix + '="fwd" title="Step forward (→)">Step ▶</button>' +
      '<button class="btn" data-' + prefix + '="end" title="Jump to end">⏭</button>' +
      '<input type="range" min="0" max="60" value="' + step + '" data-' + prefix + '-range aria-label="Duel step">' +
      '<span class="step-label">step ' + step + ' / 60 · ' +
      (step <= 30 ? 'playing 1' : 'playing 2 (seats swapped)') + '</span></div>';
  }

  /* ---------------- Arena ---------------- */

  var arena = { log: null, flat: null, step: 0, playing: false, timer: null, speedMs: 900 };

  function arenaNewDuel(seed, botX, botY, step) {
    arena.log = BA.runDuel(seed, botX, botY);
    arena.flat = flatten(arena.log);
    arena.step = step || 0;
    arenaStop();
    renderArena();
  }
  function arenaStop() {
    arena.playing = false;
    if (arena.timer) { clearInterval(arena.timer); arena.timer = null; }
  }
  function arenaSetStep(step) {
    arena.step = Math.max(0, Math.min(60, step));
    if (arena.step >= 60) arenaStop();
    renderArena();
  }
  function arenaTogglePlay() {
    if (arena.playing) { arenaStop(); renderArena(); return; }
    if (arena.step >= 60) arena.step = 0;
    arena.playing = true;
    arena.timer = setInterval(function () { arenaSetStep(arena.step + 1); }, arena.speedMs);
    renderArena();
  }

  function renderArena() {
    var log = arena.log, flat = arena.flat, step = arena.step;
    var el = doc.getElementById('screen-arena');
    el.innerHTML =
      '<div class="panel"><div class="controls">' +
      '<div class="field"><label for="arena-bot-x">Bot X (Seat A first)</label>' +
      '<select id="arena-bot-x">' + botOptions(log.botX) + '</select></div>' +
      '<div class="field"><label for="arena-bot-y">Bot Y (Seat B first)</label>' +
      '<select id="arena-bot-y">' + botOptions(log.botY) + '</select></div>' +
      '<div class="field"><label for="arena-seed">Seed</label>' +
      '<input type="text" id="arena-seed" value="' + esc(log.seed) + '" size="14"></div>' +
      '<button class="btn btn-primary" id="arena-new">New duel</button>' +
      '<button class="btn" id="arena-random-seed" title="Pick a fresh seed">🎲 Seed</button>' +
      '<div class="field"><label for="arena-speed">Speed</label><select id="arena-speed">' +
      [1400, 900, 450, 180].map(function (ms) {
        return '<option value="' + ms + '"' + (ms === arena.speedMs ? ' selected' : '') + '>' +
          (ms === 1400 ? 'slow' : ms === 900 ? 'normal' : ms === 450 ? 'fast' : 'turbo') + '</option>';
      }).join('') + '</select></div>' +
      '<div class="seed-hash"><div class="sh-label">seed · duel-log hash</div>' +
      '<div class="sh-value">' + esc(log.seed) + ' · <span class="hash">' + log.hash + '</span></div></div>' +
      '</div></div>' +
      scoreboardHtml(log, flat, step) +
      '<div class="panel stage">' + orderStageHtml(log, flat, step, { why: false }) +
      transportHtml('arena', step, arena.playing) + '</div>' +
      '<div class="grid-main-side" style="margin-top:14px">' +
      '<div class="panel"><h3>Score race — running total across both playings</h3>' +
      BA.scoreRaceChart(flat.totalX, flat.totalY, botColor(log.botX), botColor(log.botY),
        botName(log.botX), botName(log.botY), step) +
      '<div class="strip-legend"><span><span class="sw" style="background:' + botColor(log.botX) + '"></span>' +
      esc(botName(log.botX)) + ' — ' + flat.totalX[step] + ' pts</span>' +
      '<span><span class="sw" style="background:' + botColor(log.botY) + '"></span>' +
      esc(botName(log.botY)) + ' — ' + flat.totalY[step] + ' pts</span></div></div>' +
      '<div class="panel"><h3>All 60 orders</h3>' + orderStrip(log, flat, step, 'data-arena-jump') + '</div>' +
      '</div>';

    doc.getElementById('arena-new').addEventListener('click', function () {
      arenaNewDuel(doc.getElementById('arena-seed').value.trim() || 'arena-1',
        doc.getElementById('arena-bot-x').value, doc.getElementById('arena-bot-y').value, 0);
      syncDevLog();
    });
    doc.getElementById('arena-random-seed').addEventListener('click', function () {
      var seed = 'arena-' + Math.floor(Math.random() * 90000 + 10000);
      arenaNewDuel(seed, log.botX, log.botY, 0);
      syncDevLog();
    });
    doc.getElementById('arena-speed').addEventListener('change', function (e) {
      arena.speedMs = Number(e.target.value);
      if (arena.playing) { arenaStop(); arenaTogglePlay(); }
    });
    bindTransport('arena', arenaSetStep, arenaTogglePlay, function () { return arena.step; });
    el.querySelectorAll('[data-arena-jump]').forEach(function (chip) {
      chip.addEventListener('click', function () { arenaStop(); arenaSetStep(Number(chip.dataset.arenaJump)); });
    });
  }

  function bindTransport(prefix, setStep, togglePlay, getStep) {
    doc.querySelectorAll('[data-' + prefix + ']').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var action = btn.dataset[prefix];
        if (action === 'start') setStep(0);
        else if (action === 'back') setStep(getStep() - 1);
        else if (action === 'fwd') setStep(getStep() + 1);
        else if (action === 'end') setStep(60);
        else if (action === 'play') togglePlay();
      });
    });
    var range = doc.querySelector('[data-' + prefix + '-range]');
    if (range) range.addEventListener('input', function () { setStep(Number(range.value)); });
  }

  /* ---------------- Replay ---------------- */

  var replay = { log: null, flat: null, step: 0, playing: false, timer: null };

  function replayOpen(seed, botX, botY, step) {
    replay.log = BA.runDuel(seed, botX, botY);
    replay.flat = flatten(replay.log);
    replay.step = step == null ? 60 : step;
    replayStop();
    renderReplay();
  }
  function replayStop() {
    replay.playing = false;
    if (replay.timer) { clearInterval(replay.timer); replay.timer = null; }
  }
  function replaySetStep(step) {
    replay.step = Math.max(0, Math.min(60, step));
    if (replay.step >= 60) replayStop();
    renderReplay();
  }
  function replayTogglePlay() {
    if (replay.playing) { replayStop(); renderReplay(); return; }
    if (replay.step >= 60) replay.step = 0;
    replay.playing = true;
    replay.timer = setInterval(function () { replaySetStep(replay.step + 1); }, 900);
    renderReplay();
  }

  function renderReplay() {
    var log = replay.log, flat = replay.flat, step = replay.step;
    var el = doc.getElementById('screen-replay');
    var finalLine = log.result === 'draw'
      ? 'Final: draw ' + log.totals.botX + ' : ' + log.totals.botY
      : 'Final: ' + botName(log.winnerBotId) + ' wins ' +
        Math.max(log.totals.botX, log.totals.botY) + ' : ' + Math.min(log.totals.botX, log.totals.botY);
    el.innerHTML =
      '<div class="big-seed-hash">' +
      '<div><div class="bsh-label">Replay seed</div><div class="bsh-value">' + esc(log.seed) + '</div></div>' +
      '<div><div class="bsh-label">Duel-log hash</div><div class="bsh-value hash">' + log.hash + '</div></div>' +
      '<div><div class="bsh-label">' + esc(botName(log.botX)) + ' vs ' + esc(botName(log.botY)) + '</div>' +
      '<div style="font-size:19px;font-weight:750">' + esc(finalLine) + '</div>' +
      '<div class="sub" style="margin:0">Same seed + same bots always rebuilds this exact log — ' +
      'check the hash.</div></div></div>' +
      '<div class="panel"><div class="controls">' +
      '<div class="field"><label for="replay-seed">Open duel from seed</label>' +
      '<input type="text" id="replay-seed" value="' + esc(log.seed) + '" size="14"></div>' +
      '<div class="field"><label for="replay-bot-x">Bot X</label>' +
      '<select id="replay-bot-x">' + botOptions(log.botX) + '</select></div>' +
      '<div class="field"><label for="replay-bot-y">Bot Y</label>' +
      '<select id="replay-bot-y">' + botOptions(log.botY) + '</select></div>' +
      '<button class="btn btn-primary" id="replay-open">Open replay</button>' +
      '<button class="btn" id="replay-from-arena">Replay the arena duel</button>' +
      '</div></div>' +
      scoreboardHtml(log, flat, step) +
      '<div class="panel stage">' + orderStageHtml(log, flat, step, { why: true }) +
      transportHtml('replay', step, replay.playing) + '</div>' +
      '<div class="grid-main-side" style="margin-top:14px">' +
      '<div class="panel"><h3>Score race</h3>' +
      BA.scoreRaceChart(flat.totalX, flat.totalY, botColor(log.botX), botColor(log.botY),
        botName(log.botX), botName(log.botY), step) + '</div>' +
      '<div class="panel"><h3>Jump to any order</h3>' + orderStrip(log, flat, step, 'data-replay-jump') + '</div>' +
      '</div>';

    doc.getElementById('replay-open').addEventListener('click', function () {
      replayOpen(doc.getElementById('replay-seed').value.trim() || 'arena-1',
        doc.getElementById('replay-bot-x').value, doc.getElementById('replay-bot-y').value, 0);
    });
    doc.getElementById('replay-from-arena').addEventListener('click', function () {
      replayOpen(arena.log.seed, arena.log.botX, arena.log.botY, arena.step);
    });
    bindTransport('replay', replaySetStep, replayTogglePlay, function () { return replay.step; });
    el.querySelectorAll('[data-replay-jump]').forEach(function (chip) {
      chip.addEventListener('click', function () { replayStop(); replaySetStep(Number(chip.dataset.replayJump)); });
    });
  }

  /* ---------------- Leaderboard ---------------- */

  var leagueCache = null;
  function renderLeaderboard() {
    if (!leagueCache) leagueCache = BA.runLeaderboard();
    var league = leagueCache;
    var maxAvg = Math.max.apply(null, league.table.map(function (r) { return r.avgScore; }));
    var rows = league.table.map(function (r) {
      return '<tr' + (r.rank === 1 ? ' class="champion"' : '') + '>' +
        '<td>' + (r.rank === 1 ? '🏆 ' : '') + r.rank + '. <span class="bot-dot" style="background:' +
        r.color + '"></span><strong>' + esc(r.name) + '</strong></td>' +
        '<td>' + r.played + '</td><td>' + r.won + '</td><td>' + r.drawn + '</td><td>' + r.lost + '</td>' +
        '<td><strong>' + r.points + '</strong></td>' +
        '<td>' + r.avgScore.toFixed(1) + BA.scoreBar(r.avgScore, maxAvg, r.color) + '</td>' +
        '<td>' + r.scoreFor + ' : ' + r.scoreAgainst + '</td>' +
        '<td class="' + (r.scoreDiff >= 0 ? 'pos' : 'neg') + '">' +
        (r.scoreDiff >= 0 ? '+' : '') + r.scoreDiff + '</td></tr>';
    }).join('');
    // Head-to-head matrix: league points each bot took from each opponent.
    var bots = BA.listBots();
    var matrix = {};
    league.duels.forEach(function (d) {
      var key = d.botX + '|' + d.botY;
      matrix[key] = matrix[key] || { xPts: 0, yPts: 0, xScore: 0, yScore: 0 };
      matrix[key].xScore += d.totals.botX; matrix[key].yScore += d.totals.botY;
      if (d.result === 'botX') matrix[key].xPts += 3;
      else if (d.result === 'botY') matrix[key].yPts += 3;
      else { matrix[key].xPts += 1; matrix[key].yPts += 1; }
    });
    function cell(a, b) {
      if (a === b) return '<td style="color:var(--muted-2)">—</td>';
      var m = matrix[a + '|' + b];
      if (m) return '<td>' + m.xPts + ' pts<br><span style="color:var(--muted);font-size:12px">' +
        m.xScore + ':' + m.yScore + '</span></td>';
      var r = matrix[b + '|' + a];
      return '<td>' + r.yPts + ' pts<br><span style="color:var(--muted);font-size:12px">' +
        r.yScore + ':' + r.xScore + '</span></td>';
    }
    var matrixHtml = '<table><thead><tr><th>vs →</th>' + bots.map(function (b) {
      return '<th style="text-align:center">' + esc(b.name) + '</th>';
    }).join('') + '</tr></thead><tbody>' + bots.map(function (a) {
      return '<tr><td><span class="bot-dot" style="background:' + a.color + '"></span>' + esc(a.name) +
        '</td>' + bots.map(function (b) { return cell(a.id, b.id); }).join('') + '</tr>';
    }).join('') + '</tbody></table>';

    doc.getElementById('screen-leaderboard').innerHTML =
      '<div class="panel"><h2>🏆 Round-robin leaderboard — all ' + bots.length + ' built-in bots</h2>' +
      '<p class="sub">Every pair meets on the same ' + league.seeds.length + ' seeds (' +
      league.seeds.join(', ') + ') — ' + league.duelCount + ' duels, computed live by the engine. ' +
      'Each duel already plays its 30 orders twice with seats swapped, so every pair is covered in ' +
      'both seat orders; several seeds per pair make the table meaningful. ' +
      'League points: <strong>3</strong> per duel win, <strong>1</strong> per draw, <strong>0</strong> per loss. ' +
      'Ties in the table break on score difference, then average score.</p>' +
      '<table><thead><tr><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th>' +
      '<th>League pts</th><th>Avg score / duel</th><th>Score for : against</th><th>Diff</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div>' +
      '<div class="panel" style="margin-top:14px"><h3>Head-to-head — league points and total score vs each opponent</h3>' +
      '<p class="sub">Read across: row bot\'s points against the column bot over the ' +
      league.seeds.length + ' league seeds.</p><div class="scroll-box">' + matrixHtml + '</div></div>';
  }

  /* ---------------- Version comparison ---------------- */

  var compareState = { x: 'taktik-v1', y: 'taktik-v2',
    opponents: ['sprint', 'marge-v1', 'zufall-fix'], result: null };

  function renderCompare() {
    if (!compareState.result) {
      compareState.result = BA.runVersionComparison(
        compareState.x, compareState.y, compareState.opponents);
    }
    var r = compareState.result;
    var nameX = botName(r.versionXId), nameY = botName(r.versionYId);
    var diff = r.scoreDiff;
    var diffHtml = '<span class="diff-big ' + (diff > 0 ? 'pos' : diff < 0 ? 'neg' : '') + '">' +
      (diff > 0 ? '+' : '') + diff + '</span>' +
      '<span><strong>' + esc(nameY) + '</strong> vs <strong>' + esc(nameX) + '</strong><br>' +
      '<span class="sub" style="margin:0">total score difference (Y − X) over ' +
      (r.opponentIds.length * r.seeds.length) + ' duels each — same 3 opponents, same seeds (' +
      r.seeds.join(', ') + ')</span></span>';
    var oppRows = r.perOpponent.map(function (row) {
      return '<tr><td><span class="bot-dot" style="background:' + botColor(row.opponentId) + '"></span>' +
        esc(row.opponentName) + '</td><td>' + row.xScore + '</td><td>' + row.yScore + '</td>' +
        '<td class="' + (row.diff > 0 ? 'pos' : row.diff < 0 ? 'neg' : '') + '">' +
        (row.diff > 0 ? '+' : '') + row.diff + '</td>' +
        '<td>' + row.oppScoreVsX + ' → ' + row.oppScoreVsY + '</td><td>' + row.changed + '</td></tr>';
    }).join('');
    var changedRows = r.changedOrders.slice(0, 80).map(function (c) {
      function outcome(side, earned) {
        return side === 'version' ? 'won +' + earned : side === 'opponent' ? 'lost' : 'nobody';
      }
      return '<tr><td style="text-align:left">' + esc(c.seed) + ' vs ' + esc(c.opponentName) + '</td>' +
        '<td>P' + c.playing + ' #' + (c.orderIndex + 1) + '</td>' +
        '<td>' + c.size + 'u / ceil ' + c.ceiling + '</td>' +
        '<td>' + (c.xBid === null ? 'pass' : c.xBid) + ' → ' + outcome(c.xOutcome, c.xEarned) + '</td>' +
        '<td>' + (c.yBid === null ? 'pass' : c.yBid) + ' → ' + outcome(c.yOutcome, c.yEarned) + '</td>' +
        '<td class="' + (c.delta > 0 ? 'pos' : c.delta < 0 ? 'neg' : '') + '">' +
        (c.delta > 0 ? '+' : '') + c.delta + '</td></tr>';
    }).join('');
    var oppChecks = BA.listBots().map(function (b) {
      var checked = compareState.opponents.indexOf(b.id) >= 0 ? ' checked' : '';
      return '<label class="check-pill"><input type="checkbox" data-compare-opp="' + b.id + '"' +
        checked + '><span class="bot-dot" style="background:' + b.color + '"></span>' + esc(b.name) + '</label>';
    }).join('');

    doc.getElementById('screen-compare').innerHTML =
      '<div class="panel"><h2>⇄ Version comparison — same opponents, same seeds</h2>' +
      '<p class="sub">Did the retune actually help? Both versions face the identical three opponents ' +
      'on the identical seeds, so every point of difference is the version change, not the draw.</p>' +
      '<div class="controls">' +
      '<div class="field"><label for="compare-x">Version X (before)</label>' +
      '<select id="compare-x">' + botOptions(compareState.x) + '</select></div>' +
      '<div class="field"><label for="compare-y">Version Y (after)</label>' +
      '<select id="compare-y">' + botOptions(compareState.y) + '</select></div>' +
      '<button class="btn btn-primary" id="compare-run">Run comparison</button>' +
      '<span class="sub" style="margin:0" id="compare-opp-note">Pick exactly 3 opponents:</span></div>' +
      '<div class="check-row" style="margin-top:10px">' + oppChecks + '</div></div>' +
      '<div class="panel" style="margin-top:14px"><div class="diff-hero">' + diffHtml +
      '<span class="bc-detail">' + esc(nameX) + ': <strong>' + r.totals.x.score + ' pts</strong>, ' +
      r.totals.x.won + 'W ' + r.totals.x.drawn + 'D ' + r.totals.x.lost + 'L<br>' +
      esc(nameY) + ': <strong>' + r.totals.y.score + ' pts</strong>, ' +
      r.totals.y.won + 'W ' + r.totals.y.drawn + 'D ' + r.totals.y.lost + 'L</span></div>' +
      '<table style="margin-top:12px"><thead><tr><th>Opponent</th><th>' + esc(nameX) + ' score</th>' +
      '<th>' + esc(nameY) + ' score</th><th>Diff (Y−X)</th><th>Opponent score vs X → vs Y</th>' +
      '<th>Orders changed</th></tr></thead><tbody>' + oppRows + '</tbody></table></div>' +
      '<div class="panel" style="margin-top:14px"><h3>Orders where the result changed (' +
      r.changedOrders.length + ' of ' + (r.opponentIds.length * r.seeds.length * 60) + ')</h3>' +
      '<p class="sub">Aligned by seed, opponent, playing and order — the version bot sits in Seat A in ' +
      'playing 1 and Seat B in playing 2 in both runs, so each row is the same order under both versions.' +
      (r.changedOrders.length > 80 ? ' Showing the first 80.' : '') + '</p>' +
      '<div class="scroll-box"><table><thead><tr><th>Seed · opponent</th><th>Order</th><th>Size / ceiling</th>' +
      '<th>' + esc(nameX) + ' bid → result</th><th>' + esc(nameY) + ' bid → result</th><th>Δ pts</th></tr></thead>' +
      '<tbody>' + changedRows + '</tbody></table></div></div>';

    doc.getElementById('compare-run').addEventListener('click', function () {
      var opps = [];
      doc.querySelectorAll('[data-compare-opp]').forEach(function (box) {
        if (box.checked) opps.push(box.dataset.compareOpp);
      });
      if (opps.length !== 3) {
        doc.getElementById('compare-opp-note').textContent =
          'Pick exactly 3 opponents (currently ' + opps.length + '):';
        return;
      }
      compareState.x = doc.getElementById('compare-x').value;
      compareState.y = doc.getElementById('compare-y').value;
      compareState.opponents = opps;
      compareState.result = null;
      renderCompare();
    });
  }

  /* ---------------- Developer ---------------- */

  var devLog = null;
  function syncDevLog() { devLog = arena.log; }

  var INTERFACE_CODE = [
    '<span class="cm">// A bot is an object with decideBid(visibleState).</span>',
    '<span class="cm">// Called once per order, in secret (sealed bids).</span>',
    '<span class="cm">// Return an integer bid, or null to pass.</span>',
    'BotArena.registerBot({',
    '  id: <span class="st">\'my-bot\'</span>, name: <span class="st">\'My Bot\'</span>, color: <span class="st">\'#ffb454\'</span>,',
    '  tagline: <span class="st">\'What it does, in one line.\'</span>,',
    '  decideBid: <span class="kw">function</span> (s) {',
    '    <span class="cm">// s.orderSize 1-5 · s.priceCeiling 8-28 · s.cost = 3*size</span>',
    '    <span class="cm">// s.capacityLeft (starts 24) · s.ordersLeft · s.seat "A"|"B"</span>',
    '    <span class="cm">// s.playing 1|2 (seats swap) · s.scoreSoFar · s.history</span>',
    '    <span class="cm">// s.rng() seeded [0,1) — never Math.random (determinism!)</span>',
    '    <span class="kw">if</span> (s.capacityLeft &lt; s.orderSize) <span class="kw">return</span> null; <span class="cm">// pass</span>',
    '    <span class="kw">var</span> bid = s.cost + 3;          <span class="cm">// aim for +3 margin</span>',
    '    <span class="kw">return</span> bid &lt;= s.priceCeiling ? bid : null;',
    '  }',
    '});',
    '<span class="cm">// Valid bid: cost &lt; bid &lt;= ceiling, capacity &gt;= size.</span>',
    '<span class="cm">// Lowest valid bid wins; Seat A wins ties; winner</span>',
    '<span class="cm">// earns bid - cost and spends the capacity.</span>',
  ].join('\n');

  function renderDev() {
    if (!devLog) devLog = arena.log;
    var el = doc.getElementById('screen-dev');
    el.innerHTML =
      '<div class="grid-2">' +
      '<div class="panel"><h2>&lt;/&gt; Bot interface — <span class="mono">decideBid(visibleState)</span></h2>' +
      '<p class="sub">Defined in <code>game/src/bot-interface.js</code> ' +
      '(<code>registerBot</code>, <code>decideBid</code>); built-ins live in ' +
      '<code>game/src/builtin-bots.js</code>. Add a bot there (or in your own script loaded after ' +
      '<code>bot-interface.js</code>) and it appears in every picker, the leaderboard and the comparison.</p>' +
      '<pre class="code">' + INTERFACE_CODE + '</pre>' +
      '<p class="sub" style="margin-top:10px"><strong>visibleState</strong> carries exactly what the rules ' +
      'allow a bot to see — order size, price ceiling, own remaining capacity — plus own score, own ' +
      'history and a seeded <code>rng()</code>. The opponent\'s current bid is never in it: bids are sealed. ' +
      'Invalid bids (at/below cost, above ceiling, not enough capacity) lose the order and the replay ' +
      'explains why, so return <code>null</code> to pass cleanly.</p></div>' +
      '<div class="panel"><h2>Duel-log JSON — export / import</h2>' +
      '<p class="sub">Full log of the current arena duel (<strong>' + esc(botName(devLog.botX)) + ' vs ' +
      esc(botName(devLog.botY)) + '</strong>, seed <code>' + esc(devLog.seed) + '</code>, hash <code>' +
      devLog.hash + '</code>): seed, bots, all 30 orders, both seat-swapped playings, totals, hash. ' +
      'Implemented in <code>game/src/duel-log-export-import.js</code> ' +
      '(<code>exportDuelLogJson</code> / <code>importDuelLogJson</code>).</p>' +
      '<div class="controls" style="margin-bottom:10px">' +
      '<button class="btn btn-primary" id="dev-download">⬇ Download JSON</button>' +
      '<button class="btn" id="dev-copy">Copy JSON</button>' +
      '<button class="btn" id="dev-refresh">Use current arena duel</button></div>' +
      '<textarea class="log-box" id="dev-export" readonly aria-label="Exported duel log JSON"></textarea>' +
      '<h3 style="margin-top:16px">Import &amp; verify a duel log</h3>' +
      '<p class="sub">Paste a log or choose a file. Import validates the shape and rules, verifies the ' +
      'hash, then replays seed + bots and demands an identical log — a hand-edited log is caught.</p>' +
      '<textarea class="log-box" id="dev-import" placeholder="Paste duel-log JSON here…" ' +
      'aria-label="Import duel log JSON"></textarea>' +
      '<div class="controls" style="margin-top:10px">' +
      '<button class="btn btn-primary" id="dev-import-btn">Validate &amp; replay import</button>' +
      '<label class="btn" for="dev-import-file">Choose file…</label>' +
      '<input type="file" id="dev-import-file" accept=".json,application/json" style="display:none">' +
      '</div><div class="msg" id="dev-msg" role="status"></div></div></div>';

    var exportBox = doc.getElementById('dev-export');
    exportBox.value = BA.exportDuelLogJson(devLog);
    doc.getElementById('dev-download').addEventListener('click', function () {
      var blob = new Blob([exportBox.value], { type: 'application/json' });
      var a = doc.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = BA.exportFileName(devLog);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    });
    doc.getElementById('dev-copy').addEventListener('click', function () {
      exportBox.select();
      if (navigator.clipboard) navigator.clipboard.writeText(exportBox.value);
      else doc.execCommand('copy');
      showDevMsg(true, 'Duel-log JSON copied (' + exportBox.value.length + ' characters).');
    });
    doc.getElementById('dev-refresh').addEventListener('click', function () {
      devLog = arena.log; renderDev();
    });
    doc.getElementById('dev-import-btn').addEventListener('click', function () {
      importFromText(doc.getElementById('dev-import').value);
    });
    doc.getElementById('dev-import-file').addEventListener('change', function (e) {
      var file = e.target.files[0];
      if (!file) return;
      file.text().then(function (text) {
        doc.getElementById('dev-import').value = text;
        importFromText(text);
      });
    });
  }
  function showDevMsg(ok, text) {
    var msg = doc.getElementById('dev-msg');
    if (!msg) return;
    msg.className = 'msg show ' + (ok ? 'ok' : 'err');
    msg.textContent = text;
  }
  function importFromText(text) {
    var result = BA.importDuelLogJson(text);
    if (!result.ok) {
      showDevMsg(false, 'Import rejected:\n• ' + result.errors.join('\n• '));
      return;
    }
    var log = result.log;
    showDevMsg(true, 'Import verified ✓ Hash ' + log.hash + ' matches, and replaying seed "' +
      log.seed + '" (' + botName(log.botX) + ' vs ' + botName(log.botY) + ') reproduces the identical log. ' +
      'Final: ' + (log.result === 'draw' ? 'draw ' + log.totals.botX + ' : ' + log.totals.botY
        : botName(log.winnerBotId) + ' wins ' + Math.max(log.totals.botX, log.totals.botY) +
          ' : ' + Math.min(log.totals.botX, log.totals.botY)) +
      '. Open the Replay tab to step through it.');
    replayOpen(log.seed, log.botX, log.botY, 0);
  }

  /* ---------------- tabs, keys, boot ---------------- */

  var activeTab = 'arena';
  var renderers = { arena: renderArena, replay: renderReplay,
    leaderboard: renderLeaderboard, compare: renderCompare, dev: renderDev };

  function showTab(tab) {
    activeTab = tab;
    doc.querySelectorAll('.tab').forEach(function (btn) {
      var on = btn.dataset.tab === tab;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    doc.querySelectorAll('.screen').forEach(function (sec) {
      sec.classList.toggle('is-active', sec.id === 'screen-' + tab);
    });
    renderers[tab]();
  }

  doc.querySelectorAll('.tab').forEach(function (btn) {
    btn.addEventListener('click', function () { showTab(btn.dataset.tab); });
  });
  doc.addEventListener('keydown', function (e) {
    var tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    var tabs = ['arena', 'replay', 'leaderboard', 'compare', 'dev'];
    if (e.key >= '1' && e.key <= '5') showTab(tabs[Number(e.key) - 1]);
    else if (activeTab === 'arena') {
      if (e.key === 'ArrowRight') arenaSetStep(arena.step + 1);
      else if (e.key === 'ArrowLeft') arenaSetStep(arena.step - 1);
      else if (e.key === ' ') { e.preventDefault(); arenaTogglePlay(); }
    } else if (activeTab === 'replay') {
      if (e.key === 'ArrowRight') replaySetStep(replay.step + 1);
      else if (e.key === 'ArrowLeft') replaySetStep(replay.step - 1);
      else if (e.key === ' ') { e.preventDefault(); replayTogglePlay(); }
    }
  });

  // Boot: defaults chosen so the first screen is a lively duel mid-action.
  // ?shot=arena|replay|leaderboard|compare|dev&seed=…&step=… pins a screen
  // and step (used for the entry screenshots; harmless for visitors).
  var params = new URLSearchParams(global.location.search);
  var bootSeed = params.get('seed') || 'duel-42';
  arena.log = BA.runDuel(bootSeed, params.get('x') || 'taktik-v2', params.get('y') || 'marge-v1');
  arena.flat = flatten(arena.log);
  arena.step = params.has('step') ? Math.max(0, Math.min(60, Number(params.get('step')))) : 17;
  replay.log = BA.runDuel(bootSeed, arena.log.botX, arena.log.botY);
  replay.flat = flatten(replay.log);
  replay.step = params.has('step') ? arena.step : 41;
  devLog = arena.log;
  var shot = params.get('shot');
  showTab(renderers[shot] ? shot : 'arena');

  // Small handle for automated checks / curious developers.
  global.BotArenaApp = { arena: arena, replay: replay, showTab: showTab,
    arenaSetStep: arenaSetStep, replaySetStep: replaySetStep };
})(window);
