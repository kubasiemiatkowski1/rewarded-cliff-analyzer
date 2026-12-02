'use strict';

/**
 * Weekly digest: what changed status since about a week ago.
 *
 * Compares the newest snapshot with the one closest to 7 days old (accepting
 * 6 to 10 days, so a missed night does not break it). Only real flips count:
 * a channel that was off pace and still is says nothing. Worst news first, and
 * the line count is capped so the message stays readable.
 */

const RANK = { 'off-pace': 0, 'near-pace': 1, immature: 2, 'on-pace': 3 };

function pickBaseline(snapshots, latestAt, { minAgeDays, maxAgeDays }) {
  const target = Date.parse(latestAt) - 7 * 86400e3;
  let best = null;
  for (const s of snapshots) {
    const age = (Date.parse(latestAt) - Date.parse(s.at)) / 86400e3;
    if (age < minAgeDays || age > maxAgeDays) continue;
    if (!best || Math.abs(Date.parse(s.at) - target) < Math.abs(Date.parse(best.at) - target)) best = s;
  }
  return best;
}

function statusOf(ch) {
  return { pace: ch.recent.pace?.status || ch.mature.pace.status, cliff: ch.mature.cliff.status === 'cliff' ? `cliff day ${ch.mature.cliff.day}` : ch.mature.cliff.status };
}

function digest(latest, snapshots, cfg) {
  const base = pickBaseline(snapshots, latest.at, cfg.digest);
  if (!base) return { lines: [], note: 'No snapshot 6 to 10 days old to compare with.' };
  const lines = [];
  for (const [name, ch] of Object.entries(latest.report.channels)) {
    const before = base.report.channels[name];
    if (!before) continue;
    const a = statusOf(before);
    const b = statusOf(ch);
    if (a.pace !== b.pace) lines.push({ rank: RANK[b.pace] ?? 9, text: `${name}: ${a.pace} -> ${b.pace}` });
    if (a.cliff !== b.cliff) lines.push({ rank: 5, text: `${name}: ${a.cliff} -> ${b.cliff}` });
  }
  lines.sort((x, y) => x.rank - y.rank);
  const shown = lines.slice(0, cfg.digest.maxLines).map((l) => l.text);
  const more = lines.length - shown.length;
  return { lines: shown, note: more > 0 ? `and ${more} more` : null, since: base.at };
}

module.exports = { digest, pickBaseline };
