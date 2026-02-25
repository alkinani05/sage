/* ═══════════════════════════════════════════════════════════════
   SAGE - Messages Routes
   ═══════════════════════════════════════════════════════════════ */

const express = require('express');
const router = express.Router();
const db = require('../database');
const { authenticateToken } = require('../middleware/auth');

// GET /api/messages/order/:orderId - Get messages for an order
router.get('/order/:orderId', authenticateToken, (req, res) => {
  try {
    const order = db.prepare('SELECT id FROM orders WHERE id = ? OR order_id = ?').get(
      req.params.orderId, req.params.orderId
    );
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const messages = db.prepare(`
      SELECT m.*,
        s.full_name as sender_name, s.avatar as sender_avatar, s.role as sender_role,
        r.full_name as receiver_name, r.avatar as receiver_avatar
      FROM messages m
      LEFT JOIN users s ON m.sender_id = s.id
      LEFT JOIN users r ON m.receiver_id = r.id
      WHERE m.order_id = ?
      ORDER BY m.created_at ASC
    `).all(order.id);

    // Mark messages as read for the current user
    db.prepare(
      'UPDATE messages SET read = 1 WHERE order_id = ? AND receiver_id = ? AND read = 0'
    ).run(order.id, req.user.id);

    res.json(messages);
  } catch (err) {
    console.error('Get messages error:', err);
    res.status(500).json({ error: 'Failed to fetch messages' });
  }
});

// POST /api/messages - Send message
router.post('/', authenticateToken, (req, res) => {
  try {
    const { order_id, receiver_id, content, type } = req.body;

    if (!order_id || !receiver_id || !content) {
      return res.status(400).json({ error: 'Missing required fields: order_id, receiver_id, content' });
    }

    const validTypes = ['text', 'voice', 'image'];
    const msgType = type || 'text';
    if (!validTypes.includes(msgType)) {
      return res.status(400).json({ error: 'Invalid message type' });
    }

    const order = db.prepare('SELECT id FROM orders WHERE id = ? OR order_id = ?').get(order_id, order_id);
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const receiver = db.prepare('SELECT id FROM users WHERE id = ?').get(receiver_id);
    if (!receiver) {
      return res.status(404).json({ error: 'Receiver not found' });
    }

    const result = db.prepare(
      'INSERT INTO messages (order_id, sender_id, receiver_id, content, type) VALUES (?, ?, ?, ?, ?)'
    ).run(order.id, req.user.id, receiver_id, content, msgType);

    const message = db.prepare(`
      SELECT m.*,
        s.full_name as sender_name, s.avatar as sender_avatar, s.role as sender_role,
        r.full_name as receiver_name
      FROM messages m
      LEFT JOIN users s ON m.sender_id = s.id
      LEFT JOIN users r ON m.receiver_id = r.id
      WHERE m.id = ?
    `).get(result.lastInsertRowid);

    // Emit socket event to order room
    const io = req.app.get('io');
    io.to(`order-${order.id}`).emit('chat-message', message);

    res.status(201).json(message);
  } catch (err) {
    console.error('Send message error:', err);
    res.status(500).json({ error: 'Failed to send message' });
  }
});

module.exports = router;
