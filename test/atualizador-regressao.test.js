'use strict';

const assert = require('node:assert/strict');
const cp = require('node:child_process');
const { spawn, spawnSync } = cp;
const crypto = require('node:crypto');
const fs = require('node:fs');
const https = require('node:https');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const { test, before, after } = require('node:test');

const origem = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const leve = require(process.env.MYLOOT_TESTE_LEVE || path.join(origem, '_ferramentas', 'teste_leve.js'));
const rodada = fs.mkdtempSync(path.join(os.tmpdir(), 'myloot-regressao-atualizador-'));
leve.preparar(__dirname, rodada);
const modelo = leve.copiar(path.join(rodada, 'modelo'), origem);
const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));
const PRAZO = 30000; // só limite: com o PC carregado, abrir o servidor já levou 15 s
const noPrazo = (fim) => { let t; return Promise.race([fim, new Promise((ok) => { t = setTimeout(ok, PRAZO, 'ocupado'); })]).finally(() => clearTimeout(t)); };
let num = 0;

const execFile = cp.execFile;
before(() => {
  cp.execFile = (cmd, args, ...opcoes) => execFile(cmd,
    args[1] === '--verificar-atualizacao' ? [...args, '6200'] : args, ...opcoes);
});
after(() => { cp.execFile = execFile; });

function fixture() {
  const base = path.join(rodada, String(++num));
  const raiz = path.join(base, 'app');
  const deposito = path.join(base, '.app-versoes');
  const ponteiro = path.join(deposito, 'ativa.json');
  const dados = path.join(base, 'dados');
  fs.cpSync(modelo, raiz, { recursive: true });
  fs.mkdirSync(deposito);
  fs.mkdirSync(dados);
  return { raiz, deposito, ponteiro, dados, upd: require(path.join(raiz, 'atualizar.js')) };
}

function revisao(f, nome, versao) {
  const dir = path.join(f.deposito, nome, 'app');
  fs.mkdirSync(dir, { recursive: true });
  fs.cpSync(modelo, dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'versao.json'), JSON.stringify({ versao }));
  return dir;
}

function apontar(f, atual, anterior) {
  fs.writeFileSync(f.ponteiro, JSON.stringify({ atual, anterior }));
}

function banco(dir, version = 3) {
  fs.mkdirSync(dir, { recursive: true });
  const db = path.join(dir, 'db.json');
  const bytes = JSON.stringify({ version, items: [{ id: 'teste', title: 'Item fictício' }], campoFuturo: { valor: 42 } });
  fs.writeFileSync(db, bytes);
  return { db, bytes };
}

function ambiente(f, porta, dados = f.dados) {
  return { ...process.env, MYLOOT_PORT: String(porta), MYLOOT_DATA: dados, MOCHILA_DATA: '', MYLOOT_SEM_AVISO: '1' };
}

