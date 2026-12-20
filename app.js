'use strict';

/* نظام إدارة الحجوزات - الجزء الأول */
/* ثوابت عامة */
const STORAGE_KEY = 'booking_system_egypt_v1';
const STATUS_LABELS = {
  confirmed: 'مؤكد',
  attended: 'حضر',
  noshow: 'لم يحضر',
  cancelled: 'ملغي'
};
const STATUS_VALUES = ['confirmed', 'attended', 'noshow', 'cancelled'];
const RESOURCE_TYPE_LABELS = {
  doctor: 'دكتور / مختص',
  chair: 'كرسي / محطة عمل',
  field: 'ملعب',
  room: 'غرفة',
  other: 'أخرى'
};
const BUSINESS_TYPE_LABELS = {
  clinic: 'عيادة',
  salon: 'صالون',
  field: 'ملعب',
  other: 'نشاط آخر'
};
const DAY_NAMES_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const MONTH_NAMES_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

/* الحالة العامة */
let state = null;
let uiState = {
  currentView: 'dashboard',
  dashboardDate: '',
  calendarWeekStart: '',
  calendarResourceId: 'all',
  statsPeriod: 'week',
  selectedCustomerId: null
};

/* اختصارات DOM */
function $(id) {
  return document.getElementById(id);
}
function $all(selector, root) {
  return Array.from((root || document).querySelectorAll(selector));
}
function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
function uid(prefix) {
  return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 9);
}
function showToast(message, type) {
  const toast = $('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.className = 'toast' + (type === 'error' ? ' toast-error' : type === 'success' ? ' toast-success' : '');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(function () {
    toast.classList.add('hidden');
  }, 3200);
}

/* دوال التاريخ والوقت */
function pad2(num) {
  return String(num).padStart(2, '0');
}
function dateToStr(date) {
  const d = date instanceof Date ? date : new Date(date);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function todayStr() {
  return dateToStr(new Date());
}
function strToDate(str) {
  if (!str) return null;
  const parts = String(str).split('-');
  if (parts.length !== 3) return null;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return isNaN(d.getTime()) ? null : d;
}
function addDays(dateOrStr, days) {
  const base = typeof dateOrStr === 'string' ? strToDate(dateOrStr) : new Date(dateOrStr);
  if (!base) return null;
  base.setDate(base.getDate() + Number(days || 0));
  return base;
}
function addDaysStr(dateStr, days) {
  const d = addDays(dateStr, days);
  return d ? dateToStr(d) : '';
}
function formatDateAr(dateStr) {
  const d = strToDate(dateStr);
  if (!d) return '-';
  return DAY_NAMES_AR[d.getDay()] + ' ' + d.getDate() + ' ' + MONTH_NAMES_AR[d.getMonth()] + ' ' + d.getFullYear();
}
function formatDateShort(dateStr) {
  const d = strToDate(dateStr);
  if (!d) return '-';
  return d.getDate() + ' ' + MONTH_NAMES_AR[d.getMonth()] + ' ' + d.getFullYear();
}
function timeToMinutes(time) {
  if (!time) return 0;
  const parts = String(time).split(':');
  return Number(parts[0] || 0) * 60 + Number(parts[1] || 0);
}
function minutesToTime(totalMinutes) {
  const m = Math.max(0, Number(totalMinutes) || 0);
  return pad2(Math.floor(m / 60) % 24) + ':' + pad2(m % 60);
}
function bookingEndTime(booking) {
  return minutesToTime(timeToMinutes(booking.time) + Number(booking.duration || 0));
}
function formatTimeAr(time) {
  if (!time) return '-';
  const mins = timeToMinutes(time);
  let hour = Math.floor(mins / 60);
  const minute = mins % 60;
  const suffix = hour >= 12 ? 'مساء' : 'صباحا';
  hour = hour % 12;
  if (hour === 0) hour = 12;
  return hour + ':' + pad2(minute) + ' ' + suffix;
}
function startOfWeek(dateOrStr) {
  const d = typeof dateOrStr === 'string' ? strToDate(dateOrStr) : new Date(dateOrStr || new Date());
  if (!d) return todayStr();
  const offset = (d.getDay() + 1) % 7;
  d.setDate(d.getDate() - offset);
  return dateToStr(d);
}
function isToday(dateStr) {
  return dateStr === todayStr();
}
function isPastDateTime(dateStr, time) {
  const now = new Date();
  const d = strToDate(dateStr);
  if (!d) return false;
  d.setHours(Math.floor(timeToMinutes(time || '00:00') / 60), timeToMinutes(time || '00:00') % 60, 0, 0);
  return d.getTime() < now.getTime();
}
function compareBookings(a, b) {
  const ka = (a.date || '') + 'T' + (a.time || '');
  const kb = (b.date || '') + 'T' + (b.time || '');
  if (ka < kb) return -1;
  if (ka > kb) return 1;
  return 0;
}
function formatMoney(amount) {
  const n = Number(amount) || 0;
  return n.toLocaleString('ar-EG');
}

/* البيانات التجريبية */
function createDemoData() {
  const services = [
    { id: 'srv_1', name: 'كشف عام', price: 300, duration: 30, description: 'كشف شامل ومتابعة الحالة', active: true },
    { id: 'srv_2', name: 'متابعة واستشارة', price: 200, duration: 20, description: 'مراجعة نتائج ومتابعة خطة العلاج', active: true },
    { id: 'srv_3', name: 'قص شعر رجالي', price: 150, duration: 30, description: 'قص وتصفيف شعر', active: true },
    { id: 'srv_4', name: 'حلاقة ذقن وتنظيف بشرة', price: 120, duration: 30, description: 'حلاقة وتنظيف بشرة كامل', active: true },
    { id: 'srv_5', name: 'حجز ملعب ساعة', price: 400, duration: 60, description: 'ملعب خماسي - ساعة واحدة', active: true },
    { id: 'srv_6', name: 'حجز ملعب ساعتين', price: 750, duration: 120, description: 'ملعب خماسي - ساعتان بخصم', active: true }
  ];
  const resources = [
    { id: 'res_1', name: 'د. سارة محمود', type: 'doctor', active: true },
    { id: 'res_2', name: 'كرسي 1 - أحمد الحلاق', type: 'chair', active: true },
    { id: 'res_3', name: 'ملعب خماسي 1', type: 'field', active: true }
  ];
  const customers = [
    { id: 'cus_1', name: 'محمد أحمد علي', phone: '01000000001', notes: 'عميل منتظم - يفضل المواعيد الصباحية' },
    { id: 'cus_2', name: 'خالد محمود حسن', phone: '01000000002', notes: '' },
    { id: 'cus_3', name: 'عمر سامي إبراهيم', phone: '01000000003', notes: 'قائد فريق كرة أسبوعي' },
    { id: 'cus_4', name: 'يوسف طارق محمد', phone: '01000000004', notes: '' },
    { id: 'cus_5', name: 'كريم وليد عبد الرحمن', phone: '01000000005', notes: 'حجز متكرر للملعب يوم الجمعة' },
    { id: 'cus_6', name: 'أحمد مصطفى الشاذلي', phone: '01000000006', notes: 'لديه حساسية - تنبيه قبل الكشف' },
    { id: 'cus_7', name: 'محمود رضا السيد', phone: '01000000007', notes: '' },
    { id: 'cus_8', name: 'حسن علي منصور', phone: '01000000008', notes: 'عميل جديد' }
  ];
  function b(id, offset, time, cus, srv, res, status, notes) {
    const service = services.find(function (s) { return s.id === srv; });
    return {
      id: id,
      customerId: cus,
      serviceId: srv,
      resourceId: res,
      date: addDaysStr(todayStr(), offset),
      time: time,
      duration: service ? service.duration : 30,
      price: service ? service.price : 0,
      status: status,
      notes: notes || '',
      createdAt: new Date().toISOString()
    };
  }
  const bookings = [
    b('bok_1', -7, '10:00', 'cus_1', 'srv_1', 'res_1', 'attended', ''),
    b('bok_2', -6, '11:00', 'cus_3', 'srv_5', 'res_3', 'attended', 'مباراة ودية'),
    b('bok_3', -5, '17:30', 'cus_2', 'srv_3', 'res_2', 'attended', ''),
    b('bok_4', -4, '12:00', 'cus_6', 'srv_2', 'res_1', 'noshow', 'لم يحضر ولم يعتذر'),
    b('bok_5', -3, '19:00', 'cus_5', 'srv_6', 'res_3', 'attended', ''),
    b('bok_6', -2, '10:30', 'cus_4', 'srv_1', 'res_1', 'attended', ''),
    b('bok_7', -1, '16:00', 'cus_7', 'srv_4', 'res_2', 'cancelled', 'ألغي من العميل قبلها بساعتين'),
    b('bok_8', -1, '20:00', 'cus_3', 'srv_5', 'res_3', 'attended', ''),
    b('bok_9', 0, '09:00', 'cus_1', 'srv_2', 'res_1', 'attended', 'متابعة دورية'),
    b('bok_10', 0, '10:00', 'cus_8', 'srv_1', 'res_1', 'confirmed', ''),
    b('bok_11', 0, '12:30', 'cus_2', 'srv_3', 'res_2', 'confirmed', ''),
    b('bok_12', 0, '18:00', 'cus_3', 'srv_5', 'res_3', 'confirmed', 'حجز الفريق الأسبوعي'),
    b('bok_13', 0, '20:00', 'cus_5', 'srv_5', 'res_3', 'confirmed', ''),
    b('bok_14', 1, '10:00', 'cus_6', 'srv_1', 'res_1', 'confirmed', ''),
    b('bok_15', 1, '15:00', 'cus_4', 'srv_4', 'res_2', 'confirmed', ''),
    b('bok_16', 2, '19:00', 'cus_7', 'srv_6', 'res_3', 'confirmed', ''),
    b('bok_17', 3, '11:00', 'cus_8', 'srv_2', 'res_1', 'confirmed', ''),
    b('bok_18', 4, '17:00', 'cus_1', 'srv_3', 'res_2', 'confirmed', ''),
    b('bok_19', 5, '20:00', 'cus_5', 'srv_6', 'res_3', 'confirmed', ''),
    b('bok_20', 6, '09:30', 'cus_2', 'srv_1', 'res_1', 'confirmed', '')
  ];
  return {
    settings: {
      businessName: 'مركز النور - عيادة وصالون وملاعب',
      businessType: 'clinic',
      businessPhone: '01000000009',
      businessAddress: 'مدينة نصر - القاهرة',
      workStart: '09:00',
      workEnd: '22:00',
      whatsappConfirmTemplate: 'أهلا {العميل}، تم تأكيد حجزك في {النشاط}: {الخدمة} يوم {التاريخ} الساعة {الوقت} مع {المورد}. السعر: {السعر} جنيه. في انتظارك.',
      whatsappReminderTemplate: 'أهلا {العميل}، تذكير بحجزك في {النشاط}: {الخدمة} يوم {التاريخ} الساعة {الوقت} مع {المورد}. برجاء الحضور قبل الموعد بـ 10 دقائق.'
    },
    services: services,
    resources: resources,
    customers: customers,
    bookings: bookings
  };
}
function defaultEmptyData() {
  const demo = createDemoData();
  return {
    settings: demo.settings,
    services: [],
    resources: [],
    customers: [],
    bookings: []
  };
}

/* التخزين المحلي */
function saveData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    showToast('تعذر حفظ البيانات - مساحة المتصفح ممتلئة', 'error');
  }
}
function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      state = createDemoData();
      saveData();
      return state;
    }
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.bookings) || !Array.isArray(parsed.customers)) {
      state = createDemoData();
      saveData();
      return state;
    }
    state = {
      settings: Object.assign({}, createDemoData().settings, parsed.settings || {}),
      services: Array.isArray(parsed.services) ? parsed.services : [],
      resources: Array.isArray(parsed.resources) ? parsed.resources : [],
      customers: parsed.customers,
      bookings: parsed.bookings
    };
    return state;
  } catch (e) {
    state = createDemoData();
    return state;
  }
}

