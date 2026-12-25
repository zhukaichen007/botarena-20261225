// BotArena — duel-log JSON export and import (developer page).
// Export: the full log (seed, bots, orders, both playings, totals, hash)
// as pretty JSON a developer can download, copy, diff or archive.
// Import: parse, validate shape and rules, verify the hash, then replay
// the duel from seed+bots and check the replayed log matches the imported
// one — so a hand-edited log is caught twice.
(function (global) {
  'use strict';
  var BA = global.BotArena = global.BotArena || {};

  function exportDuelLogJson(log) {
    return JSON.stringify(log, null, 2);
  }

  function exportFileName(log) {
    return 'botarena-duel-seed-' + String(log.seed).replace(/[^A-Za-z0-9_-]+/g, '-') +
      '-' + log.botX + '-vs-' + log.botY + '.json';
  }

  // Structural validation with developer-readable errors. Returns
  // { ok: true, log } or { ok: false, errors: [..] } — never throws on
  // bad input, because pasted JSON is exactly where mistakes live.
  function importDuelLogJson(text) {
    var errors = [];
    var log;
    try {
      log = JSON.parse(text);
    } catch (e) {
      return { ok: false, errors: ['Not valid JSON: ' + e.message] };
    }
    if (!log || typeof log !== 'object' || Array.isArray(log)) {
      return { ok: false, errors: ['Top level must be a duel-log object.'] };
    }
    if (log.format !== 'botarena-duel-log') errors.push('format must be "botarena-duel-log".');
    if (log.version !== 1) errors.push('version must be 1.');
    if (typeof log.seed !== 'string' || log.seed === '') errors.push('seed must be a non-empty string.');
    ['botX', 'botY'].forEach(function (k) {
      if (typeof log[k] !== 'string') errors.push(k + ' must be a bot id string.');
      else {
        try { BA.getBot(log[k]); } catch (e) { errors.push(k + ': unknown bot id "' + log[k] + '".'); }
      }
    });
    if (!Array.isArray(log.orders) || log.orders.length !== BA.RULES.ordersPerDuel) {
      errors.push('orders must list exactly ' + BA.RULES.ordersPerDuel + ' orders.');
    } else {
      log.orders.forEach(function (o, i) {
        if (!o || !Number.isInteger(o.size) || o.size < 1 || o.size > 5) {
          errors.push('orders[' + i + '].size must be an integer 1-5.');
        }
        if (!o || !Number.isInteger(o.ceiling) || o.ceiling < 8 || o.ceiling > 28) {
          errors.push('orders[' + i + '].ceiling must be an integer 8-28.');
        }
      });
    }
    if (!Array.isArray(log.playings) || log.playings.length !== 2) {
      errors.push('playings must hold the two seat-swapped playings.');
    } else {
      log.playings.forEach(function (p, pi) {
        if (!p || !Array.isArray(p.records) || p.records.length !== BA.RULES.ordersPerDuel) {
          errors.push('playings[' + pi + '].records must hold 30 order records.');
        }
      });
      if (log.playings[0] && log.playings[1] &&
          log.playings[0].seatABotId === log.playings[1].seatABotId) {
        errors.push('Seats must swap between playings (Seat A bot differs).');
      }
    }
    if (!log.totals || !Number.isFinite(log.totals.botX) || !Number.isFinite(log.totals.botY)) {
      errors.push('totals.botX and totals.botY must be numbers.');
    }
    if (errors.length) return { ok: false, errors: errors };

    if (!BA.verifyLogHash(log)) {
      return { ok: false, errors: [
        'Hash check failed: log.hash does not match the log contents. ' +
        'The log was edited or corrupted after export.'] };
    }
    // Strongest check: replay from seed + bots and demand an identical log.
    var replayed = BA.runDuel(log.seed, log.botX, log.botY);
    if (BA.canonicalJson(BA.logCore(replayed)) !== BA.canonicalJson(BA.logCore(log))) {
      return { ok: false, errors: [
        'Replay check failed: re-running seed "' + log.seed + '" with ' +
        log.botX + ' vs ' + log.botY + ' produces a different log.'] };
    }
    return { ok: true, log: log, replayedHash: replayed.hash };
  }

  BA.exportDuelLogJson = exportDuelLogJson;
  BA.exportFileName = exportFileName;
  BA.importDuelLogJson = importDuelLogJson;
})(typeof window !== 'undefined' ? window : globalThis);
