// Chat da aba IA: achar o programa com segurança, abrir o subprocesso sem shell, ler NDJSON e encerrar só o que é nosso.
'use strict';
const fs = require('fs');
const path = require('path');
const cp = require('child_process');
const { WIN, ChatError } = require('./util');
const vigiar = require('./vigia');

const MAX_LINHA = 4 * 1024 * 1024;
const MAX_FILA = 8 * 1024 * 1024;
const PRAZO_ORFAOS = 12000;
const RESPIRO = 5000; // de quanto em quanto tempo a lista de processos é consultada quando não há vigia

// separa as linhas pelos bytes: caractere UTF-8 cortado no meio de um pedaço nunca quebra
function linhas(aoLer, aoErro) {
  let partes = [], n = 0, morto = false;
  return (buf) => {
    if (morto) return;
    let i = 0;
    for (;;) {
      const f = buf.indexOf(10, i);
      const ped = f < 0 ? buf.subarray(i) : buf.subarray(i, f);
      n += ped.length;
      if (n > MAX_LINHA) { morto = true; partes = []; return aoErro(new ChatError(502, 'line_too_long', 'A ferramenta mandou uma resposta grande demais.')); }
      if (ped.length) partes.push(ped);
      if (f < 0) return;
      const txt = (partes.length === 1 ? partes[0] : Buffer.concat(partes)).toString('utf8').trim();
      partes = []; n = 0; i = f + 1;
      if (txt) { let o = null; try { o = JSON.parse(txt); } catch (_) {} if (o && typeof o === 'object' && !Array.isArray(o)) aoLer(o); }
      if (morto) return;
    }
  };
}

// ambiente do subprocesso: o da pessoa, sem o que é do MyLoot e sem a marca de "estou dentro de outra sessão"
const FORA = /^(MYLOOT_|MOCHILA_|CLAUDECODE$|CLAUDE_CODE_(ENTRYPOINT|SESSION_ID|SSE_PORT|CHILD_SESSION|EXECPATH|SESSION_ACCESS_TOKEN|MESSAGING_SOCKET|AGENT)|CLAUDE_AGENT_SDK_VERSION$|CLAUDE_EFFORT$|CLAUDE_PID$)/i;
function ambiente(PATH, base = process.env) {
  const env = {};
  for (const [k, v] of Object.entries(base)) if (!FORA.test(k) && !/^path$/i.test(k)) env[k] = v;
  env[WIN ? 'Path' : 'PATH'] = pastasDoPath(PATH).join(path.delimiter);
  return env;
}
// só pastas absolutas: "." ou caminho relativo faria a busca olhar dentro do projeto
const pastasDoPath = (PATH) => String(PATH || '').split(path.delimiter).map((d) => d.trim().replace(/^"(.*)"$/, '$1')).filter((d) => d && path.isAbsolute(d) && !(WIN && /^[\\/]{2}/.test(d)));
const arquivo = (f) => { try { return fs.statSync(f).isFile(); } catch (_) { return false; } };
// { file, pre } prontos para spawn sem shell. .cmd/.bat/.ps1 nunca rodam: o atalho do npm é trocado pelo programa do pacote dele.
function candidatos(nome, pacote, PATH) {
  const L = [], vistos = new Set();
  const por = (file, pre = [], extra = {}) => {
    const k = [file, ...pre].join('|').toLowerCase();
    if (!vistos.has(k)) { vistos.add(k); L.push({ file, pre, ...extra }); }
  };
  const doPacote = (raiz) => {
    for (const b of [WIN ? `bin/${nome}.exe` : `bin/${nome}`, `bin/${nome}.js`, 'cli.js', 'bin/cli.js']) {
      const f = path.join(raiz, b);
      if (!arquivo(f)) continue;
      if (WIN && pacote === '@openai/codex' && f.endsWith('.js')) {
        const codex = codexNpmWindows(raiz);
        if (codex) por(codex, [], { installationKey: JSON.stringify({ file: process.execPath, pre: [f] }), codexPackageRoot: raiz });
      }
      if (f.endsWith('.js')) por(process.execPath, [f]); else por(f);
      return;
    }
  };
  for (const d of pastasDoPath(PATH)) {
    if (WIN) {
      if (arquivo(path.join(d, nome + '.exe'))) por(path.join(d, nome + '.exe'));
      if (arquivo(path.join(d, nome + '.cmd'))) doPacote(path.join(d, 'node_modules', ...pacote.split('/')));
    } else {
      const f = path.join(d, nome);
      if (!arquivo(f)) continue;
      let r; try { fs.accessSync(f, fs.constants.X_OK); r = fs.realpathSync(f); } catch (_) { continue; }
      if (/\.(c|m)?js$/.test(r)) { if (r.includes('/node_modules/' + pacote + '/')) por(process.execPath, [r]); } else por(r);
    }
  }
  return L;
}

