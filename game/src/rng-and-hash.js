// BotArena — deterministic random numbers and the duel-log hash.
// Everything here is a pure function of its input: no clock, no Math.random,
// so the same seed always rebuilds the same orders, bids and log.
(function (global) {
  'use strict';
  var BA = global.BotArena = global.BotArena || {};

  // Turn any seed text ("arena-7", "20261225", ...) into a 32-bit integer.
  // FNV-1a over the characters, finished with a xorshift avalanche so that
  // neighbouring seeds ("7" and "8") land far apart.
  function seedToInt(seed) {
    var text = String(seed == null ? '' : seed);
    var h = 0x811c9dc5;
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i) & 0xff;
      h = Math.imul(h, 0x01000193);
      h ^= (text.charCodeAt(i) >> 8) & 0xff;
      h = Math.imul(h, 0x01000193);
    }
    h ^= h >>> 16; h = Math.imul(h, 0x7feb352d);
    h ^= h >>> 15; h = Math.imul(h, 0x846ca68b);
    h ^= h >>> 16;
    return h >>> 0;
  }

  // mulberry32: a tiny, fast, well-distributed 32-bit generator.
  // Returns a function; each call yields a float in [0, 1).
  function mulberry32(state) {
    var a = state >>> 0;
    return function nextRandom() {
      a = (a + 0x6d2b79f5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // A named stream: the order sequence, each bot and each playing get their
  // own stream derived from the duel seed, so one consumer can never shift
  // another consumer's numbers.
  function rngStream(seed, streamName) {
    return mulberry32(seedToInt(String(seed) + '::' + streamName));
  }

  function randomInt(rng, lo, hi) { // inclusive both ends
    return lo + Math.floor(rng() * (hi - lo + 1));
  }

  // Canonical JSON: object keys sorted at every depth, no spaces.
  // Two equal logs therefore hash identically regardless of key order.
  function canonicalJson(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) {
      return '[' + value.map(canonicalJson).join(',') + ']';
    }
    var keys = Object.keys(value).sort();
    var parts = [];
    for (var i = 0; i < keys.length; i++) {
      if (value[keys[i]] === undefined) continue;
      parts.push(JSON.stringify(keys[i]) + ':' + canonicalJson(value[keys[i]]));
    }
    return '{' + parts.join(',') + '}';
  }

  // Short duel-log hash: two independent FNV-1a passes (different offsets)
  // over the canonical log, printed as 16 hex digits grouped in fours.
  // It is a fingerprint for spotting "same duel / different duel" at a
  // glance, not a cryptographic signature.
  function duelLogHash(logCore) {
    var text = canonicalJson(logCore);
    function pass(offset, prime) {
      var h = offset >>> 0;
      for (var i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i) & 0xff;
        h = Math.imul(h, prime);
        h ^= (text.charCodeAt(i) >> 8) & 0xff;
        h = Math.imul(h, prime);
      }
      return (h >>> 0).toString(16).padStart(8, '0');
    }
    var hex = pass(0x811c9dc5, 0x01000193) + pass(0x9e3779b1, 0x85ebca6b);
    return hex.slice(0, 4) + '-' + hex.slice(4, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16);
  }

  BA.seedToInt = seedToInt;
  BA.mulberry32 = mulberry32;
  BA.rngStream = rngStream;
  BA.randomInt = randomInt;
  BA.canonicalJson = canonicalJson;
  BA.duelLogHash = duelLogHash;
})(typeof window !== 'undefined' ? window : globalThis);
