const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { hasDatabase, migrate, query, seedSchedules, withTransaction } = require('./db');

const port = Number(process.env.PORT || 3000);
const root = __dirname;
const maxBodyBytes = 1024 * 1024;
const activeEnrollmentStatuses = ['reserved', 'confirmed', 'needs_review'];
const mimeTypes = { '.css': 'text/css; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.html': 'text/html; charset=utf-8', '.jpg': 'image/jpeg', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.mp3': 'audio/mpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp' };

function normalizeEmail(value) { return String(value || '').trim().toLowerCase(); }
function hash(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
function randomToken() { return crypto.randomBytes(32).toString('hex'); }
function onlyDigits(value) { return String(value || '').replace(/\D/g, ''); }
function isCpf(value) { const cpf = onlyDigits(value); return cpf.length === 11 && !/^([0-9])\1{10}$/.test(cpf); }
function isProduction() { return process.env.NODE_ENV === 'production'; }
function publicBaseUrl() { return String(process.env.APP_BASE_URL || `http://localhost:${port}`).replace(/\/$/, ''); }
function adminEmails() { return new Set(String(process.env.ADMIN_EMAILS || '').split(',').map(normalizeEmail).filter(Boolean)); }
function isAdminEmail(email) { return adminEmails().has(normalizeEmail(email)); }
function parseCookies(header = '') { return Object.fromEntries(header.split(';').map((part) => part.trim().split('=').map(decodeURIComponent)).filter(([key]) => key)); }

function encryptionKey() {
  return crypto.createHash('sha256').update(process.env.APP_ENCRYPTION_KEY || process.env.SESSION_SECRET || 'local-development-encryption-key-change-me').digest();
}

function encrypt(value) {
  if (!value) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
  return `${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${encrypted.toString('base64url')}`;
}

function sendJson(response, status, payload, extraHeaders = {}) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders });
  response.end(JSON.stringify(payload));
}
function sendError(response, status, message) { sendJson(response, status, { error: message }); }

function readBody(request) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBodyBytes) {
        reject(Object.assign(new Error('Payload muito grande'), { statusCode: 413 }));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch { reject(Object.assign(new Error('JSON inválido'), { statusCode: 400 })); }
    });
    request.on('error', reject);
  });
}

function safePath(requestUrl) {
  const pathname = decodeURIComponent(new URL(requestUrl, 'http://localhost').pathname);
  const relativePath = pathname === '/' ? 'index.html' : pathname.slice(1);
  const filePath = path.resolve(root, relativePath);
  return filePath.startsWith(`${root}${path.sep}`) ? filePath : null;
}

function setSessionCookie(response, token) {
  const secure = isProduction() ? '; Secure' : '';
  response.setHeader('Set-Cookie', `tt_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400${secure}`);
}

function setSecurityHeaders(response) {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('X-Frame-Options', 'SAMEORIGIN');
  response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
}

async function sendEmail({ to, subject, html, debugLink }) {
  if (!process.env.RESEND_API_KEY || !process.env.MAIL_FROM) {
    if (isProduction()) throw new Error('RESEND_API_KEY e MAIL_FROM precisam estar configurados');
    console.log(`[e-mail de desenvolvimento] ${to}: ${debugLink}`);
    return { debugLink };
  }
  const result = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.MAIL_FROM, to: [to], subject, html }),
  });
  if (!result.ok) throw new Error(`Falha no envio de e-mail: ${result.status}`);
  return { sent: true };
}

async function issueMagicLink({ email, purpose, purchaseId = null }) {
  const token = randomToken();
  const tokenHash = hash(token);
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
  await query('DELETE FROM magic_tokens WHERE email = $1 AND purpose = $2 AND used_at IS NULL', [email, purpose]);
  await query('INSERT INTO magic_tokens (token_hash, purpose, email, purchase_id, expires_at) VALUES ($1, $2, $3, $4, $5)', [tokenHash, purpose, email, purchaseId, expiresAt]);
  const target = purpose === 'admin_access' ? '/admin.html' : '/portal.html';
  const link = `${publicBaseUrl()}${target}?access_token=${encodeURIComponent(token)}`;
  const subject = purpose === 'admin_access' ? 'Acesso ao painel Técnica Treinamentos' : 'Acesse sua inscrição presencial';
  const html = `<p>Olá!</p><p>Acesse o link abaixo para continuar:</p><p><a href="${link}">${link}</a></p><p>Este link expira em 15 minutos.</p>`;
  const delivery = await sendEmail({ to: email, subject, html, debugLink: link });
  return delivery.debugLink ? { debugLink: delivery.debugLink } : {};
}

