'use strict';

/**
 * "Explain this" on the brief. The model only rephrases facts the code has
 * already computed and formatted; it adds nothing.
 *   - the prompt carries the formatted facts, not raw data
 *   - every number in the answer must appear in those facts, or the facts
 *     themselves are shown instead
 *   - the answer is cached by snapshot time plus a hash of the facts, so
 *     reopening the page never pays twice
 *   - the call goes through the budget-capped gateway (src/llm); a blocked
 *     call shows the facts, not an error
 */

const crypto = require('crypto');

const SYSTEM = 'Rewrite these facts as a short, plain summary for a marketing manager. Use only the numbers given. No new numbers, no advice beyond the suggestions listed.';

function factsFor(ch) {
  const c = ch.mature.cliff;
  const pace = ch.recent.pace || ch.mature.pace;
  const facts = [ch.verdict];
  if (c.status === 'cliff') facts.push(`Peak lead over paid: ${c.peakRatio.toFixed(2)}x on day ${c.peakDay}. Lead halved by day ${c.rewardEnd}. Cliff on day ${c.day}.`);
  if (pace.status !== 'immature') facts.push(`D7 ROAS ${pace.roas} vs adjusted goal ${pace.adjustedGoal}.`);
  if (ch.funnel.carriesTo) facts.push(`The reward carries players to ${ch.funnel.carriesTo}.`);
  for (const s of ch.suggestions) facts.push(`Suggestion: ${s.text}`);
  return facts;
}

function grounded(text, facts) {
  const allowed = new Set((facts.join(' ').match(/\d+(?:\.\d+)?/g) || []).map(Number));
  return (text.match(/\d+(?:\.\d+)?/g) || []).every((n) => allowed.has(Number(n)));
}

function createNarrator({ llm, cache = new Map(), model = 'model-small' }) {
  return async function explain({ snapshotAt, channel }) {
    const facts = factsFor(channel);
    const key = `${snapshotAt}:${crypto.createHash('sha256').update(facts.join('\n')).digest('hex').slice(0, 16)}`;
    if (cache.has(key)) return { ...cache.get(key), cached: true };

    let result;
    try {
      const answer = await llm.message(
        { model, max_tokens: 400, system: SYSTEM, messages: [{ role: 'user', content: facts.join('\n') }] },
        { source: 'rewarded-explain' },
      );
      const text = String(answer.text || '').trim();
      result = text && grounded(text, facts) ? { text, source: 'ai' } : { text: facts.join(' '), source: 'facts', reason: 'answer used a number not in the facts' };
    } catch (e) {
      result = { text: facts.join(' '), source: 'facts', reason: e.code === 'resource-exhausted' ? 'AI budget used up' : 'AI unavailable' };
    }
    cache.set(key, result);
    return { ...result, cached: false };
  };
}

module.exports = { createNarrator, factsFor, grounded };
