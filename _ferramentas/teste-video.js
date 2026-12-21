'use strict';
// Rodar a partir da pasta temporária: node <checkout>/_ferramentas/teste-video.js <teste_leve.js> [chrome.exe]
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const net = require('node:net');
const http = require('node:http');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const [helper, chrome] = process.argv.slice(2);
const leve = require(path.resolve(helper));
const repo = path.resolve(__dirname, '..');
const appPort = 6541, chromePort = 6542;
const url = 'http://127.0.0.1:' + appPort;
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const TEXTO = 'Roteiro de demonstração';
const quadroId = 'a'.repeat(24), cartaoId = 'b'.repeat(24), listaId = 'c'.repeat(24), audioId = 'd'.repeat(24);
const notionId = '75f44511-314f-42ba-a2ef-e654279bd426', baseId = '5beefa71-6f16-4926-a76b-660070de17df', blocoId = 'ecc7f20b-bdaf-4c93-a0df-2cc6c5a3e041';
const abertos = [];
const check = (texto) => console.log('OK ' + texto);
async function esperar(fn, limite = 12000) {
  const inicio = Date.now();
  let erro;
  do {
    try { const r = await fn(); if (r) return r; } catch (e) { erro = e; }
    await pausa(120);
  } while (Date.now() - inicio < limite);
  throw erro || new Error('Tempo de teste esgotado');
}
function fixtures(f, materiais, app, seletor) {
  // As interações externas da rodada terminam nas respostas abaixo.
  const fakes = {
    '/1/members/me/boards': [{ id: quadroId, name: 'Quadro de teste' }],
    ['/1/boards/' + quadroId]: { id: quadroId, name: 'Quadro de teste', lists: [{ id: listaId, name: 'Para editar' }], cards: [{ id: cartaoId, name: 'Cartão de teste', idList: listaId, desc: TEXTO, badges: { attachments: 1, checkItems: 1 } }] },
    ['/1/cards/' + cartaoId]: { id: cartaoId, name: 'Cartão de teste', desc: TEXTO + '\n' + pathToFileURL(materiais).href.replaceAll("'", '%27'), idBoard: quadroId, idList: listaId, attachments: [{ id: audioId, name: 'narração.mp3', isUpload: true, bytes: 20, mimeType: 'audio/mpeg' }, { id: 'link-local', name: 'Link local', url: 'http://127.0.0.1/arquivo.mp3' }], checklists: [{ name: 'Checklist', checkItems: [{ name: 'Revisar abertura' }] }] },
    '/v1/search': { results: [{ id: baseId, object: 'database', title: [{ plain_text: 'Base de teste' }] }, { id: notionId, object: 'page', properties: { title: { type: 'title', title: [{ plain_text: 'Página solta' }] } } }] },
    ['/v1/pages/' + notionId]: { id: notionId, properties: { Nome: { type: 'title', title: [{ plain_text: 'Página de teste' }] }, Logo: { id: 'logo', type: 'files', files: [{ type: 'file', name: 'logo.png', file: { url: 'https://mock.invalid/logo.png', expiry_time: '2099-01-01T00:00:00.000Z' } }] }, Outros: { id: 'outros', type: 'files', files: ['texto.md', 'legenda.srt', 'legenda.vtt', 'filme.mkv', 'doc.docx', 'vazio.md'].map((name) => ({ type: 'file', name, file: { url: 'https://mock.invalid/' + name } })) } } },
    ['/v1/databases/' + baseId]: { id: baseId, title: [{ plain_text: 'Base de teste' }], properties: {} },
    ['/v1/databases/' + baseId + '/query']: { results: [{ id: notionId, properties: { Nome: { type: 'title', title: [{ plain_text: 'Página de teste' }] } } }] },
    ['/v1/blocks/' + notionId + '/children']: { results: [{ id: blocoId, type: 'toggle', has_children: true, toggle: { rich_text: [{ plain_text: 'Detalhes' }] } }] },
    ['/v1/blocks/' + blocoId + '/children']: { results: [{ type: 'paragraph', paragraph: { rich_text: [{ plain_text: TEXTO }] } }, { id: 'narracao', type: 'audio', audio: { type: 'file', name: 'fala.wav', file: { url: 'https://mock.invalid/fala.wav' } } }] },
  };
  fs.writeFileSync(f, `
    const https = require('https'), http = require('http'), fs = require('fs');
    const { EventEmitter } = require('events'), { Readable } = require('stream'), { randomUUID } = require('crypto');
    const { promisify } = require('util'), { execFile } = require('child_process');
    const selecao = require(${JSON.stringify(path.join(app, 'video', 'pasta.js'))}), criar = selecao.criarSeletor;
    selecao.criarSeletor = () => criar({ plataforma: 'win32', executarComando(bin, args, opts) {
      if (bin !== 'powershell.exe' || args.some((a) => a.includes(opts.env.MYLOOT_PICK_TITLE)) || opts.timeout !== 600000 || !opts.signal) throw new Error('protocolo de seletor');
      return promisify(execFile)(process.execPath, [${JSON.stringify(seletor)}], opts);
    } });
    // as skills da pessoa ficam fora: ler centenas delas segura o servidor por vários segundos e estoura o prazo do teste
    const os = require('os'), skills = require(${JSON.stringify(path.join(app, 'video', 'skills.js'))}), listar = skills.listar;
    skills.listar = (...x) => { const h = os.homedir; os.homedir = () => ${JSON.stringify(path.join(materiais, 'home'))}; try { return listar(...x); } finally { os.homedir = h; } };
    const moduloVideo = require.resolve(${JSON.stringify(path.join(app, 'video'))});
    const criarVideo = require(moduloVideo);
    require.cache[moduloVideo].exports = (deps) => criarVideo({ ...deps, abrir: (arquivo) => fs.writeFileSync(require('path').join(deps.data, 'mostrar-teste.txt'), arquivo) });
    const fakes = ${JSON.stringify(fakes)};
    https.request = (o, cb) => Object.assign(new EventEmitter(), { end() {
      const d = fakes[o.path?.split('?')[0]];
      const r = Readable.from([Buffer.from(JSON.stringify(d || {}))]); r.statusCode = d ? 200 : 404; cb(r);
    } });
    let primeiraFala = true;
    https.get = (u, o, cb) => {
      const q = new EventEmitter();
      setImmediate(() => {
        const r = Readable.from(u.pathname === '/vazio.md' ? [] : [Buffer.from('audio simulado')]); r.statusCode = 200;
        r.headers = { 'content-type': u.pathname.endsWith('.png') ? 'image/png' : /\\.(md|srt|vtt|mkv|docx)$/.test(u.pathname) ? 'application/octet-stream' : 'audio/mpeg' };
        if (u.hostname === 'api.trello.com') {
          if (!o.headers.Authorization?.startsWith('OAuth ')) return q.emit('error', new Error('Trello sem OAuth'));
          r.statusCode = 302; r.headers.location = 'https://mock.invalid/trello.mp3';
        } else if (o.headers.Authorization) return q.emit('error', new Error('Autorização enviada ao CDN'));
        if (u.pathname === '/fala.wav' && primeiraFala) { primeiraFala = false; r.statusCode = 403; }
        cb(r);
      });
      return q;
    };
    const original = http.createServer, sessoes = new Map(), anexo = randomUUID();
    const perfil = randomUUID(), participante = randomUUID(), projeto = randomUUID();
    let pasta, token = 0, renovar = true;
    http.createServer = (fn) => original(async (req, res) => {
      if (!req.url.startsWith('/api/chat/')) return fn(req, res);
      const p = new URL(req.url, 'http://127.0.0.1').pathname.slice(9).split('/');
      const s = sessoes.get(p[2]);
      const corpo = async () => { const L = []; for await (const c of req) L.push(c); return JSON.parse(Buffer.concat(L)); };
      let d;
      const erro = (status, code, message, participantId) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ erro: { code, message, retryable: false, participantId } })); };
      if (p[1] === 'bootstrap') d = { token: 'teste-' + (++token) };
      else if (p[1] === 'providers' && renovar) { renovar = false; return erro(401, 'unauthorized', 'A conversa precisa reconectar.'); }
      else if (req.headers['x-myloot-chat-token'] !== 'teste-' + token) return erro(401, 'unauthorized', 'A conversa precisa reconectar.');
      if (p[1] === 'providers') d = p.length === 2 ? { providers: [{ id: 'codex', label: 'IA simulada', profiles: [{ id: perfil, label: 'Perfil de teste', status: 'ready' }, { id: randomUUID(), label: 'Sem login', status: 'login_required' }] }] } :
        { models: [{ id: 'mock-v1', label: 'Modelo simulado', efforts: ['medium'], defaultEffort: 'medium' }], inherited: { efforts: [] }, modes: [] };
      if (p[1] === 'folders') {
        const caminho = new URL(req.url, 'http://localhost').searchParams.get('path');
        d = { path: caminho || '', parent: caminho ? '' : null, items: caminho ? [] : [{ name: 'Materiais de teste', path: ${JSON.stringify(materiais)} }], nextCursor: null };
      }
      if (p[1] === 'attachments') {
        const partes = []; for await (const c of req) partes.push(c);
        d = { id: anexo, name: new URL(req.url, 'http://localhost').searchParams.get('name'), size: Buffer.concat(partes).length, type: 'text/plain' };
      }
      if (p[1] === 'projects') { pasta = (await corpo()).cwd; d = { id: projeto }; }
      if (p[1] === 'sessions' && !p[2]) {
        const x = await corpo();
        d = { id: randomUUID(), revision: 1, participants: [{ ...x.participants[0], id: participante, cwd: pasta, provider: 'codex' }] };
        sessoes.set(d.id, { meta: d, events: [], active: [], trusted: false });
      }
      if (s && !p[3] && req.method === 'PATCH') {
        const x = await corpo();
        if (x.revision !== s.meta.revision) return erro(409, 'revision_conflict', 'A conversa mudou.');
        s.meta.revision++;
        Object.assign(s.meta.participants[0], x.participants[0]);
        d = s.meta;
      }
      if (s && !p[3] && req.method === 'GET') d = { session: s.meta, activeRuns: s.active };
      if (s && p[3] === 'trust') {
        const x = await corpo();
        if (JSON.stringify(x.extraDirs || []) !== JSON.stringify(s.meta.participants[0].extraDirs || [])) return erro(409, 'trust_mismatch', 'Confirme as pastas da conversa.');
        s.trusted = true; d = {};
      }
      if (s && p[3] === 'messages') {
        const x = await corpo();
        if (!s.trusted) return erro(409, 'folder_untrusted', 'Confirme a pasta desta conversa.', participante);
        if (fs.existsSync(process.env.MYLOOT_VIDEO_TEST_FALHAR)) return erro(422, 'model_unavailable', 'Modelo simulado indisponível.');
        fs.appendFileSync(process.env.MYLOOT_VIDEO_TEST_TURNOS, JSON.stringify(x) + '\\n');
        s.active = [{ id: randomUUID(), status: 'running' }];
        const evento = (type, data, runId) => s.events.push({ type, data, runId, seq: s.events.length + 1 });
        evento('message.user', { ...x, messageId: randomUUID(), runs: s.active });
        evento('message.final', { text: 'Acompanhando o render simulado.', messageId: randomUUID() }, s.active[0].id);
        d = { messageId: s.events.at(-2).data.messageId, runs: s.active.map((r) => ({ ...r, participantId: participante })) };
      }
      if (s && p[3] === 'history') {
        const after = Number(new URL(req.url, 'http://localhost').searchParams.get('after'));
        d = { items: s.events.filter((x) => x.seq > after), lastEventId: s.events.length };
      }
      if (s && p[3] === 'cancel') {
        const runs = s.active.map((r) => r.id);
        for (const runId of runs) s.events.push({ type: 'run.state', data: { status: 'cancelled' }, runId, seq: s.events.length + 1 });
        s.active = []; d = { runs };
      }
      if (!d) return erro(404, 'not_found', 'Rota de teste indisponível.');
      res.writeHead(p[1] === 'attachments' ? 201 : p[3] === 'messages' || p[3] === 'cancel' ? 202 : 200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(d));
    });
  `);
}
function filho(exe, args, options) {
  const p = spawn(exe, args, { windowsHide: true, ...options });
  abertos.push(p);
  return p;
}
function runner(app, dir, rev, ...args) {
  return filho(process.execPath, [path.join(app, '_ferramentas', 'video-runner.js'), ...args, '--dir', dir, '--rev', String(rev)], { stdio: ['ignore', 'inherit', 'inherit'] });
}
async function livre(port) {
  const teste = net.createServer();
  await new Promise((res, rej) => { teste.once('error', rej); teste.listen(port, '127.0.0.1', res); });
  await new Promise((res) => teste.close(res));
}
async function api(rota, corpo) {
  const r = await fetch(url + rota, corpo ? { method: 'POST', headers: { 'X-MyLoot': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) } : {});
  const d = await r.json();
  assert(r.ok, JSON.stringify(d));
  return d;
}
async function cdp(tmp) {
  await livre(chromePort);
  const log = fs.openSync(path.join(tmp, 'chrome.log'), 'w');
  const modo = process.env.MYLOOT_TEST_CHROME_LOCAL === '1' ? ['--no-sandbox'] : [];
  filho(chrome, ['--headless', '--enable-automation', '--disable-gpu', '--in-process-gpu', '--no-first-run', '--disable-background-networking', '--disable-component-update', '--no-proxy-server',
    ...modo, '--remote-debugging-port=' + chromePort, '--user-data-dir=' + path.join(tmp, 'chrome'), 'about:blank'], { stdio: ['ignore', log, log] });
  fs.closeSync(log);
  const alvo = await esperar(async () => (await (await fetch('http://127.0.0.1:' + chromePort + '/json/list')).json()).find((x) => x.type === 'page'));
  const ws = new WebSocket(alvo.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  const erros = [], respostas = new Map();
  let n = 0;
  ws.onmessage = ({ data }) => {
    const d = JSON.parse(data);
    if (d.method === 'Runtime.exceptionThrown') erros.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
    if (d.method === 'Page.javascriptDialogOpening') cmd('Page.handleJavaScriptDialog', { accept: true });
    if (d.id && respostas.has(d.id)) { respostas.get(d.id)(d); respostas.delete(d.id); }
  };
  function cmd(method, params = {}) {
    return new Promise((ok, no) => {
      const id = ++n;
      const timer = setTimeout(() => no(new Error(method + ' sem resposta')), 15000);
      respostas.set(id, (d) => { clearTimeout(timer); return d.error ? no(new Error(JSON.stringify(d.error))) : ok(d.result); });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  await cmd('Runtime.enable'); await cmd('Page.enable');
  // a confiança na pasta é pedida numa janela do MyLoot (não no aviso do navegador): a rodada confirma e conta
  await cmd('Page.addScriptToEvaluateOnNewDocument', { source: `setInterval(() => {
    const b = [...document.querySelectorAll('#overlay.on .escolha [data-k="s"]')].find((x) => x.textContent.startsWith('Confio'));
    if (b) { sessionStorage.setItem('ml-teste-confiou', String(Number(sessionStorage.getItem('ml-teste-confiou') || 0) + 1)); b.click(); }
  }, 60);` });
  const js = async (expression) => {
    const r = await cmd('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const print = async (nome) => {
    const r = await cmd('Page.captureScreenshot', { format: 'png' });
    const destino = path.join(tmp, nome + '.png');
    fs.writeFileSync(destino, Buffer.from(r.data, 'base64'));
    console.log(destino);
  };
  return { cmd, js, print, erros, fechar: async () => { cmd('Browser.close').catch(() => {}); await pausa(400); ws.close(); } };
}
async function testarRange(rota) {
  const inteiro = Buffer.from(await (await fetch(url + rota)).arrayBuffer());
  const r = await fetch(url + rota, { headers: { Range: 'bytes=-4' } });
  assert.equal(r.status, 206);
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), inteiro.subarray(-4));
  for (const range of ['bytes=-', 'bytes=-0']) {
    const invalido = await fetch(url + rota, { headers: { Range: range } });
    assert.equal(invalido.status, 416);
    assert.equal(invalido.headers.get('content-range'), 'bytes */' + inteiro.length);
  }
  const invalido = await fetch(url + rota, { headers: { Range: 'bytes=1-2lixo' } });
  assert.equal(invalido.status, 200);
  assert.deepEqual(Buffer.from(await invalido.arrayBuffer()), inteiro);
}
// Contêiner mínimo para os testes de estrutura e duração, sem anexos reais.
function mp4DeTeste() {
  const caixa = (tipo, corpo) => {
    const h = Buffer.alloc(8); h.writeUInt32BE(8 + corpo.length); h.write(tipo, 4);
    return Buffer.concat([h, corpo]);
  };
  const mvhd = Buffer.alloc(100);
  mvhd.writeUInt32BE(1000, 12); mvhd.writeUInt32BE(2000, 16);
  return Buffer.concat([caixa('ftyp', Buffer.from('isom0000')), caixa('moov', caixa('mvhd', mvhd)), caixa('mdat', Buffer.alloc(4))]);
}
async function regressoesServidor(tmp, materiais, app) {
  const resultados = [];
  async function caso(nome, fn) {
    try { await fn(); check(nome); }
    catch (e) { console.error('FALHOU ' + nome + ': ' + e.message); resultados.push(nome); }
  }
  await caso('11: turno simulado do Codex herdado recebe escrita extra só na pasta da revisão', () => {
    const teste = spawnSync(process.execPath, ['--test', '--test-name-pattern=Codex herdado só acrescenta',
      path.join(repo, 'test', 'chat', 'motor32.test.js')], { encoding: 'utf8', windowsHide: true });
    assert.equal(teste.status, 0, teste.stderr || teste.stdout);
    assert.match(teste.stdout, /Codex herdado só acrescenta/);
  });
  await caso('Contrato do Chat, renovação de token e perfis disponíveis', async () => {
    const M = {};
    const chamadas = [];
    vm.runInNewContext(fs.readFileSync(path.join(app, 'public', 'video-chat.js'), 'utf8'), {
      M, fetch: (rota, opcoes) => {
        chamadas.push(rota);
        return fetch(url + rota, opcoes);
      },
    });
    const chat = M.videoChat();
    const perfis = await chat.conectar();
    assert.equal(perfis.length, 1);
    assert.equal(perfis[0].label, 'IA simulada · Perfil de teste');
    assert.equal(chamadas.filter((r) => r.endsWith('/bootstrap')).length, 2);
    const s = await chat.criar({ pastaTrabalho: materiais, titulo: 'Teste' }, { profileId: perfis[0].id });
    await assert.rejects(chat.mensagem(s.id, 'Simulação', crypto.randomUUID()),
      (e) => e.code === 'folder_untrusted' && e.participantId === s.participants[0].id && /Confirme a pasta/.test(e.message));
  });
  await caso('Validação de file URI, contagem e rejeição da raiz', async () => {
    fs.writeFileSync(path.join(materiais, 'contar.txt'), 'arquivo de teste');
    const resultado = await api('/api/video/pasta/validar', { caminho: pathToFileURL(materiais).href });
    assert.equal(resultado.existe, true);
    assert.equal(resultado.arquivos, 1);
    assert.equal((await api('/api/video/pasta/validar', { caminho: path.parse(tmp).root })).existe, false);
  });
  await caso('Aspas, barras, espaços, acentos e motivos de validação', async () => {
    const p = '/api/video/pasta/validar';
    for (const caminho of ['  "' + materiais + path.sep + '"  ', " '" + pathToFileURL(materiais).href + "' ", ' ' + materiais + ' ']) {
      assert.equal((await api(p, { caminho })).caminho, materiais);
    }
    const razoes = new Map([[path.parse(tmp).root, 'disco'], [path.join(tmp, 'inexistente'), 'inexistente'],
      [path.join(materiais, 'contar.txt'), 'arquivo'], ['file://servidor/%2f', 'caminho'], ['.\meu-video', 'caminho']]);
    for (const [caminho, codigo] of razoes) {
      const r = await api(p, { caminho });
      assert.equal(r.codigo, codigo);
      assert(r.mensagem);
    }
  });
  await caso('Inventário por tipo, metadados, profundidade e atalho descartado', async () => {
    const base = path.join(tmp, 'inventário'), prof = path.join(base, ...'1234567');
    fs.mkdirSync(prof, { recursive: true });
    fs.writeFileSync(path.join(prof, 'oculto.mp4'), 'fora da profundidade');
    for (const nome of ['som.wav', 'cena.mov', 'capa.png', 'roteiro.md', 'outro.bin']) fs.writeFileSync(path.join(base, nome), 'dado');
    fs.symlinkSync(materiais, path.join(base, 'atalho'), process.platform === 'win32' ? 'junction' : 'dir');
    const d = await api('/api/video/pasta/arquivos', { caminho: base });
    assert.deepEqual(new Set(d.arquivos.map((a) => a.tipo)), new Set(['audio', 'video', 'imagem', 'texto', 'outro']));
    assert.equal(d.arquivos.length, 5);
    assert.deepEqual(d.arquivos.filter((a) => !a.marcado).map((a) => a.nome), ['outro.bin']);
    assert(d.arquivos.every((a) => a.nome === a.relativo && a.tamanho === 4 && !Number.isNaN(Date.parse(a.data))));
    assert.deepEqual(d.cortes, ['profundidade']);
    assert.equal((await api('/api/video/pasta/validar', { caminho: path.join(base, 'atalho') })).codigo, 'atalho');
  });
  await caso('Limite de quantidade e mensagem para escolher a pasta do vídeo', async () => {
    const grande = path.join(tmp, 'estudio-grande');
    fs.mkdirSync(grande);
    for (let i = 0; i < 1001; i++) fs.writeFileSync(path.join(grande, 'gravação de teste número ' + i + '.mp4'), '');
    const d = await api('/api/video/pasta/arquivos', { caminho: grande });
    assert.equal(d.arquivos.length, d.limites.arquivos);
    assert(d.cortes.includes('quantidade'));
    assert.equal(d.arquivos.length, 1000);
    const { job } = await api('/api/video/jobs', { direcao: 'Editar', pastaVideo: grande, arquivosSelecionados: d.arquivos.map((a) => a.caminho) });
    assert.equal(job.arquivosSelecionados.length, 1000);
    const { promptInicial } = await api('/api/video/jobs/' + job.id + '/iniciar', {});
    assert(promptInicial.includes('arquivos.json') && promptInicial.length < 60000, 'A lista longa vai num arquivo, não na mensagem.');
    assert(fs.readFileSync(path.join(tmp, 'dados', 'video-jobs', job.id, 'arquivos.json'), 'utf8').includes(d.arquivos.at(-1).nome));
    await api('/api/video/jobs/' + job.id + '/cancelar', { rev: 1 });
    await assert.rejects(api('/api/video/jobs', { direcao: 'Editar', pastaVideo: '' }), /Esse caminho está incompleto/);
  });
  await caso('Pasta do estúdio, seleção persistida, pasta extra e entrega sem sobrescrever', async () => {
    const estudio = path.join(tmp, 'estúdio'), pastaVideo = path.join(tmp, 'projeto novo');
    const skill = path.join(estudio, 'skills-fonte', 'simulada');
    fs.mkdirSync(skill, { recursive: true });
    fs.writeFileSync(path.join(skill, 'SKILL.md'), '---\nname: skill-do-estudio\n---\nSkill de teste.');
    fs.mkdirSync(pastaVideo);
    const trecho = path.join(pastaVideo, 'apresentação.mp4'), avulso = path.join(materiais, "música d'água & trilha.wav");
    for (const f of [trecho, avulso, path.join(pastaVideo, 'não incluir.md')]) fs.writeFileSync(f, 'dado');
    const d = (await api('/api/video/skills?estudio=' + encodeURIComponent(estudio))).skills.find((s) => s.nome === 'skill-do-estudio');
    assert.equal(d.origem, 'Estúdio');
    const r = await api('/api/video/arquivos/validar', { caminhos: [avulso], pasta: pastaVideo });
    assert.equal(r.arquivos[0].externo, true);
    const anexo = crypto.randomUUID();
    const { job } = await api('/api/video/jobs', { direcao: 'Edição com seleção', pastaVideo, pastaEstudio: estudio,
      arquivosSelecionados: [trecho, avulso, trecho], anexosChat: [anexo], ajustes: { formato: '9:16' }, skillId: d.id });
    assert.deepEqual(job.pastasExtras, [estudio, materiais]);
    assert.deepEqual(job.anexosChat, [anexo]);
    assert.equal(job.pastaMateriais, pastaVideo);
    const prefixo = '/api/video/jobs/' + job.id;
    assert.deepEqual((await api(prefixo)).job.arquivosSelecionados.map((a) => a.caminho), [trecho, avulso]);
    const v = await api(prefixo + '/iniciar', {});
    assert(v.promptInicial.includes('apresentação.mp4') && v.promptInicial.includes(JSON.stringify(avulso)));
    assert(!v.promptInicial.includes('não incluir.md'));
    assert.match(v.promptInicial, /a menos que a pessoa peça/);
    assert.match(v.promptInicial, /9:16/);
    const mp4 = mp4DeTeste();
    fs.writeFileSync(path.join(v.pastaRevisao, 'saida.mp4'), mp4);
    fs.writeFileSync(path.join(v.pastaRevisao, 'estado.json'), JSON.stringify({ rev: 1, estado: 'done' }));
    const ocupado = path.join(pastaVideo, 'MyLoot-' + job.id.slice(3) + '-v1.mp4');
    fs.writeFileSync(ocupado, 'arquivo do usuário');
    const esperado = ocupado.slice(0, -4) + '-2.mp4';
    await esperar(() => fs.existsSync(esperado));
    assert.equal(fs.readFileSync(ocupado, 'utf8'), 'arquivo do usuário');
    const [entrega, mesma] = await Promise.all([api(prefixo + '/entregar', { rev: 1 }), api(prefixo + '/entregar', { rev: 1 })]);
    assert.equal(path.dirname(entrega.caminho), pastaVideo);
    assert.equal(entrega.caminho, mesma.caminho);
    assert.deepEqual(fs.readFileSync(entrega.caminho), mp4);
    assert.equal(entrega.caminho, esperado);
    const mostrado = path.join(tmp, 'dados', 'mostrar-teste.txt');
    await api(prefixo + '/abrir', { rev: 1, alvo: 'mostrar-saida' });
    assert.equal(fs.readFileSync(mostrado, 'utf8'), esperado);
    fs.renameSync(esperado, esperado + '.movido');
    await api(prefixo + '/abrir', { rev: 1, alvo: 'mostrar-saida' });
    assert.equal(fs.readFileSync(mostrado, 'utf8'), path.join(v.pastaRevisao, 'saida.mp4'));
    assert(!(await api(prefixo)).job.entregasLocais[1]);
    assert.equal((await api(prefixo + '/entregar', { rev: 1 })).caminho, esperado);
    const corrigir = (t, tFim) => api(prefixo + '/corrigir', { rev: 1, texto: 'Trecho', modo: 'enfileirar', escopo: 'trecho', t, tFim });
    for (const [a, b] of [[-1, 1], [0, -1], ['1', 2], [0, '1'], [1, 1], [1, 0.5], [2.06, 3], [0, 2.051]]) await assert.rejects(corrigir(a, b));
    await corrigir(0, 2.05);
    const pedir = (escopo, t, tFim) => api(prefixo + '/corrigir', { rev: 1, texto: 'Escopo', modo: 'enfileirar', escopo, t, tFim });
    assert.equal((await pedir('geral', -1, 200)).t, null);
    assert.equal((await pedir('instante', 1, 0)).tFim, null);
    await assert.rejects(pedir('instante', 10, null), /além/);
    check('F: campos ocultos são ignorados e o instante visível respeita a duração');
    const outro = Buffer.from(mp4);
    outro[outro.length - 1] ^= 1;
    fs.writeFileSync(path.join(v.pastaRevisao, 'saida.mp4'), outro);
    const novo = ocupado.slice(0, -4) + '-3.mp4';
    await esperar(() => fs.existsSync(novo));
    assert.deepEqual(fs.readFileSync(esperado), mp4);
    assert.deepEqual(fs.readFileSync(novo), outro);
    await api(prefixo + '/abrir', { rev: 1, alvo: 'mostrar-saida' });
    assert.equal(fs.readFileSync(mostrado, 'utf8'), novo);
    const registro = path.join(tmp, 'dados', 'video-jobs', job.id, 'job.json');
    const legado = JSON.parse(fs.readFileSync(registro));
    delete legado.entregasOrigem; delete legado.entregasLocais;
    fs.writeFileSync(registro, JSON.stringify(legado));
    assert.equal((await api(prefixo + '/entregar', { rev: 1 })).caminho, novo);
    assert(!fs.existsSync(ocupado.slice(0, -4) + '-4.mp4'));
    check('D: revisão refeita preserva a cópia anterior e adota MP4 legado idêntico');
    await assert.rejects(api(prefixo + '/entregar', { rev: 2 }), /Revisão inválida/);
  });
  await caso('Caminho com aspas curvas, de rede, só a letra e disco desconectado', async () => {
    const p = '/api/video/pasta/validar';
    assert.equal((await api(p, { caminho: '“' + materiais + '”' })).caminho, materiais);
    if (process.platform !== 'win32') return;
    assert.equal((await api(p, { caminho: '\\\\servidor\\video' })).codigo, 'rede');
    assert.equal((await api(p, { caminho: 'C:' })).codigo, 'disco');
    const livre = [...'QRSTUVWXYZ'].find((l) => !fs.existsSync(l + ':\\'));
    if (livre) assert.match((await api(p, { caminho: livre + ':\\video' })).mensagem, /não está conectado/);
  });
  await caso('Estúdio igual ou dentro da pasta do vídeo, MP4 do MyLoot e pastas de sistema', async () => {
    const base = path.join(tmp, 'Mistura'), dentro = path.join(base, 'Estudio');
    for (const f of ['bruto.mp4', 'MyLoot-' + 'a'.repeat(24) + '-v2.mp4', 'Estudio/logo.png', '.git/objeto.png', 'node_modules/x/icone.png']) {
      fs.mkdirSync(path.dirname(path.join(base, f)), { recursive: true });
      fs.writeFileSync(path.join(base, f), 'dado');
    }
    const com = await api('/api/video/pasta/arquivos', { caminho: base, fora: dentro });
    assert.deepEqual(com.arquivos.map((a) => a.nome).sort(), ['MyLoot-' + 'a'.repeat(24) + '-v2.mp4', 'bruto.mp4']);
    assert.deepEqual(com.arquivos.filter((a) => a.marcado).map((a) => a.nome), ['bruto.mp4']);
    assert((await api('/api/video/pasta/arquivos', { caminho: base })).arquivos.some((a) => a.nome === 'logo.png'));
    if (process.platform === 'win32') await assert.rejects(api('/api/video/jobs', { direcao: 'Editar', pastaVideo: base, pastaEstudio: base.toUpperCase() }), /pastas diferentes/);
  });
  await caso('Conversa sem vídeo, pasta que sumiu e pedido aplicado sem marcação', async () => {
    const pastaVideo = path.join(tmp, 'vai sumir');
    fs.mkdirSync(pastaVideo);
    const { job } = await api('/api/video/jobs', { direcao: 'Só conversa', pastaVideo }), r = '/api/video/jobs/' + job.id;
    await api(r + '/chat', { chatSessionId: crypto.randomUUID() });
    const v = await api(r + '/iniciar', {}), runId = crypto.randomUUID();
    await api(r + '/turno-chat', { rev: 1, runId });
    await api(r + '/fim-chat', { rev: 1, runId, status: 'completed' });
    assert.equal((await api(r)).estado.semVideo, 'completed');
    const pronto = async (dir, rev) => {
      fs.writeFileSync(path.join(dir, 'saida.mp4'), mp4DeTeste());
      fs.writeFileSync(path.join(dir, 'estado.json'), JSON.stringify({ rev, estado: 'done' }));
    };
    await pronto(v.pastaRevisao, 1);
    await esperar(async () => (await api(r)).estado.saida);
    const pedir = (texto) => api(r + '/corrigir', { texto, escopo: 'geral', rev: 1, modo: 'aplicar_agora' });
    const primeiro = await pedir('Legenda maior');
    await pronto((await api(r + '/iniciar', { pedidoId: primeiro.id })).pastaRevisao, 2);
    await esperar(async () => (await api(r)).estado.saida);
    const segundo = await pedir('Outra cor');
    await api(r + '/iniciar', { pedidoId: segundo.id });
    const p = (await api(r)).pedidos.find((x) => x.id === primeiro.id);
    assert.equal(p.status, 'feito'); assert.equal(p.revAplicada, 2);
    await api(r + '/cancelar', { rev: 3, confirmado: true });
    assert.equal((await api(r)).pastaExiste, true);
    fs.renameSync(pastaVideo, pastaVideo + ' daqui');
    assert.equal((await api(r)).pastaExiste, false);
  });
  await caso('Trabalho no formato 3.1 abre sem regravação e aceita iniciar', async () => {
    const { job } = await api('/api/video/jobs', { direcao: 'Trabalho legado', pastaMateriais: materiais });
    const arq = path.join(tmp, 'dados', 'video-jobs', job.id, 'job.json');
    const antes = fs.readFileSync(arq, 'utf8');
    const r = '/api/video/jobs/' + job.id;
    const recebido = (await api(r)).job;
    assert.equal(recebido.pastaVideo, undefined);
    assert.equal(recebido.pastaTrabalho, materiais);
    assert.equal(fs.readFileSync(arq, 'utf8'), antes);
    assert.match((await api(r + '/iniciar', {})).promptInicial, /Trabalho legado/);
    await api(r + '/cancelar', { rev: 1 });
  });
  await caso('Seletor falso em UTF-8 e título hostil passa só pelo ambiente', async () => {
    const titulo = 'teste:imediato $([Math]::Sqrt(9)) & \'ação\'', inicio = '"' + materiais + '"';
    const pasta = await api('/api/video/pasta/escolher', { id: crypto.randomUUID(), inicio, titulo });
    assert.equal(pasta.caminho, materiais);
    const r = await api('/api/video/arquivos/escolher', { id: crypto.randomUUID(), inicio, titulo });
    assert.deepEqual(r.caminhos, [path.join(materiais, 'contar.txt'), path.join(materiais, "música d'água & trilha.wav")]);
    const audio = await api('/api/video/arquivos/escolher', { id: crypto.randomUUID(), inicio, titulo, tipos: ['.wav'] });
    assert.deepEqual(audio.caminhos, [path.join(materiais, "música d'água & trilha.wav")]);
  });
  await caso('Seletor falso demorado, concorrência, cancelamento normal e indisponibilidade', async () => {
    const base = '/api/video/pasta/', id = crypto.randomUUID();
    const p = api(base + 'escolher', { id, inicio: materiais, titulo: 'teste:demorado' });
    await esperar(async () => (await api(base + 'escolher', { id: crypto.randomUUID(), titulo: 'teste:vazio' })).estado === 'ocupado');
    await api(base + 'cancelar-seletor', { id });
    assert.deepEqual(await p, { estado: 'cancelado', caminho: null, caminhos: [] });
    const inicio = Date.now();
    const tarde = await api(base + 'escolher', { id: crypto.randomUUID(), inicio: materiais, titulo: 'teste:demorado' });
    assert.equal(tarde.caminho, materiais);
    assert(Date.now() - inicio >= 500);
    assert.equal((await api(base + 'escolher', { titulo: 'teste:vazio' })).estado, 'cancelado');
    assert.equal((await api(base + 'escolher', { titulo: 'Indisponível' })).estado, 'indisponivel');
  });
  await caso('GET preserva job sem diretório de revisões', async () => {
    const { job } = await api('/api/video/jobs', { direcao: 'Teste de revisão ausente' });
    const raiz = path.join(tmp, 'dados', 'video-jobs', job.id);
    fs.renameSync(path.join(raiz, 'revisoes'), path.join(raiz, 'revisoes-arquivadas'));
    assert.deepEqual((await api('/api/video/jobs/' + job.id)).entregas, []);
  });
  await caso('Fila: reserva liberada e reserva antiga expirada, sem regravar o job em espera', async () => {
    const a = async (direcao) => '/api/video/jobs/' + (await api('/api/video/jobs', { direcao })).job.id;
    const primeira = await a('Reserva com falha');
    const segunda = await a('Próxima edição');
    const terceira = await a('Reserva expirada');
    const r = await api(primeira + '/iniciar', {});
    const arq = path.join(tmp, 'dados', 'video-jobs', segunda.split('/').pop(), 'job.json');
    const antes = fs.readFileSync(arq, 'utf8');
    try {
      const espera = await api(segunda + '/iniciar', {});
      assert.equal(espera.fila, 1);
      assert.deepEqual(espera.donos, [primeira.split('/').pop()]);
      assert.equal(fs.readFileSync(arq, 'utf8'), antes);
      assert.equal((await api(primeira + '/liberar', { clientMessageId: r.clientMessageId })).estado.estado, 'idle');
      assert.equal((await api(terceira + '/iniciar', {})).fila, 1);
      const andamento = await api(segunda + '/iniciar', {});
      assert(andamento.pastaRevisao);
      const j = andamento.job;
      j.execucao.solicitadaEm = '2000-01-01T00:00:00.000Z';
      fs.writeFileSync(arq, JSON.stringify(j));
      assert.equal((await api(segunda)).estado.estado, 'idle');
      assert((await api(terceira + '/iniciar', {})).pastaRevisao);
    } finally {
      for (const rota of [primeira, segunda, terceira]) await api(rota + '/cancelar', { rev: 1 });
    }
  });
  await caso('Término do chat preserva render em execução', async () => {
    const { job } = await api('/api/video/jobs', { direcao: 'Render prossegue após o chat' });
    const rota = '/api/video/jobs/' + job.id;
    await api(rota + '/chat', { chatSessionId: crypto.randomUUID() });
    const r = await api(rota + '/iniciar', {});
    const runId = crypto.randomUUID();
    try {
      await api(rota + '/turno-chat', { rev: 1, runId });
      fs.writeFileSync(path.join(r.pastaRevisao, 'estado.json'), JSON.stringify({ rev: 1, estado: 'running' }));
      await api(rota + '/fim-chat', { rev: 1, runId, status: 'completed' });
      assert.equal((await api(rota)).estado.estado, 'running');
      const antigo = new Date(Date.now() - 120000).toISOString();
      const estado = path.join(r.pastaRevisao, 'estado.json');
      const gravar = (mais) => fs.writeFileSync(estado, JSON.stringify({ rev: 1, estado: 'running', atualizadoEm: antigo, ...mais }));
      gravar({ pid: process.pid, pidMotor: process.pid });
      assert.equal((await api(rota)).estado.estado, 'running');
      const batimento = spawnSync(process.execPath, [path.join(app, '_ferramentas', 'video-runner.js'), 'state', '--dir', r.pastaRevisao, '--rev', '1']);
      assert.equal(batimento.status, 0);
      const pulso = JSON.parse(fs.readFileSync(estado, 'utf8'));
      assert.equal(pulso.pid, process.pid); assert.equal(pulso.pidMotor, process.pid); assert.equal(pulso.pidDesde, antigo); assert.equal(pulso.pulsoAvulso, false);
      check('5: pulso sem --pid conserva o motor declarado e a data de declaração'); assert(Number.isFinite(Date.parse(pulso.atualizadoEm)));
      gravar({ pid: batimento.pid, pidMotor: process.pid });
      assert.equal((await api(rota)).estado.estado, 'running');
      gravar({ pid: batimento.pid, atualizadoEm: new Date().toISOString() });
      assert.equal((await api(rota)).estado.estado, 'running');
      gravar({ pid: process.pid, atualizadoEm: '2000-01-01T00:00:00.000Z' });
      assert.match((await api(rota)).estado.erro, /A IA parou/);
      check('B: PID encerrado com pulso recente e PID de antes do último boot');
      gravar({ pid: batimento.pid });
      assert.match((await api(rota)).estado.erro, /A IA parou/);
      gravar({});
      assert.match((await api(rota)).estado.erro, /A IA parou/);
      fs.writeFileSync(path.join(r.pastaRevisao, 'ultimo.json'), '{}');
      assert.equal((await api(rota)).estado.estado, 'running');
      fs.writeFileSync(path.join(r.pastaRevisao, 'saida.mp4'), mp4DeTeste().subarray(0, -3));
      const falhou = spawnSync(process.execPath, [path.join(app, '_ferramentas', 'video-runner.js'), 'done', '--dir', r.pastaRevisao, '--rev', '1']);
      assert.equal(falhou.status, 1);
      assert.match((await api(rota)).estado.erro, /MP4 está incompleto/);
      fs.writeFileSync(estado, JSON.stringify({ rev: 1, estado: 'done' }));
      assert.equal((await api(rota)).estado.estado, 'failed');
    } finally { await api(rota + '/cancelar', { rev: 1, confirmado: true }); }
  });
  await caso('Fila persistida, envio único sem aba, pasta da revisão e fim do chat sem POST', async () => {
    const data = path.join(tmp, 'fila-isolada'), base = path.join(data, 'video-jobs');
    const sid = crypto.randomUUID(), participante = { id: crypto.randomUUID(), profileId: crypto.randomUUID(), cwd: materiais };
    const jid = 'vj-' + crypto.randomBytes(12).toString('hex'), raiz = path.join(base, jid);
    const dir = path.join(raiz, 'revisoes', 'rev-001'), arq = path.join(raiz, 'job.json');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(arq, JSON.stringify({ id: jid, titulo: 'Teste', direcao: 'Editar', revisao: 1, pastaTrabalho: materiais, chatSessionId: sid }));
    const lerJob = () => JSON.parse(fs.readFileSync(arq, 'utf8'));
    let envios = 0, ocupado = true, texto, arquivoEnviado;
    const runId = crypto.randomUUID();
    const chat = { meta: () => ({ id: sid, participants: [participante] }), ativos: () => ocupado ? [{}] : [],
      pedido: () => null, respostas: () => [{ status: 'completed', gravado: true }],
      enviar(id, b) { assert.equal(id, sid); envios++; texto = b.text; arquivoEnviado = b.attachments[0]; return { runs: [{ id: runId }] }; } };
    const criarVideo = require(path.join(app, 'video'));
    const modulo = criarVideo({ data, root: app, readBody: async () => Buffer.from('{"rev":1}'), chat: () => chat, send: (_, status, d) => d });
    const video = modulo.interno;
    const consultar = () => modulo({ method: 'GET', headers: { host: '127.0.0.1:6541' }, socket: { localPort: 6541 } }, {},
      new URL('http://127.0.0.1:6541/api/video/jobs/' + jid));
    const anexo = crypto.randomUUID(), x = { jobId: jid, rev: 1, anexos: [anexo], direcao: 'Direção nova' };
    video.enfileirar(sid, participante, x);
    video.enfileirar(sid, participante, x);
    assert.deepEqual(lerJob().esperaVideo.pedido.anexos, [anexo]);
    assert.equal(video.pastaDoTurno(sid, null, materiais), fs.realpathSync(dir));
    assert.equal(video.pastaDoTurno(crypto.randomUUID(), null, materiais), null);
    await pausa(1700);
    assert.equal(envios, 0);
    const outroId = 'vj-' + crypto.randomBytes(12).toString('hex'), outra = path.join(base, outroId);
    fs.mkdirSync(outra);
    fs.writeFileSync(path.join(outra, 'job.json'), JSON.stringify({ id: outroId, revisao: 1, execucao: { rev: 1, solicitadaEm: new Date().toISOString() } }));
    assert.equal((await consultar()).fila, 1);
    fs.writeFileSync(path.join(outra, 'job.json'), JSON.stringify({ id: outroId, revisao: 1, titulo: 'Próxima edição', pastaTrabalho: materiais }));
    assert.equal((await consultar()).fila, 0);
    check('E: a posição do pedido guardado muda quando a edição à frente libera a vez');
    ocupado = false;
    const estadoFile = path.join(dir, 'estado.json');
    fs.writeFileSync(estadoFile, JSON.stringify({ rev: 1, estado: 'running' }));
    await pausa(1600);
    assert(lerJob().esperaVideo && !lerJob().execucao);
    fs.renameSync(estadoFile, estadoFile + '.anterior');
    const enviarNormal = chat.enviar;
    let semInicio;
    const instantes = [];
    for (const code of ['closing', 'queue_full', 'disk_error']) {
      let chamadas = 0;
      chat.enviar = (_, b) => {
        chamadas++; instantes.push(Date.now());
        if (code === 'disk_error') semInicio = b.clientMessageId;
        throw Object.assign(new Error('erro simulado'), { code });
      };
      await esperar(() => chamadas > 0);
      assert(lerJob().esperaVideo && !lerJob().execucao && !lerJob().erroFila);
    }
    assert(instantes[2] - instantes[1] >= 2900);
    assert.match((await consultar()).avisoFila, /pedido continua guardado/);
    const operar = (id, acao) => modulo({ method: 'POST', headers: { host: '127.0.0.1:6541' }, socket: { localPort: 6541 } }, {},
      new URL(url + '/api/video/jobs/' + id + '/' + acao));
    assert((await operar(outroId, 'iniciar')).clientMessageId);
    await operar(outroId, 'cancelar');
    check('3: recuo crescente avisa, mantém o pedido e deixa a próxima edição começar');
    chat.pedido = (_, mid) => mid === semInicio ? { semInicio: true, runs: [{ id: crypto.randomUUID() }] } : null;
    chat.enviar = (id, b) => { assert.notEqual(b.clientMessageId, semInicio); return enviarNormal(id, b); };
    await esperar(() => lerJob().execucao?.fim === 'completed');
    assert.equal(envios, 1); assert.equal(arquivoEnviado, anexo);
    assert(texto.includes('Direção nova'));
    assert.equal(lerJob().execucao.runId, runId); assert(!lerJob().esperaVideo);
    const final = fs.readFileSync(arq, 'utf8');
    await pausa(1700);
    assert.equal(fs.readFileSync(arq, 'utf8'), final);
    video.enfileirar(sid, participante, x);
    const meta = chat.meta;
    chat.meta = () => null;
    await esperar(() => lerJob().erroFila);
    chat.meta = meta;
    assert.equal(lerJob().erroFila.texto, x.direcao);
    assert.deepEqual(lerJob().erroFila.pedido.anexos, [anexo]);
    video.enfileirar(sid, participante, x);
    assert.equal(lerJob().erroFila.texto, x.direcao);
    const cancelado = await operar(jid, 'cancelar');
    assert.equal(cancelado.job.erroFila.texto, x.direcao);
    assert.deepEqual(cancelado.job.erroFila.pedido.anexos, [anexo]);
    const ped = { id: 'ped-' + crypto.randomBytes(12).toString('hex'), criadoEm: new Date().toISOString(), status: 'pendente', texto: 'Mover legenda', escopo: 'instante' };
    fs.writeFileSync(path.join(raiz, 'pedidos.jsonl'), JSON.stringify(ped) + '\n');
    video.enfileirar(sid, participante, { ...x, direcao: '', pedidoId: ped.id });
    chat.meta = () => null;
    await esperar(() => lerJob().erroFila?.emMudancas);
    assert.equal(lerJob().erroFila.texto, '');
    assert((await consultar()).pedidos.some((p) => p.id === ped.id && p.status === 'pendente'));
    const geral = { ...ped, id: 'ped-' + crypto.randomBytes(12).toString('hex'), escopo: 'geral', texto: 'Nova versão' };
    fs.appendFileSync(path.join(raiz, 'pedidos.jsonl'), JSON.stringify(geral) + '\n');
    video.enfileirar(sid, participante, { ...x, direcao: '', pedidoId: geral.id });
    const parado = await operar(jid, 'cancelar');
    assert.equal(parado.job.erroFila.texto, geral.texto);
    assert.equal(parado.pedidos.find((p) => p.id === geral.id).status, 'cancelado');
    chat.meta = meta;
    check('1 e 4: pedido de ponto fica em Mudanças e Parar devolve direção e anexos da fila');
    check('A: erro passageiro mantém fila sem reserva, falha definitiva conserva texto e anexo após novo envio');
    fs.writeFileSync(estadoFile, JSON.stringify({ rev: 1, estado: 'running', atualizadoEm: '2000-01-01' }));
    const antigo = { ...lerJob(), execucao: null };
    assert.equal(video.estado(antigo).estado, 'interrompido');
    assert.equal(video.estado({ ...antigo, chatSessionId: null }).estado, 'interrompido');
    chat.meta = () => null;
    assert.equal(video.estado(antigo).estado, 'interrompido');
    chat.meta = () => { throw new Error('consulta indisponível'); };
    assert.equal(video.estado(antigo).estado, 'interrompido');
    fs.writeFileSync(estadoFile, JSON.stringify({ rev: 1, estado: 'interrompido' }));
    assert.equal(video.estado(antigo).estado, 'interrompido');
    fs.writeFileSync(estadoFile, JSON.stringify({ rev: 1, estado: 'running', pid: process.pid, atualizadoEm: new Date(Date.now() - 180000).toISOString() }));
    await esperar(() => video.estado(antigo).estado === 'interrompido');
    // O processo existe desde antes deste novo registro e continua vivo depois de um pulso longo.
    fs.writeFileSync(estadoFile, JSON.stringify({ rev: 1, estado: 'running', pid: process.pid, atualizadoEm: new Date().toISOString() }));
    const agora = Date.now, kill = process.kill;
    try {
      Date.now = () => agora() + 120000;
      assert.equal(video.estado(antigo).estado, 'running');
      process.kill = () => { throw Object.assign(new Error(), { code: 'EPERM' }); };
      assert.equal(video.estado(antigo).estado, 'interrompido');
    } finally { process.kill = kill; Date.now = agora; }
    const cp = require('node:child_process'), execFile = cp.execFile;
    const inicio = agora(), pidTeste = 12345678;
    let relogio = inicio + 120000, consultas = 0;
    fs.writeFileSync(estadoFile, JSON.stringify({ rev: 1, estado: 'running', pid: pidTeste, atualizadoEm: new Date(inicio).toISOString() }));
    try {
      Date.now = () => relogio;
      process.kill = () => true;
      cp.execFile = (...args) => {
        if (++consultas === 1) throw new Error('Consulta indisponível');
        args.at(-1)(null, new Date(inicio - 5000).toISOString());
      };
      assert.equal(video.estado(antigo).estado, 'running');
      relogio += 11000;
      assert.equal(video.estado(antigo).estado, 'running');
      relogio += 30000;
      assert.equal(video.estado(antigo).estado, 'running'); assert.equal(consultas, 2);
      relogio += 31000;
      assert.equal(video.estado(antigo).estado, 'running'); assert.equal(consultas, 3);
    } finally { cp.execFile = execFile; process.kill = kill; Date.now = agora; }
    check('6 a 8: consulta que lança pode repetir, conversa ociosa libera o render e identidade válida dura um minuto');
    check('B: identidade do processo no mesmo boot, motor vivo sem novo quadro e PID com EPERM');
    check('C: render órfão é liberado sem conversa, na lixeira e com consulta indisponível');
  });
  await caso('D: publicação interrompida, três tentativas, retomada manual e adoção no arranque', async () => {
    const data = path.join(tmp, 'entrega-isolada'), pastaVideo = path.join(tmp, 'cópias de teste');
    const jid = 'vj-' + crypto.randomBytes(12).toString('hex'), raiz = path.join(data, 'video-jobs', jid);
    const dir = path.join(raiz, 'revisoes', 'rev-001'), arq = path.join(raiz, 'job.json');
    const origem = path.join(dir, 'saida.mp4'), bytes = mp4DeTeste();
    fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(pastaVideo);
    const original = { id: jid, revisao: 1, execucao: { rev: 1, fim: 'completed' }, pastaVideo };
    const escrever = (p, x) => fs.writeFileSync(p, JSON.stringify(x));
    escrever(arq, original); escrever(path.join(dir, 'estado.json'), { rev: 1, estado: 'done' });
    fs.writeFileSync(origem, bytes); fs.utimesSync(origem, 100000, 100000);
    const alvo = path.join(pastaVideo, 'MyLoot-' + jid.slice(3) + '-v1.mp4');
    const ler = () => JSON.parse(fs.readFileSync(arq));
    const criar = require(path.join(app, 'video'));
    let tique;
    const iniciar = () => {
      const intervalo = global.setInterval;
      global.setInterval = (fn) => { tique = fn; return { unref() {} }; };
      try { return criar({ data, root: app, readBody: async () => Buffer.from('{"rev":1}'), send: (_, status, d) => ({ status, ...d }) }); }
      finally { global.setInterval = intervalo; }
    };
    fs.writeFileSync(alvo, bytes);
    const h = iniciar(); tique();
    await esperar(() => ler().entregasLocais?.[1] === alvo);
    assert.deepEqual(fs.readdirSync(pastaVideo), [path.basename(alvo)]);
    const novo = Buffer.from(bytes); novo[novo.length - 1] ^= 1;
    fs.writeFileSync(origem, novo); fs.utimesSync(origem, 100000, 100000);
    const copiar = fs.promises.copyFile, nomeNovo = alvo.slice(0, -4) + '-2.mp4';
    let tentativas = 0;
    fs.promises.copyFile = async (de, para, ...mais) => {
      if (de !== origem) return copiar(de, para, ...mais);
      tentativas++;
      assert.equal(ler().parciais[1].nome, path.basename(para));
      assert(para.endsWith('.parcial'));
      fs.writeFileSync(para, novo.subarray(0, 4));
      assert(!fs.existsSync(nomeNovo));
      throw Object.assign(new Error('no space left on device'), { code: 'ENOSPC' });
    };
    const agora = Date.now;
    try {
      for (let i = 1; i <= 4; i++) {
        Date.now = () => agora() + i * 61000;
        tique();
        if (i < 4) await esperar(() => ler().falhasEntrega?.[1].tentativas === i);
      }
      assert.equal(tentativas, 3);
      assert.match(ler().falhasEntrega[1].mensagem, /espaço livre/);
      assert.deepEqual(fs.readdirSync(pastaVideo), [path.basename(alvo)]);
    } finally { Date.now = agora; fs.promises.copyFile = copiar; }
    const resposta = await h({ method: 'POST', headers: { host: '127.0.0.1:6541' }, socket: { localPort: 6541 } }, {},
      new URL(url + '/api/video/jobs/' + jid + '/entregar'));
    assert.equal(resposta.caminho, nomeNovo);
    assert(!ler().falhasEntrega[1]); assert.deepEqual(fs.readFileSync(nomeNovo), novo);
    assert.deepEqual(fs.readFileSync(alvo), bytes);
    const sobra = '.myloot-' + crypto.randomUUID() + '.parcial', alheio = '.myloot-' + crypto.randomUUID() + '.parcial';
    for (const nome of [sobra, alheio]) fs.writeFileSync(path.join(pastaVideo, nome), 'preservar');
    const info = fs.statSync(path.join(pastaVideo, sobra), { bigint: true });
    escrever(arq, { ...original, entregasLocais: { 1: nomeNovo },
      parciais: { 1: { nome: sobra, dev: String(info.dev), ino: String(info.ino), criado: String(info.birthtimeNs) } } });
    fs.renameSync(nomeNovo, nomeNovo + '.movido');
    iniciar(); tique(); await pausa(250);
    assert(!fs.existsSync(path.join(pastaVideo, sobra)));
    assert.equal(fs.readFileSync(path.join(pastaVideo, alheio), 'utf8'), 'preservar');
    assert(!fs.existsSync(nomeNovo)); assert(!ler().entregasOrigem);
    check('9 e 10: arranque respeita entrega legada movida e limpa apenas o parcial registrado');
  });
  await caso('localhost orienta abrir pelo mesmo endereço do Chat', async () => {
    const r = await new Promise((resolve, reject) => {
      http.get(url + '/api/video/jobs', { headers: { Host: 'localhost:' + appPort } }, (res) => {
        const partes = [];
        res.on('data', (p) => partes.push(p));
        res.on('end', () => resolve({ status: res.statusCode, corpo: Buffer.concat(partes).toString() }));
        res.on('error', reject);
      }).on('error', reject);
    });
    assert.equal(r.status, 403);
    assert(r.corpo.includes(url + '/#ia'));
  });
  await caso('Range de sufixo, inválido e malformado nos arquivos estáticos', () => testarRange('/video.js'));
  assert.equal(resultados.length, 0, resultados.join('; '));
}
async function main() {
  await livre(appPort);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'myloot-video-'));
  console.log('Rodada: ' + tmp);
  const destino = path.join(process.cwd(), 'app');
  assert(leve.noTemp(destino), 'Rode o teste a partir de uma pasta temporária.');
  const app = leve.copiar(destino, repo);
  const index = path.join(app, 'public', 'index.html');
  if (process.env.MYLOOT_TEST_VIDEO_CAIXA === '1') {
    assert(fs.existsSync(path.join(app, 'public', 'compositor.js')), 'A caixa compartilhada ainda não está disponível.');
    const pagina = fs.readFileSync(index, 'utf8');
    const scripts = ['logos-ia.js', 'compositor.js'].filter((f) => !pagina.includes('/' + f)).map((f) => '<script src="/' + f + '"></script>');
    if (scripts.length) fs.writeFileSync(index, pagina.replace('<script src="/video.js">', scripts.join('\n') + '\n<script src="/video.js">'));
  }
  leve.preparar(tmp, tmp);
  const data = path.join(tmp, 'dados'), turnos = path.join(tmp, 'turnos.jsonl'), pre = path.join(tmp, 'simulados.js');
  const materiais = path.join(tmp, "mídias d'água & (teste)"), skill = path.join(materiais, '.agents', 'skills', 'video-teste');
  fs.mkdirSync(skill, { recursive: true });
  fs.writeFileSync(path.join(skill, 'SKILL.md'), '---\nname: video-teste\ndescription: Vídeo simulado\n---\nUse cores de demonstração.');
  fs.mkdirSync(data);
  fs.writeFileSync(path.join(data, 'segredos.json'), JSON.stringify({ trello: { key: 'teste', token: 'teste' }, notion: { token: 'teste' } }));
  const seletor = path.join(tmp, 'seletor-falso.js');
  fs.writeFileSync(seletor, `
    const path = require('path');
    const { MYLOOT_PICK_TITLE: titulo, MYLOOT_PICK_START: inicio, MYLOOT_PICK_KIND: tipo } = process.env;
    if (!titulo?.startsWith('teste:')) process.exit(2);
    const imprimir = () => {
      if (titulo.startsWith('teste:imediato') && !titulo.includes('$([Math]::Sqrt(9)) &')) process.exit(2);
      const nomes = tipo === 'pasta' ? [inicio] : [path.join(inicio, 'contar.txt'), path.join(inicio, "música d'água & trilha.wav")];
      console.log(JSON.stringify(titulo === 'teste:vazio' ? [] : nomes));
    };
    if (titulo === 'teste:demorado') setTimeout(imprimir, 600); else imprimir();
  `);
  fixtures(pre, materiais, app, seletor);
  const falharChat = path.join(tmp, 'falha-chat');
  const env = { ...process.env, MYLOOT_VIDEO_TEST_FALHAR: falharChat, OPENAI_API_KEY: '', ANTHROPIC_API_KEY: '', MYLOOT_SEM_AVISO: '1', MYLOOT_PORT: String(appPort), MYLOOT_DATA: data, MYLOOT_VIDEO_TEST_TURNOS: turnos };
  filho(process.execPath, ['--require', pre, path.join(app, 'server.js')], { env, cwd: tmp, stdio: 'inherit' });
  await esperar(() => api('/api/ping'));
  await regressoesServidor(tmp, materiais, app);
  const trello = await api('/api/video/fonte/cartao?tipo=trello&id=' + cartaoId);
  const notion = await api('/api/video/fonte/cartao?tipo=notion&id=' + notionId);
  assert(trello.roteiroTexto.includes('Revisar abertura'));
  assert.deepEqual(trello.pastasDetectadas, [fs.realpathSync(materiais)]);
  assert.equal(notion.anexos[0].expiryTime, '2099-01-01T00:00:00.000Z');
  assert.deepEqual(notion.anexos.map((a) => a.nome), ['logo.png', 'texto.md', 'legenda.srt', 'legenda.vtt', 'filme.mkv', 'doc.docx', 'vazio.md', 'fala.wav']);
  assert(notion.roteiroTexto.includes(TEXTO));
  const s = (await api('/api/video/skills?pasta=' + encodeURIComponent(materiais))).skills.find((s) => s.nome === 'video-teste');
  assert(s);
  const tr = await api('/api/video/jobs', { fonte: trello.fonte, direcao: 'Editar cartão de teste', baixarAnexos: [audioId, 'link-local'] });
  assert.equal(tr.anexos[0].status, 'ok');
  assert.equal(fs.readFileSync(tr.anexos[0].arquivoLocal, 'utf8'), 'audio simulado');
  assert.match(tr.anexos[1].erro, /endereço local ou privado/);
  const dest = path.join(materiais, '01 - Originais');
  fs.mkdirSync(dest);
  fs.writeFileSync(path.join(dest, 'logo.png'), 'original do usuário');
  const d = await api('/api/video/jobs', { fonte: notion.fonte, direcao: 'Edite com calma', pastaMateriais: materiais, skillId: s.id, copiarOriginais: true });
  assert.equal(fs.readFileSync(path.join(dest, 'logo.png'), 'utf8'), 'original do usuário');
  assert.equal(fs.readFileSync(path.join(dest, 'logo-2.png'), 'utf8'), 'audio simulado');
  const anexosOk = d.anexos.filter((a) => a.nomeOriginal !== 'vazio.md');
  assert.equal(anexosOk.length, 7);
  assert(anexosOk.every((a) => a.status === 'ok' && fs.readFileSync(a.arquivoLocal, 'utf8') === 'audio simulado'));
  assert.equal(d.anexos.find((a) => a.nomeOriginal === 'vazio.md').status, 'erro');
  const originais = fs.readdirSync(path.dirname(anexosOk[0].arquivoLocal));
  assert(!originais.some((nome) => nome.endsWith('.part')));
  assert(originais.some((nome) => /vazio\.md\.incompleto$/.test(nome)));
  check('Trello e Notion simulados, renovação após 403, cópia sem sobrescrever, tipos de anexo e download incompleto');
  const filme = path.join(tmp, 'teste.mp4');
  const exemplos = path.join(app, 'exemplos');
  const relativo = fs.readdirSync(exemplos, { recursive: true }).find((f) => f.endsWith('.mp4'));
  const nomeMiniatura = path.basename(relativo);
  const miniatura = fs.readFileSync(path.join(exemplos, relativo));
  // O ajudante leve acrescenta o nome após a última caixa do clipe sintético.
  const nomeEmBytes = Buffer.from(nomeMiniatura);
  assert(miniatura.subarray(-nomeEmBytes.length).equals(nomeEmBytes));
  fs.writeFileSync(filme, miniatura.subarray(0, -nomeEmBytes.length));
  const rota = '/api/video/jobs/' + d.job.id;

  const stream = await fetch(url + rota + '/stream');
  const leitor = stream.body.getReader();
  const streamTexto = async () => { const r = await leitor.read(); return Buffer.from(r.value || []).toString(); };
  assert.match(await streamTexto(), /event: job.estado/);
  const v1 = await api(rota + '/iniciar', {});
  assert.match(v1.promptInicial, /contexto\.json/);
  assert(v1.promptInicial.includes(s.caminho) && v1.promptInicial.includes(materiais));
  runner(app, v1.pastaRevisao, 1, 'test', '--segundos', '5', '--fps', '10', '--mp4', filme);
  const quadro1 = await esperar(async () => (await api(rota)).ultimo);
  const quadro2 = await esperar(async () => {
    const q = (await api(rota)).ultimo;
    return q?.seq !== quadro1.seq && q;
  });
  const f2 = Buffer.from(await (await fetch(url + quadro2.url)).arrayBuffer());
  assert.equal(f2.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  const congelado = await api(rota + '/congelar', { rev: 1, seq: quadro2.seq });
  const ped = await api(rota + '/corrigir', { texto: 'Reposicionar o título', modo: 'enfileirar', rev: 1, t: congelado.t, escopo: 'instante', snapshot: congelado.id });
  assert.equal(ped.rev, 1);
  const edit2 = await api('/api/video/jobs', { direcao: 'Outra edição' });
  assert.equal((await api('/api/video/jobs/' + edit2.job.id + '/iniciar', {})).fila, 1);
  await api(rota + '/cancelar', { rev: 1 });
  await esperar(async () => (await api(rota)).estado.estado === 'cancelled');
  const rev2 = await api(rota + '/iniciar', { pedidoId: ped.id });
  // A outra edição entra primeiro na fila e pode ser cancelada antes de rodar.
  if (rev2.fila) await api('/api/video/jobs/' + edit2.job.id + '/cancelar', { rev: 1 });
  const refeito = rev2.fila ? await api(rota + '/iniciar', { pedidoId: ped.id }) : rev2;
  assert.equal(refeito.job.revisao, 2);
  assert.match(refeito.promptInicial, /relativo à revisão 1/);
  runner(app, refeito.pastaRevisao, 2, 'test', '--segundos', '2', '--mp4', filme);
  await esperar(async () => (await api(rota)).estado.estado === 'done');
  const feito = spawnSync(process.execPath, [path.join(app, '_ferramentas', 'video-runner.js'), 'feito', '--dir', refeito.pastaRevisao, '--rev', '2', ped.id, 'Título revisto']);
  assert.equal(feito.status, 0, String(feito.stderr));
  assert.equal((await api(rota)).pedidos[0].revAplicada, 2);
  const range = await fetch(url + rota + '/saida?rev=2', { headers: { Range: 'bytes=4-7' } });
  assert.equal(range.status, 206);
  assert.match(range.headers.get('content-range'), /^bytes 4-7\//);
  assert.equal(await range.text(), 'ftyp');
  await testarRange(rota + '/saida?rev=2');
  await testarRange('/video.js');
  const rec = await fetch(url + rota + '/stream', { headers: { 'Last-Event-ID': '999' } });
  const recReader = rec.body.getReader();
  let snapshot = '';
  while (!snapshot.includes('event: job.pedido')) snapshot += Buffer.from((await recReader.read()).value).toString();
  await recReader.cancel();
  assert.match(snapshot, /id: 1000\nevent: job.estado/);
  assert.match(snapshot, /event: job.quadro/);
  assert.match(await streamTexto(), /event: job.quadro|event: job.estado/);
  await leitor.cancel();
  check('SSE, quadros válidos, fila, cancelamento, pedido v1 aplicado na v2 e MP4 206');

  // Publicação concorrente incompleta: o servidor continua entregando o último quadro válido.
  const edit3 = await api('/api/video/jobs', { direcao: 'Teste de quadro incompleto' });
  const r3 = '/api/video/jobs/' + edit3.job.id;
  const v3 = await api(r3 + '/iniciar', {});
  fs.copyFileSync(path.join(refeito.pastaRevisao, 'ultimo.png'), path.join(v3.pastaRevisao, 'ultimo.png'));
  const buf = fs.readFileSync(path.join(v3.pastaRevisao, 'ultimo.png'));
  const meta = { rev: 1, t: 1, arquivo: 'ultimo.png', sha256: crypto.createHash('sha256').update(buf).digest('hex') };
  const metaFile = path.join(v3.pastaRevisao, 'ultimo.json');
  fs.writeFileSync(metaFile, JSON.stringify(meta));
  const inicial = (await api(r3)).ultimo;
  fs.writeFileSync(path.join(v3.pastaRevisao, 'ultimo.png'), buf.subarray(0, 500));
  fs.writeFileSync(metaFile, JSON.stringify({ ...meta, t: 2 }));
  await pausa(650);
  assert.deepEqual((await api(r3)).ultimo, inicial);
  assert.deepEqual(Buffer.from(await (await fetch(url + inicial.url)).arrayBuffer()), buf);
  await api(r3 + '/cancelar', { rev: 1 });
  check('Quadro truncado ignorado; cliente recebe os bytes do quadro anterior');

  if (chrome) {
    const arqDb = path.join(data, 'db.json');
    const db = JSON.parse(fs.readFileSync(arqDb, 'utf8'));
    Object.assign(db.settings, { aiSetupDone: true, petVisto: true, versaoVista: JSON.parse(fs.readFileSync(path.join(app, 'versao.json'))).versao });
    fs.writeFileSync(arqDb, JSON.stringify(db));
    const b = await cdp(tmp);
    try {
      const { js, cmd, print } = b;
      const select = (n, v) => js(`(() => { const x = document.querySelector('[data-v="${n}"]'); x.value = ${JSON.stringify(v)}; x.dispatchEvent(new Event('change')); })()`);
      const set = (n, v) => js(`document.querySelector('[data-v="${n}"]').value = ${JSON.stringify(v)}`);
      const click = (n) => js(`document.querySelector('[data-v="${n}"]').click()`);
      const partida = (n, s) => js(`document.querySelector('[data-v="${n}"]')?.textContent.includes(${JSON.stringify(s)})`);
      const tem = (n, valor) => js(`Array.from(document.querySelector('[data-v="${n}"]').options).some(o => o.value === ${JSON.stringify(valor)})`);
      await cmd('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1050, deviceScaleFactor: 1, mobile: false });
      await cmd('Page.navigate', { url: url + '/#video' });
      await esperar(() => js("!!document.querySelector('.ml-video') && !document.querySelector('.pet-ola') && !M.modalOpen()"));
      await select('tipo', 'trello'); await esperar(() => tem('grupo', quadroId));
      await select('grupo', quadroId); await esperar(() => tem('item', cartaoId));
      await select('item', cartaoId); await esperar(() => partida('roteiro', TEXTO));
      assert(await partida('anexos', 'narração.mp3'));
      await select('tipo', 'notion'); await esperar(() => tem('grupo', baseId));
      await select('grupo', baseId); await esperar(() => tem('item', notionId));
      await select('item', notionId); await esperar(() => partida('anexos', 'fala.wav'));
      await set('pasta', path.join(tmp, 'caminho-faltando'));
      await js("document.querySelector('[data-v=pasta]').dispatchEvent(new Event('change'))");
      await esperar(() => partida('pastaResumo', 'não existe'));
      await js("document.querySelector('[data-v=pasta]').dispatchEvent(new Event('input'))");
      assert(!await partida('pastaResumo', 'não existe'));
      await click('pastaEscolher');
      await esperar(() => js("!!document.querySelector('.vd-navegador')"));
      await js("Array.from(document.querySelectorAll('.vd-dialogo button')).find(b => b.textContent === 'Ver discos e pastas').click()");
      await esperar(() => js("Array.from(document.querySelectorAll('.vd-navegador button')).some(b => b.textContent === 'Materiais de teste')"));
      await js("Array.from(document.querySelectorAll('.vd-navegador button')).find(b => b.textContent === 'Materiais de teste').click()");
      await esperar(() => js("Array.from(document.querySelectorAll('.vd-dialogo button')).some(b => b.textContent === 'Usar esta pasta' && !b.disabled)"));
      await js("Array.from(document.querySelectorAll('.vd-dialogo button')).find(b => b.textContent === 'Usar esta pasta').click()");
      await esperar(() => partida('contagem', 'vão para a IA'));
      await js("document.querySelector('[data-v=arquivos]').open = true");
      await click('desmarcarTudo');
      assert(await partida('contagem', '0 de '));
      await click('marcarTudo');
      assert(!await js("document.querySelector('[data-v=contagem]').textContent.startsWith('0 de ')"));
      await click('desmarcarTudo');
      await click('addArquivos');
      await esperar(() => js("!!document.querySelector('.vd-navegador')"));
      await js(`(() => {
        const campo = document.querySelector('.vd-dialogo input[aria-label="Caminho da pasta"]');
        campo.value = ${JSON.stringify('"' + pathToFileURL(path.join(tmp, 'projeto novo')).href + '"')};
        campo.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      })()`);
      await esperar(() => js("Array.from(document.querySelectorAll('.vd-navegador label')).some(l => l.textContent === 'apresentação.mp4')"));
      await js("Array.from(document.querySelectorAll('.vd-navegador label')).find(l => l.textContent === 'apresentação.mp4').querySelector('input').click()");
      await js("Array.from(document.querySelectorAll('.vd-dialogo button')).find(b => b.textContent.startsWith('Usar arquivos selecionados')).click()");
      await esperar(() => partida('contagem', '1 de '));
      await js("document.querySelector('[data-v=arquivos]').open = false");
      const videoEstudio = path.join(tmp, 'estúdio');
      await set('estudio', '"' + pathToFileURL(videoEstudio).href + '"');
      await js("document.querySelector('[data-v=estudio]').dispatchEvent(new Event('change'))");
      await esperar(() => js("localStorage.getItem('ml-video-estudio') === " + JSON.stringify(videoEstudio)));
      check('Chrome: correção de caminho, navegador de pastas e arquivos, seleção em lote e estúdio lembrado');
      await print('notion-contexto-1440');
      assert(await js("getComputedStyle(document.querySelector('.vd-rolo')).overflowY === 'auto' && document.querySelector('.ml-video').getBoundingClientRect().bottom <= innerHeight + 1"), 'O painel cabe na janela e rola por dentro.');
      const compositor = await js("!!M.compositor");
      if (process.env.MYLOOT_TEST_VIDEO_CAIXA === '1') assert(compositor, 'A caixa compartilhada deve carregar no Chrome.');
      const enviarCaixa = async (texto) => {
        if (compositor) {
          await js(`(() => { const n = document.querySelector('[data-v=caixa] textarea'); n.value = ${JSON.stringify(texto)}; n.dispatchEvent(new Event('input', { bubbles:true })); })()`);
          await esperar(() => js("Array.from(document.querySelectorAll('[data-v=caixa] button')).some(b => b.textContent.trim() === 'Pedir a edição' && !b.disabled)"));
          await js("Array.from(document.querySelectorAll('[data-v=caixa] button')).find(b => b.textContent.trim() === 'Pedir a edição').click()");
        } else {
          await set('direcao', texto);
          await click('comecar');
        }
      };
      if (!compositor) {
        await esperar(() => tem('modelo', 'mock-v1'));
        assert(await partida('perfil', 'IA simulada · Perfil de teste'));
        assert(!await partida('perfil', 'Sem login'));
        await select('modelo', 'mock-v1');
      } else {
        await js(`(() => {
          const input = document.querySelector('[data-v=caixa] input[type=file]');
          const dados = new DataTransfer();
          dados.items.add(new File(['roteiro simulado'], 'roteiro avulso.txt', { type: 'text/plain' }));
          input.files = dados.files; input.dispatchEvent(new Event('change', { bubbles: true }));
        })()`);
        await esperar(() => partida('caixa', 'roteiro avulso.txt'));
        await esperar(() => js("JSON.parse(localStorage.getItem('ml-video-rascunho') || '{}').novo?.anexos?.length === 1"));
        await js("(() => { const n = document.querySelector('[data-v=caixa] textarea'); n.value = 'Texto que não pode sumir'; n.dispatchEvent(new Event('input', { bubbles: true })); })()");
        await cmd('Page.reload');
        await esperar(() => js("document.querySelector('[data-v=caixa] textarea')?.value === 'Texto que não pode sumir'"));
        await esperar(() => partida('contagem', '1 de '));
        assert(await partida('caixa', 'roteiro avulso.txt'));
        await select('tipo', 'notion'); await esperar(() => tem('grupo', baseId));
        await select('grupo', baseId); await esperar(() => tem('item', notionId));
        await select('item', notionId); await esperar(() => partida('anexos', 'fala.wav'));
        check('Chrome: texto, anexo, pasta e marcações voltam depois de recarregar');
      }
      fs.writeFileSync(falharChat, 'falhar');
      await enviarCaixa('Iniciar pela narração.');
      await esperar(() => partida('aviso', 'Modelo simulado indisponível'));
      assert(Number(await js("sessionStorage.getItem('ml-teste-confiou')")) >= 1, 'A confiança na pasta deve ser pedida na janela do MyLoot.');
      const falhou = (await api('/api/video/jobs')).jobs.find((x) => x.titulo === 'Página de teste' && x.id !== d.job.id);
      await esperar(async () => (await api('/api/video/jobs/' + falhou.id)).estado.estado === 'idle');
      fs.renameSync(falharChat, falharChat + '-simulada');
      // edição largada no meio da resposta (tela fechada): a próxima confere o chat e libera a vez
      const orfa = '/api/video/jobs/' + (await api('/api/video/jobs', { direcao: 'Edição largada' })).job.id;
      await api(orfa + '/chat', { chatSessionId: crypto.randomUUID() });
      await api(orfa + '/iniciar', {});
      await api(orfa + '/turno-chat', { rev: 1, runId: crypto.randomUUID() });
      assert.equal((await api(orfa)).estado.estado, 'aguardando');
      await enviarCaixa('Iniciar pela narração.');
      await esperar(() => fs.existsSync(turnos));
      assert.equal((await api(orfa)).estado.semVideo, 'interrupted');
      const turno = JSON.parse(fs.readFileSync(turnos, 'utf8').trim());
      assert(turno.text.includes('Iniciar pela narração.') && turno.text.includes('manifesto.json'));
      assert(turno.text.includes('apresentação.mp4') && turno.text.includes('estúdio'));
      assert.equal(turno.participantIds.length, 1);
      if (compositor) assert.equal(turno.attachments.length, 1);
      await esperar(() => partida('chat', 'Acompanhando o render simulado.'));
      const j = (await api('/api/video/jobs')).jobs.find((x) => x.titulo === 'Página de teste' && x.id !== d.job.id);
      const jrota = '/api/video/jobs/' + j.id;
      const jpath = path.join(data, 'video-jobs', j.id, 'revisoes', 'rev-001');
      runner(app, jpath, 1, 'test', '--segundos', '10', '--mp4', filme);
      await esperar(() => partida('estado', 'Ao vivo'));
      await esperar(() => js("document.querySelector('[data-v=img]').naturalWidth === 480"));
      await cmd('Page.reload');
      await esperar(() => partida('estado', 'Ao vivo'));
      await esperar(() => js("document.querySelector('[data-v=img]').naturalWidth === 480"));
      await esperar(() => partida('chat', 'Acompanhando o render simulado.'));
      await click('freeze'); await esperar(() => partida('tempo', 'Congelado'));
      await set('pedido', 'Mover a legenda.');
      await click('enfileirar'); await esperar(() => partida('pedidos', 'Mover a legenda.'));
      await print('previa-ao-vivo-1440');
      await set('pedido', 'Refazer a posição do quadro congelado.');
      await click('refazer');
      await esperar(async () => fs.readFileSync(turnos, 'utf8').trim().split('\n').length === 2);
      const correcao = JSON.parse(fs.readFileSync(turnos, 'utf8').trim().split('\n')[1]);
      assert(correcao.text.includes('relativo à revisão 1') && correcao.text.includes('Refazer a posição'));
      await esperar(() => partida('estado', 'v2'));
      // Persiste o pedido de cancelamento antes do reload, como numa aba fechada durante a ação.
      assert.equal((await api(jrota + '/cancelar', { rev: 2 })).estado.estado, 'parando');
      await cmd('Page.reload');
      await esperar(() => partida('estado', 'Cancelado'));
      if (compositor) {
        const registro = path.join(data, 'video-jobs', j.id, 'job.json');
        const job = JSON.parse(fs.readFileSync(registro));
        job.erroFila = { id: crypto.randomUUID(), texto: 'Mensagem extra simulada', mensagem: 'Falha anterior', pedido: { anexos: [] } };
        fs.writeFileSync(registro, JSON.stringify(job));
        await esperar(() => js("document.querySelector('[data-v=caixa] textarea').value === 'Mensagem extra simulada'"));
        await js('window.__antesDoReenvio = true'); await cmd('Page.reload');
        await esperar(() => js("!window.__antesDoReenvio && document.querySelector('[data-v=caixa] textarea')?.value === 'Mensagem extra simulada'"));
        await enviarCaixa('Mensagem extra simulada');
        await esperar(async () => !(await api(jrota)).job.erroFila);
        await js('window.__depoisDoReenvio = true'); await cmd('Page.reload');
        await esperar(() => js("!window.__depoisDoReenvio && document.querySelector('[data-v=caixa] textarea') && document.querySelector('[data-v=estado]')?.textContent.includes('v3')"));
        assert.equal(await js("document.querySelector('[data-v=caixa] textarea').value"), '');
        assert(!await partida('statusIA', 'Falha anterior'));
        check('2: pedido recuperado, reaberto e reenviado sai da caixa e do status');
      }
      else {
        await set('mensagem', 'Mensagem extra simulada');
        await js("document.querySelector('[data-v=extra]').requestSubmit()");
      }
      // depois de a versão terminar, a mensagem vira uma versão nova
      await esperar(async () => (await api(jrota)).job.execucao?.rev === 3 && (await api(jrota)).job.execucao.runId);
      const linhas = fs.readFileSync(turnos, 'utf8').trim().split('\n');
      assert.equal(linhas.length, 3);
      assert(JSON.parse(linhas[2]).text.includes('Mensagem extra simulada') && JSON.parse(linhas[2]).text.includes('Revisão 3'));
      await esperar(() => partida('chat', 'Mensagem extra simulada'));
      assert(!await partida('chat', 'Edição de vídeo no MyLoot.'), 'As instruções internas não aparecem na conversa.');
      await esperar(() => partida('estado', 'v3'));
      await click('cancel');
      await esperar(async () => (await api(jrota)).estado.estado === 'cancelled');
      await esperar(() => partida('passo', 'Você parou a versão 3.'));
      if (compositor) {
        const arquivo = path.join(data, 'video-jobs', j.id, 'job.json');
        const alterar = (fn) => { const registro = JSON.parse(fs.readFileSync(arquivo)); fn(registro); fs.writeFileSync(arquivo, JSON.stringify(registro)); };
        const caixa = "document.querySelector('[data-v=caixa] textarea')";
        await js(caixa + ".value = 'Rascunho atual'");
        const dono = (await api('/api/video/jobs', { direcao: 'Manter a fila ocupada' })).job.id;
        await api('/api/video/jobs/' + dono + '/iniciar', {});
        alterar((r) => { r.esperaVideo = { pedido: { rev: 3 } }; });
        await esperar(() => partida('statusIA', '1 edição à frente'));
        await api('/api/video/jobs/' + dono + '/cancelar', { rev: 1 });
        const falha = { id: crypto.randomUUID(), mensagem: 'A IA da edição mudou.', pedido: { direcao: 'Pedido guardado', anexos: [crypto.randomUUID()] } };
        alterar((r) => { delete r.esperaVideo; r.erroFila = falha; });
        await esperar(() => partida('statusIA', 'A IA da edição mudou'));
        assert.equal(await js(caixa + '.value'), 'Rascunho atual');
        await click('recuperarFila');
        assert.equal(await js(caixa + '.value'), 'Rascunho atual\n\nPedido guardado');
        await esperar(() => partida('caixa', 'Anexo do pedido'));
        await click('confirmarFila'); await esperar(async () => !(await api(jrota)).job.erroFila);
        const anterior = path.join(data, 'video-jobs', d.job.id, 'job.json');
        const semRascunho = JSON.parse(fs.readFileSync(anterior));
        semRascunho.erroFila = { ...falha, id: crypto.randomUUID(), texto: 'Pedido devolvido automaticamente' };
        fs.writeFileSync(anterior, JSON.stringify(semRascunho));
        await js("document.querySelector('[data-job=\"" + d.job.id + "\"]').click()");
        await esperar(() => js(caixa + ".value === 'Pedido devolvido automaticamente'"));
        assert(await partida('caixa', 'Anexo do pedido'));
        check('Chrome A/E: posição na tela e recuperação de texto e anexo preservando o rascunho');
      }
      check('Chrome: erro de confiança no formato real, rejeição libera a fila, cancelamento após reload e mensagem que cria versão nova');
      await js("document.querySelector('[data-job=\"" + d.job.id + "\"]').click()");
      await esperar(() => tem('saida', '2'));
      await select('saida', '2');
      await esperar(() => js("document.querySelector('[data-v=player]').readyState >= 2"));
      // tira de quadros: clicar num quadro leva o player ao instante e marca o início do pedido
      await esperar(() => js("document.querySelectorAll('[data-v=tira] button canvas').length >= 4 && !document.querySelector('[data-v=tira]').hidden"));
      assert(await js("[...document.querySelectorAll('[data-v=tira] canvas')].every(c => c.width > 1 && c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(x => x > 0))"), 'Os quadros da tira devem ter imagem.');
      await select('escopo', 'geral');
      await select('saida', '1'); await select('saida', '2');
      await esperar(() => js("document.querySelectorAll('[data-v=tira] button').length >= 4"));
      assert(await js("document.querySelector('[data-v=tira]').hidden && document.querySelector('[data-v=dicaPonto]').hidden"));
      await select('escopo', 'trecho'); await set('tf', '0.01');
      await js("document.querySelectorAll('[data-v=tira] button')[2].click()");
      assert.equal(await js("document.querySelector('[data-v=tf]').value"), '');
      await select('escopo', 'instante');
      check('12 e 13: troca de versão respeita escopo geral e novo início limpa fim vencido');
      const alvoTira = await js("(() => { const b = document.querySelectorAll('[data-v=tira] button')[1]; b.click(); return Number(b.dataset.t); })()");
      await esperar(() => js(`(() => { const p = document.querySelector('[data-v=player]'); return !p.seeking && p.paused && Math.abs(p.currentTime - ${alvoTira}) < 0.05 && Math.abs(Number(document.querySelector('[data-v=t]').value) - ${alvoTira}) < 0.05 && !document.querySelector('[data-v=ponto]').hidden && document.querySelectorAll('[data-v=tira] button.on').length === 1; })()`));
      assert(await js("document.querySelector('[data-v=correcoes]').open"), 'Clicar num quadro abre o pedido de mudança.');
      await print('tira-de-quadros-1440');
      // o pedido de mudança que ainda está sendo escrito volta depois de recarregar
      await js("(() => { const n = document.querySelector('[data-v=pedido]'); n.value = 'Mudança ainda em rascunho'; n.dispatchEvent(new Event('input', { bubbles: true })); })()");
      await esperar(() => js(`JSON.parse(localStorage.getItem('ml-video-rascunho') || '{}')[${JSON.stringify(d.job.id)}]?.ponto?.texto === 'Mudança ainda em rascunho'`));
      await cmd('Page.reload');
      await esperar(() => js(`document.querySelector('[data-v=pedido]')?.value === 'Mudança ainda em rascunho' && document.querySelector('[data-v=correcoes]').open && Math.abs(Number(document.querySelector('[data-v=t]').value) - ${alvoTira}) < 0.05`));
      await esperar(() => tem('saida', '2')); await select('saida', '2');
      await esperar(() => js("document.querySelector('[data-v=player]').readyState >= 2"));
      await set('t', '40'); await click('enfileirar');
      await esperar(() => partida('aviso', 'Escolha um ponto dentro do vídeo'));
      // o aviso deixa o foco no campo do instante; quem mexe no player tira o foco de lá
      await js("document.activeElement.blur(); document.querySelector('[data-v=player]').currentTime = 0.25");
      await esperar(() => js("!document.querySelector('[data-v=player]').seeking && Math.abs(Number(document.querySelector('[data-v=t]').value) - 0.25) < 0.05"));
      await set('pedido', 'Ajustar este instante do MP4.');
      await click('enfileirar');
      await esperar(() => partida('pedidos', 'Ajustar este instante do MP4.'));
      assert((await api(rota)).pedidos.find((p) => p.texto.startsWith('Ajustar')).snapshot);
      assert.equal((await api(jrota)).estado.estado, 'cancelled');
      await print('mp4-revisao-2-1440');
      for (const width of [360, 1440, 1920]) {
        await cmd('Emulation.setDeviceMetricsOverride', { width, height: width === 360 ? 920 : 1050, deviceScaleFactor: 1, mobile: false });
        for (const visual of ['voxel', 'modern']) {
          for (const theme of ['light', 'dark']) {
            await js(`document.documentElement.dataset.visual = '${visual}'; document.documentElement.dataset.theme = '${theme}'; document.body.classList.toggle('light', ${theme === 'light'}); document.querySelector('.vd-preview').scrollIntoView({ block: 'center' })`);
            assert(await js("document.querySelector('.ml-video').scrollWidth <= document.querySelector('.ml-video').clientWidth + 2"));
            await print(visual + '-' + theme + '-' + width);
          }
        }
      }
      const registro = path.join(data, 'video-jobs', d.job.id, 'job.json'), legado = JSON.parse(fs.readFileSync(registro));
      legado.pastaVideo = materiais;
      legado.falhasEntrega = { 2: { tentativas: 3, mensagem: 'Confira o espaço livre no disco.' } };
      fs.writeFileSync(registro, JSON.stringify(legado));
      await esperar(() => partida('passo', 'Confira o espaço livre'));
      await js("[...document.querySelectorAll('[data-v=passo] button')].find(b => b.textContent === 'Tentar copiar novamente').click()");
      await esperar(async () => !!(await api(rota)).job.entregasLocais?.[2]);
      check('Chrome D: aviso de falha e nova tentativa de cópia pela tela');
      assert.deepEqual(b.erros, []);
      check('Chrome: Trello e Notion, chat simulado, prévia, congelar, parar e refazer, seek e correção pós-render. Zero exceções JS.');
      check(compositor ? 'Chrome: envio pela caixa compartilhada' : 'Chrome: envio pelo formulário simples de reserva');
    } catch (erro) {
      console.error('Painel de vídeo:', await b.js("['aviso', 'estado', 'statusIA'].map(n => document.querySelector('[data-v=' + n + ']')?.textContent).join(' | ')").catch(() => ''), b.erros);
      throw erro;
    } finally { await b.fechar(); }
  }
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => {
  for (const p of abertos) if (p.exitCode === null && p.signalCode === null) p.kill();
});
