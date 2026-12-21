'use strict';
const proc = require('../process');
const { ChatError, sha, linha, novoId, visivel } = require('../util');

const nativeId = (id) => typeof id === 'string' && /^[A-Za-z0-9][\w.:-]{0,199}$/.test(id);
const optionId = (id) => typeof id === 'string' && id.length > 0 && id.length <= 200 && !/[\p{C}\p{Zl}\p{Zp}]/u.test(id);
const erro = (code, message, status = 422) => new ChatError(status, code, message, status >= 500);
const aviso = (e) => ({ status: 'failed', error: e instanceof ChatError ? e : erro('provider_error', 'A ferramenta encerrou a resposta.', 502) });

function installation({ pathCompleto, candidatos, neutra, nome, pacote, versionPattern, env }) {
  const dono = proc.grupo();
  let cached, at = 0, pending;
  async function scan() {
    const list = candidatos ? candidatos(nome) : proc.candidatos(nome, pacote, pathCompleto());
    for (const exe of list) {
      const r = await proc.consultar(exe, ['--version'], { env: env(), cwd: neutra(), dono });
      const version = (r.out + '\n' + r.err).match(versionPattern)?.[1];
      if (r.codigo === 0 && version) return { exe, version, installationId: sha(exe.installationKey || JSON.stringify(exe)).slice(0, 16), status: 'unknown' };
    }
    return { exe: null, version: '', installationId: '', status: list.length ? 'broken' : 'missing' };
  }
  function discover(refresh) {
    if (!refresh && cached && Date.now() - at < 45000) return Promise.resolve(cached);
    if (!pending) pending = scan().then((r) => { cached = r; at = Date.now(); return r; }).finally(() => { pending = null; });
    return pending;
  }
  async function requireInstallation() {
    const i = await discover();
    if (!i.exe) throw erro('cli_missing', 'A ferramenta não está disponível neste computador.', 503);
    return i;
  }
  return { dono, discover, requireInstallation, fechar: dono.fechar, matarJa: dono.matarJa };
}

async function closeRpc(rpc, grace = 1500) {
  rpc.process.fecharEntrada();
  const timer = setTimeout(() => rpc.process.matar().catch(() => {}), grace);
  timer.unref();
  try { await rpc.process.fim; } finally { clearTimeout(timer); }
}

function approvals(rpc, on) {
  const pending = new Map();
  const unsupported = (id) => rpc.send({ id, error: { code: -32601, message: 'Unsupported request' } });
  function ask(request, { label, detail, complete, allow, deny, replace = false }) {
    const previous = pending.get(request.id);
    if (previous && !replace) return;
    if (!deny) return unsupported(request.id);
    const approvalId = novoId();
    // Render the complete operation as JSON. Escape characters the browser might hide.
    const raw = JSON.stringify(detail, null, 2);
    const secret = /\b(?:sk-[\w-]{8,}|Bearer\s+[\w.-]{12,}|eyJ[\w-]{10,}\.[\w.-]+)\b/gi;
    const redacted = raw?.replace(secret, '(credencial oculta)');
    const wire = redacted && visivel(redacted);
    const canAllow = !!(allow && complete && raw === redacted && wire && wire.length <= 120000);
    if (previous && previous.label === label && previous.raw === raw && !!previous.allow === canAllow) return;
    if (previous) gone(request.id);
    pending.set(request.id, { approvalId, label, raw, allow: canAllow ? allow : null, deny });
    const decisions = canAllow ? [{ id: 'allow', label: 'Permitir uma vez' }] : [];
    decisions.push({ id: 'deny', label: 'Negar' });
    const description = wire?.slice(0, canAllow ? 120000 : 20000) || '';
    on.approval({ approvalId, kind: 'permission', title: label, description, chars: wire?.length || 0, reviewable: canAllow, options: decisions });
  }
  function decide(id, { decisionId }) {
    const found = [...pending].find(([, v]) => v.approvalId === id);
    if (!found) return false;
    const [native, p] = found;
    const result = decisionId === 'allow' ? p.allow : decisionId === 'deny' ? p.deny : null;
    if (!result) return false;
    pending.delete(native);
    return rpc.send({ id: native, result }) ? decisionId : 'expired';
  }
  function gone(id) {
    const p = pending.get(id);
    if (p) { pending.delete(id); on.approvalGone(p.approvalId); }
  }
  function expire() {
    for (const [id, p] of pending) {
      rpc.send({ id, result: p.deny });
      gone(id);
    }
  }
  return { ask, decide, gone, expire, unsupported, has: (id) => pending.has(id) };
}

