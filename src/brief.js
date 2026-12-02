'use strict';

/**
 * A one-page brief per network, written to hand to the network's account
 * manager: what the cohort does, where it falls off, and what to change.
 */

function brief(ch) {
  const c = ch.mature.cliff;
  const pace = ch.recent.pace || ch.mature.pace;
  const lines = [`# ${ch.channel}`, '', ch.verdict, '', '## Curve'];
  if (c.status === 'cliff') {
    lines.push(`- Lead over paid peaks at ${c.peakRatio.toFixed(2)}x on day ${c.peakDay}`, `- Lead halves by day ${c.rewardEnd}`, `- Falls behind paid on day ${c.day} (${c.on})`);
  } else {
    lines.push(`- ${c.status === 'no-bump' ? 'No early lead over paid' : 'No cliff inside the window'}`);
  }
  lines.push(`- Late tail vs paid: ${ch.mature.severity.tailRatio}x (${ch.mature.severity.label})`, `- 90% of window revenue earned by day ${ch.mature.t90}`);
  if (ch.mature.breakEven) {
    const be = ch.mature.breakEven;
    lines.push(`- Pays back its CPI ${be.day == null ? 'not within a year' : `${be.projected ? 'around' : 'on'} day ${be.day}${be.projected ? ' (projected)' : ''}`}`);
  }
  if (pace.status !== 'immature') lines.push('', '## Pace', `- D7 ROAS ${pace.roas} vs adjusted goal ${pace.adjustedGoal} (x${pace.multiplier} for how front-loaded it is): ${pace.status}`);
  lines.push('', '## Milestones', '| Event | Reach | Paid | Lead | Median day |', '|---|---|---|---|---|');
  for (const s of ch.funnel.steps) lines.push(`| ${s.event} | ${pct(s.reach)} | ${pct(s.paidReach)} | ${s.lead}x | ${s.medianDay ?? '-'} |`);
  if (ch.publishers) {
    lines.push('', `## Publishers (ranked on ${ch.publishers.rankedOn})`, '| Publisher | Installs | Value/install | D7 ret. | Action |', '|---|---|---|---|---|');
    for (const p of ch.publishers.publishers) lines.push(`| ${p.publisher} | ${p.installs} | ${p.valuePerInstall} | ${pct(p.d7Retention)} | ${p.action} |`);
  }
  if (ch.suggestions.length) lines.push('', '## Suggested changes', ...ch.suggestions.map((s) => `- ${s.text}`));
  return lines.join('\n');
}

function pct(x) {
  return `${Math.round(x * 1000) / 10}%`;
}

module.exports = { brief };
