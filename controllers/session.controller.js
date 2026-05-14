const Session     = require('../models/Session');
const Interaction = require('../models/Interaction');
const User        = require('../models/User');
const Question    = require('../models/Question');
const { processAnswer, selectNextQuestion, generateFeedback } = require('../services/chimera.service');
const { initMastery } = require('../services/bkt.service');

// ── POST /api/sessions ────────────────────────────────────────────────────────
// Start a new quiz session
exports.startSession = async (req, res) => {
  try {
    const { skillFilter = null, mode = 'adaptive', totalQuestions = 10 } = req.body;
    const user = req.user;

    // Get user's current mastery for this skill if they've done it before
    const skillMasteryEntry = user.skillMastery.find(s => s.skillName === skillFilter);
    const initialMastery = initMastery(
      skillMasteryEntry ? skillMasteryEntry.masteryProbability : null
    );

    // Create session document
    const session = await Session.create({
      userId:         user._id,
      skillFilter,
      mode,
      totalQuestions,
      thetaStart:     user.currentTheta,
      thetaHistory:   [user.currentTheta]
    });

    // Select first question using Chimera CAT logic
    const firstQuestion = await selectNextQuestion(
      user.currentTheta,
      [],
      skillFilter,
      mode
    );

    if (!firstQuestion) {
      await Session.findByIdAndDelete(session._id);
      return res.status(404).json({ error: 'No questions found for selected criteria' });
    }

    res.status(201).json({
      sessionId:       session._id,
      firstQuestion,
      currentTheta:    user.currentTheta,
      currentMastery:  initialMastery,
      totalQuestions,
      mode,
      skillFilter
    });
  } catch (err) {
    console.error('startSession error:', err);
    res.status(500).json({ error: err.message });
  }
};

