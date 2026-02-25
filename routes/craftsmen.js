/* ═══════════════════════════════════════════════════════════════
   SAGE - Craftsmen Routes
   ═══════════════════════════════════════════════════════════════ */

const express = require('express');
const router = express.Router();
const db = require('../database');
const { optionalAuth } = require('../middleware/auth');

// GET /api/craftsmen - List all craftsmen with stats
router.get('/', optionalAuth, (req, res) => {
  try {
    const craftsmen = db.prepare(`
      SELECT u.id, u.username, u.full_name, u.avatar, u.created_at
      FROM users u
      WHERE u.role = 'craftsman'
      ORDER BY u.full_name
    `).all();

    const craftsmenWithStats = craftsmen.map(craftsman => {
      const totalOrders = db.prepare(
        'SELECT COUNT(*) as count FROM orders WHERE craftsman_id = ?'
      ).get(craftsman.id).count;

      const completedOrders = db.prepare(
        "SELECT COUNT(*) as count FROM orders WHERE craftsman_id = ? AND stage = 'completed'"
      ).get(craftsman.id).count;

      const activeOrders = db.prepare(
        "SELECT COUNT(*) as count FROM orders WHERE craftsman_id = ? AND stage != 'completed'"
      ).get(craftsman.id).count;

      const avgRating = db.prepare(`
        SELECT AVG(r.rating) as avg_rating
        FROM reviews r
        INNER JOIN orders o ON r.order_id = o.id
        WHERE o.craftsman_id = ?
      `).get(craftsman.id);

      return {
        ...craftsman,
        total_orders: totalOrders,
        completed_orders: completedOrders,
        active_orders: activeOrders,
        avg_rating: avgRating.avg_rating ? Math.round(avgRating.avg_rating * 10) / 10 : 0
      };
    });

    res.json(craftsmenWithStats);
  } catch (err) {
    console.error('Get craftsmen error:', err);
    res.status(500).json({ error: 'Failed to fetch craftsmen' });
  }
});

// GET /api/craftsmen/:id - Single craftsman profile with recent orders
router.get('/:id', optionalAuth, (req, res) => {
  try {
    const craftsman = db.prepare(`
      SELECT id, username, full_name, avatar, created_at
      FROM users
      WHERE id = ? AND role = 'craftsman'
    `).get(req.params.id);

    if (!craftsman) {
      return res.status(404).json({ error: 'Craftsman not found' });
    }

    const totalOrders = db.prepare(
      'SELECT COUNT(*) as count FROM orders WHERE craftsman_id = ?'
    ).get(craftsman.id).count;

    const completedOrders = db.prepare(
      "SELECT COUNT(*) as count FROM orders WHERE craftsman_id = ? AND stage = 'completed'"
    ).get(craftsman.id).count;

    const activeOrders = db.prepare(
      "SELECT COUNT(*) as count FROM orders WHERE craftsman_id = ? AND stage != 'completed'"
    ).get(craftsman.id).count;

    const avgRating = db.prepare(`
      SELECT AVG(r.rating) as avg_rating
      FROM reviews r
      INNER JOIN orders o ON r.order_id = o.id
      WHERE o.craftsman_id = ?
    `).get(craftsman.id);

    const recentOrders = db.prepare(`
      SELECT o.*, c.full_name as customer_name
      FROM orders o
      LEFT JOIN users c ON o.customer_id = c.id
      WHERE o.craftsman_id = ?
      ORDER BY o.created_at DESC
      LIMIT 10
    `).all(craftsman.id);

    res.json({
      ...craftsman,
      total_orders: totalOrders,
      completed_orders: completedOrders,
      active_orders: activeOrders,
      avg_rating: avgRating.avg_rating ? Math.round(avgRating.avg_rating * 10) / 10 : 0,
      recent_orders: recentOrders
    });
  } catch (err) {
    console.error('Get craftsman error:', err);
    res.status(500).json({ error: 'Failed to fetch craftsman' });
  }
});

module.exports = router;