/* بحث عن العناصر */
function getCustomerById(id) {
  return state.customers.find(function (c) { return c.id === id; }) || null;
}
function getServiceById(id) {
  return state.services.find(function (s) { return s.id === id; }) || null;
}
function getResourceById(id) {
  return state.resources.find(function (r) { return r.id === id; }) || null;
}
function getBookingById(id) {
  return state.bookings.find(function (b) { return b.id === id; }) || null;
}
function statusLabel(status) {
  return STATUS_LABELS[status] || 'مؤكد';
}
function activeServices() {
  return state.services.filter(function (s) { return s.active !== false; });
}
function activeResources() {
  return state.resources.filter(function (r) { return r.active !== false; });
}

/* منع تعارض المواعيد لنفس المورد */
function timesOverlap(startA, durationA, startB, durationB) {
  const a1 = timeToMinutes(startA);
  const a2 = a1 + Number(durationA || 0);
  const b1 = timeToMinutes(startB);
  const b2 = b1 + Number(durationB || 0);
  return a1 < b2 && b1 < a2;
}
function findConflict(resourceId, date, time, duration, excludeBookingId) {
  if (!resourceId || !date || !time) return null;
  for (let i = 0; i < state.bookings.length; i++) {
    const other = state.bookings[i];
    if (other.id === excludeBookingId) continue;
    if (other.resourceId !== resourceId) continue;
    if (other.date !== date) continue;
    if (other.status === 'cancelled') continue;
    if (timesOverlap(time, duration, other.time, other.duration)) return other;
  }
  return null;
}
function hasConflict(resourceId, date, time, duration, excludeBookingId) {
  return findConflict(resourceId, date, time, duration, excludeBookingId) !== null;
}
function describeConflict(conflict) {
  if (!conflict) return '';
  const customer = getCustomerById(conflict.customerId);
  const service = getServiceById(conflict.serviceId);
  return 'تعارض في المواعيد: يوجد حجز آخر لنفس المورد من ' + formatTimeAr(conflict.time) + ' إلى ' + formatTimeAr(bookingEndTime(conflict)) +
    (customer ? ' للعميل ' + customer.name : '') + (service ? ' - ' + service.name : '') + '. اختر وقتا آخر أو موردا آخر.';
}

/* بناء بطاقة حجز - تستخدم في كل القوائم */
function bookingCardHtml(booking) {
  const customer = getCustomerById(booking.customerId);
  const service = getServiceById(booking.serviceId);
  const resource = getResourceById(booking.resourceId);
  const status = booking.status || 'confirmed';
  return '<article class="booking-card status-' + escapeHtml(status) + '" data-booking-id="' + escapeHtml(booking.id) + '">' +
    '<div class="booking-card-header">' +
      '<h3 class="booking-card-title">' + escapeHtml(customer ? customer.name : 'عميل محذوف') + '</h3>' +
      '<span class="status-badge status-' + escapeHtml(status) + '">' + escapeHtml(statusLabel(status)) + '</span>' +
    '</div>' +
    '<div class="booking-card-body">' +
      '<span><strong>' + escapeHtml(service ? service.name : 'خدمة محذوفة') + '</strong> - ' + escapeHtml(resource ? resource.name : 'مورد محذوف') + '</span>' +
      '<span>' + escapeHtml(formatDateAr(booking.date)) + ' - ' + escapeHtml(formatTimeAr(booking.time)) + ' إلى ' + escapeHtml(formatTimeAr(bookingEndTime(booking))) + ' (' + escapeHtml(booking.duration) + ' دقيقة)</span>' +
      '<span>السعر: <strong>' + escapeHtml(formatMoney(booking.price)) + ' جنيه</strong>' + (customer ? ' - هاتف: ' + escapeHtml(customer.phone) : '') + '</span>' +
      (booking.notes ? '<span>' + escapeHtml(booking.notes) + '</span>' : '') +
    '</div>' +
    '<div class="booking-card-actions">' +
      '<button type="button" class="btn btn-outline btn-sm" data-action="edit-booking" data-id="' + escapeHtml(booking.id) + '">تعديل</button>' +
      '<button type="button" class="btn btn-whatsapp btn-sm" data-action="whatsapp-confirm" data-id="' + escapeHtml(booking.id) + '">تأكيد واتساب</button>' +
      '<button type="button" class="btn btn-whatsapp btn-sm" data-action="whatsapp-reminder" data-id="' + escapeHtml(booking.id) + '">تذكير واتساب</button>' +
      (status === 'confirmed' ? '<button type="button" class="btn btn-outline btn-sm" data-action="set-attended" data-id="' + escapeHtml(booking.id) + '">تسجيل حضور</button>' : '') +
      (status === 'confirmed' ? '<button type="button" class="btn btn-outline btn-sm" data-action="set-noshow" data-id="' + escapeHtml(booking.id) + '">لم يحضر</button>' : '') +
      (status !== 'cancelled' ? '<button type="button" class="btn btn-danger-outline btn-sm" data-action="set-cancelled" data-id="' + escapeHtml(booking.id) + '">إلغاء الحجز</button>' : '') +
    '</div>' +
  '</article>';
}
function setBookingStatus(bookingId, newStatus) {
  const booking = getBookingById(bookingId);
  if (!booking || STATUS_VALUES.indexOf(newStatus) === -1) return;
  booking.status = newStatus;
  saveData();
  renderAll();
  showToast('تم تحديث حالة الحجز إلى: ' + statusLabel(newStatus), 'success');
}

