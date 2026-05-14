const Question = require('../models/Question');

// GET /api/questions/skills — returns all unique skill names
exports.getSkills = async (req, res) => {
  try {
    const skills = await Question.distinct('skill_name');
    skills.sort();
    res.json(skills);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};

// GET /api/questions/skills/stats — skill counts by difficulty
exports.getSkillStats = async (req, res) => {
  try {
    const stats = await Question.aggregate([
      {
        $group: {
          _id: '$skill_name',
          total: { $sum: 1 },
          easy:   { $sum: { $cond: [{ $eq: ['$difficulty_level', 'easy']   }, 1, 0] } },
          medium: { $sum: { $cond: [{ $eq: ['$difficulty_level', 'medium'] }, 1, 0] } },
          hard:   { $sum: { $cond: [{ $eq: ['$difficulty_level', 'hard']   }, 1, 0] } },
          avgDifficulty: { $avg: '$difficulty' }
        }
      },
      { $sort: { total: -1 } }
    ]);
    res.json(stats);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
};