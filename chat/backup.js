// Chat da aba IA: exportar e importar as conversas (formato myloot-chat/v1). Importar só acrescenta: nada daqui é trocado.
'use strict';
const path = require('path');
const { ehUuid, linha, bytes, falha, sha, chaveCaminho } = require('./util');
const { TIPOS, TERMINAL } = require('./store');

const FORMATO = 'myloot-chat/v1';
// os mesmos limites valem para exportar e importar: o que sai daqui sempre volta
const MAX_ARQUIVO = 200 * 1024 * 1024, MAX_CONVERSAS = 20000, MAX_PROJETOS = 5000;
// os pedaços de texto saem quando a versão final da mesma mensagem existe (o conteúdo é o mesmo)
function compactar(events) {
  const finais = new Set(events.filter((e) => e.type === 'message.final').map((e) => e.data.messageId));
  return events.filter((e) => e.type !== 'message.delta' || !finais.has(e.data.messageId));
}
// marca do conteúdo: chaves em ordem, para comparar a daqui com a do arquivo
const estavel = (v) => (Array.isArray(v) ? '[' + v.map(estavel).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + estavel(v[k])).join(',') + '}' : JSON.stringify(v));
const marca = (events) => sha(compactar(events).map((e) => estavel([e.seq, e.ts, e.type, e.runId || '', dadosPortateis(e)])).join('\n'));
const extrasDoParticipante = (p) => ({
  ...(p.speed === null || p.speed === 'fast' ? { speed: p.speed } : {}),
  ...(typeof p.ultracode === 'boolean' ? { ultracode: p.ultracode } : {}),
  ...(Array.isArray(p.extraDirs) && p.extraDirs.length <= 8 && p.extraDirs.every((dir) =>
    typeof dir === 'string' && dir.length <= 2000 && !dir.includes('\0') && (path.posix.isAbsolute(dir) || path.win32.isAbsolute(dir))) ? { extraDirs: p.extraDirs } : {}),
});

