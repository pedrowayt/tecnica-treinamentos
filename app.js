const schedules = [
  { id: 'vidro-fev', date: '10', month: 'FEV', year: '2027', day: 'quarta', course: 'Troca de Vidro de iPhone', detail: '10 a 12 de fevereiro • 08h às 17h', total: 12, filled: 8 },
  { id: 'smart-fev', date: '22', month: 'FEV', year: '2027', day: 'segunda', course: 'Manutenção de Smartphones', detail: '22 a 26 de fevereiro • 18h às 22h', total: 15, filled: 11 },
  { id: 'eletronica-mar', date: '06', month: 'MAR', year: '2027', day: 'sábado', course: 'Eletrônica na Prática', detail: '06 e 07 de março • 08h às 17h', total: 12, filled: 5 },
  { id: 'vidro-mar', date: '15', month: 'MAR', year: '2027', day: 'segunda', course: 'Troca de Vidro de iPhone', detail: '15 a 17 de março • 08h às 17h', total: 12, filled: 12 },
];

const storageKey = 'tecnica-treinamentos-inscricoes';
const storedEnrollments = JSON.parse(localStorage.getItem(storageKey) || '[]');
const scheduleList = document.querySelector('#scheduleList');
const modal = document.querySelector('#enrollmentModal');
const form = document.querySelector('#enrollmentForm');
const courseField = document.querySelector('#courseField');
const scheduleField = document.querySelector('#scheduleField');
const minorField = document.querySelector('#minorField');
const minorFields = document.querySelector('#minorFields');
const successState = document.querySelector('#successState');

function currentSchedules() {
  return schedules.map((item) => ({ ...item, filled: item.filled + storedEnrollments.filter((entry) => entry.scheduleId === item.id).length }));
}

function remaining(schedule) { return schedule.total - schedule.filled; }

function renderSchedules() {
  scheduleList.innerHTML = currentSchedules().map((item) => {
    const available = remaining(item);
    const isFull = available <= 0;
    const isAlmost = !isFull && available <= 3;
    const percentage = Math.min((item.filled / item.total) * 100, 100);
    return `<article class="schedule-row ${isFull ? 'full-row' : isAlmost ? 'almost-row' : ''}">
      <div class="date-box"><strong class="date-day">${item.date}</strong><span class="date-month">${item.month}<span>${item.year}</span></span></div>
      <div class="schedule-course">${item.course}<small>${item.detail}</small></div>
      <div class="availability"><strong>${isFull ? 'Turma cheia' : `${available} ${available === 1 ? 'vaga disponível' : 'vagas disponíveis'}`}</strong><div class="bar"><i style="width:${percentage}%"></i></div></div>
      <button class="button button-primary button-small schedule-action enroll-trigger" data-course="${item.course}" data-schedule="${item.id}" ${isFull ? 'disabled' : ''}>${isFull ? 'Lista encerrada' : 'Inscrever-se'} <span>↗</span></button>
    </article>`;
  }).join('');
  document.querySelectorAll('.enroll-trigger').forEach((button) => button.addEventListener('click', () => openModal(button.dataset.course || '', button.dataset.schedule || '')));
}

function openModal(course = '', scheduleId = '') {
  const courseNames = [...new Set(schedules.map((item) => item.course))];
  courseField.innerHTML = '<option value="">Selecione o curso</option>' + courseNames.map((name) => `<option value="${name}">${name}</option>`).join('');
  courseField.value = course;
  populateScheduleOptions(course, scheduleId);
  form.hidden = false;
  successState.hidden = true;
  modal.classList.add('is-open');
  modal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  setTimeout(() => (course ? scheduleField.focus() : courseField.focus()), 50);
}

function populateScheduleOptions(course, selected = '') {
  const available = currentSchedules().filter((item) => (!course || item.course === course) && remaining(item) > 0);
  scheduleField.innerHTML = '<option value="">Selecione a data</option>' + available.map((item) => `<option value="${item.id}">${item.date}/${item.month}/${item.year} — ${remaining(item)} vagas</option>`).join('');
  scheduleField.value = selected;
}

function closeModal() {
  modal.classList.remove('is-open');
  modal.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
}

courseField.addEventListener('change', () => populateScheduleOptions(courseField.value));
minorField.addEventListener('change', () => minorFields.classList.toggle('is-visible', minorField.value === 'yes'));
document.querySelector('#closeModal').addEventListener('click', closeModal);
document.querySelector('#successClose').addEventListener('click', closeModal);
modal.addEventListener('click', (event) => { if (event.target === modal) closeModal(); });
document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && modal.classList.contains('is-open')) closeModal(); });

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const data = new FormData(form);
  const selected = currentSchedules().find((item) => item.id === data.get('schedule'));
  if (!selected || remaining(selected) <= 0) {
    alert('Essa turma acabou de atingir o limite de vagas. Escolha outra data.');
    renderSchedules();
    populateScheduleOptions(courseField.value);
    return;
  }
  const enrollment = Object.fromEntries(data.entries());
  enrollment.scheduleId = selected.id;
  enrollment.createdAt = new Date().toISOString();
  storedEnrollments.push(enrollment);
  localStorage.setItem(storageKey, JSON.stringify(storedEnrollments));
  form.reset();
  minorFields.classList.remove('is-visible');
  renderSchedules();
  document.querySelector('#successMessage').textContent = `Sua pré-inscrição para ${selected.course}, em ${selected.date} de ${selected.month.toLowerCase()} de ${selected.year}, foi registrada. Nossa equipe entrará em contato para confirmar sua vaga.`;
  form.hidden = true;
  successState.hidden = false;
});

document.querySelectorAll('input[name="cpf"], input[name="guardianCpf"]').forEach((input) => input.addEventListener('input', (event) => {
  event.target.value = event.target.value.replace(/\D/g, '').slice(0, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
}));
document.querySelectorAll('input[type="tel"]').forEach((input) => input.addEventListener('input', (event) => {
  event.target.value = event.target.value.replace(/\D/g, '').slice(0, 11).replace(/^([\d]{2})([\d]{5})([\d]{0,4}).*/, '($1) $2-$3');
}));

renderSchedules();
