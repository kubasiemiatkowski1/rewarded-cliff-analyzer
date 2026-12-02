'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const cfg = require('../config');
const { analyze } = require('.');
const { findCliff, breakEven } = require('./cliff');
const { buildCurves } = require('./curves');
const { paceFor } = require('./targets');
const { medianDay } = require('./funnel');
const { rankPublishers } = require('./publishers');
const { demoDataset } = require('../data/synthetic');

const report = analyze(demoDataset());
const ch = report.channels;

test('each demo network tells its story', () => {
  assert.equal(ch['offerwall-a'].mature.cliff.status, 'cliff');
  assert.ok(ch['offerwall-a'].mature.cliff.day >= 10 && ch['offerwall-a'].mature.cliff.day <= 16);
  assert.ok(ch['offerwall-a'].mature.cliff.rewardEnd < ch['offerwall-a'].mature.cliff.day);
  assert.equal(ch['offerwall-b'].mature.cliff.status, 'no-bump');
  assert.equal(ch['offerwall-c'].mature.cliff.status, 'no-cliff');
  assert.deepEqual(report.skipped.map((s) => s.channel), ['offerwall-d']);
});

test('one noisy day below paid is not a cliff', () => {
  const ratio = [null, 1.3, 1.4, 1.3, 0.9, 1.2, 1.2, 1.1, 1.1, 1.1, 1.1, 1.1, 1.1];
  assert.equal(findCliff(ratio, { ...cfg, confirmDays: 5 }).status, 'no-cliff');
  const real = [null, 1.3, 1.4, 1.3, 0.9, 0.8, 0.9, 1.01, 0.8, 0.7, 0.7, 0.7];
  assert.equal(findCliff(real, { ...cfg, confirmDays: 5 }).day, 4);
});

test('benchmark pools paid channels by summing counts (install-weighted)', () => {
  const rows = [
    { channel: 'p1', kind: 'paid', day: 0, installs: 900, retained: 900, revenue: 90 },
    { channel: 'p1', kind: 'paid', day: 1, installs: 900, retained: 450, revenue: 9 },
    { channel: 'p2', kind: 'paid', day: 0, installs: 100, retained: 100, revenue: 10 },
    { channel: 'p2', kind: 'paid', day: 1, installs: 100, retained: 10, revenue: 1 },
  ];
  const { benchmark } = buildCurves(rows, { minChannelInstalls: 0 });
  assert.equal(benchmark.retention[1], 0.46); // 460 / 1000, not the 0.275 average of 0.5 and 0.1
});

test('a front-loaded channel gets a higher early goal; recent borrows mature shares', () => {
  const a = ch['offerwall-a'];
  assert.ok(a.mature.pace.multiplier > 1);
  assert.equal(a.recent.pace.borrowed, true);
  assert.equal(a.recent.pace.multiplier, a.mature.pace.multiplier);
  assert.equal(ch['offerwall-b'].mature.pace.status, 'off-pace');
  const young = { ltv: [0, 0.1, 0.2] };
  assert.equal(paceFor({ curve: young, bench: young, cpi: 1, goal: 0.3, cfg }).status, 'immature');
});

test('break-even is observed when reached, projected and labelled when not', () => {
  const ltv = Array.from({ length: 31 }, (_, d) => 0.1 * Math.sqrt(d));
  assert.deepEqual(breakEven(ltv, 0.3, cfg), { day: 9, projected: false });
  const p = breakEven(ltv, 1, cfg);
  assert.equal(p.projected, true);
  assert.ok(p.day >= 95 && p.day <= 105); // 0.1 * sqrt(d) = 1 at d = 100
});

test('funnel: lead peak, how far the reward carries, interpolated median day', () => {
  assert.equal(ch['offerwall-a'].funnel.leadPeaksAt, 'm3');
  assert.equal(ch['offerwall-a'].funnel.carriesTo, 'm4');
  assert.equal(ch['offerwall-b'].funnel.leadPeaksAt, null);
  assert.equal(medianDay([{ day: 1, count: 20 }, { day: 3, count: 60 }, { day: 7, count: 100 }], 100), 2.5);
});

test('publishers: calibrated to channel revenue, quartiles, thin ones never cut', () => {
  const r = ch['offerwall-a'].publishers;
  assert.equal(r.rankedOn, 'calibrated value per install');
  const weighted = r.publishers.reduce((s, p) => s + p.valuePerInstall * p.installs, 0) / r.publishers.reduce((s, p) => s + p.installs, 0);
  const { channels } = buildCurves(demoDataset().mature.cohorts, cfg);
  const ltv = channels['offerwall-a'].ltv;
  assert.ok(Math.abs(weighted - ltv[ltv.length - 1]) < 0.01); // calibrated to the warehouse's revenue per install
  assert.equal(r.publishers.find((p) => p.publisher === 'pub-08').action, 'Hold (thin)');
  assert.ok(r.publishers.some((p) => p.action === 'Cut'));

  const withCost = rankPublishers(
    [{ publisher: 'x', installs: 500, reportedValue: 100, d7Retention: 0.2, cost: 50 }, { publisher: 'y', installs: 500, reportedValue: 100, d7Retention: 0.3, cost: 200 }],
    { channelRpi: 1, minPublisherInstalls: 100 },
  );
  assert.equal(withCost.rankedOn, 'gross ROAS');
  assert.equal(withCost.publishers[0].publisher, 'x');
});
