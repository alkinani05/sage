/* ═══════════════════════════════════════════════════════════════
   SAGE - Deliveries Routes
   ═══════════════════════════════════════════════════════════════ */

const express = require('express');
const router = express.Router();
const db = require('../database');
const { authenticateToken, optionalAuth } = require('../middleware/auth');

// GET /api/deliveries - List all deliveries
router.get('/', optionalAuth, (req, res) => {
  try {
    const deliveries = db.prepare(`
      SELECT d.*,
        o.order_id as order_code, o.product, o.city,
        dr.full_name as driver_name,
        c.full_name as customer_name
      FROM deliveries d
      LEFT JOIN orders o ON d.order_id = o.id
      LEFT JOIN users dr ON d.driver_id = dr.id
      LEFT JOIN users c ON o.customer_id = c.id
      ORDER BY d.created_at DESC
    `).all();

    res.json(deliveries);
  } catch (err) {
    console.error('Get deliveries error:', err);
    res.status(500).json({ error: 'Failed to fetch deliveries' });
  }
});

// GET /api/deliveries/:id - Get single delivery
router.get('/:id', optionalAuth, (req, res) => {
  try {
    const delivery = db.prepare(`
      SELECT d.*,
        o.order_id as order_code, o.product, o.city, o.customer_id,
        dr.full_name as driver_name, dr.avatar as driver_avatar,
        c.full_name as customer_name, c.avatar as customer_avatar
      FROM deliveries d
      LEFT JOIN orders o ON d.order_id = o.id
      LEFT JOIN users dr ON d.driver_id = dr.id
      LEFT JOIN users c ON o.customer_id = c.id
      WHERE d.id = ?
    `).get(req.params.id);

    if (!delivery) {
      return res.status(404).json({ error: 'Delivery not found' });
    }

    res.json(delivery);
  } catch (err) {
    console.error('Get delivery error:', err);
    res.status(500).json({ error: 'Failed to fetch delivery' });
  }
});

// PUT /api/deliveries/:id/position - Update driver position
router.put('/:id/position', authenticateToken, (req, res) => {
  try {
    const { lat, lng, eta_minutes } = req.body;

    if (lat === undefined || lng === undefined) {
      return res.status(400).json({ error: 'lat and lng are required' });
    }

    const delivery = db.prepare('SELECT * FROM deliveries WHERE id = ?').get(req.params.id);
    if (!delivery) {
      return res.status(404).json({ error: 'Delivery not found' });
    }

    const updates = ['lat = ?', 'lng = ?'];
    const params = [lat, lng];

    if (eta_minutes !== undefined) {
      updates.push('eta_minutes = ?');
      params.push(eta_minutes);
    }

    params.push(req.params.id);
    db.prepare(`UPDATE deliveries SET ${updates.join(', ')} WHERE id = ?`).run(...params);

    const updated = db.prepare(`
      SELECT d.*, o.order_id as order_code, o.product
      FROM deliveries d
      LEFT JOIN orders o ON d.order_id = o.id
      WHERE d.id = ?
    `).get(req.params.id);

    // Emit socket event
    const io = req.app.get('io');
    io.emit('delivery-update', {
      id: updated.id,
      order_code: updated.order_code,
      lat: updated.lat,
      lng: updated.lng,
      eta_minutes: updated.eta_minutes
    });

    res.json(updated);
  } catch (err) {
    console.error('Update position error:', err);
    res.status(500).json({ error: 'Failed to update position' });
  }
});

// PUT /api/deliveries/:id/status - Update delivery status
router.put('/:id/status', authenticateToken, (req, res) => {
  try {
    const { status } = req.body;

    const validStatuses = ['assigned', 'in_transit', 'delivered'];
    if (!status || !validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Status must be assigned, in_transit, or delivered' });
    }

    const delivery = db.prepare('SELECT * FROM deliveries WHERE id = ?').get(req.params.id);
    if (!delivery) {
      return res.status(404).json({ error: 'Delivery not found' });
    }

    const updates = ['status = ?'];
    const params = [status];

    if (status === 'delivered') {
      updates.push('delivered_at = datetime("now")');
      updates.push('eta_minutes = 0');
    }

    params.push(req.params.id);
    db.prepare(`UPDATE deliveries SET ${updates.join(', ')} WHERE id = ?`).run(...params);

    // If delivered, update the order stage too
    if (status === 'delivered') {
      db.prepare('UPDATE orders SET stage = ?, progress = 100 WHERE id = ?').run('completed', delivery.order_id);
    }

    const updated = db.prepare(`
      SELECT d.*, o.order_id as order_code, o.product
      FROM deliveries d
      LEFT JOIN orders o ON d.order_id = o.id
      WHERE d.id = ?
    `).get(req.params.id);

    // Emit socket event
    const io = req.app.get('io');
    io.emit('delivery-update', {
      id: updated.id,
      order_code: updated.order_code,
      status: updated.status,
      delivered_at: updated.delivered_at
    });

    res.json(updated);
  } catch (err) {
    console.error('Update delivery status error:', err);
    res.status(500).json({ error: 'Failed to update delivery status' });
  }
});

module.exports = router;
