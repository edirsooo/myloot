// O arquivo server.js da instalação abre a revisão indicada ao lado da pasta.
// Cada revisão fica inteira em sua própria pasta; ativar e voltar trocam só o apontador.
'use strict';
const https = require('https');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cp = require('child_process');
const { Transform, Writable } = require('stream');
const { pipeline } = require('stream/promises');
const { zipAbrir, zipExtrair } = require('./exportar');

const REPO = 'edirsooo/myloot';
const CANAL = 'estavel';
const API = 'https://api.github.com/repos/' + REPO;
const RAW = 'https://raw.githubusercontent.com/' + REPO;
const ZIP = 'https://codeload.github.com/' + REPO + '/zip/';
const SHA = /^[a-f0-9]{40}$/;
const VERSAO = /^\d+\.\d+\.\d+$/;
const PASTA_VERSAO = /^versao-[a-zA-Z0-9]+$/;
const PASTA_INICIAL = '.';
const FORMATO_ATUALIZADOR = 1;
const PORTA_OCUPADA = 98; // Código interno entre o servidor e quem acompanha a partida.

function baixar(url, destino, limite) {
  return new Promise((ok, no) => {
    const requisicao = https.get(url, {
      headers: { 'User-Agent': 'MyLoot', 'Cache-Control': 'no-cache' },
      timeout: 60000,
    }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        no(new Error('O GitHub respondeu ' + res.statusCode + '.'));
        return;
      }
      const partes = [];
      let total = 0;
      const conferir = new Transform({
        transform(parte, _, cb) {
          total += parte.length;
          if (total > limite) return cb(new Error('O download passou do tamanho esperado.'));
          cb(null, parte);
        },
      });
      const saida = destino ? fs.createWriteStream(destino, { flags: 'wx' }) : new Writable({
        write(parte, _, cb) { partes.push(parte); cb(); },
      });
      pipeline(res, conferir, saida).then(() => ok(destino || Buffer.concat(partes).toString('utf8')), no);
    });
    requisicao.on('timeout', () => requisicao.destroy(new Error('Demorou demais para falar com o GitHub.')));
    requisicao.on('error', (e) => no(new Error(e.code === 'ENOTFOUND' ? 'Sem internet.' : e.message)));
  });
}

const lerJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
function local(raiz) {
  try { return lerJson(path.join(raiz, 'versao.json')); } catch (_) { return { versao: '0.0.0' }; }
}

function maior(a, b) {
  if (!VERSAO.test(a) || !VERSAO.test(b)) return false;
  const termos = b.split('.').map(Number);
  for (const [i, valor] of a.split('.').map(Number).entries()) {
    if (valor !== termos[i]) return valor > termos[i];
  }
  return false;
}

function deposito(instalacao) {
  return path.join(path.dirname(instalacao), '.' + path.basename(instalacao) + '-versoes');
}

function estado(instalacao) {
  const inicial = { atual: PASTA_INICIAL, anterior: null, reparar: false };
  let r;
  try { r = lerJson(path.join(deposito(instalacao), 'ativa.json')); }
  catch (e) { return { ...inicial, reparar: e.code !== 'ENOENT' }; }
  const valido = (p) => typeof p === 'string' && (p === PASTA_INICIAL || PASTA_VERSAO.test(p));
  const atual = valido(r?.atual) ? r.atual : null;
  const anterior = valido(r?.anterior) && r.anterior !== atual ? r.anterior : null;
  return { atual, anterior, reparar: !atual || (r?.anterior != null && !anterior) };
}

function raizDaVersao(instalacao, versao) {
  return versao === PASTA_INICIAL ? instalacao : path.join(deposito(instalacao), versao, 'app');
}

function podeVoltar(instalacao) {
  const { anterior } = estado(instalacao);
  return anterior !== null && fs.existsSync(path.join(raizDaVersao(instalacao, anterior), 'server.js'));
}

