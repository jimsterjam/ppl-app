import express from 'express';
import UnmappedExerciseTerm from '../models/UnmappedExerciseTerm.js';
import { requireAdminKey } from '../middleware/adminAuth.js';
import { logger } from '../utils/logger.js';

// Admin-Liste der Begriffe, die der Plan-Import nicht im Katalog fand (häufigste zuerst). Schutz wie die anderen
// Admin-Routen: Header x-admin-key.
const router = express.Router();

router.get('/', requireAdminKey, async (req, res) => {
  try {
    const limit = Math.min(500, Math.max(1, Number.parseInt(req.query.limit, 10) || 100));
    const minCount = Math.max(1, Number.parseInt(req.query.minCount, 10) || 1);
    const terms = await UnmappedExerciseTerm.find({ count: { $gte: minCount } })
      .sort({ count: -1, lastSeenAt: -1 })
      .limit(limit)
      .select('term count lastSeenAt targets -_id')
      .lean();
    res.json({ terms });
  } catch (error) {
    logger.error('[GET /api/admin/plan-import-terms] Fehler', { message: error?.message });
    res.status(500).json({ error: 'Failed to load terms' });
  }
});

export default router;
