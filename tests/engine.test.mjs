// BotArena engine tests — run: node tests/engine.test.mjs
// Loads the browser classic scripts exactly as index.html does.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, '..', 'game', 'src');
for (const f of ['rng-and-hash.js', 'bot-interface.js', 'duel-engine.js',
                 'builtin-bots.js', 'duel-log-export-import.js',
                 'leaderboard-and-compare.js']) {
  (0, eval)(readFileSync(join(src, f), 'utf8'));
}
const BA = globalThis.BotArena;
let passed = 0;
function check(name, fn) { fn(); passed++; console.log('ok -', name); }

// Determinism
check('same seed+bots => identical log and hash', () => {
  const a = BA.runDuel('arena-2026', 'taktik-v2', 'sprint');
  const b = BA.runDuel('arena-2026', 'taktik-v2', 'sprint');
  assert.equal(BA.canonicalJson(a), BA.canonicalJson(b));
  assert.equal(a.hash, b.hash);
  assert.match(a.hash, /^[0-9a-f]{4}(-[0-9a-f]{4}){3}$/);
});
check('different seed => different orders/log', () => {
  const a = BA.runDuel('arena-2026', 'taktik-v2', 'sprint');
  const b = BA.runDuel('arena-2027', 'taktik-v2', 'sprint');
  assert.notEqual(BA.canonicalJson(a.orders), BA.canonicalJson(b.orders));
  assert.notEqual(a.hash, b.hash);
});
check('zufall-fix is deterministic per seed', () => {
  const a = BA.runDuel('z1', 'zufall-fix', 'marge-v1');
  const b = BA.runDuel('z1', 'zufall-fix', 'marge-v1');
  assert.equal(a.hash, b.hash);
});

// Rules shape
check('exactly 30 orders, size 1-5, ceiling 8-28', () => {
  for (const seed of ['a', 'b', 'c', '123', 'league-3']) {
    const orders = BA.generateOrders(seed);
    assert.equal(orders.length, 30);
    for (const o of orders) {
      assert.ok(o.size >= 1 && o.size <= 5);
      assert.ok(o.ceiling >= 8 && o.ceiling <= 28);
    }
  }
});
check('bid validity: cost / ceiling / capacity / pass', () => {
  const order = { index: 0, size: 2, ceiling: 20 }; // cost 6
  assert.deepEqual(BA.checkBid(6, order, 24), { valid: false, reason: 'at-or-below-cost' });
  assert.deepEqual(BA.checkBid(5, order, 24), { valid: false, reason: 'at-or-below-cost' });
  assert.deepEqual(BA.checkBid(21, order, 24), { valid: false, reason: 'above-ceiling' });
  assert.deepEqual(BA.checkBid(10, order, 1), { valid: false, reason: 'insufficient-capacity' });
  assert.deepEqual(BA.checkBid(null, order, 24), { valid: false, reason: 'pass' });
  assert.deepEqual(BA.checkBid(7, order, 2), { valid: true, reason: 'ok' });
  assert.deepEqual(BA.checkBid(20, order, 24), { valid: true, reason: 'ok' });
});
check('lowest valid wins; equal bids go to Seat A; earnings = bid-cost', () => {
  const order = { index: 0, size: 3, ceiling: 25 }; // cost 9
  let r = BA.resolveOrder(order, { bid: 14, capacityLeft: 24 }, { bid: 12, capacityLeft: 24 });
  assert.equal(r.winnerSeat, 'B'); assert.equal(r.reason, 'lower-bid'); assert.equal(r.earned, 3);
  r = BA.resolveOrder(order, { bid: 12, capacityLeft: 24 }, { bid: 12, capacityLeft: 24 });
  assert.equal(r.winnerSeat, 'A'); assert.equal(r.reason, 'tie-seat-priority'); assert.equal(r.earned, 3);
});
check('no valid bid => order to nobody, no earnings', () => {
  const order = { index: 0, size: 5, ceiling: 8 }; // cost 15 > ceiling: impossible order
  const r = BA.resolveOrder(order, { bid: 8, capacityLeft: 24 }, { bid: null, capacityLeft: 24 });
  assert.equal(r.winnerSeat, null); assert.equal(r.reason, 'no-valid-bid'); assert.equal(r.earned, 0);
});
check('only valid bid wins even if higher', () => {
  const order = { index: 0, size: 1, ceiling: 28 }; // cost 3
  const r = BA.resolveOrder(order, { bid: 27, capacityLeft: 24 }, { bid: 3, capacityLeft: 24 });
  assert.equal(r.winnerSeat, 'A'); assert.equal(r.reason, 'only-valid-bid'); assert.equal(r.earned, 24);
});

