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
function fixtures(f, materiais) {
  // As interações externas da rodada terminam nas respostas abaixo.
  const fakes = {
    '/1/members/me/boards': [{ id: quadroId, name: 'Quadro de teste' }],
    ['/1/boards/' + quadroId]: { id: quadroId, name: 'Quadro de teste', lists: [{ id: listaId, name: 'Para editar' }], cards: [{ id: cartaoId, name: 'Cartão de teste', idList: listaId, desc: TEXTO, badges: { attachments: 1, checkItems: 1 } }] },
    ['/1/cards/' + cartaoId]: { id: cartaoId, name: 'Cartão de teste', desc: TEXTO + '\n' + pathToFileURL(materiais).href, idBoard: quadroId, idList: listaId, attachments: [{ id: audioId, name: 'narração.mp3', isUpload: true, bytes: 20, mimeType: 'audio/mpeg' }, { id: 'link-local', name: 'Link local', url: 'http://127.0.0.1/arquivo.mp3' }], checklists: [{ name: 'Checklist', checkItems: [{ name: 'Revisar abertura' }] }] },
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
    const original = http.createServer, sessoes = new Map();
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
      if (p[1] === 'providers') d = p.length === 2 ? { providers: [{ id: 'mock', label: 'IA simulada', profiles: [{ id: perfil, label: 'Perfil de teste', status: 'ready' }, { id: randomUUID(), label: 'Sem login', status: 'login_required' }] }] } :
        { models: [{ id: 'mock-v1', label: 'Modelo simulado', efforts: ['medium'], defaultEffort: 'medium' }], inherited: { efforts: [] }, modes: [] };
      if (p[1] === 'projects') { pasta = (await corpo()).cwd; d = { id: projeto }; }
      if (p[1] === 'sessions' && !p[2]) {
        d = { id: randomUUID(), participants: [{ id: participante, cwd: pasta }] };
        sessoes.set(d.id, { meta: d, events: [], active: [], trusted: false });
      }
      if (s && !p[3]) d = { session: s.meta, activeRuns: s.active };
      if (s && p[3] === 'trust') { s.trusted = true; d = {}; }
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
      res.writeHead(p[3] === 'messages' || p[3] === 'cancel' ? 202 : 200, { 'Content-Type': 'application/json' });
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
async function regressoesServidor(tmp, materiais, app) {
  const resultados = [];
  async function caso(nome, fn) {
    try { await fn(); check(nome); }
    catch (e) { console.error('FALHOU ' + nome + ': ' + e.message); resultados.push(nome); }
  }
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
      assert.equal((await api(segunda + '/iniciar', {})).fila, 1);
      assert.equal(fs.readFileSync(arq, 'utf8'), antes);
      assert.equal((await api(primeira + '/liberar', { clientMessageId: r.clientMessageId })).estado.estado, 'idle');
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
    } finally { await api(rota + '/cancelar', { rev: 1, confirmado: true }); }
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
  const app = leve.app(repo);
  leve.preparar(tmp, tmp);
  const data = path.join(tmp, 'dados'), turnos = path.join(tmp, 'turnos.jsonl'), pre = path.join(tmp, 'simulados.js');
  const materiais = path.join(tmp, 'materiais'), skill = path.join(materiais, '.agents', 'skills', 'video-teste');
  fs.mkdirSync(skill, { recursive: true });
  fs.writeFileSync(path.join(skill, 'SKILL.md'), '---\nname: video-teste\ndescription: Vídeo simulado\n---\nUse cores de demonstração.');
  fs.mkdirSync(data);
  fs.writeFileSync(path.join(data, 'segredos.json'), JSON.stringify({ trello: { key: 'teste', token: 'teste' }, notion: { token: 'teste' } }));
  fixtures(pre, materiais);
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
  const mp4 = path.join(app, 'exemplos', 'guias', '07 - Guia - IA na prática.mp4');
  const encontrarMp4 = (dir) => fs.readdirSync(dir, { recursive: true }).find((f) => f.endsWith('.mp4'));
  const filme = fs.existsSync(mp4) ? mp4 : path.join(app, 'exemplos', encontrarMp4(path.join(app, 'exemplos')));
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
      await print('notion-contexto-1440');
      await esperar(() => tem('modelo', 'mock-v1'));
      assert(await partida('perfil', 'IA simulada · Perfil de teste'));
      assert(!await partida('perfil', 'Sem login'));
      await select('modelo', 'mock-v1');
      await set('direcao', 'Iniciar pela narração.');
      fs.writeFileSync(falharChat, 'falhar');
      await click('comecar');
      await esperar(() => partida('aviso', 'Modelo simulado indisponível'));
      const falhou = (await api('/api/video/jobs')).jobs.find((x) => x.titulo === 'Página de teste' && x.id !== d.job.id);
      await esperar(async () => (await api('/api/video/jobs/' + falhou.id)).estado.estado === 'idle');
      fs.renameSync(falharChat, falharChat + '-simulada');
      await click('comecar');
      await esperar(() => fs.existsSync(turnos));
      const turno = JSON.parse(fs.readFileSync(turnos, 'utf8').trim());
      assert(turno.text.includes('Iniciar pela narração.') && turno.text.includes('manifesto.json'));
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
      await esperar(() => partida('estado', 'Render cancelado'));
      await set('mensagem', 'Mensagem extra simulada');
      await js("document.querySelector('[data-v=extra]').requestSubmit()");
      await esperar(async () => (await api(jrota)).job.turnosExtras?.length === 1);
      await click('cancel');
      await esperar(async () => (await api(jrota)).job.turnosExtras[0]?.fim === 'cancelled');
      check('Chrome: erro de confiança no formato real, rejeição libera a fila, cancelamento após reload e mensagem extra registrada');
      await select('jobs', d.job.id);
      await esperar(() => tem('saida', '2'));
      await select('saida', '2');
      await esperar(() => js("document.querySelector('[data-v=player]').readyState >= 2"));
      await js("document.querySelector('[data-v=player]').currentTime = 0.25");
      await esperar(() => js("!document.querySelector('[data-v=player]').seeking"));
      await set('pedido', 'Ajustar este instante do MP4.');
      await click('enfileirar');
      await esperar(() => partida('pedidos', 'Ajustar este instante do MP4.'));
      assert((await api(rota)).pedidos.find((p) => p.texto.startsWith('Ajustar')).snapshot);
      assert.equal((await api(jrota)).estado.estado, 'cancelled');
      await print('mp4-revisao-2-1440');
      for (const width of [360, 1440]) {
        await cmd('Emulation.setDeviceMetricsOverride', { width, height: width === 360 ? 920 : 1050, deviceScaleFactor: 1, mobile: false });
        for (const visual of ['voxel', 'modern']) {
          for (const theme of ['light', 'dark']) {
            await js(`document.documentElement.dataset.visual = '${visual}'; document.documentElement.dataset.theme = '${theme}'; document.body.classList.toggle('light', ${theme === 'light'}); document.querySelector('.vd-preview').scrollIntoView({ block: 'center' })`);
            assert(await js("document.querySelector('.ml-video').scrollWidth <= document.querySelector('.ml-video').clientWidth + 2"));
            await print(visual + '-' + theme + '-' + width);
          }
        }
      }
      assert.deepEqual(b.erros, []);
      check('Chrome: Trello e Notion, chat simulado, prévia, congelar, parar e refazer, seek e correção pós-render. Zero exceções JS.');
    } finally { await b.fechar(); }
  }
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => {
  for (const p of abertos) if (p.exitCode === null && p.signalCode === null) p.kill();
});