const conversaDe = (store, m) => ({
  meta: { id: m.id, projectId: m.projectId, cwd: m.cwd, title: m.title, state: m.state, createdAt: m.createdAt, updatedAt: m.updatedAt, revision: m.revision,
    // sem conta, sem perfil e sem nada de login: só o que serve para religar a conversa na mesma máquina
    participants: m.participants.map((p) => ({ id: p.id, label: p.label, provider: p.provider, workspaceProjectId: p.workspaceProjectId, cwd: p.cwd, nativeSessionId: p.nativeSessionId, nativeStarted: !!p.nativeStarted, modelId: p.modelId, effort: p.effort, modeId: p.modeId || p.effectiveModeId, inactive: !!p.inactive, ...extrasDoParticipante(p) })) },
  events: compactar(store.conversa(m.id).events).map((e) => {
    const data = dadosPortateis(e);
    return data === e.data ? e : { ...e, data };
  }),
});
// cadastro da pasta ilegível não deixa a conversa de fora: vai o caminho que a própria conversa guarda
const projetoDe = (store, id, m) => { const p = store.projetos.get(id) || { id, name: path.basename(m.cwd) || m.cwd, cwd: m.cwd, createdAt: m.createdAt }; return { id: p.id, name: p.name, cwd: p.cwd, createdAt: p.createdAt, archivedAt: p.archivedAt || null }; };
const envelope = (versao, projs, convs, k, de, quando) => '{"format":' + JSON.stringify(FORMATO) + ',"exportedAt":' + JSON.stringify(quando) + ',"app":' + JSON.stringify(versao || '') + ',"part":' + k + ',"parts":' + de + ',"projects":[' + projs.join(',') + '],"conversations":[' + convs.join(',') + ']}';
// separa as conversas em arquivos que a importação aceita. O que não voltaria (grande demais ou inválido) fica em "fora", com o nome, e nunca sai escondido
function planejar(store, versao, limite) {
  const base = bytes(envelope(versao, [], [], 99999, 99999, new Date().toISOString())), partes = [], fora = [], usados = new Set();
  let at = null, total = 0;
  const abre = () => { at = { convs: [], projs: new Set(), bytes: base }; partes.push(at); };
  const por = (cid, pid, tamC, tamP) => {
    const extra = () => (cid ? tamC + 1 : 0) + (at.projs.has(pid) ? 0 : tamP + 1);
    if (at.bytes + extra() > limite || at.convs.length >= MAX_CONVERSAS || at.projs.size >= MAX_PROJETOS) abre();
    at.bytes += extra(); if (cid) at.convs.push(cid); at.projs.add(pid); usados.add(pid);
  };
  abre();
  for (const m of [...store.metas.values()].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    total++;
    const c = conversaDe(store, m), p = projetoDe(store, m.projectId, m), tamC = bytes(JSON.stringify(c)), tamP = bytes(JSON.stringify(p));
    if (!validar(c) || !limparProjeto(p)) fora.push({ title: m.title, reason: 'invalid' });
    else if (base + tamC + tamP + 2 > limite) fora.push({ title: m.title, reason: 'too_large', bytes: tamC });
    else por(m.id, m.projectId, tamC, tamP);
  }
  for (const p of store.projetos.values()) { if (usados.has(p.id)) continue; const o = projetoDe(store, p.id), t = bytes(JSON.stringify(o)); if (limparProjeto(o) && base + t + 1 <= limite) por(null, p.id, 0, t); }
  return { partes, fora, total };
}
function exportar(store, versao, parte, k, de) {
  const convs = [], projs = new Map();
  for (const id of parte.projs) { const p = store.projetos.get(id); if (p) projs.set(id, JSON.stringify(projetoDe(store, id))); }
  for (const id of parte.convs) {
    const m = store.metas.get(id), c = m && conversaDe(store, m);
    if (!c || !validar(c)) return null;
    if (!projs.has(m.projectId)) projs.set(m.projectId, JSON.stringify(projetoDe(store, m.projectId, m)));
    convs.push(JSON.stringify(c));
  }
  return envelope(versao, [...projs.values()], convs, k, de, new Date().toISOString());
}

