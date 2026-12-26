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

router.delete('/:id', authenticate, authorize('Admin'), async (req, res) => {
  try {
    await prisma.dropdownList.delete({ where: { id: Number(req.params.id) } });
    res.json({ message: 'Value deleted' });
  } catch (err) {
    if (err.code === 'P2025') return res.status(404).json({ error: 'Value not found' });
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
