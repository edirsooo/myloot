// Acesso pelo celular: a vista de uma conversa. Cada evento é montado de novo, campo a campo; o que não está aqui não sai do computador.
// Ficam de fora: pastas, perfis, contas, códigos de sessão das ferramentas, argumentos de ferramenta, detalhes de autorização e textos de erro.
'use strict';
const { fatia } = require('../chat/store');
const PAGINA = 1024 * 1024, JANELA = 2000, PEDACO = 256 * 1024, ORCAMENTO = 4 * 1024 * 1024; // quanto do diário um pedido pode ler
const TERMINAL = ['completed', 'failed', 'cancelled', 'interrupted'];
const ESTADOS = ['queued', 'running', ...TERMINAL];
const bytes = (s) => Buffer.byteLength(s, 'utf8');
const linha = (s, n) => String(s == null ? '' : s).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const nomeLimpo = (s) => { const t = linha(s, 60); return /^[\p{L}\p{N} .,+()·-]+$/u.test(t) ? t : 'Ferramenta'; };
const um = (v, L, pad) => (L.includes(v) ? v : pad);
const PEDIDO_VIDEO = /^Edição de vídeo no MyLoot\. Revisão (\d{1,6})\.\n/;

// O painel de vídeo do PC manda à IA um texto automático com caminhos do computador: no celular aparece só o resumo dele.
function texto(t) {
  const m = PEDIDO_VIDEO.exec(t);
  return m ? 'Pedido de edição de vídeo enviado pelo computador (revisão ' + m[1] + ').' : String(t);
}
const pergunta = (q) => ({ pergunta: String(q.question || ''), titulo: linha(q.header, 60), varias: !!q.multiSelect,
  opcoes: (Array.isArray(q.options) ? q.options : []).map((o) => ({ rotulo: String(o.label || ''), descricao: String(o.description || '') })) });

const PROJETA = {
  'message.user': (d) => ({ messageId: d.messageId, texto: texto(d.text), participantIds: d.participantIds, pedidoId: d.clientMessageId || null,
    trechos: (d.quotes || []).map((q) => ({ autor: linha(q.author, 60), texto: String(q.text || '') })), respostas: (d.runs || []).map((r) => ({ id: r.id, participantId: r.participantId })) }),
  'message.delta': (d) => ({ messageId: d.messageId, trecho: String(d.delta) }),
  'message.final': (d) => ({ messageId: d.messageId, texto: String(d.text) }),
  'run.state': (d) => ({ estado: um(d.status, ESTADOS, 'running'), ...(d.reason === 'background' ? { segundoPlano: true } : {}) }),
  'run.error': () => ({ texto: 'A resposta terminou com erro. Veja os detalhes no computador.' }),
  'tool.started': (d) => ({ itemId: d.itemId, nome: nomeLimpo(d.name), estado: 'running' }),
  'tool.updated': (d) => ({ itemId: d.itemId, nome: nomeLimpo(d.name), estado: 'running' }),
  'tool.finished': (d) => ({ itemId: d.itemId, nome: nomeLimpo(d.name), estado: d.status === 'error' ? 'error' : 'done' }),
  // Autorização de ferramenta é decidida no computador. "acoes" só existe para resposta pedida por este aparelho: negar e responder pergunta, nunca permitir.
  'approval.requested': (d, meu) => ({ approvalId: d.approvalId, tipo: um(d.kind, ['question', 'plan', 'tool', 'permission'], 'tool'), titulo: nomeLimpo(d.title),
    expiraEm: d.expiresAt || null, soNoComputador: d.kind !== 'question', acoes: !meu ? [] : d.kind === 'question' ? ['responder', 'negar'] : ['negar'], perguntas: d.kind === 'question' ? (d.questions || []).map(pergunta) : [] }),
  'approval.resolved': (d) => ({ approvalId: d.approvalId, estado: um(d.status, ['allowed', 'denied', 'answered', 'expired'], 'expired') }),
  'session.changed': (d) => ({ estado: um(d.state, ['active', 'archived', 'trashed'], 'active'), ...(typeof d.title === 'string' ? { titulo: linha(texto(d.title), 120) } : {}) }),
};
function projeta(e, meu) {
  const f = PROJETA[e.type];
  return f ? { seq: e.seq, em: e.ts, tipo: e.type, ...(e.runId ? { runId: e.runId } : {}), ...(e.participantId ? { participantId: e.participantId } : {}), dados: f(e.data, meu ? meu(e.runId) : false) } : null;
}
// título automático tirado do texto do painel de vídeo
const titulo = (m) => { const t = linha(m.title, 120); return t.startsWith('Edição de vídeo no MyLoot. Revisão') ? 'Edição de vídeo' : t || 'Conversa'; };

