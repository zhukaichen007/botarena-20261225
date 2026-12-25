// BotArena — the built-in reference bots. All deterministic: the only
// randomness anywhere is Zufall-fix, and it draws from the seeded stream
// the engine hands it, so a seed always reproduces the same duel.
//
//   Sprint      bids just above cost to win volume
//   Marge v1    bids for a fat margin, passes on thin orders
//   Marge v2    Marge retuned: higher target margin, discounts only
//               when capacity would otherwise go unused
//   Taktik v1   adapts margin to capacity vs orders left
//   Taktik v2   Taktik retuned: sharper endgame, size-aware pricing
//   Zufall-fix  seeded pseudo-random bids (the control group)
//   Sparsam     capacity miser: only small, rich orders
(function (global) {
  'use strict';
  var BA = global.BotArena = global.BotArena || {};

  // Shared guard rails. canCarry: capacity suffices. bidForMargin: the bid
  // that earns `margin` points if it wins, or null when that bid would sit
  // above the ceiling (no valid bid can earn that margin here).
  function canCarry(s) { return s.capacityLeft >= s.orderSize; }
  function bidForMargin(s, margin) {
    var bid = s.cost + margin;
    return bid <= s.priceCeiling ? bid : null;
  }
  function maxMargin(s) { return s.priceCeiling - s.cost; }

  // Sprint: margin of 1 (2 on rich orders where the ceiling is far away).
  // Wins almost everything it can carry, burns its 24 capacity fast, and
  // earns a point or two at a time. The volume baseline.
  function sprintDecideBid(s) {
    if (!canCarry(s)) return null;
    if (maxMargin(s) < 1) return null; // no valid bid exists
    return bidForMargin(s, maxMargin(s) >= 9 ? 2 : 1);
  }

  // Marge v1: wants at least 55% of the available margin, minimum 4 points.
  // Passes rather than discount, so it often finishes with capacity spare
  // and a few large wins.
  function margeV1DecideBid(s) {
    if (!canCarry(s)) return null;
    var want = Math.max(4, Math.ceil(maxMargin(s) * 0.55));
    if (want > maxMargin(s)) return null;
    return bidForMargin(s, want);
  }

  // Marge v2: the retune. Testing showed discounting just burns capacity
  // on cheap wins, so v2 raises the target to 68% of headroom (minimum 5)
  // and only discounts when capacity would otherwise go unused: in the
  // last eight orders with capacity to spare it takes any profit. Same
  // family, measurably different behaviour — what the comparison is for.
  function margeV2DecideBid(s) {
    if (!canCarry(s)) return null;
    if (maxMargin(s) < 1) return null;
    if (s.ordersLeft <= 8 && s.capacityLeft >= s.ordersLeft) {
      return bidForMargin(s, Math.min(3, maxMargin(s)));
    }
    var want = Math.max(5, Math.ceil(maxMargin(s) * 0.68));
    if (want > maxMargin(s)) return null;
    return bidForMargin(s, want);
  }

  // Taktik v1: paces capacity against orders left. Capacity per remaining
  // order above ~1.6 means "plenty" (bid keenly, margin 2); below ~0.8 it
  // is scarce (hold out for margin 6); between, margin 4. Passes orders it
  // cannot carry and orders with no valid bid.
  function taktikV1DecideBid(s) {
    if (!canCarry(s)) return null;
    if (maxMargin(s) < 1) return null;
    var pace = s.capacityLeft / s.ordersLeft;
    var margin = pace >= 1.6 ? 2 : pace <= 0.8 ? 6 : 4;
    if (margin > maxMargin(s)) {
      // Scarce capacity is not spent on a thin order; plentiful capacity is.
      return pace >= 1.6 ? bidForMargin(s, maxMargin(s)) : null;
    }
    return bidForMargin(s, margin);
  }

  // Taktik v2: the retune. Three changes over v1:
  //   1. size-aware: big orders (4-5 units) must pay more per unit, small
  //      orders are priced keenly because they barely dent capacity;
  //   2. endgame: with capacity that cannot all be spent, margin falls to 1;
  //   3. rich orders (margin headroom >= 10) are never passed, even when
  //      capacity is scarce — it bids the ceiling-minus-a-little instead.
  function taktikV2DecideBid(s) {
    if (!canCarry(s)) return null;
    if (maxMargin(s) < 1) return null;
    var pace = s.capacityLeft / s.ordersLeft;
    if (s.ordersLeft <= 6 && s.capacityLeft >= s.ordersLeft) {
      return bidForMargin(s, 1); // spend it or lose it
    }
    var margin;
    if (pace >= 1.6) margin = 2;
    else if (pace <= 0.8) margin = 7;
    else margin = 4;
    if (s.orderSize >= 4) margin += 2;
    if (s.orderSize === 1) margin = Math.max(1, margin - 1);
    if (margin > maxMargin(s)) {
      if (maxMargin(s) >= 10) return bidForMargin(s, maxMargin(s) - 2);
      return pace >= 1.6 ? bidForMargin(s, Math.max(1, maxMargin(s))) : null;
    }
    return bidForMargin(s, margin);
  }

  // Zufall-fix: seeded pseudo-random. Draws a margin uniformly from
  // -1..headroom, so it occasionally bids at/below cost (invalid, and the
  // replay says so) and sometimes passes outright. Deterministic per seed:
  // "fix" is the point — the same seed rolls the same bids.
  function zufallFixDecideBid(s) {
    if (!canCarry(s)) return null;
    var roll = s.rng();
    if (roll < 0.12) return null; // random pass
    var headroom = maxMargin(s);
    var margin = Math.floor(s.rng() * (headroom + 2)) - 1; // -1 .. headroom
    return s.cost + margin;
  }

  // Sparsam: the capacity miser. Only orders of size <= 2 with at least
  // 5 points of headroom, bid at margin 5. Starves against Sprint, but
  // every win is efficient; a useful foil for pacing experiments.
  function sparsamDecideBid(s) {
    if (!canCarry(s)) return null;
    if (s.orderSize > 2) return null;
    if (maxMargin(s) < 5) return null;
    return bidForMargin(s, 5);
  }

  BA.registerBot({ id: 'sprint', name: 'Sprint', family: 'Sprint', color: '#ffb454',
    tagline: 'Bids just above cost, wins volume, burns capacity fast.',
    decideBid: sprintDecideBid });
  BA.registerBot({ id: 'marge-v1', name: 'Marge v1', family: 'Marge', version: 'v1', color: '#ff7a9e',
    tagline: 'Holds out for a fat margin, passes thin orders.',
    decideBid: margeV1DecideBid });
  BA.registerBot({ id: 'marge-v2', name: 'Marge v2', family: 'Marge', version: 'v2', color: '#ff9ec4',
    tagline: 'Marge retuned: higher target, endgame discount.',
    decideBid: margeV2DecideBid });
  BA.registerBot({ id: 'taktik-v1', name: 'Taktik v1', family: 'Taktik', version: 'v1', color: '#4dd8ff',
    tagline: 'Adapts margin to capacity vs orders left.',
    decideBid: taktikV1DecideBid });
  BA.registerBot({ id: 'taktik-v2', name: 'Taktik v2', family: 'Taktik', version: 'v2', color: '#7dffcb',
    tagline: 'Taktik retuned: size-aware, sharp endgame.',
    decideBid: taktikV2DecideBid });
  BA.registerBot({ id: 'zufall-fix', name: 'Zufall-fix', family: 'Zufall-fix', color: '#c39bff',
    tagline: 'Seeded pseudo-random bids. The control group.',
    decideBid: zufallFixDecideBid });
  BA.registerBot({ id: 'sparsam', name: 'Sparsam', family: 'Sparsam', color: '#ffe066',
    tagline: 'Capacity miser: small rich orders only.',
    decideBid: sparsamDecideBid });
})(typeof window !== 'undefined' ? window : globalThis);
