// Acesso pelo celular: os pedidos que cada aparelho mandou e o que aconteceu com eles.
// O pedido é gravado em data/mobile/pedidos.json (fora do backup) antes de o celular receber a confirmação, e o mesmo código nunca vira dois pedidos.
// Sem contenção comprovada pelo adaptador, ele fica parado até alguém aceitar no computador, vendo os acessos. Nada é reenviado sozinho depois de uma queda.
'use strict';
const crypto = require('crypto');
const { ehUuid, linha } = require('../chat/util');

const ARQ = 'pedidos.json', TEXTO = 32 * 1024, PRAZO = 24 * 3600e3;
const MAX_ABERTOS = 10, MAX_ABERTOS_TOTAL = 40, MAX_GUARDADOS = 400, MAX_APARELHO = 100, NA_TELA = 30;
// estado guardado: (confirmar →) despachando → enviado; ou recusado, retirado, cancelado, expirado, interrompido
const ESTADOS = ['confirmar', 'despachando', 'enviado', 'recusado', 'retirado', 'cancelado', 'expirado', 'interrompido'];
const FINAIS = ['recusado', 'retirado', 'cancelado', 'expirado', 'interrompido'];
const VISTA = { confirmar: 'aguardando_confirmacao', despachando: 'recebido', enviado: 'recebido' };
const FIM = { completed: 'concluido', failed: 'falhou', cancelled: 'cancelado', interrupted: 'interrompido' };
const ID_AP = /^ap-[0-9a-f]{16}$/, HEX = /^[0-9a-f]{64}$/, PEDIDO_VIDEO = /^ped-[0-9a-f]{24}$/;
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const instante = (x) => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 7 * 86400;
// O erro de dentro pode citar pastas do computador: para o celular só saem estes textos.
const MOTIVOS = {
  idempotency: 'O computador já usou este código em outra mensagem. Envie o pedido de novo.',
  not_active: 'Esta conversa está arquivada. Restaure no computador.', queue_full: 'A fila desta conversa está cheia. Espere as respostas anteriores.', disk_error: 'O computador não conseguiu gravar. Tente de novo.',
  folder_untrusted: 'Confirme a pasta desta conversa no computador.', cwd_changed: 'A pasta desta conversa mudou. Confira no computador.', wide_unconfirmed: 'Confirme as permissões desta conversa no computador.',
  profile_unlinked: 'A IA desta conversa não está ligada. Confira no computador.', cli_missing: 'A IA desta conversa não está disponível no computador.', closing: 'O MyLoot está fechando ou atualizando.',
};