const data = (v) => (typeof v === 'string' && v.length < 40 && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : new Date(0).toISOString());
const txt = (v, n) => (typeof v === 'string' && v.length <= n ? v : null);
function limparProjeto(p) {
  if (!p || !ehUuid(p.id) || !txt(p.cwd, 2000)) return null;
  return { id: p.id, name: linha(p.name, 80) || 'Pasta', cwd: p.cwd, createdAt: data(p.createdAt), archivedAt: p.archivedAt ? data(p.archivedAt) : null, revision: 1, trustedAt: null };
}
function limparParticipante(x) {
  if (!x || !ehUuid(x.id) || !/^[a-z]{2,20}$/.test(x.provider || '') || !ehUuid(x.workspaceProjectId) || !txt(x.cwd, 2000)) return null;
  const nativeOk = x.provider === 'claude' ? ehUuid(x.nativeSessionId) : x.nativeSessionId == null ? !x.nativeStarted :
    typeof x.nativeSessionId === 'string' && /^[A-Za-z0-9][\w.:-]{0,199}$/.test(x.nativeSessionId);
  if (!nativeOk) return null;
  const op = (v, re) => (typeof v === 'string' && re.test(v) ? v : null);
  const safeOption = /^[^\p{C}\p{Zl}\p{Zp}]{1,200}$/u;
  // Um backup antigo pode não registrar o padrão que a ferramenta usava.
  const mode = op(x.modeId, safeOption) || (x.provider === 'codex' ? 'read-only' : 'plan');
  return { id: x.id, label: linha(x.label, 60) || 'IA', provider: x.provider, profileId: null, workspaceProjectId: x.workspaceProjectId, cwd: x.cwd, nativeSessionId: x.nativeSessionId, nativeStarted: !!x.nativeStarted,
    modelId: op(x.modelId, safeOption), effort: op(x.effort, safeOption), modeId: mode, needsModeConfirmation: !!mode, inactive: !!x.inactive, accountRef: null, ...extrasDoParticipante(x) };
}
function dadosPortateis(e) {
  if (e.type !== 'message.user' || !('attachments' in e.data)) return e.data;
  const { attachments, ...dados } = e.data;
  if (Array.isArray(attachments) && attachments.length <= 20) {
    dados.attachments = attachments.filter((a) => a && ehUuid(a.id) && txt(a.name, 200) && Number.isSafeInteger(a.size) &&
      a.size >= 0 && a.size <= 100 * 1024 * 1024 && txt(a.type, 100)).map(({ id, name, size, type }) => ({ id, name, size, type }));
  }
  return dados;
}
function limparEventos(L, id) {
  if (!Array.isArray(L) || L.length > 500000) return null;
  const out = []; let seq = 0;
  for (const e of L) {
    if (!e || !Number.isSafeInteger(e.seq) || e.seq <= seq || !TIPOS.has(e.type) || !e.data || typeof e.data !== 'object' || Array.isArray(e.data)) return null;
    for (const k of ['messageId', 'itemId', 'approvalId']) if (e.data[k] != null && !ehUuid(e.data[k])) return null;
    for (const k of ['text', 'delta', 'name', 'summary', 'status', 'title', 'description', 'message', 'code', 'reason', 'kind']) if (e.data[k] != null && typeof e.data[k] !== 'string') return null;
    if (e.runId != null && !ehUuid(e.runId) || e.participantId != null && !ehUuid(e.participantId)) return null;
    seq = e.seq;
    out.push(Object.assign({ v: 1, seq, ts: data(e.ts), sessionId: id }, e.runId ? { runId: e.runId } : {}, e.participantId ? { participantId: e.participantId } : {}, { type: e.type, data: dadosPortateis(e) }));
  }
  return out;
}
// turno que estava rodando quando o backup foi feito não continua em outra máquina: fecha como interrompido
function fecharAbertos(events, id) {
  const runs = new Map(), apr = new Map();
  for (const e of events) {
    if (e.type === 'message.user') for (const r of Array.isArray(e.data.runs) ? e.data.runs : []) if (r && ehUuid(r.id)) runs.set(r.id, r.participantId);
    if (e.type === 'run.state' && TERMINAL.has(e.data.status)) runs.delete(e.runId);
    if (e.type === 'approval.requested') apr.set(e.data.approvalId, e);
    if (e.type === 'approval.resolved') apr.delete(e.data.approvalId);
  }
  let seq = events.length ? events[events.length - 1].seq : 0;
  const ts = new Date().toISOString(), por = (runId, participantId, type, d) => events.push(Object.assign({ v: 1, seq: ++seq, ts, sessionId: id }, runId ? { runId } : {}, participantId ? { participantId } : {}, { type, data: d }));
  for (const [a, e] of apr) por(e.runId, e.participantId, 'approval.resolved', { approvalId: a, status: 'expired' });
  for (const [r, p] of runs) por(r, p, 'run.state', { status: 'interrupted', reason: 'O backup foi feito no meio da resposta.' });
  return events;
}

// a mesma conferência na saída e na entrada
function validar(c) {
  const m = c && c.meta, ev = m && ehUuid(m.id) ? limparEventos(c.events, m.id) : null;
  const parts = m && Array.isArray(m.participants) && m.participants.length && m.participants.length <= 20 ? m.participants.map(limparParticipante) : [null];
  return !ev || parts.includes(null) || !ehUuid(m.projectId) || !txt(m.cwd, 2000) ? null : { ev, parts };
}

