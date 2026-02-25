/* ═══════════════════════════════════════════════════════════════
   SAGE - Factory to Home Transparency System
   Enhanced Interactive Engine v2.0
   All 15 enhancements integrated
   ═══════════════════════════════════════════════════════════════ */

// ─── CONFIGURATION ───
const CONFIG = {
    API_BASE: '/api',
    WS_URL: window.location.origin,
    JWT_KEY: 'sage_token',
    USER_KEY: 'sage_user',
    PREFS_KEY: 'sage_dashboard_prefs'
};

// ─── STATE MANAGEMENT ───
const State = {
    currentUser: null,
    token: null,
    socket: null,
    orders: [],
    craftsmen: [],
    deliveries: [],
    reviews: [],
    approvals: [],
    activities: [],
    messages: {},
    currentPage: 'dashboard',
    searchQuery: '',
    activeFilter: 'all'
};

// ─── API CLIENT ───
const API = {
    async request(endpoint, options = {}) {
        const headers = { 'Content-Type': 'application/json' };
        if (State.token) headers['Authorization'] = `Bearer ${State.token}`;
        try {
            const res = await fetch(`${CONFIG.API_BASE}${endpoint}`, { ...options, headers: { ...headers, ...options.headers } });
            if (res.status === 401) { Auth.logout(); return null; }
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Request failed');
            return data;
        } catch (err) {
            console.warn(`API ${endpoint}:`, err.message);
            return null;
        }
    },
    get(endpoint) { return this.request(endpoint); },
    post(endpoint, body) { return this.request(endpoint, { method: 'POST', body: JSON.stringify(body) }); },
    put(endpoint, body) { return this.request(endpoint, { method: 'PUT', body: JSON.stringify(body) }); },
    async upload(endpoint, formData) {
        const headers = {};
        if (State.token) headers['Authorization'] = `Bearer ${State.token}`;
        try {
            const res = await fetch(`${CONFIG.API_BASE}${endpoint}`, { method: 'POST', headers, body: formData });
            return await res.json();
        } catch (err) { console.warn('Upload error:', err); return null; }
    }
};

// ─── AUTHENTICATION MODULE ───
const Auth = {
    init() {
        State.token = localStorage.getItem(CONFIG.JWT_KEY);
        const userData = localStorage.getItem(CONFIG.USER_KEY);
        if (userData) State.currentUser = JSON.parse(userData);
        this.updateUI();
    },
    async login(username, password) {
        const data = await API.post('/auth/login', { username, password });
        if (data && data.token) {
            State.token = data.token;
            State.currentUser = data.user;
            localStorage.setItem(CONFIG.JWT_KEY, data.token);
            localStorage.setItem(CONFIG.USER_KEY, JSON.stringify(data.user));
            this.updateUI();
            WebSocketClient.connect();
            showToast('مرحباً', `أهلاً ${data.user.full_name}`);
            closeLoginModal();
            await loadAllData();
            return true;
        }
        return false;
    },
    async register(username, password, full_name, role) {
        const data = await API.post('/auth/register', { username, password, full_name, role });
        if (data && data.token) {
            State.token = data.token;
            State.currentUser = data.user;
            localStorage.setItem(CONFIG.JWT_KEY, data.token);
            localStorage.setItem(CONFIG.USER_KEY, JSON.stringify(data.user));
            this.updateUI();
            WebSocketClient.connect();
            showToast('مرحباً', `تم إنشاء حسابك بنجاح`);
            closeLoginModal();
            await loadAllData();
            return true;
        }
        return false;
    },
    logout() {
        State.token = null;
        State.currentUser = null;
        localStorage.removeItem(CONFIG.JWT_KEY);
        localStorage.removeItem(CONFIG.USER_KEY);
        if (State.socket) State.socket.disconnect();
        this.updateUI();
    },
    updateUI() {
        const userMeta = document.querySelector('.user-meta');
        const loginBtn = document.getElementById('loginBtn');
        const logoutBtn = document.getElementById('logoutBtn');
        if (State.currentUser) {
            if (userMeta) {
                userMeta.querySelector('strong').textContent = State.currentUser.full_name;
                const roleMap = { manager: 'مدير', customer: 'عميل', craftsman: 'حرفي', driver: 'سائق' };
                userMeta.querySelector('small').textContent = roleMap[State.currentUser.role] || State.currentUser.role;
            }
            const avatar = document.querySelector('.user-avatar span');
            if (avatar) avatar.textContent = State.currentUser.full_name.charAt(0);
            if (loginBtn) loginBtn.style.display = 'none';
            if (logoutBtn) logoutBtn.style.display = 'block';
        } else {
            if (loginBtn) loginBtn.style.display = 'block';
            if (logoutBtn) logoutBtn.style.display = 'none';
        }
    }
};

// ─── WEBSOCKET CLIENT ───
const WebSocketClient = {
    connect() {
        if (typeof io === 'undefined') return;
        State.socket = io(CONFIG.WS_URL, { auth: { token: State.token } });
        State.socket.on('connect', () => {
            const label = document.querySelector('.live-indicator span:last-child');
            const dot = document.querySelector('.live-dot');
            if (label) label.textContent = 'متصل';
            if (dot) dot.classList.add('connected');
        });
        State.socket.on('disconnect', () => {
            const label = document.querySelector('.live-indicator span:last-child');
            const dot = document.querySelector('.live-dot');
            if (label) label.textContent = 'غير متصل';
            if (dot) dot.classList.remove('connected');
        });
        State.socket.on('new-activity', (activity) => {
            addActivityToFeed(activity);
            PushNotifications.show(activity.title, activity.action);
        });
        State.socket.on('chat-message', (msg) => {
            Chat.receiveMessage(msg);
        });
        State.socket.on('approval-update', (data) => {
            showToast('تحديث الموافقة', data.message);
            loadApprovals();
        });
        State.socket.on('delivery-update', (data) => {
            DeliveryTracker.updatePosition(data);
        });
        State.socket.on('order-update', (data) => {
            showToast('تحديث الطلب', data.message);
            loadOrders();
        });
    }
};

// ─── SEARCH & FILTER MODULE ───
const Search = {
    init() {
        const searchInput = document.querySelector('.search-box input');
        if (!searchInput) return;
        searchInput.setAttribute('aria-label', 'بحث في النظام');
        let debounceTimer;
        searchInput.addEventListener('input', (e) => {
            clearTimeout(debounceTimer);
            debounceTimer = setTimeout(() => {
                State.searchQuery = e.target.value.trim();
                this.applySearch();
            }, 300);
        });
        searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') { e.target.value = ''; State.searchQuery = ''; this.applySearch(); }
        });
    },
    applySearch() {
        const query = State.searchQuery.toLowerCase();
        switch (State.currentPage) {
            case 'orders': this.filterOrders(query); break;
            case 'craftsmen': this.filterCraftsmen(query); break;
            case 'reviews': this.filterReviews(query); break;
            case 'delivery': this.filterDeliveries(query); break;
            default: this.filterGlobal(query);
        }
    },
    filterOrders(query) {
        const rows = document.querySelectorAll('#page-orders .order-row');
        rows.forEach(row => {
            const text = row.textContent.toLowerCase();
            const matchesSearch = !query || text.includes(query);
            const matchesFilter = this.matchesActiveFilter(row);
            row.style.display = (matchesSearch && matchesFilter) ? '' : 'none';
        });
        this.updateResultCount('#page-orders');
    },
    filterCraftsmen(query) {
        const cards = document.querySelectorAll('#page-craftsmen .craftsman-profile-card');
        cards.forEach(card => {
            const text = card.textContent.toLowerCase();
            card.style.display = (!query || text.includes(query)) ? '' : 'none';
        });
    },
    filterReviews(query) {
        const cards = document.querySelectorAll('#page-reviews .review-card');
        cards.forEach(card => {
            const text = card.textContent.toLowerCase();
            card.style.display = (!query || text.includes(query)) ? '' : 'none';
        });
    },
    filterDeliveries(query) {
        const items = document.querySelectorAll('#page-delivery .delivery-item');
        items.forEach(item => {
            const text = item.textContent.toLowerCase();
            item.style.display = (!query || text.includes(query)) ? '' : 'none';
        });
    },
    filterGlobal(query) {
        if (!query) return;
        this.filterOrders(query);
        this.filterCraftsmen(query);
        this.filterReviews(query);
        this.filterDeliveries(query);
    },
    matchesActiveFilter(row) {
        if (State.activeFilter === 'all') return true;
        const statusCell = row.querySelector('.status-pill');
        if (!statusCell) return true;
        const text = statusCell.textContent.trim();
        switch (State.activeFilter) {
            case 'active': return text.includes('نشط') || text.includes('في الطريق');
            case 'pending': return text.includes('معلق') || text.includes('بانتظار');
            case 'completed': return text.includes('مكتمل');
            default: return true;
        }
    },
    updateResultCount(pageSelector) {
        const page = document.querySelector(pageSelector);
        if (!page) return;
        const visible = page.querySelectorAll('.order-row:not([style*="display: none"])').length;
        const total = page.querySelectorAll('.order-row').length;
        let counter = page.querySelector('.search-result-count');
        if (!counter) {
            counter = document.createElement('span');
            counter.className = 'search-result-count';
            const header = page.querySelector('.page-header');
            if (header) header.appendChild(counter);
        }
        counter.textContent = State.searchQuery ? `${visible} من ${total} نتيجة` : '';
    }
};

