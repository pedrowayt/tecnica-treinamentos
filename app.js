const courseName = 'Curso Básico de Manutenção de Celulares';
const fallbackSchedules = [
  ['01', 'JAN', '2027-01-11', '2027-01-15'], ['02', 'JAN', '2027-01-25', '2027-01-29'], ['03', 'FEV', '2027-02-15', '2027-02-19'], ['04', 'FEV', '2027-02-22', '2027-02-26'],
  ['05', 'MAR', '2027-03-08', '2027-03-12'], ['06', 'MAR', '2027-03-29', '2027-04-02'], ['07', 'ABR', '2027-04-12', '2027-04-16'], ['08', 'ABR', '2027-04-26', '2027-04-30'],
  ['09', 'MAI', '2027-05-10', '2027-05-14'], ['10', 'MAI', '2027-05-31', '2027-06-04'], ['11', 'JUN', '2027-06-14', '2027-06-18'], ['12', 'JUN', '2027-06-28', '2027-07-02'],
  ['13', 'JUL', '2027-07-12', '2027-07-16'], ['14', 'JUL', '2027-07-26', '2027-07-30'], ['15', 'AGO', '2027-08-09', '2027-08-13'], ['16', 'AGO', '2027-08-23', '2027-08-27'],
  ['17', 'SET', '2027-09-13', '2027-09-17'], ['18', 'SET', '2027-09-27', '2027-10-01'], ['19', 'OUT', '2027-10-18', '2027-10-22'], ['20', 'OUT', '2027-10-25', '2027-10-29'],
  ['21', 'NOV', '2027-11-08', '2027-11-12'], ['22', 'NOV', '2027-11-22', '2027-11-26'], ['23', 'DEZ', '2027-12-06', '2027-12-10'], ['24', 'DEZ', '2027-12-13', '2027-12-17'],
].map(([number, month, startDate, endDate], index) => ({ id: `fallback-${index + 1}`, code: number, number, month, year: '2027', startDate, endDate, courseName, minStudents: 3, capacity: 6, filled: null, available: null, status: 'planned' }));

let schedules = fallbackSchedules;
let hasLiveScheduleData = false;
let calendarDate = new Date(2027, 0, 1);
const scheduleCalendar = document.querySelector('#scheduleCalendar');
const calendarTitle = document.querySelector('#calendarTitle');
const calendarPrev = document.querySelector('#calendarPrev');
const calendarNext = document.querySelector('#calendarNext');
const upcomingScheduleList = document.querySelector('#upcomingScheduleList');
const upcomingCount = document.querySelector('#upcomingCount');
const modal = document.querySelector('#enrollmentModal');
const accessGate = document.querySelector('#accessGate');
const accessForm = document.querySelector('#accessRequestForm');
const accessMessage = document.querySelector('#accessMessage');
const enrollmentForm = document.querySelector('#enrollmentForm');
const courseField = document.querySelector('#courseField');
const scheduleField = document.querySelector('#scheduleField');
const minorField = document.querySelector('#minorField');
const minorFields = document.querySelector('#minorFields');
const successState = document.querySelector('#successState');
const enrollmentMessage = document.querySelector('#enrollmentMessage');
const siteHeader = document.querySelector('.site-header');
const menuToggle = document.querySelector('#menuToggle');
const menuClose = document.querySelector('#menuClose');
const menuBackdrop = document.querySelector('#menuBackdrop');
const siteMenu = document.querySelector('#siteMenu');

function setMenuOpen(isOpen) {
  if (!siteHeader || !menuToggle || !siteMenu || !menuBackdrop) return;
  siteHeader.classList.toggle('menu-is-open', isOpen);
  menuToggle.setAttribute('aria-expanded', String(isOpen));
  menuToggle.setAttribute('aria-label', isOpen ? 'Fechar menu' : 'Abrir menu');
  siteMenu.setAttribute('aria-hidden', String(!isOpen));
  menuBackdrop.hidden = !isOpen;
  document.body.classList.toggle('menu-is-open', isOpen);
  if (isOpen) siteMenu.querySelector('a')?.focus();
}

