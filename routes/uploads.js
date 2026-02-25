/* ═══════════════════════════════════════════════════════════════
   SAGE - Uploads Routes
   ═══════════════════════════════════════════════════════════════ */

const express = require('express');
const router = express.Router();
const db = require('../database');
const { authenticateToken, optionalAuth } = require('../middleware/auth');

// POST /api/uploads - Upload file
router.post('/', authenticateToken, (req, res) => {
  const upload = req.app.get('upload');

  upload.single('file')(req, res, (err) => {
    if (err) {
      return res.status(400).json({ error: `Upload failed: ${err.message}` });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'No file provided' });
    }

    try {
      const { order_id, type, description } = req.body;

      const validTypes = ['photo', 'video', 'voice', 'note'];
      const uploadType = type || 'photo';
      if (!validTypes.includes(uploadType)) {
        return res.status(400).json({ error: 'Invalid upload type' });
      }

      let orderId = null;
      if (order_id) {
        const order = db.prepare('SELECT id FROM orders WHERE id = ? OR order_id = ?').get(order_id, order_id);
        if (!order) {
          return res.status(404).json({ error: 'Order not found' });
        }
        orderId = order.id;
      }

      const result = db.prepare(
        'INSERT INTO uploads (order_id, user_id, filename, original_name, type, description) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(orderId, req.user.id, req.file.filename, req.file.originalname, uploadType, description || null);

      const uploadRecord = db.prepare(`
        SELECT u.*, us.full_name as uploader_name
        FROM uploads u
        LEFT JOIN users us ON u.user_id = us.id
        WHERE u.id = ?
      `).get(result.lastInsertRowid);

      // Emit socket event
      const io = req.app.get('io');
      if (orderId) {
        io.to(`order-${orderId}`).emit('new-upload', uploadRecord);
      }

      res.status(201).json({
        ...uploadRecord,
        url: `/uploads/${req.file.filename}`
      });
    } catch (dbErr) {
      console.error('Upload DB error:', dbErr);
      res.status(500).json({ error: 'Failed to save upload record' });
    }
  });
});

// GET /api/uploads/order/:orderId - Get uploads for an order
router.get('/order/:orderId', optionalAuth, (req, res) => {
  try {
    const order = db.prepare('SELECT id FROM orders WHERE id = ? OR order_id = ?').get(
      req.params.orderId, req.params.orderId
    );
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const uploads = db.prepare(`
      SELECT u.*, us.full_name as uploader_name
      FROM uploads u
      LEFT JOIN users us ON u.user_id = us.id
      WHERE u.order_id = ?
      ORDER BY u.created_at DESC
    `).all(order.id);

    const withUrls = uploads.map(u => ({
      ...u,
      url: `/uploads/${u.filename}`
    }));

    res.json(withUrls);
  } catch (err) {
    console.error('Get uploads error:', err);
    res.status(500).json({ error: 'Failed to fetch uploads' });
  }
});

module.exports = router;