function turn(rpc, ctx, { prompt, interrupt, closeSession, grace = 5000 }) {
  const apr = approvals(rpc, ctx.on);
  let done, ending, cancelling, resolve, started = false;
  const fim = new Promise((ok) => { resolve = ok; });
  function finish(outcome) {
    if (done) return;
    done = true;
    apr.expire();
    resolve(outcome);
  }
  function close() {
    if (!ending) ending = (async () => {
      try { if (closeSession && rpc.process.vivo()) await closeSession(); } catch (_) {}
      await closeRpc(rpc);
    })();
    return ending;
  }
  rpc.process.fim.then(() => finish({ status: 'interrupted', reason: 'A ferramenta fechou antes de confirmar o fim da resposta.' }));
  fim.then(close).catch(() => {});
  function cancel() {
    if (!cancelling) cancelling = (async () => {
      apr.expire();
      let timer;
      Promise.resolve().then(interrupt).catch(() => {});
      await Promise.race([fim, new Promise((ok) => { timer = setTimeout(ok, grace); timer.unref(); })]);
      clearTimeout(timer);
      if (!done) {
        const stopped = await rpc.process.matar();
        finish({ status: 'interrupted', reason: stopped ? 'A ferramenta foi fechada antes de confirmar o cancelamento.' : 'A ferramenta ainda não confirmou o encerramento.' });
      }
    })();
    return cancelling;
  }
  return {
    apr, finish, get cancelled() { return !!cancelling; }, get active() { return started && !done; },
    handle: {
      prompt(text) {
        if (started || done) return;
        started = true;
        Promise.resolve(rpc.process.rastrearDescendentes?.()).then(() => (cancelling ? finish({ status: 'cancelled' }) : prompt(text))).catch((e) => finish(aviso(e)));
      },
      fim, saida: rpc.process.livre, cancel, decide: apr.decide, matarJa: rpc.process.matarJa,
      async close() { if (started && !done) await cancel(); return close(); },
    },
  };
}

function messages(on) {
  const ids = new Map();
  const idFor = (id) => {
    if (!ids.has(id)) ids.set(id, novoId());
    return ids.get(id);
  };
  return {
    delta: (id, value) => { if (typeof value === 'string' && value) on.delta(idFor(id), value); },
    final: (id, value) => { if (typeof value === 'string') on.final(idFor(id), value); },
    tool: (id, name, ended) => on[ended ? 'toolEnd' : 'tool']({ itemId: idFor(id), name: linha(name, 80), status: ended ? 'done' : 'running' }),
  };
}

async function pages(request, method, params, key) {
  const items = [], seen = new Set();
  let cursor;
  do {
    const response = await request(method, { ...params, ...(cursor ? { cursor } : {}) });
    if (!Array.isArray(response?.[key])) throw erro('provider_protocol', 'A ferramenta respondeu em um formato incompatível.', 502);
    items.push(...response[key]);
    cursor = response.nextCursor;
    if (!cursor) return { items, complete: true };
    if (typeof cursor !== 'string' || cursor.length > 8192 || seen.has(cursor) || seen.size >= 50) return { items, complete: false };
    seen.add(cursor);
  } while (true);
}

module.exports = { nativeId, optionId, erro, installation, closeRpc, turn, messages, pages };