function abrir(t, f, porta, args = [], dados) {
  const proc = spawn(process.execPath, [path.join(f.raiz, 'server.js'), ...args], {
    cwd: f.raiz, env: ambiente(f, porta, dados), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  let log = '';
  proc.stdout.on('data', (s) => { log += s; });
  proc.stderr.on('data', (s) => { log += s; });
  const fim = new Promise((ok) => proc.once('close', ok));
  t.after(async () => {
    if (proc.exitCode === null && !proc.signalCode) {
      // Fecha o servidor que este teste abriu, inclusive se houver processo supervisor.
      if (await ping(porta)) {
        await fetch('http://127.0.0.1:' + porta + '/api/shutdown', {
          method: 'POST', headers: { 'x-myloot': '1' }, signal: AbortSignal.timeout(500),
        }).catch(() => {});
        await Promise.race([fim, pausa(750)]);
      }
      if (proc.exitCode === null && !proc.signalCode) proc.kill();
    }
    await fim;
  });
  return { proc, fim, log: () => log };
}

async function ping(porta, rota = '/api/ping') {
  try {
    const r = await fetch('http://127.0.0.1:' + porta + rota, { signal: AbortSignal.timeout(rota === '/api/ping' ? 1000 : PRAZO) });
    if (r.ok) return await r.json();
  } catch (_) {}
  return null;
}

async function esperar(porta, app) {
  for (const fim = Date.now() + PRAZO; Date.now() < fim;) {
    const r = await ping(porta);
    if (r?.app === 'myloot') return r;
    if (app.proc.exitCode !== null) break;
    await pausa(100);
  }
  assert.fail('O servidor não abriu a porta. Saída: ' + app.log());
}

function falhar(dir, etapa) {
  const arquivo = path.join(dir, 'server.js');
  const txt = fs.readFileSync(arquivo, 'utf8');
  const ponto = 'function ' + etapa + '(';
  const i = txt.indexOf('{', txt.indexOf(ponto));
  assert.ok(txt.includes(ponto));
  fs.writeFileSync(arquivo, txt.slice(0, i + 1) + '\n  throw new Error("falha de teste em ' + etapa + '");\n' + txt.slice(i + 1));
}

for (const etapa of ['readDB', 'applyPacks', 'ouvir']) {
  test('a verificação de abertura rejeita falha em ' + etapa, () => {
    const f = fixture();
    falhar(f.raiz, etapa);
    const r = spawnSync(process.execPath, [path.join(f.raiz, 'server.js'), '--verificar-atualizacao', '6200'], {
      env: ambiente(f, 6200), encoding: 'utf8', timeout: PRAZO, windowsHide: true,
    });
    assert.ok(!r.error && r.status !== 0, JSON.stringify(r));
    assert.match(r.stderr, new RegExp('falha de teste em ' + etapa));
    assert.deepEqual(fs.readdirSync(f.dados), []);
  });
}

test('verificação saudável abre e fecha usando dados isolados', () => {
  const f = fixture();
  const { db, bytes } = banco(f.dados, 99);
  const r = spawnSync(process.execPath, [path.join(f.raiz, 'server.js'), '--verificar-atualizacao', '6200'], {
    env: ambiente(f, 6200), encoding: 'utf8', timeout: PRAZO, windowsHide: true,
  });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).banco, 3);
  assert.equal(JSON.parse(r.stdout).abriu, true);
  assert.equal(fs.readFileSync(db, 'utf8'), bytes);
  assert.deepEqual(fs.readdirSync(f.dados), ['db.json']);
});

test('falha na revisão ativa volta à anterior e lê MYLOOT_DATA', async (t) => {
  const f = fixture();
  const ruim = revisao(f, 'versao-ruim', '2.32.0');
  revisao(f, 'versao-boa', '2.31.0');
  falhar(ruim, 'applyPacks');
  apontar(f, 'versao-ruim', 'versao-boa');
  banco(f.dados);
  const a = abrir(t, f, 6201);
  assert.equal((await esperar(6201, a)).versao, '2.31.0');
  assert.equal(JSON.parse(fs.readFileSync(f.ponteiro, 'utf8')).atual, 'versao-boa');
  assert.match(JSON.stringify(await ping(6201, '/api/db')), /Item fictício/);
});

test('se a anterior também falhar, volta à original e usa data/ da instalação', async (t) => {
  const f = fixture();
  falhar(revisao(f, 'versao-ruim', '2.32.0'), 'readDB');
  falhar(revisao(f, 'versao-anterior', '2.31.0'), 'ouvir');
  apontar(f, 'versao-ruim', 'versao-anterior');
  banco(path.join(f.raiz, 'data'));
  const a = abrir(t, f, 6202, [], '');
  await esperar(6202, a);
  assert.equal(JSON.parse(fs.readFileSync(f.ponteiro, 'utf8')).atual, '.');
  assert.match(JSON.stringify(await ping(6202, '/api/db')), /Item fictício/);
});

for (const [nome, conteudo] of Object.entries({
  corrompido: '{', nulo: 'null', inexistente: '{"atual":"versao-ausente","anterior":null}',
})) {
  test('ponteiro ' + nome + ' não impede a partida', async (t) => {
    const f = fixture();
    fs.writeFileSync(f.ponteiro, conteudo);
    await esperar(6203, abrir(t, f, 6203));
    assert.equal(JSON.parse(fs.readFileSync(f.ponteiro, 'utf8')).atual, '.');
  });
}

