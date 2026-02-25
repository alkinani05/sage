/* ═══════════════════════════════════════════════════════════════
   SAGE - Database Setup (SQLite with better-sqlite3)
   ═══════════════════════════════════════════════════════════════ */

const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const path = require('path');

const dbPath = path.join(__dirname, 'sage.db');
const db = new Database(dbPath);

// Enable WAL mode for better concurrency
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ─── CREATE TABLES ───
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('customer','craftsman','manager','driver')),
    avatar TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id TEXT UNIQUE NOT NULL,
    product TEXT NOT NULL,
    material TEXT,
    finish TEXT,
    customer_id INTEGER REFERENCES users(id),
    craftsman_id INTEGER REFERENCES users(id),
    driver_id INTEGER,
    stage TEXT NOT NULL CHECK(stage IN ('timber','crafting','finishing','qc','delivery','completed')) DEFAULT 'timber',
    progress INTEGER DEFAULT 0,
    city TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    delivery_date TEXT
  );

  CREATE TABLE IF NOT EXISTS approvals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER REFERENCES orders(id),
    type TEXT NOT NULL CHECK(type IN ('timber','finish','delivery')),
    options TEXT,
    selected_option TEXT,
    status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','timeout')) DEFAULT 'pending',
    deadline TEXT,
    decided_at TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS deliveries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER REFERENCES orders(id),
    driver_id INTEGER REFERENCES users(id),
    status TEXT NOT NULL CHECK(status IN ('assigned','in_transit','delivered')) DEFAULT 'assigned',
    lat REAL,
    lng REAL,
    eta_minutes INTEGER,
    created_at TEXT DEFAULT (datetime('now')),
    delivered_at TEXT
  );

  CREATE TABLE IF NOT EXISTS reviews (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER REFERENCES orders(id),
    customer_id INTEGER REFERENCES users(id),
    rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),
    text TEXT,
    verified INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER REFERENCES orders(id),
    sender_id INTEGER REFERENCES users(id),
    receiver_id INTEGER REFERENCES users(id),
    content TEXT NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('text','voice','image')) DEFAULT 'text',
    read INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS uploads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER REFERENCES orders(id),
    user_id INTEGER REFERENCES users(id),
    filename TEXT NOT NULL,
    original_name TEXT,
    type TEXT NOT NULL CHECK(type IN ('photo','video','voice','note')),
    description TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS activities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    icon TEXT,
    icon_class TEXT,
    title TEXT NOT NULL,
    action TEXT NOT NULL,
    detail TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS dashboard_preferences (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) UNIQUE,
    widgets TEXT,
    layout TEXT
  );
