const Interaction = require('../models/Interaction');
const Session     = require('../models/Session');
const User        = require('../models/User');
const { thetaToLevel } = require('../services/irt.service');
const { masteryToLabel } = require('../services/bkt.service');

// ── GET /api/stats/overview ───────────────────────────────────────────────────
exports.getUserStats = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select('-password');
    const level = thetaToLevel(user.currentTheta);

    // Recent sessions
    const recentSessions = await Session.find({
      userId: req.user._id,
      status: 'completed'
    }).sort({ completedAt: -1 }).limit(5);

    // Total interactions
    const totalInteractions = await Interaction.countDocuments({ userId: req.user._id });

    // Overall accuracy from interactions
    const correctCount = await Interaction.countDocuments({
      userId: req.user._id, isCorrect: 1
    });
    const overallAccuracy = totalInteractions > 0
      ? (correctCount / totalInteractions) * 100
      : 0;

    res.json({
      user: {
        name:            user.name,
        email:           user.email,
        currentTheta:    user.currentTheta,
        totalSessions:   user.totalSessions,
        totalQuestions:  user.totalQuestions,
        overallAccuracy: overallAccuracy.toFixed(1),
        abilityLevel:    level
      },
      skillMastery:       user.skillMastery.slice(0, 10),
      recentSessions,
      totalInteractions
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// ── GET /api/stats/trajectory ─────────────────────────────────────────────────
// Theta and mastery over time — for ability growth chart
exports.getAbilityTrajectory = async (req, res) => {
  try {
    const interactions = await Interaction.find({ userId: req.user._id })
      .sort({ answeredAt: 1 })
      .select('thetaAfter masteryAfter answeredAt skill_name isCorrect predictedProbability questionIndex')
      .limit(500);

    res.json(interactions);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// ── GET /api/stats/skills ─────────────────────────────────────────────────────
// Per-skill mastery breakdown
exports.getSkillBreakdown = async (req, res) => {
  try {
    const breakdown = await Interaction.aggregate([
      { $match: { userId: req.user._id } },
      {
        $group: {
          _id:            '$skill_name',
          totalAttempts:  { $sum: 1 },
          correctCount:   { $sum: '$isCorrect' },
          avgTheta:       { $avg: '$thetaAfter' },
          avgMastery:     { $avg: '$masteryAfter' },
          lastMastery:    { $last: '$masteryAfter' },
          avgResponseTime:{ $avg: '$responseTimeMs' }
        }
      },
      {
        $project: {
          skillName:      '$_id',
          totalAttempts:  1,
          correctCount:   1,
          accuracy:       { $multiply: [{ $divide: ['$correctCount', '$totalAttempts'] }, 100] },
          avgTheta:       1,
          avgMastery:     1,
          lastMastery:    1,
          avgResponseTime:1
        }
      },
      { $sort: { totalAttempts: -1 } }
    ]);

    res.json(breakdown);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// ── GET /api/stats/research ───────────────────────────────────────────────────
// Research validation metrics — proves the paper's claims live
exports.getResearchMetrics = async (req, res) => {
  try {
    const interactions = await Interaction.find({ userId: req.user._id }).lean();

    if (interactions.length === 0) {
      return res.json({ message: 'No interactions yet. Complete a session first.' });
    }

    const total = interactions.length;

    // Model accuracy: did IRT correctly predict the outcome?
    const correctPredictions = interactions.filter(i =>
      (i.predictedProbability > 0.5 && i.isCorrect === 1) ||
      (i.predictedProbability <= 0.5 && i.isCorrect === 0)
    ).length;
    const modelAccuracy = correctPredictions / total;

    // Confusion matrix
    const tp = interactions.filter(i => i.predictedProbability > 0.5 && i.isCorrect === 1).length;
    const fp = interactions.filter(i => i.predictedProbability > 0.5 && i.isCorrect === 0).length;
    const tn = interactions.filter(i => i.predictedProbability <= 0.5 && i.isCorrect === 0).length;
    const fn = interactions.filter(i => i.predictedProbability <= 0.5 && i.isCorrect === 1).length;

    const precision    = tp + fp > 0 ? tp / (tp + fp) : 0;
    const sensitivity  = tp + fn > 0 ? tp / (tp + fn) : 0;
    const specificity  = tn + fp > 0 ? tn / (tn + fp) : 0;
    const f1Score      = precision + sensitivity > 0
      ? 2 * (precision * sensitivity) / (precision + sensitivity) : 0;

    // Feature correlations with correctness
    // This validates paper's claim: attempt_count is most predictive
    const attemptCorr  = pearsonCorrelation(
      interactions.map(i => 1 / i.attemptCount),
      interactions.map(i => i.isCorrect)
    );
    const timeCorr     = pearsonCorrelation(
      interactions.map(i => -(i.logResponseTime || 0)),
      interactions.map(i => i.isCorrect)
    );
    const thetaCorr    = pearsonCorrelation(
      interactions.map(i => i.thetaBefore || 0),
      interactions.map(i => i.isCorrect)
    );
    const masteryCorr  = pearsonCorrelation(
      interactions.map(i => i.masteryBefore || 0),
      interactions.map(i => i.isCorrect)
    );

    res.json({
      totalInteractions: total,
      modelAccuracy:     parseFloat((modelAccuracy * 100).toFixed(2)),
      metrics: {
        precision:   parseFloat((precision   * 100).toFixed(2)),
        sensitivity: parseFloat((sensitivity * 100).toFixed(2)),
        specificity: parseFloat((specificity * 100).toFixed(2)),
        f1Score:     parseFloat((f1Score     * 100).toFixed(2))
      },
      confusionMatrix: { tp, fp, tn, fn },
      featureCorrelations: {
        attemptCount:    parseFloat(attemptCorr.toFixed(4)),
        logResponseTime: parseFloat(timeCorr.toFixed(4)),
        theta:           parseFloat(thetaCorr.toFixed(4)),
        mastery:         parseFloat(masteryCorr.toFixed(4))
      },
      paperComparison: {
        paperAccuracy:    86.67,
        paperPrecision:   85.21,
        paperSensitivity: 95.45,
        paperSpecificity: 71.66,
        paperF1:          90.04
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// GET /api/stats/benchmark
// Returns metrics computed on full ASSISTments historical data
exports.getBenchmarkMetrics = async (req, res) => {
  try {
    const benchmark = await require('mongoose').connection.db
      .collection('benchmark_metrics')
      .findOne({ type: 'historical_assistments' });

    if (!benchmark) {
      return res.json({ message: 'Run import_interactions.py first to generate benchmark data.' });
    }

    res.json(benchmark);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// Pearson correlation helper
const pearsonCorrelation = (xs, ys) => {
  const n = xs.length;
  if (n === 0) return 0;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  const num   = xs.reduce((sum, x, i) => sum + (x - meanX) * (ys[i] - meanY), 0);
  const denX  = Math.sqrt(xs.reduce((sum, x) => sum + (x - meanX) ** 2, 0));
  const denY  = Math.sqrt(ys.reduce((sum, y) => sum + (y - meanY) ** 2, 0));
  return denX * denY === 0 ? 0 : num / (denX * denY);
};