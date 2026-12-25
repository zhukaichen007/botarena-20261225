// BotArena — round-robin leaderboard and version comparison.
// Both are computed live by the duel engine on stated seeds; nothing here
// is stored or hard-coded, so changing the seed set re-runs the league.
(function (global) {
  'use strict';
  var BA = global.BotArena = global.BotArena || {};

  // The league seed set: fixed, stated on screen, same for every pair.
  var LEAGUE_SEEDS = ['league-1', 'league-2', 'league-3', 'league-4', 'league-5', 'league-6'];
  var COMPARE_SEEDS = ['compare-1', 'compare-2', 'compare-3', 'compare-4'];

  // Round-robin: every pair of built-in bots meets on every league seed.
  // A duel already plays the sequence twice with seats swapped, so each
  // pair is covered in both seat orders inside every duel; running several
  // seeds per pair is what makes the table meaningful. League points:
  // 3 for a duel win, 1 for a draw, 0 for a loss.
  function runLeaderboard(seeds) {
    seeds = seeds || LEAGUE_SEEDS;
    var bots = BA.listBots();
    var rows = {};
    bots.forEach(function (b) {
      rows[b.id] = { botId: b.id, name: b.name, color: b.color,
        played: 0, won: 0, drawn: 0, lost: 0, points: 0,
        scoreFor: 0, scoreAgainst: 0 };
    });
    var duels = [];
    for (var i = 0; i < bots.length; i++) {
      for (var j = i + 1; j < bots.length; j++) {
        for (var s = 0; s < seeds.length; s++) {
          var log = BA.runDuel(seeds[s], bots[i].id, bots[j].id);
          duels.push(log);
          var rx = rows[bots[i].id], ry = rows[bots[j].id];
          rx.played++; ry.played++;
          rx.scoreFor += log.totals.botX; rx.scoreAgainst += log.totals.botY;
          ry.scoreFor += log.totals.botY; ry.scoreAgainst += log.totals.botX;
          if (log.result === 'botX') { rx.won++; ry.lost++; rx.points += 3; }
          else if (log.result === 'botY') { ry.won++; rx.lost++; ry.points += 3; }
          else { rx.drawn++; ry.drawn++; rx.points += 1; ry.points += 1; }
        }
      }
    }
    var table = bots.map(function (b) {
      var r = rows[b.id];
      r.avgScore = r.played ? r.scoreFor / r.played : 0;
      r.scoreDiff = r.scoreFor - r.scoreAgainst;
      return r;
    }).sort(function (a, b) {
      return b.points - a.points || b.scoreDiff - a.scoreDiff || b.avgScore - a.avgScore ||
        (a.name < b.name ? -1 : 1);
    });
    table.forEach(function (r, idx) { r.rank = idx + 1; });
    return { seeds: seeds.slice(), table: table, duelCount: duels.length, duels: duels };
  }

  // Version comparison: version X and version Y each face the same three
  // opponents on the same seeds. Reports per-opponent and overall score
  // difference (Y minus X), duel W/D/L for each version, and every order
  // whose outcome changed between the X-duel and the Y-duel on the same
  // seed+opponent (winner changed, or points earned changed). Orders are
  // aligned by playing + order index; note the version bot sits in Seat A
  // in playing 1 and Seat B in playing 2 in both runs, so alignment is
  // exact.
  function runVersionComparison(versionXId, versionYId, opponentIds, seeds) {
    seeds = seeds || COMPARE_SEEDS;
    var perOpponent = [];
    var changedOrders = [];
    var totals = {
      x: { score: 0, won: 0, drawn: 0, lost: 0 },
      y: { score: 0, won: 0, drawn: 0, lost: 0 },
    };
    opponentIds.forEach(function (oppId) {
      var row = { opponentId: oppId, opponentName: BA.getBot(oppId).name,
        xScore: 0, yScore: 0, oppScoreVsX: 0, oppScoreVsY: 0, changed: 0 };
      seeds.forEach(function (seed) {
        var logX = BA.runDuel(seed, versionXId, oppId);
        var logY = BA.runDuel(seed, versionYId, oppId);
        row.xScore += logX.totals.botX; row.oppScoreVsX += logX.totals.botY;
        row.yScore += logY.totals.botX; row.oppScoreVsY += logY.totals.botY;
        totals.x.score += logX.totals.botX;
        totals.y.score += logY.totals.botX;
        tally(totals.x, logX.result); tally(totals.y, logY.result);
        for (var p = 0; p < 2; p++) {
          for (var o = 0; o < BA.RULES.ordersPerDuel; o++) {
            var rx = logX.playings[p].records[o];
            var ry = logY.playings[p].records[o];
            // Winner identity from the version bot's point of view:
            // 'version', 'opponent' or 'nobody'.
            var wx = winnerSide(rx, versionXId, oppId);
            var wy = winnerSide(ry, versionYId, oppId);
            var ex = wx === 'version' ? rx.earned : 0;
            var ey = wy === 'version' ? ry.earned : 0;
            if (wx !== wy || ex !== ey) {
              row.changed++;
              changedOrders.push({
                seed: seed, opponentId: oppId, opponentName: row.opponentName,
                playing: p + 1, orderIndex: o, size: rx.size, ceiling: rx.ceiling,
                xBid: versionBid(rx, p), yBid: versionBid(ry, p),
                oppBidVsX: opponentBid(rx, p), oppBidVsY: opponentBid(ry, p),
                xOutcome: wx, yOutcome: wy, xEarned: ex, yEarned: ey,
                delta: ey - ex,
              });
            }
          }
        }
      });
      row.diff = row.yScore - row.xScore;
      perOpponent.push(row);
    });
    function tally(t, result) {
      if (result === 'botX') t.won++; else if (result === 'draw') t.drawn++; else t.lost++;
    }
    function winnerSide(rec, versionId, oppId) {
      if (!rec.winnerBotId) return 'nobody';
      return rec.winnerBotId === versionId ? 'version' : 'opponent';
    }
    // The version bot is Seat A in playing 1, Seat B in playing 2.
    function versionBid(rec, playingIdx) { return playingIdx === 0 ? rec.bidA : rec.bidB; }
    function opponentBid(rec, playingIdx) { return playingIdx === 0 ? rec.bidB : rec.bidA; }
    return {
      versionXId: versionXId, versionYId: versionYId,
      opponentIds: opponentIds.slice(), seeds: seeds.slice(),
      perOpponent: perOpponent, changedOrders: changedOrders,
      totals: totals, scoreDiff: totals.y.score - totals.x.score,
    };
  }

  BA.LEAGUE_SEEDS = LEAGUE_SEEDS;
  BA.COMPARE_SEEDS = COMPARE_SEEDS;
  BA.runLeaderboard = runLeaderboard;
  BA.runVersionComparison = runVersionComparison;
})(typeof window !== 'undefined' ? window : globalThis);