function lerBancoSmoke(raiz, versao) {
  return executar(process.execPath, [path.join(raiz, 'server.js'), '--verificar-atualizacao'], raiz).then((saida) => {
    const r = JSON.parse(saida);
    if (r.app !== 'myloot' || r.abriu !== true || r.versao !== versao ||
        r.atualizador !== FORMATO_ATUALIZADOR || !Number.isInteger(r.banco)) {
      throw new Error('O teste de abertura da nova versão não passou.');
    }
    return r.banco;
  });
}

function gravarEstado(instalacao, r) {
  const dir = deposito(instalacao);
  const registro = path.join(dir, 'ponteiro-' + crypto.randomUUID() + '.tmp');
  try {
    const fd = fs.openSync(registro, 'wx');
    try {
      fs.writeFileSync(fd, JSON.stringify(r) + '\n');
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    fs.renameSync(registro, path.join(dir, 'ativa.json'));
  } catch (e) {
    try { fs.unlinkSync(registro); } catch (_) {}
    if (['EBUSY', 'EPERM', 'EACCES'].includes(e.code)) {
      throw new Error('A seleção da versão está bloqueada. Feche o programa que usa a pasta de versões e tente de novo. A versão atual continua selecionada.');
    }
    throw e;
  }
  sincronizarPasta(dir);
}

function sincronizarPasta(dir) {
  // O Windows não oferece fsync de diretório via Node. Os arquivos são
  // sincronizados antes da troca nas três plataformas.
  if (process.platform !== 'win32') {
    try {
      const pasta = fs.openSync(dir, 'r');
      try { fs.fsyncSync(pasta); } finally { fs.closeSync(pasta); }
    } catch (_) {}
  }
}

function inicioDoProcesso(pid) {
  try {
    if (process.platform === 'linux') {
      const stat = fs.readFileSync('/proc/' + pid + '/stat', 'utf8');
      const inicio = stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19];
      const boot = fs.readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim();
      return inicio ? boot + ':' + inicio : null;
    }
    const op = { encoding: 'utf8', timeout: 3000, windowsHide: true, env: { ...process.env, LC_ALL: 'C' } };
    const r = process.platform === 'win32'
      ? cp.spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
        '(Get-Process -Id ' + pid + ' -ErrorAction Stop).StartTime.ToUniversalTime().Ticks'], op)
      : cp.spawnSync('ps', ['-p', String(pid), '-o', 'lstart='], op);
    return r.status === 0 && r.stdout.trim() || null;
  } catch (_) { return null; }
}

function travaOrfa(arquivo) {
  let dono;
  try { dono = lerJson(arquivo); }
  catch (e) { return e.code === 'ENOENT'; }
  // A primeira implementação guardava apenas o PID.
  const pid = typeof dono === 'number' ? dono : dono?.pid;
  if (!Number.isInteger(pid) || pid < 1 || pid > 0x7fffffff) return false;
  try { process.kill(pid, 0); }
  catch (e) { return e.code === 'ESRCH'; }
  const inicio = dono?.inicio && inicioDoProcesso(pid);
  return !!inicio && inicio !== dono.inicio;
}