// Abre o binário npm diretamente no Windows, onde o lançador JS seria outro pai.
function codexNpmWindows(raiz) {
  const arch = { x64: 'x86_64', arm64: 'aarch64' }[process.arch];
  if (!arch) return null;
  const vendor = [path.join(raiz, 'node_modules', '@openai', 'codex-win32-' + process.arch),
    path.join(raiz, '..', 'codex-win32-' + process.arch), raiz];
  return vendor.map((d) => path.join(d, 'vendor', arch + '-pc-windows-msvc', 'bin', 'codex.exe')).find(arquivo);
}

// tudo o que esta cópia abriu: fechar só termina quando o sistema confirma que cada um saiu
function grupo() {
  const G = { filhos: new Set(), fechado: false };
  const naoConfirmados = new Map();
  G.por = (ch, fim, rastreador) => {
    const f = { ch, saiu: false };
    f.fim = fim.then((status) => {
      if (status?.descendentesNaoConfirmados || status?.descendentesVivos?.length) naoConfirmados.set(ch.pid, rastreador);
      f.saiu = true;
      G.filhos.delete(f);
    });
    G.filhos.add(f);
    return f;
  };
  G.conferir = () => { if (G.fechado) throw new ChatError(503, 'closing', 'O MyLoot está fechando.', true); };
  // prazo: até quando insiste. Devolve os números dos que ainda não confirmaram a saída
  G.fechar = async (prazo = 15000) => {
    G.fechado = true;
    const ate = Date.now() + prazo;
    while (G.filhos.size && Date.now() < ate) {
      const L = [...G.filhos];
      let t;
      await Promise.race([Promise.all(L.map((f) => matarArvore(f.ch).then(() => f.fim))), new Promise((ok) => { t = setTimeout(ok, Math.min(4000, Math.max(1, ate - Date.now()))); })]);
      clearTimeout(t);
      for (const f of L) if (!f.saiu) { try { f.ch.kill('SIGKILL'); } catch (_) {} }
    }
    const pendentes = [...naoConfirmados];
    naoConfirmados.clear();
    const resultados = await Promise.all(pendentes.map(async ([pid, verificar]) => {
      const tempo = Math.min(PRAZO_ORFAOS, ate - Date.now());
      const r = tempo > 0 ? await verificar(tempo) : { naoConfirmados: true, vivos: [] };
      if (r.naoConfirmados || r.vivos.length) naoConfirmados.set(pid, verificar);
      return { ...r, pid };
    }));
    const ativos = [...G.filhos].filter((f) => f.ch.pid);
    const saiu = (f) => f.ch.exitCode !== null || f.ch.signalCode !== null;
    return {
      vivos: [...new Set([...resultados.flatMap((r) => r.vivos), ...ativos.filter((f) => !saiu(f)).map((f) => f.ch.pid)])],
      semVerificacao: [...resultados.filter((r) => r.naoConfirmados).map((r) => r.pid), ...ativos.filter(saiu).map((f) => f.ch.pid)],
    };
  };
  G.matarJa = () => { G.fechado = true; for (const f of G.filhos) matarJa(f.ch, true); };
  return G;
}