/* التنقل بين الشاشات */
function showView(viewName) {
  uiState.currentView = viewName;
  $all('.view').forEach(function (el) {
    el.classList.toggle('view-active', el.getAttribute('data-view-panel') === viewName);
  });
  $all('.nav-btn').forEach(function (btn) {
    btn.classList.toggle('nav-btn-active', btn.getAttribute('data-view') === viewName);
  });
  if (viewName === 'dashboard') renderDashboard();
  if (viewName === 'calendar') renderCalendar();
  if (viewName === 'stats') renderStats();
  if (viewName === 'bookings' && typeof renderBookings === 'function') renderBookings();
  if (viewName === 'customers' && typeof renderCustomers === 'function') renderCustomers();
  if (viewName === 'services' && typeof renderServices === 'function') renderServices();
  if (viewName === 'resources' && typeof renderResources === 'function') renderResources();
  if (viewName === 'settings' && typeof renderSettings === 'function') renderSettings();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function bindNavigation() {
  const nav = $('mainNav');
  if (nav) {
    nav.addEventListener('click', function (e) {
      const btn = e.target.closest('.nav-btn');
      if (btn) showView(btn.getAttribute('data-view'));
    });
  }
  const btnToday = $('btnToday');
  if (btnToday) {
    btnToday.addEventListener('click', function () {
      uiState.dashboardDate = todayStr();
      const input = $('dashboardDate');
      if (input) input.value = uiState.dashboardDate;
      uiState.calendarWeekStart = startOfWeek(todayStr());
      showView('dashboard');
    });
  }
}

/* تعبئة قوائم الموارد في عوامل التصفية */
function populateResourceFilters() {
  const options = '<option value="all">كل الموارد</option>' + state.resources.map(function (r) {
    return '<option value="' + escapeHtml(r.id) + '">' + escapeHtml(r.name) + (r.active === false ? ' (غير متاح)' : '') + '</option>';
  }).join('');
  const calendarFilter = $('calendarResourceFilter');
  if (calendarFilter) {
    const prev = calendarFilter.value || uiState.calendarResourceId || 'all';
    calendarFilter.innerHTML = options;
    calendarFilter.value = state.resources.some(function (r) { return r.id === prev; }) ? prev : 'all';
  }
  const bookingFilter = $('bookingResourceFilter');
  if (bookingFilter) {
    const prevB = bookingFilter.value || 'all';
    bookingFilter.innerHTML = options;
    bookingFilter.value = state.resources.some(function (r) { return r.id === prevB; }) ? prevB : 'all';
  }
}

/* لوحة اليوم */
function getBookingsForDate(dateStr) {
  return state.bookings.filter(function (b) { return b.date === dateStr; }).sort(compareBookings);
}
function renderDashboard() {
  const dateInput = $('dashboardDate');
  if (!uiState.dashboardDate) uiState.dashboardDate = todayStr();
  if (dateInput && dateInput.value !== uiState.dashboardDate) dateInput.value = uiState.dashboardDate;
  const label = $('dashboardDateLabel');
  if (label) label.textContent = formatDateAr(uiState.dashboardDate) + (isToday(uiState.dashboardDate) ? ' - اليوم' : '');
  const statusFilterEl = $('todayStatusFilter');
  const statusFilter = statusFilterEl ? statusFilterEl.value : 'all';
  const dayBookings = getBookingsForDate(uiState.dashboardDate);
  const active = dayBookings.filter(function (b) { return b.status !== 'cancelled'; });
  const revenue = active.reduce(function (sum, b) { return sum + (Number(b.price) || 0); }, 0);
  const attended = dayBookings.filter(function (b) { return b.status === 'attended'; }).length;
  const nowMins = new Date().getHours() * 60 + new Date().getMinutes();
  const upcoming = dayBookings.filter(function (b) {
    return b.status === 'confirmed' && (!isToday(b.date) || timeToMinutes(b.time) >= nowMins);
  }).length;
  if ($('todayCount')) $('todayCount').textContent = String(dayBookings.length);
  if ($('todayRevenue')) $('todayRevenue').textContent = formatMoney(revenue);
  if ($('todayAttended')) $('todayAttended').textContent = String(attended);
  if ($('todayUpcoming')) $('todayUpcoming').textContent = String(upcoming);
  const filtered = statusFilter === 'all' ? dayBookings : dayBookings.filter(function (b) { return b.status === statusFilter; });
  const list = $('todayBookingsList');
  const empty = $('todayEmptyState');
  if (list) list.innerHTML = filtered.map(bookingCardHtml).join('');
  if (empty) empty.classList.toggle('hidden', filtered.length > 0);
}
function bindDashboard() {
  const dateInput = $('dashboardDate');
  if (dateInput) {
    dateInput.addEventListener('change', function () {
      uiState.dashboardDate = dateInput.value || todayStr();
      renderDashboard();
    });
  }
  const filter = $('todayStatusFilter');
  if (filter) filter.addEventListener('change', renderDashboard);
}

/* التقويم الأسبوعي */
function renderCalendar() {
  if (!uiState.calendarWeekStart) uiState.calendarWeekStart = startOfWeek(todayStr());
  const filterEl = $('calendarResourceFilter');
  const resourceId = filterEl ? filterEl.value : (uiState.calendarResourceId || 'all');
  uiState.calendarResourceId = resourceId;
  const start = strToDate(uiState.calendarWeekStart);
  const end = addDays(start, 6);
  const label = $('weekRangeLabel');
  if (label && start && end) {
    label.textContent = 'من ' + formatDateShort(dateToStr(start)) + ' إلى ' + formatDateShort(dateToStr(end));
  }
  const container = $('weeklyCalendar');
  if (!container) return;
  let html = '';
  for (let i = 0; i < 7; i++) {
    const day = addDays(start, i);
    const dayStr = dateToStr(day);
    const dayBookings = getBookingsForDate(dayStr).filter(function (b) {
      return resourceId === 'all' || b.resourceId === resourceId;
    });
    html += '<div class="calendar-day' + (isToday(dayStr) ? ' today' : '') + '">' +
      '<div class="calendar-day-header"><span>' + escapeHtml(DAY_NAMES_AR[day.getDay()]) + '<br><span class="calendar-day-date">' + escapeHtml(formatDateShort(dayStr)) + '</span></span>' +
      '<span class="calendar-day-count">' + dayBookings.length + '</span></div>';
    if (dayBookings.length === 0) {
      html += '<p class="calendar-empty">لا توجد حجوزات</p>';
    } else {
      dayBookings.forEach(function (b) {
        const customer = getCustomerById(b.customerId);
        const service = getServiceById(b.serviceId);
        const resource = getResourceById(b.resourceId);
        html += '<button type="button" class="calendar-booking status-' + escapeHtml(b.status) + '" data-action="edit-booking" data-id="' + escapeHtml(b.id) + '">' +
          '<strong>' + escapeHtml(formatTimeAr(b.time)) + ' - ' + escapeHtml(customer ? customer.name : 'عميل') + '</strong>' +
          '<span>' + escapeHtml(service ? service.name : '') + (resource && resourceId === 'all' ? ' - ' + escapeHtml(resource.name) : '') + '</span>' +
        '</button>';
      });
    }
    html += '</div>';
  }
  container.innerHTML = html;
}
function bindCalendar() {
  const prev = $('btnPrevWeek');
  const next = $('btnNextWeek');
  const thisWeek = $('btnThisWeek');
  if (prev) prev.addEventListener('click', function () {
    uiState.calendarWeekStart = addDaysStr(uiState.calendarWeekStart || todayStr(), -7);
    renderCalendar();
  });
  if (next) next.addEventListener('click', function () {
    uiState.calendarWeekStart = addDaysStr(uiState.calendarWeekStart || todayStr(), 7);
    renderCalendar();
  });
  if (thisWeek) thisWeek.addEventListener('click', function () {
    uiState.calendarWeekStart = startOfWeek(todayStr());
    renderCalendar();
  });
  const filter = $('calendarResourceFilter');
  if (filter) filter.addEventListener('change', renderCalendar);
}

/* الإحصائيات */
function getPeriodRange(period) {
  const today = strToDate(todayStr());
  if (period === 'month') {
    const start = new Date(today.getFullYear(), today.getMonth(), 1);
    const end = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    return { start: dateToStr(start), end: dateToStr(end), label: 'هذا الشهر' };
  }
  if (period === 'all') {
    return { start: '0000-01-01', end: '9999-12-31', label: 'كل الوقت' };
  }
  const startStr = startOfWeek(todayStr());
  return { start: startStr, end: addDaysStr(startStr, 6), label: 'هذا الأسبوع' };
}
function renderStats() {
  const periodEl = $('statsPeriod');
  const period = periodEl ? periodEl.value : (uiState.statsPeriod || 'week');
  uiState.statsPeriod = period;
  const range = getPeriodRange(period);
  const inRange = state.bookings.filter(function (b) { return b.date >= range.start && b.date <= range.end; });
  const nonCancelled = inRange.filter(function (b) { return b.status !== 'cancelled'; });
  const revenue = nonCancelled.reduce(function (sum, b) { return sum + (Number(b.price) || 0); }, 0);
  const attendedCount = inRange.filter(function (b) { return b.status === 'attended'; }).length;
  const noshowCount = inRange.filter(function (b) { return b.status === 'noshow'; }).length;
  const cancelledCount = inRange.filter(function (b) { return b.status === 'cancelled'; }).length;
  const decided = attendedCount + noshowCount;
  const noshowRate = decided > 0 ? Math.round((noshowCount / decided) * 100) : 0;
  const attendanceRate = decided > 0 ? Math.round((attendedCount / decided) * 100) : 0;
  if ($('statBookingsLabel')) $('statBookingsLabel').textContent = 'حجوزات ' + (period === 'week' ? 'الأسبوع' : period === 'month' ? 'الشهر' : 'كل الوقت');
  if ($('statRevenueLabel')) $('statRevenueLabel').textContent = 'إيراد ' + (period === 'week' ? 'الأسبوع' : period === 'month' ? 'الشهر' : 'كل الوقت');
  if ($('statWeekBookings')) $('statWeekBookings').textContent = String(inRange.length);
  if ($('statWeekRevenue')) $('statWeekRevenue').textContent = formatMoney(revenue);
  if ($('statNoShowRate')) $('statNoShowRate').textContent = String(noshowRate);
  if ($('statAttendanceRate')) $('statAttendanceRate').textContent = String(attendanceRate);
  if ($('statCancelledCount')) $('statCancelledCount').textContent = String(cancelledCount);
  if ($('statTotalCustomers')) $('statTotalCustomers').textContent = String(state.customers.length);
  const byResource = $('statsByResource');
  if (byResource) {
    if (state.resources.length === 0) {
      byResource.innerHTML = '<p class="empty-text">لا توجد موارد بعد</p>';
    } else {
      byResource.innerHTML = state.resources.map(function (r) {
        const list = inRange.filter(function (b) { return b.resourceId === r.id && b.status !== 'cancelled'; });
        const rev = list.reduce(function (s, b) { return s + (Number(b.price) || 0); }, 0);
        return '<div class="breakdown-row"><span class="breakdown-row-label">' + escapeHtml(r.name) + ' (' + list.length + ' حجز)</span><span class="breakdown-row-value">' + escapeHtml(formatMoney(rev)) + ' جنيه</span></div>';
      }).join('');
    }
  }
  const byService = $('statsByService');
  if (byService) {
    if (state.services.length === 0) {
      byService.innerHTML = '<p class="empty-text">لا توجد خدمات بعد</p>';
    } else {
      byService.innerHTML = state.services.map(function (s) {
        const count = inRange.filter(function (b) { return b.serviceId === s.id && b.status !== 'cancelled'; }).length;
        return '<div class="breakdown-row"><span class="breakdown-row-label">' + escapeHtml(s.name) + '</span><span class="breakdown-row-value">' + count + ' حجز</span></div>';
      }).join('');
    }
  }
}
function updateStats() {
  renderStats();
}
function bindStats() {
  const period = $('statsPeriod');
  if (period) period.addEventListener('change', renderStats);
}

/* تحديث شامل للشاشات الأساسية */
function renderHeader() {
  const nameEl = $('businessNameDisplay');
  if (nameEl && state && state.settings) nameEl.textContent = state.settings.businessName || 'اسم النشاط التجاري';
}
function renderAll() {
  renderHeader();
  populateResourceFilters();
  renderDashboard();
  renderCalendar();
  renderStats();
  if (typeof renderBookings === 'function') renderBookings();
  if (typeof renderCustomers === 'function') renderCustomers();
  if (typeof renderServices === 'function') renderServices();
  if (typeof renderResources === 'function') renderResources();
  if (typeof updateDataInfo === 'function') updateDataInfo();
}

// END PART 1

/* نظام إدارة الحجوزات - الجزء الثاني */
/* نماذج و Modals وإدارة البيانات وواتساب وتصدير واستيراد و Init */

let confirmCallback = null;
let returnToBookingAfterCustomer = false;
let savedBookingFormValues = null;

/* النوافذ المنبثقة */
function openModal(modalId) {
  const modal = $(modalId);
  if (modal) modal.classList.remove('hidden');
}
function closeModal(modalId) {
  const modal = $(modalId);
  if (modal) modal.classList.add('hidden');
}
function bindModals() {
  $all('[data-close-modal]').forEach(function (el) {
    el.addEventListener('click', function () {
      closeModal(el.getAttribute('data-close-modal'));
    });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      ['bookingModal', 'customerModal', 'serviceModal', 'resourceModal', 'confirmModal'].forEach(closeModal);
    }
  });
}
function openConfirm(message, onYes) {
  confirmCallback = typeof onYes === 'function' ? onYes : null;
  if ($('confirmMessage')) $('confirmMessage').textContent = message;
  openModal('confirmModal');
}
function bindConfirmModal() {
  if ($('btnConfirmYes')) $('btnConfirmYes').addEventListener('click', function () {
    const cb = confirmCallback;
    confirmCallback = null;
    closeModal('confirmModal');
    if (cb) cb();
  });
  if ($('btnConfirmNo')) $('btnConfirmNo').addEventListener('click', function () {
    confirmCallback = null;
    closeModal('confirmModal');
  });
}