// ── POST /api/sessions/:sessionId/answer ──────────────────────────────────────
// Submit answer → run Chimera engine → return next question
exports.submitAnswer = async (req, res) => {
  try {
    const { sessionId } = req.params;
    const { questionId, isCorrect, responseTimeMs = 5000, attemptCount = 1 } = req.body;

    // Validate session belongs to this user
    const session = await Session.findById(sessionId);
    if (!session) return res.status(404).json({ error: 'Session not found' });
    if (session.userId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Unauthorized' });
    }
    if (session.status !== 'active') {
      return res.status(400).json({ error: 'Session already completed' });
    }

    // Get question and user
    const question = await Question.findById(questionId);
    if (!question) return res.status(404).json({ error: 'Question not found' });

    const user = await User.findById(req.user._id);

    // Get current skill mastery for this question's skill
    const skillEntry   = user.skillMastery.find(s => s.skillName === question.skill_name);
    const currentMastery = skillEntry ? skillEntry.masteryProbability : 0.3;
    const currentTheta   = user.currentTheta;

    // ── CHIMERA ENGINE ────────────────────────────────────────────────────────
    const modelUpdate = processAnswer({
      currentTheta,
      currentMastery,
      isCorrect,
      difficulty:      question.difficulty,
      discrimination:  question.discrimination,
      responseTimeMs,
      attemptCount
    });
    // ─────────────────────────────────────────────────────────────────────────

    // Save interaction — this is the data that validates the paper
    await Interaction.create({
      userId:               user._id,
      sessionId:            session._id,
      questionId:           question._id,
      problem_id:           question.problem_id,
      skill_name:           question.skill_name,
      isCorrect,
      attemptCount,
      responseTimeMs,
      logResponseTime:      modelUpdate.logResponseTime,
      difficulty:           question.difficulty,
      discrimination:       question.discrimination,
      thetaBefore:          currentTheta,
      masteryBefore:        currentMastery,
      thetaAfter:           modelUpdate.thetaAfter,
      masteryAfter:         modelUpdate.masteryAfter,
      predictedProbability: modelUpdate.predictedProb,
      questionIndex:        session.currentQuestionIndex
    });

    // Update session state
    session.currentQuestionIndex += 1;
    session.score        += isCorrect;
    session.totalAnswered += 1;
    session.thetaHistory.push(modelUpdate.thetaAfter);

    const isLastQuestion = session.currentQuestionIndex >= session.totalQuestions;

    if (isLastQuestion) {
      session.status      = 'completed';
      session.completedAt = new Date();
      session.thetaEnd    = modelUpdate.thetaAfter;
      session.accuracy    = session.score / session.totalAnswered;

      // Calculate average response time
      const allInteractions = await Interaction.find({ sessionId: session._id });
      const totalTime = allInteractions.reduce((sum, i) => sum + (i.responseTimeMs || 0), 0);
      session.avgResponseTime = totalTime / allInteractions.length;
    }

    await session.save();

    // Update user's theta and question count
    await User.findByIdAndUpdate(user._id, {
      currentTheta:   modelUpdate.thetaAfter,
      $inc: {
        totalQuestions: 1,
        ...(isLastQuestion ? { totalSessions: 1 } : {})
      }
    });

    // Update skill mastery on user profile
    const hasSkill = user.skillMastery.some(s => s.skillName === question.skill_name);
    if (hasSkill) {
      await User.findOneAndUpdate(
        { _id: user._id, 'skillMastery.skillName': question.skill_name },
        {
          $set: {
            'skillMastery.$.masteryProbability': modelUpdate.masteryAfter,
            'skillMastery.$.lastUpdated':        new Date()
          },
          $inc: { 'skillMastery.$.totalAttempts': 1 }
        }
      );
    } else {
      await User.findByIdAndUpdate(user._id, {
        $push: {
          skillMastery: {
            skillName:          question.skill_name,
            masteryProbability: modelUpdate.masteryAfter,
            totalAttempts:      1,
            lastUpdated:        new Date()
          }
        }
      });
    }

    // Get IDs already answered to exclude from next question selection
    const answeredIds = await Interaction.find({ sessionId: session._id }).distinct('questionId');

    // Select next question via CAT
    let nextQuestion = null;
    if (!isLastQuestion) {
      nextQuestion = await selectNextQuestion(
        modelUpdate.thetaAfter,
        answeredIds,
        session.skillFilter,
        session.mode
      );
    }

    // Generate feedback message
    const feedback = generateFeedback(isCorrect, modelUpdate, question);

    res.json({
      feedback,
      nextQuestion,
      modelUpdate: {
        thetaBefore:   currentTheta,
        thetaAfter:    modelUpdate.thetaAfter,
        masteryBefore: currentMastery,
        masteryAfter:  modelUpdate.masteryAfter,
        predictedProb: modelUpdate.predictedProb,
        chimerScore:   modelUpdate.chimerScore,
        logResponseTime: modelUpdate.logResponseTime
      },
      sessionComplete: isLastQuestion,
      progress: {
        answered: session.currentQuestionIndex,
        total:    session.totalQuestions,
        score:    session.score
      }
    });
  } catch (err) {
    console.error('submitAnswer error:', err);
    res.status(500).json({ error: err.message });
  }
};

// ── GET /api/sessions ─────────────────────────────────────────────────────────
// Get session history for logged-in user
exports.getSessionHistory = async (req, res) => {
  try {
    const sessions = await Session.find({
      userId: req.user._id,
      status: 'completed'
    }).sort({ completedAt: -1 }).limit(20);

    res.json(sessions);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// ── GET /api/sessions/:sessionId ──────────────────────────────────────────────
// Get full session detail with all interactions
exports.getSessionDetail = async (req, res) => {
  try {
    const session = await Session.findById(req.params.sessionId);
    if (!session) return res.status(404).json({ error: 'Session not found' });
    if (session.userId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    const interactions = await Interaction.find({ sessionId: req.params.sessionId })
      .populate('questionId', 'skill_name difficulty difficulty_level problem_id')
      .sort({ questionIndex: 1 });

    res.json({ session, interactions });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};