// ─── FILTER SYSTEM ───
const Filters = {
    init() {
        document.querySelectorAll('.filter-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const parent = btn.parentElement;
                parent.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                const text = btn.textContent.trim();
                if (text.includes('الكل')) State.activeFilter = 'all';
                else if (text.includes('نشط')) State.activeFilter = 'active';
                else if (text.includes('معلق')) State.activeFilter = 'pending';
                else if (text.includes('مكتمل')) State.activeFilter = 'completed';
                Search.applySearch();
            });
        });
    }
};

// ─── APPROVAL WORKFLOW ENGINE ───
const ApprovalWorkflow = {
    init() {
        document.addEventListener('click', (e) => {
            const option = e.target.closest('.wood-option, .finish-option');
            if (!option) return;
            const card = option.closest('.approval-card');
            if (!card || card.classList.contains('done')) return;
            const siblings = option.parentElement.querySelectorAll('.wood-option, .finish-option');
            siblings.forEach(s => s.classList.remove('selected'));
            option.classList.add('selected');
            this.showDecisionButtons(card, option);
        });
    },
    showDecisionButtons(card, selectedOption) {
        let actions = card.querySelector('.approval-actions');
        if (!actions) {
            actions = document.createElement('div');
            actions.className = 'approval-actions';
            actions.innerHTML = `
                <button class="btn-approve" aria-label="موافقة"><i class="fas fa-check"></i> موافقة</button>
                <button class="btn-reject" aria-label="رفض"><i class="fas fa-times"></i> رفض</button>
            `;
            card.appendChild(actions);
            actions.querySelector('.btn-approve').addEventListener('click', () => this.decide(card, 'approved', selectedOption));
            actions.querySelector('.btn-reject').addEventListener('click', () => this.decide(card, 'rejected', selectedOption));
        }
        requestAnimationFrame(() => actions.classList.add('show'));
    },
    async decide(card, decision, selectedOption) {
        const orderText = card.querySelector('.approval-order h4')?.textContent || '';
        const optionText = selectedOption?.querySelector('span')?.textContent || '';
        const approvalId = card.dataset.approvalId;
        if (approvalId) {
            await API.put(`/approvals/${approvalId}/decide`, { decision, selected_option: optionText });
        }
        if (State.socket) {
            State.socket.emit('approval-update', { order: orderText, decision, option: optionText });
        }
        const statusBar = card.querySelector('.approval-status-bar');
        const actions = card.querySelector('.approval-actions');
        if (decision === 'approved') {
            card.classList.add('done');
            statusBar.className = 'approval-status-bar approved';
            statusBar.innerHTML = `<i class="fas fa-check"></i> تمت الموافقة - ${optionText}`;
            showToast('تمت الموافقة', `تم اختيار: ${optionText}`);
        } else {
            statusBar.className = 'approval-status-bar rejected';
            statusBar.innerHTML = `<i class="fas fa-times"></i> تم الرفض - سيتم تقديم بدائل`;
            showToast('تم الرفض', 'سيتم تقديم خيارات بديلة');
        }
        if (actions) actions.remove();
        PushNotifications.show('تحديث الموافقة', `${orderText}: ${decision === 'approved' ? 'تمت الموافقة' : 'تم الرفض'}`);
    }
};

// ─── CHAT MODULE ───
const Chat = {
    isOpen: false,
    currentOrderId: null,
    init() {
        const chatToggle = document.getElementById('chatToggle');
        if (chatToggle) {
            chatToggle.addEventListener('click', () => this.toggle());
        }
    },
    toggle() {
        this.isOpen = !this.isOpen;
        const panel = document.getElementById('chatPanel');
        if (panel) panel.classList.toggle('open', this.isOpen);
    },
    async openForOrder(orderId) {
        this.currentOrderId = orderId;
        this.isOpen = true;
        const panel = document.getElementById('chatPanel');
        if (panel) {
            panel.classList.add('open');
            const messagesContainer = panel.querySelector('.chat-messages');
            messagesContainer.innerHTML = '<div class="chat-loading"><i class="fas fa-spinner fa-spin"></i></div>';
            const data = await API.get(`/messages/order/${orderId}`);
            if (data) {
                State.messages[orderId] = data;
                this.renderMessages(orderId);
            }
        }
        if (State.socket) State.socket.emit('join-order', orderId);
    },
    renderMessages(orderId) {
        const panel = document.getElementById('chatPanel');
        if (!panel) return;
        const container = panel.querySelector('.chat-messages');
        const msgs = State.messages[orderId] || [];
        if (msgs.length === 0) {
            container.innerHTML = '<div class="chat-empty"><i class="fas fa-comments"></i><p>لا توجد رسائل بعد</p></div>';
            return;
        }
        container.innerHTML = msgs.map(m => `
            <div class="chat-msg ${m.sender_id === State.currentUser?.id ? 'sent' : 'received'}">
                <div class="chat-msg-content">${this.escapeHtml(m.content)}</div>
                <div class="chat-msg-time">${new Date(m.created_at).toLocaleTimeString('ar-IQ', { hour: '2-digit', minute: '2-digit' })}</div>
            </div>
        `).join('');
        container.scrollTop = container.scrollHeight;
    },
    async sendMessage() {
        const input = document.getElementById('chatInput');
        if (!input || !input.value.trim() || !this.currentOrderId) return;
        const content = input.value.trim();
        input.value = '';
        // Determine receiver: if user is customer, send to craftsman (id 2); otherwise send to customer (id 4)
        const receiverId = State.currentUser?.role === 'customer' ? 2 : 4;
        const msg = { order_id: this.currentOrderId, receiver_id: receiverId, content, type: 'text' };
        if (State.socket) State.socket.emit('chat-message', msg);
        await API.post('/messages', msg);
        if (!State.messages[this.currentOrderId]) State.messages[this.currentOrderId] = [];
        State.messages[this.currentOrderId].push({
            ...msg, sender_id: State.currentUser?.id, created_at: new Date().toISOString()
        });
        this.renderMessages(this.currentOrderId);
    },
    receiveMessage(msg) {
        if (!State.messages[msg.order_id]) State.messages[msg.order_id] = [];
        State.messages[msg.order_id].push(msg);
        if (this.currentOrderId === msg.order_id) this.renderMessages(msg.order_id);
        showToast('رسالة جديدة', msg.content.substring(0, 50));
        PushNotifications.show('رسالة جديدة', msg.content.substring(0, 100));
    },
    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
};

