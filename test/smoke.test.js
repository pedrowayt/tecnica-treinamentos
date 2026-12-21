const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');

const port = 4567;
let serverProcess;

test.before(async () => {
  serverProcess = spawn(process.execPath, ['server.js'], {
    cwd: process.cwd(),
    env: { ...process.env, NODE_ENV: 'test', PORT: String(port), DATABASE_URL: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('servidor não iniciou')), 5000);
    const onData = (chunk) => { if (String(chunk).includes('disponível na porta')) { clearTimeout(timeout); resolve(); } };
    serverProcess.stdout.on('data', onData);
    serverProcess.stderr.on('data', (chunk) => { if (String(chunk).includes('Falha ao iniciar')) { clearTimeout(timeout); reject(new Error(String(chunk))); } });
    serverProcess.once('error', reject);
  });
});

test.after(() => serverProcess?.kill());

test('serve o site público e o painel administrativo', async () => {
  const home = await fetch(`http://127.0.0.1:${port}/`);
  const admin = await fetch(`http://127.0.0.1:${port}/admin.html`);
  const portal = await fetch(`http://127.0.0.1:${port}/portal.html`);
  const portalCss = await fetch(`http://127.0.0.1:${port}/portal.css`);
  const portalJs = await fetch(`http://127.0.0.1:${port}/portal.js`);
  const trainingAudio = await fetch(`http://127.0.0.1:${port}/assets/como-funciona-o-treinamento.mp3`);
  assert.equal(home.status, 200);
  assert.equal(admin.status, 200);
  assert.equal(portal.status, 200);
  assert.equal(portalCss.status, 200);
  assert.equal(portalJs.status, 200);
  assert.equal(trainingAudio.status, 200);
  assert.match(trainingAudio.headers.get('content-type') || '', /^audio\/mpeg/);
  const homeHtml = await home.text();
  assert.match(homeHtml, /Técnica Treinamentos/);
  assert.match(homeHtml, /id="trainingAudio"/);
  assert.match(homeHtml, /id="scheduleCalendar"/);
  assert.match(homeHtml, /id="upcomingScheduleList"/);
  assert.match(await admin.text(), /Painel administrativo/);
  const portalHtml = await portal.text();
  assert.match(portalHtml, /Área do aluno/);
  assert.match(portalHtml, /portal-bottom-nav/);
  assert.match(await portalCss.text(), /portal-bottom-nav/);
  assert.match(await portalJs.text(), /api\/student\/overview/);
});

test('não libera a API de inscrição sem banco configurado', async () => {
  const response = await fetch(`http://127.0.0.1:${port}/api/schedules`);
  assert.equal(response.status, 503);
});

test('mantém as 24 datas oficiais no catálogo', () => {
  const { officialSchedules } = require('../data/schedules');
  assert.equal(officialSchedules.length, 24);
  assert.equal(officialSchedules[0].startDate, '2027-01-11');
  assert.equal(officialSchedules.at(-1).endDate, '2027-12-17');
});