`);

// ─── SEED DATA ───
function seedDatabase() {
  const userCount = db.prepare('SELECT COUNT(*) as count FROM users').get().count;
  if (userCount > 0) return; // Already seeded

  const hashedPassword = bcrypt.hashSync('sage123', 10);

  // ── Users ──
  const insertUser = db.prepare(
    'INSERT INTO users (username, password, full_name, role, avatar) VALUES (?, ?, ?, ?, ?)'
  );

  const usersData = [
    ['admin', hashedPassword, 'محمد السالم', 'manager', null],
    ['craftsman1', hashedPassword, 'يوسف الحرفي', 'craftsman', null],
    ['craftsman2', hashedPassword, 'أبو علي', 'craftsman', null],
    ['customer1', hashedPassword, 'أحمد خالد', 'customer', null],
    ['driver1', hashedPassword, 'سعيد المحمدي', 'driver', null],
  ];

  const insertUsers = db.transaction(() => {
    for (const user of usersData) {
      insertUser.run(...user);
    }
  });
  insertUsers();

  // ── Orders ──
  const insertOrder = db.prepare(
    `INSERT INTO orders (order_id, product, material, finish, customer_id, craftsman_id, driver_id, stage, progress, city, created_at, delivery_date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const ordersData = [
    ['ORD-7823', 'طاولة جوز فاخرة', 'خشب الجوز', 'لامع', 4, 2, null, 'crafting', 45, 'بغداد', '2025-12-01', '2026-03-15'],
    ['ORD-7824', 'كرسي بلوط كلاسيكي', 'خشب البلوط', 'مطفي', 4, 2, null, 'timber', 15, 'البصرة', '2025-12-05', '2026-03-20'],
    ['ORD-7825', 'كرسي صالون فاخر', 'خشب الزان', 'ساتان', 4, 3, null, 'finishing', 70, 'بغداد', '2025-11-20', '2026-03-10'],
    ['ORD-7826', 'مكتب مدير تنفيذي', 'خشب الماهوجني', 'لامع', 4, 2, null, 'qc', 88, 'أربيل', '2025-11-10', '2026-03-01'],
    ['ORD-7827', 'سرير ملكي', 'خشب الجوز', 'مطفي', 4, 3, null, 'crafting', 35, 'النجف', '2025-12-10', '2026-03-25'],
    ['ORD-7828', 'خزانة ملابس', 'خشب الصنوبر', 'لامع', 4, 2, 5, 'delivery', 95, 'البصرة', '2025-10-15', '2026-02-28'],
    ['ORD-7829', 'طاولة طعام عائلية', 'خشب البلوط', 'ساتان', 4, 3, null, 'crafting', 55, 'كربلاء', '2025-11-25', '2026-03-12'],
    ['ORD-7830', 'خزانة أرز فاخرة', 'خشب الأرز', 'ساتان', 4, 2, null, 'finishing', 65, 'بغداد', '2025-11-15', '2026-03-05'],
    ['ORD-7831', 'كومودينو زوج', 'خشب الجوز', 'مطفي', 4, 3, null, 'timber', 10, 'السليمانية', '2025-12-15', '2026-04-01'],
    ['ORD-7832', 'رف كتب جداري', 'خشب الصنوبر', 'لامع', 4, 2, 5, 'delivery', 92, 'كربلاء', '2025-10-20', '2026-02-25'],
    ['ORD-7819', 'مكتب بلوط فاخر', 'خشب البلوط', 'لامع', 4, 2, null, 'completed', 100, 'بغداد', '2025-09-01', '2025-12-15'],
    ['ORD-7820', 'طاولة قهوة دائرية', 'خشب الجوز', 'ساتان', 4, 3, null, 'completed', 100, 'الموصل', '2025-09-15', '2025-12-30'],
  ];

  const insertOrders = db.transaction(() => {
    for (const order of ordersData) {
      insertOrder.run(...order);
    }
  });
  insertOrders();

  // ── Approvals ──
  const insertApproval = db.prepare(
    `INSERT INTO approvals (order_id, type, options, selected_option, status, deadline, decided_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const now = new Date();
  const deadline4h = new Date(now.getTime() + 4 * 60 * 60 * 1000).toISOString();
  const deadline2h = new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString();
  const deadline6h = new Date(now.getTime() + 6 * 60 * 60 * 1000).toISOString();

  const approvalsData = [
    [1, 'timber', JSON.stringify(['جوز أمريكي داكن', 'جوز تركي فاتح', 'جوز إيطالي']), null, 'pending', deadline4h, null, '2026-02-20T10:00:00Z'],
    [3, 'finish', JSON.stringify(['ساتان حريري', 'لامع عالي', 'مطفي طبيعي']), null, 'pending', deadline2h, null, '2026-02-21T09:00:00Z'],
    [5, 'timber', JSON.stringify(['جوز محلي', 'جوز مستورد']), null, 'pending', deadline6h, null, '2026-02-22T08:00:00Z'],
    [7, 'finish', JSON.stringify(['ساتان', 'لامع', 'نصف لامع']), null, 'pending', deadline4h, null, '2026-02-22T14:00:00Z'],
    [8, 'delivery', JSON.stringify(['توصيل صباحي', 'توصيل مسائي', 'توصيل نهاية الأسبوع']), null, 'pending', deadline6h, null, '2026-02-23T11:00:00Z'],
    [11, 'timber', JSON.stringify(['بلوط أبيض', 'بلوط أحمر']), 'بلوط أبيض', 'approved', null, '2025-09-05T10:00:00Z', '2025-09-02T08:00:00Z'],
    [11, 'finish', JSON.stringify(['لامع', 'مطفي']), 'لامع', 'approved', null, '2025-10-01T10:00:00Z', '2025-09-20T08:00:00Z'],
    [12, 'timber', JSON.stringify(['جوز محلي', 'جوز مستورد']), 'جوز مستورد', 'approved', null, '2025-09-20T10:00:00Z', '2025-09-18T08:00:00Z'],
  ];

  const insertApprovals = db.transaction(() => {
    for (const approval of approvalsData) {
      insertApproval.run(...approval);
    }
  });
  insertApprovals();

  // ── Deliveries ──
  const insertDelivery = db.prepare(
    `INSERT INTO deliveries (order_id, driver_id, status, lat, lng, eta_minutes, created_at, delivered_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const deliveriesData = [
    [6, 5, 'in_transit', 33.3152, 44.3661, 35, '2026-02-24T08:00:00Z', null],
    [10, 5, 'assigned', 33.3100, 44.4000, 90, '2026-02-24T10:00:00Z', null],
    [11, 5, 'delivered', 33.3500, 44.3800, 0, '2025-12-10T08:00:00Z', '2025-12-15T14:30:00Z'],
  ];

  const insertDeliveries = db.transaction(() => {
    for (const delivery of deliveriesData) {
      insertDelivery.run(...delivery);
    }
  });
  insertDeliveries();

  // ── Reviews ──
  const insertReview = db.prepare(
    `INSERT INTO reviews (order_id, customer_id, rating, text, verified, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  );

  const reviewsData = [
    [11, 4, 5, 'خدمة ممتازة وشفافية كاملة في كل مرحلة. المكتب وصل بحالة مثالية والجودة تفوق التوقعات.', 1, '2025-12-20T10:00:00Z'],
    [12, 4, 4, 'طاولة القهوة رائعة جداً. التشطيب ممتاز والخامات عالية الجودة. التوصيل تأخر قليلاً لكن النتيجة تستحق الانتظار.', 1, '2026-01-05T14:00:00Z'],
    [11, 4, 5, 'الحرفي يوسف فنان حقيقي. المتابعة المباشرة لعملية الصناعة كانت تجربة فريدة. أنصح الجميع بهذه الخدمة.', 1, '2025-12-22T09:00:00Z'],
    [12, 4, 5, 'أفضل تجربة شراء أثاث مررت بها. الشفافية والتواصل المستمر يجعلانك تشعر بالثقة.', 1, '2026-01-08T11:00:00Z'],
    [11, 4, 4, 'المنتج النهائي ممتاز. كنت أتمنى لو كانت خيارات التشطيب أكثر تنوعاً لكن بشكل عام تجربة رائعة.', 1, '2025-12-25T16:00:00Z'],
    [12, 4, 3, 'الجودة جيدة لكن وقت التسليم كان أطول من المتوقع. التواصل مع الحرفي كان ممتازاً.', 1, '2026-01-12T13:00:00Z'],
  ];

  const insertReviews = db.transaction(() => {
    for (const review of reviewsData) {
      insertReview.run(...review);
    }
  });
  insertReviews();

  // ── Activities ──
  const insertActivity = db.prepare(
    `INSERT INTO activities (icon, icon_class, title, action, detail, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  );

  const activitiesData = [
    ['camera', 'green', 'الحرفي يوسف', 'رفع صورة جديدة', 'طاولة جوز #ORD-7823 - تقدم الصناعة', '2026-02-25T08:00:00Z'],
    ['check', 'gold', 'نورة القحطاني', 'وافقت على اختيار التشطيب', 'خزانة أرز #ORD-7830 - ساتان', '2026-02-25T07:45:00Z'],
    ['video', 'blue', 'أبو علي', 'رفع فيديو تايم لابس', 'مدة الفيديو: 30 ثانية', '2026-02-25T07:30:00Z'],
    ['microphone', 'gold', 'الحرفي يوسف', 'أرسل ملاحظة صوتية', 'شرح تقنية التجميع للعميل', '2026-02-25T07:15:00Z'],
    ['star', 'green', 'عميل جديد', 'أضاف تقييم 5 نجوم', '"خدمة ممتازة وشفافية كاملة"', '2026-02-25T07:00:00Z'],
    ['bell', 'purple', 'النظام', 'تذكير موافقة', 'كرسي صالون #ORD-7825 - ينتظر 45 دقيقة', '2026-02-25T06:45:00Z'],
    ['truck', 'blue', 'تحديث التوصيل', 'اقتراب من الوجهة', 'رف كتب #ORD-7832 - 20 دقيقة متبقية', '2026-02-25T06:30:00Z'],
    ['clipboard-check', 'green', 'فحص الجودة', 'اكتمل بنجاح', 'مكتب بلوط #ORD-7819 - بدون عيوب', '2026-02-25T06:15:00Z'],
    ['tools', 'gold', 'أبو علي', 'بدأ مرحلة التشطيب', 'كرسي صالون #ORD-7825', '2026-02-25T06:00:00Z'],
    ['box', 'blue', 'النظام', 'تم استلام المواد الخام', 'كرسي بلوط #ORD-7824 - خشب البلوط', '2026-02-25T05:45:00Z'],
  ];

  const insertActivities = db.transaction(() => {
    for (const activity of activitiesData) {
      insertActivity.run(...activity);
    }
  });
  insertActivities();

  // ── Messages (sample) ──
  const insertMessage = db.prepare(
    `INSERT INTO messages (order_id, sender_id, receiver_id, content, type, read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );

  const messagesData = [
    [1, 2, 4, 'مرحباً أحمد، بدأت العمل على طاولتك اليوم. الخشب ممتاز!', 'text', 1, '2026-02-20T10:00:00Z'],
    [1, 4, 2, 'شكراً يوسف، متحمس لرؤية النتيجة', 'text', 1, '2026-02-20T10:15:00Z'],
    [1, 2, 4, 'أرسلت لك صورة للتقدم الحالي', 'image', 1, '2026-02-22T14:00:00Z'],
    [1, 2, 4, 'ملاحظة صوتية عن تقنية التجميع', 'voice', 0, '2026-02-24T09:00:00Z'],
    [3, 3, 4, 'مرحباً، الكرسي في مرحلة التشطيب الآن', 'text', 1, '2026-02-23T11:00:00Z'],
    [3, 4, 3, 'ممتاز أبو علي، كم المدة المتبقية تقريباً؟', 'text', 0, '2026-02-23T11:30:00Z'],
  ];

  const insertMessages = db.transaction(() => {
    for (const message of messagesData) {
      insertMessage.run(...message);
    }
  });
  insertMessages();

  console.log('Database seeded successfully.');
}

seedDatabase();

module.exports = db;
