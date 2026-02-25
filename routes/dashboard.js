/* ═══════════════════════════════════════════════════════════════
   SAGE - Dashboard Routes
   ═══════════════════════════════════════════════════════════════ */

const express = require('express');
const router = express.Router();
const db = require('../database');
const { authenticateToken, optionalAuth } = require('../middleware/auth');

// GET /api/dashboard/stats - Return KPI stats
router.get('/stats', optionalAuth, (req, res) => {
  try {
    const totalOrders = db.prepare('SELECT COUNT(*) as count FROM orders').get().count;

    const activeOrders = db.prepare(
      "SELECT COUNT(*) as count FROM orders WHERE stage != 'completed'"
    ).get().count;

    const completedOrders = db.prepare(
      "SELECT COUNT(*) as count FROM orders WHERE stage = 'completed'"
    ).get().count;

    const avgRating = db.prepare('SELECT AVG(rating) as avg FROM reviews').get();
    const satisfactionRate = avgRating.avg ? Math.round((avgRating.avg / 5) * 100) : 0;

    const inDelivery = db.prepare(
      "SELECT COUNT(*) as count FROM deliveries WHERE status = 'in_transit'"
    ).get().count;

    const pendingApprovals = db.prepare(
      "SELECT COUNT(*) as count FROM approvals WHERE status = 'pending'"
    ).get().count;

    // Orders by stage breakdown
    const stageBreakdown = db.prepare(`
      SELECT stage, COUNT(*) as count
      FROM orders
      GROUP BY stage
    `).all();

    res.json({
      total_orders: totalOrders,
      active_orders: activeOrders,
      completed_orders: completedOrders,
      satisfaction_rate: satisfactionRate,
      in_delivery: inDelivery,
      pending_approvals: pendingApprovals,
      stage_breakdown: stageBreakdown
    });
  } catch (err) {
    console.error('Get dashboard stats error:', err);
    res.status(500).json({ error: 'Failed to fetch dashboard stats' });
  }
});

// GET /api/dashboard/activities - Return recent activities
router.get('/activities', optionalAuth, (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 20;
    const activities = db.prepare(
      'SELECT * FROM activities ORDER BY created_at DESC LIMIT ?'
    ).all(limit);

    res.json(activities);
  } catch (err) {
    console.error('Get activities error:', err);
    res.status(500).json({ error: 'Failed to fetch activities' });
  }
});

// GET /api/dashboard/preferences - Get user preferences
router.get('/preferences', authenticateToken, (req, res) => {
  try {
    const prefs = db.prepare(
      'SELECT * FROM dashboard_preferences WHERE user_id = ?'
    ).get(req.user.id);

    if (!prefs) {
      return res.json({ widgets: null, layout: null });
    }

    res.json({
      widgets: prefs.widgets ? JSON.parse(prefs.widgets) : null,
      layout: prefs.layout ? JSON.parse(prefs.layout) : null
    });
  } catch (err) {
    console.error('Get preferences error:', err);
    res.status(500).json({ error: 'Failed to fetch preferences' });
  }
});

// PUT /api/dashboard/preferences - Save user preferences
router.put('/preferences', authenticateToken, (req, res) => {
  try {
    const { widgets, layout } = req.body;

    const existing = db.prepare(
      'SELECT id FROM dashboard_preferences WHERE user_id = ?'
    ).get(req.user.id);

    const widgetsJson = widgets ? JSON.stringify(widgets) : null;
    const layoutJson = layout ? JSON.stringify(layout) : null;

    if (existing) {
      db.prepare(
        'UPDATE dashboard_preferences SET widgets = ?, layout = ? WHERE user_id = ?'
      ).run(widgetsJson, layoutJson, req.user.id);
    } else {
      db.prepare(
        'INSERT INTO dashboard_preferences (user_id, widgets, layout) VALUES (?, ?, ?)'
      ).run(req.user.id, widgetsJson, layoutJson);
    }

    res.json({ message: 'Preferences saved', widgets, layout });
  } catch (err) {
    console.error('Save preferences error:', err);
    res.status(500).json({ error: 'Failed to save preferences' });
  }
});

module.exports = router;
