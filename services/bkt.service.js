/**
 * BKT Service — Bayesian Knowledge Tracing
 * Implements Paper Eq.4:
 * P(L_n | Correct) = P(L_{n-1})(1-P(S)) / [P(L_{n-1})(1-P(S)) + (1-P(L_{n-1}))P(G)]
 * Then propagates: P(L_{n+1}) = P(L_n|obs) + (1 - P(L_n|obs)) * P(T)
 */

const DEFAULT_PARAMS = {
  pLearn: 0.30,  // P(T): probability of learning (transition to mastery)
  pSlip:  0.10,  // P(S): know the skill but answer wrong
  pGuess: 0.20,  // P(G): don't know but guess correctly
  pInit:  0.30   // P(L_0): initial mastery probability
};

/**
 * Core BKT update — Paper Eq.4
 * @param {number} priorMastery - P(L_{n-1})
 * @param {boolean} isCorrect - Whether student answered correctly
 * @param {object} params - BKT parameters
 * @returns {number} Updated mastery probability P(L_n)
 */
const updateMastery = (priorMastery, isCorrect, params = DEFAULT_PARAMS) => {
  const { pLearn, pSlip, pGuess } = params;

  let posterior;

  if (isCorrect) {
    // Eq.4 from paper — correct response
    const numerator   = priorMastery * (1 - pSlip);
    const denominator = numerator + (1 - priorMastery) * pGuess;
    posterior = numerator / denominator;
  } else {
    // Incorrect version of Bayes update
    const numerator   = priorMastery * pSlip;
    const denominator = numerator + (1 - priorMastery) * (1 - pGuess);
    posterior = numerator / denominator;
  }

  // Propagate learning between steps
  const updatedMastery = posterior + (1 - posterior) * pLearn;
  return Math.max(0.01, Math.min(0.99, updatedMastery));
};

/**
 * Returns mastery label for UI
 */
const masteryToLabel = (mastery) => {
  if (mastery < 0.3) return { label: 'Not Started',  color: '#94a3b8' };
  if (mastery < 0.5) return { label: 'Learning',     color: '#f97316' };
  if (mastery < 0.7) return { label: 'Developing',   color: '#eab308' };
  if (mastery < 0.9) return { label: 'Proficient',   color: '#22c55e' };
  return               { label: 'Mastered',       color: '#3b82f6' };
};

const hasMastered     = (mastery, threshold = 0.95) => mastery >= threshold;
const initMastery     = (priorAccuracy) => priorAccuracy
  ? Math.max(0.1, Math.min(0.9, priorAccuracy))
  : DEFAULT_PARAMS.pInit;

module.exports = { updateMastery, masteryToLabel, hasMastered, initMastery, DEFAULT_PARAMS };