// consulta curta (versão, login): sem shell, com prazo e saída limitada
async function consultar(exe, args, { env, cwd, prazo = 15000, dono } = {}) {
  const nada = { codigo: -1, out: '', err: '', falhou: true };
  if (dono?.fechado) return nada;
  let filho, saida = [], erros = [], total = 0, falhou = false;
  function acumular(lista, chunk) {
    total += chunk.length;
    if (total <= 1 << 20) lista.push(chunk);
    else { falhou = true; filho.matar().catch(() => {}); }
  }
  try {
    filho = abrir(exe, args, { env, cwd, dono, stdout: (c) => acumular(saida, c), stderr: (c) => acumular(erros, c) });
  } catch (_) { return nada; }
  filho.fecharEntrada();
  const timer = setTimeout(() => { falhou = true; filho.matar().catch(() => {}); }, prazo);
  timer.unref();
  const fim = await filho.fim;
  clearTimeout(timer);
  return { codigo: fim.codigo ?? -1, out: Buffer.concat(saida).toString('utf8'), err: Buffer.concat(erros).toString('utf8'), falhou: falhou || fim.codigo == null };
}

// subprocesso de conversa. aoLer recebe cada objeto; fim é uma promessa com { codigo, sinal }: o programa fechou e já lemos tudo.
// livre vem depois: nada do que ele abriu continua rodando. A resposta termina no fim; a pasta só é solta no livre.
function abrir(exe, args, { cwd, env, aoLer, aoErro, dono, stdout, stderr }) {
  if (dono) dono.conferir();
  let err = '', fechado = false, saiu = null, fechou = false, rastrear = false, timer, coleta;
  const abriuEm = Date.now();
  if (exe.codexPackageRoot) env = { ...env, CODEX_MANAGED_BY_NPM: '1', CODEX_MANAGED_PACKAGE_ROOT: exe.codexPackageRoot };
  const ch = cp.spawn(exe.file, [...exe.pre, ...args], { cwd, env, shell: false, windowsHide: true, detached: !WIN, stdio: ['pipe', 'pipe', 'pipe'] });
  const arvore = WIN && ch.pid ? rastrearWindows(ch.pid, abriuEm) : null;
  const ler = stdout || linhas((o) => { try { aoLer(o); } catch (e) { aoErro(e); } }, aoErro);
  ch.stdout.on('data', ler);
  ch.stderr.on('data', stderr || ((c) => { err = (err + c.toString('utf8')).slice(-4096); }));
  ch.stdin.on('error', () => {});
  let soltar;
  const livre = new Promise((ok) => { soltar = ok; });
  const fim = new Promise((ok) => {
    ch.on('error', (e) => { saiu = { codigo: null, sinal: null, erro: e }; ok(saiu); soltar(saiu); });
    const concluir = () => {
      ch.stdin.destroy(); ch.stdout.destroy(); ch.stderr.destroy();
      ok(saiu);
    };
    ch.once('exit', (codigo, sinal) => {
      saiu = { codigo, sinal };
      clearInterval(coleta);
      arvore?.saiu(Date.now());
      timer = setTimeout(async () => {
        if (!WIN) matarJa(ch);
        else if (rastrear || !fechou) {
          // um ajudante pode estar segurando a saída do programa: a resposta espera no máximo 1 s, já com tudo o que chegou lido
          timer = setTimeout(() => setImmediate(concluir), 850);
          const r = await arvore.limpar(PRAZO_ORFAOS);
          clearTimeout(timer);
          saiu.descendentesNaoConfirmados = r.naoConfirmados;
          saiu.descendentesVivos = r.vivos;
        } else arvore.largar();
        concluir();
        soltar(saiu);
      }, 150);
    });
    ch.once('close', () => {
      fechou = true;
      if (WIN) concluir();
    });
  });
  if (dono) dono.por(ch, livre, arvore?.limpar);
  const vivo = () => !saiu && ch.pid && ch.exitCode === null && ch.signalCode === null;
  return {
    pid: ch.pid, fim, livre, vivo, stderr: () => err,
    // volta quando o programa já está guardado (no máximo 3 s): tudo o que a resposta abrir nasce dentro do grupo dele
    async rastrearDescendentes() {
      if (!arvore || rastrear || saiu) return;
      rastrear = true;
      let t;
      const guardado = arvore.vigiado.then((sim) => {
        if (sim || saiu) return;
        coleta = setInterval(arvore.observar, RESPIRO);
        coleta.unref();
        arvore.observar();
      });
      await Promise.race([guardado, new Promise((ok) => { t = setTimeout(ok, 3000); })]);
      clearTimeout(t);
    },
    mandar(o) {
      if (fechado || !vivo()) return false;
      if (ch.stdin.writableLength > MAX_FILA) { aoErro(new ChatError(502, 'process_stuck', 'A ferramenta parou de responder.')); return false; }
      ch.stdin.write(JSON.stringify(o).replace(/[\u2028\u2029]/g, (c) => (c === '\u2028' ? '\\u2028' : '\\u2029')) + '\n');
      return true;
    },
    fecharEntrada() { if (!fechado) { fechado = true; try { ch.stdin.end(); } catch (_) {} } },
    // encerra a árvore do NOSSO filho (nunca um processo achado pelo nome ou pela lista de sessões)
    async matar(prazo = 4000) {
      if (!vivo()) { await fim; return true; }
      const arvore = matarArvore(ch);
      let t;
      const r = await Promise.race([Promise.all([fim, arvore]), new Promise((ok) => { t = setTimeout(ok, prazo, null); })]);
      clearTimeout(t);
      if (!r && vivo()) { try { ch.kill('SIGKILL'); } catch (_) {} await Promise.race([fim, new Promise((ok) => setTimeout(ok, 1000))]); }
      return !vivo();
    },
    matarJa() { if (vivo()) matarJa(ch, true); },
  };
}
// manda encerrar a árvore e espera o próprio sistema terminar de percorrê-la
function matarArvore(ch) {
  return new Promise((ok) => {
    if (!ch.pid || ch.exitCode !== null || ch.signalCode !== null) return ok();
    if (!WIN) { matarJa(ch); return ok(); }
    const t = cp.spawn(TASKKILL, ['/PID', String(ch.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    t.on('error', () => { try { ch.kill(); } catch (_) {} ok(); }); t.on('close', () => ok());
  });
}
// Quem cuida é o vigia (vigia.js). Sem ele (PowerShell que não compila, por exemplo), a lista de processos do PC é a reserva:
// mantém a identidade (PID e criação) dos descendentes vistos enquanto a cadeia
// de pais ainda existia; depois só encerra os que continuam com essa identidade.
const PS = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
function powershell(script, timeout) {
  return new Promise((ok) => {
    try {
      cp.execFile(PS, ['-NoProfile', '-NonInteractive', '-Command', '$ErrorActionPreference = "Stop"\n' + script],
        { windowsHide: true, timeout, maxBuffer: 1024 * 1024 }, (err, out) => ok(err ? null : out));
    } catch (_) { ok(null); }
  });
}
const consultaWindows = 'Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,CreationDate | ' +
  'Where-Object CreationDate | ForEach-Object { "$($_.ProcessId),$($_.ParentProcessId),$($_.CreationDate.ToString(\'o\'))" }';
function lerProcessos(out) {
  if (out === null) return null;
  const lista = [];
  for (const linha of out.trim().split(/\r?\n/)) {
    const [pid, pai, data] = linha.split(',');
    const inicio = Date.parse(data);
    if (/^\d+$/.test(pid) && /^\d+$/.test(pai) && Number.isFinite(inicio) &&
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{7}(?:Z|[+-]\d{2}:\d{2})?$/.test(data)) {
      lista.push({ pid: Number(pid), pai: Number(pai), inicio, data });
    }
  }
  return lista.length ? lista : null;
}

let amostra;
function amostrarWindows() {
  if (!amostra) {
    const consultadoEm = Date.now();
    amostra = powershell(consultaWindows, PRAZO_ORFAOS).then((out) => ({ lista: lerProcessos(out), consultadoEm }))
      .finally(() => { amostra = null; });
  }
  return amostra;
}

function rastrearWindows(pid, inicio) {
  const guarda = vigiar(pid, inicio, Date.now()), conhecidos = new Map();
  let fim = Infinity, raiz, observando = false;
  function reconhecer(lista, consultadoEm) {
    const atual = new Map(lista.map((p) => [p.pid, p]));
    const pai = atual.get(pid);
    if (!raiz && pai && pai.inicio >= inicio && pai.inicio < fim) raiz = pai;
    const outraRaiz = pai && raiz && pai.data !== raiz.data ? pai.inicio : Infinity;
    const vivos = new Map([[pid, { inicio: raiz?.inicio ?? inicio, fim: Math.min(fim + 1, outraRaiz) }]]);
    for (const [k, visto] of conhecidos) {
      const p = atual.get(k);
      vivos.set(k, { inicio: visto.inicio, fim: p?.data === visto.data ? Infinity : visto.vistoAte });
    }
    // Por idade: o mesmo PID reaproveitado não vira elo para filhos do dono antigo.
    for (const p of lista.sort((a, b) => a.inicio - b.inicio)) {
      const dono = vivos.get(p.pai);
      if (p.pid === pid || !dono || p.inicio < dono.inicio || p.inicio >= dono.fim) continue;
      vivos.set(p.pid, { inicio: p.inicio, fim: Infinity });
      conhecidos.set(p.pid, { ...p, vistoAte: Math.max(consultadoEm, conhecidos.get(p.pid)?.vistoAte || 0) });
    }
    return lista.filter((p) => {
      const visto = conhecidos.get(p.pid);
      if (p.pid === pid || visto?.data !== p.data) return false;
      visto.vistoAte = Math.max(visto.vistoAte, consultadoEm);
      return true;
    });
  }
  return {
    vigiado: guarda.vigiado,
    largar: guarda.largar,
    saiu(quando) { fim = quando; },
    async observar() {
      if (observando) return;
      observando = true;
      const { lista, consultadoEm } = await amostrarWindows();
      if (lista) reconhecer(lista, consultadoEm);
      observando = false;
    },
    async limpar(prazo) {
      const r = await guarda.limpar(prazo);
      if (r) return r;
      const ate = Date.now() + prazo;
      const lista = lerProcessos(await powershell(consultaWindows, prazo));
      if (!lista) return { naoConfirmados: true, vivos: [] };
      const filhos = reconhecer(lista, ate - prazo);
      if (!filhos.length) return { naoConfirmados: false, vivos: [] };
      const restante = ate - Date.now();
      if (restante <= 0) return { naoConfirmados: true, vivos: [] };
      const alvos = filhos.map((p) => "@{ pid = " + p.pid + "; data = '" + p.data + "' }").join(', ');
      const out = await powershell([
        'foreach ($alvo in @(' + alvos + ')) {',
        '  $processo = Get-CimInstance Win32_Process -Filter "ProcessId=$($alvo.pid)"',
        '  if (!$processo -or (Get-Date -Date $processo.CreationDate -Format o) -ne $alvo.data) { continue }',
        '  $instancia = Get-Process -Id $alvo.pid -ErrorAction SilentlyContinue',
        '  if (!$instancia) { continue }',
        '  try {',
        '    $null = $instancia.SafeHandle',
        '    $formato = "yyyy-MM-ddTHH:mm:ss.ffffff"',
        '    if ((Get-Date -Date $instancia.StartTime -Format $formato) -eq (Get-Date -Date $processo.CreationDate -Format $formato)) {',
        '      Stop-Process -InputObject $instancia -Force -ErrorAction SilentlyContinue',
        '    }',
        '  } catch {}',
        '  $processo = Get-CimInstance Win32_Process -Filter "ProcessId=$($alvo.pid)"',
        '  if ($processo -and (Get-Date -Date $processo.CreationDate -Format o) -eq $alvo.data) { $alvo.pid }',
        '}',
      ].join('\n'), restante);
      return { naoConfirmados: out === null, vivos: out === null ? [] : out.split(/\r?\n/).filter((s) => /^\d+$/.test(s)).map(Number) };
    },
  };
}
const TASKKILL = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'taskkill.exe');
function matarJa(ch, sincrono) {
  try {
    if (WIN) {
      if (!ch.pid || ch.exitCode !== null || ch.signalCode !== null) return;
      if (sincrono) cp.spawnSync(TASKKILL, ['/PID', String(ch.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore', timeout: 4000 });
      else matarArvore(ch);
    } else process.kill(-ch.pid, 'SIGKILL');
  } catch (_) { try { if (ch.exitCode === null && ch.signalCode === null) ch.kill('SIGKILL'); } catch (__) {} }
}

module.exports = { linhas, ambiente, candidatos, consultar, abrir, grupo, pastasDoPath, MAX_LINHA };
