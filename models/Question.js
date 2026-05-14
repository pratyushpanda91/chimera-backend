const mongoose = require('mongoose');

const questionSchema = new mongoose.Schema({
  problem_id: { type: String, required: true, unique: true },
  skill_name: { type: String, required: true, index: true },
  display_text: { type: String, required: true },
  difficulty: { type: Number, required: true },
  discrimination: { type: Number, default: 1.0 },
  p_correct: { type: Number },
  difficulty_level: {
    type: String,
    enum: ['easy', 'medium', 'hard'],
    required: true
  },
  total_attempts: Number
});

module.exports = mongoose.model('Question', questionSchema);