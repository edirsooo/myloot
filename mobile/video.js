// Acesso pelo celular: a vista de uma edição de vídeo. Só estado, progresso, revisão, instante e o último quadro conferido.
// O quadro só sai da pasta real da própria revisão: atalho, junction ou link no meio do caminho fazem a leitura ser recusada.
'use strict';
const fs = require('fs');
const path = require('path');
const { revNome, sha, quadroMime, MAX_FRAME } = require('../video/arquivos');

const WIN = process.platform === 'win32';
const igual = (a, b) => (WIN ? a.toLowerCase() === b.toLowerCase() : a === b);
const linha = (s, n) => String(s == null ? '' : s).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const ESTADOS = ['idle', 'aguardando', 'running', 'parando', 'done', 'failed', 'cancelled', 'interrompido'];
// a etapa é texto livre de quem renderiza: com cara de caminho ou endereço, não sai
const etapa = (s) => { const t = linha(s, 100); return /[\\/]|\b[a-z]:/i.test(t) ? '' : t; };
const instante = (x) => typeof x === 'number' && Number.isFinite(x) && x >= 0;

module.exports = function createMobileVideo({ video, falha, pedidos }) {
  const cache = new Map(); // edição -> últimos quadros conferidos, o mais novo primeiro
  const obter = (id) => video.job(id) || falha(404, 'not_found', 'Este item não está disponível.');
  const segura = (j) => Number.isSafeInteger(j.revisao) && j.revisao > 0;

  // pasta da revisão, conferida degrau por degrau
  function pastaRevisao(j) {
    if (!segura(j)) return null;
    let p = video.base;
    try {
      for (const parte of [null, j.id, 'revisoes', revNome(j.revisao)]) {
        if (parte) p = path.join(p, parte);
        if (!fs.lstatSync(p).isDirectory()) return null;
      }
      // o endereço real tem de ser o próprio caminho: pega junction e link que o lstat não mostre como link
      return igual(fs.realpathSync.native(p), path.join(fs.realpathSync.native(video.base), j.id, 'revisoes', revNome(j.revisao))) ? p : null;
    } catch (_) { return null; }
  }
  // lê um arquivo comum direto da pasta. O descritor aberto é conferido com o nome, para não ler o que foi trocado no meio
  function bytesDe(dir, nome, max) {
    const f = path.join(dir, nome), antes = fs.lstatSync(f, { bigint: true });
    if (!antes.isFile() || antes.nlink > 1n || antes.size > BigInt(max)) return null;
    const fd = fs.openSync(f, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    try {
      const st = fs.fstatSync(fd, { bigint: true });
      if (!st.isFile() || st.ino !== antes.ino || st.size > BigInt(max)) return null;
      const buf = Buffer.alloc(Number(st.size)); let n = 0;
      while (n < buf.length) { const k = fs.readSync(fd, buf, n, buf.length - n, n); if (!k) break; n += k; }
      return n === buf.length ? buf : null;
    } finally { fs.closeSync(fd); }
  }
  // devolve o quadro mais novo já conferido; enquanto um novo não confere, vale o anterior da mesma revisão
  function quadro(j) {
    const L = (cache.get(j.id) || []).filter((q) => q.rev === j.revisao), anterior = L[0] || null;
    const dir = pastaRevisao(j);
    if (!dir) { cache.delete(j.id); return null; }
    if (anterior && Date.now() - anterior.lido < 500) return anterior;
    try {
      const b = bytesDe(dir, 'ultimo.json', 4096), meta = b && JSON.parse(b.toString('utf8'));
      if (!meta || meta.rev !== j.revisao || !instante(meta.t) || !/^[a-f0-9]{64}$/.test(meta.sha256) || !/^ultimo\.(jpg|png|webp)$/.test(meta.arquivo)) return anterior;
      const seq = sha(meta.sha256 + ':' + meta.t).slice(0, 24);
      if (anterior && anterior.seq === seq) { anterior.lido = Date.now(); return anterior; }
      const buf = bytesDe(dir, meta.arquivo, MAX_FRAME), mime = buf && quadroMime(buf);
      if (!mime || sha(buf) !== meta.sha256 || pastaRevisao(j) !== dir) return anterior;
      const q = { rev: j.revisao, seq, t: meta.t, mime, buf, lido: Date.now() };
      cache.delete(j.id); cache.set(j.id, [q, ...L.slice(0, 2)]);
      while (cache.size > 8) cache.delete(cache.keys().next().value);
      return q;
    } catch (_) { return anterior; }
  }
  const metaDe = (q) => (q ? { rev: q.rev, seq: q.seq, t: q.t } : null);
  const ultimo = (j) => metaDe(quadro(j));
  function situacao(j) {
    if (!pastaRevisao(j)) return { estado: 'idle', progresso: null, tAtual: null, etapa: '', pronto: false };
    const e = video.estado(j);
    return { estado: ESTADOS.includes(e.estado) ? e.estado : 'idle', progresso: e.progresso, tAtual: e.tAtual, etapa: etapa(e.etapa), pronto: e.saida === true,
      ...(e.estado === 'failed' ? { aviso: 'O render terminou com erro. Veja os detalhes no computador.' } : {}) };
  }
  const resumo = (j, nivel) => ({ id: j.id, titulo: linha(j.titulo, 120) || 'Edição de vídeo', revisao: j.revisao, atualizadoEm: j.atualizadoEm, nivel, situacao: situacao(j) });
  const detalhe = (id, ctx, nivel) => { const j = obter(id); return { ...resumo(j, nivel), quadro: ultimo(j), pedidos: pedidos.doAparelho(ctx.aparelho.id, 'video', id) }; };
  // só os quadros já conferidos, pelo par revisão + sequência
  function bytesDoQuadro(id, q) {
    const j = obter(id), rev = q.get('rev'), v = q.get('v');
    if (!/^[1-9]\d{0,8}$/.test(rev || '') || !/^[a-f0-9]{24}$/.test(v || '')) falha(400, 'invalid_frame', 'Quadro inválido.');
    quadro(j);
    return (cache.get(j.id) || []).find((x) => x.rev === Number(rev) && x.rev === j.revisao && x.seq === v) || falha(404, 'not_found', 'Este quadro não está mais disponível.');
  }
  // cada mudança vai como um retrato inteiro: quem reconecta já recebe o estado de agora
  function eventos(id, req, fluxo, aparelho) {
    obter(id);
    const antes = {}; let n = /^\d{1,12}$/.test(req.headers['last-event-id'] || '') ? Number(req.headers['last-event-id']) : 0, timer = null;
    const anda = () => {
      if (!fluxo.aberto() || fluxo.cheio()) return;
      let j, L;
      try {
        j = video.job(id); if (!j) return fluxo.fechar('indisponivel');
        L = { estado: { id: j.id, titulo: linha(j.titulo, 120), revisao: j.revisao, situacao: situacao(j) }, quadro: ultimo(j), pedidos: pedidos.doAparelho(aparelho, 'video', id) };
      } catch (_) { return; } // arquivo no meio de uma troca: a próxima volta lê de novo
      for (const [tipo, dado] of Object.entries(L)) {
        const t = JSON.stringify(dado);
        if (antes[tipo] === t) continue;
        antes[tipo] = t;
        if (!fluxo.enviar(tipo, dado, ++n)) return;
      }
    };
    fluxo.abrir({ aoEscoar: anda, aoBater: anda, aoFechar: () => clearInterval(timer) });
    timer = setInterval(anda, 800); timer.unref();
    anda();
  }
  const recente = (a, b) => (String(a.atualizadoEm) < String(b.atualizadoEm) ? 1 : -1);
  return { detalhe, bytesDoQuadro, eventos, existe: (id) => !!video.job(id),
    listar: (itens) => video.listar().filter((j) => itens[j.id]).sort(recente).map((j) => resumo(j, itens[j.id])),
    todas: () => video.listar().sort(recente).map((j) => ({ id: j.id, titulo: linha(j.titulo, 120) || 'Edição de vídeo' })) };
};