// Seat swap + totals
check('seats swap, capacity resets to 24, totals add up', () => {
  const log = BA.runDuel('swap-test', 'taktik-v1', 'marge-v2');
  assert.equal(log.playings[0].seatABotId, 'taktik-v1');
  assert.equal(log.playings[1].seatABotId, 'marge-v2');
  assert.equal(log.playings[1].seatBBotId, 'taktik-v1');
  for (const p of log.playings) {
    assert.equal(p.records.length, 30);
    assert.equal(p.records[0].capacityBeforeA, 24);
    assert.equal(p.records[0].capacityBeforeB, 24);
    // capacity never negative, score is sum of earnings
    let earnedA = 0, earnedB = 0;
    for (const rec of p.records) {
      assert.ok(rec.capacityAfterA >= 0 && rec.capacityAfterB >= 0);
      if (rec.winnerSeat === 'A') earnedA += rec.earned;
      if (rec.winnerSeat === 'B') earnedB += rec.earned;
      if (rec.winnerSeat) assert.equal(rec.earned,
        (rec.winnerSeat === 'A' ? rec.bidA : rec.bidB) - rec.cost);
    }
    assert.equal(p.scoreA, earnedA); assert.equal(p.scoreB, earnedB);
  }
  assert.equal(log.totals.botX, log.playings[0].scoreA + log.playings[1].scoreB);
  assert.equal(log.totals.botY, log.playings[0].scoreB + log.playings[1].scoreA);
  assert.equal(log.result,
    log.totals.botX > log.totals.botY ? 'botX' : log.totals.botY > log.totals.botX ? 'botY' : 'draw');
  // identical order sequence in both playings
  assert.deepEqual(log.playings[0].records.map(r => [r.size, r.ceiling]),
                   log.playings[1].records.map(r => [r.size, r.ceiling]));
});
check('at least 4 built-in bots, incl. version variants', () => {
  const ids = BA.listBots().map(b => b.id);
  assert.ok(ids.length >= 4);
  for (const id of ['sprint', 'marge-v1', 'taktik-v1', 'taktik-v2', 'zufall-fix']) {
    assert.ok(ids.includes(id), id);
  }
});

// Leaderboard + comparison sanity
check('leaderboard: points, played, W/D/L consistent', () => {
  const league = BA.runLeaderboard();
  const bots = BA.listBots().length;
  assert.equal(league.table.length, bots);
  assert.equal(league.duelCount, (bots * (bots - 1) / 2) * league.seeds.length);
  let totalPoints = 0;
  for (const row of league.table) {
    assert.equal(row.played, (bots - 1) * league.seeds.length);
    assert.equal(row.won + row.drawn + row.lost, row.played);
    assert.equal(row.points, row.won * 3 + row.drawn);
    assert.ok(row.avgScore > 0);
    totalPoints += row.points;
  }
  // each duel awards 3 points total (3+0 or 1+1=2 for a draw)
  assert.ok(totalPoints <= league.duelCount * 3 && totalPoints >= league.duelCount * 2);
  for (let i = 1; i < league.table.length; i++) {
    assert.ok(league.table[i - 1].points >= league.table[i].points);
  }
});
check('version comparison: same opponents/seeds, changed orders listed', () => {
  const cmp = BA.runVersionComparison('taktik-v1', 'taktik-v2',
    ['sprint', 'marge-v1', 'zufall-fix']);
  assert.equal(cmp.perOpponent.length, 3);
  assert.equal(cmp.scoreDiff, cmp.totals.y.score - cmp.totals.x.score);
  assert.equal(cmp.perOpponent.reduce((s, r) => s + r.diff, 0), cmp.scoreDiff);
  assert.equal(cmp.perOpponent.reduce((s, r) => s + r.changed, 0), cmp.changedOrders.length);
  assert.ok(cmp.changedOrders.length > 0, 'v2 should change some orders');
});

// Export / import roundtrip + tamper detection
check('export/import roundtrip verifies; tampering is caught', () => {
  const log = BA.runDuel('export-1', 'sprint', 'sparsam');
  const json = BA.exportDuelLogJson(log);
  const back = BA.importDuelLogJson(json);
  assert.equal(back.ok, true);
  assert.equal(back.log.hash, log.hash);
  const tampered = JSON.parse(json);
  tampered.totals.botX += 5;
  assert.equal(BA.importDuelLogJson(JSON.stringify(tampered)).ok, false);
  assert.equal(BA.importDuelLogJson('{nope').ok, false);
  assert.equal(BA.importDuelLogJson('{"format":"x"}').ok, false);
});

console.log(`\nAll ${passed} checks passed.`);