async function getSession(request) {
  const rawToken = parseCookies(request.headers.cookie).tt_session;
  if (!rawToken) return null;
  const result = await query(`SELECT s.token_hash, s.email, s.role, s.student_id, s.expires_at, st.name AS student_name FROM sessions s LEFT JOIN students st ON st.id = s.student_id WHERE s.token_hash = $1 AND s.expires_at > NOW()`, [hash(rawToken)]);
  return result.rows[0] || null;
}

async function verifyMagicLink(request, response, purpose) {
  const url = new URL(request.url, publicBaseUrl());
  const token = url.searchParams.get('token');
  if (!token) return sendError(response, 400, 'Link de acesso inválido');
  const result = await withTransaction(async (client) => {
    const tokenResult = await client.query(`SELECT mt.*, hp.buyer_name, hp.theory_access FROM magic_tokens mt LEFT JOIN hotmart_purchases hp ON hp.id = mt.purchase_id WHERE mt.token_hash = $1 AND mt.purpose = $2 AND mt.used_at IS NULL AND mt.expires_at > NOW() FOR UPDATE`, [hash(token), purpose]);
    const magic = tokenResult.rows[0];
    if (!magic) throw Object.assign(new Error('Link inválido ou expirado'), { statusCode: 401 });
    if (purpose === 'student_access' && (!magic.purchase_id || !magic.theory_access)) throw Object.assign(new Error('A compra da etapa teórica ainda não foi confirmada'), { statusCode: 403 });
    await client.query('UPDATE magic_tokens SET used_at = NOW() WHERE token_hash = $1', [hash(token)]);
    let studentId = null;
    if (purpose === 'student_access') {
      const student = await client.query(`INSERT INTO students (id, email, name) VALUES ($1, $2, $3) ON CONFLICT (email) DO UPDATE SET updated_at = NOW() RETURNING id`, [crypto.randomUUID(), magic.email, magic.buyer_name || 'Aluno']);
      studentId = student.rows[0].id;
    }
    const sessionToken = randomToken();
    await client.query(`INSERT INTO sessions (token_hash, email, role, student_id, expires_at) VALUES ($1, $2, $3, $4, NOW() + INTERVAL '24 hours')`, [hash(sessionToken), magic.email, purpose === 'admin_access' ? 'admin' : 'student', studentId]);
    return { sessionToken, email: magic.email, role: purpose === 'admin_access' ? 'admin' : 'student' };
  });
  setSessionCookie(response, result.sessionToken);
  sendJson(response, 200, { ok: true, role: result.role, email: result.email });
}

async function scheduleRows() {
  const result = await query(`SELECT s.id, s.code, s.course_name, s.start_date, s.end_date, s.start_time, s.end_time, s.min_students, s.capacity, s.status, COUNT(e.id) FILTER (WHERE e.status = ANY($1::text[]))::INTEGER AS filled FROM schedules s LEFT JOIN enrollments e ON e.schedule_id = s.id GROUP BY s.id ORDER BY s.start_date`, [activeEnrollmentStatuses]);
  return result.rows.map((row) => ({ id: row.id, code: row.code, courseName: row.course_name, startDate: row.start_date, endDate: row.end_date, startTime: String(row.start_time).slice(0, 5), endTime: String(row.end_time).slice(0, 5), minStudents: row.min_students, capacity: row.capacity, filled: Number(row.filled || 0), available: Math.max(0, row.capacity - Number(row.filled || 0)), status: row.status }));
}

