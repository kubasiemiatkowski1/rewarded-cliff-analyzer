# Rewarded Cliff Analyzer

Finds the day an offerwall (rewarded) user acquisition cohort stops beating normal paid traffic. It checks each network against a ROAS goal adjusted to its own revenue curve, shows how far the reward carries players, ranks the network's publishers, and writes a one-page brief for the network's account manager.

I built the production version for a mobile games publisher's UA team, covering several games and offerwall networks with a nightly refresh. This repo is a clean-room rewrite of its method and pipeline with synthetic data and placeholder thresholds. No code, data, cut-offs or findings from the original are included.

```bash
npm run demo   # analyze four synthetic networks and print one brief
npm test       # no dependencies to install (Node 20+)
```

## The problem

Offerwall networks pay players for reaching in-game milestones. While the reward lasts, those players often look better than normal paid users: they come back more and spend more. Once the last reward is claimed, many stop. Judging such a network on early ROAS, or on the same goal as paid traffic, gets it wrong both ways. The questions are:

- **Where is the cliff?** The day the cohort falls behind paid traffic for good.
- **Is it on pace?** Measured against a goal adjusted for how front-loaded its revenue is.
- **How far does the reward carry players**, and which milestone would keep them longer?
- **Which publishers** inside the network are worth more, and which to cut?

## How it works

```mermaid
flowchart LR
  W[(Warehouse: cohort curves, spend, goals)] --> PULL
  A[(Attribution API: milestone funnel, publishers)] --> PULL
  PULL[Strict pull, two windows] --> CUR[Curves from summed counts]
  CUR --> CL[Cliff vs paid benchmark]
  CUR --> TG[Adjusted goal and pace]
  A --> FN[Milestone funnel]
  A --> PB[Publisher ranking]
  CL & TG & FN & PB --> V[Verdict and suggestions]
  V --> SNAP[(Dated snapshot)]
  SNAP --> UI[Tabs, brief, export]
  SNAP --> DG[Weekly digest of status flips]
  SNAP --> AI[Explain: AI rephrases facts only]
```

**Curves** ([`curves.js`](src/analysis/curves.js)). The tool sums raw counts first and divides last. Retention is retained / installs, revenue per install is revenue / installs, and LTV is the running sum. The paid benchmark pools every paid channel by adding their counts, so each channel is weighted by its installs. Channels that are too small are skipped, not guessed.

**Cliff** ([`cliff.js`](src/analysis/cliff.js)). It takes the ratio of the smoothed channel curve to the smoothed benchmark. A cliff only counts after an earlier lead (a "bump"). It is the first day after the peak where the ratio drops below 1 and stays below on most of the following days, so one noisy day is not a cliff. It runs on both retention and revenue, and the earlier one wins. The same pass finds:
- when the lead has halved (the reward ending),
- how far below paid the late tail sits,
- the day 90% of the window's revenue is earned,
- when LTV covers CPI, either observed or projected with a power-law fit and labelled as projected.

**Adjusted goals** ([`targets.js`](src/analysis/targets.js)). A published D7 ROAS goal assumes the paid revenue curve. A front-loaded channel earns more of its lifetime value by D7, so its D7 goal is scaled by `channel share(D7) / paid share(D7)`, where share is LTV(D7) / LTV(horizon). A recent window can't see its own late revenue yet, so it borrows its shares from the mature window.

**Milestone funnel** ([`funnel.js`](src/analysis/funnel.js)). For each milestone it compares reach with paid reach and interpolates the median day players get there. "Lead peaks at" is the milestone with the biggest lead. "Carries players to" is the last milestone where the channel still beats paid.

**Publishers** ([`publishers.js`](src/analysis/publishers.js)). Offerwalls report their own value estimate per publisher, not your revenue. The tool scales those values so their install-weighted total matches the channel's real revenue per install, or uses gross ROAS where the network reports cost. Quartiles decide Scale, Hold or Cut, with retention breaking ties. A thin publisher is always held, never cut on noise.

## Engineering

| Pattern | Where |
|---|---|
| Strict pulls: hitting the row limit is an error, an empty long horizon retries shorter, optional sources become warnings | [`pipeline/pull.js`](src/pipeline/pull.js) |
| One run per game (lock with expiry), a cooldown on manual refresh, a run record with the step it reached, an alert on failure | [`pipeline/refresh.js`](src/pipeline/refresh.js) |
| Immutable dated snapshots with cleanup; config merged when read so edits show at once | [`pipeline/refresh.js`](src/pipeline/refresh.js) |
| Weekly digest of real status flips only, against the snapshot closest to 7 days old, worst first, capped | [`pipeline/digest.js`](src/pipeline/digest.js) |
| "Explain" by AI that only rephrases computed facts; every number must exist in them; cached by snapshot and facts hash; budget-capped gateway | [`ai/narrative.js`](src/ai/narrative.js), [`llm`](src/llm) |
| Dependency injection everywhere, so the whole pipeline runs on synthetic data in tests | [`data/synthetic.js`](src/data/synthetic.js) |

In production the curves come from a BI warehouse, the funnel and publishers from an attribution API, and network settings (reward steps, bids) are imported by pasting a table or uploading a screenshot that a vision model reads into a review table before anything is saved.

## Note

All networks, numbers and thresholds here are synthetic. The thresholds in [`src/config.js`](src/config.js) show the shape of the method, not values to use.