// ─── EXPORT MODULE ───
const ExportManager = {
    exportOrdersCSV() {
        try {
            const rows = document.querySelectorAll('#page-orders .order-row');
            if (!rows.length) { showToast('لا توجد طلبات للتصدير', 'warning'); return; }
            let csv = '\uFEFF'; // BOM for Arabic
            csv += 'رقم الطلب,المنتج,العميل,المدينة,المرحلة,الحالة,التقدم,الموعد المتوقع\n';
            rows.forEach(row => {
                if (row.style.display === 'none') return;
                const cells = row.querySelectorAll('td');
                const values = Array.from(cells).map(cell => {
                    let text = cell.textContent.trim().replace(/,/g, '،');
                    return `"${text}"`;
                });
                csv += values.join(',') + '\n';
            });
            this.downloadFile(csv, 'sage-orders.csv', 'text/csv;charset=utf-8');
        } catch (err) { console.error('Export orders CSV error:', err); showToast('فشل في تصدير الطلبات', 'error'); }
    },
    exportDeliveriesCSV() {
        try {
            const items = document.querySelectorAll('#page-delivery .delivery-item');
            if (!items.length) { showToast('لا توجد شحنات للتصدير', 'warning'); return; }
            let csv = '\uFEFF';
            csv += 'الطلب,العميل,الحالة,التفاصيل\n';
            items.forEach(item => {
                const strong = item.querySelector('strong')?.textContent || '';
                const span = item.querySelector('span')?.textContent || '';
                const status = item.querySelector('.delivery-status')?.className || '';
                let statusText = 'غير محدد';
                if (status.includes('in-transit')) statusText = 'في الطريق';
                else if (status.includes('assigned')) statusText = 'مجدول';
                else if (status.includes('delivered')) statusText = 'تم التسليم';
                const small = item.querySelector('small')?.textContent || '';
                csv += `"${strong}","${span}","${statusText}","${small}"\n`;
            });
            this.downloadFile(csv, 'sage-deliveries.csv', 'text/csv;charset=utf-8');
        } catch (err) { console.error('Export deliveries CSV error:', err); showToast('فشل في تصدير الشحنات', 'error'); }
    },
    exportReviewsCSV() {
        try {
            const cards = document.querySelectorAll('#page-reviews .review-card');
            if (!cards.length) { showToast('لا توجد مراجعات للتصدير', 'warning'); return; }
            let csv = '\uFEFF';
            csv += 'المراجع,المدينة,التقييم,المراجعة\n';
            cards.forEach(card => {
                const name = card.querySelector('.reviewer-info strong')?.textContent || '';
                const city = card.querySelector('.reviewer-info span')?.textContent || '';
                const stars = card.querySelectorAll('.review-rating .fa-star').length;
                const halfStars = card.querySelectorAll('.review-rating .fa-star-half-alt').length;
                const rating = stars + (halfStars * 0.5);
                const text = card.querySelector('.review-text')?.textContent?.trim() || '';
                csv += `"${name}","${city}","${rating}","${text}"\n`;
            });
            this.downloadFile(csv, 'sage-reviews.csv', 'text/csv;charset=utf-8');
        } catch (err) { console.error('Export reviews CSV error:', err); showToast('فشل في تصدير المراجعات', 'error'); }
    },
    exportPDF(title, contentSelector) {
        try {
        const content = document.querySelector(contentSelector);
        if (!content) { showToast('لا يوجد محتوى للتصدير', 'warning'); return; }
        const printWindow = window.open('', '_blank');
        printWindow.document.write(`
            <!DOCTYPE html>
            <html dir="rtl" lang="ar">
            <head>
                <meta charset="UTF-8">
                <title>SAGE - ${title}</title>
                <link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@300;400;500;700&display=swap" rel="stylesheet">
                <style>
                    body { font-family: 'Tajawal', sans-serif; direction: rtl; padding: 40px; color: #333; }
                    h1 { color: #22C55E; border-bottom: 2px solid #22C55E; padding-bottom: 10px; }
                    table { width: 100%; border-collapse: collapse; margin: 20px 0; }
                    th, td { border: 1px solid #ddd; padding: 10px; text-align: right; }
                    th { background: #f5f5f5; font-weight: 700; }
                    .footer { margin-top: 40px; color: #999; font-size: 12px; text-align: center; }
                    @media print { body { padding: 20px; } }
                </style>
            </head>
            <body>
                <h1>SAGE - ${title}</h1>
                <p>تاريخ التقرير: ${new Date().toLocaleDateString('ar-IQ')}</p>
                ${this.extractPrintableContent(content)}
                <div class="footer">تم إنشاء هذا التقرير بواسطة نظام SAGE</div>
            </body>
            </html>
        `);
        printWindow.document.close();
        setTimeout(() => printWindow.print(), 500);
        } catch (err) { console.error('Export PDF error:', err); showToast('فشل في تصدير PDF', 'error'); }
    },
    extractPrintableContent(element) {
        const tables = element.querySelectorAll('table');
        if (tables.length > 0) return tables[0].outerHTML;
        const cards = element.querySelectorAll('.review-card, .delivery-item, .craftsman-profile-card');
        if (cards.length > 0) {
            let html = '<div>';
            cards.forEach(card => { html += `<div style="margin:15px 0;padding:15px;border:1px solid #ddd;border-radius:8px;">${card.innerHTML}</div>`; });
            html += '</div>';
            return html;
        }
        return element.innerHTML;
    },
    downloadFile(content, filename, type) {
        const blob = new Blob([content], { type });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
    }
};

// ─── DELIVERY TRACKER (Leaflet) ───
const DeliveryTracker = {
    map: null,
    driverMarker: null,
    destinationMarker: null,
    factoryMarker: null,
    routeLine: null,

    init() {
        const mapContainer = document.getElementById('leafletMap');
        if (!mapContainer || typeof L === 'undefined') return;
        // Baghdad coordinates
        this.map = L.map('leafletMap', { zoomControl: false, attributionControl: false }).setView([33.3152, 44.3661], 12);
        L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
            maxZoom: 19
        }).addTo(this.map);
        L.control.zoom({ position: 'topleft' }).addTo(this.map);
        const factoryIcon = L.divIcon({ className: 'custom-marker factory-marker', html: '<i class="fas fa-industry"></i>', iconSize: [36, 36] });
        const driverIcon = L.divIcon({ className: 'custom-marker driver-marker', html: '<i class="fas fa-truck"></i>', iconSize: [36, 36] });
        const destIcon = L.divIcon({ className: 'custom-marker dest-marker', html: '<i class="fas fa-home"></i>', iconSize: [36, 36] });
        const factoryPos = [33.3400, 44.3200]; // Factory in west Baghdad
        const driverPos = [33.3300, 44.3400]; // Driver on the road
        const destPos = [33.3152, 44.3661];   // Destination in central Baghdad
        this.factoryMarker = L.marker(factoryPos, { icon: factoryIcon }).addTo(this.map).bindPopup('المصنع');
        this.driverMarker = L.marker(driverPos, { icon: driverIcon }).addTo(this.map).bindPopup('السائق خالد');
        this.destinationMarker = L.marker(destPos, { icon: destIcon }).addTo(this.map).bindPopup('وجهة التسليم');
        this.routeLine = L.polyline([factoryPos, driverPos, destPos], { color: '#22C55E', weight: 3, dashArray: '10 5' }).addTo(this.map);
        this.map.fitBounds(this.routeLine.getBounds(), { padding: [40, 40] });
        this.simulateMovement();
    },
    simulateMovement() {
        if (this._moveInterval) clearInterval(this._moveInterval);
        const positions = [
            [33.3300, 44.3400], [33.3280, 44.3430], [33.3260, 44.3470],
            [33.3240, 44.3500], [33.3220, 44.3540], [33.3200, 44.3580],
            [33.3180, 44.3610], [33.3165, 44.3640], [33.3155, 44.3660]
        ];
        let step = 0;
        this._moveInterval = setInterval(() => {
            step = (step + 1) % positions.length;
            if (this.driverMarker) {
                this.driverMarker.setLatLng(positions[step]);
                const eta = Math.max(5, 35 - step * 4);
                const etaEl = document.querySelector('.eta-time');
                if (etaEl) etaEl.textContent = eta;
            }
        }, 3000);
    },
    updatePosition(data) {
        if (this.driverMarker && data.lat && data.lng) {
            this.driverMarker.setLatLng([data.lat, data.lng]);
        }
    }
};

