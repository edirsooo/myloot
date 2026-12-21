// Encerramento dos programas das IAs: a resposta termina na hora, e nada do que ela abriu continua rodando depois.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const cp = require('node:child_process'), fs = require('node:fs'), path = require('node:path');
const { BASE, PASTA, subir, tres, soltos, todos, fimDe, ate, espera, vivo, aoFim } = require('./apoio');

const soWindows = { skip: process.platform !== 'win32' && 'no Mac e no Linux o grupo do próprio sistema cuida disso' };
const ehPS = (exe) => /powershell\.exe$/i.test(exe);
// chat/process.js e chat/vigia.js recém-carregados, como num MyLoot que acabou de abrir
function carregar() {
  for (const f of ['process', 'vigia']) delete require.cache[require.resolve('../../chat/' + f)];
  return require('../../chat/process');
}
const abrir = (proc, codigo, mais) => proc.abrir({ file: process.execPath, pre: ['-e', codigo] }, [], { cwd: PASTA, env: process.env, aoLer() {}, aoErro() {}, ...mais });
function trocar(spawn, execFile) {
  const real = { spawn: cp.spawn, execFile: cp.execFile };
  Object.assign(cp, { spawn: (exe, ...r) => (ehPS(exe) ? spawn(real.spawn, exe, ...r) : real.spawn(exe, ...r)), execFile: (exe, ...r) => (ehPS(exe) ? execFile(real.execFile, exe, ...r) : real.execFile(exe, ...r)) });
  aoFim(() => Object.assign(cp, real));
}
const limpaSobra = (a) => aoFim(() => { for (const p of soltos(a)) if (vivo(p)) process.kill(p); });

test('durante a resposta a lista de processos do PC não é consultada nenhuma vez', soWindows, async () => {
  let consultas = 0, abertos = 0;
  trocar((real, ...r) => { abertos++; return real(...r); }, (real, ...r) => { consultas++; return real(...r); });
  const proc = carregar(), antes = Date.now(), outro = cp.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore', windowsHide: true });
  aoFim(() => outro.kill());
  assert.equal(await require('../../chat/vigia')(outro.pid, antes, Date.now()).vigiado, true); // já ligado, como no meio de uma conversa
  const p = abrir(proc, 'setTimeout(() => {}, 2500)');
  await p.rastrearDescendentes();
  assert.equal((await p.fim).codigo, 0); await p.livre;
  assert.deepEqual({ consultas, abertos }, { consultas: 0, abertos: 1 });
});

test('a resposta termina quando o programa fecha; a limpeza segue atrás e segura só a pasta', soWindows, async () => {
  const presas = []; // o pior caso: sem o vigia e com a consulta de reserva parada
  trocar(() => { throw new Error('bloqueado'); }, (real, exe, args, opts, cb) => { presas.push(cb); });
  const p = abrir(carregar(), 'process.stdin.resume()'); let livre = false; p.livre?.then(() => { livre = true; });
  await p.rastrearDescendentes(); p.fecharEntrada();
  assert.notEqual(await Promise.race([p.fim, espera(8000).then(() => 'presa')]), 'presa');
  assert.equal(livre, false);
  await ate(() => { for (const cb of presas.splice(0)) cb(null, '4,0,2026-01-01T00:00:00.0000000Z\n'); return livre; });
});

test('nas três IAs, o programa solto pela resposta fecha junto com ela', soWindows, async () => {
  const a = await subir({ rpc: true }); limpaSobra(a);
  const L = await tres(a, 'órfão');
  for (const x of L) assert.equal((await fimDe(a, x.s, x.run)).data.status, 'completed', x.ia);
  assert.equal(soltos(a).length, 3);
  await ate(() => !todos(a).some(vivo));
});

test('nas três IAs, Parar fecha o programa e o que ele deixou solto', soWindows, async () => {
  const a = await subir({ rpc: true }); limpaSobra(a);
  const L = await tres(a, 'órfão espera');
  await ate(() => soltos(a).length === 3);
  assert.equal(soltos(a).filter(vivo).length, 3);
  for (const x of L) await a.api('POST', '/sessions/' + x.s.id + '/cancel');
  for (const x of L) assert.match((await fimDe(a, x.s, x.run)).data.status, /cancelled|interrupted/, x.ia);
  await ate(() => !todos(a).some(vivo));
});

