const { describe, it, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');

const BASE_URL = 'http://localhost:3000';
let token = '';
let server;

function request(method, path, body = null, authToken = null) {
    return new Promise((resolve, reject) => {
        const url = new URL(path, BASE_URL);
        const headers = { 'Content-Type': 'application/json' };
        if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

        const options = { method, headers, hostname: url.hostname, port: url.port, path: url.pathname + url.search };
        const req = http.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    resolve({ status: res.statusCode, body: JSON.parse(data) });
                } catch {
                    resolve({ status: res.statusCode, body: data });
                }
            });
        });
        req.on('error', reject);
        if (body) req.write(JSON.stringify(body));
        req.end();
    });
}

// Wait for server to be ready
async function waitForServer(maxRetries = 20) {
    for (let i = 0; i < maxRetries; i++) {
        try {
            await request('GET', '/api/dashboard/stats');
            return true;
        } catch {
            await new Promise(r => setTimeout(r, 500));
        }
    }
    throw new Error('Server did not start');
}

describe('SAGE API Tests', () => {
    before(async () => {
        // Start server
        server = require('child_process').spawn('node', ['server.js'], {
            cwd: '/home/ai/Desktop/sage/github/sage',
            env: { ...process.env, PORT: '3000' },
            stdio: 'pipe'
        });
        server.stderr.on('data', d => {
            const msg = d.toString();
            if (!msg.includes('listening')) console.error(msg);
        });
        await waitForServer();
    });

    after(() => {
        if (server) server.kill();
    });

    describe('Auth', () => {
        it('should login with valid credentials', async () => {
            const res = await request('POST', '/api/auth/login', {
                username: 'admin', password: 'sage123'
            });
            assert.strictEqual(res.status, 200);
            assert.ok(res.body.token);
            assert.ok(res.body.user);
            assert.strictEqual(res.body.user.username, 'admin');
            token = res.body.token;
        });

        it('should reject invalid credentials', async () => {
            const res = await request('POST', '/api/auth/login', {
                username: 'admin', password: 'wrong'
            });
            assert.strictEqual(res.status, 401);
        });

        it('should register a new user', async () => {
            const res = await request('POST', '/api/auth/register', {
                username: `test_${Date.now()}`,
                password: 'test123',
                full_name: 'مستخدم تجريبي',
                role: 'customer'
            });
            assert.strictEqual(res.status, 201);
            assert.ok(res.body.token);
        });

        it('should get current user with token', async () => {
            const res = await request('GET', '/api/auth/me', null, token);
            assert.strictEqual(res.status, 200);
            assert.strictEqual(res.body.username, 'admin');
        });

        it('should reject request without token', async () => {
            const res = await request('GET', '/api/auth/me');
            assert.strictEqual(res.status, 401);
        });
    });

    describe('Orders', () => {
        it('should list all orders', async () => {
            const res = await request('GET', '/api/orders');
            assert.strictEqual(res.status, 200);
            assert.ok(Array.isArray(res.body));
            assert.ok(res.body.length > 0);
        });

        it('should filter orders by stage', async () => {
            const res = await request('GET', '/api/orders?stage=crafting');
            assert.strictEqual(res.status, 200);
            assert.ok(Array.isArray(res.body));
            res.body.forEach(order => {
                assert.strictEqual(order.stage, 'crafting');
            });
        });

        it('should search orders', async () => {
            const res = await request('GET', '/api/orders?search=طاولة');
            assert.strictEqual(res.status, 200);
            assert.ok(Array.isArray(res.body));
        });

        it('should get a single order', async () => {
            const list = await request('GET', '/api/orders');
            if (list.body.length > 0) {
                const id = list.body[0].id;
                const res = await request('GET', `/api/orders/${id}`);
                assert.strictEqual(res.status, 200);
                assert.ok(res.body.order_id);
            }
        });
    });

    describe('Approvals', () => {
        it('should list approvals', async () => {
            const res = await request('GET', '/api/approvals');
            assert.strictEqual(res.status, 200);
            assert.ok(Array.isArray(res.body));
        });

        it('should filter pending approvals', async () => {
            const res = await request('GET', '/api/approvals?status=pending');
            assert.strictEqual(res.status, 200);
            res.body.forEach(a => {
                assert.strictEqual(a.status, 'pending');
            });
        });
    });

    describe('Deliveries', () => {
        it('should list deliveries', async () => {
            const res = await request('GET', '/api/deliveries');
            assert.strictEqual(res.status, 200);
            assert.ok(Array.isArray(res.body));
        });
    });

    describe('Reviews', () => {
        it('should list reviews', async () => {
            const res = await request('GET', '/api/reviews');
            assert.strictEqual(res.status, 200);
            assert.ok(Array.isArray(res.body));
        });

        it('should get review stats', async () => {
            const res = await request('GET', '/api/reviews/stats');
            assert.strictEqual(res.status, 200);
            assert.ok(res.body.average_rating !== undefined);
            assert.ok(res.body.total_reviews !== undefined);
        });

        it('should create a review with auth', async () => {
            const orders = await request('GET', '/api/orders');
            if (orders.body.length > 0) {
                const res = await request('POST', '/api/reviews', {
                    order_id: orders.body[0].id,
                    rating: 5,
                    text: 'تقييم ممتاز للاختبار'
                }, token);
                assert.ok(res.status === 201 || res.status === 200);
            }
        });
    });

    describe('Craftsmen', () => {
        it('should list craftsmen', async () => {
            const res = await request('GET', '/api/craftsmen');
            assert.strictEqual(res.status, 200);
            assert.ok(Array.isArray(res.body));
            assert.ok(res.body.length > 0);
        });
    });

    describe('Dashboard', () => {
        it('should return dashboard stats', async () => {
            const res = await request('GET', '/api/dashboard/stats');
            assert.strictEqual(res.status, 200);
            assert.ok(res.body.total_orders !== undefined);
        });

        it('should return recent activities', async () => {
            const res = await request('GET', '/api/dashboard/activities');
            assert.strictEqual(res.status, 200);
            assert.ok(Array.isArray(res.body));
        });
    });

    describe('Messages', () => {
        it('should get messages for an order with auth', async () => {
            const orders = await request('GET', '/api/orders');
            if (orders.body.length > 0) {
                const res = await request('GET', `/api/messages/order/${orders.body[0].id}`, null, token);
                assert.strictEqual(res.status, 200);
                assert.ok(Array.isArray(res.body));
            }
        });

        it('should send a message with auth', async () => {
            const orders = await request('GET', '/api/orders');
            if (orders.body.length > 0) {
                const craftsmen = await request('GET', '/api/craftsmen');
                const receiverId = craftsmen.body.length > 0 ? craftsmen.body[0].id : 2;
                const res = await request('POST', '/api/messages', {
                    order_id: orders.body[0].id,
                    receiver_id: receiverId,
                    content: 'رسالة اختبارية',
                    type: 'text'
                }, token);
                assert.ok(res.status === 201 || res.status === 200);
            }
        });
    });
});