/* واتساب */
function normalizeEgyptPhone(phone) {
  let digits = String(phone || '').replace(/\D/g, '');
  if (digits.indexOf('0020') === 0) digits = digits.slice(2);
  if (digits.indexOf('20') === 0) return digits;
  if (digits.charAt(0) === '0') return '20' + digits.slice(1);
  if (digits.length === 10 && digits.charAt(0) === '1') return '20' + digits;
  return digits;
}
function applyWhatsappTemplate(template, booking) {
  const customer = getCustomerById(booking.customerId);
  const service = getServiceById(booking.serviceId);
  const resource = getResourceById(booking.resourceId);
  return String(template || '')
    .replace(/\{العميل\}/g, customer ? customer.name : '')
    .replace(/\{الخدمة\}/g, service ? service.name : '')
    .replace(/\{التاريخ\}/g, formatDateAr(booking.date))
    .replace(/\{الوقت\}/g, formatTimeAr(booking.time))
    .replace(/\{المورد\}/g, resource ? resource.name : '')
    .replace(/\{السعر\}/g, formatMoney(booking.price))
    .replace(/\{النشاط\}/g, state.settings.businessName || '');
}
function buildWhatsappMessage(booking, kind) {
  const template = kind === 'reminder' ? state.settings.whatsappReminderTemplate : state.settings.whatsappConfirmTemplate;
  return applyWhatsappTemplate(template, booking);
}
function openWhatsappForBooking(bookingId, kind) {
  const booking = getBookingById(bookingId);
  if (!booking) return;
  const customer = getCustomerById(booking.customerId);
  if (!customer || !customer.phone) { showToast('رقم هاتف العميل غير موجود', 'error'); return; }
  const phone = normalizeEgyptPhone(customer.phone);
  if (!phone || phone.length < 11) { showToast('رقم هاتف العميل غير صحيح', 'error'); return; }
  const url = 'https://wa.me/' + phone + '?text=' + encodeURIComponent(buildWhatsappMessage(booking, kind));
  window.open(url, '_blank', 'noopener');
}
function whatsappUrlForCustomer(customer) {
  if (!customer || !customer.phone) return '#';
  return 'https://wa.me/' + normalizeEgyptPhone(customer.phone) + '?text=' + encodeURIComponent('أهلا ' + customer.name + '، معك ' + (state.settings.businessName || '') + '.');
}

/* اقتراح أقرب وقت متاح لنفس المورد */
function findNextAvailableSlot(resourceId, date, time, duration, excludeBookingId) {
  const workStart = timeToMinutes(state.settings.workStart || '09:00');
  const workEnd = timeToMinutes(state.settings.workEnd || '22:00');
  const dur = Number(duration) || 30;
  for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
    const checkDate = dayOffset === 0 ? date : addDaysStr(date, dayOffset);
    let startMins = dayOffset === 0 ? timeToMinutes(time) : workStart;
    if (startMins < workStart) startMins = workStart;
    startMins = Math.ceil(startMins / 15) * 15;
    for (let m = startMins; m + dur <= workEnd; m += 15) {
      const candidateTime = minutesToTime(m);
      if (dayOffset === 0 && candidateTime === time) continue;
      if (!hasConflict(resourceId, checkDate, candidateTime, dur, excludeBookingId)) {
        return { date: checkDate, time: candidateTime };
      }
    }
  }
  return null;
}
function checkBookingConflictLive() {
  const warning = $('bookingConflictWarning');
  if (!warning) return null;
  const resourceId = $('bookingResource').value;
  const date = $('bookingDate').value;
  const time = $('bookingTime').value;
  const duration = Number($('bookingDuration').value) || 0;
  const bookingId = $('bookingId').value || null;
  const status = $('bookingStatus').value;
  warning.classList.add('hidden');
  warning.innerHTML = '';
  if (!resourceId || !date || !time || !duration || status === 'cancelled') return null;
  const conflict = findConflict(resourceId, date, time, duration, bookingId);
  if (!conflict) return null;
  const slot = findNextAvailableSlot(resourceId, date, time, duration, bookingId);
  warning.innerHTML = escapeHtml(describeConflict(conflict)) +
    (slot ? '<br>أقرب وقت متاح لنفس المورد: ' + escapeHtml(formatDateAr(slot.date)) + ' الساعة ' + escapeHtml(formatTimeAr(slot.time)) +
      ' <button type="button" class="btn btn-primary btn-sm" id="btnApplySuggestedSlot">استخدام هذا الوقت</button>' : '<br>لا يوجد وقت متاح لنفس المورد خلال 7 أيام ضمن ساعات العمل.');
  warning.classList.remove('hidden');
  const applyBtn = $('btnApplySuggestedSlot');
  if (applyBtn && slot) applyBtn.addEventListener('click', function () {
    $('bookingDate').value = slot.date;
    $('bookingTime').value = slot.time;
    checkBookingConflictLive();
  });
  return conflict;
}

