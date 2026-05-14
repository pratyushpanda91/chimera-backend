/**
 * IRT Service — Item Response Theory
 * Implements equations directly from the Chimera paper
 * Eq.1: P(correct | θ, β) = 1 / (1 + e^(-a(θ - β)))
 * Eq.2: β = 1 - P(correct_item)
 * Eq.3: θ = (μ_student - μ_population) / σ_population
 */

/**
 * Predicts probability of correct answer (Paper Eq.1)
 * @param {number} theta - Student ability (-4 to 4)
 * @param {number} beta - Item difficulty (0 to 1)
 * @param {number} alpha - Discrimination parameter
 */
const predictProbability = (theta, beta, alpha = 1.0) => {
  // Map beta [0,1] to [-3,3] to align with theta scale
  const betaScaled = (beta * 6) - 3;
  const exponent = -alpha * (theta - betaScaled);
  return 1 / (1 + Math.exp(exponent));
};

/**
 * Updates theta after an answer using gradient ascent on log-likelihood
 * @param {number} currentTheta - Current ability estimate
 * @param {number} isCorrect - 1 or 0
 * @param {number} predictedProb - IRT predicted probability
 * @param {number} learningRate - Step size
 */
const updateTheta = (currentTheta, isCorrect, predictedProb, learningRate = 0.3) => {
  const error = isCorrect - predictedProb;
  const newTheta = currentTheta + learningRate * error;
  return Math.max(-4, Math.min(4, newTheta));
};

/**
 * Converts raw accuracy to theta using Z-score (Paper Eq.3)
 * @param {number} studentAccuracy - Student's mean correct rate
 * @param {number} popMean - From dataset: 0.6398
 * @param {number} popStd - From dataset: 0.4800
 */
const accuracyToTheta = (studentAccuracy, popMean = 0.6398, popStd = 0.4800) => {
  return (studentAccuracy - popMean) / popStd;
};

/**
 * Converts theta to a readable ability level for UI display
 */
const thetaToLevel = (theta) => {
  if (theta < -1.5) return { label: 'Beginner',     color: '#ef4444', percent: 10 };
  if (theta < -0.5) return { label: 'Elementary',   color: '#f97316', percent: 30 };
  if (theta < 0.5)  return { label: 'Intermediate', color: '#eab308', percent: 50 };
  if (theta < 1.5)  return { label: 'Advanced',     color: '#22c55e', percent: 75 };
  return               { label: 'Expert',        color: '#3b82f6', percent: 95 };
};

module.exports = { predictProbability, updateTheta, accuracyToTheta, thetaToLevel };