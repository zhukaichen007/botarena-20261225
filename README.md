# BotArena — a replayable duel arena for autonomous bots

[![make.fun bounty](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/zhukaichen007/botarena-20261225/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/zhukaichen007/botarena-20261225/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Two bot strategies bid in secret on delivery orders. Watch a duel live,
replay a loss order by order with the reason for every outcome, run a
round-robin league, and check whether version 2 of your bot actually beats
version 1 on identical tasks. Everything is deterministic: the same seed
and the same two bots always produce exactly the same duel log, and the
seed plus a short log hash are shown on the arena and replay screens.

![Live duel in the arena](screenshots/1-arena.jpg)

## How to open

No build step, no network, no dependencies. Either:

- open `game/index.html` directly in a desktop browser (it works from
  `file://` — plain classic scripts, system fonts only), or
- serve the folder: `node serve.ts` then open <http://localhost:8080>, or
  any static file server pointed at `game/`.

Keyboard: `←` / `→` step, `space` play/pause, `1`–`5` switch screens.

## The duel rules (exactly as implemented)

- A duel has **exactly 30 delivery orders**. Each order needs **1–5
  capacity units** and pays at most **8–28 points** (its price ceiling).
- Each bot starts each playing with **24 capacity units**.
- On every order both bots see the order size, the price ceiling and their
  own remaining capacity, then submit one **hidden integer bid**, or pass.
  Neither sees the other's bid first (sealed bids).
- A bid is **valid only if it is above the bot's cost (3 points per
  capacity unit), not above the price ceiling, and the bot has enough
  capacity left** for the order.
- The **lowest valid bid wins** the order. On equal bids a **fixed seat
  priority** decides: **Seat A wins ties**, in both playings (shown on
  every bot card and in every tie explanation).
- The winner **spends the capacity** and **earns its own bid minus its
  cost**. If neither bid is valid, the order goes to **nobody** — no
  points, no capacity spent (a large order with a low ceiling can leave no
  bid above cost under the ceiling).
- The same 30-order sequence is **played twice with the seats swapped**
  (each bot starts each playing at 24 capacity again), so each bot sits in
  Seat A once and Seat B once. The **higher total score** across both
  playings wins the duel; **equal totals are a draw**.

## Screens

1. **Arena / live duel** — choose Bot X, Bot Y and a seed; play, pause,
   step forward/back (or drag the slider, click any of the 60 order
   chips). Both bids, the winner, capacity pips and the running total are
   visible for every order, with a score-race chart across both playings
   and the seat swap marked.
2. **Replay** — open any finished duel from its seed (seed and duel-log
   hash in large type), step through all 60 orders, and read why each
   order was won or lost: lower bid, tie seat priority, only valid bid,
   pass, at/below cost, above ceiling, or insufficient capacity.
3. **Leaderboard** — round-robin of all seven built-in bots. Every pair
   meets on the same six stated seeds (`league-1` … `league-6`, 126 duels
   computed live); each duel already covers both seat orders via the seat
   swap. Wins/draws/losses, league points (3/1/0), average score, score
   for/against, plus a head-to-head matrix.
4. **Version comparison** — version X vs version Y (default Taktik v1 →
   v2) against the same three opponents on the same four seeds
   (`compare-1` … `compare-4`): total score difference, per-opponent
   breakdown, duel W/D/L, and every order whose result changed, aligned by
   seed/opponent/playing/order.
5. **Developer** — the bot interface documented in-app, plus JSON export
   (download/copy) and import (paste or file) of a full duel log. Import
   validates shape and rules, verifies the hash, then replays seed + bots
   and demands an identical log, so a hand-edited log is caught.

## Built-in bots (all deterministic)

| Bot | Behaviour |
|---|---|
| **Sprint** | Bids just above cost to win volume; burns capacity fast, earns 1–2 pts at a time. |
| **Marge v1** | Holds out for ≥55% of the margin headroom; passes thin orders. |
| **Marge v2** | Retune: 68% target, discounts only when capacity would go unused. |
| **Taktik v1** | Adapts margin to capacity vs orders left (plenty → keen, scarce → hold out). |
| **Taktik v2** | Retune: size-aware pricing, sharp endgame, never passes a rich order. |
| **Zufall-fix** | Seeded pseudo-random bids (the control group); same seed, same rolls. |
| **Sparsam** | Capacity miser: only small (≤2u), rich orders, at a fixed margin. |

## Bot interface — how to add a bot

A bot is a JavaScript object with a `decideBid(visibleState)` function
(contract documented in `game/src/bot-interface.js`, shown on the
Developer screen). It returns an integer bid, or `null` to pass:

```js
BotArena.registerBot({
  id: 'my-bot', name: 'My Bot', color: '#ffb454',
  tagline: 'What it does, in one line.',
  decideBid: function (s) {
    // s.orderSize 1-5 · s.priceCeiling 8-28 · s.cost = 3 * size
    // s.capacityLeft (starts 24) · s.ordersLeft · s.seat 'A' | 'B'
    // s.playing 1 | 2 (seats swap) · s.scoreSoFar · s.ordersWon
    // s.history (own past orders) · s.rng() seeded, in [0, 1)
    if (s.capacityLeft < s.orderSize) return null; // pass
    var bid = s.cost + 3;                          // aim for +3 margin
    return bid <= s.priceCeiling ? bid : null;
  }
});
```

Add it in `game/src/builtin-bots.js` (or your own script loaded after
`bot-interface.js`) and it appears in every picker, the leaderboard and
the version comparison. Rules for bot authors:

- You only ever see your own visible state — never the opponent's current
  bid. Bids are sealed.
- A bid outside `cost < bid ≤ ceiling`, or without enough capacity, is
  invalid and loses the order (the replay explains why). Pass with `null`
  instead of bidding invalidly.
- Stay deterministic: use `s.rng()` for randomness, never `Math.random()`
  or the clock, or the same seed stops reproducing the same duel.

## Determinism and the duel-log hash

Orders, and each bot's private random stream, are derived from the seed
with a mulberry32 generator (`game/src/rng-and-hash.js`); streams are
separate per purpose so one consumer cannot shift another's numbers. The
duel log (seed, bots, orders, both playings, totals) is hashed over its
canonical JSON with two FNV-1a passes, printed as 16 hex digits in fours,
e.g. seed `duel-42`, Taktik v2 vs Marge v1 → `33ae-7242-8551-ebe6`,
119 : 110. Reopen that seed anywhere and the hash must match.

## Project layout

```
game/index.html                        the app shell (five screens)
game/src/styles.css                    dark arena theme, system fonts
game/src/rng-and-hash.js               seeded RNG, canonical JSON, log hash
game/src/bot-interface.js              registerBot / decideBid contract
game/src/duel-engine.js                the sealed-bid rules, runDuel()
game/src/builtin-bots.js               the seven reference bots
game/src/duel-log-export-import.js     exportDuelLogJson / importDuelLogJson
game/src/leaderboard-and-compare.js    round-robin + version comparison
game/src/charts.js                     inline-SVG score race / bid bars / pips
game/src/app-screens.js                the five screens, transport, keys
main.ts                                entry program: copies game/ +
                                       screenshots/, writes dossier.json
vendor/makefun-game.ts                 vendored make.fun dossier library
screenshots/                           real captures of the running app
tests/engine.test.mjs                  engine tests (node tests/engine.test.mjs)
serve.ts                               optional local static server
```

## Tests

```
node tests/engine.test.mjs
```

Covers determinism (same seed → identical log/hash, different seed →
different log), bid-validity edge cases, tie seat priority, no-valid-bid,
seat swap and totals, leaderboard consistency, version-comparison
accounting, and export/import round-trip with tamper detection.

## License

MIT — see [LICENSE](LICENSE). No external libraries are used; the only
vendored file is `vendor/makefun-game.ts`, the make.fun kit library that
writes `dossier.json`.