// confere o arquivo inteiro e diz o que vai acontecer, sem gravar nada
function conferir(store, texto) {
  let j = null; try { j = JSON.parse(texto); } catch (_) {}
  if (!j || j.format !== FORMATO || !Array.isArray(j.projects) || !Array.isArray(j.conversations)) falha(400, 'invalid_backup', 'Esse arquivo não é um backup do chat do MyLoot.');
  if (j.conversations.length > MAX_CONVERSAS || j.projects.length > MAX_PROJETOS) falha(413, 'too_large', 'Esse backup é grande demais.');
  const r = { novas: [], iguais: 0, conflitos: [], invalidas: 0, projetos: [], faltando: [] };
  const projs = new Map(), vistos = new Set(), nativas = new Set();
  for (const p of j.projects) { const o = limparProjeto(p); if (o) projs.set(o.id, o); }
  const chave = (p) => JSON.stringify([p.provider, p.nativeSessionId, p.provider === 'claude' ? '' : chaveCaminho(p.cwd)]);
  for (const m of store.metas.values()) for (const p of m.participants) if (p.nativeSessionId) nativas.add(chave(p));
  for (const c of j.conversations) {
    const m = c && c.meta, lida = validar(c);
    if (!lida || vistos.has(m.id) || !(projs.has(m.projectId) || store.projetos.has(m.projectId))) { r.invalidas++; continue; }
    const { ev, parts } = lida;
    vistos.add(m.id);
    if (store.metas.has(m.id)) {
      const daqui = store.conversa(m.id).events;
      // a de cá pode ter continuado depois do backup: ela contém tudo o que o arquivo tem
      const ult = ev.length ? ev[ev.length - 1].seq : 0;
      if (marca(daqui.filter((e) => e.seq <= ult)) === marca(ev)) r.iguais++;
      else r.conflitos.push(linha(m.title, 80) || 'Conversa');
      continue;
    }
    if (parts.some((p) => p.nativeSessionId && nativas.has(chave(p)))) { r.conflitos.push(linha(m.title, 80) || 'Conversa'); continue; }
    for (const p of parts) if (p.nativeSessionId) nativas.add(chave(p));
    r.novas.push({ meta: { id: m.id, projectId: m.projectId, cwd: m.cwd, title: linha(m.title, 120) || 'Conversa importada', state: ['active', 'archived', 'trashed'].includes(m.state) ? m.state : 'archived', createdAt: data(m.createdAt), updatedAt: data(m.updatedAt), revision: 1, participants: parts, pendingRuns: [] }, events: fecharAbertos(ev, m.id) });
  }
  const usados = new Set(r.novas.flatMap((c) => [c.meta.projectId, ...c.meta.participants.map((p) => p.workspaceProjectId)])), daqui = new Set([...store.projetos.values()].map((p) => chaveCaminho(p.cwd)));
  for (const p of projs.values()) if (!store.projetos.has(p.id) && (usados.has(p.id) || !daqui.has(chaveCaminho(p.cwd)))) r.projetos.push(p); // pasta sem conversa também volta, se ainda não estiver cadastrada
  for (const p of r.projetos) if (!path.isAbsolute(p.cwd) || !existe(p.cwd)) r.faltando.push(p.cwd);
  return r;
}
const existe = (p) => { try { return require('fs').statSync(p).isDirectory(); } catch (_) { return false; } };
// acrescenta na ordem projeto → conversa; cada conversa entra inteira ou não entra, e repetir a importação não duplica
function aplicar(store, r) {
  for (const p of r.projetos) if (!store.projetos.has(p.id)) store.salvarProjeto(p);
  let n = 0;
  for (const c of r.novas) { if (store.metas.has(c.meta.id)) continue; store.importar(c.meta, c.events); n++; }
  return n;
}

module.exports = { planejar, exportar, MAX_ARQUIVO, conferir, aplicar, compactar, bytes, FORMATO };