async function comTrava(instalacao, operar) {
  const dir = deposito(instalacao);
  const donos = path.join(dir, 'atualizando-donos');
  fs.mkdirSync(donos, { recursive: true });
  const meu = path.join(donos, crypto.randomUUID() + '.json');
  const tmp = meu + '.tmp';
  const legado = path.join(dir, 'atualizando');
  const ocupada = () => new Error('Já existe uma atualização em andamento.');
  try {
    fs.writeFileSync(tmp, JSON.stringify({ pid: process.pid, inicio: inicioDoProcesso(process.pid) }), { flag: 'wx' });
    fs.renameSync(tmp, meu);
    // Cada concorrente publica seu próprio registro antes de olhar os outros.
    // Assim, retirar um registro órfão nunca retira o de um novo dono.
    for (const nome of fs.readdirSync(donos)) {
      const outro = path.join(donos, nome);
      if (outro === meu || !nome.endsWith('.json')) continue;
      if (!travaOrfa(outro)) throw ocupada();
      try { fs.unlinkSync(outro); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    }
    if (fs.existsSync(legado)) {
      if (!travaOrfa(legado)) throw ocupada();
      try { fs.unlinkSync(legado); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    }
    return await operar(estado(instalacao));
  } finally {
    try { fs.unlinkSync(tmp); } catch (_) {}
    try { fs.unlinkSync(meu); } catch (_) {}
  }
}

function supervisionar(instalacao, selecao, reiniciando) {
  const candidatas = new Set([selecao.atual, selecao.anterior, PASTA_INICIAL]);
  async function tentar() {
    for (const pasta of candidatas) {
      if (!pasta) continue;
      const raiz = raizDaVersao(instalacao, pasta);
      if (!fs.existsSync(path.join(raiz, 'server.js'))) continue;
      const resultado = await new Promise((ok) => {
        const filho = cp.fork(path.join(instalacao, 'server.js'),
          ['--abrir-revisao', raiz, ...(reiniciando ? ['--reiniciando'] : [])],
          { stdio: ['inherit', 'inherit', 'inherit', 'ipc'], windowsHide: true });
        let pronto = false;
        const prazo = setTimeout(() => {
          console.error('A versão ' + pasta + ' demorou demais para abrir.');
          filho.kill('SIGKILL');
        }, 20000);
        filho.on('error', (e) => console.error(e.message));
        filho.once('close', (codigo) => {
          clearTimeout(prazo);
          ok({ pronto, codigo });
        });
        filho.once('message', async (msg) => {
          if (msg !== 'myloot-pronto') return;
          clearTimeout(prazo);
          pronto = true;
          const recuperada = selecao.reparar || pasta !== selecao.atual;
          if (recuperada) {
            try {
              await comTrava(instalacao, (r) => {
                if (r.atual === selecao.atual && r.anterior === selecao.anterior && r.reparar === selecao.reparar) {
                  gravarEstado(instalacao, { atual: pasta, anterior: null });
                }
              });
              console.log('MyLoot recuperado com a versão ' + local(raiz).versao + '.');
            } catch (e) {
              console.error('Abri o MyLoot, mas não consegui salvar a versão recuperada: ' + e.message);
            }
          }
          if (filho.connected) filho.send({ tipo: 'myloot-publicar', recuperada }, (e) => {
            if (e) console.error(e.message);
          });
        });
      });
      if (resultado.codigo === PORTA_OCUPADA) return reiniciando ? 1 : 0;
      if (resultado.pronto) return resultado.codigo ?? 1;
      console.error('A versão ' + pasta + ' não abriu.');
    }
    return 1;
  }
  tentar().then((codigo) => { process.exitCode = codigo; }, (e) => { console.error(e); process.exitCode = 1; });
}

function validadaParaAbertura(raiz) {
  try { return lerJson(path.join(path.dirname(raiz), 'manifesto.json')).abriu === true; }
  catch (_) { return false; }
}

function pastasGuardadas(instalacao) {
  const dir = deposito(instalacao);
  try {
    const { atual, anterior } = estado(instalacao);
    const extras = fs.readdirSync(dir, { withFileTypes: true }).filter((e) =>
      e.isDirectory() && PASTA_VERSAO.test(e.name) && e.name !== atual && e.name !== anterior);
    const descartadas = path.join(dir, 'descartadas');
    return {
      versoes: extras.length ? dir : null,
      descartadas: fs.existsSync(descartadas) && fs.readdirSync(descartadas).length ? descartadas : null,
    };
  } catch (_) { return {}; }
}

const jsonRemoto = async (url, limite) => JSON.parse((await baixar(url, null, limite)).replace(/^\uFEFF/, ''));
let cache = null;
async function consultar(forcar) {
  if (cache && !forcar && Date.now() - cache.em < 50 * 60e3) return cache;
  // As versões novas saem no ramo CANAL. A main fica congelada na 2.30 para quem
  // ainda usa o atualizador antigo, que aplica o ZIP por cima.
  const commit = await jsonRemoto(API + '/commits/' + CANAL, 4e6);
  const { sha: revisao, commit: { tree: { sha: arvore } } } = commit;
  if (!SHA.test(revisao) || !SHA.test(arvore)) throw new Error('Não consegui identificar a revisão publicada.');
  const informacao = await jsonRemoto(RAW + '/' + revisao + '/versao.json', 4e6);
  if (!VERSAO.test(informacao.versao)) throw new Error('A revisão publicada não tem uma versão válida.');
  cache = { em: Date.now(), revisao, arvore, informacao };
  return cache;
}

function executar(programa, args, raiz) {
  return new Promise((ok, no) => cp.execFile(programa, args, {
    cwd: raiz, windowsHide: true, timeout: 60000, encoding: 'utf8',
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', LC_ALL: 'C' },
  }, (e, out) => e ? no(e) : ok(out)));
}

async function diagnosticoGit(instalacao) {
  try {
    const git = (...args) => executar('git', args, instalacao);
    const ramo = (await git('rev-parse', '--abbrev-ref', 'HEAD')).trim();
    const mudancas = await git('status', '--porcelain', '-z', '--untracked-files=normal', '--', '.', ':(exclude)data');
    const divergencia = await git('rev-list', '--left-right', '--count', 'HEAD...@{upstream}').catch(() => '');
    const [locais, remotos] = divergencia.trim().split(/\s+/).map(Number);
    return { ramo, alterado: !!mudancas, locais, remotos };
  } catch (_) { return null; }
}

async function diagnosticoZip(instalacao, raiz) {
  if (raiz === instalacao) return null; // A instalação original pode não ter uma base verificável.
  let lista;
  try { lista = lerJson(path.join(path.dirname(raiz), 'manifesto.json')).arquivos; }
  catch (_) { return null; }
  const conferidos = new Set();
  let alterados = 0;
  for (const a of lista) {
    if (!caminhoDePacote(a.path)) return null;
    conferidos.add(a.path);
  }
  // Não segue links ou junções locais e nem abre arquivos extras da pessoa.
  async function conferir(pasta, prefixo) {
    for (const entrada of fs.readdirSync(pasta, { withFileTypes: true })) {
      const rel = prefixo + entrada.name;
      if (!caminhoDePacote(rel)) continue;
      const p = path.join(pasta, entrada.name);
      if (entrada.isDirectory()) await conferir(p, rel + '/');
      else if (!conferidos.delete(rel)) alterados++;
      else {
        const a = porNome.get(rel);
        if (!entrada.isFile() || fs.statSync(p).size !== a.size || await hashDeBlob(p, a.size) !== a.sha) alterados++;
      }
    }
  }
  const porNome = new Map(lista.map((a) => [a.path, a]));
  await conferir(raiz, '');
  return alterados + conferidos.size;
}

async function checar(raiz, forcar, instalacao = raiz) {
  const atual = local(raiz).versao;
  const git = fs.existsSync(path.join(instalacao, '.git'));
  const r = { atual, git, podeVoltar: podeVoltar(instalacao) };
  try {
    const { informacao, revisao } = await consultar(forcar);
    const { versao: nova, novidades = [], historico = {}, data = '' } = informacao;
    const temNova = maior(nova, atual);
    return { ...r, nova, revisao, temNova, novidades, historico, data,
      diagnosticoGit: git && temNova ? await diagnosticoGit(instalacao) : null,
      diagnosticoZip: forcar && temNova ? await diagnosticoZip(instalacao, raiz).catch(() => null) : null };
  } catch (e) { return { ...r, erro: e.message }; }
}

function caminhoDePacote(nome) {
  return typeof nome === 'string' && nome.split('/').every((p) =>
    p && !/^[.]{1,2}$|[. ]$|^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(p) &&
    !/[\\:*?"<>|\x00-\x1f]/.test(p) && !/^(?:data|\.git)$/i.test(p));
}

async function manifesto(arvore) {
  const r = await jsonRemoto(API + '/git/trees/' + arvore + '?recursive=1', 12e6);
  if (r.sha !== arvore || r.truncated || !Array.isArray(r.tree)) throw new Error('O manifesto da revisão está incompleto.');
  const arquivos = new Map(), caminhos = new Set();
  for (const a of r.tree) {
    const chave = a.path?.normalize('NFC').toLowerCase();
    if (!caminhoDePacote(a.path) || caminhos.has(chave)) throw new Error('O manifesto tem caminhos incompatíveis.');
    caminhos.add(chave);
    if (a.type === 'tree' && a.mode === '040000') continue;
    if (a.type !== 'blob' || !['100644', '100755'].includes(a.mode) || !SHA.test(a.sha) ||
        !Number.isSafeInteger(a.size) || a.size < 0) throw new Error('O manifesto tem um arquivo não suportado.');
    arquivos.set(a.path, a);
  }
  const obrigatorios = ['server.js', 'atualizar.js', 'exportar.js', 'versao.json', 'public/index.html'];
  if (obrigatorios.some((a) => !arquivos.has(a))) throw new Error('Faltam arquivos essenciais no pacote.');
  return arquivos;
}

async function hashDeBlob(p, tamanho) {
  const h = crypto.createHash('sha1').update('blob ' + tamanho + '\0');
  for await (const parte of fs.createReadStream(p)) h.update(parte);
  return h.digest('hex');
}

async function preparar(app, arquivo, arquivos) {
  const z = zipAbrir(arquivo);
  try {
    const vistos = new Set();
    const pastas = new Set([app]);
    let prefixo;
    for (const e of z.entradas) {
      const barra = e.nome.indexOf('/');
      const pasta = e.nome.slice(0, barra);
      if (barra < 1 || !caminhoDePacote(pasta) || (prefixo && pasta !== prefixo)) throw new Error('O ZIP tem uma estrutura inesperada.');
      prefixo = pasta;
      const nome = e.nome.slice(barra + 1);
      if (e.nome.endsWith('/')) {
        if (nome && !caminhoDePacote(nome.slice(0, -1))) throw new Error('O ZIP tem uma pasta inválida.');
        continue;
      }
      const a = arquivos.get(nome);
      if (!a || vistos.has(nome) || e.tam !== a.size) throw new Error('O ZIP não corresponde ao manifesto: ' + nome);
      vistos.add(nome);
      const destino = path.join(app, nome);
      fs.mkdirSync(path.dirname(destino), { recursive: true });
      await zipExtrair(z, e, destino, a.size);
      if (await hashDeBlob(destino, a.size) !== a.sha) throw new Error('A impressão digital não confere: ' + nome);
      if (process.platform !== 'win32' && (a.mode === '100755' || /\.(sh|command)$/.test(nome))) fs.chmodSync(destino, 0o755);
      const fd = fs.openSync(destino, 'r+');
      try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      for (let d = path.dirname(destino); d !== app && !pastas.has(d); d = path.dirname(d)) pastas.add(d);
    }
    if (vistos.size !== arquivos.size) throw new Error('O ZIP está incompleto.');
    for (const d of pastas) sincronizarPasta(d);
  } finally { z.fechar(); }
}

function confirmarRaiz(instalacao, r, raiz) {
  if (!r.atual || raizDaVersao(instalacao, r.atual) !== raiz) throw new Error('A versão ativa já mudou. Reabra o MyLoot antes de tentar de novo.');
}

async function aplicar(instalacao, raiz, revisao, banco, antesDeAtivar) {
  return comTrava(instalacao, async (r) => {
    confirmarRaiz(instalacao, r, raiz);
    const rem = await consultar(false);
    const versao = rem.informacao.versao;
    if (rem.revisao !== revisao || !maior(versao, local(raiz).versao)) {
      throw new Error('A versão disponível mudou. Procure atualizações de novo.');
    }
    const arquivos = await manifesto(rem.arvore);
    const estagio = fs.mkdtempSync(path.join(deposito(instalacao), 'versao-'));
    const zip = path.join(estagio, 'pacote.zip'), app = path.join(estagio, 'app');
    try {
      const tamanho = [...arquivos.values()].reduce((n, a) => n + a.size, 0);
      await baixar(ZIP + rem.revisao, zip, tamanho * 2 + 4e6);
      await preparar(app, zip, arquivos);
      if (await lerBancoSmoke(app, versao) !== banco) {
        throw new Error('A versão nova usa outro formato de dados e exige uma migração com backup.');
      }
      fs.writeFileSync(path.join(estagio, 'manifesto.json'), JSON.stringify({
        versao, revisao, abriu: true, arquivos: [...arquivos.values()],
      }), { flush: true });
      sincronizarPasta(estagio);
      sincronizarPasta(deposito(instalacao));
      if (antesDeAtivar) await antesDeAtivar();
      gravarEstado(instalacao, { atual: path.basename(estagio), anterior: r.atual });
      cache = null;
      // Remove apenas o pacote de transporte de uma instalação concluída.
      try { fs.unlinkSync(zip); } catch (_) {}
      return versao;
    } catch (e) {
      const descartadas = path.join(deposito(instalacao), 'descartadas');
      const destino = path.join(descartadas, path.basename(estagio) + '-' + crypto.randomUUID());
      try {
        fs.mkdirSync(descartadas, { recursive: true });
        fs.renameSync(estagio, destino);
      } catch (mover) {
        throw new Error(e.message + ' Os arquivos da tentativa continuam em ' + estagio + '.', { cause: mover });
      }
      throw new Error(e.message + ' Arquivos da tentativa guardados em ' + destino + '.', { cause: e });
    }
  });
}

async function voltar(instalacao, raiz, banco, antesDeAtivar) {
  return comTrava(instalacao, async (r) => {
    if (raiz) confirmarRaiz(instalacao, r, raiz);
    if (!r.anterior) throw new Error('Ainda não há uma versão anterior guardada.');
    const destino = raizDaVersao(instalacao, r.anterior);
    const versao = local(destino).versao;
    const formato = await lerBancoSmoke(destino, versao);
    // No terminal também funciona se a revisão ativa não consegue abrir.
    // O formato é o mesmo validado na ativação, desde que se trate da mesma família do atualizador.
    if (banco != null && formato !== banco) throw new Error('A versão anterior usa outro formato de dados.');
    if (antesDeAtivar) await antesDeAtivar();
    gravarEstado(instalacao, { atual: r.anterior, anterior: r.atual });
    cache = null;
    return versao;
  });
}

function reiniciar(instalacao) {
  const js = `setTimeout(()=>{require('child_process').spawn(process.execPath,[process.argv[1],'--reiniciando'],{cwd:process.cwd(),detached:true,stdio:'ignore',windowsHide:true}).unref()},1500)`;
  cp.spawn(process.execPath, ['-e', js, path.join(instalacao, 'server.js')], {
    detached: true, stdio: 'ignore', windowsHide: true,
  }).unref();
  setTimeout(() => process.exit(0), 300);
}

module.exports = { checar, aplicar, voltar, estado, podeVoltar, pastasGuardadas, supervisionar, validadaParaAbertura,
  reiniciar, local, maior, FORMATO_ATUALIZADOR, PORTA_OCUPADA };

if (require.main === module && process.argv[2] === '--voltar') {
  voltar(__dirname).then((v) => console.log('Versão pronta para abrir: ' + v), (e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