// recebe "podeMandar(aparelho, tipo, item)": sessão válida, nível "pedir", acesso ligado e disco em ordem, agora
module.exports = function createPedidos({ store, chat, video, falha, podeMandar, logger = () => {} }) {
  const agora = () => store.relogio(), ouvintes = new Set(), emCurso = new Set();
  const fora = {}, adiados = []; // retirados que o disco ainda não guardou; retiradas que não puderam nem ler a lista
  let lista = null, sujo = false, guardando = null;

  // ---------- disco ----------
  function valido(p) {
    return !!p && typeof p === 'object' && ehUuid(p.id) && ID_AP.test(p.aparelho) && ['chat', 'video'].includes(p.tipo) && typeof p.item === 'string' && HEX.test(p.corpo) &&
      ESTADOS.includes(p.estado) && Number.isSafeInteger(p.criadoEm) && Array.isArray(p.runs) && p.runs.every((r) => r && ehUuid(r.id) && ehUuid(r.participantId)) &&
      (p.estado !== 'confirmar' || typeof p.texto === 'string') && (p.tipo !== 'chat' || (Array.isArray(p.para) && p.para.every(ehUuid))) && (p.tipo !== 'video' || !p.pedido || PEDIDO_VIDEO.test(p.pedido));
  }
  function L() {
    if (!lista) {
      const o = store.lerArquivo(ARQ);
      lista = o && Array.isArray(o.pedidos) ? o.pedidos.filter(valido) : [];
      // o que foi retirado antes de uma queda, sem o disco gravar, não volta a esperar confirmação
      for (const x of store.notas(ARQ)) { // nota ilegível: na dúvida, o que esperava não é oferecido de novo
        if (x && typeof x === 'object') { for (const [id, e] of Object.entries(x)) if (FINAIS.includes(e)) fora[id] = e; } else for (const p of lista) if (p.estado === 'confirmar') fora[p.id] = 'retirado';
      }
      const tira = (p) => (Object.hasOwn(fora, p.id) ? fora[p.id] : p.estado === 'confirmar' && !store.aparelho(p.aparelho) ? 'retirado' : '');
      if (lista.some((p) => !encerrado(p) && tira(p))) { sujo = true; lista = lista.map((p) => (!encerrado(p) && p.estado === 'confirmar' && tira(p) ? { ...p, estado: tira(p), texto: undefined } : p)); }
      // pedido de vídeo de quem não pode mais pedir (a queda veio antes de a retirada chegar ao diário da edição): retoma daqui
      const perdeu = (p) => p.tipo === 'video' && !encerrado(p) && !p.retirada && (Object.hasOwn(fora, p.id) || store.aparelho(p.aparelho)?.itens.video[p.item] !== 'pedir');
      if (lista.some(perdeu)) { sujo = true; lista = lista.map((p) => (perdeu(p) ? { ...p, retirada: true } : p)); }
      for (const t of adiados.splice(0)) tirarDe(t);
      const e = concluirRetiradas();
      if (e) store.parar(e);
    }
    return lista;
  }
  // primeiro no disco, depois na memória; se não gravar, o acesso pelo celular para
  function gravar(nova) {
    const L2 = nova.slice(); // os encerrados mais antigos saem; um código antigo reenviado é barrado pelo diário da conversa ou da edição
    const sobra = (teste, max) => { for (let n = L2.filter(teste).length, i = 0; n > max && i < L2.length;) if (teste(L2[i]) && encerrado(L2[i])) { L2.splice(i, 1); n--; } else i++; };
    for (const ap of new Set(L2.map((p) => p.aparelho))) sobra((p) => p.aparelho === ap, MAX_APARELHO);
    sobra(() => true, MAX_GUARDADOS);
    store.gravarArquivo(ARQ, { pedidos: L2 });
    lista = L2; sujo = false;
    if (Object.keys(fora).length) { for (const k of Object.keys(fora)) delete fora[k]; store.limparNota(ARQ); }
  }
  // o acesso só reabre depois que o que foi retirado estiver no disco
  store.aoRegravar(() => { try { L(); if (sujo) gravar(L()); const e = concluirRetiradas(); if (e) throw e; return true; } catch (e) { logger('celular: pedidos por gravar: ' + e.message); return false; } });
  const trocar = (p, muda) => { const novo = { ...p, ...muda, mudouEm: agora() }; gravar(L().map((x) => (x === p ? novo : x))); avisar(); return novo; };
  // tirar vale na memória mesmo sem disco (o aparelho ou a permissão já saíram do acesso.json)
  const tirar = (p, muda) => { try { return trocar(p, muda); } catch (e) { logger('celular: pedido: ' + e.message); const novo = { ...p, ...muda }; lista = L().map((x) => (x === p ? novo : x)); sujo = true; if (FINAIS.includes(novo.estado) || novo.retirada) { fora[p.id] = FINAIS.includes(novo.estado) ? novo.estado : 'retirado'; if (!store.anotar(ARQ, fora)) logger('celular: o pedido retirado não ficou anotado no disco'); } avisar(); return novo; } };
  const avisar = () => { for (const f of [...ouvintes]) { try { f(); } catch (e) { logger('celular: ' + e.message); } } };
  const encerrado = (p) => FINAIS.includes(p.estado) || !!p.fim;
  const achar = (id) => L().find((p) => p.id === id);

  // ---------- estado ----------
  // a gravação do envio se perdeu numa queda: o diário diz se a mensagem entrou. Se não entrou, nada é disparado.
  // o turno gravado com este código só é deste pedido se o histórico diz que ele veio do celular
  const doCelular = (t) => (t && t.origem === 'celular' ? t : null);
  function reconcilia(p) {
    if (p.estado !== 'despachando' || emCurso.has(p.id)) return p;
    const r = p.tipo === 'chat' ? doCelular(chat.pedido(p.item, p.id)) : video.pedidoDe(p.item, p.id);
    if (p.tipo === 'chat') return tirar(p, r ? { estado: 'enviado', runs: r.runs, texto: undefined } : { estado: 'interrompido', texto: undefined });
    return tirar(p, r ? { estado: 'enviado', pedido: r.id, texto: undefined } : { estado: 'interrompido', texto: undefined });
  }
  function atual(p) {
    p = reconcilia(p);
    if (p.estado === 'confirmar' && agora() >= p.criadoEm + PRAZO) p = tirar(p, { estado: 'expirado', texto: undefined });
    return p;
  }
  function vista(p0) {
    let p = atual(p0);
    const v = { id: p.id, estado: FINAIS.includes(p.estado) ? p.estado : VISTA[p.estado], criadoEm: p.criadoEm };
    if (p.estado === 'interrompido' && Object.hasOwn(MOTIVOS, p.motivo || '')) v.motivo = MOTIVOS[p.motivo];
    if (p.estado === 'confirmar') Object.assign(v, { texto: p.texto, expiraEm: p.criadoEm + PRAZO });
    if (p.tipo === 'video') {
      Object.assign(v, { revisao: p.rev, escopo: p.escopo, t: p.t, tFim: p.tFim });
      if (p.estado === 'enviado') Object.assign(v, situacaoVideo(p));
      return v;
    }
    Object.assign(v, { participantIds: p.para, respostas: p.runs.map((r) => ({ ...r })) });
    if (p.estado !== 'enviado') return v;
    if (p.fim) return { ...v, estado: p.fim, respostas: p.runs.map((r) => ({ ...r, estado: (p.fins || {})[r.id] || p.fim })) };
    const E = chat.respostas(p.item, p.runs.map((r) => r.id));
    v.respostas = p.runs.map((r, i) => ({ ...r, estado: FIM[E[i].status] || (E[i].aguardando ? 'aguardando_resposta' : E[i].status === 'running' ? 'respondendo' : 'na_fila') }));
    const tem = (s) => v.respostas.some((r) => r.estado === s);
    v.estado = ['aguardando_resposta', 'respondendo', 'na_fila', 'falhou', 'interrompido', 'cancelado', 'concluido'].find(tem) || 'recebido';
    if (E.every((e) => FIM[e.status] && e.gravado)) { // não muda mais: a próxima leitura não precisa do diário
      p.fim = v.estado; p.fins = Object.fromEntries(v.respostas.map((r) => [r.id, r.estado])); guardarFim();
    }
    return v;
  }
  // junta os fins novos numa gravação só: depois de reabrir, a lista não precisa procurar no diário
  function guardarFim() {
    if (guardando) return;
    guardando = setTimeout(() => { guardando = null; try { if (!store.falha) gravar(L()); } catch (e) { logger('celular: pedidos: ' + e.message); } }, 1500);
    guardando.unref();
  }
  function situacaoVideo(p) {
    const j = video.job(p.item), x = j && video.pedidoDe(p.item, p.id);
    if (!x) return { estado: 'interrompido' };
    if (x.status === 'feito') { p.fim = 'concluido'; return { estado: 'concluido', revisaoAplicada: x.revAplicada || null }; }
    if (x.status === 'cancelado') { p.fim = 'cancelado'; return { estado: 'cancelado' }; }
    const e = j.execucao?.pedidoId === x.id ? video.estado(j).estado : 'idle';
    return { estado: e === 'aguardando' ? 'na_fila' : e === 'running' ? 'respondendo' : 'aguardando_confirmacao' };
  }
  const doAparelho = (aparelho, tipo, item) => L().filter((p) => p.aparelho === aparelho && p.tipo === tipo && p.item === item).slice(-NA_TELA).map(vista);
  const donoDoTurno = (aparelho, item, run) => L().find((p) => p.tipo === 'chat' && p.aparelho === aparelho && p.item === item && p.estado === 'enviado' && p.runs.some((r) => r.id === run));
  const ehMeu = (aparelho, item, run) => !!donoDoTurno(aparelho, item, run);
  // para agir no turno, a origem gravada no histórico é conferida de novo
  const turnoProvado = (p, run) => !!p && !!doCelular(chat.pedido(p.item, p.id))?.runs.some((r) => r.id === run);

  // ---------- receber ----------
  function cabe(aparelho) {
    const A = L().slice().map(atual).filter((p) => !encerrado(p) && !FIM_VISTA.has(vista(p).estado));
    if (A.filter((p) => p.aparelho === aparelho).length >= MAX_ABERTOS || A.length >= MAX_ABERTOS_TOTAL) falha(429, 'too_many', 'Há muitos pedidos esperando. Aguarde os anteriores.');
  }
  // mesmo código e mesmo conteúdo: o mesmo resultado. Qualquer diferença (inclusive outro aparelho) é conflito.
  function repetido(ap, tipo, item, id, corpo) {
    const p = achar(id);
    if (!p) return null;
    if (p.aparelho !== ap || p.tipo !== tipo || p.item !== item || p.corpo !== corpo) falha(409, 'idempotency', 'Este código de pedido já foi usado com outro conteúdo.');
    return vista(p);
  }
  function textoDe(v) {
    if (typeof v !== 'string' || !v.trim()) falha(400, 'invalid_body', 'Escreva o pedido.');
    if (Buffer.byteLength(v) > TEXTO) falha(413, 'too_large', 'O pedido é grande demais (limite de 32 KB).');
    return v;
  }
  const novo = (o) => ({ ...o, criadoEm: agora(), mudouEm: agora(), runs: [] });
  function auditar(op, decisao, aparelho) { if (!store.auditar(op, decisao, aparelho)) falha(503, 'disk_error', MOTIVOS.disk_error); }

  function mensagem(ctx, item, b, cota) {
    const ap = ctx.aparelho.id;
    if (!ehUuid(b.clientMessageId)) falha(400, 'invalid_body', 'Faltou o código do pedido.');
    const id = b.clientMessageId, texto = textoDe(b.text), ids = b.participantIds;
    if (!Array.isArray(ids) || !ids.length || ids.length > 20 || !ids.every(ehUuid) || new Set(ids).size !== ids.length) falha(400, 'invalid_body', 'Escolha quem vai responder.');
    const corpo = sha(JSON.stringify(['chat', item, texto, ids]));
    const ja = repetido(ap, 'chat', item, id, corpo);
    if (ja) return ja;
    cota();
    const m = chat.meta(item);
    if (!m || m.state !== 'active') falha(409, 'not_active', MOTIVOS.not_active);
    if (ids.some((x) => !m.participants.some((p) => p.id === x && !p.inactive))) falha(400, 'invalid_body', 'Escolha quem vai responder.');
    if (chat.pedido(item, id)) falha(409, 'idempotency', 'Este código de pedido já foi usado.'); // veio do computador, ou é antigo: nunca vira um pedido deste aparelho
    cabe(ap);
    const acesso = chat.acesso(item, ids), sozinho = acesso.every((a) => a.desacompanhado);
    let p = novo({ id, aparelho: ap, tipo: 'chat', item, corpo, texto, para: ids, estado: sozinho ? 'despachando' : 'confirmar' });
    auditar('pedido', 'recebido:' + id, ap);
    gravar([...L(), p]);
    avisar();
    if (sozinho) {
      try { p = despachar(p, acesso, true); }
      catch (e) { p = achar(id); if (p.estado === 'despachando') p = tirar(p, { estado: 'interrompido', texto: undefined, motivo: Object.hasOwn(MOTIVOS, e.code) ? e.code : undefined }); logger('celular: envio: ' + (e.code || e.message)); }
    }
    return vista(p);
  }
  // um envio só: o turno nasce com o mesmo código e leva junto a conferência feita de novo antes de abrir a IA e antes de mandar o texto
  function despachar(p, acesso, sozinho) {
    const { id, aparelho, item } = p;
    emCurso.add(id);
    try {
      const r = chat.enviar(item, { clientMessageId: id, text: p.texto, participantIds: p.para }, {
        confere(a) {
          if (!podeMandar(aparelho, 'chat', item)) return { code: 'remote_revoked', cancela: true, message: 'O acesso deste aparelho foi retirado antes de a resposta começar.' };
          const antes = acesso.find((x) => x.participantId === a.participantId);
          if (!antes || antes.marca !== a.marca || (antes.modoEfetivo && a.modoEfetivo !== antes.modoEfetivo) || (sozinho && !a.desacompanhado)) return { code: 'access_changed', message: 'Os acessos desta conversa mudaram depois do pedido. Envie de novo.' };
          return null;
        },
      });
      return tirar(achar(id), { estado: 'enviado', runs: r.runs.map((x) => ({ id: x.id, participantId: x.participantId })), texto: undefined });
    } catch (e) {
      const entrou = doCelular(chat.pedido(item, id)); // a mensagem já está no histórico: o estado dela é o do turno
      if (entrou) return tirar(achar(id), { estado: 'enviado', runs: entrou.runs, texto: undefined });
      throw e;
    } finally { emCurso.delete(id); }
  }

  function pedidoVideo(ctx, item, b, cota) {
    const ap = ctx.aparelho.id;
    if (!ehUuid(b.id)) falha(400, 'invalid_body', 'Faltou o código do pedido.');
    const texto = textoDe(b.texto), { rev, escopo } = b;
    if (Buffer.byteLength(texto) > 12000) falha(413, 'too_large', 'O pedido é grande demais (limite de 12 mil caracteres).');
    if (!Number.isSafeInteger(rev) || rev < 1 || !['instante', 'trecho', 'geral'].includes(escopo)) falha(400, 'invalid_body', 'Pedido inválido.');
    const t = escopo === 'geral' ? null : b.t, tFim = escopo === 'trecho' ? b.tFim : null;
    if ((escopo === 'geral' && (b.t != null || b.tFim != null)) || (escopo === 'instante' && b.tFim != null) || (escopo !== 'geral' && !instante(t)) || (escopo === 'trecho' && (!instante(tFim) || tFim <= t))) falha(400, 'invalid_body', 'Confira o instante do pedido.');
    if (b.confirmaRevisao !== undefined && typeof b.confirmaRevisao !== 'boolean') falha(400, 'invalid_body', 'Pedido inválido.');
    const corpo = sha(JSON.stringify(['video', item, texto, rev, escopo, t, tFim]));
    const ja = repetido(ap, 'video', item, b.id, corpo);
    if (ja) return ja;
    cota();
    const j = video.job(item);
    if (rev > j.revisao) falha(400, 'invalid_body', 'Revisão inválida.');
    if (!video.temRevisao(j, rev)) falha(409, 'revision_gone', 'Esta revisão não está mais disponível. Abra a atual.');
    if (rev !== j.revisao && b.confirmaRevisao !== true) falha(409, 'revision_changed', 'A edição já está na revisão ' + j.revisao + '. Confirme se o pedido é mesmo sobre a revisão ' + rev + '.', { revisao: j.revisao });
    if (video.pedidoDe(item, b.id)) falha(409, 'idempotency', 'Este código de pedido já foi usado.');
    cabe(ap);
    const p = novo({ id: b.id, aparelho: ap, tipo: 'video', item, corpo, rev, escopo, t, tFim, estado: 'despachando' });
    auditar('pedido-video', 'recebido:' + b.id, ap);
    gravar([...L(), p]);
    emCurso.add(b.id);
    try { return vista(tirar(p, { estado: 'enviado', pedido: video.corrigir(j, { clienteId: b.id, texto, rev, escopo, t, tFim, modo: 'enfileirar' }).id })); }
    catch (e) {
      logger('celular: correção: ' + (e.code || e.message));
      const x = video.pedidoDe(item, b.id);
      return vista(tirar(achar(b.id), x ? { estado: 'enviado', pedido: x.id } : { estado: 'interrompido' }));
    } finally { emCurso.delete(b.id); }
  }

  // ---------- cancelar e decidir ----------
  // aceita o código da resposta ou, enquanto ela não existe, o do próprio pedido que espera confirmação
  function cancelar(ctx, item, id) {
    const ap = ctx.aparelho.id, esperando = L().find((p) => p.id === id && p.tipo === 'chat' && p.aparelho === ap && p.item === item);
    if (esperando && atual(esperando).estado === 'confirmar') { auditar('cancelar', 'pedido:' + id, ap); return vista(trocar(achar(id), { estado: 'cancelado', texto: undefined })); }
    const p = esperando || donoDoTurno(ap, item, id);
    if (!p) falha(404, 'not_found', 'Este item não está disponível.');
    const runs = esperando ? p.runs.map((r) => r.id) : [id];
    if (!runs.every((r) => turnoProvado(p, r))) falha(404, 'not_found', 'Este item não está disponível.');
    auditar('cancelar', 'turno:' + id, ap);
    for (const r of runs) chat.cancelar(item, r);
    return vista(achar(p.id));
  }
  function decidir(ctx, item, aprovacao, b) {
    const ap = ctx.aparelho.id;
    const nega = b.decisionId === 'deny' && b.answers === undefined, responde = b.decisionId === undefined && b.answers && typeof b.answers === 'object' && !Array.isArray(b.answers);
    const a = ehUuid(aprovacao) && chat.aprovacao(item, aprovacao);
    if (!a || !turnoProvado(donoDoTurno(ap, item, a.runId), a.runId)) falha(404, 'not_found', 'Este item não está disponível.');
    if (!nega && !responde) falha(403, 'pc_only', 'Confirme no computador. Pelo celular dá para responder pergunta ou negar.');
    if (responde && a.kind !== 'question') falha(403, 'pc_only', 'Confirme no computador. Pelo celular dá para responder pergunta ou negar.');
    const fechada = () => falha(409, 'approval_closed', 'Este pedido já foi respondido ou venceu.', { estado: chat.aprovacao(item, aprovacao)?.estado || 'expired' });
    if (a.estado || !a.aberta) fechada();
    if (responde && Object.entries(b.answers).some(([, v]) => typeof v !== 'string' || !v.trim() || v.length > 4000)) falha(400, 'invalid_body', 'Responda todas as perguntas.');
    auditar('aprovacao', (nega ? 'negada:' : 'respondida:') + aprovacao, ap);
    try { chat.decidir(item, aprovacao, nega ? { decisionId: 'deny' } : { answers: b.answers }); }
    catch (e) { if (e.code === 'approval_closed') fechada(); if (e.status === 400) falha(400, 'invalid_body', 'Responda todas as perguntas.'); throw e; }
    return { approvalId: aprovacao, estado: chat.aprovacao(item, aprovacao)?.estado || (nega ? 'denied' : 'answered') };
  }

  // ---------- no computador ----------
  const marcaDe = (A) => sha(JSON.stringify(A.map((a) => [a.participantId, a.marca, a.modoEfetivo])));
  function aguardando() {
    const out = [];
    for (const p0 of L()) {
      const p = atual(p0);
      if (p.estado !== 'confirmar') continue;
      const m = chat.meta(p.item), A = m ? chat.acesso(p.item, p.para) : [];
      out.push({ id: p.id, aparelho: p.aparelho, apelido: store.aparelho(p.aparelho)?.apelido || 'Aparelho', titulo: m ? linha(m.title, 120) : 'Conversa retirada', texto: p.texto, criadoEm: p.criadoEm, expiraEm: p.criadoEm + PRAZO,
        pode: !!m && podeMandar(p.aparelho, 'chat', p.item), acessos: A.map(({ nome, ia, modo, amplo, modoEfetivo, modelo, pasta, confia }) => ({ nome, ia, modo, amplo, modoEfetivo, modelo, pasta, confia })), marca: marcaDe(A) });
    }
    return out;
  }
  function pendente(id) {
    const p = ehUuid(id) && achar(id);
    if (!p || atual(p).estado !== 'confirmar') falha(409, 'request_closed', 'Este pedido já foi resolvido ou venceu.');
    return achar(id);
  }
  function confirmar(id, marca) {
    let p = pendente(id);
    if (!podeMandar(p.aparelho, 'chat', p.item)) falha(409, 'remote_revoked', 'Este aparelho não pode mais mandar pedidos para esta conversa.');
    const m = chat.meta(p.item);
    if (!m || p.para.some((x) => !m.participants.some((y) => y.id === x && !y.inactive))) falha(409, 'participants_changed', 'Quem ia responder saiu da conversa. Recuse e peça de novo.');
    const A = chat.acesso(p.item, p.para);
    if (marcaDe(A) !== marca) falha(409, 'access_changed', 'Os acessos desta conversa mudaram. Confira de novo antes de confirmar.');
    auditar('pedido', 'confirmado:' + id, p.aparelho);
    p = trocar(p, { estado: 'despachando' });
    try { despachar(p, A, false); }
    catch (e) {
      // código já usado por um turno do computador: este pedido não tem como entrar e não pode herdar aquele turno
      if (e.code === 'idempotency') tirar(achar(id), { estado: 'interrompido', texto: undefined, motivo: 'idempotency' });
      else tirar(achar(id), { estado: 'confirmar' }); // nada entrou na conversa: o pedido continua esperando, e quem está no PC vê o motivo
      throw e;
    }
  }
  function recusar(id) { const p = pendente(id); store.auditar('pedido', 'recusado:' + id, p.aparelho); trocar(p, { estado: 'recusado', texto: undefined }); }
  // acesso retirado: o que ainda não começou não começa mais. Resposta já iniciada continua com o computador.
  // Pedido de vídeo: a retirada é gravada aqui antes de mexer na edição, e fica por concluir até o diário da edição guardar.
  function retirar(teste) {
    try { L(); } catch (e) { adiados.push(teste); logger('celular: retirar pedido: ' + e.message); throw store.parar(e); }
    tirarDe(teste);
    const e = concluirRetiradas();
    if (e) throw store.parar(e);
  }
  function concluirRetiradas() {
    let erro = null;
    for (const p of lista.filter((x) => x.retirada && !encerrado(x))) {
      try { tirar(achar(p.id), { retirada: undefined, ...retirarVideo(p) }); }
      catch (e) { erro = e; logger('celular: retirar pedido de vídeo: ' + (e.code || e.message)); }
    }
    return erro;
  }
  function retirarVideo(p) {
    const j = video.job(p.item), x = j && video.pedidoDe(p.item, p.id);
    if (!x || x.status === 'feito') return x ? { estado: 'enviado', pedido: x.id, fim: 'concluido' } : { estado: 'retirado' };
    const exec = j.execucao?.pedidoId === x.id ? j.execucao : null, t = exec?.mensagem && j.chatSessionId ? chat.pedido(j.chatSessionId, exec.mensagem) : null;
    const comecou = (t?.runs || []).map((r) => chat.cancelarSeNaoComecou(j.chatSessionId, r.id)).some(Boolean) || (!!exec && video.estado(j).estado === 'running');
    if (comecou) return { comecou: true }; // continua com o computador, como a resposta de chat que já começou
    video.retirarPedido(p.item, x.id);
    return { estado: 'enviado', pedido: x.id, fim: 'cancelado' };
  }
  // este pedido de vídeo ainda pode ser aplicado? Perguntado pela edição ao reservar e pelo chat ao receber e ao abrir o turno
  function confereVideo(item, id) {
    const nao = { code: 'remote_revoked', cancela: true, message: 'O celular que pediu esta correção não tem mais acesso a esta edição. Se quiser aplicar, copie o texto e peça pelo computador.' };
    try { const p = achar(id); return p && p.tipo === 'video' && p.item === item && !p.retirada && !p.fim && !FINAIS.includes(p.estado) && podeMandar(p.aparelho, 'video', item) ? null : nao; }
    catch (e) { logger('celular: conferir pedido: ' + e.message); return nao; }
  }
  video.guardarOrigem?.(confereVideo);
  chat.guardar?.((conversa, mensagem) => { const x = video.origemDoTurno?.(mensagem); return x ? { confere: () => confereVideo(x.item, x.clienteId) } : null; });
  function tirarDe(teste) {
    const todos = lista.slice();
    for (const p0 of todos) {
      if (encerrado(p0) || !teste(p0)) continue;
      try {
        const p = atual(p0);
        if (p.estado === 'confirmar') tirar(p, { estado: 'retirado', texto: undefined });
        else if (p.estado === 'enviado' && p.tipo === 'chat') for (const r of p.runs) chat.cancelarSeNaoComecou(p.item, r.id);
        else if (p.estado === 'enviado' && p.tipo === 'video') tirar(p, { retirada: true });
      } catch (e) { logger('celular: retirar pedido: ' + (e.code || e.message)); }
    }
  }
  return { mensagem, pedidoVideo, cancelar, decidir, doAparelho, ehMeu, aguardando, confirmar, recusar, retirar,
    ouvir(f) { ouvintes.add(f); return () => ouvintes.delete(f); } };
};
const FIM_VISTA = new Set(['concluido', 'falhou', 'cancelado', 'interrompido']);
module.exports.MOTIVOS = MOTIVOS;
module.exports.TEXTO = TEXTO;
