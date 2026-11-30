'use strict';
const { abrir } = require('./process');
const { ChatError } = require('./util');

// The transport owns the child and correlates replies independently of notifications.
module.exports = function abrirRpc(exe, args, { jsonrpc, onMessage, prazo = 30000, signal, ...spawn }) {
  if (signal?.aborted) throw new ChatError(409, 'cancelled', 'A abertura foi cancelada.');
  let next = 0;
  const pending = new Map();
  let fatal = null;
  const stopped = () => new ChatError(503, 'provider_closed', 'A ferramenta encerrou a conexão.', true);
  function rejectAll(error) {
    for (const req of pending.values()) {
      clearTimeout(req.timer);
      req.reject(error);
    }
    pending.clear();
  }
  const process = abrir(exe, args, {
    ...spawn,
    aoLer(message) {
      if (message.method) return onMessage(message);
      const req = pending.get(message.id);
      if (!req) return;
      pending.delete(message.id);
      clearTimeout(req.timer);
      if (message.error) {
        const auth = message.error.code === -32000 && jsonrpc;
        req.reject(new ChatError(auth ? 503 : 502, auth ? 'login_required' : 'provider_rpc',
          auth ? 'Entre na sua conta pela ferramenta e tente de novo.' : 'A ferramenta recusou a operação.', true));
      }
      else req.resolve(message.result);
    },
    aoErro(error) { fatal = error; rejectAll(error); process.matar().catch(() => {}); },
  });
  const abort = () => process.matar().catch(() => {});
  signal?.addEventListener('abort', abort, { once: true });
  const keep = () => signal?.removeEventListener('abort', abort);
  process.fim.then(() => { keep(); rejectAll(stopped()); });
  const send = (message) => process.mandar(jsonrpc ? { jsonrpc: '2.0', ...message } : message);
  function request(method, params, timeout = prazo) {
    return new Promise((resolve, reject) => {
      if (fatal) return reject(fatal);
      const id = ++next;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new ChatError(504, 'provider_timeout', 'A ferramenta demorou para responder.', true));
      }, timeout);
      timer.unref();
      pending.set(id, { resolve, reject, timer });
      if (send({ id, method, params })) return;
      pending.delete(id);
      clearTimeout(timer);
      reject(stopped());
    });
  }
  return { process, request, send, keep };
};
