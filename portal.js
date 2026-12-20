const accessView = document.querySelector('#accessView');
const dashboardView = document.querySelector('#dashboardView');
const accessForm = document.querySelector('#accessForm');
const accessEmail = document.querySelector('#accessEmail');
const accessMessage = document.querySelector('#accessMessage');
const logoutButton = document.querySelector('#logoutButton');

const enrollmentLabels = {
  reserved: ['Pré-inscrição recebida', 'Sua vaga está reservada e aguarda a confirmação da turma.'],
  confirmed: ['Turma confirmada', 'Sua participação foi confirmada pela equipe.'],
  rescheduled: ['Turma remarcada', 'Confira abaixo os dados atualizados da sua turma.'],
  completed: ['Curso concluído', 'Parabéns! Sua formação presencial foi concluída.'],
  needs_review: ['Em análise', 'A equipe precisa revisar os dados da sua inscrição.'],
  cancelled: ['Inscrição cancelada', 'Fale com a equipe se precisar de ajuda para escolher uma nova turma.'],
};

function formatDate(value) {
  const [year, month, day] = String(value || '').slice(0, 10).split('-');
  return year && month && day ? `${day}/${month}/${year}` : 'A definir';
}

function formatRange(schedule) {
  if (!schedule?.startDate || !schedule?.endDate) return 'A definir';
  return `${formatDate(schedule.startDate)} a ${formatDate(schedule.endDate)}`;
}

function firstName(name) {
  return String(name || 'aluno').trim().split(/\s+/)[0] || 'aluno';
}

function setAccessMessage(message, tone = '') {
  accessMessage.textContent = message;
  accessMessage.style.color = tone === 'error' ? '#b94747' : '';
}

function showAccess(message = '') {
  accessView.hidden = false;
  dashboardView.hidden = true;
  logoutButton.hidden = true;
  if (message) setAccessMessage(message, 'error');
}

function showDashboard(data) {
  const student = data.student || {};
  const enrollment = data.enrollment;
  const schedule = enrollment?.schedule;
  const [enrollmentTitle, enrollmentDetail] = enrollmentLabels[enrollment?.status] || ['Aguardando turma', 'Você ainda não escolheu uma data para a prática presencial.'];

  accessView.hidden = true;
  dashboardView.hidden = false;
  logoutButton.hidden = false;
  document.querySelector('#studentName').textContent = firstName(student.name);
  document.querySelector('#topStatus').lastElementChild.textContent = 'Acesso ativo';
  document.querySelector('#enrollmentStatus').textContent = enrollmentTitle;
  document.querySelector('#enrollmentDetail').textContent = schedule ? `${enrollmentDetail} Turma ${schedule.code}, de ${formatRange(schedule)}.` : enrollmentDetail;
  document.querySelector('#enrollmentLink').textContent = schedule ? 'Ver informações da turma ↗' : 'Escolher uma turma ↗';
  document.querySelector('#theoryStatus').textContent = data.purchase?.theoryAccess ? 'Compra aprovada' : 'Aguardando confirmação';
  document.querySelector('#theoryDetail').textContent = data.purchase?.theoryAccess
    ? 'Seu acesso à formação teórica está vinculado a este e-mail.'
    : 'A confirmação da compra será exibida aqui quando estiver disponível.';

  const nextTitle = document.querySelector('#nextTitle');
  const nextDescription = document.querySelector('#nextDescription');
  const chooseClassLink = document.querySelector('#chooseClassLink');
  if (schedule) {
    nextTitle.textContent = `Turma ${schedule.code}: ${formatRange(schedule)}.`;
    nextDescription.textContent = `${schedule.courseName || 'Curso Básico de Manutenção de Celulares'} • ${schedule.startTime} às ${schedule.endTime}.`;
    chooseClassLink.textContent = 'Ver orientações da turma →';
    document.querySelector('#classNumber').textContent = schedule.code;
    document.querySelector('#classDates').textContent = formatRange(schedule);
    document.querySelector('#classTimes').textContent = `${schedule.startTime} às ${schedule.endTime}`;
    document.querySelector('#classHint').textContent = 'Salve estas informações para se organizar para os dias de prática.';
  } else {
    nextTitle.textContent = 'Sua inscrição está sendo preparada.';
    nextDescription.textContent = 'Escolha uma turma para continuar sua formação presencial.';
    chooseClassLink.textContent = 'Ver turmas disponíveis →';
    document.querySelector('#classNumber').textContent = '—';
    document.querySelector('#classDates').textContent = 'A definir';
    document.querySelector('#classTimes').textContent = '18h30 às 21h30';
    document.querySelector('#classHint').textContent = 'As informações da turma aparecerão aqui após a confirmação.';
  }
}

async function loadDashboard() {
  try {
    const response = await fetch('/api/student/overview', { credentials: 'same-origin' });
    if (response.status === 401) return showAccess();
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || 'Não foi possível carregar sua área do aluno.');
    showDashboard(payload);
  } catch (error) {
    showAccess(error.message);
  }
}

async function verifyAccessToken(token) {
  try {
    const response = await fetch(`/api/student/access/verify?token=${encodeURIComponent(token)}`, { credentials: 'same-origin' });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || 'Link inválido ou expirado.');
    history.replaceState({}, document.title, window.location.pathname);
    await loadDashboard();
  } catch (error) {
    history.replaceState({}, document.title, window.location.pathname);
    showAccess(error.message);
  }
}

accessForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = accessForm.querySelector('button[type="submit"]');
  button.disabled = true;
  setAccessMessage('Verificando sua compra...');
  try {
    const response = await fetch('/api/student/access/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ email: accessEmail.value }),
    });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || 'Não foi possível solicitar o acesso.');
    setAccessMessage(payload.message);
    if (payload.debugLink) {
      const link = document.createElement('a');
      link.href = payload.debugLink;
      link.textContent = ' Abrir link de desenvolvimento';
      link.className = 'debug-link';
      accessMessage.append(link);
    }
  } catch (error) {
    setAccessMessage(error.message, 'error');
  } finally {
    button.disabled = false;
  }
});

logoutButton.addEventListener('click', async () => {
  logoutButton.disabled = true;
  try { await fetch('/api/student/logout', { method: 'POST', credentials: 'same-origin' }); } finally {
    showAccess('Você saiu da Área do Aluno.');
    accessEmail.focus();
    logoutButton.disabled = false;
  }
});

document.querySelectorAll('.portal-bottom-nav a[href^="#"]').forEach((link) => link.addEventListener('click', () => {
  document.querySelectorAll('.portal-bottom-nav a').forEach((item) => item.classList.remove('is-active'));
  link.classList.add('is-active');
}));

const token = new URLSearchParams(window.location.search).get('access_token');
if (token) verifyAccessToken(token);
else loadDashboard();