test('nas três IAs, fechar o MyLoot só termina com tudo fechado', soWindows, async () => {
  const a = await subir({ rpc: true }); limpaSobra(a);
  await tres(a, 'órfão espera');
  await ate(() => soltos(a).length === 3);
  assert.equal(soltos(a).filter(vivo).length, 3);
  assert.deepEqual(await a.fechar(1), { ok: true, vivos: [] });
  assert.deepEqual(todos(a).filter(vivo), []);
});

test('nas três IAs, a queda do MyLoot no meio da resposta não deixa nada rodando, nem o vigia', soWindows, async () => {
  const f = path.join(BASE, 'queda.test.js'), apoio = JSON.stringify(path.join(__dirname, 'apoio.js'));
  fs.writeFileSync(f, `const cp = require('child_process'), spawn = cp.spawn; let vigia = 0;
cp.spawn = (exe, ...r) => { const c = spawn(exe, ...r); if (/powershell\\.exe$/i.test(exe)) vigia = c.pid; return c; };
const { test } = require('node:test'), A = require(${apoio});
test('x', async () => { const a = await A.subir({ rpc: true }); await A.tres(a, 'órfão espera'); await A.ate(() => A.soltos(a).length === 3); console.log('PIDS ' + [vigia, ...A.todos(a).filter(A.vivo)].join(',')); await A.espera(60000); });`);
  const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
  const ch = cp.spawn(process.execPath, ['--test-reporter=tap', f], { env, windowsHide: true }); let out = '', pids = [];
  ch.stdout.on('data', (c) => { out += c; }); ch.stderr.on('data', (c) => { out += c; });
  aoFim(() => { ch.kill('SIGKILL'); for (const p of pids) if (p && vivo(p)) process.kill(p); });
  pids = (await ate(() => out.match(/PIDS ([\d,]+)/), 60000))[1].split(',').map(Number);
  assert.equal(pids.filter(vivo).length, 7, out); // o vigia, as três IAs e os três soltos
  ch.kill('SIGKILL');
  await ate(() => !pids.some(vivo), 10000);
});

test('programa com janela aberto a pedido da pessoa continua aberto; o que está escondido fecha', soWindows, async () => {
  const saida = path.join(BASE, 'janela.txt'), ps1 = path.join(BASE, 'janela.ps1');
  // janela de verdade, mas fora da área visível: não aparece para quem está usando o PC
  fs.writeFileSync(ps1, `param([string]$Saida)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$f = New-Object Windows.Forms.Form
$f.FormBorderStyle = 'None'; $f.StartPosition = 'Manual'; $f.ShowInTaskbar = $false
$f.Location = New-Object Drawing.Point -32000, -32000; $f.Size = New-Object Drawing.Size 60, 60
$f.Add_Shown({ [IO.File]::WriteAllText($Saida, "$PID") })
[Windows.Forms.Application]::Run($f)`);
  const codigo = `const cp = require('child_process'), [ps1, saida] = process.argv.slice(1);
cp.spawn('cmd.exe', ['/d', '/s', '/c', 'start "" powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + ps1 + '" -Saida "' + saida + '"'], { windowsVerbatimArguments: true, windowsHide: true, stdio: 'ignore' });
const n = cp.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore', detached: true, windowsHide: true }); n.unref();
console.log(JSON.stringify({ pid: n.pid })); process.stdin.resume();`;
  let escondido = 0, janela = 0;
  aoFim(() => { for (const p of [escondido, janela]) if (p && vivo(p)) process.kill(p); });
  const proc = require('../../chat/process'), p = proc.abrir({ file: process.execPath, pre: ['-e', codigo, ps1, saida] }, [], { cwd: PASTA, env: process.env, aoLer: (o) => { escondido = o.pid; }, aoErro() {} });
  await p.rastrearDescendentes();
  janela = Number(await ate(() => { try { return fs.readFileSync(saida, 'utf8'); } catch (_) { return ''; } }));
  assert.deepEqual([escondido, janela].map(vivo), [true, true]);
  p.fecharEntrada();
  const r = await p.livre;
  assert.deepEqual([r.descendentesNaoConfirmados, r.descendentesVivos], [false, []]);
  await ate(() => !vivo(escondido), 5000);
  assert.equal(vivo(janela), true);
});
