/* ═══════════════════════════════════════════════════════════════
   SAGE - Orders Routes
   ═══════════════════════════════════════════════════════════════ */

const express = require('express');
const router = express.Router();
const db = require('../database');
const { authenticateToken, optionalAuth } = require('../middleware/auth');

// GET /api/orders - List all orders
router.get('/', optionalAuth, (req, res) => {
  try {
    const { stage, search } = req.query;

    let query = `
      SELECT o.*,
        c.full_name as customer_name,
        cr.full_name as craftsman_name,
        d.full_name as driver_name
      FROM orders o
      LEFT JOIN users c ON o.customer_id = c.id
      LEFT JOIN users cr ON o.craftsman_id = cr.id
      LEFT JOIN users d ON o.driver_id = d.id
      WHERE 1=1
    `;
    const params = [];

    if (stage && stage !== 'all') {
      query += ' AND o.stage = ?';
      params.push(stage);
    }

    if (search) {
      query += ' AND (o.order_id LIKE ? OR o.product LIKE ? OR o.material LIKE ?)';
      const searchTerm = `%${search}%`;
      params.push(searchTerm, searchTerm, searchTerm);
    }

    query += ' ORDER BY o.created_at DESC';

    const orders = db.prepare(query).all(...params);
    res.json(orders);
  } catch (err) {
    console.error('Get orders error:', err);
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

// GET /api/orders/:id - Get single order
router.get('/:id', optionalAuth, (req, res) => {
  try {
    const order = db.prepare(`
      SELECT o.*,
        c.full_name as customer_name, c.avatar as customer_avatar,
        cr.full_name as craftsman_name, cr.avatar as craftsman_avatar,
        d.full_name as driver_name
      FROM orders o
      LEFT JOIN users c ON o.customer_id = c.id
      LEFT JOIN users cr ON o.craftsman_id = cr.id
      LEFT JOIN users d ON o.driver_id = d.id
      WHERE o.id = ? OR o.order_id = ?
    `).get(req.params.id, req.params.id);

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    // Get related approvals
    const approvals = db.prepare(
      'SELECT * FROM approvals WHERE order_id = ? ORDER BY created_at DESC'
    ).all(order.id);

    // Get related uploads
    const uploads = db.prepare(
      'SELECT * FROM uploads WHERE order_id = ? ORDER BY created_at DESC'
    ).all(order.id);

    // Get delivery info if exists
    const delivery = db.prepare(
      'SELECT * FROM deliveries WHERE order_id = ? ORDER BY created_at DESC LIMIT 1'
    ).get(order.id);

    res.json({ ...order, approvals, uploads, delivery });
  } catch (err) {
    console.error('Get order error:', err);
    res.status(500).json({ error: 'Failed to fetch order' });
  }
});

// PUT /api/orders/:id/stage - Update order stage
router.put('/:id/stage', authenticateToken, (req, res) => {
  try {
    const { stage, progress } = req.body;

    const validStages = ['timber', 'crafting', 'finishing', 'qc', 'delivery', 'completed'];
    if (stage && !validStages.includes(stage)) {
      return res.status(400).json({ error: 'Invalid stage' });
    }

    const order = db.prepare('SELECT * FROM orders WHERE id = ? OR order_id = ?').get(req.params.id, req.params.id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const updates = [];
    const params = [];

    if (stage) {
      updates.push('stage = ?');
      params.push(stage);
    }
    if (progress !== undefined) {
      updates.push('progress = ?');
      params.push(progress);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No updates provided' });
    }

    params.push(order.id);
    db.prepare(`UPDATE orders SET ${updates.join(', ')} WHERE id = ?`).run(...params);

    const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);

    // Emit socket event
    const io = req.app.get('io');
    io.emit('order-update', { orderId: order.order_id, stage: updated.stage, progress: updated.progress });

    res.json(updated);
  } catch (err) {
    console.error('Update stage error:', err);
    res.status(500).json({ error: 'Failed to update order stage' });
  }
});

// GET /api/orders/:id/timeline - Get order milestone history
router.get('/:id/timeline', optionalAuth, (req, res) => {
  try {
    const order = db.prepare('SELECT * FROM orders WHERE id = ? OR order_id = ?').get(req.params.id, req.params.id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const stages = ['timber', 'crafting', 'finishing', 'qc', 'delivery', 'completed'];
    const stageNames = {
      timber: 'اختيار الخامات',
      crafting: 'التصنيع',
      finishing: 'التشطيب',
      qc: 'فحص الجودة',
      delivery: 'التوصيل',
      completed: 'مكتمل'
    };

    const currentIndex = stages.indexOf(order.stage);

    const timeline = stages.map((stage, index) => ({
      stage,
      name: stageNames[stage],
      status: index < currentIndex ? 'completed' : index === currentIndex ? 'current' : 'pending',
      order: index + 1
    }));

    // Get approvals for this order
    const approvals = db.prepare(
      'SELECT * FROM approvals WHERE order_id = ? ORDER BY created_at ASC'
    ).all(order.id);

    // Get uploads for this order
    const uploads = db.prepare(
      'SELECT u.*, us.full_name as uploader_name FROM uploads u LEFT JOIN users us ON u.user_id = us.id WHERE u.order_id = ? ORDER BY u.created_at ASC'
    ).all(order.id);

    res.json({ order_id: order.order_id, product: order.product, timeline, approvals, uploads });
  } catch (err) {
    console.error('Get timeline error:', err);
    res.status(500).json({ error: 'Failed to fetch timeline' });
  }
});

module.exports = router;
