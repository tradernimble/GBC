const express = require('express');
const { prisma } = require('../config/prisma');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

// Rows are returned in snake_case to match what the client already reads.
const toApi = (row) => ({
  id: row.id,
  list_name: row.listName,
  value: row.value,
  display_order: row.displayOrder,
  is_active: row.isActive,
  parent_list_name: row.parentListName,
  parent_value: row.parentValue,
  metadata: row.metadata,
});

router.get('/grouped', authenticate, async (req, res) => {
  try {
    const rows = await prisma.dropdownList.findMany({
      where: { isActive: true },
      orderBy: [{ listName: 'asc' }, { displayOrder: 'asc' }, { value: 'asc' }],
    });
    const grouped = {};
    for (const row of rows) {
      (grouped[row.listName] ||= []).push(toApi(row));
    }
    res.json(grouped);
  } catch (err) {
    console.error('Get grouped dropdowns error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/lists', authenticate, async (req, res) => {
  try {
    const rows = await prisma.dropdownList.findMany({
      distinct: ['listName'],
      select: { listName: true },
      orderBy: { listName: 'asc' },
    });
    res.json(rows.map(r => r.listName));
  } catch (err) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.get('/', authenticate, async (req, res) => {
  try {
    const { listName, includeInactive } = req.query;
    const rows = await prisma.dropdownList.findMany({
      where: {
        ...(listName ? { listName: String(listName) } : {}),
        ...(includeInactive === 'true' ? {} : { isActive: true }),
      },
      orderBy: [{ listName: 'asc' }, { displayOrder: 'asc' }, { value: 'asc' }],
    });
    res.json(rows.map(toApi));
  } catch (err) {
    console.error('Get dropdowns error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.post('/', authenticate, authorize('Admin'), async (req, res) => {
  try {
    const { listName, value, isActive, displayOrder } = req.body;
    if (!listName || !value) {
      return res.status(400).json({ error: 'List name and value are required' });
    }

    const row = await prisma.dropdownList.create({
      data: {
        listName: String(listName).trim(),
        value: String(value).trim(),
        isActive: isActive !== false,
        displayOrder: Number(displayOrder) || 0,
      },
    });
    res.status(201).json(toApi(row));
  } catch (err) {
    if (err.code === 'P2002') {
      return res.status(409).json({ error: 'That value already exists in this list' });
    }
    console.error('Create dropdown error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Add many values at once, e.g. a column pasted from Excel. Values already in
// the list are skipped (a disabled one is switched back on), so pasting the
// same column twice is harmless. New values go after the existing ones.
const MAX_BULK = 5000;

router.post('/bulk', authenticate, authorize('Admin'), async (req, res) => {
  try {
    const listName = String(req.body.listName || '').trim();
    const values = [...new Set(
      (Array.isArray(req.body.values) ? req.body.values : [])
        .map((v) => String(v ?? '').trim())
        .filter(Boolean)
    )];
    if (!listName || values.length === 0) {
      return res.status(400).json({ error: 'Choose a list and enter at least one value' });
    }
    if (values.length > MAX_BULK) {
      return res.status(400).json({ error: `At most ${MAX_BULK} values at a time` });
    }

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.dropdownList.findMany({ where: { listName } });
      const byValue = new Map(existing.map((row) => [row.value, row]));
      let order = existing.reduce((max, row) => Math.max(max, row.displayOrder), -1) + 1;

      const fresh = values.filter((v) => !byValue.has(v));
      const reEnable = values.filter((v) => byValue.has(v) && !byValue.get(v).isActive);

      if (fresh.length) {
        await tx.dropdownList.createMany({
          data: fresh.map((value) => ({ listName, value, displayOrder: order++ })),
        });
      }
      if (reEnable.length) {
        await tx.dropdownList.updateMany({
          where: { listName, value: { in: reEnable } },
          data: { isActive: true },
        });
      }
      return {
        added: fresh.length,
        enabled: reEnable.length,
        skipped: values.length - fresh.length - reEnable.length,
      };
    }, { timeout: 60000 });

    res.status(201).json(result);
  } catch (err) {
    console.error('Bulk add dropdown error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

router.put('/:id', authenticate, authorize('Admin'), async (req, res) => {
  try {
    const { value, isActive, displayOrder } = req.body;
    const data = {};
    if (value !== undefined) data.value = String(value).trim();
    if (isActive !== undefined) data.isActive = Boolean(isActive);
    if (displayOrder !== undefined) data.displayOrder = Number(displayOrder) || 0;

    const row = await prisma.dropdownList.update({
      where: { id: Number(req.params.id) },
      data,
    });
    res.json(toApi(row));
  } catch (err) {
    if (err.code === 'P2002') return res.status(409).json({ error: 'That value already exists in this list' });
    if (err.code === 'P2025') return res.status(404).json({ error: 'Value not found' });
    console.error('Update dropdown error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Values are never hard-deleted: saved requests refer to them by text.
// Disable a value (PUT isActive: false) to remove it from the dropdowns.

module.exports = router;
