const mongoose = require('mongoose');

const sessionSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  skillFilter: { type: String, default: null },
  mode: { type: String, enum: ['adaptive', 'random'], default: 'adaptive' },
  totalQuestions: { type: Number, default: 10 },
  currentQuestionIndex: { type: Number, default: 0 },
  thetaStart: { type: Number, default: 0 },
  thetaEnd: { type: Number },
  thetaHistory: [Number],
  score: { type: Number, default: 0 },
  totalAnswered: { type: Number, default: 0 },
  accuracy: { type: Number },
  avgResponseTime: { type: Number },
  status: {
    type: String,
    enum: ['active', 'completed', 'abandoned'],
    default: 'active'
  },
  startedAt: { type: Date, default: Date.now },
  completedAt: { type: Date }
});

module.exports = mongoose.model('Session', sessionSchema);