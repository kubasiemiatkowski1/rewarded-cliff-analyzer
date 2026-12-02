'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const cfg = require('../config');
const { createRefresher, MemoryStore } = require('./refresh');
const { pullWindow } = require('./pull');
const { digest } = require('./digest');
const { cohortRows, funnelRows, publisherRows, demoDataset } = require('../data/synthetic');
const { analyze } = require('../analysis');
const { createNarrator, grounded } = require('../ai/narrative');
const { brief } = require('../brief');

const sources = {
  cohorts: async ({ horizon }) => cohortRows({ horizon }),
  funnel: async () => funnelRows(),
  publishers: async () => publisherRows(),
};
const deps = (over = {}) => ({
  store: new MemoryStore(), sources, getGoals: async () => ({ checkpointRoas: 0.3 }), getCpi: async () => demoDataset().cpi,
  now: () => new Date('2026-03-20T02:00:00Z'), ...over,
});

test('refresh saves a snapshot and index, records the run, releases the lock', async () => {
  const d = deps();
  const r = await createRefresher(d).refresh('game-a');
  assert.equal(r.status, 'ok');
  const idx = await d.store.get('index/game-a');
  assert.equal(idx.snapshot, 'game-a/2026-03-20T02:00:00.000Z');
  assert.equal((await d.store.get(`snapshots/${idx.snapshot}`)).report.channels['offerwall-a'].mature.cliff.status, 'cliff');
  assert.equal(await d.store.get('locks/game-a'), null);
});

test('a manual refresh inside the cooldown and a run while locked are refused', async () => {
  const d = deps();
  const ref = createRefresher(d);
  await ref.refresh('game-a');
  assert.equal((await ref.refresh('game-a', { manual: true })).status, 'cooldown');
  await d.store.set('locks/game-a', { at: '2026-03-20T01:50:00Z' });
  assert.equal((await ref.refresh('game-a')).status, 'busy');
});

test('a failure says which step, alerts, and still releases the lock', async () => {
  const alerts = [];
  const d = deps({ getGoals: async () => { throw new Error('goals table missing'); }, alert: async (a) => alerts.push(a) });
  const r = await createRefresher(d).refresh('game-a');
  assert.deepEqual([r.status, r.step], ['failed', 'analyze']);
  assert.equal(alerts[0].step, 'analyze');
  assert.equal(await d.store.get('locks/game-a'), null);
});

test('pulls are strict: row limit fails, short horizon retries, optional sources warn', async () => {
  await assert.rejects(pullWindow({ ...sources, cohorts: async () => new Array(5000).fill({}) }, { game: 'g', horizon: 60 }), /row limit/);
  const short = await pullWindow({ ...sources, cohorts: async ({ horizon }) => cohortRows({ horizon: Math.min(horizon, 30) }) }, { game: 'g', horizon: 60, fallbackHorizon: 30 });
  assert.equal(short.horizon, 30);
  const noPubs = await pullWindow({ ...sources, publishers: async () => { throw new Error('API down'); } }, { game: 'g', horizon: 30 });
  assert.deepEqual(noPubs.publishers, []);
  assert.match(noPubs.warnings[0], /publishers: API down/);
});

test('old snapshots are cleaned up', async () => {
  const d = deps();
  await d.store.set('snapshots/game-a/2026-01-01T02:00:00.000Z', {});
  await createRefresher(d).refresh('game-a');
  assert.deepEqual(await d.store.keys('snapshots/game-a/'), ['snapshots/game-a/2026-03-20T02:00:00.000Z']);
});

test('digest reports only real status flips against a week-old snapshot', () => {
  const now = { at: '2026-03-20T02:00:00Z', report: analyze(demoDataset()) };
  const old = analyze(demoDataset());
  old.channels['offerwall-b'].recent.pace = { status: 'on-pace' };
  const snaps = [{ at: '2026-03-13T02:00:00Z', report: old }, { at: '2026-03-17T02:00:00Z', report: analyze(demoDataset()) }];
  const d = digest(now, snaps, cfg);
  assert.equal(d.since, '2026-03-13T02:00:00Z');
  assert.deepEqual(d.lines, ['offerwall-b: on-pace -> off-pace']);
  assert.match(digest(now, [snaps[1]], cfg).note, /No snapshot/);
});

test('explain: grounded answers pass, invented numbers fall back to facts, cache hits are free', async () => {
  const channel = analyze(demoDataset()).channels['offerwall-a'];
  let calls = 0;
  const honest = { message: async (p) => { calls++; return { text: `Cliff on day ${channel.mature.cliff.day}.` }; } };
  const explain = createNarrator({ llm: honest });
  assert.equal((await explain({ snapshotAt: 't1', channel })).source, 'ai');
  assert.equal((await explain({ snapshotAt: 't1', channel })).cached, true);
  assert.equal(calls, 1);

  const liar = createNarrator({ llm: { message: async () => ({ text: 'ROAS will reach 42% next month.' }) } });
  const r = await liar({ snapshotAt: 't1', channel });
  assert.equal(r.source, 'facts');
  assert.equal(grounded('day 13', ['cliff on day 13']), true);
});

test('brief renders the sections a network rep needs', () => {
  const text = brief(analyze(demoDataset()).channels['offerwall-a']);
  for (const s of ['## Curve', '## Pace', '## Milestones', '## Publishers', '## Suggested changes']) assert.ok(text.includes(s), s);
});
