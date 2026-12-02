'use strict';

/**
 * Rank the publishers (sub-sources) inside one offerwall network.
 *
 * Offerwalls usually report installs and their own value estimate per
 * publisher, but not your revenue. So the reported values are calibrated: scaled
 * so their install-weighted total matches the channel's real revenue per
 * install from the warehouse. Where the network does report cost, rank on
 * gross ROAS instead.
 *
 * Quartiles decide: top = Scale, bottom = Cut, the rest Hold. Retention breaks
 * ties. A thin publisher is always Hold: never cut on noise.
 */

function rankPublishers(rows, { channelRpi, minPublisherInstalls }) {
  const totalInstalls = rows.reduce((s, r) => s + r.installs, 0);
  const totalReported = rows.reduce((s, r) => s + r.reportedValue, 0);
  const scale = totalReported ? (channelRpi * totalInstalls) / totalReported : 0;
  const hasCost = rows.every((r) => r.cost != null);

  const scored = rows.map((r) => {
    const value = r.reportedValue * scale;
    return {
      publisher: r.publisher,
      installs: r.installs,
      valuePerInstall: round(value / r.installs),
      grossRoas: hasCost ? round(value / r.cost) : null,
      d7Retention: r.d7Retention,
      thin: r.installs < minPublisherInstalls,
    };
  });

  const metric = (p) => (hasCost ? p.grossRoas : p.valuePerInstall);
  const ranked = scored.filter((p) => !p.thin).sort((a, b) => metric(b) - metric(a) || b.d7Retention - a.d7Retention);
  const q = Math.max(1, Math.floor(ranked.length / 4));
  ranked.forEach((p, i) => {
    p.rank = i + 1;
    p.action = i < q ? 'Scale' : i >= ranked.length - q ? 'Cut' : 'Hold';
  });
  for (const p of scored) if (p.thin) p.action = 'Hold (thin)';
  return { rankedOn: hasCost ? 'gross ROAS' : 'calibrated value per install', publishers: [...ranked, ...scored.filter((p) => p.thin)] };
}

function round(n) {
  return Math.round(n * 1000) / 1000;
}

module.exports = { rankPublishers };
