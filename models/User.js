const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  currentTheta: { type: Number, default: 0.0 },
  skillMastery: [{
    skillName: String,
    masteryProbability: { type: Number, default: 0.3 },
    totalAttempts: { type: Number, default: 0 },
    lastUpdated: Date
  }],
  totalSessions: { type: Number, default: 0 },
  totalQuestions: { type: Number, default: 0 },
  overallAccuracy: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now }
});

userSchema.pre('save', async function() {
  if (!this.isModified('password')) return;
  const salt = await bcrypt.genSalt(12);
  this.password = await bcrypt.hash(this.password, salt);
});

userSchema.methods.comparePassword = async function(candidate) {
  return await bcrypt.compare(candidate, this.password);
};

module.exports = mongoose.model('User', userSchema);
