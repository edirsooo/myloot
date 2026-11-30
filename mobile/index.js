// Acesso pelo celular: segunda porta, separada da do computador e desligada por padrão.
// Celular → HTTPS do Tailscale Serve → 127.0.0.1:<porta remota> → só as rotas da lista abaixo.
// Esta porta não conhece o roteador do MyLoot nem o servidor de arquivos: o que não está na lista não existe aqui.
// Chegar por 127.0.0.1 não dá direito a nada: valem o endereço exato, a conta do Tailscale e o aparelho pareado.
'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const createStore = require('./store');
const createChat = require('./chat');
const createVideo = require('./video');
const createPedidos = require('./pedidos');
const { origemValida, contaValida, portaValida, apelidoValido, sha, NIVEIS, ITEM, VALIDADE } = createStore;

const CORPO = 8 * 1024, CORPO_PEDIDO = 64 * 1024, SSE_FILA = 64 * 1024;
const JANELA_PAR = 5 * 60e3, TENTATIVAS = 5, PAR_POR_HORA = 30;
const MAX_FLUXOS = 16, MAX_FLUXOS_APARELHO = 4;
const COOKIE = '__Host-myloot-mobile', COOKIE_PAR = '__Host-myloot-pair';
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const SEGURANCA = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store',
  'Cross-Origin-Resource-Policy': 'same-origin', 'Cross-Origin-Opener-Policy': 'same-origin', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};
// Os únicos arquivos que saem por esta porta. A 4D acrescenta nomes aqui; nada é servido por caminho.
const ATIVOS = {
  '/': ['mobile/index.html', 'text/html; charset=utf-8'],
  '/manifest.webmanifest': ['mobile/manifest.webmanifest', 'application/manifest+json; charset=utf-8'],
  '/sw.js': ['mobile/sw.js', 'text/javascript; charset=utf-8'],
  '/assets/celular.js': ['mobile/celular.js', 'text/javascript; charset=utf-8'],
  '/assets/celular.css': ['mobile/celular.css', 'text/css; charset=utf-8'],
  '/assets/icon-192.png': ['icon-192.png', 'image/png'],
  '/assets/icon-512.png': ['icon-512.png', 'image/png'],
  '/assets/jbmono-regular.ttf': ['fonts/JetBrainsMono-Regular.ttf', 'font/ttf'],
  '/assets/jbmono-bold.ttf': ['fonts/JetBrainsMono-Bold.ttf', 'font/ttf'],
};
class Erro extends Error { constructor(status, code, msg, extra) { super(msg); this.status = status; this.code = code; this.extra = extra; } }
const falha = (status, code, msg, extra) => { throw new Erro(status, code, msg, extra); };
const sumiu = () => falha(404, 'not_found', 'Este item não está disponível.');
const iguais = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const aleatorio = () => crypto.randomBytes(32).toString('base64url');

// balde de fichas: "por" pedidos a cada "ms", com lista limitada
function limitador(por, ms) {
  const M = new Map();
  return (chave) => {
    const agora = performance.now();
    if (M.size > 500) for (const [k, v] of M) if (agora - v.t > ms) M.delete(k);
    const b = M.get(chave) || { n: por, t: agora };
    b.n = Math.min(por, b.n + (agora - b.t) * por / ms); b.t = agora;
    M.set(chave, b);
    if (b.n < 1) return false;
    b.n--; return true;
  };
}

