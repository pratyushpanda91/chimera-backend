const router  = require('express').Router();
const protect = require('../middleware/auth.middleware');
const {
  startSession,
  submitAnswer,
  getSessionHistory,
  getSessionDetail
} = require('../controllers/session.controller');

router.post('/',                    protect, startSession);
router.post('/:sessionId/answer',   protect, submitAnswer);
router.get('/',                     protect, getSessionHistory);
router.get('/:sessionId',           protect, getSessionDetail);

module.exports = router;