const courseName = 'Curso Básico de Manutenção de Celulares';
const schedules = [
  ['01-jan','01','JAN','2027','11 a 15 de janeiro de 2027'], ['02-jan','02','JAN','2027','25 a 29 de janeiro de 2027'],
  ['03-fev','03','FEV','2027','15 a 19 de fevereiro de 2027'], ['04-fev','04','FEV','2027','22 a 26 de fevereiro de 2027'],
  ['05-mar','05','MAR','2027','08 a 12 de março de 2027'], ['06-mar','06','MAR','2027','29 de março a 02 de abril de 2027'],
  ['07-abr','07','ABR','2027','12 a 16 de abril de 2027'], ['08-abr','08','ABR','2027','26 a 30 de abril de 2027'],
  ['09-mai','09','MAI','2027','10 a 14 de maio de 2027'], ['10-mai','10','MAI','2027','31 de maio a 04 de junho de 2027'],
  ['11-jun','11','JUN','2027','14 a 18 de junho de 2027'], ['12-jun','12','JUN','2027','28 de junho a 02 de julho de 2027'],
  ['13-jul','13','JUL','2027','12 a 16 de julho de 2027'], ['14-jul','14','JUL','2027','26 a 30 de julho de 2027'],
  ['15-ago','15','AGO','2027','09 a 13 de agosto de 2027'], ['16-ago','16','AGO','2027','23 a 27 de agosto de 2027'],
  ['17-set','17','SET','2027','13 a 17 de setembro de 2027'], ['18-set','18','SET','2027','27 de setembro a 01 de outubro de 2027'],
  ['19-out','19','OUT','2027','18 a 22 de outubro de 2027'], ['20-out','20','OUT','2027','25 a 29 de outubro de 2027'],
  ['21-nov','21','NOV','2027','08 a 12 de novembro de 2027'], ['22-nov','22','NOV','2027','22 a 26 de novembro de 2027'],
  ['23-dez','23','DEZ','2027','06 a 10 de dezembro de 2027'], ['24-dez','24','DEZ','2027','13 a 17 de dezembro de 2027'],
].map(([id, number, month, year, range]) => ({ id, number, month, year, range, course: courseName }));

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
  return schedules.map((item) => ({ ...item, localInterests: storedEnrollments.filter((entry) => entry.scheduleId === item.id).length }));
}

function renderSchedules() {
  scheduleList.innerHTML = currentSchedules().map((item) => {
    return `<article class="schedule-row">
      <div class="date-box"><strong class="date-day">${item.number}</strong><span class="date-month">${item.month}<span>${item.year}</span></span></div>
      <div class="schedule-course">Turma ${item.number} <small>${item.range} • segunda a sexta, 18h30 às 21h30</small></div>
      <div class="availability"><strong>Turma prevista</strong><div class="schedule-status">3 a 6 alunos • ${item.localInterests ? `${item.localInterests} pré-inscrição local` : 'confirmação após mínimo de alunos'}</div></div>
      <button class="button button-primary button-small schedule-action enroll-trigger" data-course="${item.course}" data-schedule="${item.id}">Fazer pré-inscrição <span>↗</span></button>
    </article>`;
  }).join('');
  document.querySelectorAll('.enroll-trigger').forEach((button) => button.addEventListener('click', () => openModal(button.dataset.course || '', button.dataset.schedule || '')));
}

function openModal(course = '', scheduleId = '') {
  const courseNames = [...new Set(schedules.map((item) => item.course))];
  courseField.innerHTML = '<option value="">Selecione o curso</option>' + courseNames.map((name) => `<option value="${name}">${name}</option>`).join('');
  courseField.value = course || courseName;
  populateScheduleOptions(course, scheduleId);
  form.hidden = false;
  successState.hidden = true;
  modal.classList.add('is-open');
  modal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  setTimeout(() => (course ? scheduleField.focus() : courseField.focus()), 50);
}

function populateScheduleOptions(course, selected = '') {
  const available = currentSchedules().filter((item) => (!course || item.course === course));
  scheduleField.innerHTML = '<option value="">Selecione a data</option>' + available.map((item) => `<option value="${item.id}">Turma ${item.number} — ${item.range}</option>`).join('');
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
  if (!selected) {
    alert('Escolha uma turma para continuar.');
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
  document.querySelector('#successMessage').textContent = `Sua pré-inscrição para a Turma ${selected.number}, de ${selected.range}, foi registrada nesta prévia. A equipe deverá confirmar a formação da turma e a disponibilidade da vaga.`;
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
