'use strict';

/**
 * Nightly (and on-demand) refresh for one game:
 *   lock -> pull both windows -> analyze -> save snapshot -> update index -> clean up
 *
 * - One run per game at a time (a lock with an expiry, so a crashed run cannot
 *   block forever). A manual refresh also has a cooldown.
 * - Each run is recorded with the step it reached, so a failure says where.
 * - Snapshots are immutable and dated; old ones are deleted after a set age.
 * - Suggestions are not frozen into the snapshot: config (the network's reward
 *   steps, bids) is merged in when the snapshot is read, so an edit shows at once.
 */

const cfgDefault = require('../config');
const { pullWindow } = require('./pull');
const { analyze } = require('../analysis');

const LOCK_MS = 30 * 60e3;
const COOLDOWN_MS = 60 * 60e3;

function createRefresher({ store, sources, getGoals, getCpi, cfg = cfgDefault, now = () => new Date(), alert = async () => {} }) {
  async function refresh(game, { manual = false } = {}) {
    const at = now();
    const lockKey = `locks/${game}`;
    const lock = await store.get(lockKey);
    if (lock && at - Date.parse(lock.at) < LOCK_MS) return { status: 'busy' };
    if (manual) {
      const last = await store.get(`index/${game}`);
      if (last && at - Date.parse(last.at) < COOLDOWN_MS) return { status: 'cooldown', until: new Date(Date.parse(last.at) + COOLDOWN_MS).toISOString() };
    }
    await store.set(lockKey, { at: at.toISOString() });

    const run = { game, at: at.toISOString(), manual, step: 'pull', warnings: [] };
    try {
      const mature = await pullWindow(sources, { game, horizon: cfg.windows.mature, fallbackHorizon: cfg.windows.recent });
      const recent = await pullWindow(sources, { game, horizon: cfg.windows.recent });
      run.warnings.push(...mature.warnings, ...recent.warnings);

      run.step = 'analyze';
      const report = analyze({ mature, recent, cpi: await getCpi(game), goals: await getGoals(game) }, cfg);

      run.step = 'save';
      const id = `${game}/${at.toISOString()}`;
      await store.set(`snapshots/${id}`, { at: run.at, game, report, warnings: run.warnings });
      await store.set(`index/${game}`, { at: run.at, snapshot: id });

      run.step = 'cleanup';
      const cutoff = at - cfg.keepSnapshotsDays * 86400e3;
      for (const key of await store.keys(`snapshots/${game}/`)) {
        if (Date.parse(key.split('/').pop()) < cutoff) await store.delete(key);
      }
      run.step = 'done';
      run.status = 'ok';
      return { status: 'ok', snapshot: id, warnings: run.warnings };
    } catch (e) {
      run.status = 'failed';
      run.error = e.message;
      await alert({ game, step: run.step, message: e.message });
      return { status: 'failed', step: run.step, error: e.message };
    } finally {
      await store.set(`runs/${game}/${run.at}`, run);
      await store.delete(lockKey);
    }
  }
  return { refresh };
}

/** Tiny key-value store with the same calls as the production one. */
class MemoryStore {
  constructor() {
    this.data = new Map();
  }
  async get(k) {
    return this.data.get(k) ?? null;
  }
  async set(k, v) {
    this.data.set(k, v);
  }
  async delete(k) {
    this.data.delete(k);
  }
  async keys(prefix) {
    return [...this.data.keys()].filter((k) => k.startsWith(prefix)).sort();
  }
}

module.exports = { createRefresher, MemoryStore };