// ─── FILE UPLOAD MODULE ───
const FileUpload = {
    init() {
        const fileInput = document.getElementById('fileUploadInput');
        if (fileInput) {
            fileInput.addEventListener('change', (e) => this.handleFile(e.target.files[0]));
        }
    },
    async handleFile(file) {
        if (!file) return;
        const formData = new FormData();
        formData.append('file', file);
        // Use the active workshop order or fallback
        const activeOrder = document.querySelector('.workshop-order.active-order h4');
        const orderId = activeOrder ? activeOrder.textContent.match(/#(ORD-\d+)/)?.[1] || 'ORD-7823' : 'ORD-7823';
        formData.append('order_id', orderId);
        formData.append('type', this.detectType(file));
        const progressBar = document.querySelector('.upload-progress-fill');
        if (progressBar) {
            progressBar.parentElement.style.display = 'block';
            this.animateProgress(progressBar);
        }
        const result = await API.upload('/uploads', formData);
        if (result) {
            showToast('تم الرفع', 'تم رفع الملف بنجاح');
            if (State.socket) State.socket.emit('activity-update', {
                icon: 'camera', iconClass: 'green', title: State.currentUser?.full_name || 'حرفي',
                action: 'رفع ملف جديد', detail: file.name
            });
        }
        if (progressBar) setTimeout(() => { progressBar.parentElement.style.display = 'none'; progressBar.style.width = '0%'; }, 1000);
    },
    detectType(file) {
        if (file.type.startsWith('image/')) return 'photo';
        if (file.type.startsWith('video/')) return 'video';
        if (file.type.startsWith('audio/')) return 'voice';
        return 'note';
    },
    animateProgress(bar) {
        let width = 0;
        const interval = setInterval(() => {
            width += Math.random() * 15;
            if (width >= 100) { width = 100; clearInterval(interval); }
            bar.style.width = width + '%';
        }, 200);
    }
};

// ─── DASHBOARD CUSTOMIZATION ───
const DashboardCustomizer = {
    widgets: ['kpi-grid', 'orders-timeline-card', 'activity-feed-card', 'approval-gates-card', 'performance-chart-card', 'workshop-status-card'],
    preferences: null,

    init() {
        this.loadPreferences();
        const customizeBtn = document.getElementById('customizeDashboard');
        if (customizeBtn) {
            customizeBtn.addEventListener('click', () => this.openCustomizer());
        }
    },
    loadPreferences() {
        const saved = localStorage.getItem(CONFIG.PREFS_KEY);
        this.preferences = saved ? JSON.parse(saved) : { visible: this.widgets, order: this.widgets };
        this.applyPreferences();
    },
    applyPreferences() {
        if (!this.preferences) return;
        const dashboard = document.querySelector('#page-dashboard .dashboard-grid');
        if (!dashboard) return;
        const kpiGrid = document.querySelector('#page-dashboard .kpi-grid');
        if (kpiGrid) kpiGrid.style.display = this.preferences.visible.includes('kpi-grid') ? '' : 'none';
        const cards = dashboard.querySelectorAll('.card');
        cards.forEach((card, i) => {
            const widgetId = this.widgets[i + 1];
            if (widgetId) card.style.display = this.preferences.visible.includes(widgetId) ? '' : 'none';
        });
    },
    openCustomizer() {
        const modal = document.createElement('div');
        modal.className = 'modal-overlay';
        modal.id = 'customizerModal';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-label', 'تخصيص لوحة التحكم');
        const widgetNames = {
            'kpi-grid': 'بطاقات KPI',
            'orders-timeline-card': 'الطلبات النشطة',
            'activity-feed-card': 'النشاط المباشر',
            'approval-gates-card': 'بوابات الموافقة',
            'performance-chart-card': 'أداء الشهر',
            'workshop-status-card': 'حالة الورشة'
        };
        modal.innerHTML = `
            <div class="modal-content glass">
                <div class="modal-header">
                    <h3><i class="fas fa-cog"></i> تخصيص لوحة التحكم</h3>
                    <button class="modal-close" onclick="document.getElementById('customizerModal').remove()" aria-label="إغلاق"><i class="fas fa-times"></i></button>
                </div>
                <div class="modal-body">
                    <p>اختر العناصر التي تريد عرضها:</p>
                    <div class="widget-toggles">
                        ${this.widgets.map(w => `
                            <label class="widget-toggle">
                                <input type="checkbox" value="${w}" ${this.preferences.visible.includes(w) ? 'checked' : ''}>
                                <span>${widgetNames[w] || w}</span>
                            </label>
                        `).join('')}
                    </div>
                </div>
                <div class="modal-footer">
                    <button class="btn-gradient" id="saveCustomization"><i class="fas fa-save"></i> حفظ</button>
                    <button class="btn-glass" onclick="document.getElementById('customizerModal').remove()">إلغاء</button>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
        document.getElementById('saveCustomization').addEventListener('click', () => {
            const checks = modal.querySelectorAll('input[type="checkbox"]');
            this.preferences.visible = Array.from(checks).filter(c => c.checked).map(c => c.value);
            localStorage.setItem(CONFIG.PREFS_KEY, JSON.stringify(this.preferences));
            this.applyPreferences();
            modal.remove();
            showToast('تم الحفظ', 'تم حفظ إعدادات لوحة التحكم');
        });
    }
};

// ─── PUSH NOTIFICATIONS ───
const PushNotifications = {
    async init() {
        if (!('Notification' in window)) return;
        if (Notification.permission === 'default') {
            const btn = document.getElementById('enableNotifBtn');
            if (btn) {
                btn.style.display = 'inline-flex';
                btn.addEventListener('click', () => this.requestPermission());
            }
        }
        if ('serviceWorker' in navigator) {
            try {
                const reg = await navigator.serviceWorker.register('/sw.js');
                console.log('SW registered:', reg.scope);
            } catch (err) {
                console.warn('SW registration failed:', err);
            }
        }
    },
    async requestPermission() {
        const permission = await Notification.requestPermission();
        if (permission === 'granted') {
            showToast('الإشعارات', 'تم تفعيل الإشعارات بنجاح');
            const btn = document.getElementById('enableNotifBtn');
            if (btn) btn.style.display = 'none';
        }
    },
    show(title, body) {
        if (Notification.permission !== 'granted') return;
        if (document.hasFocus()) return;
        new Notification(title, { body, icon: '/icons/icon.svg', dir: 'rtl', lang: 'ar', badge: '/icons/icon.svg' });
    }
};

// ─── ACCESSIBILITY MODULE ───
const A11y = {
    init() {
        this.addSkipLink();
        this.addAriaLabels();
        this.addKeyboardNav();
        this.addFocusIndicators();
        this.addLiveRegions();
    },
    addSkipLink() {
        const skip = document.createElement('a');
        skip.href = '#main-content';
        skip.className = 'skip-link';
        skip.textContent = 'تخطي إلى المحتوى الرئيسي';
        document.body.insertBefore(skip, document.body.firstChild);
    },
    addAriaLabels() {
        const sidebar = document.getElementById('sidebar');
        if (sidebar) { sidebar.setAttribute('role', 'navigation'); sidebar.setAttribute('aria-label', 'التنقل الرئيسي'); }
        const main = document.querySelector('.main-content');
        if (main) { main.setAttribute('role', 'main'); main.id = 'main-content'; }
        document.querySelectorAll('.nav-item').forEach(item => {
            item.setAttribute('role', 'link');
            const text = item.querySelector('span')?.textContent;
            if (text) item.setAttribute('aria-label', text);
        });
        document.querySelectorAll('.kpi-card').forEach(card => {
            const label = card.querySelector('.kpi-label')?.textContent || '';
            const value = card.querySelector('.kpi-value')?.textContent || '';
            card.setAttribute('role', 'status');
            card.setAttribute('aria-label', `${label}: ${value}`);
        });
        document.querySelectorAll('button:not([aria-label])').forEach(btn => {
            if (!btn.textContent.trim() && btn.querySelector('i')) {
                const icon = btn.querySelector('i');
                const classes = icon.className;
                if (classes.includes('fa-bell')) btn.setAttribute('aria-label', 'الإشعارات');
                else if (classes.includes('fa-bars')) btn.setAttribute('aria-label', 'القائمة');
                else if (classes.includes('fa-search')) btn.setAttribute('aria-label', 'بحث');
                else if (classes.includes('fa-cog') || classes.includes('fa-ellipsis')) btn.setAttribute('aria-label', 'الإعدادات');
                else if (classes.includes('fa-times')) btn.setAttribute('aria-label', 'إغلاق');
            }
        });
        document.querySelectorAll('table').forEach(table => {
            table.setAttribute('role', 'table');
            const caption = table.querySelector('caption');
            if (!caption) {
                const c = document.createElement('caption');
                c.className = 'sr-only';
                c.textContent = 'جدول الطلبات';
                table.prepend(c);
            }
        });
        document.querySelectorAll('.progress-bar, .progress-fill').forEach(bar => {
            bar.setAttribute('role', 'progressbar');
            const width = bar.style.width;
            if (width) {
                bar.setAttribute('aria-valuenow', parseInt(width));
                bar.setAttribute('aria-valuemin', '0');
                bar.setAttribute('aria-valuemax', '100');
            }
        });
    },
    addKeyboardNav() {
        document.querySelectorAll('.nav-item').forEach(item => {
            item.setAttribute('tabindex', '0');
            item.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); item.click(); }
            });
        });
        document.querySelectorAll('.filter-btn, .chart-tab, .type-btn, .tab-btn').forEach(btn => {
            btn.setAttribute('tabindex', '0');
            btn.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); btn.click(); }
            });
        });
        document.querySelectorAll('.order-row').forEach(row => {
            row.setAttribute('tabindex', '0');
            row.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') row.click();
            });
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                document.querySelectorAll('.modal-overlay').forEach(m => m.remove());
                document.getElementById('notifPanel')?.classList.remove('open');
                document.getElementById('chatPanel')?.classList.remove('open');
            }
        });
    },
    addFocusIndicators() {
        const style = document.createElement('style');
        style.textContent = `
            *:focus-visible { outline: 2px solid var(--sage) !important; outline-offset: 2px; }
            .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; }
            .skip-link { position: absolute; top: -40px; right: 0; background: var(--sage); color: #fff; padding: 8px 16px; z-index: 10000; transition: top 0.3s; border-radius: 0 0 8px 8px; }
            .skip-link:focus { top: 0; }
        `;
        document.head.appendChild(style);
    },
    addLiveRegions() {
        const toastEl = document.getElementById('toast');
        if (toastEl) { toastEl.setAttribute('role', 'alert'); toastEl.setAttribute('aria-live', 'polite'); }
        const feed = document.getElementById('activityFeed');
        if (feed) { feed.setAttribute('aria-live', 'polite'); feed.setAttribute('aria-label', 'النشاط المباشر'); }
    }
};

// ─── PERFORMANCE OPTIMIZATION ───
const PerfOptimizer = {
    init() {
        this.lazyLoadSections();
        this.optimizeParticlesForMobile();
        this.addLoadingStates();
    },
    lazyLoadSections() {
        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('loaded');
                    const lazyElements = entry.target.querySelectorAll('[data-src]');
                    lazyElements.forEach(el => {
                        el.src = el.dataset.src;
                        el.removeAttribute('data-src');
                    });
                    observer.unobserve(entry.target);
                }
            });
        }, { rootMargin: '100px' });
        document.querySelectorAll('.card, .page').forEach(el => observer.observe(el));
    },
    optimizeParticlesForMobile() {
        if (window.innerWidth < 768) {
            const canvas = document.getElementById('particleCanvas');
            if (canvas) canvas.style.display = 'none';
        }
    },
    addLoadingStates() {
        document.querySelectorAll('.card').forEach(card => {
            if (!card.querySelector('.card-loader')) {
                const loader = document.createElement('div');
                loader.className = 'card-loader';
                loader.innerHTML = '<div class="loader-shimmer"></div>';
                loader.style.display = 'none';
                card.appendChild(loader);
            }
        });
    }
};

// ─── INITIALIZATION ───
document.addEventListener('DOMContentLoaded', () => {
    initParticles();
    initNavigation();
    initDate();
    initKPICounters();
    initChart();
    initNotifications();
    initMobileMenu();
    initScrollAnimations();
    initTabletClock();
    startLiveSimulation();

    // Enhanced modules
    Auth.init();
    Search.init();
    Filters.init();
    ApprovalWorkflow.init();
    Chat.init();
    FileUpload.init();
    DashboardCustomizer.init();
    PushNotifications.init();
    A11y.init();
    PerfOptimizer.init();

    // Connect WebSocket if logged in
    if (State.token) {
        WebSocketClient.connect();
        loadAllData();
    }

    // Initialize Leaflet map when delivery page is shown
    const deliveryObserver = new MutationObserver(() => {
        const deliveryPage = document.getElementById('page-delivery');
        if (deliveryPage && deliveryPage.classList.contains('active') && !DeliveryTracker.map) {
            setTimeout(() => DeliveryTracker.init(), 100);
        }
    });
    const mainContent = document.querySelector('.main-content');
    if (mainContent) deliveryObserver.observe(mainContent, { subtree: true, attributes: true, attributeFilter: ['class'] });
});

// ─── DATA LOADING ───
async function loadAllData() {
    await Promise.all([loadOrders(), loadApprovals(), loadActivities()]);
}

async function loadActivities() {
    const data = await API.get('/dashboard/activities');
    if (data && data.length > 0) {
        State.activities = data;
        const feed = document.getElementById('activityFeed');
        if (feed) {
            feed.innerHTML = '';
            data.slice(0, 8).forEach(a => {
                const item = document.createElement('div');
                item.className = 'activity-item';
                item.innerHTML = `
                    <div class="activity-icon ${a.icon_class}"><i class="fas fa-${a.icon}"></i></div>
                    <div class="activity-content">
                        <strong>${a.title}</strong> ${a.action}
                        <small>${a.detail || ''}</small>
                        <span class="activity-time">${timeAgo(a.created_at)}</span>
                    </div>
                `;
                feed.appendChild(item);
            });
        }
    }
}

function timeAgo(dateStr) {
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'الآن';
    if (mins < 60) return `منذ ${mins} دقيقة`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `منذ ${hours} ساعة`;
    return `منذ ${Math.floor(hours / 24)} يوم`;
}

async function loadOrders() {
    const data = await API.get('/orders');
    if (data) State.orders = data;
}

async function loadApprovals() {
    const data = await API.get('/approvals');
    if (data) State.approvals = data;
}

// ─── PARTICLE BACKGROUND ───
function initParticles() {
    const canvas = document.getElementById('particleCanvas');
    if (!canvas) return;
    if (window.innerWidth < 768) return; // Skip on mobile
    const ctx = canvas.getContext('2d');
    let particles = [];

    function resize() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
    }
    resize();
    window.addEventListener('resize', resize);

    class Particle {
        constructor() { this.reset(); }
        reset() {
            this.x = Math.random() * canvas.width;
            this.y = Math.random() * canvas.height;
            this.size = Math.random() * 2 + 0.5;
            this.speedX = (Math.random() - 0.5) * 0.3;
            this.speedY = (Math.random() - 0.5) * 0.3;
            this.opacity = Math.random() * 0.3 + 0.05;
            this.hue = Math.random() > 0.5 ? 140 : 45;
        }
        update() {
            this.x += this.speedX;
            this.y += this.speedY;
            if (this.x < 0 || this.x > canvas.width || this.y < 0 || this.y > canvas.height) this.reset();
        }
        draw() {
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
            ctx.fillStyle = `hsla(${this.hue}, 60%, 50%, ${this.opacity})`;
            ctx.fill();
        }
    }

    const count = Math.min(60, Math.floor((canvas.width * canvas.height) / 20000));
    for (let i = 0; i < count; i++) particles.push(new Particle());

    function animate() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        particles.forEach(p => { p.update(); p.draw(); });
        for (let i = 0; i < particles.length; i++) {
            for (let j = i + 1; j < particles.length; j++) {
                const dx = particles[i].x - particles[j].x;
                const dy = particles[i].y - particles[j].y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist < 120) {
                    ctx.beginPath();
                    ctx.moveTo(particles[i].x, particles[i].y);
                    ctx.lineTo(particles[j].x, particles[j].y);
                    ctx.strokeStyle = `rgba(34,197,94,${0.03 * (1 - dist / 120)})`;
                    ctx.lineWidth = 0.5;
                    ctx.stroke();
                }
            }
        }
        requestAnimationFrame(animate);
    }
    animate();
}

// ─── NAVIGATION ───
function initNavigation() {
    const navItems = document.querySelectorAll('.nav-item');
    const pageTitle = document.getElementById('pageTitle');

    const pageTitles = {
        'dashboard': 'لوحة التحكم', 'orders': 'الطلبات', 'customer-journey': 'رحلة العميل',
        'workshop': 'الورشة', 'approvals': 'بوابات الموافقة', 'delivery': 'التوصيل',
        'reviews': 'التقييمات', 'craftsmen': 'الحرفيون'
    };

    navItems.forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            const page = item.dataset.page;
            State.currentPage = page;

            navItems.forEach(n => n.classList.remove('active'));
            item.classList.add('active');

            const currentPage = document.querySelector('.page.active');
            if (currentPage) {
                currentPage.style.opacity = '0';
                currentPage.style.transform = 'translateY(20px)';
                setTimeout(() => {
                    currentPage.classList.remove('active');
                    currentPage.style.opacity = '';
                    currentPage.style.transform = '';
                    const targetPage = document.getElementById(`page-${page}`);
                    if (targetPage) {
                        targetPage.classList.add('active');
                        initScrollAnimations();
                        if (page === 'delivery' && !DeliveryTracker.map) {
                            setTimeout(() => DeliveryTracker.init(), 200);
                        }
                    }
                }, 200);
            }

            pageTitle.textContent = pageTitles[page] || '';
            document.getElementById('sidebar').classList.remove('open');
            // Reset search when changing pages
            const searchInput = document.querySelector('.search-box input');
            if (searchInput) { searchInput.value = ''; State.searchQuery = ''; }
        });
    });
}

// ─── DATE ───
function initDate() {
    const dateEl = document.getElementById('dateDisplay');
    if (!dateEl) return;
    const now = new Date();
    const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
    dateEl.textContent = now.toLocaleDateString('ar-IQ', options);
}

// ─── KPI COUNTER ANIMATION ───
function initKPICounters() {
    const counters = document.querySelectorAll('.kpi-value');
    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) { animateCounter(entry.target); observer.unobserve(entry.target); }
        });
    }, { threshold: 0.5 });
    counters.forEach(counter => observer.observe(counter));
}

function animateCounter(el) {
    const target = parseInt(el.dataset.target);
    const suffix = el.dataset.suffix || '';
    const duration = 2000;
    const startTime = performance.now();
    function update(currentTime) {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 4);
        const current = Math.round(target * eased);
        el.textContent = current.toLocaleString('ar-IQ') + suffix;
        if (progress < 1) requestAnimationFrame(update);
    }
    requestAnimationFrame(update);
}

// ─── CHART ───
function initChart() {
    const ctx = document.getElementById('performanceChart');
    if (!ctx || typeof Chart === 'undefined') return;

    const gradient1 = ctx.getContext('2d').createLinearGradient(0, 0, 0, 300);
    gradient1.addColorStop(0, 'rgba(34,197,94,0.3)');
    gradient1.addColorStop(1, 'rgba(34,197,94,0)');

    const gradient2 = ctx.getContext('2d').createLinearGradient(0, 0, 0, 300);
    gradient2.addColorStop(0, 'rgba(212,168,83,0.3)');
    gradient2.addColorStop(1, 'rgba(212,168,83,0)');

    new Chart(ctx, {
        type: 'line',
        data: {
            labels: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
            datasets: [
                {
                    label: 'طلبات جديدة', data: [12, 15, 18, 14, 20, 22, 19, 24, 21, 26, 23, 28],
                    borderColor: '#22C55E', backgroundColor: gradient1, borderWidth: 2.5, fill: true, tension: 0.4,
                    pointBackgroundColor: '#22C55E', pointBorderColor: '#0B0F19', pointBorderWidth: 2, pointRadius: 4, pointHoverRadius: 7
                },
                {
                    label: 'مكتملة', data: [10, 13, 16, 12, 18, 20, 17, 22, 19, 24, 21, 25],
                    borderColor: '#D4A853', backgroundColor: gradient2, borderWidth: 2.5, fill: true, tension: 0.4,
                    pointBackgroundColor: '#D4A853', pointBorderColor: '#0B0F19', pointBorderWidth: 2, pointRadius: 4, pointHoverRadius: 7
                }
            ]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            interaction: { intersect: false, mode: 'index' },
            plugins: {
                legend: { display: true, position: 'bottom', rtl: true, labels: { color: 'rgba(255,255,255,0.5)', font: { family: 'Tajawal', size: 12 }, padding: 20, usePointStyle: true, pointStyle: 'circle' } },
                tooltip: { rtl: true, textDirection: 'rtl', backgroundColor: 'rgba(17,24,39,0.95)', borderColor: 'rgba(255,255,255,0.1)', borderWidth: 1, titleFont: { family: 'Tajawal', size: 13 }, bodyFont: { family: 'Tajawal', size: 12 }, padding: 12, cornerRadius: 10, displayColors: true, boxPadding: 4 }
            },
            scales: {
                x: { grid: { color: 'rgba(255,255,255,0.03)', drawBorder: false }, ticks: { color: 'rgba(255,255,255,0.4)', font: { family: 'Tajawal', size: 11 } } },
                y: { grid: { color: 'rgba(255,255,255,0.03)', drawBorder: false }, ticks: { color: 'rgba(255,255,255,0.4)', font: { family: 'Tajawal', size: 11 } }, beginAtZero: true }
            }
        }
    });
}

// ─── SCROLL ANIMATIONS ───
function initScrollAnimations() {
    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) { entry.target.classList.add('animate-in'); observer.unobserve(entry.target); }
        });
    }, { threshold: 0.1 });
    document.querySelectorAll('.card, .kpi-card, .approval-card, .review-card, .craftsman-profile-card, .a-stat, .stat-card, .timeline-order').forEach(el => {
        el.classList.remove('animate-in');
        observer.observe(el);
    });
}

// ─── NOTIFICATIONS ───
function initNotifications() {
    const notifBtn = document.getElementById('notifBtn');
    const notifPanel = document.getElementById('notifPanel');
    if (!notifBtn || !notifPanel) return;
    notifBtn.addEventListener('click', (e) => { e.stopPropagation(); notifPanel.classList.toggle('open'); });
    document.addEventListener('click', (e) => {
        if (!notifPanel.contains(e.target) && !notifBtn.contains(e.target)) notifPanel.classList.remove('open');
    });
}

function clearNotifications() {
    const items = document.querySelectorAll('.notif-item.unread');
    items.forEach(item => {
        item.style.opacity = '0';
        item.style.transform = 'translateX(20px)';
        setTimeout(() => item.classList.remove('unread'), 300);
        setTimeout(() => { item.style.opacity = '1'; item.style.transform = ''; }, 400);
    });
    const badge = document.querySelector('.notif-count');
    if (badge) {
        badge.style.transform = 'scale(0)';
        setTimeout(() => { badge.textContent = '0'; badge.style.display = 'none'; }, 300);
    }
}

// ─── MOBILE MENU ───
function initMobileMenu() {
    const toggle = document.getElementById('menuToggle');
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('sidebarOverlay');

    if (toggle && sidebar) {
        toggle.addEventListener('click', () => {
            sidebar.classList.toggle('open');
            if (overlay) overlay.classList.toggle('active', sidebar.classList.contains('open'));
        });
    }

    // Close sidebar when clicking overlay
    if (overlay) {
        overlay.addEventListener('click', () => {
            if (sidebar) sidebar.classList.remove('open');
            overlay.classList.remove('active');
        });
    }

    // Close sidebar when navigating on mobile
    document.querySelectorAll('.nav-item').forEach(item => {
        item.addEventListener('click', () => {
            if (window.innerWidth <= 992 && sidebar) {
                sidebar.classList.remove('open');
                if (overlay) overlay.classList.remove('active');
            }
        });
    });
}

// ─── TABLET CLOCK ───
function initTabletClock() {
    function update() {
        const el = document.getElementById('tabletTime');
        if (!el) return;
        const now = new Date();
        const h = now.getHours();
        const m = now.getMinutes().toString().padStart(2, '0');
        const period = h >= 12 ? 'م' : 'ص';
        const h12 = h % 12 || 12;
        el.textContent = `${h12}:${m} ${period}`;
    }
    update();
    setInterval(update, 30000);
}

// ─── LIVE SIMULATION ───
function startLiveSimulation() {
    setInterval(addNewActivity, 12000);
    animateDriverLegacy();
    setInterval(updateApprovalTimers, 60000);
}

const activityTemplates = [
    { icon: 'camera', iconClass: 'green', title: 'الحرفي يوسف', action: 'رفع صورة جديدة', detail: 'طاولة جوز #ORD-7823 - تقدم الصناعة' },
    { icon: 'check', iconClass: 'gold', title: 'نورة القحطاني', action: 'وافقت على اختيار التشطيب', detail: 'خزانة أرز #ORD-7830 - ساتان' },
    { icon: 'video', iconClass: 'blue', title: 'أبو علي', action: 'رفع فيديو تايم لابس', detail: 'مدة الفيديو: 30 ثانية' },
    { icon: 'microphone', iconClass: 'gold', title: 'الحرفي يوسف', action: 'أرسل ملاحظة صوتية', detail: 'شرح تقنية التجميع للعميل' },
    { icon: 'star', iconClass: 'green', title: 'عميل جديد', action: 'أضاف تقييم 5 نجوم', detail: '"خدمة ممتازة وشفافية كاملة"' },
    { icon: 'bell', iconClass: 'purple', title: 'النظام', action: 'تذكير موافقة', detail: 'كرسي صالون #ORD-7825 - ينتظر 45 دقيقة' },
    { icon: 'truck', iconClass: 'blue', title: 'تحديث التوصيل', action: 'اقتراب من الوجهة', detail: 'رف كتب #ORD-7832 - 20 دقيقة متبقية' },
    { icon: 'clipboard-check', iconClass: 'green', title: 'فحص الجودة', action: 'اكتمل بنجاح', detail: 'مكتب بلوط #ORD-7819 - بدون عيوب' }
];
let activityIndex = 0;

function addNewActivity() {
    const feed = document.getElementById('activityFeed');
    if (!feed || !document.querySelector('#page-dashboard.active')) return;
    const template = activityTemplates[activityIndex % activityTemplates.length];
    activityIndex++;
    addActivityToFeed(template);
}

function addActivityToFeed(template) {
    const feed = document.getElementById('activityFeed');
    if (!feed) return;
    const item = document.createElement('div');
    item.className = 'activity-item new';
    item.innerHTML = `
        <div class="activity-icon ${template.iconClass}"><i class="fas fa-${template.icon}"></i></div>
        <div class="activity-content">
            <strong>${template.title}</strong> ${template.action}
            <small>${template.detail}</small>
            <span class="activity-time">الآن</span>
        </div>
    `;
    feed.insertBefore(item, feed.firstChild);
    requestAnimationFrame(() => { requestAnimationFrame(() => item.classList.remove('new')); });
    const items = feed.querySelectorAll('.activity-item');
    if (items.length > 8) {
        const last = items[items.length - 1];
        last.style.opacity = '0';
        last.style.transform = 'translateX(20px)';
        setTimeout(() => last.remove(), 300);
    }
    showToast(template.title, template.action);
}

// ─── DRIVER ANIMATION (legacy fallback) ───
function animateDriverLegacy() {
    const driver = document.getElementById('mapDriver');
    if (!driver) return;
    let step = 0;
    const positions = [
        { right: '60%', top: '50%' }, { right: '54%', top: '44%' }, { right: '47%', top: '38%' },
        { right: '40%', top: '34%' }, { right: '34%', top: '30%' }, { right: '28%', top: '28%' }, { right: '24%', top: '26%' }
    ];
    setInterval(() => {
        step = (step + 1) % positions.length;
        driver.style.right = positions[step].right;
        driver.style.top = positions[step].top;
    }, 2500);
}

// ─── APPROVAL TIMERS ───
function updateApprovalTimers() {
    document.querySelectorAll('.approval-timer span').forEach(timer => {
        const match = timer.textContent.match(/(\d+)\s*ساعة\s*(\d+)\s*دقيقة/);
        if (match) {
            let hours = parseInt(match[1]);
            let minutes = parseInt(match[2]) - 1;
            if (minutes < 0) { minutes = 59; hours--; }
            if (hours < 0) {
                timer.textContent = 'انتهت المهلة';
                timer.style.color = '#EF4444';
            } else {
                timer.textContent = `المهلة المتبقية: ${hours} ساعة ${minutes} دقيقة`;
                if (hours === 0 && minutes < 30) timer.style.color = '#F59E0B';
            }
        }
    });
}

// ─── CAPTURE SIMULATION ───
function simulateCapture(type) {
    const options = document.getElementById('captureOptions');
    const success = document.getElementById('captureSuccess');
    const viewfinder = document.querySelector('.capture-viewfinder');
    const captureIcon = document.getElementById('captureIcon');
    const captureText = document.getElementById('captureText');
    if (!options || !success || !viewfinder) return;

    options.style.display = 'none';
    success.style.display = 'none';
    viewfinder.parentElement.style.display = 'block';

    const typeIcons = { photo: 'fa-camera', video: 'fa-video', voice: 'fa-microphone', note: 'fa-sticky-note' };
    const typeTexts = { photo: 'جاري فتح الكاميرا...', video: 'جاري تسجيل فيديو...', voice: 'جاري التسجيل الصوتي...', note: 'جاري كتابة الملاحظة...' };

    captureIcon.className = `fas ${typeIcons[type]}`;
    captureText.textContent = typeTexts[type];
    viewfinder.classList.add('loading');

    // Show file input for real upload
    const fileInput = document.getElementById('fileUploadInput');
    if (fileInput && (type === 'photo' || type === 'video')) {
        fileInput.accept = type === 'photo' ? 'image/*' : 'video/*';
        fileInput.click();
    }

    setTimeout(() => {
        viewfinder.classList.remove('loading');
        viewfinder.classList.add('captured');
        captureIcon.className = 'fas fa-check-circle';
        captureText.textContent = 'تم الالتقاط بنجاح!';
        options.style.display = 'block';
        options.style.animation = 'slideUp 0.3s ease';
    }, 1500);
}

function confirmCapture() {
    const options = document.getElementById('captureOptions');
    const success = document.getElementById('captureSuccess');
    const viewfinder = document.querySelector('.capture-viewfinder');
    if (!options || !success || !viewfinder) return;

    viewfinder.parentElement.style.display = 'none';
    options.style.display = 'none';
    success.style.display = 'flex';

    showToast('تم الإرسال', 'تم إرسال التحديث للعميل بنجاح');

    setTimeout(() => {
        success.style.display = 'none';
        viewfinder.parentElement.style.display = 'block';
        viewfinder.classList.remove('captured');
        document.getElementById('captureIcon').className = 'fas fa-camera';
        document.getElementById('captureText').textContent = 'اضغط زر الالتقاط في واجهة الورشة';
    }, 3000);
}

// ─── TOAST ───
function showToast(title, message) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    document.getElementById('toastTitle').textContent = title;
    document.getElementById('toastMessage').textContent = message;
    toast.classList.add('show');
    clearTimeout(toast._timeout);
    toast._timeout = setTimeout(() => toast.classList.remove('show'), 4000);
}

// ─── ORDER DETAIL ───
function showOrderDetail(orderId) {
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    const journeyNav = document.querySelector('[data-page="customer-journey"]');
    if (journeyNav) journeyNav.classList.add('active');
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    const journeyPage = document.getElementById('page-customer-journey');
    if (journeyPage) journeyPage.classList.add('active');
    const title = document.getElementById('pageTitle');
    if (title) title.textContent = 'رحلة العميل';
    State.currentPage = 'customer-journey';
    Chat.openForOrder(orderId);
}

function updateJourney() {
    document.querySelectorAll('.j-milestone').forEach(m => {
        m.style.transform = 'scale(0.85)';
        m.style.opacity = '0.5';
        setTimeout(() => { m.style.transform = ''; m.style.opacity = ''; }, 300);
    });
}

// ─── LOGIN MODAL ───
function openLoginModal() {
    const modal = document.createElement('div');
    modal.className = 'modal-overlay';
    modal.id = 'loginModal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-label', 'تسجيل الدخول');
    modal.innerHTML = `
        <div class="modal-content glass login-modal">
            <div class="modal-header">
                <h3><i class="fas fa-leaf" style="color:var(--sage)"></i> تسجيل الدخول - SAGE</h3>
                <button class="modal-close" onclick="closeLoginModal()" aria-label="إغلاق"><i class="fas fa-times"></i></button>
            </div>
            <div class="modal-body">
                <div class="login-tabs">
                    <button class="login-tab active" data-tab="login">دخول</button>
                    <button class="login-tab" data-tab="register">تسجيل جديد</button>
                </div>
                <form id="loginForm" class="login-form">
                    <div class="form-group">
                        <label for="loginUsername">اسم المستخدم</label>
                        <input type="text" id="loginUsername" placeholder="أدخل اسم المستخدم" required autocomplete="username">
                    </div>
                    <div class="form-group">
                        <label for="loginPassword">كلمة المرور</label>
                        <input type="password" id="loginPassword" placeholder="أدخل كلمة المرور" required autocomplete="current-password">
                    </div>
                    <div class="form-error" id="loginError" style="display:none"></div>
                    <button type="submit" class="btn-gradient full">
                        <i class="fas fa-sign-in-alt"></i> دخول
                    </button>
                </form>
                <form id="registerForm" class="login-form" style="display:none">
                    <div class="form-group">
                        <label for="regName">الاسم الكامل</label>
                        <input type="text" id="regName" placeholder="أدخل الاسم الكامل" required>
                    </div>
                    <div class="form-group">
                        <label for="regUsername">اسم المستخدم</label>
                        <input type="text" id="regUsername" placeholder="أدخل اسم المستخدم" required autocomplete="username">
                    </div>
                    <div class="form-group">
                        <label for="regPassword">كلمة المرور</label>
                        <input type="password" id="regPassword" placeholder="أدخل كلمة المرور" required autocomplete="new-password">
                    </div>
                    <div class="form-group">
                        <label for="regRole">الدور</label>
                        <select id="regRole">
                            <option value="customer">عميل</option>
                            <option value="craftsman">حرفي</option>
                            <option value="manager">مدير</option>
                            <option value="driver">سائق</option>
                        </select>
                    </div>
                    <div class="form-error" id="registerError" style="display:none"></div>
                    <button type="submit" class="btn-gradient full">
                        <i class="fas fa-user-plus"></i> تسجيل
                    </button>
                </form>
                <div class="demo-credentials">
                    <small>بيانات تجريبية: admin / sage123</small>
                </div>
            </div>
        </div>
    `;
    document.body.appendChild(modal);

    // Tab switching
    modal.querySelectorAll('.login-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            modal.querySelectorAll('.login-tab').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            if (tab.dataset.tab === 'login') {
                document.getElementById('loginForm').style.display = 'block';
                document.getElementById('registerForm').style.display = 'none';
            } else {
                document.getElementById('loginForm').style.display = 'none';
                document.getElementById('registerForm').style.display = 'block';
            }
        });
    });

    // Login form
    document.getElementById('loginForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const submitBtn = e.target.querySelector('button[type="submit"]');
        if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'جاري الدخول...'; }
        const success = await Auth.login(
            document.getElementById('loginUsername').value,
            document.getElementById('loginPassword').value
        );
        if (!success) {
            const err = document.getElementById('loginError');
            err.textContent = 'اسم المستخدم أو كلمة المرور غير صحيحة';
            err.style.display = 'block';
            if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'تسجيل الدخول'; }
        }
    });

    // Register form
    document.getElementById('registerForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const submitBtn = e.target.querySelector('button[type="submit"]');
        if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'جاري التسجيل...'; }
        const success = await Auth.register(
            document.getElementById('regUsername').value,
            document.getElementById('regPassword').value,
            document.getElementById('regName').value,
            document.getElementById('regRole').value
        );
        if (!success) {
            const err = document.getElementById('registerError');
            err.textContent = 'حدث خطأ في التسجيل';
            err.style.display = 'block';
            if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'إنشاء حساب'; }
        }
    });

    document.getElementById('loginUsername').focus();
}

function closeLoginModal() {
    const modal = document.getElementById('loginModal');
    if (modal) modal.remove();
}

// ─── DELEGATED CLICK HANDLERS ───
document.addEventListener('click', (e) => {
    if (e.target.closest('.chart-tab')) {
        const btn = e.target.closest('.chart-tab');
        btn.parentElement.querySelectorAll('.chart-tab').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
    }
    if (e.target.closest('.type-btn')) {
        const btn = e.target.closest('.type-btn');
        btn.parentElement.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
    }
    if (e.target.closest('.tab-btn')) {
        const btn = e.target.closest('.tab-btn');
        btn.parentElement.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
    }
});

// ─── SLOW PROGRESS BAR ADVANCE ───
setInterval(() => {
    document.querySelectorAll('.progress-fill').forEach(bar => {
        const w = parseFloat(bar.style.width);
        if (w > 0 && w < 100) bar.style.width = Math.min(w + 0.05, 100) + '%';
    });
}, 5000);
