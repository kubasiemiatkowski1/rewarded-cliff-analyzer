#!/usr/bin/env node
'use strict';

/** Run the analysis on synthetic data and print the summary plus one brief. */

const { analyze } = require('../src/analysis');
const { demoDataset } = require('../src/data/synthetic');
const { brief } = require('../src/brief');

const report = analyze(demoDataset());

console.log('Network       Cliff      Pace (recent)  Verdict');
for (const ch of Object.values(report.channels)) {
  const c = ch.mature.cliff;
  const cliff = c.status === 'cliff' ? `day ${c.day}` : c.status;
  const pace = (ch.recent.pace || ch.mature.pace).status;
  console.log(`${ch.channel.padEnd(14)}${cliff.padEnd(11)}${pace.padEnd(15)}${ch.verdict}`);
}
for (const s of report.skipped) console.log(`${s.channel.padEnd(14)}skipped: ${s.installs} installs`);

console.log(`\n${brief(report.channels['offerwall-a'])}`);
