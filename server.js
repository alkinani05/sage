/* ═══════════════════════════════════════════════════════════════
   SAGE - Factory to Home Transparency System
   Express Server with Socket.io
   ═══════════════════════════════════════════════════════════════ */

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');
const multer = require('multer');

// Initialize Express
const app = express();
const server = http.createServer(app);

// Initialize Socket.io
const io = new Server(server, {
  cors: {
    origin: process.env.CORS_ORIGIN || '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE']
  }
});

// Make io accessible to routes
app.set('io', io);

// ─── MIDDLEWARE ───
app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Static files
app.use(express.static(path.join(__dirname)));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// ─── MULTER CONFIGURATION ───
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, path.join(__dirname, 'uploads'));
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname);
    cb(null, uniqueSuffix + ext);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB limit
  fileFilter: (req, file, cb) => {
    const allowed = /jpeg|jpg|png|gif|webp|mp4|webm|ogg|mp3|wav|pdf/;
    const ext = allowed.test(path.extname(file.originalname).toLowerCase());
    const mime = allowed.test(file.mimetype);
    if (ext || mime) {
      cb(null, true);
    } else {
      cb(new Error('File type not supported'), false);
    }
  }
});

// Make upload middleware available to routes
app.set('upload', upload);

// ─── DATABASE ───
require('./database');

// ─── ROUTES ───
const authRoutes = require('./routes/auth');
const ordersRoutes = require('./routes/orders');
const approvalsRoutes = require('./routes/approvals');
const deliveriesRoutes = require('./routes/deliveries');
const reviewsRoutes = require('./routes/reviews');
const craftsmenRoutes = require('./routes/craftsmen');
const messagesRoutes = require('./routes/messages');
const uploadsRoutes = require('./routes/uploads');
const dashboardRoutes = require('./routes/dashboard');

app.use('/api/auth', authRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/approvals', approvalsRoutes);
app.use('/api/deliveries', deliveriesRoutes);
app.use('/api/reviews', reviewsRoutes);
app.use('/api/craftsmen', craftsmenRoutes);
app.use('/api/messages', messagesRoutes);
app.use('/api/uploads', uploadsRoutes);
app.use('/api/dashboard', dashboardRoutes);

// ─── SOCKET.IO EVENTS ───
io.on('connection', (socket) => {
  console.log(`Client connected: ${socket.id}`);

  // Join order-specific room
  socket.on('join-order', (orderId) => {
    socket.join(`order-${orderId}`);
    console.log(`${socket.id} joined room order-${orderId}`);
  });

  // Chat message relay
  socket.on('chat-message', (data) => {
    const orderId = data.order_id || data.orderId;
    if (orderId) {
      socket.to(`order-${orderId}`).emit('chat-message', data);
    }
  });

  // Approval update broadcast
  socket.on('approval-update', (data) => {
    io.emit('approval-update', data);
  });

  // Delivery position update broadcast
  socket.on('delivery-update', (data) => {
    io.emit('delivery-update', data);
  });

  // Activity update broadcast to dashboard
  socket.on('activity-update', (data) => {
    io.emit('activity-update', data);
  });

  socket.on('disconnect', () => {
    console.log(`Client disconnected: ${socket.id}`);
  });
});

// ─── ERROR HANDLING ───
app.use((err, req, res, next) => {
  console.error(err.stack);
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: `Upload error: ${err.message}` });
  }
  res.status(500).json({ error: 'Internal server error' });
});

// ─── START SERVER ───
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`SAGE server running on http://localhost:${PORT}`);
});

module.exports = { app, server, io };