/* نموذج الحجز */
function populateBookingSelects(selectedCustomerId, selectedServiceId, selectedResourceId) {
  const customerSel = $('bookingCustomer');
  const serviceSel = $('bookingService');
  const resourceSel = $('bookingResource');
  customerSel.innerHTML = state.customers.length === 0 ? '<option value="">لا يوجد عملاء - أضف عميلا أولا</option>' :
    state.customers.map(function (c) { return '<option value="' + escapeHtml(c.id) + '">' + escapeHtml(c.name) + ' - ' + escapeHtml(c.phone) + '</option>'; }).join('');
  serviceSel.innerHTML = activeServices().length === 0 ? '<option value="">لا توجد خدمات متاحة</option>' :
    activeServices().map(function (s) { return '<option value="' + escapeHtml(s.id) + '">' + escapeHtml(s.name) + ' - ' + escapeHtml(formatMoney(s.price)) + ' جنيه (' + escapeHtml(s.duration) + ' دقيقة)</option>'; }).join('');
  resourceSel.innerHTML = activeResources().length === 0 ? '<option value="">لا توجد موارد متاحة</option>' :
    activeResources().map(function (r) { return '<option value="' + escapeHtml(r.id) + '">' + escapeHtml(r.name) + '</option>'; }).join('');
  if (selectedCustomerId) customerSel.value = selectedCustomerId;
  if (selectedServiceId) serviceSel.value = selectedServiceId;
  if (selectedResourceId) resourceSel.value = selectedResourceId;
}
function syncBookingFromService() {
  const service = getServiceById($('bookingService').value);
  if (service) {
    $('bookingPrice').value = service.price;
    $('bookingDuration').value = service.duration;
  }
  checkBookingConflictLive();
}
function captureBookingFormValues() {
  return {
    id: $('bookingId').value, customerId: $('bookingCustomer').value, serviceId: $('bookingService').value,
    resourceId: $('bookingResource').value, date: $('bookingDate').value, time: $('bookingTime').value,
    duration: $('bookingDuration').value, price: $('bookingPrice').value, status: $('bookingStatus').value, notes: $('bookingNotes').value
  };
}
function restoreBookingFormValues(values) {
  if (!values) return;
  populateBookingSelects(values.customerId, values.serviceId, values.resourceId);
  $('bookingId').value = values.id || '';
  $('bookingDate').value = values.date || todayStr();
  $('bookingTime').value = values.time || '10:00';
  $('bookingDuration').value = values.duration || 30;
  $('bookingPrice').value = values.price || 0;
  $('bookingStatus').value = values.status || 'confirmed';
  $('bookingNotes').value = values.notes || '';
}
function openBookingModal(bookingId, presetCustomerId, presetDate) {
  if (state.customers.length === 0) { showToast('أضف عميلا أولا قبل إنشاء حجز', 'error'); openCustomerModal(null); return; }
  if (activeServices().length === 0) { showToast('أضف خدمة متاحة أولا', 'error'); return; }
  if (activeResources().length === 0) { showToast('أضف موردا متاحا أولا', 'error'); return; }
  const booking = bookingId ? getBookingById(bookingId) : null;
  $('bookingModalTitle').textContent = booking ? 'تعديل الحجز' : 'حجز جديد';
  $('bookingConflictWarning').classList.add('hidden');
  $('bookingSuccessMessage').classList.add('hidden');
  $('btnDeleteBooking').classList.toggle('hidden', !booking);
  if (booking) {
    populateBookingSelects(booking.customerId, booking.serviceId, booking.resourceId);
    $('bookingId').value = booking.id;
    $('bookingDate').value = booking.date;
    $('bookingTime').value = booking.time;
    $('bookingDuration').value = booking.duration;
    $('bookingPrice').value = booking.price;
    $('bookingStatus').value = booking.status;
    $('bookingNotes').value = booking.notes || '';
  } else {
    populateBookingSelects(presetCustomerId || null, activeServices()[0].id, activeResources()[0].id);
    $('bookingId').value = '';
    $('bookingDate').value = presetDate || uiState.dashboardDate || todayStr();
    $('bookingTime').value = '10:00';
    $('bookingStatus').value = 'confirmed';
    $('bookingNotes').value = '';
    syncBookingFromService();
  }
  checkBookingConflictLive();
  openModal('bookingModal');
}
function handleBookingSubmit(e) {
  e.preventDefault();
  const id = $('bookingId').value || '';
  const data = {
    customerId: $('bookingCustomer').value, serviceId: $('bookingService').value, resourceId: $('bookingResource').value,
    date: $('bookingDate').value, time: $('bookingTime').value,
    duration: Number($('bookingDuration').value), price: Number($('bookingPrice').value),
    status: $('bookingStatus').value, notes: $('bookingNotes').value.trim()
  };
  if (!data.customerId || !data.serviceId || !data.resourceId || !data.date || !data.time) { showToast('برجاء إكمال العميل والخدمة والمورد والتاريخ والوقت', 'error'); return; }
  if (!data.duration || data.duration < 5) { showToast('مدة الحجز يجب أن تكون 5 دقائق على الأقل', 'error'); return; }
  if (isNaN(data.price) || data.price < 0) { showToast('سعر الحجز غير صحيح', 'error'); return; }
  if (data.status !== 'cancelled') {
    const conflict = findConflict(data.resourceId, data.date, data.time, data.duration, id || null);
    if (conflict) { checkBookingConflictLive(); showToast('يوجد تعارض في المواعيد لنفس المورد', 'error'); return; }
  }
  if (id) {
    const existing = getBookingById(id);
    if (existing) Object.assign(existing, data);
    showToast('تم تعديل الحجز بنجاح', 'success');
  } else {
    state.bookings.push(Object.assign({ id: uid('bok'), createdAt: new Date().toISOString() }, data));
    showToast('تم حفظ الحجز بنجاح', 'success');
  }
  saveData();
  closeModal('bookingModal');
  uiState.dashboardDate = data.date;
  uiState.calendarWeekStart = startOfWeek(data.date);
  renderAll();
}
function bindBookingForm() {
  if ($('bookingForm')) $('bookingForm').addEventListener('submit', handleBookingSubmit);
  if ($('bookingService')) $('bookingService').addEventListener('change', syncBookingFromService);
  ['bookingResource', 'bookingDate', 'bookingTime', 'bookingDuration', 'bookingStatus'].forEach(function (id) {
    if ($(id)) $(id).addEventListener('change', checkBookingConflictLive);
  });
  if ($('btnDeleteBooking')) $('btnDeleteBooking').addEventListener('click', function () {
    const id = $('bookingId').value;
    if (!id) return;
    openConfirm('سيتم حذف هذا الحجز نهائيا. هل أنت متأكد؟', function () {
      state.bookings = state.bookings.filter(function (b) { return b.id !== id; });
      saveData(); closeModal('bookingModal'); renderAll(); showToast('تم حذف الحجز', 'success');
    });
  });
  if ($('btnQuickAddCustomer')) $('btnQuickAddCustomer').addEventListener('click', function () {
    savedBookingFormValues = captureBookingFormValues();
    returnToBookingAfterCustomer = true;
    closeModal('bookingModal');
    openCustomerModal(null);
  });
  const openNew = function () { openBookingModal(null); };
  if ($('btnNewBookingHeader')) $('btnNewBookingHeader').addEventListener('click', openNew);
  if ($('btnNewBookingEmpty')) $('btnNewBookingEmpty').addEventListener('click', openNew);
  if ($('btnNewBookingBookings')) $('btnNewBookingBookings').addEventListener('click', openNew);
  if ($('btnNewBookingForCustomer')) $('btnNewBookingForCustomer').addEventListener('click', function () {
    if (uiState.selectedCustomerId) openBookingModal(null, uiState.selectedCustomerId);
  });
}

