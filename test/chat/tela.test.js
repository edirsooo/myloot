// Tela de verdade: server.js com dados inventados + Chrome ou Edge sem janela (por CDP, sem dependência). Portas 6800-6899.
// Precisa do _ferramentas/teste_leve.js (ou MYLOOT_TESTE_LEVE) e de um navegador; sem eles os testes aparecem como pulados.
'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), net = require('net'), cp = require('child_process');
const { BASE, espera, ate, estado, log, leve } = require('./apoio');
const RAIZ = path.resolve(__dirname, '../..');
const NAV = [process.env.MYLOOT_CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((f) => f && fs.existsSync(f));
const skip = !leve ? 'sem teste_leve.js' : !NAV ? 'sem navegador' : false;
const a = { falso: path.join(BASE, 'tela-falso'), dados: path.join(BASE, 'tela-dados') };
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
  const app = leve.app(RAIZ); a.porta = await porta(6800);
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
  nav = cp.spawn(NAV, ['--headless=new', '--disable-gpu', '--remote-debugging-port=' + pn, '--user-data-dir=' + path.join(BASE, 'tela-nav'), '--no-first-run', '--no-default-browser-check', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-extensions', '--mute-audio', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--window-size=1280,860', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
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

test('INT Biblioteca e Tarefas usam a conversa real e o contexto só sai no envio explícito', { skip, timeout: 90000 }, async () => {
  const { s } = await nova(pasta('int-contexto'));
  await abre(s.id);
  fs.writeFileSync(path.join(a.dados, 'anexos', 'int.txt'), 'Anexo pequeno de teste');
  await js(`const c = document.querySelector('.ia-campo'); c.value = 'Rascunho anterior'; c.dispatchEvent(new Event('input'));
    M.go('lib');
    const item = { id: 'int-item', title: 'Briefing INT', type: 'nota', desc: 'Contexto de teste', attachments: [{ name: 'Roteiro & notas.txt', file: 'int.txt' }] };
    void M.iaAnexarContexto(item);`);
  await quando('document.querySelector("[aria-label=\'Conversa de destino\']")');
  await js(`document.querySelector("[aria-label='Conversa de destino']").value = '${s.id}';`);
  await clica('Anexar ao rascunho');
  await quando('document.querySelector(".ia-campo")?.value.includes("Briefing INT")');
  const rascunho = await js('return document.querySelector(".ia-campo").value;');
  assert.match(rascunho, /^Rascunho anterior/);
  assert.match(rascunho, /Roteiro & notas.txt.*\/anexos\/int.txt/);
  const anexo = await fetch(rascunho.match(/http:\/\/127\.0\.0\.1:\d+\/anexos\/int\.txt/)[0]);
  assert.equal(await anexo.text(), 'Anexo pequeno de teste');
  const hist = () => api('GET', '/sessions/' + s.id + '/history');
  assert.equal((await hist()).items.some((e) => e.type === 'message.user'), false);
  await clica('Enviar');
  await quando('/Recebi:/.test(document.querySelector(".ia-rolo")?.innerText)');
  await parado();
  assert.equal((await hist()).items.find((e) => e.type === 'message.user').data.text, rascunho);
  await js(`M.go('tasks'); M.addTask('Tarefa INT');`);
  await js(`M.editTask(M.db.tasks.find((t) => t.text === 'Tarefa INT'));`);
  await quando(`document.querySelector('#eIaSessao option[value="${s.id}"]')`);
  await js(`document.querySelector('#eIaSessao').value = '${s.id}'; document.querySelector('#ok').click();`);
  await quando('document.querySelector(".task [data-a=ia]")');
  await js('document.querySelector(".task [data-a=ia]").click();');
  await quando(`M.ui.page === 'ia' && localStorage.getItem('ml.ia.conversa') === '${s.id}' && document.querySelector('.ia-rolo').textContent.includes('Briefing INT')`);
});

test('INT edição de vídeo pede confiança, acompanha o turno e reabre a mesma conversa', { skip, timeout: 90000 }, async () => {
  const cwd = pasta('int-video & edição');
  await js("M.db.settings.tourOff = true; M.go('ia');");
  await clica('Edição de vídeo');
  await quando('document.querySelector(\'[data-v="perfil"]\')?.value');
  await js(`document.querySelector('[data-v=pasta]').value = ${JSON.stringify(cwd)};
    const campo = document.querySelector('[data-v=caixa] textarea') || document.querySelector('[data-v=direcao]');
    campo.value = 'Montar a abertura INT de teste';
    campo.dispatchEvent(new Event('input', { bubbles: true }));
    const enviar = document.querySelector('[data-v=caixa] .cx-enviar') || document.querySelector('[data-v=comecar]');
    setTimeout(() => enviar.click(), 0);`);
  await quando("document.querySelector('#overlay.on .escolha-caminhos code')", 30000);
  assert.equal(await js("return document.querySelector('#overlay.on .escolha-caminhos code').textContent"), cwd);
  await clica('Confio nesta pasta');
  await quando('document.querySelector("[data-v=chat]")?.textContent.includes("Recebi:")', 30000);
  const idEdicao = await js('return localStorage.getItem("ml-video-edicao") || document.querySelector("[data-v=jobs]")?.value;');
  assert.ok(idEdicao);
  await clica('Abrir conversa');
  await quando('document.querySelector(".ia-rolo")?.textContent.includes("Montar a abertura INT de teste")');
  await clica('Edição de vídeo');
  await quando('document.querySelector("[data-v=chat]")?.textContent.includes("Recebi:")');
  assert.equal(await js('return localStorage.getItem("ml-video-edicao") || document.querySelector("[data-v=jobs]")?.value;'), idEdicao);
});

test('INT oportunidades pela busca, Lixeira, histórico e Em duas versões', { skip, timeout: 90000 }, async () => {
  await js(`document.querySelector(".pet-ola-pular")?.click(); M.db.settings.tourOff = true;
    const cliente = { id: 'int-cliente', nome: 'Cliente INT', status: 'ativo', whats: '11999999999' };
    M.arruma('client', cliente); M.db.clients.push(cliente); M.save();
    M.go('clients'); M.editarOpp(null, 'int-cliente');
    document.querySelector('#oppTitulo').value = 'Negociação INT';
    document.querySelector('#oppValor').value = '123,45';
    document.querySelector('#oppForm').requestSubmit();`);
  const ctrl = (k) => js(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: '${k}', ctrlKey: true, bubbles: true }));`);
  await ctrl('k');
  await quando('document.querySelector("#gq")');
  await js(`const q = document.querySelector('#gq'); q.value = 'negociacao cliente int'; q.dispatchEvent(new Event('input')); document.querySelector('#gres .r').click();`);
  await quando('document.querySelector("#oppTitulo")?.value === "Negociação INT"');
  await js(`const obs = document.querySelector('#oppObs'); obs.value = 'Nota digitada na conversão';
    obs.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#oppFin').click();`);
  await quando('M.db.fin.some((f) => f.desc === "Negociação INT") && !M.modalOpen()');
  await ctrl('z');
  assert.deepEqual(await js(`const o = M.db.opps.find((r) => r.titulo === 'Negociação INT');
    return [o.estagio, o.finId, o.obs, M.db.fin.some((f) => f.oppId === o.id)];`), ['lead', '', 'Nota digitada na conversão', false]);
  await ctrl('y');
  assert.deepEqual(await js(`const o = M.db.opps.find((r) => r.titulo === 'Negociação INT');
    return [o.estagio, o.obs, M.db.fin.some((f) => f.id === o.finId && f.oppId === o.id)];`), ['ganho', 'Nota digitada na conversão', true]);
  assert.deepEqual(await js(`const h = M.hist.ultimo();
    const f = M.db.fin.find((r) => r.desc === 'Negociação INT');
    const original = f.obs; f.obs = 'Edição posterior';
    const desfeito = M.hist.desfazer(h.id);
    const gravado = f.obs; f.obs = original;
    return [desfeito, gravado, M.db.fin.includes(f)];`), [false, 'Edição posterior', true]);
  await ctrl('z');
  await js(`const o = M.db.opps.find((r) => r.titulo === 'Negociação INT');
    o.trazido = { de: 'outro-opp', em: Date.now() }; M.save(); M.go('cfg'); M.verTrazidos();`);
  await clica('Abrir', "document.querySelector('#tzL')");
  await quando('M.ui.page === "clients" && document.querySelector("#oppTitulo")?.value === "Negociação INT"');
  await js(`const id = M.db.opps.find((r) => r.titulo === 'Negociação INT').id;
    document.querySelector('#oppLixo').click();
    M.db.trash.unshift({ kind: 'item', data: M.newItem({ id, type: 'nota', title: 'Mesmo ID em outra lista' }), at: Date.now() });
    M.save(); M.go('trash');`);
  await quando('document.querySelector(".lix-grid")?.innerText.includes("Negociação INT")');
  await clica('Restaurar', "[...document.querySelectorAll('.lix-row')].find((r) => r.textContent.includes('Negociação INT'))");
  assert.ok(await js('return M.db.opps.some((o) => o.titulo === "Negociação INT");'));
  await js(`const o = M.db.opps.find((r) => r.titulo === 'Negociação INT'); M.editarOpp(o); document.querySelector('#oppLixo').click(); M.go('trash');`);
  await js(`[...document.querySelectorAll('.lix-row')].find((r) => r.textContent.includes('Negociação INT')).querySelector('[data-x]').click();`);
  await clica('Apagar de vez', "document.querySelector('#overlay')");
  assert.deepEqual(await js(`return ['Negociação INT', 'Mesmo ID em outra lista'].map((n) => M.db.trash.some((t) => (t.data.title || t.data.titulo) === n));`), [false, true]);
});

test('INT busca da Biblioteca encontra item pelo caminho da pasta nos dois campos de busca', { skip, timeout: 30000 }, async () => {
  await js(`M.db.settings.tourOff = true; M.db.pastas.push({ id: 'int-pai', name: 'Acervo Único' }, { id: 'int-filho', name: 'Materiais INT', parent: 'int-pai' });
    M.db.items.push({ id: 'int-nota', type: 'nota', title: 'Pauta Amarela', pasta: 'int-filho', tags: [], links: [], checklist: [], attachments: [] });
    M.go('lib'); M.ui.q = 'acervo unico / materiais int';`);
  assert.ok(await js('return M.filtered().some((i) => i.id === "int-nota");'));
  await js(`M.ui.q = ''; M.openSearch(); const q = document.querySelector('#gq');
    q.value = 'Acervo Único Materiais INT'; q.dispatchEvent(new Event('input'));`);
  await quando('document.querySelector("#gres")?.textContent.includes("Pauta Amarela")');
  await fecha();
});

test('INT matriz das telas e ficha de cliente nos dois visuais, temas e larguras', { skip, timeout: 90000 }, async () => {
  await quando('!document.querySelector("#toasts > *")', 30000);
  const falhas = [], inicioErros = jsErrors.length;
  await cmd('Runtime.enable');
  const paginas = await js('return Object.keys(M.pages);');
  const saida = path.join(BASE, 'int-capturas');
  fs.mkdirSync(saida, { recursive: true });
  for (const width of [360, 1440]) {
    await cmd('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width === 360 });
    for (const visual of ['voxel', 'modern']) for (const theme of ['light', 'dark']) {
      await js(`Object.assign(M.db.settings, { visualStyle: '${visual}', theme: '${theme}', themeAuto: false, tourOff: true });
        M.applySettings();`);
      for (const p of paginas) {
        const overflow = await js(`M.go(${JSON.stringify(p)}); await new Promise(requestAnimationFrame);
          return document.documentElement.scrollWidth - innerWidth;`);
        if (overflow > 0) falhas.push([width, visual, theme, p, overflow]);
      }
      await js(`M.go('clients'); M.openClient('int-cliente');`);
      const ficha = await js(`const campo = document.querySelector('#contData'), campoBox = campo.getBoundingClientRect(), modal = document.querySelector('.cli-ficha').getBoundingClientRect();
        const curtos = [...document.querySelectorAll('.cli-ficha :is(.btn,.icon-btn,.xbtn,.slot,.cli-bar a,.mic-in)')]
          .filter((e) => e.offsetWidth && (e.offsetWidth < 44 || e.offsetHeight < 44)).map((e) => [e.id || e.className, e.offsetWidth, e.offsetHeight]);
        return { w: innerWidth, v: document.documentElement.dataset.visual, t: document.documentElement.dataset.theme,
          margem: Math.min(campoBox.left - modal.left, modal.right - campoBox.right), larguraData: campoBox.width, curtos };`);
      if (width === 360) {
        if (ficha.margem < 10 || ficha.larguraData < 220 || ficha.curtos.length) falhas.push([width, visual, theme, 'ficha', ficha]);
        await js('document.querySelector("#contData").scrollIntoView({ block: "center" });');
        await espera(280); // a transição da ficha e do fundo precisa terminar antes da captura
        const imagem = await cmd('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(saida, 'crm-' + visual + '-' + theme + '.png'), Buffer.from(imagem.data, 'base64'));
      }
      assert.deepEqual([ficha.w, ficha.v, ficha.t], [width, visual, theme]);
      await fecha();
    }
  }
  await cmd('Emulation.clearDeviceMetricsOverride');
  assert.deepEqual(jsErrors.slice(inicioErros), []);
  assert.deepEqual(falhas, []);
  console.log('INT matriz:', paginas.length * 8, 'telas; capturas em', saida);
});

test('tela A2: pedido longo só libera o Permitir no fim; o que não cabe nem mostra o botão', { skip, timeout: 90000 }, async () => {
  const { s } = await nova(pasta('t2')); await abre(s.id); await envia('ferramenta grande 30000');
  const card = 'document.querySelector(".ia-pede:not(.feito)")', sim = `[...${card}.querySelectorAll("button")].find((b) => /Permitir/.test(b.textContent))`;
  await quando(card); await espera(400);
  assert.equal(await js(`return ${card}.querySelector("pre").textContent.length > 30000`), true);
  assert.equal(await js(`return ${sim}.disabled`), true);
  await js(`${sim}.click()`); await espera(300); assert.equal(log(a).some((x) => x.ev === 'decisao'), false);
  await js(`const d = ${card}.querySelector("pre"); d.scrollTop = d.scrollHeight; ${card}.scrollIntoView({ block: "end" });`);
  await quando(`!${sim}.disabled`); await js(sim + '.click()'); await parado(); await quando('!' + card);
  await envia('ferramenta'); await quando(card); await quando(`!${sim}.disabled`); await clica('Negar', card); // pedido curto: liberado direto
  await parado(); await quando('!' + card);
  await envia('ferramenta grande 200000'); await quando(card);
  assert.equal(await js(`return ${sim} === undefined`), true);
  await clica('Negar', card); await parado();
});
test('tela A3: topo e pergunta de confiança mostram a pasta da conversa, não a do cadastro', { skip, timeout: 90000 }, async () => {
  const A = pasta('t3A'), B = pasta('t3B'), { pj, s } = await nova(A, false);
  await api('PATCH', '/projects/' + pj.id, { revision: pj.revision, cwd: B, trusted: true });
  await abre(s.id); assert.equal(await js('return document.querySelector(".ia-tit small").textContent.includes(' + JSON.stringify(A) + ')'), true);
  await envia('eco confirmado'); await quando('/Você confia nesta pasta/.test((document.querySelector("#overlay") || {}).innerText || "")');
  const t = await js('return document.querySelector("#overlay").innerText'); assert.ok(t.includes(A), t); assert.equal(t.includes(B), false);
  await clica('Confio', 'document.querySelector("#overlay")');
  await quando('/confirmado/.test(document.body.innerText)'); await parado();
});
test('tela A4: disco cheio no final avisa e não fica trabalhando; quando o espaço volta, o aviso some', { skip, timeout: 90000 }, async () => {
  const { s } = await nova(pasta('t4')); await abre(s.id); fs.writeFileSync(path.join(a.falso, 'cheio'), '');
  const avisa = '(() => { const e = document.querySelector(".ia-aviso"); return !!e && !e.hidden && /gravar/.test(e.innerText); })()';
  await envia('eco sem final'); await quando(avisa); await parado();
  await abre(s.id); await quando(avisa); // e depois de recarregar
  fs.renameSync(path.join(a.falso, 'cheio'), path.join(a.falso, 'cheio-nao'));
  await quando('!' + avisa, 20000); assert.equal((await api('GET', '/sessions/' + s.id)).session.unsaved, false);
});
test('tela M7: os dois backups dizem o que não levam', { skip, timeout: 60000 }, async () => {
  await fecha(); await js('M.ui.cfgSec = "💾 Dados e backup"; M.go("cfg")');
  await quando('document.querySelector("#cBakChat") && document.querySelector("#cBakChat").offsetParent');
  assert.match(await js('return document.querySelector("#cBakChat").innerText'), /Não inclui as conversas do Chat da aba IA/);
  await js('M.go("ia")'); await quando('document.querySelector(".ia-lado-h .icon-btn")'); await js('document.querySelector(".ia-lado-h .icon-btn").click()');
  await clica('Exportar backup do chat'); await quando('document.querySelector("#overlay .ia-so-chat")');
  assert.match(await js('return document.querySelector("#overlay .ia-so-chat").innerText'), /só/i);
  await fecha();
});

test('tela 2B: três agentes, menções, citação e capturas em ambos os estilos e tamanhos', { skip, timeout: 90000 }, async () => {
  await cmd('Runtime.enable');
  const providers = (await api('GET', '/providers')).providers;
  const main = await api('POST', '/projects', { cwd: pasta('equipe-revisao'), name: 'Revisão de projeto', trusted: true });
  const other = await api('POST', '/projects', { cwd: pasta('equipe-implementacao'), name: 'Implementação isolada', trusted: true });
  const s = await api('POST', '/sessions', { projectId: main.id, title: 'Revisão de projeto com três IAs', participants: [
    { profileId: providers[0].profiles[0].id, label: 'Claude' },
    { profileId: providers[1].profiles[0].id, label: 'Codex', workspaceProjectId: other.id, modelId: 'gpt-6.2-sol', effort: 'medium' },
    { profileId: providers[2].profiles[0].id, label: 'Antigravity' },
  ] });
  await abre(s.id);
  const pilula = 'document.querySelector(".ia-compor .cx-pilula")', menu = 'document.querySelector(".cx-menu")';
  await js(pilula + '.click()');
  await clica('Antigravity', menu);
  await clica('Consultar opções', menu);
  await quando('document.body.innerText.includes("Opções de Antigravity carregadas.")');
  await js(pilula + '.click()');
  await clica('Antigravity', menu);
  await quando('document.querySelector(".cx-mod[data-m=gemini-flash]")');
  await clica('Codex', menu);
  await clica('gpt-6.2-sol', menu);
  await quando(pilula + '?.textContent.includes("gpt-6.2-sol")');
  const pedido = '@Claude verifique A. @Codex verifique B. @Antigravity verifique C.';
  await envia(pedido);
  await quando('document.querySelectorAll(".ia-dela").length === 3');
  await parado();
  assert.deepEqual(await js('return [...document.querySelectorAll(".ia-dela .ia-quem b")].map((x) => x.textContent).sort()'), ['Antigravity', 'Claude', 'Codex']);
  const msg = (await api('GET', '/sessions/' + s.id + '/history')).items.find((e) => e.type === 'message.user').data;
  assert.equal(msg.text, pedido);
  assert.deepEqual(msg.parts.map((p) => p.text), ['verifique A.', 'verifique B.', 'verifique C.']);
  await clica('Citar');
  await clica('Usar trecho', 'document.querySelector("#overlay")');
  await quando('/Trecho de/.test(document.querySelector(".ia-citacoes").innerText)');
  await js('const c = document.querySelector(".ia-campo"); c.value = "@Claude @Codex Confiram este trecho."; c.dispatchEvent(new Event("input", { bubbles: true }));');
  await quando('document.querySelectorAll(".ia-compor .cx-alvo").length === 2');
  const out = path.join(BASE, 'prints-fase2b');
  fs.mkdirSync(out, { recursive: true });
  for (const visual of ['voxel', 'modern']) {
    for (const theme of ['dark', 'light']) {
      for (const width of [360, 1440]) {
        await cmd('Emulation.setDeviceMetricsOverride', { width, height: width === 360 ? 800 : 920, screenWidth: width, screenHeight: width === 360 ? 800 : 920, deviceScaleFactor: 1, mobile: false });
        await js(`Object.assign(M.db.settings, { visualStyle: '${visual}', theme: '${theme}', themeAuto: false }); M.applySettings();
          document.activeElement.blur();
          const chat = document.querySelector('.ia-rolo'); chat.scrollTop = chat.scrollHeight;`);
        await espera(140);
        const png = path.join(out, visual + '-' + theme + '-' + width + '.png');
        fs.writeFileSync(png, Buffer.from((await cmd('Page.captureScreenshot', { format: 'png', fromSurface: true })).data, 'base64'));
        console.log('PRINT ' + png);
        const match = await js(`const caixa = document.querySelector('.ia-campo').getBoundingClientRect();
          const hit = document.elementFromPoint(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2);
          const adicionar = document.querySelector('.ia-compor .cx-pilula').getBoundingClientRect();
          const modo = document.querySelector('.ia-permissoes');
          const r = modo.getBoundingClientRect();
          const pet = document.createElement('div');
          Object.assign(pet.style, { position: 'fixed', zIndex: '290', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
          document.body.append(pet);
          const modoExposto = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === modo;
          pet.remove();
          return { width: innerWidth, doc: document.documentElement.scrollWidth, visual: document.documentElement.dataset.visual, theme: document.documentElement.dataset.theme,
            modoExposto, adicionarVisivel: adicionar.left >= 0 && adicionar.right <= innerWidth && adicionar.height >= 44,
            exposed: hit?.matches('.ia-campo'), hit: hit ? [hit.tagName, hit.id, String(hit.className)] : null,
            active: document.querySelector('.ia-compor .cx-pilula b').textContent,
            touch: [...document.querySelectorAll('.ia-compor .cx-pe button')].filter((x) => x.offsetParent).map((x) => x.getBoundingClientRect().height),
            placeholder: [...document.querySelector('.ia-compor .cx-pe').childNodes].some((el) => el.nodeType === 3 && el.textContent === 'null') };`);
        assert.equal(match.width, width);
        assert.equal(match.doc, width);
        assert.equal(match.visual, visual);
        assert.equal(match.theme, theme);
        assert.equal(match.active, 'gpt-6.2-sol');
        assert.equal(match.exposed, true, JSON.stringify(match));
        assert.equal(match.placeholder, false);
        if (width === 360) {
          assert.ok(match.touch.every((n) => n >= 43.9), JSON.stringify(match.touch));
          assert.equal(match.adicionarVisivel, true, JSON.stringify(match));
          assert.equal(match.modoExposto, true, JSON.stringify(match));
        }
      }
    }
  }
  const nativeId = 'cd-historico-tela';
  fs.writeFileSync(path.join(a.falso, nativeId + '.json'), JSON.stringify({ sid: nativeId, cwd: main.cwd }));
  const linked = await api('POST', '/sessions/import-native', { projectId: main.id, profileId: providers[1].profiles[0].id, nativeSessionId: nativeId });
  await abre(linked.id);
  await js('document.querySelector(".ia-equipe-b").click()');
  await clica('Opções de Codex', 'document.querySelector("#overlay")');
  await clica('Ver histórico do Codex', 'document.querySelector("#overlay")');
  await quando('/Resposta anterior/.test(document.querySelector(".ia-historico-nativo")?.innerText || "")');
  await clica('Ver mensagens mais antigas', 'document.querySelector("#overlay")');
  await quando('/Resposta antiga/.test(document.querySelector(".ia-historico-nativo")?.innerText || "")');
  assert.equal(await js('return document.querySelector(".ia-historico-nativo").innerText.includes("SAÍDA PRIVADA")'), false);
  assert.deepEqual(jsErrors, []);
});

test('desligar encerra o servidor mesmo se o cliente desconectar antes da resposta', { skip, timeout: 30000 }, async () => {
  const { s } = await nova(pasta('desligar-cliente-sai'));
  const participantId = s.participants[0].id;
  await api('POST', '/sessions/' + s.id + '/messages', {
    clientMessageId: require('node:crypto').randomUUID(), text: 'trava desliga', participantIds: [participantId],
  });
  const child = await ate(() => log(a).filter((x) => x.ev === 'neto').at(-1));
  const req = require('node:http').request({
    host: '127.0.0.1', port: a.porta, method: 'POST', path: '/api/shutdown', headers: { 'X-MyLoot': '1' },
  });
  req.on('error', () => {});
  const enviado = new Promise((resolve) => req.once('finish', resolve));
  req.end();
  await enviado;
  await espera(50);
  req.destroy();
  await ate(() => srv.exitCode !== null, 20000);
  assert.equal(srv.exitCode, 0);
  assert.equal(require('./apoio').vivo(child.pid), false);
});