function validateEnrollment(body) {
  const age = Number(body.age);
  const minor = age < 18;
  if (body.termsAccepted !== true) throw Object.assign(new Error('Aceite os termos para continuar'), { statusCode: 400 });
  if (!body.name || String(body.name).trim().length < 3) throw Object.assign(new Error('Informe o nome completo'), { statusCode: 400 });
  if (!isCpf(body.cpf)) throw Object.assign(new Error('Informe um CPF válido'), { statusCode: 400 });
  if (!Number.isInteger(age) || age < 13) throw Object.assign(new Error('A idade mínima para o curso é 13 anos'), { statusCode: 400 });
  if (!body.phone || onlyDigits(body.phone).length < 10) throw Object.assign(new Error('Informe um telefone válido'), { statusCode: 400 });
  if (minor && (!body.guardianName || !isCpf(body.guardianCpf) || onlyDigits(body.guardianPhone).length < 10 || body.authorization !== true)) throw Object.assign(new Error('Para menores de 18 anos, informe os dados e a autorização do responsável'), { statusCode: 400 });
  return { age, minor };
}

async function createEnrollment(request, response) {
  const session = await getSession(request);
  if (!session || session.role !== 'student') return sendError(response, 401, 'Faça o acesso pelo e-mail da compra teórica');
  const body = await readBody(request);
  const { age, minor } = validateEnrollment(body);
  const scheduleId = String(body.scheduleId || '');
  if (!scheduleId) return sendError(response, 400, 'Escolha uma turma');
  const enrollment = await withTransaction(async (client) => {
    const purchaseResult = await client.query(`SELECT * FROM hotmart_purchases WHERE buyer_email = $1 AND theory_access = TRUE AND status IN ('APPROVED', 'COMPLETE') ORDER BY approved_at DESC NULLS LAST LIMIT 1 FOR UPDATE`, [session.email]);
    const purchase = purchaseResult.rows[0];
    if (!purchase) throw Object.assign(new Error('Compra da etapa teórica não encontrada ou não aprovada'), { statusCode: 403 });
    const scheduleResult = await client.query('SELECT * FROM schedules WHERE id = $1 FOR UPDATE', [scheduleId]);
    const schedule = scheduleResult.rows[0];
    if (!schedule || ['closed', 'cancelled'].includes(schedule.status)) throw Object.assign(new Error('Esta turma não está disponível'), { statusCode: 409 });
    const countResult = await client.query('SELECT COUNT(*)::INTEGER AS filled FROM enrollments WHERE schedule_id = $1 AND status = ANY($2::text[])', [scheduleId, activeEnrollmentStatuses]);
    if (Number(countResult.rows[0].filled) >= schedule.capacity) throw Object.assign(new Error('Esta turma já está cheia'), { statusCode: 409 });
    const existing = await client.query('SELECT * FROM enrollments WHERE purchase_id = $1 FOR UPDATE', [purchase.id]);
    if (existing.rows[0] && activeEnrollmentStatuses.includes(existing.rows[0].status)) throw Object.assign(new Error('Esta compra já possui uma inscrição presencial'), { statusCode: 409 });
    const cpf = onlyDigits(body.cpf);
    const guardianCpf = onlyDigits(body.guardianCpf);
    await client.query(`UPDATE students SET name = $1, cpf_ciphertext = $2, cpf_hash = $3, phone = $4, age = $5, guardian_name = $6, guardian_cpf_ciphertext = $7, guardian_cpf_hash = $8, guardian_phone = $9, updated_at = NOW() WHERE id = $10`, [body.name.trim(), encrypt(cpf), hash(cpf), body.phone.trim(), age, body.guardianName || null, minor ? encrypt(guardianCpf) : null, minor ? hash(guardianCpf) : null, body.guardianPhone || null, session.student_id]);
    const id = existing.rows[0]?.id || crypto.randomUUID();
    const result = await client.query(`INSERT INTO enrollments (id, student_id, purchase_id, schedule_id, status, minor_authorized, terms_accepted_at) VALUES ($1, $2, $3, $4, 'reserved', $5, NOW()) ON CONFLICT (purchase_id) DO UPDATE SET schedule_id = EXCLUDED.schedule_id, status = 'reserved', minor_authorized = EXCLUDED.minor_authorized, terms_accepted_at = NOW(), updated_at = NOW() RETURNING id, schedule_id, status`, [id, session.student_id, purchase.id, scheduleId, minor]);
    return result.rows[0];
  });
  sendJson(response, 201, { ok: true, enrollment });
}

