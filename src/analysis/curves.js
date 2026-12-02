'use strict';

/**
 * Cohort curves from raw counts. Sum first, divide last: retention is
 * retained / installs, revenue per install is revenue / installs, LTV is the
 * running sum. The paid benchmark pools every paid channel by adding their
 * raw counts, which weights each channel by its installs.
 */

function emptyCurve(horizon) {
  return { installs: 0, retained: new Array(horizon + 1).fill(0), revenue: new Array(horizon + 1).fill(0) };
}

function sumRows(rows, keyOf) {
  const horizon = Math.max(...rows.map((r) => r.day));
  const by = new Map();
  for (const r of rows) {
    const key = keyOf(r);
    if (key == null) continue;
    if (!by.has(key)) by.set(key, { ...emptyCurve(horizon), seen: new Set() });
    const c = by.get(key);
    if (!c.seen.has(r.channel)) {
      c.seen.add(r.channel);
      c.installs += r.installs;
    }
    c.retained[r.day] += r.retained;
    c.revenue[r.day] += r.revenue;
  }
  return by;
}

function finish(c) {
  const retention = c.retained.map((n) => n / c.installs);
  const rpi = c.revenue.map((n) => n / c.installs);
  const ltv = [];
  rpi.reduce((acc, v, d) => (ltv[d] = acc + v), 0);
  return { installs: c.installs, retention, rpi, ltv };
}

function buildCurves(rows, { minChannelInstalls }) {
  const channels = {};
  const skipped = [];
  for (const [channel, c] of sumRows(rows, (r) => (r.kind === 'rewarded' ? r.channel : null))) {
    if (c.installs < minChannelInstalls) skipped.push({ channel, installs: c.installs });
    else channels[channel] = finish(c);
  }
  const paid = sumRows(rows, (r) => (r.kind === 'paid' ? 'paid' : null)).get('paid');
  return { benchmark: finish(paid), channels, skipped };
}

function smooth(arr, window) {
  const half = Math.floor(window / 2);
  return arr.map((_, i) => {
    const slice = arr.slice(Math.max(0, i - half), Math.min(arr.length, i + half + 1));
    return slice.reduce((a, b) => a + b, 0) / slice.length;
  });
}

module.exports = { buildCurves, smooth };
