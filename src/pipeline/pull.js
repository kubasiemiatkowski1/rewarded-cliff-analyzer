'use strict';

/**
 * Pull the inputs for one game, strictly:
 *   - a result that hits the row limit is an error, never a silent truncation
 *   - if the long horizon comes back empty (cohorts too young), retry shorter
 *   - an optional source that fails is a warning; a required one fails the pull
 *
 * sources = { cohorts(q), funnel(q), publishers(q) }, each returning rows.
 */

const ROW_LIMIT = 5000;

class PullError extends Error {}

async function strict(name, fn, q) {
  const rows = await fn(q);
  if (!Array.isArray(rows)) throw new PullError(`${name}: no rows returned`);
  if (rows.length >= ROW_LIMIT) throw new PullError(`${name}: hit the ${ROW_LIMIT}-row limit, results would be cut`);
  return rows;
}

async function pullWindow(sources, { game, horizon, fallbackHorizon }) {
  const warnings = [];
  let cohorts = await strict('cohorts', sources.cohorts, { game, horizon });
  let usedHorizon = horizon;
  if (!cohorts.some((r) => r.day === horizon) && fallbackHorizon) {
    warnings.push(`cohorts: no data at day ${horizon}, retried with ${fallbackHorizon}`);
    cohorts = await strict('cohorts', sources.cohorts, { game, horizon: fallbackHorizon });
    usedHorizon = fallbackHorizon;
  }
  const optional = async (name) => {
    try {
      return await strict(name, sources[name], { game, horizon: usedHorizon });
    } catch (e) {
      warnings.push(`${name}: ${e.message} (continuing without it)`);
      return [];
    }
  };
  return { cohorts, funnel: await optional('funnel'), publishers: await optional('publishers'), horizon: usedHorizon, warnings };
}

module.exports = { pullWindow, PullError, ROW_LIMIT };
