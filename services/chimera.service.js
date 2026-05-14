/**
 * Chimera Service — Hybrid IRT + BKT Engine
 * This is the live implementation of the paper's core contribution.
 * Every student answer runs through this pipeline.
 */

const { predictProbability, updateTheta } = require('./irt.service');
const { updateMastery }                   = require('./bkt.service');
const Question                            = require('../models/Question');

/**
 * Process one answer through the full Chimera pipeline
 * Returns updated model state — mirrors paper's feature vector construction
 *
 * @param {object} p
 * @param {number} p.currentTheta    - θ_{n-1}: IRT ability before this answer
 * @param {number} p.currentMastery  - P(L_{n-1}): BKT mastery before this answer
 * @param {number} p.isCorrect       - 1 or 0
 * @param {number} p.difficulty      - β: item difficulty from IRT
 * @param {number} p.discrimination  - α: item discrimination from IRT
 * @param {number} p.responseTimeMs  - raw response time in milliseconds
 * @param {number} p.attemptCount    - number of attempts on this problem
 */
const processAnswer = (p) => {
  const {
    currentTheta, currentMastery, isCorrect,
    difficulty, discrimination, responseTimeMs, attemptCount
  } = p;

  // Step 1 — IRT: predict P(correct) BEFORE seeing the answer (Paper Eq.1)
  const predictedProb = predictProbability(currentTheta, difficulty, discrimination);

  // Step 2 — IRT: update theta based on prediction error
  const thetaAfter = updateTheta(currentTheta, isCorrect, predictedProb);

  // Step 3 — BKT: update mastery probability (Paper Eq.4)
  const masteryAfter = updateMastery(currentMastery, isCorrect === 1);

  // Step 4 — Behavioral: log-transform response time (Paper Eq.5)
  const logResponseTime = Math.log(1 + responseTimeMs);

  // Step 5 — Chimera composite score
  // Approximates gradient boosting output using feature weights from paper's
  // feature importance analysis (attempt_count dominates at ~0.6)
  const chimerScore = computeChimeraScore({
    theta: thetaAfter,
    mastery: masteryAfter,
    logResponseTime,
    attemptCount,
    isCorrect
  });

  return {
    thetaAfter,
    masteryAfter,
    logResponseTime,
    predictedProb,
    chimerScore
  };
};

/**
 * Chimera composite score — weighted feature fusion
 * Weights derived from feature importance in the paper:
 * attempt_count (~0.55) >> mastery (~0.20) >> theta (~0.15) >> time (~0.10)
 */
const computeChimeraScore = ({ theta, mastery, logResponseTime, attemptCount, isCorrect }) => {
  // Fewer attempts = better performance signal
  const attemptScore = Math.max(0, 1 - (attemptCount - 1) / 4);

  // Faster correct answers = stronger signal
  const timeScore = isCorrect ? Math.max(0, 1 - logResponseTime / 15) : 0;

  // Normalize theta [-4,4] → [0,1]
  const thetaScore = (theta + 4) / 8;

  return (
    0.55 * attemptScore +
    0.20 * mastery      +
    0.15 * thetaScore   +
    0.10 * timeScore
  );
};

/**
 * CAT — Computerized Adaptive Testing: select next question
 * Finds the question whose difficulty is closest to the student's current theta.
 * This maximizes information gain — the core of adaptive testing.
 *
 * @param {number} currentTheta  - Current ability estimate
 * @param {Array}  answeredIds   - MongoDB ObjectIds already shown this session
 * @param {string} skillFilter   - Optional skill name filter
 * @param {string} mode          - 'adaptive' or 'random'
 */
const selectNextQuestion = async (currentTheta, answeredIds = [], skillFilter = null, mode = 'adaptive') => {
  // Build base query — never repeat questions in same session
  const query = { _id: { $nin: answeredIds } };
  if (skillFilter) query.skill_name = skillFilter;

  if (mode === 'random') {
    // Baseline comparison mode — random selection (no IRT)
    const count = await Question.countDocuments(query);
    if (count === 0) return null;
    const skip = Math.floor(Math.random() * Math.min(count, 100));
    return Question.findOne(query).skip(skip).lean();
  }

  // Adaptive mode — CAT logic
  // Map theta [-4,4] to difficulty [0,1] space
  const targetDifficulty = (currentTheta + 4) / 8;

  // Pull candidate pool
  const candidates = await Question.find(query).limit(100).lean();
  if (candidates.length === 0) return null;

  // Sort by proximity to target difficulty
  candidates.sort((a, b) =>
    Math.abs(a.difficulty - targetDifficulty) -
    Math.abs(b.difficulty - targetDifficulty)
  );

  // Pick from top 5 with slight randomness to avoid repetition
  const topN = candidates.slice(0, Math.min(5, candidates.length));
  return topN[Math.floor(Math.random() * topN.length)];
};

/**
 * Generate human-readable feedback after each answer
 */
const generateFeedback = (isCorrect, modelUpdate, question) => {
  const { thetaAfter, masteryAfter, predictedProb } = modelUpdate;
  const masteryPct = (masteryAfter * 100).toFixed(0);
  const thetaFixed = thetaAfter.toFixed(2);

  if (isCorrect) {
    if (masteryAfter > 0.85) {
      return `✅ Correct! You're mastering this skill (${masteryPct}% mastery). Ability: ${thetaFixed}`;
    }
    if (predictedProb < 0.4) {
      return `✅ Correct! That was a tough one — great job. Mastery: ${masteryPct}%. Ability rising to ${thetaFixed}`;
    }
    return `✅ Correct! Mastery: ${masteryPct}%. Ability: ${thetaFixed}`;
  } else {
    if (predictedProb > 0.7) {
      return `❌ Incorrect — this was expected to be within your range. Stay focused. Ability: ${thetaFixed}`;
    }
    return `❌ Incorrect. This was a ${question.difficulty_level} problem. Keep going — mastery: ${masteryPct}%. Ability: ${thetaFixed}`;
  }
};

module.exports = { processAnswer, selectNextQuestion, generateFeedback, computeChimeraScore };