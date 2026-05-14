const mongoose = require('mongoose');

const interactionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  sessionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Session', required: true },
  questionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Question', required: true },
  problem_id: String,
  skill_name: String,
  isCorrect: { type: Number, required: true },
  attemptCount: { type: Number, default: 1 },
  responseTimeMs: { type: Number },
  logResponseTime: { type: Number },
  difficulty: { type: Number },
  discrimination: { type: Number },
  thetaBefore: { type: Number },
  masteryBefore: { type: Number },
  thetaAfter: { type: Number },
  masteryAfter: { type: Number },
  predictedProbability: { type: Number },
  questionIndex: { type: Number },
  answeredAt: { type: Date, default: Date.now }
});

interactionSchema.index({ userId: 1, answeredAt: -1 });
interactionSchema.index({ sessionId: 1, questionIndex: 1 });

module.exports = mongoose.model('Interaction', interactionSchema);