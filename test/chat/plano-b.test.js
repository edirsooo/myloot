// Quando o vigia demora a ligar, ou o Windows não deixa ele existir (PowerShell restrito, Smart App Control): a resposta não pode dizer que a pasta
// está livre sem saber, e a próxima mensagem não começa por cima de um programa que ficou aberto.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const cp = require('node:child_process'), fs = require('node:fs'), path = require('node:path');
const { subir, tres, enviar, hist, soltos, todos, fimDe, ate, vivo, aoFim } = require('./apoio');

const soWindows = { skip: process.platform !== 'win32' && 'no Mac e no Linux o grupo do próprio sistema cuida disso' };
const real = { spawn: cp.spawn, execFile: cp.execFile }, ehPS = (exe) => /powershell\.exe$/i.test(exe);
const RESTRITO = "$ExecutionContext.SessionState.LanguageMode = 'ConstrainedLanguage'\n";
let antes = '', vigia = null, a = null, bloqueado = false;
const comecando = (args) => [...args.slice(0, -1), antes + args.at(-1)];
cp.spawn = (exe, args, ...r) => {
  if (!ehPS(exe)) return real.spawn(exe, args, ...r);
  if (bloqueado) throw new Error('bloqueado');
  return (vigia = real.spawn(exe, comecando(args), ...r));
};
// a lista é a de verdade, só com o que é deste teste: os que rodam ao mesmo tempo também deixam programa sem pai
const doTeste = (l) => !/^\d+,/.test(l) || [process.pid, ...todos(a)].includes(Number(l.split(',')[0]));
cp.execFile = (exe, args, opts, cb) => {
  if (!ehPS(exe)) return real.execFile(exe, args, opts, cb);
  if (bloqueado) return void setImmediate(cb, new Error('bloqueado'));
  return real.execFile(exe, comecando(args), opts, (err, out) => cb(err, out && out.split(/\r?\n/).filter(doTeste).join('\n')));
};
const limpaSobra = () => aoFim(() => { for (const p of soltos(a)) if (vivo(p)) process.kill(p); });
const manda = async (x, texto) => { const r = await enviar(a, x.s, texto); return r.s === 202 ? { run: r.j.runs[0].id } : { recusa: r.j.erro, status: r.s }; };
const conclui = async (x, r) => assert.equal((await fimDe(a, x.s, r.run)).data.status, 'completed', x.ia);
// a pasta só é solta depois da limpeza: sem nada em curso, a dúvida (se houver) já está anotada
const tudoSolto = async () => { await ate(() => a.chat.bloquearAtualizacao()); a.chat.liberarAtualizacao(); };

test('com o vigia demorando a ligar, a mensagem espera por ele e nada do que a resposta abre escapa', soWindows, async () => {
  antes = 'Start-Sleep -Seconds 4\n';
  a = await subir({ rpc: true }); limpaSobra();
  const L = await tres(a, 'órfão');
  for (const x of L) await conclui(x, x);
  assert.equal(soltos(a).length, 3);
  await ate(() => !todos(a).some(vivo));
  await tudoSolto();
  for (const x of L) { const r = await manda(x, 'oi'); assert.equal(r.recusa, undefined, x.ia); await conclui(x, r); }
  vigia.kill();
});

test('sem o vigia, programa que ficou aberto sem pai conhecido: a limpeza não confirma e a próxima mensagem não começa sem a pessoa saber', soWindows, async () => {
  antes = RESTRITO;
  a = await subir({ rpc: true }); limpaSobra();
  const [claude, codex, antigravity] = await tres(a, 'órfão'), naFila = await manda(antigravity, 'oi');
  for (const x of [claude, codex, antigravity]) await conclui(x, x);
  await tudoSolto();
  assert.equal(soltos(a).filter(vivo).length, 3);
  // já estava na fila: não começa, e a conversa diz por quê
  assert.equal((await fimDe(a, antigravity.s, naFila.run)).data.status, 'failed');
  const erro = (await hist(a, antigravity.s)).find((e) => e.type === 'run.error' && e.runId === naFila.run).data;
  assert.equal(erro.code, 'folder_in_use'); assert.match(erro.message, /node\.exe/);
  // escrita depois: é recusada antes de ser guardada, e o texto continua com a pessoa
  const r = await manda(claude, 'oi');
  assert.equal(r.status, 409); assert.equal(r.recusa.code, 'folder_in_use'); assert.match(r.recusa.message, /node\.exe/);
  assert.equal((await hist(a, claude.s)).filter((e) => e.type === 'message.user').length, 1);
  // o programa fechou nesse meio tempo: a mensagem começa normalmente
  const rpc = fs.readFileSync(path.join(a.falso, 'rpc-log.ndjson'), 'utf8').trim().split('\n').map(JSON.parse);
  process.kill(rpc.find((e) => e.event === 'neto' && e.agent === 'codex').pid);
  await conclui(codex, await manda(codex, 'oi'));
  // quem sabe e envia de novo continua
  await conclui(claude, await manda(claude, 'oi')); await conclui(antigravity, await manda(antigravity, 'oi'));
  await tudoSolto();
  assert.deepEqual(await a.fechar(), { ok: true, vivos: [], semVerificacao: true });
});

test('PC em que a consulta nunca funciona: o aviso aparece uma vez e o chat continua', soWindows, async () => {
  bloqueado = true;
  a = await subir({ rpc: true });
  const [claude] = await tres(a, 'oi');
  await conclui(claude, claude); await tudoSolto();
  const r = await manda(claude, 'segunda');
  assert.equal((await fimDe(a, claude.s, r.run)).data.status, 'failed');
  assert.match((await hist(a, claude.s)).find((e) => e.type === 'run.error').data.message, /^Não consegui conferir/);
  for (const texto of ['segunda', 'terceira', 'quarta']) { await conclui(claude, await manda(claude, texto)); await tudoSolto(); }
});
