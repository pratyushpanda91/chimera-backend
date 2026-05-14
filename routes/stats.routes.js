const router  = require('express').Router();
const protect = require('../middleware/auth.middleware');

const { getUserStats, getAbilityTrajectory, getSkillBreakdown, getResearchMetrics, getBenchmarkMetrics } = require('../controllers/stats.controller');
router.get('/benchmark', protect, getBenchmarkMetrics);

router.get('/overview',    protect, getUserStats);
router.get('/trajectory',  protect, getAbilityTrajectory);
router.get('/skills',      protect, getSkillBreakdown);
router.get('/research',    protect, getResearchMetrics);

module.exports = router;