module.exports = function createMobileChat({ chat, falha, pedidos }) {
  // o diário vem por pedaços; quem só oferece a conversa na memória (testes) é fatiado do mesmo jeito
  const pagina = (id, o) => (chat.pagina ? chat.pagina(id, o) : fatia(chat.diario(id), o));
  const ultimo = (id) => (chat.ultimo ? chat.ultimo(id) : chat.diario(id).seq);
  const doFim = (id, fn) => { if (chat.procurarDoFim) return chat.procurarDoFim(id, fn); const L = chat.diario(id).events; for (let i = L.length - 1; i >= 0; i--) if (fn(L[i])) return; };
  // os pedidos de autorização ainda abertos destas respostas, na ordem em que chegaram
  function abertasDe(id, abertas) {
    const L = [], falta = new Set(abertas);
    if (falta.size) doFim(id, (e) => { if (e.type === 'approval.requested' && falta.delete(e.data.approvalId)) L.unshift(e); return !falta.size; });
    return L;
  }
  const obter = (id) => chat.meta(id) || falha(404, 'not_found', 'Este item não está disponível.');
  function resumo(m, nivel) {
    const A = chat.ativos(m.id);
    return { id: m.id, titulo: titulo(m), estado: m.state, nivel, atualizadoEm: m.updatedAt, respondendo: A.length > 0, aguardando: A.some((r) => r.aprovacoes.length > 0) };
  }
  // a resposta foi pedida por este aparelho, que ainda pode mandar pedidos?
  const meuTurno = (id, ctx, nivel) => (run) => nivel === 'pedir' && pedidos.ehMeu(ctx.aparelho.id, id, run);
  function detalhe(id, ctx, nivel) {
    const m = obter(id), A = chat.ativos(id), abertas = new Set(A.flatMap((r) => r.aprovacoes));
    return { ...resumo(m, nivel),
      participantes: m.participants.map((p) => ({ id: p.id, nome: linha(p.label, 60), ia: um(p.provider, ['claude', 'codex', 'antigravity'], 'ia'), ativo: !p.inactive })),
      respostas: A.map((r) => ({ id: r.id, participantId: r.participantId, estado: um(r.status, ESTADOS, 'running') })),
      aprovacoes: abertasDe(id, abertas).map((e) => projeta(e, meuTurno(id, ctx, nivel))),
      naoGravadas: chat.semGravar(m), ultimoEvento: ultimo(id), pedidos: pedidos.doAparelho(ctx.aparelho.id, 'chat', id) };
  }
  const inteiro = (v, pad) => { if (v === null) return pad; if (!/^\d{1,15}$/.test(v)) falha(400, 'invalid_cursor', 'Página inválida.'); return Number(v); };
  // after: para a frente a partir de um evento. before: a página mais nova antes dele (a tela abre pelo fim da conversa).
  function historico(id, q, ctx, nivel) {
    obter(id);
    const limite = Math.min(100, Math.max(1, inteiro(q.get('limit'), 50)));
    if (q.get('after') !== null && q.get('before') !== null) falha(400, 'invalid_cursor', 'Página inválida.');
    const tras = q.get('before') !== null, marco = tras ? inteiro(q.get('before')) : inteiro(q.get('after'), 0);
    const meu = meuTurno(id, ctx, nivel), itens = [], finais = new Set(), fechadas = new Set();
    const anota = (e) => { if (e.type === 'message.final') finais.add(e.data.messageId); else if (e.type === 'run.state' && TERMINAL.includes(e.data.status)) fechadas.add(e.runId); };
    // Trecho de texto que já tem o texto final não vai. O final pode estar depois do pedaço lido: espia à frente, com limite.
    const frente = { de: tras ? marco - 1 : marco, gasto: 0, acabou: false };
    function temFinal(e) {
      const id2 = e.data.messageId;
      while (!finais.has(id2) && !fechadas.has(e.runId) && !frente.acabou) {
        if (frente.gasto >= ORCAMENTO) return finalDoFim(id2);
        const p = pagina(id, { depois: frente.de, pos: frente.pos, bytes: PEDACO });
        p.events.forEach(anota); frente.gasto += PEDACO; frente.pos = p.pos; frente.acabou = !p.mais || !p.events.length;
        if (p.events.length) frente.de = p.events.at(-1).seq;
      }
      return finais.has(id2);
    }
    // Resposta enorme: procura do fim para trás. O texto final vem depois de todos os trechos, então um trecho achado antes dele prova que
    // não há final (interrompida ou ainda escrevendo): aí os trechos são o único texto e não podem sumir.
    const doFimVisto = new Map();
    function finalDoFim(id2) {
      if (!doFimVisto.has(id2)) {
        let achou = false;
        doFim(id, (e) => { if (e.data.messageId !== id2) return false; achou = e.type === 'message.final'; return achou || e.type === 'message.delta'; });
        doFimVisto.set(id2, achou);
      }
      return doFimVisto.get(id2);
    }
    let n = 0, pos, cursor = marco, mais = true, cheio = false;
    for (let gasto = 0; mais && !cheio && gasto < ORCAMENTO; gasto += PEDACO) {
      const p = pagina(id, tras ? { antes: cursor, pos, bytes: PEDACO } : { depois: cursor, pos, bytes: PEDACO }), L = tras ? p.events.slice().reverse() : p.events;
      p.events.forEach(anota);
      pos = p.pos;
      if (!tras && L.length && frente.de < L.at(-1).seq) { frente.de = L.at(-1).seq; frente.pos = p.pos; }
      mais = p.mais && L.length > 0;
      for (let i = 0; i < L.length; i++) {
        if (itens.length >= limite) { cheio = mais = true; break; }
        const x = L[i].type === 'message.delta' && temFinal(L[i]) ? null : projeta(L[i], meu);
        if (x) {
          n += bytes(JSON.stringify(x));
          if (n > PAGINA && itens.length) { cheio = mais = true; break; }
          itens.push(x);
        }
        cursor = L[i].seq;
      }
      if (itens.length >= limite && mais) cheio = true;
    }
    if (tras) itens.reverse();
    // com "proximo", a página pode vir curta (até vazia): o limite de leitura acabou antes, e o próximo pedido continua dali
    return { itens, proximo: mais ? String(cursor) : null, ultimoEvento: !tras && mais ? cursor : ultimo(id) };
  }
  // Retoma pelo cursor. Nada é acumulado para cliente lento: a leitura continua de onde parou quando a conexão escoar.
  function eventos(id, q, req, fluxo, ctx, nivel) {
    obter(id);
    const bruto = req.headers['last-event-id'] || q.get('after') || '0';
    if (!/^\d{1,15}$/.test(bruto) || Number(bruto) > ultimo(id) || ultimo(id) - Number(bruto) > JANELA) falha(409, 'cursor_invalid', 'A conversa mudou. Recarregue.');
    let seq = Number(bruto), cancela = () => {}, antes = '[]';
    const meu = meuTurno(id, ctx, nivel);
    const anda = () => {
      if (!fluxo.aberto()) return;
      for (let mais = true, pos; mais && !fluxo.cheio();) {
        let L;
        try { if (!chat.meta(id)) return fluxo.fechar('indisponivel'); const p = pagina(id, { depois: seq, pos, bytes: PEDACO }); pos = p.pos; L = p.events; mais = p.mais && L.length > 0; } catch (_) { return fluxo.fechar('indisponivel'); }
        for (let i = 0; i < L.length && !fluxo.cheio(); i++) {
          seq = L[i].seq;
          const p = projeta(L[i], meu);
          if (p && !fluxo.enviar('chat', p, seq)) return;
        }
      }
      if (fluxo.cheio()) return;
      // os pedidos deste aparelho vão como retrato inteiro, sem mexer no cursor da conversa
      let t; try { t = JSON.stringify(pedidos.doAparelho(ctx.aparelho.id, 'chat', id)); } catch (_) { return; }
      if (t !== antes && fluxo.enviar('pedidos', JSON.parse(t), seq)) antes = t;
    };
    fluxo.abrir({ aoEscoar: anda, aoBater: anda, aoFechar: () => cancela() });
    const soltas = [chat.assinar(id, anda), pedidos.ouvir(anda)];
    cancela = () => { for (const f of soltas) f(); };
    anda();
  }
  return { resumo, detalhe, historico, eventos, existe: (id) => !!chat.meta(id),
    listar: (itens) => chat.listar().filter((m) => itens[m.id]).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).map((m) => resumo(m, itens[m.id])),
    todas: () => chat.listar().filter((m) => m.state === 'active').sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).map((m) => ({ id: m.id, titulo: titulo(m) })) };
};
module.exports.projeta = projeta;