async function hotmartWebhook(request, response) {
  const expected = process.env.HOTMART_HOTTOK;
  if (!expected || request.headers['x-hotmart-hottok'] !== expected) return sendError(response, 401, 'Webhook não autorizado');
  const body = await readBody(request);
  const eventId = String(body.id || '');
  if (!eventId) return sendError(response, 400, 'Evento sem identificador');
  const eventType = String(body.event || '').toUpperCase();
  const productId = String(body.purchase?.product?.id || body.product?.id || body.purchase?.product?.ucode || '');
  const configuredProduct = String(process.env.HOTMART_THEORY_PRODUCT_ID || '');
  const transactionId = String(body.purchase?.transaction || body.transaction || eventId);
  const buyerEmail = normalizeEmail(body.buyer?.email || body.purchase?.buyer?.email || '');
  const buyerName = [body.buyer?.first_name, body.buyer?.last_name].filter(Boolean).join(' ') || body.buyer?.name || '';
  if (!buyerEmail) return sendError(response, 400, 'Evento sem e-mail do comprador');
  const result = await withTransaction(async (client) => {
    const eventInsert = await client.query('INSERT INTO webhook_events (event_id, event_type, payload_hash) VALUES ($1, $2, $3) ON CONFLICT (event_id) DO NOTHING RETURNING event_id', [eventId, eventType, hash(JSON.stringify(body))]);
    if (!eventInsert.rows.length) return { duplicate: true };
    if (!configuredProduct || !productId || configuredProduct !== productId) return { ignored: true };
    const grants = ['PURCHASE_APPROVED', 'PURCHASE_COMPLETE'].includes(eventType);
    const revokes = ['PURCHASE_CANCELED', 'PURCHASE_REFUNDED', 'PURCHASE_CHARGEBACK', 'PURCHASE_EXPIRED'].includes(eventType);
    if (!grants && !revokes) return { ignored: true };
    const status = grants ? (eventType === 'PURCHASE_COMPLETE' ? 'COMPLETE' : 'APPROVED') : revokes ? eventType.replace('PURCHASE_', '') : eventType;
    await client.query(`INSERT INTO hotmart_purchases (id, transaction_id, product_id, buyer_email, buyer_name, status, theory_access, approved_at) VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $7 THEN NOW() ELSE NULL END) ON CONFLICT (transaction_id) DO UPDATE SET product_id = EXCLUDED.product_id, buyer_email = EXCLUDED.buyer_email, buyer_name = EXCLUDED.buyer_name, status = EXCLUDED.status, theory_access = EXCLUDED.theory_access, approved_at = COALESCE(EXCLUDED.approved_at, hotmart_purchases.approved_at), last_event_at = NOW(), updated_at = NOW()`, [crypto.randomUUID(), transactionId, productId || configuredProduct, buyerEmail, buyerName, status, grants]);
    if (revokes) await client.query(`UPDATE enrollments SET status = 'needs_review', updated_at = NOW() WHERE purchase_id = (SELECT id FROM hotmart_purchases WHERE transaction_id = $1) AND status = ANY($2::text[])`, [transactionId, activeEnrollmentStatuses]);
    return { processed: true };
  });
  sendJson(response, 200, { ok: true, ...result });
}

async function requireAdmin(request, response) {
  const session = await getSession(request);
  if (!session || session.role !== 'admin' || !isAdminEmail(session.email)) { sendError(response, 401, 'Acesso administrativo necessário'); return null; }
  return session;
}