menuToggle?.addEventListener('click', () => setMenuOpen(!siteHeader.classList.contains('menu-is-open')));
menuClose?.addEventListener('click', () => setMenuOpen(false));
menuBackdrop?.addEventListener('click', () => setMenuOpen(false));
siteMenu?.querySelectorAll('a').forEach((link) => link.addEventListener('click', () => setMenuOpen(false)));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && siteHeader?.classList.contains('menu-is-open')) setMenuOpen(false);
});
window.addEventListener('scroll', () => siteHeader?.classList.toggle('is-scrolled', window.scrollY > 18), { passive: true });
siteHeader?.classList.toggle('is-scrolled', window.scrollY > 18);

function datePart(value) { return String(value || '').slice(0, 10); }
function parseLocalDate(value) { const [year, month, day] = datePart(value).split('-').map(Number); return new Date(year, month - 1, day); }
function dateKey(value) { const date = value instanceof Date ? value : parseLocalDate(value); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; }
function formatDate(value) { const [year, month, day] = datePart(value).split('-'); return `${day}/${month}/${year}`; }
function formatRange(item) { return `${formatDate(item.startDate)} a ${formatDate(item.endDate)}`; }
function formatLongRange(item) {
  const start = parseLocalDate(item.startDate);
  const end = parseLocalDate(item.endDate);
  const month = new Intl.DateTimeFormat('pt-BR', { month: 'long' }).format(end);
  if (start.getMonth() === end.getMonth()) return `${start.getDate()} a ${end.getDate()} de ${month}`;
  const startMonth = new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(start).replace('.', '');
  return `${start.getDate()} de ${startMonth} a ${end.getDate()} de ${month}`;
}
function fillOptionText(item) { return `Turma ${item.code} — ${formatRange(item)}${hasLiveScheduleData ? ` — ${item.available} vagas disponíveis` : ''}`; }
function icon(name, className = 'icon icon--small') { return `<svg class="${className}" aria-hidden="true" focusable="false"><use href="#icon-${name}"></use></svg>`; }
function escapeHtml(value) { return String(value ?? '').replace(/[&<>'"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[character])); }
function todayStart() { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), now.getDate()); }
function scheduleIsFull(item) { return hasLiveScheduleData && Number(item.available) <= 0; }
function scheduleStatus(item) {
  if (scheduleIsFull(item)) return 'Turma cheia';
  if (item.status === 'confirmed') return 'Turma confirmada';
  return 'Turma prevista';
}
function scheduleIsOnDate(item, date) {
  const day = dateKey(date);
  return day >= datePart(item.startDate) && day <= datePart(item.endDate);
}

function scheduleButton(item, className = 'schedule-action') {
  const full = scheduleIsFull(item);
  return `<button class="button button-primary button-small ${className}" data-course="${escapeHtml(item.courseName || courseName)}" data-schedule="${escapeHtml(item.id || '')}" ${full ? 'disabled' : ''}>${full ? 'Turma cheia' : 'Escolher turma'} ${icon('arrow-up-right')}</button>`;
}

function bindScheduleActions() {
  document.querySelectorAll('.enroll-trigger').forEach((button) => button.addEventListener('click', () => openModal(button.dataset.course || courseName, button.dataset.schedule || '')));
}

function renderCalendar() {
  if (!scheduleCalendar || !calendarTitle) return;
  const year = calendarDate.getFullYear();
  const month = calendarDate.getMonth();
  const monthTitle = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(calendarDate);
  calendarTitle.textContent = monthTitle.charAt(0).toUpperCase() + monthTitle.slice(1);
  const firstDayOffset = (new Date(year, month, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let index = 0; index < firstDayOffset; index += 1) cells.push('<div class="calendar-day calendar-day--empty" aria-hidden="true"></div>');
  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = new Date(year, month, day);
    const daySchedules = schedules.filter((item) => scheduleIsOnDate(item, date));
    const startingSchedules = daySchedules.filter((item) => datePart(item.startDate) === dateKey(date));
    const isToday = dateKey(date) === dateKey(todayStart());
    const eventMarkup = startingSchedules.map((item) => `<button class="calendar-event enroll-trigger" type="button" data-course="${escapeHtml(item.courseName || courseName)}" data-schedule="${escapeHtml(item.id || '')}" title="${escapeHtml(`${item.courseName || courseName}, ${formatLongRange(item)}`)}" aria-label="Abrir inscrição da Turma ${escapeHtml(item.code)}"><span class="calendar-event__full">Turma ${escapeHtml(item.code)}</span><span class="calendar-event__short">T${escapeHtml(item.code)}</span></button>`).join('');
    cells.push(`<div class="calendar-day${daySchedules.length ? ' calendar-day--training' : ''}${isToday ? ' calendar-day--today' : ''}" role="gridcell" aria-label="${day} de ${monthTitle}${daySchedules.length ? `, ${daySchedules.length} treinamento${daySchedules.length > 1 ? 's' : ''}` : ''}"><span class="calendar-day__number">${day}</span>${daySchedules.length ? '<span class="calendar-day__marker" aria-hidden="true"></span>' : ''}${eventMarkup}</div>`);
  }
  const trailingCells = (7 - (cells.length % 7)) % 7;
  for (let index = 0; index < trailingCells; index += 1) cells.push('<div class="calendar-day calendar-day--empty" aria-hidden="true"></div>');
  scheduleCalendar.innerHTML = cells.join('');
  bindScheduleActions();
  const dates = schedules.map((item) => parseLocalDate(item.startDate));
  const minDate = dates.length ? new Date(dates[0].getFullYear(), dates[0].getMonth(), 1) : calendarDate;
  const maxDate = dates.length ? new Date(dates.at(-1).getFullYear(), dates.at(-1).getMonth(), 1) : calendarDate;
  calendarPrev.disabled = calendarDate <= minDate;
  calendarNext.disabled = calendarDate >= maxDate;
}

function renderUpcomingSchedules() {
  if (!upcomingScheduleList) return;
  const today = todayStart();
  const upcoming = schedules.filter((item) => parseLocalDate(item.endDate) >= today).slice(0, 5);
  const items = upcoming.length ? upcoming : schedules.slice(0, 5);
  if (upcomingCount) upcomingCount.textContent = `${items.length} ${items.length === 1 ? 'data' : 'datas'}`;
  upcomingScheduleList.innerHTML = items.map((item) => `<article class="upcoming-item">
    <div class="upcoming-item__date"><strong>${String(parseLocalDate(item.startDate).getDate()).padStart(2, '0')}</strong><span>${new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(parseLocalDate(item.startDate)).replace('.', '')}</span></div>
    <div class="upcoming-item__content"><div class="upcoming-item__top"><strong>Turma ${escapeHtml(item.code)}</strong><span class="upcoming-status${scheduleIsFull(item) ? ' upcoming-status--full' : ''}">${scheduleStatus(item)}</span></div><p>${formatLongRange(item)}</p><small>Segunda a sexta · ${escapeHtml(item.startTime || '18:30')} às ${escapeHtml(item.endTime || '21:30')}</small>${scheduleButton(item, 'upcoming-enroll-trigger')}</div>
  </article>`).join('');
  bindScheduleActions();
}

function renderSchedules() {
  renderCalendar();
  renderUpcomingSchedules();
}

async function loadSchedules() {
  try {
    const response = await fetch('/api/schedules', { credentials: 'same-origin' });
    if (!response.ok) throw new Error('API indisponível');
    const payload = await response.json();
    schedules = payload.schedules.map((item) => ({ ...item, code: item.code, month: new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(parseLocalDate(item.startDate)).replace('.', '').toUpperCase() }));
    hasLiveScheduleData = true;
  } catch {
    hasLiveScheduleData = false;
  }
  renderSchedules();
}

calendarPrev?.addEventListener('click', () => {
  calendarDate = new Date(calendarDate.getFullYear(), calendarDate.getMonth() - 1, 1);
  renderCalendar();
});
calendarNext?.addEventListener('click', () => {
  calendarDate = new Date(calendarDate.getFullYear(), calendarDate.getMonth() + 1, 1);
  renderCalendar();
});

function populateCourseOptions() {
  courseField.innerHTML = `<option value="${courseName}">${courseName}</option>`;
  courseField.value = courseName;
}

function populateScheduleOptions(selected = '') {
  const available = schedules.filter((item) => !hasLiveScheduleData || Number(item.available) > 0);
  scheduleField.innerHTML = '<option value="">Selecione a turma</option>' + available.map((item) => `<option value="${item.id}">${fillOptionText(item)}</option>`).join('');
  scheduleField.value = selected;
}

async function hasStudentSession() {
  try {
    const response = await fetch('/api/me', { credentials: 'same-origin' });
    return response.ok && (await response.json()).role === 'student';
  } catch { return false; }
}

function showEnrollmentForm(scheduleId = '') {
  accessGate.hidden = true;
  enrollmentForm.hidden = false;
  successState.hidden = true;
  populateCourseOptions();
  populateScheduleOptions(scheduleId);
  enrollmentMessage.textContent = '';
}

function showAccessGate(message = '') {
  accessGate.hidden = false;
  enrollmentForm.hidden = true;
  successState.hidden = true;
  accessMessage.textContent = message;
}

async function openModal(course = courseName, scheduleId = '') {
  modal.classList.add('is-open');
  modal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  showAccessGate();
  if (await hasStudentSession()) showEnrollmentForm(scheduleId);
  else document.querySelector('#accessEmail').focus();
}

function closeModal() {
  modal.classList.remove('is-open');
  modal.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
}

async function verifyAccessToken(token) {
  try {
    const response = await fetch(`/api/student/access/verify?token=${encodeURIComponent(token)}`, { credentials: 'same-origin' });
    if (!response.ok) throw new Error((await response.json()).error || 'Link inválido');
    await openModal(courseName);
    showEnrollmentForm();
  } catch (error) {
    await openModal(courseName);
    accessMessage.textContent = error.message;
  }
  history.replaceState({}, document.title, window.location.pathname);
}

accessForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = accessForm.querySelector('button[type="submit"]');
  button.disabled = true;
  accessMessage.textContent = 'Verificando sua compra...';
  try {
    const response = await fetch('/api/student/access/request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ email: document.querySelector('#accessEmail').value }) });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || 'Não foi possível solicitar o acesso');
    accessMessage.textContent = payload.message;
    if (payload.debugLink) accessMessage.innerHTML += ` <a href="${payload.debugLink}">Abrir link de desenvolvimento</a>`;
  } catch (error) { accessMessage.textContent = error.message; }
  button.disabled = false;
});