test('retorno automático não regrava banco de versão mais nova', async (t) => {
  const f = fixture();
  falhar(revisao(f, 'versao-ruim', '2.32.0'), 'ouvir');
  apontar(f, 'versao-ruim', '.');
  const { db, bytes } = banco(f.dados, 99);
  const a = abrir(t, f, 6204);
  assert.equal(await noPrazo(a.fim), 1, a.log());
  assert.match(a.log(), /formato de dados mais novo/);
  assert.equal(await ping(6204), null);
  assert.equal(fs.readFileSync(db, 'utf8'), bytes);
  assert.deepEqual(fs.readdirSync(f.dados), ['db.json']);
  assert.equal(JSON.parse(fs.readFileSync(f.ponteiro, 'utf8')).atual, 'versao-ruim');
});

test('retoma trava órfã e respeita a de um processo vivo', async () => {
  const f = fixture();
  const trava = path.join(f.deposito, 'atualizando');
  const encerrado = spawnSync(process.execPath, ['-e', ''], { windowsHide: true });
  assert.equal(encerrado.status, 0);
  fs.writeFileSync(trava, String(encerrado.pid));
  await assert.rejects(f.upd.voltar(f.raiz), /não há uma versão anterior/);
  assert.equal(fs.existsSync(trava), false);
  fs.writeFileSync(trava, String(process.pid));
  await assert.rejects(f.upd.voltar(f.raiz), /em andamento/);
  assert.equal(fs.readFileSync(trava, 'utf8'), String(process.pid));
});

test('retoma trava cujo PID foi reutilizado', async () => {
  const f = fixture();
  const donos = path.join(f.deposito, 'atualizando-donos');
  fs.mkdirSync(donos);
  const antiga = path.join(donos, '001.json');
  fs.writeFileSync(antiga, JSON.stringify({ pid: process.pid, inicio: 'identidade anterior' }));
  await assert.rejects(f.upd.voltar(f.raiz), /não há uma versão anterior/);
  assert.equal(fs.existsSync(antiga), false);
});

function remoto(t, f, arquivos) {
  const get = https.get;
  const revisao = '1'.repeat(40);
  const arvore = '2'.repeat(40);
  const obrigatorios = ['server.js', 'atualizar.js', 'exportar.js', 'versao.json', 'public/index.html'];
  const manifesto = arquivos || obrigatorios.map((nome) => ({ nome, dados: fs.readFileSync(path.join(f.raiz, nome)) }));
  const tree = manifesto.map(({ nome, dados }) => ({
    path: nome, type: 'blob', mode: '100644', size: dados.length,
    sha: crypto.createHash('sha1').update('blob ' + dados.length + '\0').update(dados).digest('hex'),
  }));
  const zip = arquivos && require(path.join(f.raiz, 'exportar.js')).zip(
    arquivos.map(({ nome, dados }) => ({ nome: 'repositorio/' + nome, dados })));
  const respostas = [
    { sha: revisao, commit: { tree: { sha: arvore } } }, { versao: '9.0.0' },
    { sha: arvore, tree },
  ];
  https.get = (url, _opcoes, cb) => {
    const resposta = respostas.shift();
    const r = Readable.from([resposta ? JSON.stringify(resposta) : zip || 'falhou']);
    r.statusCode = resposta || zip ? 200 : 503;
    process.nextTick(() => cb(r));
    return new (require('node:events').EventEmitter)();
  };
  t.after(() => { https.get = get; });
  return revisao;
}

test('download falho é movido a descartadas e versões antigas ficam', async (t) => {
  const f = fixture();
  const dir = revisao(f, 'versao-editada', '2.31.0');
  const editado = path.join(dir, 'minha-edicao.txt');
  fs.writeFileSync(editado, 'Edição da pessoa');
  const rev = remoto(t, f);
  await assert.rejects(f.upd.aplicar(f.raiz, f.raiz, rev, 3), /503/);
  assert.deepEqual(fs.readdirSync(f.deposito).filter((n) => n.startsWith('versao-')), ['versao-editada']);
  assert.ok(fs.readdirSync(path.join(f.deposito, 'descartadas')).some((n) => n.startsWith('versao-')));
  assert.equal(fs.readFileSync(editado, 'utf8'), 'Edição da pessoa');
});