async function studentOverview(session) {
  const result = await query(`
    SELECT
      st.name,
      st.email,
      st.phone,
      hp.status AS purchase_status,
      hp.theory_access,
      hp.approved_at,
      e.id AS enrollment_id,
      e.status AS enrollment_status,
      e.updated_at AS enrollment_updated_at,
      s.id AS schedule_id,
      s.code AS schedule_code,
      s.course_name,
      s.start_date,
      s.end_date,
      s.start_time,
      s.end_time,
      s.status AS schedule_status
    FROM students st
    LEFT JOIN LATERAL (
      SELECT *
      FROM hotmart_purchases
      WHERE buyer_email = st.email
      ORDER BY approved_at DESC NULLS LAST, created_at DESC
      LIMIT 1
    ) hp ON TRUE
    LEFT JOIN enrollments e ON e.purchase_id = hp.id
    LEFT JOIN schedules s ON s.id = e.schedule_id
    WHERE st.id = $1
    LIMIT 1
  `, [session.student_id]);
  const row = result.rows[0];
  if (!row) throw Object.assign(new Error('Perfil do aluno não encontrado'), { statusCode: 404 });
  return {
    student: { name: row.name, email: row.email, phone: row.phone },
    purchase: row.purchase_status ? { status: row.purchase_status, theoryAccess: row.theory_access, approvedAt: row.approved_at } : null,
    enrollment: row.enrollment_id ? {
      id: row.enrollment_id,
      status: row.enrollment_status,
      updatedAt: row.enrollment_updated_at,
      schedule: row.schedule_id ? {
        id: row.schedule_id,
        code: row.schedule_code,
        courseName: row.course_name,
        startDate: row.start_date,
        endDate: row.end_date,
        startTime: String(row.start_time).slice(0, 5),
        endTime: String(row.end_time).slice(0, 5),
        status: row.schedule_status,
      } : null,
    } : null,
  };
}

async function adminOverview() {
  const schedules = await scheduleRows();
  const enrollments = await query(`SELECT e.id, e.status, e.created_at, e.schedule_id, e.minor_authorized, st.name, st.email, st.phone, s.code, s.start_date, s.end_date, hp.id AS purchase_id, hp.status AS purchase_status, hp.transaction_id FROM enrollments e JOIN students st ON st.id = e.student_id JOIN schedules s ON s.id = e.schedule_id JOIN hotmart_purchases hp ON hp.id = e.purchase_id ORDER BY e.created_at DESC`);
  return { schedules, enrollments: enrollments.rows };
}

function csvCell(value) { return `"${String(value ?? '').replace(/"/g, '""')}"`; }
async function adminExport(response) {
  const result = await query(`SELECT st.name, st.email, st.phone, st.age, s.code, s.start_date, s.end_date, e.status, hp.status AS purchase_status FROM enrollments e JOIN students st ON st.id = e.student_id JOIN schedules s ON s.id = e.schedule_id JOIN hotmart_purchases hp ON hp.id = e.purchase_id ORDER BY s.start_date, st.name`);
  const rows = [['Nome', 'E-mail', 'Telefone', 'Idade', 'Turma', 'Início', 'Término', 'Inscrição', 'Compra teórica'], ...result.rows.map((row) => [row.name, row.email, row.phone, row.age, row.code, row.start_date, row.end_date, row.status, row.purchase_status])];
  response.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="inscricoes-tecnica-treinamentos.csv"' });
  response.end(`\uFEFF${rows.map((row) => row.map(csvCell).join(';')).join('\n')}`);
}

