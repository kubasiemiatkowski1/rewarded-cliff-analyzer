'use strict';

/**
 * Synthetic data with the same shape the warehouse and attribution APIs
 * return. Four made-up offerwall networks, each with one story:
 *   offerwall-a  leads paid while the reward runs, then falls off a cliff
 *   offerwall-b  never leads (no bump)
 *   offerwall-c  leads and keeps leading (no cliff)
 *   offerwall-d  too few installs: skipped, never analyzed
 * Two paid channels form the benchmark.
 */

const PAID = ['paid-1', 'paid-2'];
const REWARDED = ['offerwall-a', 'offerwall-b', 'offerwall-c', 'offerwall-d'];

const baseRetention = (d) => (d === 0 ? 1 : 0.42 * d ** -0.5);
const baseRevenue = (d) => 0.06 * (d === 0 ? 1.5 : d ** -0.45); // revenue per install that day

// Multiplier vs paid, per day since install
const STORY = {
  'paid-1': () => 1,
  'paid-2': () => 0.95,
  'offerwall-a': (d) => (d <= 9 ? 1.6 : d >= 15 ? 0.6 : 1.6 - (d - 9) * (1 / 6)),
  'offerwall-b': () => 0.8,
  'offerwall-c': () => 1.3,
  'offerwall-d': () => 1.1, // too small to analyze: skipped
};

const INSTALLS = { 'paid-1': 6000, 'paid-2': 4000, 'offerwall-a': 3000, 'offerwall-b': 2500, 'offerwall-c': 1200, 'offerwall-d': 200 };
const CPI = { 'offerwall-a': 1.25, 'offerwall-b': 1.5, 'offerwall-c': 1.1, 'offerwall-d': 1.0 };

/** Cohort rows: one per channel and day since install, raw counts and sums. */
function cohortRows({ horizon = 60, shift = {} } = {}) {
  const rows = [];
  for (const channel of [...PAID, ...REWARDED]) {
    const installs = INSTALLS[channel];
    const m = (d) => STORY[channel](d) * (shift[channel] || 1);
    for (let d = 0; d <= horizon; d++) {
      rows.push({
        channel,
        kind: PAID.includes(channel) ? 'paid' : 'rewarded',
        day: d,
        installs,
        retained: Math.round(installs * Math.min(1, baseRetention(d) * (d === 0 ? 1 : m(d)))),
        revenue: Math.round(installs * baseRevenue(d) * m(d) * 100) / 100,
      });
    }
  }
  return rows;
}

const MILESTONES = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6'];
const PAID_REACH = [0.6, 0.4, 0.25, 0.15, 0.08, 0.04];
const REACH_STORY = {
  'offerwall-a': [1.5, 1.8, 2.2, 1.6, 0.9, 0.5],
  'offerwall-b': [0.9, 0.8, 0.7, 0.6, 0.5, 0.4],
  'offerwall-c': [1.3, 1.3, 1.3, 1.3, 1.3, 1.3],
};

/** Event funnel: how many installs reached each milestone, with cumulative counts by day. */
function funnelRows() {
  const rows = [];
  const channels = { paid: null, ...REACH_STORY };
  for (const [channel, story] of Object.entries(channels)) {
    const installs = channel === 'paid' ? INSTALLS['paid-1'] + INSTALLS['paid-2'] : INSTALLS[channel];
    MILESTONES.forEach((event, i) => {
      const reached = Math.round(installs * PAID_REACH[i] * (story ? story[i] : 1));
      const medianDay = (i + 1) * 2 * (story && story[i] > 1 ? 0.7 : 1);
      const samples = [1, 3, 7, 14, 30].map((day) => ({ day, count: Math.round(reached * (1 - Math.exp((-day * Math.LN2) / medianDay))) }));
      rows.push({ channel, installs, event, reached, samples });
    });
  }
  return rows;
}

/** Publisher rows: the network reports installs and its own value estimate, but no cost. */
function publisherRows() {
  const pubs = [
    ['pub-01', 900, 2100, 0.31], ['pub-02', 650, 980, 0.22], ['pub-03', 420, 1500, 0.35], ['pub-04', 380, 300, 0.12],
    ['pub-05', 260, 520, 0.2], ['pub-06', 210, 160, 0.1], ['pub-07', 120, 330, 0.27], ['pub-08', 60, 400, 0.4],
  ];
  return pubs.map(([publisher, installs, reportedValue, d7Retention]) => ({ channel: 'offerwall-a', publisher, installs, reportedValue, d7Retention, cost: null }));
}

function demoDataset() {
  return {
    mature: { cohorts: cohortRows({ horizon: 60 }), funnel: funnelRows(), publishers: publisherRows() },
    recent: { cohorts: cohortRows({ horizon: 30, shift: { 'offerwall-b': 1.25 } }), funnel: funnelRows(), publishers: publisherRows() },
    cpi: CPI,
    goals: { checkpointRoas: 0.3 }, // published D7 ROAS goal for the pooled paid curve
  };
}

module.exports = { demoDataset, cohortRows, funnelRows, publisherRows, MILESTONES };