test('rename do ponteiro bloqueado não deixa temporário no depósito', async (t) => {
  const f = fixture();
  revisao(f, 'versao-boa', '2.31.0');
  apontar(f, '.', 'versao-boa');
  const rename = fs.renameSync;
  fs.renameSync = (de, para) => {
    if (para === f.ponteiro) throw Object.assign(new Error('bloqueado'), { code: 'EPERM' });
    return rename(de, para);
  };
  t.after(() => { fs.renameSync = rename; });
  await assert.rejects(f.upd.voltar(f.raiz, f.raiz, 3), /bloqueada/);
  assert.deepEqual(fs.readdirSync(f.deposito).filter((n) => n.endsWith('.tmp')), []);
  assert.equal(JSON.parse(fs.readFileSync(f.ponteiro, 'utf8')).atual, '.');
});

test('reinício tenta novamente enquanto a porta ainda está ocupada', async (t) => {
  const f = fixture();
  revisao(f, 'versao-boa', '2.31.0');
  apontar(f, 'versao-boa', '.');
  const porta = 6205;
  const reserva = net.createServer();
  await new Promise((ok, no) => { reserva.once('error', no); reserva.listen(porta, '127.0.0.1', ok); });
  t.after(() => { if (reserva.listening) reserva.close(); });
  const a = abrir(t, f, porta, ['--reiniciando']);
  await pausa(1700);
  reserva.close();
  assert.equal((await esperar(porta, a)).versao, '2.31.0');
  assert.equal(JSON.parse(fs.readFileSync(f.ponteiro, 'utf8')).atual, 'versao-boa');
});

test('duas mudanças concorrentes não passam pela trava', async () => {
  const f = fixture();
  revisao(f, 'versao-boa', '2.31.0');
  apontar(f, '.', 'versao-boa');
  let entrou;
  let liberar;
  const dentro = new Promise((ok) => { entrou = ok; });
  const aguardar = new Promise((ok) => { liberar = ok; });
  const primeira = f.upd.voltar(f.raiz, f.raiz, 3, async () => { entrou(); await aguardar; });
  try {
    await Promise.race([dentro, primeira]);
    await assert.rejects(f.upd.voltar(f.raiz, f.raiz, 3), /em andamento/);
  } finally {
    liberar();
    assert.equal(await primeira, '2.31.0');
  }
});

test('instala ZIP local e abre a revisão pelo servidor da instalação anterior', async (t) => {
  const f = fixture();
  banco(f.dados);
  // o servidor carrega as pastas chat/, video/ e mobile/: o pacote de teste leva os módulos delas
  const modulos = ['chat', 'video', 'mobile'].flatMap((d) => fs.readdirSync(path.join(f.raiz, d), { recursive: true })
    .filter((n) => n.endsWith('.js')).map((n) => d + '/' + n.split(path.sep).join('/')));
  const nomes = [...fs.readdirSync(f.raiz).filter((n) => n.endsWith('.js')), ...modulos, 'public/index.html', 'public/versoes.js', 'public/fin_calc.js', 'public/temas.js', 'versao.json'];
  const arquivos = nomes.map((nome) => ({ nome, dados: nome === 'versao.json'
    ? Buffer.from(JSON.stringify({ versao: '9.0.0' }))
    : fs.readFileSync(path.join(f.raiz, nome)) }));
  const rev = remoto(t, f, arquivos);
  assert.equal(await f.upd.aplicar(f.raiz, f.raiz, rev, 3), '9.0.0');
  assert.equal((await esperar(6206, abrir(t, f, 6206))).versao, '9.0.0');
  assert.match(JSON.stringify(await ping(6206, '/api/db')), /Item fictício/);
  assert.equal(fs.existsSync(path.join(f.raiz, 'data')), false);
});

test('a revisão anterior legada não recebe um banco mais novo para abrir', async (t) => {
  const f = fixture();
  falhar(revisao(f, 'versao-ruim', '2.32.0'), 'ouvir');
  const anterior = revisao(f, 'versao-legada', '2.31.0');
  fs.writeFileSync(path.join(anterior, 'server.js'), 'require("fs").writeFileSync(require("path").join(process.env.MYLOOT_DATA, "db.json"), "{}");');
  apontar(f, 'versao-ruim', 'versao-legada');
  const { db, bytes } = banco(f.dados, 99);
  const a = abrir(t, f, 6207);
  assert.equal(await noPrazo(a.fim), 1, a.log());
  assert.match(a.log(), /formato de dados mais novo/);
  assert.equal(fs.readFileSync(db, 'utf8'), bytes);
});