/* كل الحجوزات */
function renderBookings() {
  const search = ($('bookingSearch') ? $('bookingSearch').value : '').trim().toLowerCase();
  const from = $('bookingDateFrom') ? $('bookingDateFrom').value : '';
  const to = $('bookingDateTo') ? $('bookingDateTo').value : '';
  const status = $('bookingStatusFilter') ? $('bookingStatusFilter').value : 'all';
  const resourceId = $('bookingResourceFilter') ? $('bookingResourceFilter').value : 'all';
  const sort = $('bookingSort') ? $('bookingSort').value : 'dateAsc';
  let list = state.bookings.slice();
  if (from) list = list.filter(function (b) { return b.date >= from; });
  if (to) list = list.filter(function (b) { return b.date <= to; });
  if (status !== 'all') list = list.filter(function (b) { return b.status === status; });
  if (resourceId !== 'all') list = list.filter(function (b) { return b.resourceId === resourceId; });
  if (search) list = list.filter(function (b) {
    const c = getCustomerById(b.customerId); const s = getServiceById(b.serviceId); const r = getResourceById(b.resourceId);
    return ((c && (c.name.toLowerCase().indexOf(search) > -1 || c.phone.indexOf(search) > -1)) ||
      (s && s.name.toLowerCase().indexOf(search) > -1) || (r && r.name.toLowerCase().indexOf(search) > -1));
  });
  if (sort === 'dateAsc') list.sort(compareBookings);
  if (sort === 'dateDesc') list.sort(function (a, b) { return compareBookings(b, a); });
  if (sort === 'priceDesc') list.sort(function (a, b) { return b.price - a.price; });
  if (sort === 'priceAsc') list.sort(function (a, b) { return a.price - b.price; });
  if ($('bookingsCount')) $('bookingsCount').textContent = list.length + ' حجز';
  if ($('bookingsList')) $('bookingsList').innerHTML = list.map(bookingCardHtml).join('');
  if ($('bookingsEmptyState')) $('bookingsEmptyState').classList.toggle('hidden', list.length > 0);
}
function bindBookingsFilters() {
  ['bookingSearch', 'bookingDateFrom', 'bookingDateTo', 'bookingStatusFilter', 'bookingResourceFilter', 'bookingSort'].forEach(function (id) {
    if ($(id)) { $(id).addEventListener('input', renderBookings); $(id).addEventListener('change', renderBookings); }
  });
}

/* العملاء */
function customerCardHtml(customer) {
  const list = state.bookings.filter(function (b) { return b.customerId === customer.id; });
  const spent = list.filter(function (b) { return b.status === 'attended'; }).reduce(function (s, b) { return s + (Number(b.price) || 0); }, 0);
  return '<article class="customer-card' + (uiState.selectedCustomerId === customer.id ? ' card-selected' : '') + '" data-customer-id="' + escapeHtml(customer.id) + '">' +
    '<div class="customer-card-header"><h3 class="customer-card-title">' + escapeHtml(customer.name) + '</h3><span class="customer-card-meta">' + list.length + ' حجز</span></div>' +
    '<div class="customer-card-body"><span>هاتف: ' + escapeHtml(customer.phone) + '</span><span>إجمالي حضور مدفوع: ' + escapeHtml(formatMoney(spent)) + ' جنيه</span>' +
    (customer.notes ? '<span>' + escapeHtml(customer.notes) + '</span>' : '') + '</div>' +
    '<div class="customer-card-actions">' +
      '<button type="button" class="btn btn-primary btn-sm" data-action="view-customer" data-id="' + escapeHtml(customer.id) + '">عرض السجل</button>' +
      '<button type="button" class="btn btn-outline btn-sm" data-action="edit-customer" data-id="' + escapeHtml(customer.id) + '">تعديل</button>' +
      '<button type="button" class="btn btn-outline btn-sm" data-action="new-booking-customer" data-id="' + escapeHtml(customer.id) + '">حجز جديد</button>' +
      '<a class="btn btn-whatsapp btn-sm" href="' + escapeHtml(whatsappUrlForCustomer(customer)) + '" target="_blank" rel="noopener">واتساب</a>' +
    '</div></article>';
}
function renderCustomers() {
  const search = ($('customerSearch') ? $('customerSearch').value : '').trim().toLowerCase();
  let list = state.customers.slice().sort(function (a, b) { return a.name.localeCompare(b.name, 'ar'); });
  if (search) list = list.filter(function (c) { return c.name.toLowerCase().indexOf(search) > -1 || c.phone.indexOf(search) > -1; });
  if ($('customersCount')) $('customersCount').textContent = list.length + ' عميل';
  if ($('customersList')) $('customersList').innerHTML = list.map(customerCardHtml).join('');
  if ($('customersEmptyState')) $('customersEmptyState').classList.toggle('hidden', list.length > 0);
  if (uiState.selectedCustomerId && getCustomerById(uiState.selectedCustomerId)) renderCustomerDetail();
  else if ($('customerDetail')) $('customerDetail').classList.add('hidden');
}
function renderCustomerDetail() {
  const customer = getCustomerById(uiState.selectedCustomerId);
  if (!customer) return;
  const list = state.bookings.filter(function (b) { return b.customerId === customer.id; }).sort(compareBookings);
  const spent = list.filter(function (b) { return b.status !== 'cancelled'; }).reduce(function (s, b) { return s + (Number(b.price) || 0); }, 0);
  $('customerDetail').classList.remove('hidden');
  $('customerDetailName').textContent = customer.name;
  $('customerDetailPhone').textContent = customer.phone;
  $('customerDetailNotes').textContent = customer.notes || '';
  $('customerDetailTotal').textContent = String(list.length);
  $('customerDetailSpent').textContent = formatMoney(spent);
  $('customerDetailNoShow').textContent = String(list.filter(function (b) { return b.status === 'noshow'; }).length);
  const link = $('customerWhatsappLink');
  if (link) { link.href = whatsappUrlForCustomer(customer); link.classList.remove('hidden'); }
  if ($('customerBookingsList')) $('customerBookingsList').innerHTML = list.map(bookingCardHtml).join('');
  if ($('customerBookingsEmpty')) $('customerBookingsEmpty').classList.toggle('hidden', list.length > 0);
}
function selectCustomer(customerId) {
  uiState.selectedCustomerId = customerId;
  renderCustomers();
  renderCustomerDetail();
}
function openCustomerModal(customerId) {
  const customer = customerId ? getCustomerById(customerId) : null;
  $('customerModalTitle').textContent = customer ? 'تعديل عميل' : 'إضافة عميل';
  $('btnDeleteCustomer').classList.toggle('hidden', !customer);
  $('customerId').value = customer ? customer.id : '';
  $('customerName').value = customer ? customer.name : '';
  $('customerPhone').value = customer ? customer.phone : '';
  $('customerNotes').value = customer ? (customer.notes || '') : '';
  openModal('customerModal');
}
function bindCustomers() {
  if ($('btnAddCustomer')) $('btnAddCustomer').addEventListener('click', function () { openCustomerModal(null); });
  if ($('customerSearch')) $('customerSearch').addEventListener('input', renderCustomers);
  if ($('btnCloseCustomerDetail')) $('btnCloseCustomerDetail').addEventListener('click', function () {
    uiState.selectedCustomerId = null; $('customerDetail').classList.add('hidden'); renderCustomers();
  });
  if ($('btnEditCustomerDetail')) $('btnEditCustomerDetail').addEventListener('click', function () {
    if (uiState.selectedCustomerId) openCustomerModal(uiState.selectedCustomerId);
  });
  if ($('customerForm')) $('customerForm').addEventListener('submit', function (e) {
    e.preventDefault();
    const id = $('customerId').value || '';
    const name = $('customerName').value.trim();
    const phone = $('customerPhone').value.trim();
    const notes = $('customerNotes').value.trim();
    if (!name) { showToast('اسم العميل مطلوب', 'error'); return; }
    if (!phone || normalizeEgyptPhone(phone).length < 11) { showToast('برجاء إدخال رقم هاتف مصري صحيح يبدأ بـ 01', 'error'); return; }
    const duplicate = state.customers.find(function (c) { return c.phone === phone && c.id !== id; });
    if (duplicate) { showToast('رقم الهاتف مسجل لعميل آخر: ' + duplicate.name, 'error'); return; }
    let savedId = id;
    if (id) {
      const existing = getCustomerById(id); if (existing) Object.assign(existing, { name: name, phone: phone, notes: notes });
      showToast('تم تعديل بيانات العميل', 'success');
    } else {
      savedId = uid('cus');
      state.customers.push({ id: savedId, name: name, phone: phone, notes: notes });
      showToast('تمت إضافة العميل', 'success');
    }
    saveData(); closeModal('customerModal');
    if (returnToBookingAfterCustomer) {
      returnToBookingAfterCustomer = false;
      const values = savedBookingFormValues || {};
      values.customerId = savedId; savedBookingFormValues = null;
      renderAll(); openBookingModal(values.id || null); restoreBookingFormValues(values);
    } else {
      uiState.selectedCustomerId = savedId; renderAll();
    }
  });
  if ($('btnDeleteCustomer')) $('btnDeleteCustomer').addEventListener('click', function () {
    const id = $('customerId').value; if (!id) return;
    const count = state.bookings.filter(function (b) { return b.customerId === id; }).length;
    openConfirm(count > 0 ? 'هذا العميل لديه ' + count + ' حجز في السجل. حذف العميل لن يحذف الحجوزات لكنها ستظهر بدون عميل. هل أنت متأكد؟' : 'سيتم حذف هذا العميل نهائيا. هل أنت متأكد؟', function () {
      state.customers = state.customers.filter(function (c) { return c.id !== id; });
      if (uiState.selectedCustomerId === id) uiState.selectedCustomerId = null;
      saveData(); closeModal('customerModal'); renderAll(); showToast('تم حذف العميل', 'success');
    });
  });
}