module.exports = function createMobile({ data, publico, chat, video, portaLocal, logger = () => {}, relogio = Date.now, limites = {} }) {
  const store = createStore(data, { logger, relogio });
  // autorização de agora, usada também depois que o pedido já saiu da porta remota (fila do chat, confirmação no computador)
  const podeMandar = (id, tipo, item) => { const a = store.aparelho(id); return !parado && store.estado.ligado && !store.falha && !!a && a.login === store.estado.conta && store.vale(a) && nivelDe(a, tipo, item) === 'pedir'; };
  const pedidos = createPedidos({ store, chat, video, falha, podeMandar, logger });
  const op = { falha, pedidos };
  const vChat = createChat({ ...op, chat }), vVideo = createVideo({ ...op, video });
  const tipos = { chat: vChat, video: vVideo };
  const segredo = crypto.randomBytes(32), tokenLocal = crypto.randomBytes(32).toString('hex');
  const L = { batida: 15000, servico: 1200, identidade: 900, aparelho: 600, quadros: 240, pedidos: 20, ...limites };
  const cota = { servico: limitador(L.servico, 60e3), identidade: limitador(L.identidade, 60e3), aparelho: limitador(L.aparelho, 60e3), quadros: limitador(L.quadros, 60e3), par: limitador(PAR_POR_HORA, 3600e3),
    pedAparelho: limitador(L.pedidos, 60e3), pedIdentidade: limitador(L.pedidos * 2, 60e3), pedServico: limitador(L.pedidos * 4, 60e3) };
  const cotaPedido = (ctx) => () => { if (!cota.pedServico('tudo') || !cota.pedIdentidade(ctx.login) || !cota.pedAparelho(ctx.aparelho.id)) falha(429, 'too_many', 'Muitos pedidos seguidos. Espere um pouco.'); };
  const abertas = new Map(); // aparelho -> Set de respostas em andamento { res, tipo, item, fluxo }
  let server = null, erroPorta = '', parado = false, pareamento = null, solicitacao = null, tentando = null, volta = 0;

  // ---------- pareamento ----------
  const codigoSha = (p, codigo) => crypto.createHmac('sha256', p.chave).update(codigo).digest();
  function limparVencidos() {
    const agora = relogio();
    if (pareamento && agora >= pareamento.ate) pareamento = null;
    if (solicitacao && agora >= solicitacao.ate) solicitacao = null;
  }
  function abrirPareamento() {
    const codigo = String(crypto.randomInt(1e8)).padStart(8, '0');
    const p = { chave: crypto.randomBytes(32), ate: relogio() + JANELA_PAR, restam: TENTATIVAS };
    p.verificador = codigoSha(p, codigo);
    pareamento = p; solicitacao = null; // janela nova invalida a anterior e o que estava esperando
    return { codigo, expiraEm: p.ate };
  }
  function pedirPareamento(ctx, b) {
    const apelido = apelidoValido(b.apelido);
    if (typeof b.codigo !== 'string' || !apelido) falha(400, 'invalid_body', 'Digite o código e um nome para o aparelho.');
    if (!cota.par('tudo')) falha(429, 'too_many', 'Muitas tentativas. Espere um pouco e abra um código novo no computador.');
    limparVencidos();
    const p = pareamento, recusa = () => falha(403, 'pair_invalid', 'Código inválido ou vencido. Confira no computador.');
    if (!p) return recusa();
    p.restam--; // conta antes de comparar: pedidos ao mesmo tempo não ganham tentativas
    const certo = /^\d{8}$/.test(b.codigo) && crypto.timingSafeEqual(codigoSha(p, b.codigo), p.verificador);
    if (!certo) { if (p.restam <= 0) pareamento = null; store.auditar('parear', 'recusado'); return recusa(); }
    pareamento = null; // consumido aqui, sem nenhuma espera entre conferir e consumir
    const token = aleatorio();
    solicitacao = { id: 'sp-' + crypto.randomBytes(8).toString('hex'), hash: sha(token), apelido, login: ctx.login, ate: relogio() + JANELA_PAR, estado: 'pendente', anterior: sessaoDe(ctx)?.id || null };
    if (!store.auditar('parear', 'pedido')) { solicitacao = null; falha(503, 'disk_error', 'O computador não conseguiu gravar. Tente de novo.'); }
    responde(ctx, 202, { estado: 'aguardando', apelido, expiraEm: solicitacao.ate }, { 'Set-Cookie': biscoito(COOKIE_PAR, token, JANELA_PAR / 1000) });
  }
  function concluirPareamento(ctx) {
    limparVencidos();
    const t = cookie(ctx.req, COOKIE_PAR), s = solicitacao;
    const fim = { 'Set-Cookie': biscoito(COOKIE_PAR, '', 0) };
    const dele = !!(s && t && iguais(sha(t), s.hash) && s.login === ctx.login);
    if (!dele || s.estado === 'recusada') { if (dele) solicitacao = null; return responde(ctx, 410, { erro: { code: 'pair_closed', message: 'Este pareamento terminou. Abra um código novo no computador.' } }, fim); }
    if (s.estado === 'pendente') return responde(ctx, 202, { estado: 'aguardando', apelido: s.apelido, expiraEm: s.ate });
    solicitacao = null; // troca única: a segunda chamada já não encontra nada
    const token = aleatorio();
    const a = store.novoAparelho({ hash: sha(token), apelido: s.apelido, login: s.login, substitui: s.anterior });
    if (s.anterior) {
      derrubar(s.anterior);
      // sem conseguir retirar os pedidos antigos, o aparelho novo não pode ficar registrado sem cookie
      try { pedidos.retirar((p) => p.aparelho === s.anterior); } catch (e) { try { store.tirarAparelhos((x) => x.id === a.id); } catch (_) {} throw e; }
    }
    store.auditar('parear', 'concluido', a.id);
    if (store.falha) { try { store.tirarAparelhos((x) => x.id === a.id); } catch (_) {} falha(503, 'disk_error', 'O computador não conseguiu gravar. Tente de novo.'); }
    responde(ctx, 200, { estado: 'pronto' }, { 'Set-Cookie': [biscoito(COOKIE, token, VALIDADE / 1000), fim['Set-Cookie']] });
  }

  // ---------- sessão ----------
  const biscoito = (nome, valor, seg) => nome + '=' + valor + '; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=' + seg;
  function cookie(req, nome) {
    const achados = String(req.headers.cookie || '').split(';').map((x) => x.trim()).filter((x) => x.startsWith(nome + '='));
    const v = achados.length === 1 ? achados[0].slice(nome.length + 1) : '';
    return TOKEN.test(v) ? v : null;
  }
  function sessaoDe(ctx) {
    const t = cookie(ctx.req, COOKIE), a = t && store.porToken(t);
    return a && a.login === ctx.login ? a : null;
  }
  const csrfDe = (a) => crypto.createHmac('sha256', segredo).update(a.id + '|' + a.hash).digest('base64url');
  // a sessão é conferida de novo a cada resposta e a cada pedaço enviado, não só na entrada
  const noAr = () => !!server && !parado && store.estado.ligado && !store.falha;
  function vale(ctx) {
    if (!noAr()) return false;
    if (!ctx.aparelho) return true;
    const a = store.aparelho(ctx.aparelho.id);
    return !!a && a.hash === ctx.aparelho.hash && a.login === store.estado.conta && store.vale(a) && (!ctx.item || nivelDe(a, ctx.tipo, ctx.item) !== null);
  }
  const nivelDe = (a, tipo, id) => (Object.hasOwn(a.itens[tipo], id) ? a.itens[tipo][id] : null);
  // minimo 'pedir' é o que as rotas de envio da 4C vão exigir
  function exige(ctx, tipo, id, minimo = 'ver') {
    const a = store.aparelho(ctx.aparelho.id), n = ITEM[tipo].test(id) && a ? nivelDe(a, tipo, id) : null;
    if (!n || (minimo === 'pedir' && n !== 'pedir')) sumiu();
    if (!tipos[tipo].existe(id)) sumiu();
    ctx.tipo = tipo; ctx.item = id;
    return n;
  }
  function derrubar(id, tipo, item) {
    for (const x of [...(abertas.get(id) || [])]) if (!tipo || (x.ctx.tipo === tipo && x.ctx.item === item)) x.res.destroy();
  }
  const derrubarTudo = () => { for (const id of [...abertas.keys()]) derrubar(id); };
  function revogar(id, decisao) {
    const s = solicitacao;
    if (s && s.anterior === id) solicitacao = null;
    try { store.tirarAparelhos((a) => a.id === id); }
    finally { derrubar(id); store.auditar('revogar', decisao, id); if (store.falha) derrubarTudo(); pedidos.retirar((p) => p.aparelho === id); } // retirar pode falhar: fica por último
  }

  // ---------- respostas ----------
  function responde(ctx, status, o, extra) {
    const { res } = ctx;
    if (res.headersSent || res.destroyed) return;
    if (ctx.aparelho && !vale(ctx)) return recusa(res, store.falha || !noAr() ? 503 : 401, store.falha || !noAr() ? 'unavailable' : 'session', 'A sessão deste aparelho terminou.');
    envia(res, status, Buffer.from(JSON.stringify(o)), 'application/json; charset=utf-8', extra);
  }
  function envia(res, status, b, mime, extra) {
    if (res.headersSent || res.destroyed) return;
    res.writeHead(status, { ...SEGURANCA, 'Content-Type': mime, 'Content-Length': b.length, ...extra });
    res.end(b);
  }
  const recusa = (res, status, code, message, extra) => envia(res, status, Buffer.from(JSON.stringify({ erro: { code, message, ...extra } })), 'application/json; charset=utf-8', status === 413 ? { Connection: 'close' } : undefined);
  // quadro em pedaços: revogar no meio interrompe a transferência
  function enviaBytes(ctx, buf, mime) {
    const { res } = ctx;
    res.writeHead(200, { ...SEGURANCA, 'Content-Type': mime, 'Content-Length': buf.length });
    let i = 0;
    const anda = () => {
      while (i < buf.length) {
        if (res.destroyed) return;
        if (!vale(ctx)) return res.destroy();
        const p = buf.subarray(i, i + 16384); i += p.length;
        if (!res.write(p)) { res.once('drain', anda); return; }
      }
      res.end();
    };
    anda();
  }
  function criarFluxo(ctx) {
    const { res } = ctx;
    let batida = null, vivo = false, parou = 0;
    const f = {
      abrir({ aoEscoar, aoBater, aoFechar }) {
        const total = [...abertas.values()].reduce((n, s) => n + [...s].filter((x) => x.fluxo).length, 0);
        const meus = [...(abertas.get(ctx.aparelho.id) || [])].filter((x) => x.fluxo).length;
        if (total >= MAX_FLUXOS || meus >= MAX_FLUXOS_APARELHO) falha(429, 'too_many_streams', 'Muitas telas abertas. Feche uma delas.');
        ctx.registro.fluxo = true; vivo = true;
        res.writeHead(200, { ...SEGURANCA, 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no' });
        res.flushHeaders(); res.write(': ok\n\n');
        res.on('drain', () => { parou = 0; if (f.aberto()) aoEscoar(); });
        res.on('close', () => { vivo = false; clearInterval(batida); aoFechar(); });
        res.on('error', () => {});
        batida = setInterval(() => {
          if (!f.aberto()) return;
          if (f.cheio()) { if (++parou >= 2) res.destroy(); return; } // cliente lento: cai só ele e volta pelo cursor
          res.write(': ping\n\n'); aoBater();
        }, L.batida);
        batida.unref();
      },
      // reautoriza sempre, inclusive ao acordar o computador
      aberto() { if (!vivo || res.destroyed) return false; if (vale(ctx)) return true; res.destroy(); return false; },
      cheio: () => res.writableNeedDrain || res.writableLength > SSE_FILA,
      enviar(tipo, dado, id) {
        if (!f.aberto()) return false;
        res.write('id: ' + id + '\nevent: ' + tipo + '\ndata: ' + JSON.stringify(dado) + '\n\n');
        return true;
      },
      fechar(motivo) { if (vivo && !res.destroyed) { vivo = false; res.end('event: fim\ndata: ' + JSON.stringify({ motivo }) + '\n\n'); } },
    };
    return f;
  }

  // ---------- porta remota ----------
  const umSo = (req, nome) => { let n = 0; for (let i = 0; i < req.rawHeaders.length; i += 2) if (req.rawHeaders[i].toLowerCase() === nome) n++; return n === 1 ? req.headers[nome] : null; };
  // de quem é o pedido e se ele veio mesmo pelo Serve desta rede
  function fronteira(req) {
    const fora = () => falha(403, 'forbidden', 'Acesso não permitido.');
    const h = req.headers, { origem, conta } = store.estado;
    if (!['127.0.0.1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) fora();
    if (!origem || !conta || umSo(req, 'host') !== new URL(origem).host) fora();
    const login = umSo(req, 'tailscale-user-login');
    if (typeof login !== 'string' || contaValida(login) !== conta) fora();
    if (h['tailscale-funnel-request'] !== undefined) fora(); // nunca pela internet aberta
    if (umSo(req, 'x-forwarded-proto') !== 'https') fora();  // o Serve marca; http puro não entra
    if (h.origin !== undefined && umSo(req, 'origin') !== origem) fora();
    return { login: conta, origem };
  }
  async function corpo(req, campos, max = CORPO) {
    const L = []; let n = 0;
    if (Number(req.headers['content-length']) > max) falha(413, 'too_large', 'Esse envio passa do limite permitido.');
    for await (const c of req) { n += c.length; if (n > max) falha(413, 'too_large', 'Esse envio passa do limite permitido.'); L.push(c); }
    let o; try { o = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(L))); } catch (_) { falha(400, 'invalid_body', 'O pedido veio com formato inválido.'); }
    if (!o || typeof o !== 'object' || Array.isArray(o) || Object.keys(o).some((k) => !campos.includes(k))) falha(400, 'invalid_body', 'O pedido veio com formato inválido.');
    return o;
  }
  // Lista fechada. "sessao: false" = antes de parear. "csrf" vale para toda mudança com sessão. ":id" é só o identificador do item.
  // Mandar pedido, cancelar e decidir exigem o nível "pedir" naquele item; ação reservada ao computador não tem rota.
  const ROTAS = [
    { m: 'POST', p: ['pair'], sessao: false, corpo: ['codigo', 'apelido'], f: pedirPareamento },
    { m: 'POST', p: ['pair', 'finish'], sessao: false, corpo: [], f: concluirPareamento },
    { m: 'GET', p: ['session'], f: (ctx) => { const a = ctx.aparelho; responde(ctx, 200, { apelido: a.apelido, criadoEm: a.criadoEm, expiraEm: a.expiraEm, itens: a.itens, csrf: csrfDe(a), recursos: { pedir: true } }); } },
    { m: 'POST', p: ['logout'], corpo: [], f: (ctx) => {
      const id = ctx.aparelho.id; ctx.registro.solto = true; abertas.get(id)?.delete(ctx.registro);
      ctx.aparelho = null; revogar(id, 'pelo-aparelho');
      responde(ctx, 200, { ok: true }, { 'Set-Cookie': biscoito(COOKIE, '', 0) });
    } },
    { m: 'GET', p: ['chat'], f: (ctx) => responde(ctx, 200, { itens: vChat.listar(ctx.aparelho.itens.chat) }) },
    { m: 'GET', p: ['chat', ':id'], f: (ctx) => { const n = exige(ctx, 'chat', ctx.id); responde(ctx, 200, vChat.detalhe(ctx.id, ctx, n)); } },
    { m: 'GET', p: ['chat', ':id', 'history'], q: ['after', 'before', 'limit'], f: (ctx) => { const n = exige(ctx, 'chat', ctx.id); responde(ctx, 200, vChat.historico(ctx.id, ctx.q, ctx, n)); } },
    { m: 'GET', p: ['chat', ':id', 'events'], q: ['after'], f: (ctx) => { const n = exige(ctx, 'chat', ctx.id); vChat.eventos(ctx.id, ctx.q, ctx.req, criarFluxo(ctx), ctx, n); } },
    { m: 'POST', p: ['chat', ':id', 'messages'], corpo: ['clientMessageId', 'text', 'participantIds'], max: CORPO_PEDIDO, f: (ctx, b) => { exige(ctx, 'chat', ctx.id, 'pedir'); responde(ctx, 202, { pedido: pedidos.mensagem(ctx, ctx.id, b, cotaPedido(ctx)) }); } },
    { m: 'POST', p: ['chat', ':id', 'runs', ':run', 'cancel'], corpo: [], f: (ctx) => { exige(ctx, 'chat', ctx.id, 'pedir'); responde(ctx, 202, { pedido: pedidos.cancelar(ctx, ctx.id, ctx.alvo.run) }); } },
    { m: 'POST', p: ['chat', ':id', 'approvals', ':apr'], corpo: ['decisionId', 'answers'], max: CORPO_PEDIDO, f: (ctx, b) => { exige(ctx, 'chat', ctx.id, 'pedir'); responde(ctx, 200, pedidos.decidir(ctx, ctx.id, ctx.alvo.apr, b)); } },
    { m: 'GET', p: ['video'], f: (ctx) => responde(ctx, 200, { itens: vVideo.listar(ctx.aparelho.itens.video) }) },
    { m: 'GET', p: ['video', ':id'], f: (ctx) => { const n = exige(ctx, 'video', ctx.id); responde(ctx, 200, vVideo.detalhe(ctx.id, ctx, n)); } },
    { m: 'GET', p: ['video', ':id', 'events'], f: (ctx) => { exige(ctx, 'video', ctx.id); vVideo.eventos(ctx.id, ctx.req, criarFluxo(ctx), ctx.aparelho.id); } },
    { m: 'POST', p: ['video', ':id', 'requests'], corpo: ['id', 'texto', 'rev', 'escopo', 't', 'tFim', 'confirmaRevisao'], max: CORPO_PEDIDO, f: (ctx, b) => { exige(ctx, 'video', ctx.id, 'pedir'); responde(ctx, 202, { pedido: pedidos.pedidoVideo(ctx, ctx.id, b, cotaPedido(ctx)) }); } },
    { m: 'GET', p: ['video', ':id', 'frame'], q: ['rev', 'v'], f: (ctx) => {
      exige(ctx, 'video', ctx.id);
      if (!cota.quadros(ctx.aparelho.id)) falha(429, 'too_many', 'Muitos quadros pedidos. Espere um pouco.');
      const q = vVideo.bytesDoQuadro(ctx.id, ctx.q);
      enviaBytes(ctx, q.buf, q.mime);
    } },
  ];
  // endereço exato: sem %, sem barra dobrada, sem campo repetido ou fora da lista
  function achaRota(req) {
    const m = /^(\/[A-Za-z0-9._/-]*)(?:\?([A-Za-z0-9=&_-]{0,200}))?$/.exec(req.url || '');
    if (!m) return null;
    const [, caminho, busca = ''] = m, q = new URLSearchParams(busca);
    if (Object.hasOwn(ATIVOS, caminho)) return req.method === 'GET' && !busca ? { ativo: ATIVOS[caminho] } : null;
    if (!caminho.startsWith('/api/mobile/')) return null;
    const partes = caminho.slice('/api/mobile/'.length).split('/');
    for (const r of ROTAS) {
      if (r.m !== req.method || r.p.length !== partes.length || !r.p.every((x, i) => x[0] === ':' || x === partes[i])) continue;
      const k = [...q.keys()];
      if (k.some((x) => !(r.q || []).includes(x)) || new Set(k).size !== k.length) return null;
      const alvo = Object.fromEntries(r.p.map((x, i) => [x, partes[i]]).filter(([x]) => x[0] === ':').map(([x, v]) => [x.slice(1), v]));
      return { rota: r, id: alvo.id || null, alvo, q };
    }
    return null;
  }
  async function remoto(req, res) {
    const ctx = { req, res };
    try {
      if (!noAr()) falha(503, 'unavailable', 'O acesso pelo celular está indisponível. Confira no computador.');
      Object.assign(ctx, fronteira(req));
      if (!cota.servico('tudo') || !cota.identidade(ctx.login)) falha(429, 'too_many', 'Muitos pedidos. Espere um pouco.');
      const r = achaRota(req) || sumiu();
      if (r.ativo) {
        let b; try { b = fs.readFileSync(path.join(publico, r.ativo[0])); } catch (_) { sumiu(); }
        return envia(res, 200, b, r.ativo[1]);
      }
      const h = req.headers;
      if (h['sec-fetch-site'] !== undefined && h['sec-fetch-site'] !== 'same-origin') falha(403, 'forbidden', 'Acesso não permitido.');
      if (req.method === 'POST') {
        if (umSo(req, 'origin') !== ctx.origem) falha(403, 'forbidden', 'Acesso não permitido.');
        if (umSo(req, 'x-myloot-mobile') !== '1') falha(403, 'forbidden', 'Acesso não permitido.');
        if (!/^application\/json(\s*;\s*charset=utf-8)?$/i.test(h['content-type'] || '') || (h['content-encoding'] && h['content-encoding'] !== 'identity')) falha(400, 'invalid_body', 'Mande JSON.');
      } else if (h['content-length'] > 0 || h['transfer-encoding']) falha(400, 'invalid_body', 'Pedido inválido.');
      const comSessao = r.rota.sessao !== false;
      if (comSessao) {
        ctx.aparelho = sessaoDe(ctx) || falha(401, 'session', 'Este aparelho não está pareado.');
        if (!cota.aparelho(ctx.aparelho.id)) falha(429, 'too_many', 'Muitos pedidos. Espere um pouco.');
        if (req.method === 'POST' && !iguais(String(umSo(req, 'x-myloot-csrf') || ''), csrfDe(ctx.aparelho))) falha(403, 'csrf', 'Recarregue a tela e tente de novo.');
        const id = ctx.aparelho.id, reg = ctx.registro = { ctx, res, fluxo: false };
        if (!abertas.has(id)) abertas.set(id, new Set());
        abertas.get(id).add(reg);
        res.on('close', () => { const S = abertas.get(id); if (S) { S.delete(reg); if (!S.size) abertas.delete(id); } });
        store.usou(ctx.aparelho);
      }
      Object.assign(ctx, { id: r.id, alvo: r.alvo, q: r.q });
      const b = req.method === 'POST' ? await corpo(req, r.rota.corpo, r.rota.max) : null;
      // enquanto o corpo chegava, o aparelho pode ter sido revogado ou o acesso desligado
      if (!noAr()) falha(503, 'unavailable', 'O acesso pelo celular está indisponível. Confira no computador.');
      if (comSessao && !vale(ctx)) falha(401, 'session', 'Este aparelho não está pareado.');
      r.rota.f(ctx, b);
    } catch (e) {
      const conhecido = e instanceof Erro || (Number.isInteger(e.status) && e.code === 'disk_error') || e.code === 'too_many';
      if (!conhecido && !e.status) logger('celular: ' + (e.stack || e.message)); // erro inesperado: o motivo fica só no PC
      if (store.falha) derrubarTudo();
      if (res.headersSent) return res.destroy();
      if (!req.complete) req.resume();
      if (conhecido) recusa(res, e.status, e.code, e.message, e instanceof Erro ? e.extra : undefined);
      else recusa(res, e.status === 503 ? 503 : 500, 'internal', 'O computador não conseguiu responder agora.');
    }
  }
  function criarServidor() {
    const s = http.createServer({ maxHeaderSize: 16 * 1024, requestTimeout: 15000, headersTimeout: 10000, keepAliveTimeout: 5000, connectionsCheckingInterval: 5000 }, remoto);
    s.maxConnections = 64; s.maxRequestsPerSocket = 1000;
    for (const ev of ['upgrade', 'connect']) s.on(ev, (_, socket) => socket.destroy());
    for (const ev of ['checkContinue', 'checkExpectation']) s.on(ev, (_, res) => recusa(res, 417, 'forbidden', 'Pedido inválido.'));
    s.on('clientError', (_, socket) => socket.destroy());
    return s;
  }
  function escutar(porta) {
    return new Promise((ok, no) => {
      const s = criarServidor();
      s.once('error', no);
      s.listen({ port: porta, host: '127.0.0.1', exclusive: true }, () => {
        s.off('error', no);
        s.on('error', (e) => logger('celular: porta: ' + e.message));
        ok(s);
      });
    });
  }
  function fecharPorta() {
    volta++;
    clearTimeout(tentando); tentando = null;
    pareamento = null; solicitacao = null;
    const s = server; server = null;
    derrubarTudo();
    if (!s) return Promise.resolve();
    return new Promise((ok) => { s.close(() => ok()); s.closeAllConnections(); });
  }
  // ao abrir o MyLoot: a porta pode estar ocupada pela cópia que está fechando, então insiste
  async function iniciar(n = 0) {
    if (parado || !store.estado.ligado || server) return;
    const v = volta;
    try {
      const s = await escutar(store.estado.porta);
      if (parado || v !== volta || !store.estado.ligado || server) { s.close(); return; }
      server = s; erroPorta = '';
    } catch (e) {
      if (v !== volta) return;
      erroPorta = e.code === 'EADDRINUSE' ? 'A porta ' + store.estado.porta + ' já está em uso por outro programa.' : 'Não consegui abrir a porta do celular (' + e.code + ').';
      if (!n) logger('celular: ' + erroPorta);
      tentando = setTimeout(() => iniciar(n + 1), n < 20 ? 500 : 30000); tentando.unref();
    }
  }
  function parar() { parado = true; clearInterval(vigia); return fecharPorta(); }
  // sem conseguir gravar, nada remoto funciona; tenta de novo sozinho
  const vigia = setInterval(() => { limparVencidos(); if (store.falha) { derrubarTudo(); store.regravar(); } }, limites.vigia || 15000);
  vigia.unref();

  // ---------- controles no computador (porta local) ----------
  const ENCAMINHADO = ['forwarded', 'x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'x-real-ip', 'via', 'cf-connecting-ip', 'true-client-ip', 'tailscale-user-login', 'tailscale-funnel-request'];
  function guardaLocal(req) {
    const s = req.socket, h = req.headers, host = '127.0.0.1:' + s.localPort, origem = 'http://' + host;
    const fora = () => falha(403, 'forbidden', 'Abra o MyLoot por ' + origem + ' para usar esta parte.');
    if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(s.remoteAddress) || ENCAMINHADO.some((k) => h[k] !== undefined)) fora();
    if (h.host !== host || (h.origin !== undefined && h.origin !== origem)) fora();
    if (h['sec-fetch-site'] !== undefined && h['sec-fetch-site'] !== 'same-origin') fora();
    if (h['x-myloot-celular'] !== '1' || !['GET', 'POST'].includes(req.method)) fora();
    if (req.method === 'POST') {
      if (h.origin !== origem || !iguais(String(h['x-myloot-celular-token'] || ''), tokenLocal)) fora();
      if (!/^application\/json(\s*;\s*charset=utf-8)?$/i.test(h['content-type'] || '')) falha(400, 'invalid_body', 'Mande JSON.');
    }
  }
  function pendencias() { try { return store.estado.ligado ? pedidos.aguardando() : []; } catch (e) { logger('celular: pedidos: ' + e.message); return []; } }
  function situacao() {
    limparVencidos();
    const espera = pendencias();
    const e = store.estado, agora = relogio(), porta = e.origem ? new URL(e.origem).port || '443' : '443';
    return { token: tokenLocal, ligado: e.ligado, noAr: noAr(), erro: store.falha || (e.ligado && parado ? 'Feche o MyLoot e abra de novo para o acesso pelo celular voltar.' : '') || erroPorta || store.aviso || '', naoGravado: store.sujo, conta: e.conta, origem: e.origem, porta: e.porta, portaLocal,
      comando: 'tailscale serve --bg --https=' + porta + ' http://127.0.0.1:' + e.porta, comandoDesligar: 'tailscale serve --https=' + porta + ' off',
      pareamento: pareamento ? { expiraEm: pareamento.ate, restam: pareamento.restam } : null,
      solicitacao: solicitacao ? { id: solicitacao.id, apelido: solicitacao.apelido, estado: solicitacao.estado, expiraEm: solicitacao.ate } : null,
      pedidos: espera,
      aparelhos: e.aparelhos.filter((a) => store.vale(a, agora)).map((a) => ({ id: a.id, apelido: a.apelido, criadoEm: a.criadoEm, usoEm: a.usoEm, expiraEm: a.expiraEm, itens: a.itens,
        conectado: [...(abertas.get(a.id) || [])].some((x) => x.fluxo) })) };
  }
  const exigeLigado = () => { if (!noAr()) falha(409, 'off', store.falha || erroPorta || 'Ligue o acesso pelo celular primeiro.'); };
  async function desligar() {
    const p = fecharPorta();
    erroPorta = '';
    try { store.mudar((e) => { e.ligado = false; e.aparelhos = []; }, true); }
    finally { store.auditar('desligar', 'ok'); try { pedidos.retirar(() => true); } finally { await p; } }
  }
  let mudando = Promise.resolve(); // ligar, desligar e configurar: um de cada vez
  const emFila = (fn) => (mudando = mudando.catch(() => {}).then(fn));
  const ACOES = {
    configurar: [['conta', 'origem', 'porta'], (b) => emFila(async () => {
      const conta = contaValida(b.conta), origem = origemValida(b.origem);
      if (!conta) falha(400, 'invalid_body', 'Escreva a conta do Tailscale como ela aparece no painel (por exemplo, o e-mail).');
      if (!origem) falha(400, 'invalid_body', 'Cole o endereço completo que o Tailscale mostrou: https://… terminando em .ts.net.');
      if (!portaValida(b.porta) || b.porta === portaLocal) falha(400, 'invalid_body', 'Escolha uma porta entre 1024 e 65535, diferente da porta ' + portaLocal + ' do MyLoot.');
      const e = store.estado;
      if (e.conta === conta && e.origem === origem && e.porta === b.porta) return;
      // outra conta, endereço ou porta é outro acesso: desliga e os aparelhos precisam parear de novo
      if (e.ligado) await desligar();
      store.mudar((x) => { Object.assign(x, { conta, origem, porta: b.porta, ligado: false, aparelhos: [] }); });
      pedidos.retirar(() => true);
      store.auditar('configurar', 'ok');
    })],
    ligar: [[], () => emFila(async () => {
      const e = store.estado;
      if (!e.conta || !e.origem) falha(409, 'not_configured', 'Preencha a conta e o endereço antes de ligar.');
      if (parado) falha(503, 'closing', 'O MyLoot está fechando.');
      if (e.ligado) { store.regravar(); if (!server) { volta++; clearTimeout(tentando); await iniciar(1); } return; }
      let s;
      try { s = await escutar(e.porta); }
      catch (x) { falha(409, 'port', x.code === 'EADDRINUSE' ? 'A porta ' + e.porta + ' já está em uso por outro programa. Escolha outra.' : 'Não consegui abrir a porta ' + e.porta + '.'); }
      try { if (parado) falha(503, 'closing', 'O MyLoot está fechando.'); store.mudar((x) => { x.ligado = true; x.aparelhos = []; }); } catch (x) { s.close(); s.closeAllConnections(); throw x; }
      server = s; erroPorta = '';
      store.auditar('ligar', 'ok');
    })],
    desligar: [[], () => emFila(desligar)],
    parear: [[], () => { exigeLigado(); const p = abrirPareamento(); store.auditar('parear', 'aberto'); return p; }],
    'cancelar-pareamento': [[], () => { pareamento = null; solicitacao = null; store.auditar('parear', 'cancelado'); }],
    confirmar: [['id'], (b) => { exigeLigado(); limparVencidos(); if (!solicitacao || solicitacao.id !== b.id || solicitacao.estado !== 'pendente') falha(409, 'pair_closed', 'Este pareamento terminou. Abra um código novo.'); if (!store.auditar('parear', 'confirmado')) falha(503, 'disk_error', store.falha); solicitacao.estado = 'confirmada'; }],
    recusar: [['id'], (b) => { if (solicitacao && solicitacao.id === b.id) { solicitacao.estado = 'recusada'; store.auditar('parear', 'negado'); } }],
    'pedido-confirmar': [['id', 'marca'], (b) => { exigeLigado(); pedidos.confirmar(b.id, b.marca); }],
    'pedido-recusar': [['id'], (b) => pedidos.recusar(b.id)],
    revogar: [['aparelho'], (b) => { if (!store.aparelho(b.aparelho)) falha(404, 'not_found', 'Este aparelho já foi retirado.'); revogar(b.aparelho, 'pelo-computador'); }],
    permissao: [['aparelho', 'tipo', 'id', 'nivel'], (b) => {
      if (!['chat', 'video'].includes(b.tipo) || typeof b.id !== 'string' || !ITEM[b.tipo].test(b.id) || !(b.nivel === null || NIVEIS.includes(b.nivel))) falha(400, 'invalid_body', 'Permissão inválida.');
      const a = store.aparelho(b.aparelho) || falha(404, 'not_found', 'Este aparelho já foi retirado.');
      if (b.nivel && !tipos[b.tipo].existe(b.id)) falha(404, 'not_found', 'Não achei essa conversa ou edição.');
      const antes = nivelDe(a, b.tipo, b.id);
      if (antes === b.nivel) return;
      try { store.permissao(a.id, b.tipo, b.id, b.nivel); }
      finally { if (antes) derrubar(a.id, b.tipo, b.id); store.auditar('permissao', b.tipo + ':' + (b.nivel || 'retirada') + ':' + b.id, a.id); if (store.falha) derrubarTudo(); if (antes === 'pedir') pedidos.retirar((p) => p.aparelho === a.id && p.tipo === b.tipo && p.item === b.id); }
    }],
  };
  async function local(req, res, u) {
    const send = (status, o) => { const b = Buffer.from(JSON.stringify(o)); if (!res.headersSent && !res.destroyed) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin', 'Content-Length': b.length }); res.end(b); } };
    try {
      guardaLocal(req);
      const acao = u.pathname.slice('/api/celular'.length).replace(/^\//, '');
      if (req.method === 'GET' && !acao) return send(200, situacao());
      if (req.method === 'GET' && acao === 'itens') return send(200, { chat: vChat.todas(), video: vVideo.todas() });
      const a = req.method === 'POST' && Object.hasOwn(ACOES, acao) ? ACOES[acao] : falha(404, 'not_found', 'Rota não encontrada.');
      const r = await a[1](await corpo(req, a[0]));
      send(200, { ...situacao(), ...(r && r.codigo ? { codigo: r.codigo } : {}) });
    } catch (e) {
      if (!e.status) logger('celular: ' + (e.stack || e.message));
      if (!req.complete) req.resume();
      send(e.status || 500, { erro: e.status ? e.message : 'Não consegui concluir. Tente de novo.', code: e.code });
    }
  }
  return { local, iniciar, parar, get noAr() { return noAr(); }, exige };
};
module.exports.ATIVOS = ATIVOS;
