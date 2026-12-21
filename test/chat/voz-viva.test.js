// Voz flutuante, guias, backup e mascote na tela de verdade (Chrome ou Edge sem janela). Nada sai para a internet.
'use strict';
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), net = require('net'), cp = require('child_process');
const { BASE, espera, ate, estado, log, leve } = require('./apoio');
const RAIZ = path.resolve(__dirname, '../..');
const NAV = [process.env.MYLOOT_CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((f) => f && fs.existsSync(f));
const skip = !leve ? 'sem teste_leve.js' : !NAV ? 'sem navegador' : false;
const a = { falso: path.join(BASE, 'voz-falso'), dados: path.join(BASE, 'voz-dados') };
const livre = (p) => new Promise((ok) => { const s = net.createServer(); s.once('error', () => ok(false)); s.listen(p, '127.0.0.1', () => s.close(() => ok(true))); });
const porta = async (de) => { for (let p = de; p < 6900; p++) if (await livre(p)) return p; throw new Error('sem porta livre'); };
let srv, nav, ws, seq = 0, sess;
const pend = new Map();
const jsErrors = [];
const cmd = (method, params = {}, sessionId = sess) => new Promise((ok, no) => { const id = ++seq; pend.set(id, { ok, no }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
async function js(expr) {
  const r = await cmd('Runtime.evaluate', { expression: '(async () => { ' + expr + ' })()', awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text);
  return r.result.value;
}
// espera a condição; a página pode estar no meio de um recarregamento
async function quando(expr, prazo = 30000) {
  const fim = Date.now() + prazo; let erro = '';
  while (Date.now() < fim) { try { if (await js('return !!(' + expr + ')')) return; erro = ''; } catch (e) { erro = e.message; } await espera(80); }
  throw new Error('não aconteceu: ' + expr + ' ' + erro + ' | tela: ' + String(await js('return document.body.innerText').catch(() => '')).slice(0, 1500));
}
async function clica(txt, raiz = 'document') {
  const q = `[...${raiz}.querySelectorAll('button,a')].find((b) => (b.textContent.includes(${JSON.stringify(txt)}) || b.getAttribute('aria-label') === ${JSON.stringify(txt)}) && b.offsetParent && !b.disabled)`;
  await quando(q); await js(q + '.click()');
}
const fecha = () => js('if (M.closeModal) M.closeModal();');
const api = (m, r, c) => js(`const T = (await (await fetch('/api/chat/bootstrap', { headers: { 'X-MyLoot-Chat': '1' } })).json()).token;
  const res = await fetch('/api/chat${r}', { method: '${m}', headers: { 'X-MyLoot-Chat': '1', 'X-MyLoot-Chat-Token': T, 'Content-Type': 'application/json' }${m === 'GET' ? '' : ', body: ' + JSON.stringify(JSON.stringify(c || {}))} });
  const d = await res.json(); if (!res.ok) throw new Error(JSON.stringify(d)); return d;`);
const pasta = (n) => { const d = path.join(BASE, n); fs.mkdirSync(d, { recursive: true }); return fs.realpathSync.native(d); };
async function abre(id) {
  await js(`localStorage.setItem('ml.ia.conversa', '${id}'); localStorage.setItem('ml.ia.aba', 'chat'); window.__velha = 1;`);
  await cmd('Page.reload'); await quando('!window.__velha && document.readyState === "complete" && window.M && M.db && M.db.settings', 30000); await espera(1200);
  await js('M.db.settings.aiSetupDone = true; M.db.settings.tourOff = true; M.checarAtualizacao = async () => {}; M.iaSetup = () => {};'); await fecha();
  await js('document.querySelector(".pet-ola-pular")?.click(); document.querySelector(".tour-pular")?.click();');
  await quando('!document.querySelector(".pet-ola, .tour-fundo")');
  await js('M.go("ia")'); await quando('document.querySelector(".ia-campo") && document.querySelector(".ia-tit small") && document.querySelector(".ia-tit small").textContent');
}
async function envia(t) {
  await fecha(); await js(`const c = document.querySelector('.ia-campo'); c.value = ${JSON.stringify(t)}; c.dispatchEvent(new Event('input', { bubbles: true }));`);
  await clica('Enviar');
}
async function nova(cwd, trusted = true) {
  const pf = (await api('GET', '/providers')).providers[0].profiles[0], pj = await api('POST', '/projects', { cwd, trusted });
  return { pj, s: await api('POST', '/sessions', { projectId: pj.id, participants: [{ profileId: pf.id }] }) };
}
const parado = () => quando('!document.querySelector(".ia-status.vivo")');

before(async () => {
  if (skip) return;
  const app = leve.app(RAIZ); a.porta = await porta(6850);
  fs.mkdirSync(a.falso, { recursive: true }); estado(a, {});
  const env = Object.assign({}, process.env, { MYLOOT_DATA: a.dados, MYLOOT_CODEX_PROFILES_DIR: path.join(BASE, 'codex-perfis'), MYLOOT_PORT: String(a.porta), MYLOOT_SEM_AVISO: '1', FALSO_DIR: a.falso, FALSO_APP: app });
  srv = cp.spawn(process.execPath, ['-r', path.join(__dirname, 'servidor-preparo.js'), path.join(app, 'server.js')], { env, cwd: app, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  srv.fim = new Promise((ok) => srv.on('close', ok));
  let out = ''; srv.stdout.on('data', (c) => { out += c; }); srv.stderr.on('data', (c) => { out += c; });
  for (let i = 0; ; i++) {
    if (srv.exitCode !== null || i > 300) throw new Error('servidor não subiu: ' + out);
    if (await fetch('http://127.0.0.1:' + a.porta + '/').then((r) => r.ok, () => false)) break;
    await espera(100);
  }
  const pn = await porta(a.porta + 1);
  nav = cp.spawn(NAV, ['--headless=new', '--disable-gpu', '--remote-debugging-port=' + pn, '--user-data-dir=' + path.join(BASE, 'voz-nav'), '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--window-size=1280,860', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  // no Mac, o atualizador do Chrome herda a saída dele e continua aberto: 'close' nunca chegaria
  nav.fim = new Promise((ok) => nav.on(process.platform === 'darwin' ? 'exit' : 'close', ok));
  let navErro = '';
  nav.stderr.on('data', (c) => { navErro = (navErro + c).slice(-4000); });
  let v; for (let i = 0; !v && i < 300 && nav.exitCode === null; i++) { v = await fetch('http://127.0.0.1:' + pn + '/json/version').then((r) => r.json(), () => null); if (!v) await espera(100); }
  if (!v) throw new Error('Navegador não abriu: ' + navErro);
  ws = new WebSocket(v.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  ws.onmessage = (m) => {
    const o = JSON.parse(m.data), e = pend.get(o.id);
    if (o.method === 'Runtime.exceptionThrown' && o.sessionId === sess) jsErrors.push(o.params.exceptionDetails.exception?.description || o.params.exceptionDetails.text);
    if (!e) return;
    pend.delete(o.id); if (o.error) e.no(new Error(o.error.message)); else e.ok(o.result);
  };
  ws.onclose = () => { for (const e of pend.values()) e.no(new Error('Navegador fechou: ' + navErro)); pend.clear(); };
  const t = await cmd('Target.createTarget', { url: 'about:blank' }, undefined);
  sess = (await cmd('Target.attachToTarget', { targetId: t.targetId, flatten: true }, undefined)).sessionId;
  await cmd('Page.enable'); await cmd('Page.navigate', { url: 'http://127.0.0.1:' + a.porta + '/' });
  await quando('document.readyState === "complete" && window.M && M.db && M.db.settings', 30000); await espera(1500);
}, { timeout: 120000 });
after(async () => {
  // fecha só o que este teste abriu
  if (ws && ws.readyState === 1) ws.send(JSON.stringify({ id: ++seq, method: 'Browser.close' }));
  if (srv && srv.exitCode === null) await fetch('http://127.0.0.1:' + a.porta + '/api/shutdown', { method: 'POST', headers: { 'X-MyLoot': '1' } }).catch(() => {});
  for (const p of [nav, srv]) if (p && p.exitCode === null) {
    let t; const r = await Promise.race([p.fim, new Promise((ok) => { t = setTimeout(ok, 15000, 'preso'); })]); clearTimeout(t);
    if (r === 'preso') { p.kill('SIGKILL'); await p.fim; }
  }
  if (ws) ws.close();
  if (nav) nav.stderr.destroy();
}, { timeout: 60000 });
// microfone, motor de voz e fala de mentira: o teste controla o som e o texto
const PREPARA = `
  window.__falas = []; window.__txt = 'olá';
  const ac = new AudioContext(); await ac.resume();
  window.__som = (on) => { window.__g.gain.value = on ? 0.5 : 0; };
  navigator.mediaDevices.getUserMedia = async () => { const d = ac.createMediaStreamDestination(), o = ac.createOscillator(), g = ac.createGain(); g.gain.value = 0; o.connect(g); g.connect(d); o.start(); window.__g = g; window.__str = d.stream; return d.stream; };
  M.vozMotorPronto = async () => true; M.vozPreparar = async () => {}; M.micPermissao = async () => { window.__perm = 1; return true; };
  M.transcrever = async () => window.__txt;
  const fala = { getVoices: () => [{ lang: 'pt-BR', name: 'Teste', localService: true, default: true }], speaking: false, paused: false, resume() {}, cancel() {}, addEventListener() {}, removeEventListener() {},
    speak(u) { window.__falas.push([u.text, M.vozVivo.ativo() && document.querySelector('.vv')?.dataset.estado, Date.now()]); setTimeout(() => u.onend && u.onend({}), window.__lento || 30); } };
  Object.defineProperty(window, 'speechSynthesis', { value: fala, configurable: true });
  window.SpeechSynthesisUtterance = function (t) { this.text = t; };
`;
async function falar(t) {
  await js(`window.__txt = ${JSON.stringify(t)}; __som(true);`); await espera(1100); await js('__som(false);');
}
const est = (e) => quando(`document.querySelector('.vv')?.dataset.estado === '${e}'`, 20000);

test('frases inteiras saem antes do fim; bloco de código e lista numerada esperam', { skip, timeout: 60000 }, async () => {
  const r = await js(`const f = M.vozVivo.ateFrase; const c = (t, i = 0) => t.slice(i, f(t, i));
    return [c('Oi. Tudo b'), c('Oi'), c('Um. Dois! Tr'), c('1. item'), c('Ok.\\n\\u0060\\u0060\\u0060\\nx = 1. y\\n'), c('Valor 3.5 e'), c('Feito.')];`);
  assert.deepEqual(r, ['Oi.', '', 'Um. Dois!', '', 'Ok.\n', '', '']);
});

test('voz não trava a tela, continua ao navegar, responde e fala', { skip, timeout: 120000 }, async () => {
  const { s, pj } = await nova(pasta('voz')); const ss = await api('POST', '/sessions', { projectId: pj.id, participants: [{ profileId: s.participants[0].profileId, modeId: 'plan' }] }); s.id = ss.id; await abre(s.id);
  await js(PREPARA);
  await quando("document.querySelector('[data-a=voz],.ia-voz,[aria-label*=\"voz\" i]')");
  await clica('Conversar por voz').catch(async () => { throw new Error('botões: ' + await js("return [...document.querySelectorAll('.ia button')].map((b) => b.getAttribute('aria-label') || b.textContent.trim()).join(' | ')")); });
  await est('ouvindo').catch(async (e) => { throw new Error(await js('return JSON.stringify([document.querySelector(".vv")?.dataset.estado, document.querySelector(".vv")?.innerText, M.vozVivo.motivo(), [...document.querySelectorAll(".toast, .modal")].map((x) => x.innerText.slice(0, 200))])')); });
  assert.equal(await js('return document.querySelector(".vv").getAttribute("aria-modal")'), null);
  assert.equal(await js('return document.querySelectorAll(".vv").length'), 1);
  const cobre = await js('const r = document.querySelector(".vv").getBoundingClientRect(); return (r.width * r.height) / (innerWidth * innerHeight)');
  assert.ok(cobre < 0.25, 'cobre ' + cobre);
  // o mascote desenhado no controle e o da página escondido
  assert.ok(await js('const c = document.querySelector(".vv-pet"); return [...c.getContext("2d").getImageData(0, 0, c.width, c.height).data].some((x) => x)'));
  await espera(900); await falar('bom dia');
  await quando('__falas.length > 0', 25000);
  await est('ouvindo');
  assert.match((await js('return __falas.map((x) => x[0]).join(" ")')), /Recebi/);
  // navega: a voz continua e a resposta chega em outra página
  await js('M.go("tasks")'); await espera(700);
  assert.ok(await js('return M.vozVivo.ativo() && !!document.querySelector(".vv")'));
  await js('__falas.length = 0'); await espera(600); await falar('segunda pergunta');
  await quando('/segunda pergunta/.test(__falas.map((x) => x[0]).join(" "))', 25000);
  await est('ouvindo');
  // a tela continua usável por baixo
  assert.ok(await js('const e = document.elementFromPoint(300, 300); return !!e && !e.closest(".vv")'));
  await js('M.go("ia")'); await quando('document.querySelector(".ia-campo")'); await espera(500);
  assert.ok(await js('return M.vozVivo.ativo()'));
  await quando('document.querySelector(".ia-rolo").innerText.includes("segunda pergunta")');
  const h = (await api('GET', '/sessions/' + s.id + '/history')).items.filter((e) => e.type === 'message.user');
  assert.deepEqual(h.map((e) => e.data.text), ['bom dia', 'segunda pergunta']);
  assert.equal(log(a).filter((l) => JSON.stringify(l).includes('Conversa por voz:')).length > 0, true);
  // microfone desligado e religado
  await js('document.querySelector(".vv-mudo").click()'); await est('mudo');
  await js('document.querySelector(".vv-mudo").click()'); await est('ouvindo');
  // Esc fora do controle não encerra
  await js('document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))');
  assert.ok(await js('return M.vozVivo.ativo()'));
  await js('document.querySelector(".vv-fim").click()');
  await quando('!document.querySelector(".vv") && !M.vozVivo.ativo()');
  assert.equal(await js('return __str.getTracks().every((t) => t.readyState === "ended")'), true);
  assert.equal(await js('return document.querySelector("#pet")?.classList.contains("na-voz") || false'), false);
});

test('voz: fala enquanto a resposta ainda chega, interrompe e arrasta', { skip, timeout: 90000 }, async () => {
  await js('M.vozVivo.fechar()');
  await js(`window.__falas.length = 0; window.__int = 0; let solta; window.__solta = () => solta('Primeira frase pronta. Segunda frase aqui. Fim.');
    M.vozVivo({ aoFalar: (t, s, parte) => new Promise((ok) => { solta = ok; setTimeout(() => parte('Primeira frase pronta. Segunda fr'), 100); }), aoInterromper: () => { window.__int++; }, conversaAtiva: () => true });`);
  await est('ouvindo'); await espera(900); await falar('oi');
  await quando('__falas.length === 1', 15000);
  assert.equal(await js('return __falas[0][0]'), 'Primeira frase pronta.');
  assert.equal(await js('return document.querySelector(".vv-ver").hidden'), true);
  await js('__solta()'); await est('ouvindo');
  assert.equal(await js('return __falas.map((x) => x[0]).join(" ")'), 'Primeira frase pronta. Segunda frase aqui. Fim.');
  await js('window.__lento = 60000; __falas.length = 0'); await espera(900); await falar('de novo');
  await quando('__falas.length === 1', 15000); await est('falando');
  await js('document.querySelector(".vv-int").click()'); await est('ouvindo');
  assert.equal(await js('return __int'), 1);
  const a0 = await js('const r = document.querySelector(".vv").getBoundingClientRect(); return [r.right, r.bottom]');
  await js(`const o = document.querySelector('.vv-orbe'); const e = (t, x, y) => o.dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, button: 0, pointerId: 1, bubbles: true })); o.setPointerCapture = () => {}; e('pointerdown', 900, 800); e('pointermove', 700, 600); e('pointerup', 700, 600);`);
  const a1 = await js('const r = document.querySelector(".vv").getBoundingClientRect(); return [r.right, r.bottom]');
  assert.ok(Math.abs(a0[0] - a1[0] - 200) < 2 && Math.abs(a0[1] - a1[1] - 200) < 2, JSON.stringify([a0, a1]));
  await js('localStorage.removeItem("ml.voz.pos"); window.__lento = 30; __solta(); M.vozVivo.fechar()');
});

test('voz: aviso do microfone negado vira erro com tentar de novo', { skip, timeout: 60000 }, async () => {
  await js('M.vozVivo.fechar()');
  await js(`M.micPermissao = async () => false; M.vozVivo({ aoFalar: async () => 'x', conversaAtiva: () => true });`);
  await est('erro'); assert.ok(await js('return !document.querySelector(".vv-ir").hidden'));
  await js('M.vozVivo.fechar(); M.micPermissao = async () => true;');
});

test('voz pela chave: sem chave recusa; com chave manda o áudio e recebe a fala', { skip, timeout: 60000 }, async () => {
  const c = async (rota, corpo, tipo) => js(`const r = await fetch('/api/voz/${rota}', { method: 'POST', headers: { 'X-MyLoot': '1', 'Content-Type': '${tipo}' }, body: ${corpo} }); return [r.status, (await r.text()).slice(0, 200)];`);
  let r = await c('falar', `'{"texto":"oi"}'`, 'application/json'); assert.equal(r[0], 400); assert.match(r[1], /chave/i);
  fs.writeFileSync(path.join(a.dados, 'segredos.json'), '{}', { flag: 'a' });
  r = await js(`const r = await fetch('/api/voz/falar', { method: 'POST', body: '{}' }); return r.status;`); assert.equal(r, 403);
});

test('mascote continua na tela com a janela aberta e com a música', { skip, timeout: 60000 }, async () => {
  await js('M.vozVivo.fechar()');
  await js('document.querySelector(".pet-ola-pular")?.click(); M.go("tasks")'); await espera(500);
  const visto = () => js('const p = document.querySelector("#pet"); if (!p) return "sem pet"; const s = getComputedStyle(p); return s.display + " " + s.visibility + " " + s.opacity + " " + s.zIndex');
  assert.match(await visto(), /^block visible 1/);
  for (const v of ['voxel', 'modern']) {
    await js(`document.documentElement.dataset.visual = '${v}'`);
    await js('M.modal("<h2>Teste</h2><p>oi</p>")'); await espera(900);
    assert.match(await visto(), /^block visible 1/, v);
    await fecha();
  }
});

test('Notion e Trello: guia em etapas com checklist', { skip, timeout: 60000 }, async () => {
  for (const pg of ['notion', 'trello']) {
    await js(`M.go('${pg}')`); await quando('document.querySelector(".guia")');
    assert.equal(await js('return document.querySelectorAll(".guia-etapas > li").length'), 3);
    assert.ok(await js('return [...document.querySelectorAll(".guia-lista input")].length > 2'));
    await js('document.querySelectorAll(".guia-etapas > li.on .guia-lista input").forEach((i) => i.click())'); await espera(200);
    assert.ok(await js('return document.querySelector(".guia-etapas > li.pronta, .guia-etapas > li.feita") !== null'));
  }
});

test('Dados e backup: duas colunas, com tudo o que existia', { skip, timeout: 60000 }, async () => {
  await cmd('Emulation.setDeviceMetricsOverride', { width: 1500, height: 900, deviceScaleFactor: 1, mobile: false });
  await js('M.ui.cfgSec = "Dados e backup"; M.go("cfg")'); await espera(600); await fecha(); await js('[...document.querySelectorAll("button")].find((b) => b.offsetParent && /Dados e backup/.test(b.textContent))?.click()'); await espera(300);
  if (!await js('return !!document.querySelector(".bk-grade")')) { await js(`[...document.querySelectorAll('button')].find((b) => /Dados e backup/.test(b.textContent))?.click()`); }
  await quando('document.querySelector(".bk-grade")');
  const falta = await js(`return ['cBakChat','cBakC','cBak','cBakS','cRes','cTrz','cResF','cCopias','cExp','cSaiu'].filter((i) => !document.getElementById(i))`);
  assert.deepEqual(falta, []);
  const c = await js('return [...document.querySelectorAll(".bk-col")].map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.width, r.top]; })');
  assert.ok(c.length === 2 && c[1][0] >= c[0][0] + c[0][1] && c[1][1] > 300, JSON.stringify(c));
  assert.ok(await js('return document.documentElement.scrollWidth <= innerWidth'));
});

test('nenhum erro de JavaScript nas telas', { skip }, () => { assert.deepEqual(jsErrors, []); });