minorField.addEventListener('change', () => minorFields.classList.toggle('is-visible', minorField.value === 'yes'));
courseField.addEventListener('change', () => populateScheduleOptions());
document.querySelector('#closeModal').addEventListener('click', closeModal);
document.querySelector('#successClose').addEventListener('click', closeModal);
modal.addEventListener('click', (event) => { if (event.target === modal) closeModal(); });
document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && modal.classList.contains('is-open')) closeModal(); });

enrollmentForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = enrollmentForm.querySelector('button[type="submit"]');
  const data = new FormData(enrollmentForm);
  const payload = Object.fromEntries(data.entries());
  payload.authorization = data.get('authorization') === 'on';
  payload.termsAccepted = data.get('privacy') === 'on';
  button.disabled = true;
  try {
    const response = await fetch('/api/enrollments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(payload) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Não foi possível concluir a inscrição');
    enrollmentForm.hidden = true;
    successState.hidden = false;
    document.querySelector('#successMessage').textContent = 'Sua pré-inscrição foi recebida. A equipe entrará em contato para confirmar a formação da turma e sua participação.';
    await loadSchedules();
  } catch (error) {
    enrollmentMessage.textContent = error.message;
    enrollmentMessage.style.color = '#b94747';
  }
  button.disabled = false;
});

document.querySelectorAll('input[name="cpf"], input[name="guardianCpf"]').forEach((input) => input.addEventListener('input', (event) => { event.target.value = event.target.value.replace(/\D/g, '').slice(0, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2'); }));
document.querySelectorAll('input[type="tel"]').forEach((input) => input.addEventListener('input', (event) => { event.target.value = event.target.value.replace(/\D/g, '').slice(0, 11).replace(/^([\d]{2})([\d]{5})([\d]{0,4}).*/, '($1) $2-$3'); }));

const token = new URLSearchParams(window.location.search).get('access_token');
if (token) verifyAccessToken(token);
loadSchedules();