async function handleApi(request, response, url) {
  if (!hasDatabase()) return sendError(response, 503, 'Banco de dados ainda não configurado');
  const { pathname } = url;
  if (request.method === 'GET' && pathname === '/api/schedules') return sendJson(response, 200, { schedules: await scheduleRows() });
  if (request.method === 'POST' && pathname === '/api/student/access/request') {
    const body = await readBody(request);
    const email = normalizeEmail(body.email);
    if (!email || !email.includes('@')) return sendError(response, 400, 'Informe um e-mail válido');
    const purchase = await query(`SELECT id FROM hotmart_purchases WHERE buyer_email = $1 AND theory_access = TRUE AND status IN ('APPROVED', 'COMPLETE') ORDER BY approved_at DESC NULLS LAST LIMIT 1`, [email]);
    const payload = { ok: true, message: 'Se a compra estiver aprovada, enviaremos um link para este e-mail.' };
    if (purchase.rows[0]) Object.assign(payload, await issueMagicLink({ email, purpose: 'student_access', purchaseId: purchase.rows[0].id }));
    return sendJson(response, 200, payload);
  }
  if (request.method === 'GET' && pathname === '/api/student/access/verify') return verifyMagicLink(request, response, 'student_access');
  if (request.method === 'GET' && pathname === '/api/me') {
    const session = await getSession(request);
    if (!session) return sendError(response, 401, 'Acesso necessário');
    return sendJson(response, 200, { email: session.email, role: session.role, name: session.student_name });
  }
  if (request.method === 'GET' && pathname === '/api/student/overview') {
    const session = await getSession(request);
    if (!session || session.role !== 'student' || !session.student_id) return sendError(response, 401, 'Acesso necessário');
    return sendJson(response, 200, await studentOverview(session));
  }
  if (request.method === 'POST' && pathname === '/api/student/logout') {
    const rawToken = parseCookies(request.headers.cookie).tt_session;
    if (rawToken) await query('DELETE FROM sessions WHERE token_hash = $1', [hash(rawToken)]);
    response.setHeader('Set-Cookie', 'tt_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
    return sendJson(response, 200, { ok: true });
  }
  if (request.method === 'POST' && pathname === '/api/enrollments') return createEnrollment(request, response);
  if (request.method === 'POST' && pathname === '/api/webhooks/hotmart') return hotmartWebhook(request, response);
  if (request.method === 'POST' && pathname === '/api/admin/access/request') {
    const body = await readBody(request);
    const email = normalizeEmail(body.email);
    const payload = { ok: true, message: 'Se o e-mail tiver permissão, enviaremos um link de acesso.' };
    if (isAdminEmail(email)) Object.assign(payload, await issueMagicLink({ email, purpose: 'admin_access' }));
    return sendJson(response, 200, payload);
  }
  if (request.method === 'GET' && pathname === '/api/admin/access/verify') return verifyMagicLink(request, response, 'admin_access');
  if (!pathname.startsWith('/api/admin/')) return sendError(response, 404, 'Rota não encontrada');
  const admin = await requireAdmin(request, response);
  if (!admin) return;
  if (request.method === 'GET' && pathname === '/api/admin/overview') return sendJson(response, 200, await adminOverview());
  if (request.method === 'GET' && pathname === '/api/admin/enrollments/export.csv') return adminExport(response);
  if (request.method === 'POST' && pathname === '/api/admin/schedules') {
    const body = await readBody(request);
    const capacity = Number(body.capacity || 6);
    const minStudents = Number(body.minStudents || 3);
    if (!body.code || !/^\d{2,}$/.test(String(body.code)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(body.startDate)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(body.endDate)) || capacity < 1 || minStudents < 1 || minStudents > capacity) return sendError(response, 400, 'Dados da turma inválidos');
    const result = await query(`INSERT INTO schedules (id, code, course_name, start_date, end_date, start_time, end_time, min_students, capacity, status) VALUES ($1, $2, $3, $4, $5, '18:30', '21:30', $6, $7, 'planned') RETURNING id`, [crypto.randomUUID(), String(body.code), 'Curso Básico de Manutenção de Celulares', body.startDate, body.endDate, minStudents, capacity]);
    await query('INSERT INTO admin_audit_logs (id, admin_email, action, entity_type, entity_id, details) VALUES ($1, $2, $3, $4, $5, $6)', [crypto.randomUUID(), admin.email, 'create_schedule', 'schedule', result.rows[0].id, JSON.stringify(body)]);
    return sendJson(response, 201, { ok: true, id: result.rows[0].id });
  }
  const scheduleMatch = pathname.match(/^\/api\/admin\/schedules\/([^/]+)$/);
  if (request.method === 'PATCH' && scheduleMatch) {
    const body = await readBody(request);
    const values = [body.status, Number(body.capacity), Number(body.minStudents), scheduleMatch[1]];
    if (!['planned', 'confirmed', 'postponed', 'closed', 'cancelled'].includes(values[0]) || values[1] < 1 || values[2] < 1 || values[2] > values[1]) return sendError(response, 400, 'Dados da turma inválidos');
    if (body.startDate && body.endDate) await query('UPDATE schedules SET status = $1, capacity = $2, min_students = $3, start_date = $4, end_date = $5, updated_at = NOW() WHERE id = $6', [values[0], values[1], values[2], body.startDate, body.endDate, values[3]]);
    else await query('UPDATE schedules SET status = $1, capacity = $2, min_students = $3, updated_at = NOW() WHERE id = $4', values);
    await query('INSERT INTO admin_audit_logs (id, admin_email, action, entity_type, entity_id, details) VALUES ($1, $2, $3, $4, $5, $6)', [crypto.randomUUID(), admin.email, 'update_schedule', 'schedule', scheduleMatch[1], JSON.stringify(body)]);
    return sendJson(response, 200, { ok: true });
  }
  const enrollmentMatch = pathname.match(/^\/api\/admin\/enrollments\/([^/]+)$/);
  if (request.method === 'PATCH' && enrollmentMatch) {
    const body = await readBody(request);
    if (!['reserved', 'confirmed', 'cancelled', 'rescheduled', 'needs_review', 'completed'].includes(body.status)) return sendError(response, 400, 'Status inválido');
    await query('UPDATE enrollments SET status = $1, updated_at = NOW() WHERE id = $2', [body.status, enrollmentMatch[1]]);
    await query('INSERT INTO admin_audit_logs (id, admin_email, action, entity_type, entity_id, details) VALUES ($1, $2, $3, $4, $5, $6)', [crypto.randomUUID(), admin.email, 'update_enrollment', 'enrollment', enrollmentMatch[1], JSON.stringify(body)]);
    return sendJson(response, 200, { ok: true });
  }
  const purchaseMatch = pathname.match(/^\/api\/admin\/purchases\/([^/]+)\/override$/);
  if (request.method === 'POST' && purchaseMatch) {
    const body = await readBody(request);
    const access = Boolean(body.theoryAccess);
    await query('UPDATE hotmart_purchases SET theory_access = $1, status = $2, updated_at = NOW() WHERE id = $3', [access, access ? 'APPROVED' : 'MANUAL_BLOCK', purchaseMatch[1]]);
    await query('INSERT INTO admin_audit_logs (id, admin_email, action, entity_type, entity_id, details) VALUES ($1, $2, $3, $4, $5, $6)', [crypto.randomUUID(), admin.email, 'override_purchase', 'purchase', purchaseMatch[1], JSON.stringify(body)]);
    return sendJson(response, 200, { ok: true });
  }
  return sendError(response, 404, 'Rota administrativa não encontrada');
}

function serveStatic(request, response) {
  const filePath = safePath(request.url || '/');
  if (!filePath) return sendError(response, 403, 'Acesso negado');
  fs.stat(filePath, (error, stats) => {
    if (error || !stats.isFile()) return sendError(response, 404, 'Não encontrado');
    setSecurityHeaders(response);
    response.writeHead(200, { 'Content-Type': mimeTypes[path.extname(filePath).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    fs.createReadStream(filePath).pipe(response);
  });
}

const server = http.createServer(async (request, response) => {
  setSecurityHeaders(response);
  if (request.method === 'OPTIONS') { response.writeHead(204, { 'Access-Control-Allow-Methods': 'GET,POST,PATCH,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Credentials': 'true' }); return response.end(); }
  try {
    const url = new URL(request.url || '/', publicBaseUrl());
    if (request.method === 'GET' && url.pathname === '/health') return sendJson(response, 200, { ok: true, service: 'tecnica-treinamentos', database: hasDatabase() });
    if (url.pathname.startsWith('/api/')) return await handleApi(request, response, url);
    return serveStatic(request, response);
  } catch (error) {
    console.error(error);
    sendError(response, error.statusCode || 500, error.statusCode ? error.message : 'Erro interno');
  }
});

async function start() {
  if (hasDatabase()) { await migrate(); await seedSchedules(); console.log('Banco de dados migrado e calendário oficial carregado.'); }
  else console.warn('DATABASE_URL não configurada: site público disponível, API desabilitada.');
  server.listen(port, '0.0.0.0', () => console.log(`Técnica Treinamentos disponível na porta ${port}`));
}

start().catch((error) => { console.error('Falha ao iniciar a aplicação:', error); process.exitCode = 1; });
