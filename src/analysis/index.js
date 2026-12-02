'use strict';

/**
 * One report per offerwall channel, for two windows:
 *   mature  long horizon, cohorts old enough to show the cliff
 *   recent  short horizon, newest cohorts; borrows revenue shares from mature
 * plus the funnel, publisher ranking, a rule-based verdict and suggestions.
 */

const cfgDefault = require('../config');
const { buildCurves } = require('./curves');
const { analyzeChannel } = require('./cliff');
const { paceFor } = require('./targets');
const { funnelFor } = require('./funnel');
const { rankPublishers } = require('./publishers');

function verdict(ch) {
  const c = ch.mature.cliff;
  const pace = ch.recent.pace?.status || ch.mature.pace.status;
  const head =
    c.status === 'no-bump' ? 'Never leads paid traffic.'
      : c.status === 'no-cliff' ? `Leads paid and keeps leading through day ${ch.horizon}.`
        : `Leads paid until day ${c.day}, then falls behind (on ${c.on}).`;
  const tail = { 'on-pace': 'On pace for its adjusted goal.', 'near-pace': 'Near its adjusted goal.', 'off-pace': 'Off pace for its adjusted goal.', immature: 'Too early to judge pace.' }[pace];
  return `${head} ${tail}`;
}

function suggestions(ch) {
  const out = [];
  const c = ch.mature.cliff;
  if (c.status === 'cliff' && ch.funnel.carriesTo) {
    out.push({ kind: 'reward', text: `The reward carries players to ${ch.funnel.carriesTo} and the cohort falls off by day ${c.day}. Test a later reward step to keep players past it.` });
  }
  if (c.status === 'no-bump') out.push({ kind: 'budget', text: 'No early lead to buy: review whether this network is worth its cost.' });
  for (const p of ch.publishers?.publishers || []) {
    if (p.action === 'Cut') out.push({ kind: 'publisher', text: `Cut ${p.publisher}: lowest ${ch.publishers.rankedOn}.` });
    if (p.action === 'Scale') out.push({ kind: 'publisher', text: `Scale ${p.publisher}: highest ${ch.publishers.rankedOn}.` });
  }
  return out;
}

function analyze(dataset, cfg = cfgDefault) {
  const mature = buildCurves(dataset.mature.cohorts, cfg);
  const recent = buildCurves(dataset.recent.cohorts, cfg);
  const goal = dataset.goals.checkpointRoas;
  const channels = {};

  for (const [name, curve] of Object.entries(mature.channels)) {
    const cpi = dataset.cpi[name];
    const ch = {
      channel: name,
      horizon: curve.ltv.length - 1,
      mature: { ...analyzeChannel(curve, mature.benchmark, cpi, cfg), pace: paceFor({ curve, bench: mature.benchmark, cpi, goal, cfg }) },
      recent: recent.channels[name]
        ? { pace: paceFor({ curve: recent.channels[name], bench: recent.benchmark, cpi, goal, cfg, sharesFrom: { curve, bench: mature.benchmark } }) }
        : { pace: null },
      funnel: funnelFor(dataset.mature.funnel, name),
      publishers: null,
    };
    const pubRows = dataset.mature.publishers.filter((p) => p.channel === name);
    if (pubRows.length) ch.publishers = rankPublishers(pubRows, { channelRpi: curve.ltv[curve.ltv.length - 1], minPublisherInstalls: cfg.minPublisherInstalls });
    ch.verdict = verdict(ch);
    ch.suggestions = suggestions(ch);
    channels[name] = ch;
  }
  return { channels, skipped: mature.skipped };
}

module.exports = { analyze };
