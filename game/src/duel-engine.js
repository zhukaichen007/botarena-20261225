// BotArena — the duel engine: the sealed-bid delivery rules, exactly.
//
// The rules this file implements (and the arena screen repeats):
//   * A duel is exactly 30 delivery orders. Each order needs 1-5 capacity
//     units and pays at most 8-28 points (its price ceiling).
//   * Each bot starts each playing with 24 capacity units.
//   * On every order both bots see the order size, the price ceiling and
//     their own remaining capacity, then submit one hidden integer bid,
//     or pass. Neither sees the other's bid before both are in.
//   * A bid is valid only if it is above the bot's cost (3 points per
//     capacity unit), not above the price ceiling, and the bot has enough
//     capacity left for the order.
//   * The lowest valid bid wins the order. On equal bids the fixed seat
//     priority decides: Seat A wins ties, in both playings.
//   * The winner spends the capacity and earns its own bid minus its cost.
//   * If neither bid is valid the order goes to nobody.
//   * The same 30-order sequence is played twice with the seats swapped
//     (so each bot sits in Seat A once and Seat B once). The higher total
//     score across both playings wins the duel; equal totals are a draw.
//
// The engine is pure and deterministic: orders come from the seed, bot
// randomness comes from seeded per-bot streams, and the returned log is a
// complete record that the replay, export and hash all read.
(function (global) {
  'use strict';
  var BA = global.BotArena = global.BotArena || {};

  var RULES = {
    ordersPerDuel: 30,
    orderSizeMin: 1,
    orderSizeMax: 5,
    ceilingMin: 8,
    ceilingMax: 28,
    capacityStart: 24,
    costPerUnit: 3,
    tieSeat: 'A', // fixed seat priority: Seat A wins equal bids
  };

  // The 30 orders for a seed. Size and ceiling are drawn independently,
  // so a big order can carry a low ceiling (then no bid above cost fits
  // under it and the order goes to nobody) and a small order can be rich.
  function generateOrders(seed) {
    var rng = BA.rngStream(seed, 'orders');
    var orders = [];
    for (var i = 0; i < RULES.ordersPerDuel; i++) {
      orders.push({
        index: i,
        size: BA.randomInt(rng, RULES.orderSizeMin, RULES.orderSizeMax),
        ceiling: BA.randomInt(rng, RULES.ceilingMin, RULES.ceilingMax),
      });
    }
    return orders;
  }

  function orderCost(order) { return order.size * RULES.costPerUnit; }

  // Why a bid does or does not count. Returns { valid, reason } where
  // reason is a stable machine code the replay screen turns into words:
  //   'pass'                bot chose not to bid
  //   'at-or-below-cost'    bid <= 3 * size (would earn nothing or lose)
  //   'above-ceiling'       bid > price ceiling
  //   'insufficient-capacity' capacityLeft < order size
  //   'ok'                  valid
  // Capacity is checked first: a bot that cannot carry the order cannot
  // win it whatever it bids.
  function checkBid(bid, order, capacityLeft) {
    if (bid === null || bid === undefined) return { valid: false, reason: 'pass' };
    if (capacityLeft < order.size) return { valid: false, reason: 'insufficient-capacity' };
    if (bid <= orderCost(order)) return { valid: false, reason: 'at-or-below-cost' };
    if (bid > order.ceiling) return { valid: false, reason: 'above-ceiling' };
    return { valid: true, reason: 'ok' };
  }

  // Resolve one order from the two sealed bids.
  // seatA / seatB: { bid, capacityLeft } before the order.
  // Returns who won ('A', 'B' or null), why, and the points earned.
  function resolveOrder(order, seatA, seatB) {
    var checkA = checkBid(seatA.bid, order, seatA.capacityLeft);
    var checkB = checkBid(seatB.bid, order, seatB.capacityLeft);
    var cost = orderCost(order);
    var winner = null;
    var reason;
    if (checkA.valid && checkB.valid) {
      if (seatA.bid < seatB.bid) { winner = 'A'; reason = 'lower-bid'; }
      else if (seatB.bid < seatA.bid) { winner = 'B'; reason = 'lower-bid'; }
      else { winner = RULES.tieSeat; reason = 'tie-seat-priority'; }
    } else if (checkA.valid) {
      winner = 'A'; reason = 'only-valid-bid';
    } else if (checkB.valid) {
      winner = 'B'; reason = 'only-valid-bid';
    } else {
      winner = null; reason = 'no-valid-bid';
    }
    var winningBid = winner === 'A' ? seatA.bid : winner === 'B' ? seatB.bid : null;
    return {
      winnerSeat: winner,
      reason: reason,
      checkA: checkA,
      checkB: checkB,
      cost: cost,
      earned: winner ? winningBid - cost : 0,
    };
  }

  // One playing of the sequence: botInSeatA and botInSeatB are bot objects
  // from the registry. Both start at 24 capacity. Returns the per-order
  // records plus final score / capacity per seat.
  function runPlaying(seed, orders, botInSeatA, botInSeatB, playingNumber) {
    var seats = {
      A: { bot: botInSeatA, capacity: RULES.capacityStart, score: 0, won: 0, history: [] },
      B: { bot: botInSeatB, capacity: RULES.capacityStart, score: 0, won: 0, history: [] },
    };
    // Private seeded stream per bot per playing: Zufall-fix rolls the same
    // numbers on every replay of this seed, and its rolls cannot shift the
    // order sequence or the opponent's stream.
    seats.A.rng = BA.rngStream(seed, 'bot:' + botInSeatA.id + ':playing' + playingNumber);
    seats.B.rng = BA.rngStream(seed, 'bot:' + botInSeatB.id + ':playing' + playingNumber);

    function visibleState(seatKey, order) {
      var me = seats[seatKey];
      return {
        orderIndex: order.index,
        ordersTotal: RULES.ordersPerDuel,
        ordersLeft: RULES.ordersPerDuel - order.index,
        orderSize: order.size,
        priceCeiling: order.ceiling,
        costPerUnit: RULES.costPerUnit,
        cost: orderCost(order),
        capacityLeft: me.capacity,
        capacityStart: RULES.capacityStart,
        seat: seatKey,
        playing: playingNumber,
        scoreSoFar: me.score,
        ordersWon: me.won,
        history: me.history.slice(),
        rng: me.rng,
      };
    }

    var records = [];
    for (var i = 0; i < orders.length; i++) {
      var order = orders[i];
      // Sealed bids: both decide from their own visible state only.
      var bidA = BA.normaliseBid(botInSeatA.decideBid(visibleState('A', order)));
      var bidB = BA.normaliseBid(botInSeatB.decideBid(visibleState('B', order)));
      var capBeforeA = seats.A.capacity;
      var capBeforeB = seats.B.capacity;
      var outcome = resolveOrder(order,
        { bid: bidA, capacityLeft: capBeforeA },
        { bid: bidB, capacityLeft: capBeforeB });

      if (outcome.winnerSeat) {
        var w = seats[outcome.winnerSeat];
        w.capacity -= order.size;
        w.score += outcome.earned;
        w.won += 1;
      }
      seats.A.history.push({ orderIndex: i, orderSize: order.size, priceCeiling: order.ceiling,
        ownBid: bidA, won: outcome.winnerSeat === 'A',
        earned: outcome.winnerSeat === 'A' ? outcome.earned : 0 });
      seats.B.history.push({ orderIndex: i, orderSize: order.size, priceCeiling: order.ceiling,
        ownBid: bidB, won: outcome.winnerSeat === 'B',
        earned: outcome.winnerSeat === 'B' ? outcome.earned : 0 });

      records.push({
        playing: playingNumber,
        orderIndex: i,
        size: order.size,
        ceiling: order.ceiling,
        cost: outcome.cost,
        bidA: bidA,
        bidB: bidB,
        validA: outcome.checkA.valid,
        validB: outcome.checkB.valid,
        invalidReasonA: outcome.checkA.valid ? null : outcome.checkA.reason,
        invalidReasonB: outcome.checkB.valid ? null : outcome.checkB.reason,
        winnerSeat: outcome.winnerSeat,
        winnerBotId: outcome.winnerSeat ? seats[outcome.winnerSeat].bot.id : null,
        reason: outcome.reason,
        earned: outcome.earned,
        capacityBeforeA: capBeforeA,
        capacityBeforeB: capBeforeB,
        capacityAfterA: seats.A.capacity,
        capacityAfterB: seats.B.capacity,
        scoreAfterA: seats.A.score,
        scoreAfterB: seats.B.score,
      });
    }
    return {
      playing: playingNumber,
      seatABotId: botInSeatA.id,
      seatBBotId: botInSeatB.id,
      records: records,
      scoreA: seats.A.score,
      scoreB: seats.B.score,
      capacityLeftA: seats.A.capacity,
      capacityLeftB: seats.B.capacity,
      ordersWonA: seats.A.won,
      ordersWonB: seats.B.won,
    };
  }

  // A full duel: botX vs botY on a seed. Playing 1 seats X in A, Y in B;
  // playing 2 swaps the seats over the identical order sequence. Totals
  // decide; equal totals draw. The returned log is self-contained and is
  // what export/import and the hash operate on.
  function runDuel(seed, botXId, botYId) {
    var botX = BA.getBot(botXId);
    var botY = BA.getBot(botYId);
    var orders = generateOrders(seed);
    var first = runPlaying(seed, orders, botX, botY, 1);
    var second = runPlaying(seed, orders, botY, botX, 2);
    // Totals per bot (not per seat): X scores as A then as B, Y the reverse.
    var totalX = first.scoreA + second.scoreB;
    var totalY = first.scoreB + second.scoreA;
    var log = {
      format: 'botarena-duel-log',
      version: 1,
      seed: String(seed),
      botX: botXId,
      botY: botYId,
      rules: {
        ordersPerDuel: RULES.ordersPerDuel,
        capacityStart: RULES.capacityStart,
        costPerUnit: RULES.costPerUnit,
        tieSeat: RULES.tieSeat,
      },
      orders: orders,
      playings: [first, second],
      totals: { botX: totalX, botY: totalY },
      winnerBotId: totalX > totalY ? botXId : totalY > totalX ? botYId : null,
      result: totalX > totalY ? 'botX' : totalY > totalX ? 'botY' : 'draw',
    };
    log.hash = BA.duelLogHash(logCore(log));
    return log;
  }

  // The part of the log the hash covers: everything except the hash itself.
  function logCore(log) {
    var core = {};
    Object.keys(log).forEach(function (k) { if (k !== 'hash') core[k] = log[k]; });
    return core;
  }

  // Recompute a log's hash and compare — used after import.
  function verifyLogHash(log) {
    return !!log && typeof log.hash === 'string' && BA.duelLogHash(logCore(log)) === log.hash;
  }

  // Human words for every machine reason, shared by arena and replay so
  // the explanation can never drift from the engine.
  var REASON_TEXT = {
    'lower-bid': 'lowest valid bid wins',
    'tie-seat-priority': 'equal bids — fixed seat priority: Seat A wins the tie',
    'only-valid-bid': 'only valid bid on the table',
    'no-valid-bid': 'no valid bid — order goes to nobody',
    'pass': 'passed (no bid)',
    'at-or-below-cost': 'invalid: at or below cost (3 pts/unit) — a valid bid must be above cost',
    'above-ceiling': 'invalid: above the price ceiling',
    'insufficient-capacity': 'invalid: not enough capacity left for this order',
    'ok': 'valid bid',
  };
  function reasonText(code) { return REASON_TEXT[code] || code; }

  BA.RULES = RULES;
  BA.generateOrders = generateOrders;
  BA.orderCost = orderCost;
  BA.checkBid = checkBid;
  BA.resolveOrder = resolveOrder;
  BA.runPlaying = runPlaying;
  BA.runDuel = runDuel;
  BA.logCore = logCore;
  BA.verifyLogHash = verifyLogHash;
  BA.reasonText = reasonText;
})(typeof window !== 'undefined' ? window : globalThis);
