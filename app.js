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
const scheduleList = document.querySelector('#scheduleList');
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
function formatDate(value) { const [year, month, day] = datePart(value).split('-'); return `${day}/${month}/${year}`; }
function formatRange(item) { return `${formatDate(item.startDate)} a ${formatDate(item.endDate)}`; }
function fillOptionText(item) { return `Turma ${item.code} — ${formatRange(item)}${hasLiveScheduleData ? ` — ${item.available} vagas disponíveis` : ''}`; }
function icon(name, className = 'icon icon--small') { return `<svg class="${className}" aria-hidden="true" focusable="false"><use href="#icon-${name}"></use></svg>`; }

function renderSchedules() {
  scheduleList.innerHTML = schedules.map((item) => {
    const full = hasLiveScheduleData && Number(item.available) <= 0;
    const statusText = hasLiveScheduleData
      ? `${item.filled} de ${item.capacity} vagas preenchidas | ${item.available} disponíveis`
      : 'Formação a partir de 3 alunos | máximo de 6 participantes';
    return `<article class="schedule-row ${full ? 'full-row' : ''}">
      <div class="date-box"><strong class="date-day">${item.code}</strong><span class="date-month">${item.month || ''}<span>${String(item.startDate).slice(0, 4)}</span></span></div>
      <div class="schedule-course">Turma ${item.code}<small>${formatRange(item)} | segunda a sexta, 18h30 às 21h30</small></div>
      <div class="availability"><strong>${full ? 'Turma cheia' : 'Turma prevista'}</strong><div class="schedule-status">${statusText}</div></div>
      <button class="button button-primary button-small schedule-action enroll-trigger" data-course="${courseName}" data-schedule="${item.id}" ${full ? 'disabled' : ''}>${full ? 'Turma cheia' : 'Escolher turma'} ${icon('arrow-up-right')}</button>
    </article>`;
  }).join('');
  document.querySelectorAll('.enroll-trigger').forEach((button) => button.addEventListener('click', () => openModal(button.dataset.course || courseName, button.dataset.schedule || '')));
}

async function loadSchedules() {
  try {
    const response = await fetch('/api/schedules', { credentials: 'same-origin' });
    if (!response.ok) throw new Error('API indisponível');
    const payload = await response.json();
    schedules = payload.schedules.map((item) => ({ ...item, code: item.code, month: new Intl.DateTimeFormat('pt-BR', { month: 'short' }).format(new Date(`${datePart(item.startDate)}T12:00:00`)).replace('.', '').toUpperCase() }));
    hasLiveScheduleData = true;
  } catch {
    hasLiveScheduleData = false;
  }
  renderSchedules();
}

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
