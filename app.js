/* ═══════════════════════════════════════════════════════════════
   SAGE - Factory to Home Transparency System
   Modern Interactive Engine
   ═══════════════════════════════════════════════════════════════ */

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
});

// ─── PARTICLE BACKGROUND ───
function initParticles() {
    const canvas = document.getElementById('particleCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let particles = [];
    let animId;

    function resize() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
    }
    resize();
    window.addEventListener('resize', resize);

    class Particle {
        constructor() {
            this.reset();
        }
        reset() {
            this.x = Math.random() * canvas.width;
            this.y = Math.random() * canvas.height;
            this.size = Math.random() * 2 + 0.5;
            this.speedX = (Math.random() - 0.5) * 0.3;
            this.speedY = (Math.random() - 0.5) * 0.3;
            this.opacity = Math.random() * 0.3 + 0.05;
            this.hue = Math.random() > 0.5 ? 140 : 45; // green or gold
        }
        update() {
            this.x += this.speedX;
            this.y += this.speedY;
            if (this.x < 0 || this.x > canvas.width || this.y < 0 || this.y > canvas.height) {
                this.reset();
            }
        }
        draw() {
            ctx.beginPath();
            ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
            ctx.fillStyle = `hsla(${this.hue}, 60%, 50%, ${this.opacity})`;
            ctx.fill();
        }
    }

    // Create particles
    const count = Math.min(80, Math.floor((canvas.width * canvas.height) / 15000));
    for (let i = 0; i < count; i++) {
        particles.push(new Particle());
    }

    function animate() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        particles.forEach(p => {
            p.update();
            p.draw();
        });
        // Draw connections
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
        animId = requestAnimationFrame(animate);
    }
    animate();
}

// ─── NAVIGATION ───
function initNavigation() {
    const navItems = document.querySelectorAll('.nav-item');
    const pages = document.querySelectorAll('.page');
    const pageTitle = document.getElementById('pageTitle');

    const pageTitles = {
        'dashboard': 'لوحة التحكم',
        'orders': 'الطلبات',
        'customer-journey': 'رحلة العميل',
        'workshop': 'الورشة',
        'approvals': 'بوابات الموافقة',
        'delivery': 'التوصيل',
        'reviews': 'التقييمات',
        'craftsmen': 'الحرفيون'
    };

    navItems.forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            const page = item.dataset.page;

            navItems.forEach(n => n.classList.remove('active'));
            item.classList.add('active');

            // Animate out current page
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
                        // Re-trigger scroll animations
                        initScrollAnimations();
                    }
                }, 200);
            }

            pageTitle.textContent = pageTitles[page] || '';
            document.getElementById('sidebar').classList.remove('open');
        });
    });
}

// ─── DATE ───
function initDate() {
    const dateEl = document.getElementById('dateDisplay');
    const now = new Date();
    const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
    dateEl.textContent = now.toLocaleDateString('ar-SA', options);
}

// ─── KPI COUNTER ANIMATION ───
function initKPICounters() {
    const counters = document.querySelectorAll('.kpi-value');
    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                animateCounter(entry.target);
                observer.unobserve(entry.target);
            }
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
        el.textContent = current.toLocaleString('ar-SA') + suffix;
        if (progress < 1) requestAnimationFrame(update);
    }
    requestAnimationFrame(update);
}

// ─── CHART ───
function initChart() {
    const ctx = document.getElementById('performanceChart');
    if (!ctx) return;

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
                    label: 'طلبات جديدة',
                    data: [12, 15, 18, 14, 20, 22, 19, 24, 21, 26, 23, 28],
                    borderColor: '#22C55E',
                    backgroundColor: gradient1,
                    borderWidth: 2.5,
                    fill: true,
                    tension: 0.4,
                    pointBackgroundColor: '#22C55E',
                    pointBorderColor: '#0B0F19',
                    pointBorderWidth: 2,
                    pointRadius: 4,
                    pointHoverRadius: 7
                },
                {
                    label: 'مكتملة',
                    data: [10, 13, 16, 12, 18, 20, 17, 22, 19, 24, 21, 25],
                    borderColor: '#D4A853',
                    backgroundColor: gradient2,
                    borderWidth: 2.5,
                    fill: true,
                    tension: 0.4,
                    pointBackgroundColor: '#D4A853',
                    pointBorderColor: '#0B0F19',
                    pointBorderWidth: 2,
                    pointRadius: 4,
                    pointHoverRadius: 7
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { intersect: false, mode: 'index' },
            plugins: {
                legend: {
                    display: true,
                    position: 'bottom',
                    rtl: true,
                    labels: {
                        color: 'rgba(255,255,255,0.5)',
                        font: { family: 'Tajawal', size: 12 },
                        padding: 20,
                        usePointStyle: true,
                        pointStyle: 'circle'
                    }
                },
                tooltip: {
                    rtl: true,
                    textDirection: 'rtl',
                    backgroundColor: 'rgba(17,24,39,0.95)',
                    borderColor: 'rgba(255,255,255,0.1)',
                    borderWidth: 1,
                    titleFont: { family: 'Tajawal', size: 13 },
                    bodyFont: { family: 'Tajawal', size: 12 },
                    padding: 12,
                    cornerRadius: 10,
                    displayColors: true,
                    boxPadding: 4
                }
            },
            scales: {
                x: {
                    grid: { color: 'rgba(255,255,255,0.03)', drawBorder: false },
                    ticks: { color: 'rgba(255,255,255,0.4)', font: { family: 'Tajawal', size: 11 } }
                },
                y: {
                    grid: { color: 'rgba(255,255,255,0.03)', drawBorder: false },
                    ticks: { color: 'rgba(255,255,255,0.4)', font: { family: 'Tajawal', size: 11 } },
                    beginAtZero: true
                }
            }
        }
    });
}

