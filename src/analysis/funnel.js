'use strict';

/**
 * Funnel by milestone event: how far does the reward carry players?
 *   reach      = installs that hit the milestone / installs
 *   lead       = channel reach / paid reach
 *   medianDay  = day half of the eventual reachers got there, interpolated
 *                between the sampled days
 * "Lead peaks at" is the milestone with the highest lead. "Carries players to"
 * is the last milestone, in order, where the channel still beats paid.
 */

function medianDay(samples, reached) {
  const half = reached / 2;
  let prev = { day: 0, count: 0 };
  for (const s of samples) {
    if (s.count >= half) {
      const span = s.count - prev.count || 1;
      return Math.round((prev.day + ((half - prev.count) / span) * (s.day - prev.day)) * 10) / 10;
    }
    prev = s;
  }
  return null;
}

function funnelFor(rows, channel) {
  const paid = new Map(rows.filter((r) => r.channel === 'paid').map((r) => [r.event, r]));
  const mine = rows.filter((r) => r.channel === channel);
  const steps = mine.map((r) => {
    const p = paid.get(r.event);
    const reach = r.reached / r.installs;
    const paidReach = p.reached / p.installs;
    return { event: r.event, reach: round(reach), paidReach: round(paidReach), lead: round(reach / paidReach), medianDay: medianDay(r.samples, r.reached) };
  });
  const peak = steps.reduce((a, b) => (b.lead > a.lead ? b : a), steps[0]);
  let carriesTo = null;
  for (const s of steps) {
    if (s.lead >= 1) carriesTo = s.event;
    else break;
  }
  return { steps, leadPeaksAt: peak && peak.lead > 1 ? peak.event : null, carriesTo };
}

function round(n) {
  return Math.round(n * 1000) / 1000;
}

module.exports = { funnelFor, medianDay };
