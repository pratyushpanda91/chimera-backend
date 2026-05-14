const router = require('express').Router();
const { getSkills, getSkillStats } = require('../controllers/question.controller');
const protect = require('../middleware/auth.middleware');

router.get('/skills',       protect, getSkills);
router.get('/skills/stats', protect, getSkillStats);

module.exports = router;