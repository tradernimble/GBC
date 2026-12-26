const express = require('express');
const { prisma } = require('../config/prisma');
const { authenticate, authorize } = require('../middleware/auth');
const { getTenantConfig, invalidateCache } = require('../config/tenant');

const router = express.Router();

// Public: the client needs branding before anyone signs in.
router.get('/tenant', async (req, res) => {
  try {
    res.json(await getTenantConfig());
  } catch (err) {
    console.error('Get config error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/tenant/keys', authenticate, authorize('Admin'), async (req, res) => {
  try {
    const rows = await prisma.tenantConfig.findMany({ orderBy: { key: 'asc' } });
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.put('/tenant', authenticate, authorize('Admin'), async (req, res) => {
  try {
    const entries = Object.entries(req.body || {});
    if (entries.length === 0) return res.status(400).json({ error: 'No settings supplied' });

    await prisma.$transaction(
      entries.map(([key, value]) =>
        prisma.tenantConfig.upsert({
          where: { key },
          update: { value: String(value ?? '') },
          create: { key, value: String(value ?? '') },
        })
      )
    );

    invalidateCache();
    res.json(await getTenantConfig());
  } catch (err) {
    console.error('Update config error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