/* الخدمات */
function serviceCardHtml(service) {
  const count = state.bookings.filter(function (b) { return b.serviceId === service.id; }).length;
  return '<article class="service-card"><div class="service-card-header"><h3 class="service-card-title">' + escapeHtml(service.name) + '</h3>' +
    '<span class="status-badge ' + (service.active === false ? 'status-cancelled' : 'status-attended') + '">' + (service.active === false ? 'غير متاحة' : 'متاحة') + '</span></div>' +
    '<div class="service-card-body"><span class="service-card-price">' + escapeHtml(formatMoney(service.price)) + ' جنيه - ' + escapeHtml(service.duration) + ' دقيقة</span>' +
    (service.description ? '<span>' + escapeHtml(service.description) + '</span>' : '') + '<span class="service-card-meta">' + count + ' حجز مرتبط</span></div>' +
    '<div class="service-card-actions"><button type="button" class="btn btn-outline btn-sm" data-action="edit-service" data-id="' + escapeHtml(service.id) + '">تعديل</button>' +
    '<button type="button" class="btn btn-outline btn-sm" data-action="toggle-service" data-id="' + escapeHtml(service.id) + '">' + (service.active === false ? 'تفعيل' : 'إيقاف') + '</button>' +
    '<button type="button" class="btn btn-danger-outline btn-sm" data-action="delete-service" data-id="' + escapeHtml(service.id) + '">حذف</button></div></article>';
}
function renderServices() {
  if ($('servicesList')) $('servicesList').innerHTML = state.services.map(serviceCardHtml).join('');
  if ($('servicesEmptyState')) $('servicesEmptyState').classList.toggle('hidden', state.services.length > 0);
}
function openServiceModal(serviceId) {
  const service = serviceId ? getServiceById(serviceId) : null;
  $('serviceModalTitle').textContent = service ? 'تعديل خدمة' : 'إضافة خدمة';
  $('btnDeleteService').classList.toggle('hidden', !service);
  $('serviceId').value = service ? service.id : '';
  $('serviceName').value = service ? service.name : '';
  $('servicePrice').value = service ? service.price : '';
  $('serviceDuration').value = service ? service.duration : 30;
  $('serviceDescription').value = service ? (service.description || '') : '';
  $('serviceActive').checked = service ? service.active !== false : true;
  openModal('serviceModal');
}
function deleteServiceById(serviceId) {
  const count = state.bookings.filter(function (b) { return b.serviceId === serviceId; }).length;
  openConfirm(count > 0 ? 'هذه الخدمة مرتبطة بـ ' + count + ' حجز. الحذف سيجعلها تظهر كخدمة محذوفة في السجل. الأفضل إيقافها بدلا من حذفها. هل تريد الحذف نهائيا؟' : 'سيتم حذف هذه الخدمة نهائيا. هل أنت متأكد؟', function () {
    state.services = state.services.filter(function (s) { return s.id !== serviceId; });
    saveData(); closeModal('serviceModal'); renderAll(); showToast('تم حذف الخدمة', 'success');
  });
}
function bindServices() {
  if ($('btnAddService')) $('btnAddService').addEventListener('click', function () { openServiceModal(null); });
  if ($('serviceForm')) $('serviceForm').addEventListener('submit', function (e) {
    e.preventDefault();
    const id = $('serviceId').value || '';
    const name = $('serviceName').value.trim();
    const price = Number($('servicePrice').value);
    const duration = Number($('serviceDuration').value);
    if (!name) { showToast('اسم الخدمة مطلوب', 'error'); return; }
    if (isNaN(price) || price < 0) { showToast('سعر الخدمة غير صحيح', 'error'); return; }
    if (!duration || duration < 5) { showToast('مدة الخدمة يجب أن تكون 5 دقائق على الأقل', 'error'); return; }
    const data = { name: name, price: price, duration: duration, description: $('serviceDescription').value.trim(), active: $('serviceActive').checked };
    if (id) { const existing = getServiceById(id); if (existing) Object.assign(existing, data); showToast('تم تعديل الخدمة', 'success'); }
    else { state.services.push(Object.assign({ id: uid('srv') }, data)); showToast('تمت إضافة الخدمة', 'success'); }
    saveData(); closeModal('serviceModal'); renderAll();
  });
  if ($('btnDeleteService')) $('btnDeleteService').addEventListener('click', function () { if ($('serviceId').value) deleteServiceById($('serviceId').value); });
}

/* الموارد */
function resourceCardHtml(resource) {
  const count = state.bookings.filter(function (b) { return b.resourceId === resource.id; }).length;
  const todayCount = state.bookings.filter(function (b) { return b.resourceId === resource.id && b.date === todayStr() && b.status !== 'cancelled'; }).length;
  return '<article class="resource-card"><div class="resource-card-header"><h3 class="resource-card-title">' + escapeHtml(resource.name) + '</h3>' +
    '<span class="status-badge ' + (resource.active === false ? 'status-cancelled' : 'status-attended') + '">' + (resource.active === false ? 'غير متاح' : 'متاح') + '</span></div>' +
    '<div class="resource-card-body"><span class="resource-card-type">' + escapeHtml(RESOURCE_TYPE_LABELS[resource.type] || 'أخرى') + '</span>' +
    '<span class="resource-card-meta">' + count + ' حجز إجمالا - ' + todayCount + ' حجز اليوم</span></div>' +
    '<div class="resource-card-actions"><button type="button" class="btn btn-outline btn-sm" data-action="edit-resource" data-id="' + escapeHtml(resource.id) + '">تعديل</button>' +
    '<button type="button" class="btn btn-outline btn-sm" data-action="toggle-resource" data-id="' + escapeHtml(resource.id) + '">' + (resource.active === false ? 'تفعيل' : 'إيقاف') + '</button>' +
    '<button type="button" class="btn btn-danger-outline btn-sm" data-action="delete-resource" data-id="' + escapeHtml(resource.id) + '">حذف</button></div></article>';
}
function renderResources() {
  if ($('resourcesList')) $('resourcesList').innerHTML = state.resources.map(resourceCardHtml).join('');
  if ($('resourcesEmptyState')) $('resourcesEmptyState').classList.toggle('hidden', state.resources.length > 0);
}
function openResourceModal(resourceId) {
  const resource = resourceId ? getResourceById(resourceId) : null;
  $('resourceModalTitle').textContent = resource ? 'تعديل مورد' : 'إضافة مورد';
  $('btnDeleteResource').classList.toggle('hidden', !resource);
  $('resourceId').value = resource ? resource.id : '';
  $('resourceName').value = resource ? resource.name : '';
  $('resourceType').value = resource ? resource.type : 'doctor';
  $('resourceActive').checked = resource ? resource.active !== false : true;
  openModal('resourceModal');
}
function deleteResourceById(resourceId) {
  const count = state.bookings.filter(function (b) { return b.resourceId === resourceId; }).length;
  openConfirm(count > 0 ? 'هذا المورد مرتبط بـ ' + count + ' حجز. الحذف سيجعلها تظهر كمورد محذوف في السجل. الأفضل إيقافه بدلا من حذفه. هل تريد الحذف نهائيا؟' : 'سيتم حذف هذا المورد نهائيا. هل أنت متأكد؟', function () {
    state.resources = state.resources.filter(function (r) { return r.id !== resourceId; });
    saveData(); closeModal('resourceModal'); renderAll(); showToast('تم حذف المورد', 'success');
  });
}
function bindResources() {
  if ($('btnAddResource')) $('btnAddResource').addEventListener('click', function () { openResourceModal(null); });
  if ($('resourceForm')) $('resourceForm').addEventListener('submit', function (e) {
    e.preventDefault();
    const id = $('resourceId').value || '';
    const name = $('resourceName').value.trim();
    if (!name) { showToast('اسم المورد مطلوب', 'error'); return; }
    const data = { name: name, type: $('resourceType').value, active: $('resourceActive').checked };
    if (id) { const existing = getResourceById(id); if (existing) Object.assign(existing, data); showToast('تم تعديل المورد', 'success'); }
    else { state.resources.push(Object.assign({ id: uid('res') }, data)); showToast('تمت إضافة المورد', 'success'); }
    saveData(); closeModal('resourceModal'); renderAll();
  });
  if ($('btnDeleteResource')) $('btnDeleteResource').addEventListener('click', function () { if ($('resourceId').value) deleteResourceById($('resourceId').value); });
}

