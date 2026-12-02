'use strict';

/**
 * Channel-adjusted ROAS goals.
 *
 * The published early ROAS goal (say D7) assumes the pooled paid revenue curve.
 * An offerwall cohort earns a bigger share of its lifetime value early, so the
 * same D7 ROAS means less for it. Adjust the goal by how front-loaded it is:
 *
 *   share(d)    = LTV(d) / LTV(horizon)
 *   multiplier  = channel share(checkpoint) / paid share(checkpoint)
 *   adjusted    = published goal * multiplier
 *
 * A recent window cannot see its own late LTV yet, so it borrows its shares
 * from the mature window.
 */

function shareAt(ltv, day) {
  const last = ltv[ltv.length - 1];
  return last ? ltv[Math.min(day, ltv.length - 1)] / last : null;
}

function paceFor({ curve, bench, cpi, goal, cfg, sharesFrom }) {
  const day = cfg.checkpointDay;
  if (curve.ltv.length - 1 < day) return { status: 'immature' };
  const src = sharesFrom || { curve, bench };
  const multiplier = shareAt(src.curve.ltv, day) / shareAt(src.bench.ltv, day);
  const adjustedGoal = goal * multiplier;
  const roas = curve.ltv[day] / cpi;
  const status = roas >= adjustedGoal ? 'on-pace' : roas >= adjustedGoal * (1 - cfg.nearPace) ? 'near-pace' : 'off-pace';
  return { status, roas: round(roas), adjustedGoal: round(adjustedGoal), multiplier: round(multiplier), borrowed: Boolean(sharesFrom) };
}

function round(n) {
  return Math.round(n * 1000) / 1000;
}

module.exports = { paceFor, shareAt };