// ─── SCROLL ANIMATIONS ───
function initScrollAnimations() {
    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                entry.target.classList.add('animate-in');
                observer.unobserve(entry.target);
            }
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

    notifBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        notifPanel.classList.toggle('open');
    });

    document.addEventListener('click', (e) => {
        if (!notifPanel.contains(e.target) && !notifBtn.contains(e.target)) {
            notifPanel.classList.remove('open');
        }
    });
}

function clearNotifications() {
    const items = document.querySelectorAll('.notif-item.unread');
    items.forEach(item => {
        item.style.opacity = '0';
        item.style.transform = 'translateX(-20px)';
        setTimeout(() => item.classList.remove('unread'), 300);
        setTimeout(() => {
            item.style.opacity = '1';
            item.style.transform = '';
        }, 400);
    });
    document.querySelector('.notif-count').style.transform = 'scale(0)';
    setTimeout(() => {
        document.querySelector('.notif-count').textContent = '0';
        document.querySelector('.notif-count').style.display = 'none';
    }, 300);
}

// ─── MOBILE MENU ───
function initMobileMenu() {
    const toggle = document.getElementById('menuToggle');
    const sidebar = document.getElementById('sidebar');
    toggle.addEventListener('click', () => sidebar.classList.toggle('open'));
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
    animateDriver();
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
    requestAnimationFrame(() => {
        requestAnimationFrame(() => item.classList.remove('new'));
    });

    const items = feed.querySelectorAll('.activity-item');
    if (items.length > 8) {
        const last = items[items.length - 1];
        last.style.opacity = '0';
        last.style.transform = 'translateX(20px)';
        setTimeout(() => last.remove(), 300);
    }

    showToast(template.title, template.action);
}

// ─── DRIVER ANIMATION ───
function animateDriver() {
    const driver = document.getElementById('mapDriver');
    if (!driver) return;
    let step = 0;
    const positions = [
        { right: '60%', top: '50%' },
        { right: '54%', top: '44%' },
        { right: '47%', top: '38%' },
        { right: '40%', top: '34%' },
        { right: '34%', top: '30%' },
        { right: '28%', top: '28%' },
        { right: '24%', top: '26%' }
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
        const match = timer.textContent.match(/(\d+) ساعة (\d+) دقيقة/);
        if (match) {
            let hours = parseInt(match[1]);
            let minutes = parseInt(match[2]) - 1;
            if (minutes < 0) { minutes = 59; hours--; }
            if (hours >= 0) timer.textContent = `المهلة المتبقية: ${hours} ساعة ${minutes} دقيقة`;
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

    options.style.display = 'none';
    success.style.display = 'none';
    viewfinder.parentElement.style.display = 'block';

    const typeIcons = { photo: 'fa-camera', video: 'fa-video', voice: 'fa-microphone', note: 'fa-sticky-note' };
    const typeTexts = { photo: 'جاري فتح الكاميرا...', video: 'جاري تسجيل فيديو...', voice: 'جاري التسجيل الصوتي...', note: 'جاري كتابة الملاحظة...' };

    captureIcon.className = `fas ${typeIcons[type]}`;
    captureText.textContent = typeTexts[type];
    viewfinder.classList.add('loading');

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
    document.getElementById('toastTitle').textContent = title;
    document.getElementById('toastMessage').textContent = message;
    toast.classList.add('show');
    clearTimeout(toast._timeout);
    toast._timeout = setTimeout(() => toast.classList.remove('show'), 4000);
}

// ─── ORDER DETAIL ───
function showOrderDetail(orderId) {
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    document.querySelector('[data-page="customer-journey"]').classList.add('active');
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.getElementById('page-customer-journey').classList.add('active');
    document.getElementById('pageTitle').textContent = 'رحلة العميل';
}

function updateJourney() {
    document.querySelectorAll('.j-milestone').forEach(m => {
        m.style.transform = 'scale(0.85)';
        m.style.opacity = '0.5';
        setTimeout(() => { m.style.transform = ''; m.style.opacity = ''; }, 300);
    });
}

// ─── DELEGATED CLICK HANDLERS ───
document.addEventListener('click', (e) => {
    // Filter buttons
    if (e.target.closest('.filter-btn')) {
        const btn = e.target.closest('.filter-btn');
        btn.parentElement.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
    }
    // Type buttons
    if (e.target.closest('.type-btn')) {
        const btn = e.target.closest('.type-btn');
        btn.parentElement.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
    }
    // Tab buttons
    if (e.target.closest('.tab-btn')) {
        const btn = e.target.closest('.tab-btn');
        btn.parentElement.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
    }
    // Chart tabs
    if (e.target.closest('.chart-tab')) {
        const btn = e.target.closest('.chart-tab');
        btn.parentElement.querySelectorAll('.chart-tab').forEach(b => b.classList.remove('active'));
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
