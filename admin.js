const loginView = document.querySelector('#loginView');
const dashboardView = document.querySelector('#dashboardView');
const loginMessage = document.querySelector('#loginMessage');
const adminAccessForm = document.querySelector('#adminAccessForm');

function statusLabel(status) {
  return { planned: 'Prevista', confirmed: 'Confirmada', postponed: 'Transferida', closed: 'Encerrada', cancelled: 'Cancelada', reserved: 'Reservada', needs_review: 'Revisar', completed: 'Concluída' }[status] || status;
}

function dateRange(row) { return `${String(row.start_date || row.startDate).slice(0, 10)} a ${String(row.end_date || row.endDate).slice(0, 10)}`; }

async function api(path, options = {}) {
  const response = await fetch(path, { credentials: 'same-origin', ...options });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'Não foi possível concluir a operação');
  return payload;
}

function showDashboard() { loginView.hidden = true; dashboardView.hidden = false; loadDashboard(); }

function renderMetrics(data) {
  const totalFilled = data.schedules.reduce((sum, item) => sum + Number(item.filled || 0), 0);
  const confirmed = data.schedules.filter((item) => item.status === 'confirmed').length;
  document.querySelector('#metrics').innerHTML = `<article class="metric"><strong>${data.schedules.length}</strong><span>Turmas cadastradas</span></article><article class="metric"><strong>${totalFilled}</strong><span>Pré-inscrições ativas</span></article><article class="metric"><strong>${confirmed}</strong><span>Turmas confirmadas</span></article>`;
}

function renderSchedules(rows) {
  document.querySelector('#scheduleTable').innerHTML = rows.map((row) => `<tr><td><strong>Turma ${row.code}</strong><small>${row.courseName}</small></td><td>${dateRange(row)}</td><td>${row.filled}/${row.capacity}<small>mínimo ${row.minStudents}</small></td><td><span class="status-pill">${statusLabel(row.status)}</span></td><td><div class="table-actions"><select data-status-for="${row.id}"><option value="planned" ${row.status === 'planned' ? 'selected' : ''}>Prevista</option><option value="confirmed" ${row.status === 'confirmed' ? 'selected' : ''}>Confirmada</option><option value="postponed" ${row.status === 'postponed' ? 'selected' : ''}>Transferida</option><option value="closed" ${row.status === 'closed' ? 'selected' : ''}>Encerrada</option><option value="cancelled" ${row.status === 'cancelled' ? 'selected' : ''}>Cancelada</option></select><button data-save-schedule="${row.id}" data-capacity="${row.capacity}" data-min="${row.minStudents}">Salvar</button><button data-edit-schedule="${row.id}" data-code="${row.code}" data-start="${String(row.start_date || row.startDate).slice(0, 10)}" data-end="${String(row.end_date || row.endDate).slice(0, 10)}" data-capacity="${row.capacity}" data-min="${row.minStudents}">Editar data</button></div></td></tr>`).join('');
  document.querySelectorAll('[data-save-schedule]').forEach((button) => button.addEventListener('click', async () => {
    const id = button.dataset.saveSchedule;
    const status = document.querySelector(`[data-status-for="${id}"]`).value;
    await api(`/api/admin/schedules/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status, capacity: Number(button.dataset.capacity), minStudents: Number(button.dataset.min) }) });
    await loadDashboard();
  }));
  document.querySelectorAll('[data-edit-schedule]').forEach((button) => button.addEventListener('click', () => {
    document.querySelector('#editScheduleId').value = button.dataset.editSchedule;
    document.querySelector('#scheduleCode').value = button.dataset.code;
    document.querySelector('#scheduleStart').value = button.dataset.start;
    document.querySelector('#scheduleEnd').value = button.dataset.end;
    document.querySelector('#scheduleCapacity').value = button.dataset.capacity;
    document.querySelector('#scheduleMinimum').value = button.dataset.min;
    document.querySelector('#scheduleForm').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }));
}

function renderEnrollments(rows) {
  document.querySelector('#enrollmentTable').innerHTML = rows.length ? rows.map((row) => `<tr><td><strong>${row.name}</strong><small>${row.email} • ${row.phone || ''}</small></td><td>Turma ${row.code}<small>${String(row.start_date).slice(0, 10)}</small></td><td>${row.purchase_status}</td><td><span class="status-pill ${row.status}">${statusLabel(row.status)}</span></td><td><div class="table-actions"><select data-status-enrollment="${row.id}"><option value="reserved">Reservada</option><option value="confirmed">Confirmada</option><option value="needs_review">Revisar</option><option value="cancelled">Cancelada</option><option value="completed">Concluída</option></select><button data-save-enrollment="${row.id}">Salvar</button><button data-override-purchase="${row.purchase_id}">Liberar compra</button></div></td></tr>`).join('') : '<tr><td colspan="5">Ainda não há inscrições.</td></tr>';
  document.querySelectorAll('[data-save-enrollment]').forEach((button) => button.addEventListener('click', async () => { const id = button.dataset.saveEnrollment; const status = document.querySelector(`[data-status-enrollment="${id}"]`).value; await api(`/api/admin/enrollments/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) }); await loadDashboard(); }));
  document.querySelectorAll('[data-override-purchase]').forEach((button) => button.addEventListener('click', async () => { await api(`/api/admin/purchases/${button.dataset.overridePurchase}/override`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ theoryAccess: true, reason: 'Liberação manual pelo painel' }) }); await loadDashboard(); }));
}

async function loadDashboard() {
  try { const data = await api('/api/admin/overview'); renderMetrics(data); renderSchedules(data.schedules); renderEnrollments(data.enrollments); } catch (error) { loginMessage.textContent = error.message; }
}

adminAccessForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  loginMessage.textContent = 'Enviando link...';
  try { const result = await api('/api/admin/access/request', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: document.querySelector('#adminEmail').value }) }); loginMessage.textContent = result.message + (result.debugLink ? ' ' : ''); if (result.debugLink) loginMessage.innerHTML += `<a href="${result.debugLink}">Abrir link de desenvolvimento</a>`; } catch (error) { loginMessage.textContent = error.message; }
});

document.querySelector('#refreshButton').addEventListener('click', loadDashboard);
document.querySelector('#clearScheduleForm').addEventListener('click', () => { document.querySelector('#scheduleForm').reset(); document.querySelector('#editScheduleId').value = ''; document.querySelector('#scheduleCapacity').value = 6; document.querySelector('#scheduleMinimum').value = 3; });
document.querySelector('#scheduleForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const id = document.querySelector('#editScheduleId').value;
  const body = { code: document.querySelector('#scheduleCode').value, startDate: document.querySelector('#scheduleStart').value, endDate: document.querySelector('#scheduleEnd').value, capacity: Number(document.querySelector('#scheduleCapacity').value), minStudents: Number(document.querySelector('#scheduleMinimum').value), status: 'planned' };
  if (id) await api(`/api/admin/schedules/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  else await api('/api/admin/schedules', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  document.querySelector('#clearScheduleForm').click();
  await loadDashboard();
});
const token = new URLSearchParams(window.location.search).get('access_token');
if (token) api(`/api/admin/access/verify?token=${encodeURIComponent(token)}`).then(() => { history.replaceState({}, document.title, window.location.pathname); showDashboard(); }).catch((error) => { loginMessage.textContent = error.message; });
else api('/api/me').then((session) => { if (session.role === 'admin') showDashboard(); }).catch(() => {});
