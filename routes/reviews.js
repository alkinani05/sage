/* ═══════════════════════════════════════════════════════════════
   SAGE - Reviews Routes
   ═══════════════════════════════════════════════════════════════ */

const express = require('express');
const router = express.Router();
const db = require('../database');
const { authenticateToken, optionalAuth } = require('../middleware/auth');

// GET /api/reviews/stats - Return overall rating and breakdown (must be before /:id routes)
router.get('/stats', (req, res) => {
  try {
    const total = db.prepare('SELECT COUNT(*) as count FROM reviews').get().count;
    const avgResult = db.prepare('SELECT AVG(rating) as avg_rating FROM reviews').get();
    const avgRating = avgResult.avg_rating ? Math.round(avgResult.avg_rating * 10) / 10 : 0;

    const breakdown = db.prepare(`
      SELECT rating, COUNT(*) as count
      FROM reviews
      GROUP BY rating
      ORDER BY rating DESC
    `).all();

    // Build full breakdown with zeros for missing ratings
    const fullBreakdown = [5, 4, 3, 2, 1].map(star => {
      const found = breakdown.find(b => b.rating === star);
      return {
        stars: star,
        count: found ? found.count : 0,
        percentage: total > 0 ? Math.round(((found ? found.count : 0) / total) * 100) : 0
      };
    });

    res.json({
      total_reviews: total,
      average_rating: avgRating,
      breakdown: fullBreakdown
    });
  } catch (err) {
    console.error('Get review stats error:', err);
    res.status(500).json({ error: 'Failed to fetch review stats' });
  }
});

// GET /api/reviews - List reviews
router.get('/', optionalAuth, (req, res) => {
  try {
    const { rating } = req.query;

    let query = `
      SELECT r.*,
        c.full_name as customer_name, c.avatar as customer_avatar,
        o.order_id as order_code, o.product
      FROM reviews r
      LEFT JOIN users c ON r.customer_id = c.id
      LEFT JOIN orders o ON r.order_id = o.id
      WHERE 1=1
    `;
    const params = [];

    if (rating) {
      query += ' AND r.rating = ?';
      params.push(parseInt(rating));
    }

    query += ' ORDER BY r.created_at DESC';

    const reviews = db.prepare(query).all(...params);
    res.json(reviews);
  } catch (err) {
    console.error('Get reviews error:', err);
    res.status(500).json({ error: 'Failed to fetch reviews' });
  }
});

// POST /api/reviews - Create review
router.post('/', authenticateToken, (req, res) => {
  try {
    const { order_id, rating, text } = req.body;

    if (!order_id || !rating) {
      return res.status(400).json({ error: 'Missing required fields: order_id, rating' });
    }

    if (rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'Rating must be between 1 and 5' });
    }

    const order = db.prepare('SELECT id FROM orders WHERE id = ? OR order_id = ?').get(order_id, order_id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const result = db.prepare(
      'INSERT INTO reviews (order_id, customer_id, rating, text, verified) VALUES (?, ?, ?, ?, 1)'
    ).run(order.id, req.user.id, rating, text || null);

    const review = db.prepare(`
      SELECT r.*, c.full_name as customer_name, o.order_id as order_code, o.product
      FROM reviews r
      LEFT JOIN users c ON r.customer_id = c.id
      LEFT JOIN orders o ON r.order_id = o.id
      WHERE r.id = ?
    `).get(result.lastInsertRowid);

    // Emit socket event for activity feed
    const io = req.app.get('io');
    io.emit('activity-update', {
      icon: 'star',
      icon_class: 'green',
      title: review.customer_name || 'عميل',
      action: `أضاف تقييم ${rating} نجوم`,
      detail: review.product ? `${review.product} #${review.order_code}` : ''
    });

    res.status(201).json(review);
  } catch (err) {
    console.error('Create review error:', err);
    res.status(500).json({ error: 'Failed to create review' });
  }
});

module.exports = router;