/* إجراءات البطاقات العامة */
function bindGlobalActions() {
  document.addEventListener('click', function (e) {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.getAttribute('data-action');
    const id = el.getAttribute('data-id');
    if (action === 'edit-booking') openBookingModal(id);
    else if (action === 'whatsapp-confirm') openWhatsappForBooking(id, 'confirm');
    else if (action === 'whatsapp-reminder') openWhatsappForBooking(id, 'reminder');
    else if (action === 'set-attended') setBookingStatus(id, 'attended');
    else if (action === 'set-noshow') setBookingStatus(id, 'noshow');
    else if (action === 'set-cancelled') openConfirm('سيتم إلغاء هذا الحجز. هل أنت متأكد؟', function () { setBookingStatus(id, 'cancelled'); });
    else if (action === 'view-customer') selectCustomer(id);
    else if (action === 'edit-customer') openCustomerModal(id);
    else if (action === 'new-booking-customer') openBookingModal(null, id);
    else if (action === 'edit-service') openServiceModal(id);
    else if (action === 'delete-service') deleteServiceById(id);
    else if (action === 'toggle-service') {
      const s = getServiceById(id); if (s) { s.active = s.active === false ? true : false; saveData(); renderAll(); showToast(s.active ? 'تم تفعيل الخدمة' : 'تم إيقاف الخدمة', 'success'); }
    }
    else if (action === 'edit-resource') openResourceModal(id);
    else if (action === 'delete-resource') deleteResourceById(id);
    else if (action === 'toggle-resource') {
      const r = getResourceById(id); if (r) { r.active = r.active === false ? true : false; saveData(); renderAll(); showToast(r.active ? 'تم تفعيل المورد' : 'تم إيقاف المورد', 'success'); }
    }
  });
}

/* الإعدادات */
function renderSettings() {
  if (!state || !$('settingsForm')) return;
  $('businessNameInput').value = state.settings.businessName || '';
  $('businessTypeInput').value = state.settings.businessType || 'clinic';
  $('businessPhoneInput').value = state.settings.businessPhone || '';
  $('businessAddressInput').value = state.settings.businessAddress || '';
  $('workStartInput').value = state.settings.workStart || '09:00';
  $('workEndInput').value = state.settings.workEnd || '22:00';
  $('whatsappConfirmTemplate').value = state.settings.whatsappConfirmTemplate || '';
  $('whatsappReminderTemplate').value = state.settings.whatsappReminderTemplate || '';
  renderHeader();
  updateDataInfo();
}
function updateDataInfo() {
  const el = $('dataInfo');
  if (!el || !state) return;
  el.textContent = 'البيانات الحالية: ' + state.bookings.length + ' حجز - ' + state.customers.length + ' عميل - ' + state.services.length + ' خدمة - ' + state.resources.length + ' مورد. الحفظ تلقائي في هذا المتصفح.';
}
function bindSettings() {
  if ($('settingsForm')) $('settingsForm').addEventListener('submit', function (e) {
    e.preventDefault();
    if (timeToMinutes($('workEndInput').value) <= timeToMinutes($('workStartInput').value)) { showToast('وقت نهاية العمل يجب أن يكون بعد وقت البداية', 'error'); return; }
    state.settings.businessName = $('businessNameInput').value.trim() || 'اسم النشاط التجاري';
    state.settings.businessType = $('businessTypeInput').value;
    state.settings.businessPhone = $('businessPhoneInput').value.trim();
    state.settings.businessAddress = $('businessAddressInput').value.trim();
    state.settings.workStart = $('workStartInput').value || '09:00';
    state.settings.workEnd = $('workEndInput').value || '22:00';
    state.settings.whatsappConfirmTemplate = $('whatsappConfirmTemplate').value;
    state.settings.whatsappReminderTemplate = $('whatsappReminderTemplate').value;
    saveData(); renderAll(); showToast('تم حفظ الإعدادات', 'success');
  });
}

/* تصدير واستيراد */
function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 800);
}
function exportJson() {
  downloadFile('bookings-backup-' + todayStr() + '.json', JSON.stringify(state, null, 2), 'application/json;charset=utf-8');
  showToast('تم تصدير نسخة JSON', 'success');
}
function csvEscape(value) {
  const str = String(value == null ? '' : value);
  return '"' + str.replace(/"/g, '""') + '"';
}
function exportCsv() {
  const rows = [['التاريخ', 'الوقت', 'وقت الانتهاء', 'العميل', 'الهاتف', 'الخدمة', 'المورد', 'السعر بالجنيه', 'المدة بالدقائق', 'الحالة', 'ملاحظات']];
  state.bookings.slice().sort(compareBookings).forEach(function (b) {
    const c = getCustomerById(b.customerId); const s = getServiceById(b.serviceId); const r = getResourceById(b.resourceId);
    rows.push([b.date, b.time, bookingEndTime(b), c ? c.name : '', c ? c.phone : '', s ? s.name : '', r ? r.name : '', b.price, b.duration, statusLabel(b.status), b.notes || '']);
  });
  const csv = '\uFEFF' + rows.map(function (row) { return row.map(csvEscape).join(','); }).join('\r\n');
  downloadFile('bookings-' + todayStr() + '.csv', csv, 'text/csv;charset=utf-8');
  showToast('تم تصدير الحجوزات CSV', 'success');
}
function handleImportFile(e) {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function () {
    try {
      const parsed = JSON.parse(String(reader.result || ''));
      if (!parsed || !Array.isArray(parsed.bookings) || !Array.isArray(parsed.customers) || !Array.isArray(parsed.services) || !Array.isArray(parsed.resources)) {
        showToast('ملف الاستيراد غير صحيح - يجب أن يكون JSON صادرا من هذا النظام', 'error'); return;
      }
      openConfirm('سيتم استبدال كل البيانات الحالية بالبيانات المستوردة (' + parsed.bookings.length + ' حجز). هل أنت متأكد؟', function () {
        state = {
          settings: Object.assign({}, createDemoData().settings, parsed.settings || {}),
          services: parsed.services, resources: parsed.resources, customers: parsed.customers, bookings: parsed.bookings
        };
        uiState.selectedCustomerId = null;
        saveData(); renderAll(); renderSettings(); showToast('تم استيراد البيانات بنجاح', 'success');
      });
    } catch (err) {
      showToast('تعذر قراءة ملف JSON', 'error');
    }
  };
  reader.readAsText(file);
}
function bindDataButtons() {
  if ($('btnExportJson')) $('btnExportJson').addEventListener('click', exportJson);
  if ($('btnExportCsv')) $('btnExportCsv').addEventListener('click', exportCsv);
  if ($('importFile')) $('importFile').addEventListener('change', handleImportFile);
  if ($('btnLoadDemo')) $('btnLoadDemo').addEventListener('click', function () {
    openConfirm('سيتم استبدال البيانات الحالية بالبيانات التجريبية. هل أنت متأكد؟', function () {
      state = createDemoData(); uiState.selectedCustomerId = null; saveData(); renderAll(); renderSettings(); showToast('تم تحميل البيانات التجريبية', 'success');
    });
  });
  if ($('btnResetData')) $('btnResetData').addEventListener('click', function () {
    openConfirm('سيتم إعادة تعيين النظام بالبيانات التجريبية من جديد. هل أنت متأكد؟', function () {
      state = createDemoData(); uiState.selectedCustomerId = null; saveData(); renderAll(); renderSettings(); showView('dashboard'); showToast('تمت إعادة التعيين', 'success');
    });
  });
  if ($('btnClearData')) $('btnClearData').addEventListener('click', function () {
    openConfirm('سيتم حذف كل الحجوزات والعملاء والخدمات والموارد نهائيا مع إبقاء الإعدادات وقوالب الرسائل. هل أنت متأكد؟', function () {
      const settingsCopy = Object.assign({}, state.settings);
      state = defaultEmptyData(); state.settings = settingsCopy;
      uiState.selectedCustomerId = null; saveData(); renderAll(); renderSettings(); showView('dashboard'); showToast('تم حذف كل البيانات', 'success');
    });
  });
}

/* التشغيل */
function initApp() {
  loadData();
  uiState.dashboardDate = todayStr();
  uiState.calendarWeekStart = startOfWeek(todayStr());
  uiState.statsPeriod = 'week';
  if ($('dashboardDate')) $('dashboardDate').value = uiState.dashboardDate;
  bindNavigation();
  bindDashboard();
  bindCalendar();
  bindStats();
  bindModals();
  bindConfirmModal();
  bindBookingForm();
  bindBookingsFilters();
  bindCustomers();
  bindServices();
  bindResources();
  bindSettings();
  bindDataButtons();
  bindGlobalActions();
  renderSettings();
  renderAll();
  showView('dashboard');
}
document.addEventListener('DOMContentLoaded', initApp);

// END PART 2
