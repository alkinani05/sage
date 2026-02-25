/* ═══════════════════════════════════════════════════════════════
   SAGE - Approvals Routes
   ═══════════════════════════════════════════════════════════════ */

const express = require('express');
const router = express.Router();
const db = require('../database');
const { authenticateToken, optionalAuth } = require('../middleware/auth');

// GET /api/approvals - List approvals
router.get('/', optionalAuth, (req, res) => {
  try {
    const { status } = req.query;

    let query = `
      SELECT a.*,
        o.order_id as order_code, o.product, o.material, o.finish,
        c.full_name as customer_name
      FROM approvals a
      LEFT JOIN orders o ON a.order_id = o.id
      LEFT JOIN users c ON o.customer_id = c.id
      WHERE 1=1
    `;
    const params = [];

    if (status && status !== 'all') {
      query += ' AND a.status = ?';
      params.push(status);
    }

    query += ' ORDER BY a.created_at DESC';

    const approvals = db.prepare(query).all(...params);

    // Parse JSON options
    const parsed = approvals.map(a => ({
      ...a,
      options: a.options ? JSON.parse(a.options) : []
    }));

    res.json(parsed);
  } catch (err) {
    console.error('Get approvals error:', err);
    res.status(500).json({ error: 'Failed to fetch approvals' });
  }
});

// POST /api/approvals - Create new approval
router.post('/', authenticateToken, (req, res) => {
  try {
    const { order_id, type, options, deadline } = req.body;

    if (!order_id || !type || !options) {
      return res.status(400).json({ error: 'Missing required fields: order_id, type, options' });
    }

    const validTypes = ['timber', 'finish', 'delivery'];
    if (!validTypes.includes(type)) {
      return res.status(400).json({ error: 'Invalid approval type' });
    }

    const order = db.prepare('SELECT id FROM orders WHERE id = ? OR order_id = ?').get(order_id, order_id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const optionsJson = JSON.stringify(options);
    const deadlineValue = deadline || new Date(Date.now() + 4 * 60 * 60 * 1000).toISOString();

    const result = db.prepare(
      'INSERT INTO approvals (order_id, type, options, status, deadline) VALUES (?, ?, ?, ?, ?)'
    ).run(order.id, type, optionsJson, 'pending', deadlineValue);

    const approval = db.prepare('SELECT * FROM approvals WHERE id = ?').get(result.lastInsertRowid);

    // Emit socket event
    const io = req.app.get('io');
    io.emit('new-approval', { ...approval, options: JSON.parse(approval.options) });

    res.status(201).json({ ...approval, options: JSON.parse(approval.options) });
  } catch (err) {
    console.error('Create approval error:', err);
    res.status(500).json({ error: 'Failed to create approval' });
  }
});

// PUT /api/approvals/:id/decide - Approve or reject
router.put('/:id/decide', authenticateToken, (req, res) => {
  try {
    const { decision, selected_option } = req.body;

    if (!decision || !['approved', 'rejected'].includes(decision)) {
      return res.status(400).json({ error: 'Decision must be approved or rejected' });
    }

    const approval = db.prepare('SELECT * FROM approvals WHERE id = ?').get(req.params.id);
    if (!approval) {
      return res.status(404).json({ error: 'Approval not found' });
    }

    if (approval.status !== 'pending') {
      return res.status(400).json({ error: 'Approval already decided' });
    }

    db.prepare(
      'UPDATE approvals SET status = ?, selected_option = ?, decided_at = datetime("now") WHERE id = ?'
    ).run(decision, selected_option || null, req.params.id);

    const updated = db.prepare(`
      SELECT a.*, o.order_id as order_code, o.product
      FROM approvals a
      LEFT JOIN orders o ON a.order_id = o.id
      WHERE a.id = ?
    `).get(req.params.id);

    // Emit socket event
    const io = req.app.get('io');
    io.emit('approval-update', {
      id: updated.id,
      order_code: updated.order_code,
      product: updated.product,
      type: updated.type,
      status: updated.status,
      selected_option: updated.selected_option,
      decided_by: req.user.id
    });

    res.json({ ...updated, options: updated.options ? JSON.parse(updated.options) : [] });
  } catch (err) {
    console.error('Decide approval error:', err);
    res.status(500).json({ error: 'Failed to update approval' });
  }
});

module.exports = router;
