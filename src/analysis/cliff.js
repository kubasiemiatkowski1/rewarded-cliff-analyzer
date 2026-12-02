'use strict';

/**
 * Where does an offerwall cohort stop beating normal paid traffic?
 *
 * ratio(d) = smoothed channel curve / smoothed paid benchmark.
 * A cliff needs an earlier bump (the channel led paid by at least cfg.bump).
 * The cliff is the first day after the peak where the ratio drops below 1 and
 * stays below on most of the next cfg.confirmDays days, so one noisy day does
 * not count. It runs on retention and on revenue; the earlier one wins.
 *
 * Also:
 *   rewardEnd  first day after the peak where the lead has halved
 *   severity   how far below paid the late tail sits
 *   t90        day by which 90% of the window's LTV is earned
 *   breakEven  first day LTV covers CPI, or a labelled power-law projection
 */

const { smooth } = require('./curves');

function ratios(channel, bench, smoothDays) {
  const a = smooth(channel, smoothDays);
  const b = smooth(bench, smoothDays);
  return a.map((v, d) => (d === 0 || !b[d] ? null : v / b[d]));
}

function findCliff(ratio, cfg) {
  let peakDay = null;
  for (let d = 1; d < ratio.length; d++) if (ratio[d] != null && (peakDay == null || ratio[d] > ratio[peakDay])) peakDay = d;
  if (peakDay == null || ratio[peakDay] < cfg.bump) return { status: 'no-bump', peakRatio: peakDay == null ? null : ratio[peakDay] };

  const peak = ratio[peakDay];
  let rewardEnd = null;
  for (let d = peakDay + 1; d < ratio.length; d++) {
    if (ratio[d] - 1 <= (peak - 1) / 2) { rewardEnd = d; break; }
  }
  for (let d = peakDay + 1; d < ratio.length; d++) {
    if (ratio[d] >= 1) continue;
    const next = ratio.slice(d, d + cfg.confirmDays).filter((r) => r != null);
    if (next.length < cfg.confirmDays) break; // not enough days left to confirm
    if (next.filter((r) => r < 1).length / next.length >= cfg.confirmShare) {
      return { status: 'cliff', day: d, peakDay, peakRatio: peak, rewardEnd };
    }
  }
  return { status: 'no-cliff', peakDay, peakRatio: peak, rewardEnd };
}

function severityOf(ratio, cfg) {
  const tail = ratio.slice(-cfg.tailDays).filter((r) => r != null);
  const t = tail.reduce((a, b) => a + b, 0) / tail.length;
  const label = t >= 1 ? 'none' : t >= cfg.severity.mild ? 'mild' : t >= cfg.severity.strong ? 'strong' : 'severe';
  return { tailRatio: Math.round(t * 100) / 100, label };
}

function tShare(ltv, share) {
  const target = ltv[ltv.length - 1] * share;
  return ltv.findIndex((v) => v >= target);
}

/** Fit LTV(d) = a * d^b on the last days (log-log least squares) and solve for CPI. */
function breakEven(ltv, cpi, cfg) {
  const hit = ltv.findIndex((v) => v >= cpi);
  if (hit >= 0) return { day: hit, projected: false };
  const pts = [];
  for (let d = Math.max(1, ltv.length - cfg.projectFitDays); d < ltv.length; d++) if (ltv[d] > 0) pts.push([Math.log(d), Math.log(ltv[d])]);
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p[0], 0) / n;
  const my = pts.reduce((s, p) => s + p[1], 0) / n;
  const b = pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0) / pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
  const a = Math.exp(my - b * mx);
  if (!(b > 0)) return { day: null, projected: true };
  const day = Math.ceil((cpi / a) ** (1 / b));
  return { day: day <= cfg.maxProjectDays ? day : null, projected: true };
}

function analyzeChannel(curve, bench, cpi, cfg) {
  const ret = findCliff(ratios(curve.retention, bench.retention, cfg.smoothDays), cfg);
  const rev = findCliff(ratios(curve.rpi, bench.rpi, cfg.smoothDays), cfg);
  const both = [ret.status === 'cliff' && { ...ret, on: 'retention' }, rev.status === 'cliff' && { ...rev, on: 'revenue' }].filter(Boolean);
  const cliff = both.sort((x, y) => x.day - y.day)[0] || (ret.status === 'no-bump' && rev.status === 'no-bump' ? { status: 'no-bump' } : { status: 'no-cliff', peakDay: ret.peakDay ?? rev.peakDay, rewardEnd: ret.rewardEnd ?? rev.rewardEnd });
  return {
    cliff,
    severity: severityOf(ratios(curve.rpi, bench.rpi, cfg.smoothDays), cfg),
    t90: tShare(curve.ltv, cfg.ltvShareForT),
    breakEven: cpi ? breakEven(curve.ltv, cpi, cfg) : null,
  };
}

module.exports = { analyzeChannel, findCliff, breakEven };
