'use strict';

/**
 * Every number here is a placeholder that shows the shape of the analysis,
 * not a recommendation. Real cut-offs depend on the game, the network and the
 * reward design, and are tuned against history.
 */
module.exports = {
  minChannelInstalls: 500,   // smaller channels are skipped, not analyzed
  smoothDays: 3,             // centered rolling mean before comparing curves
  bump: 1.15,                // the channel must lead paid by this ratio first
  confirmDays: 7,            // a cliff must hold on most of the next N days
  confirmShare: 0.7,
  tailDays: 10,              // late window for severity
  severity: { mild: 0.85, strong: 0.6 }, // tail ratio bands
  ltvShareForT: 0.9,         // T90: the day this share of window LTV is earned
  projectFitDays: 14,        // power-law fit on the last N days for break-even
  maxProjectDays: 365,
  checkpointDay: 7,          // the day the published ROAS goal refers to
  nearPace: 0.1,             // within 10% of the adjusted goal = "near"
  minPublisherInstalls: 100, // thinner publishers are held, never cut
  windows: { mature: 60, recent: 30 },
  digest: { minAgeDays: 6, maxAgeDays: 10, maxLines: 8 },
  keepSnapshotsDays: 35,
};
