// BotArena — the bot interface: the one contract every bot obeys.
//
// A bot is a plain object:
//   {
//     id: 'my-bot',              // stable machine name, used in logs
//     name: 'My Bot',            // display name
//     tagline: 'What it does',   // one line for the picker
//     color: '#ffb454',          // accent colour in the arena
//     decideBid: function (visibleState) { return 12; }  // or return null to pass
//   }
//
// decideBid(visibleState) is called once per order, in secret: a bot never
// sees the opponent's bid for the current order (sealed bids). It receives
// exactly what the rules let it see — the order, the ceiling and its own
// remaining capacity — plus bookkeeping about its own past orders.
//
// visibleState = {
//   orderIndex: 0..29,          // position in the 30-order sequence
//   ordersTotal: 30,
//   ordersLeft: 30..1,          // including the current order
//   orderSize: 1..5,            // capacity units this order needs
//   priceCeiling: 8..28,        // most points the customer will pay
//   costPerUnit: 3,             // points of cost per capacity unit
//   cost: orderSize * 3,        // this bot's cost if it wins
//   capacityLeft: 0..24,        // own remaining capacity this playing
//   capacityStart: 24,
//   seat: 'A' | 'B',            // own seat this playing (A wins ties)
//   playing: 1 | 2,             // first playing, or the seat-swapped replay
//   scoreSoFar: number,         // own points earned this playing
//   ordersWon: number,          // own orders won this playing
//   history: [ { orderIndex, orderSize, priceCeiling, ownBid, won, earned } ],
//   rng: function () -> [0,1)   // seeded stream, private to this bot+playing
// }
//
// Return value: an integer bid, or null (or undefined / 'pass') to pass.
// A bid only counts when it is valid: strictly above cost, at or below the
// ceiling, and the bot still has enough capacity. Anything else is treated
// as an invalid bid and loses the order (the replay screen explains why).
// Bots must be deterministic: use visibleState.rng, never Math.random or
// the clock, or the same seed would stop reproducing the same duel.
(function (global) {
  'use strict';
  var BA = global.BotArena = global.BotArena || {};

  var registry = {};   // id -> bot
  var order = [];      // ids in registration order

  // Register a bot so it appears in every picker, the leaderboard and the
  // version comparison. Returns the bot, or throws on a malformed bot so a
  // developer finds the mistake immediately instead of mid-duel.
  function registerBot(bot) {
    if (!bot || typeof bot !== 'object') throw new Error('registerBot: bot must be an object');
    if (!bot.id || typeof bot.id !== 'string') throw new Error('registerBot: bot.id (string) is required');
    if (typeof bot.decideBid !== 'function') {
      throw new Error('registerBot: bot "' + bot.id + '" needs decideBid(visibleState)');
    }
    if (registry[bot.id]) throw new Error('registerBot: duplicate bot id "' + bot.id + '"');
    var entry = {
      id: bot.id,
      name: bot.name || bot.id,
      tagline: bot.tagline || '',
      color: bot.color || '#9fd8ff',
      version: bot.version || '',
      family: bot.family || bot.id,
      decideBid: bot.decideBid,
    };
    registry[bot.id] = entry;
    order.push(bot.id);
    return entry;
  }

  function getBot(id) {
    var bot = registry[id];
    if (!bot) throw new Error('Unknown bot id: ' + id);
    return bot;
  }

  function listBots() {
    return order.map(function (id) { return registry[id]; });
  }

  // Normalise whatever decideBid returned into bid-or-pass:
  // null / undefined / 'pass' / NaN  ->  null (pass)
  // a finite number                 ->  rounded to the nearest integer bid
  // The engine then checks validity; this helper never hides an invalid
  // bid by clamping it, because the replay must show what the bot did.
  function normaliseBid(raw) {
    if (raw === null || raw === undefined || raw === 'pass') return null;
    var n = Number(raw);
    if (!isFinite(n)) return null;
    return Math.round(n);
  }

  BA.registerBot = registerBot;
  BA.getBot = getBot;
  BA.listBots = listBots;
  BA.normaliseBid = normaliseBid;
  BA.BOT_INTERFACE_DOC = [
    'decideBid(visibleState) -> integer bid | null (pass)',
    'visibleState: orderIndex, ordersLeft, orderSize (1-5), priceCeiling (8-28),',
    'costPerUnit (3), cost, capacityLeft (starts 24), seat ("A" wins ties),',
    'playing (1 or 2, seats swap), scoreSoFar, ordersWon, history, rng() seeded.',
    'Valid bid: cost < bid <= priceCeiling and capacityLeft >= orderSize.',
    'Lowest valid bid wins; equal bids go to Seat A; winner earns bid - cost.',
  ].join('\n');
})(typeof window !== 'undefined' ? window : globalThis);
