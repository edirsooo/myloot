// Clientes (mini CRM): contatos, status do funil, atalhos (WhatsApp, e-mail, Instagram, Trello, pasta)
// e tudo o que é do cliente junto: tarefas e itens da Biblioteca ligados a ele.
(function () {
  const { esc, $, $$ } = M;
  M.pages = M.pages || {};
  // colunas do funil (status): ficam em db.cliCols e a pessoa cria, renomeia, troca a cor, reordena e apaga, como listas do Trello
  const PADRAO = [
    { id: 'prospect', name: 'Prospect', em: '🎯', color: '#ffbe46', ord: 0 },
    { id: 'ativo', name: 'Ativo', em: '🟢', color: '#3cffaa', ord: 1 },
    { id: 'pausado', name: 'Pausado', em: '⏸️', color: '#3ad7ff', ord: 2 },
    { id: 'encerrado', name: 'Encerrado', em: '📁', color: '#9aa3c9', ord: 3 },
  ];
  const CORES = ['#ffbe46', '#3cffaa', '#3ad7ff', '#9aa3c9', '#ff7e00', '#ff5c8a', '#b388ff', '#7cd34b', '#ffe066', '#5c7cfa'];
  M.cliCols = () => {
    if (!Array.isArray(M.db.cliCols) || !M.db.cliCols.length) M.db.cliCols = PADRAO.map((o) => Object.assign({}, o));
    return M.db.cliCols.slice().sort((a, b) => (a.ord || 0) - (b.ord || 0));
  };
  Object.defineProperty(M, 'CST', { get: () => M.cliCols(), configurable: true });
  // cliente com status que não é mais coluna (ex.: coluna apagada em outro aparelho) aparece na primeira coluna
  const cst = (id) => { const L = M.cliCols(); return L.find((s) => s.id === id) || L[0]; };
  const colDe = (c) => cst(c.status).id;
  const reordena = (L) => { L.forEach((s, i) => { if (s.ord !== i) { s.ord = i; s.updated = Date.now(); } }); };

  M.editarColuna = (col) => {
    const nova = !col, L = M.cliCols();
    const s = col || { em: '📌', name: '', color: CORES[L.length % CORES.length] };
    const m = M.modal(`<div class="modal-h"><h2>${nova ? M.uiIc('novo', '＋') + ' Nova coluna' : M.uiIc('editar', '✏️') + ' Editar coluna'}</h2><button class="icon-btn" id="x" aria-label="Fechar">${M.uiIc('fechar', '✕', { size: 16 })}</button></div>
      <div class="modal-b">
        <div class="row"><div class="fld" style="flex:none;width:84px"><label for="colEm">Emoji</label><input id="colEm" type="text" maxlength="8" value="${esc(s.em)}" style="text-align:center;font-size:18px"></div>
          <div class="fld" style="flex:1"><label for="colNm">Nome da coluna</label><input id="colNm" type="text" maxlength="40" value="${esc(s.name)}" placeholder="Ex.: Lead, Proposta enviada, Fechado…"></div></div>
        <div class="fld"><label>Cor</label><div class="col-cores" id="colCor">${CORES.map((c) => `<button type="button" class="col-cor ${c === s.color ? 'on' : ''}" data-cor="${c}" style="background:${c}" aria-label="Cor ${c}"></button>`).join('')}<input type="color" id="colCorL" value="${esc(s.color)}" title="Outra cor"></div></div>
        ${nova ? '' : `<div class="row" style="gap:8px"><button class="btn ghost sm" id="colEsq" style="flex:none">${M.uiIc('seta-esq', '◀', { size: 14 })} Mover para a esquerda</button><button class="btn ghost sm" id="colDir" style="flex:none">Mover para a direita ${M.uiIc('seta-dir', '▶', { size: 14 })}</button><span class="grow"></span><button class="btn danger sm" id="colDel" style="flex:none">${M.uiIc('apagar', '🗑️', { size: 15 })} Apagar coluna</button></div>`}
        <div class="row" style="justify-content:flex-end"><button class="btn ghost" id="colCn" style="flex:none">Cancelar</button><button class="btn" id="colOk" style="flex:none">${nova ? M.uiIc('novo', '＋', { size: 15 }) + ' Criar' : M.uiIc('check', '✔', { size: 15 }) + ' Salvar'}</button></div>
      </div>`, { small: true });
    let cor = s.color;
    const pinta = () => m.querySelectorAll('.col-cor').forEach((b) => b.classList.toggle('on', b.dataset.cor === cor));
    $('#colCor', m).onclick = (e) => { const b = e.target.closest('[data-cor]'); if (!b) return; cor = b.dataset.cor; $('#colCorL', m).value = cor; pinta(); };
    $('#colCorL', m).oninput = (e) => { cor = e.target.value; pinta(); };
    $('#x', m).onclick = M.closeModal; $('#colCn', m).onclick = M.closeModal;
    $('#colOk', m).onclick = () => {
      const nm = $('#colNm', m).value.trim(); if (!nm) return M.falta($('#colNm', m), '✍️ Dê um nome à coluna');
      const em = $('#colEm', m).value.trim().replace(/[<>"'&]/g, '');
      if (nova) M.db.cliCols.push({ id: 'col' + M.uid(), name: nm, em, color: cor, ord: L.length, updated: Date.now() });
      else Object.assign(col, { name: nm, em, color: cor, updated: Date.now() });
      M.save(); M.closeModal(); SFX.play('done'); M.toast(nova ? `${em} Coluna “${nm}” criada` : '✅ Coluna salva'); M.render();
    };
    $('#colNm', m).onkeydown = (e) => { if (e.key === 'Enter') $('#colOk', m).click(); };
    if (!nova) {
      const move = (d) => { const i = L.indexOf(col), j = i + d; if (j < 0 || j >= L.length) return; [L[i], L[j]] = [L[j], L[i]]; reordena(L); M.save(); M.closeModal(); SFX.play('drop'); M.render(); };
      $('#colEsq', m).onclick = () => move(-1); $('#colDir', m).onclick = () => move(1);
      $('#colDel', m).onclick = () => { M.closeModal(); apagarColuna(col); };
    }
    setTimeout(() => $('#colNm', m).focus(), 0);
  };

  async function apagarColuna(col) {
    const L = M.cliCols(); if (L.length < 2) return M.toast('⚠️ O funil precisa de pelo menos uma coluna');
    const dentro = (M.db.clients || []).filter((c) => colDe(c) === col.id), outras = L.filter((s) => s !== col);
    let destino = outras[0].id;
    if (dentro.length) {
      destino = await M.escolha(`${dentro.length} cliente${dentro.length > 1 ? 's estão' : ' está'} em “${col.name}”. Para qual coluna ${dentro.length > 1 ? 'eles vão' : 'ele vai'}?`, outras.map((s) => ({ k: s.id, t: `${s.em} ${s.name}` })), `Apagar a coluna “${col.name}”`);
      if (!destino) return;
    } else if (!(await M.confirm(`Apagar a coluna “${col.name}”?`, '🗑️ Apagar'))) return;
    const t = Date.now();
    dentro.forEach((c) => { c.status = destino; c.updated = t; });
    M.db.cliCols = M.db.cliCols.filter((s) => s !== col);
    if (filtro === col.id) filtro = '';
    reordena(M.cliCols());
    M.save(); SFX.play('trash'); M.toast(`🗑️ Coluna “${col.name}” apagada`); M.render();
  }
  M.client = (id) => (M.db.clients || []).find((c) => c.id === id);
  let filtro = '', busca = '', modo = 'cards';

  // ----- atalhos de contato -----
  const soNum = (s) => String(s || '').replace(/\D/g, '');
  const cliHttp = (v, pref) => {
    const s = String(v || '').trim(); if (!s) return '';
    return /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(s) ? M.urlAbre(s) : M.urlOk(pref(s)); // com esquema, só o que é seguro abrir; o campo continua com o texto guardado
  };
  M.cliLinks = (c) => {
    const L = [];
    const w = soNum(c.whats);
    if (w) L.push(['💬', 'WhatsApp', 'https://wa.me/' + (w.length <= 11 ? '55' + w : w), 'chat']);
    if (c.email) { const u = M.urlOk('mailto:' + String(c.email).trim(), true); if (u) L.push(['✉️', 'E-mail', u, 'email']); }
    if (c.insta) { const u = cliHttp(c.insta, (s) => 'https://instagram.com/' + s.replace(/^@/, '')); if (u) L.push(['📸', 'Instagram', u, 'camera']); }
    if (c.site) { const u = cliHttp(c.site, (s) => 'https://' + s); if (u) L.push(['🌐', 'Site', u, 'abrir']); }
    if (c.trello) { const u = cliHttp(c.trello, (s) => 'https://' + s); if (u) L.push(['📋', 'Trello', u, 'trello']); }
    if (c.pasta) { // caminho do computador ou file:/// abre pelo servidor (que só aceita pasta que existe); javascript: e afins ficam só escritos
      const s = String(c.pasta).trim(), esq = /^[a-z][a-z0-9+.-]+:/i.test(s) && !/^file:/i.test(s);
      const u = esq ? M.urlAbre(s) : '#pasta';
      if (u) L.push(['📁', 'Pasta', u, 'pasta']);
    }
    return L;
  };
  const statusIcon = (s) => {
    const padrao = { ativo: '🟢', prospect: '🎯', pausado: '⏸️', encerrado: '📁' };
    return padrao[s.id] === s.em ? M.uiIc('cliente', s.em, { size: 15, cls: 'cli-st-icone' }) : esc(s.em);
  };
  const botoes = (c) => M.cliLinks(c).map(([em, n, u, ic]) => {
    const ico = ic ? M.uiIc(ic, em, { size: 16 }) : em;
    return u === '#pasta'
      ? `<button class="cli-a" data-pasta="${esc(c.id)}" title="Abrir a pasta no computador">${ico}<small>${n}</small></button>`
      : `<a class="cli-a" href="${esc(u)}" target="_blank" rel="noopener" title="${n}">${ico}<small>${n}</small></a>`;
  }).join('');
  M.abrirPastaCliente = async (c) => {
    if (M.remoto) return M.toast('📁 A pasta abre só no computador.');
    try { await M.api('/api/abrir-pasta', { method: 'POST', body: JSON.stringify({ pasta: c.pasta }) }); SFX.play('open'); }
    catch (e) { M.toast('⚠️ ' + e.message); }
  };
  const iniciais = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
  const corDe = (s) => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) % 360; return `hsl(${h} 70% 74%)`; };

  const ESTAGIOS = [
    ['lead', '🎯 Lead', '#ffbe46'], ['proposta', '📄 Proposta', '#3ad7ff'],
    ['negoc', '🤝 Negociação', '#b388ff'], ['ganho', '🏆 Ganho', '#3cffaa'], ['perdido', '❄️ Perdido', '#9aa3c9'],
  ];
  const CANAIS = [
    ['whats', '💬 WhatsApp'], ['email', '✉️ E-mail'], ['call', '📞 Ligação'],
    ['reuniao', '🤝 Reunião'], ['insta', '📸 Instagram'], ['acao', '✅ Ação'], ['outro', '📝 Outro'],
  ];
  const opps = () => M.db.opps || (M.db.opps = []);
  const opcoes = (lista, atual) => lista.map(([id, nome]) => `<option value="${esc(id)}" ${id === atual ? 'selected' : ''}>${esc(nome)}</option>`).join('');
  const estagio = (id) => ESTAGIOS.find(([k]) => k === id) || ESTAGIOS[0];
  M.oppEstagioNome = (id) => estagio(id)[1];
  const nomeCliente = (id) => M.client(id)?.nome || (M.db.trash.some((t) => t.kind === 'client' && t.data.id === id) ? 'Cliente na lixeira' : 'Cliente indisponível');
  const clientesOpcoes = () => (M.db.clients || []).map((c) => [c.id, c.nome || 'Sem nome']);
  const acaoVencida = (c) => c.proxAcao && c.proxAcaoEm && c.proxAcaoEm <= M.today();
  const prazo = (s) => String(s || '').split('-').reverse().join('/');
  const toque = 'min-height:44px;min-width:44px;max-width:100%;white-space:normal;overflow-wrap:anywhere';
  let oppEstagio = '', oppCliente = '', soAcoes = false;

  function acharDuplicatas(c) {
    const normal = (s) => M.norm(s).trim().replace(/\s+/g, ' ');
    const email = (s) => String(s || '').trim().toLowerCase();
    const tel = soNum(c.whats);
    return M.db.clients.filter((x) => x.id !== c.id && (
      ['nome', 'empresa'].some((k) => normal(c[k]) && normal(c[k]) === normal(x[k])) ||
      (email(c.email) && email(c.email) === email(x.email)) ||
      (tel.length >= 8 && tel.slice(-8) === soNum(x.whats).slice(-8))
    ));
  }

  function conversao(o) {
    return (M.db.fin || []).find((f) => f.id === o.finId || f.oppId === o.id);
  }

  M.editarOpp = (orig, cliente = '', voltar = null, rascunho = []) => {
    const o = orig || { client: cliente, titulo: '', valor: 0, estagio: 'lead', previsao: '', obs: '' };
    const clientes = clientesOpcoes();
    if (o.client && !M.client(o.client)) clientes.push([o.client, nomeCliente(o.client)]);
    const f = orig && conversao(orig);
    const m = M.modal(`<div class="modal-h"><h2>${orig ? 'Editar oportunidade' : 'Nova oportunidade'}</h2><button class="icon-btn" id="x" aria-label="Fechar">✕</button></div>
      <form class="modal-b" id="oppForm">
        <div class="fld"><label for="oppTitulo">Título</label><input id="oppTitulo" required value="${esc(o.titulo)}"></div>
        <div class="fld"><label for="oppCli">Cliente</label><select id="oppCli" required>${opcoes([['', 'Selecione um cliente'], ...clientes], o.client)}</select></div>
        <div class="fld"><label for="oppEst">Estágio</label><select id="oppEst">${opcoes(ESTAGIOS, o.estagio)}</select></div>
        <div class="row" style="flex-wrap:wrap"><div class="fld"><label for="oppValor">Valor (R$)</label><input id="oppValor" inputmode="decimal" value="${esc((Number(o.valor) || 0).toFixed(2).replace('.', ','))}"></div>
        <div class="fld"><label for="oppData">Previsão</label><input id="oppData" type="date" value="${esc(o.previsao)}"></div></div>
        <div class="fld"><label for="oppObs">Observações</label><textarea id="oppObs">${esc(o.obs)}</textarea></div>
        <div class="row" style="flex-wrap:wrap">${orig ? `<button type="button" class="btn ghost" id="oppFin" style="${toque}">${f ? '💰 Lançado ✔ (abrir)' : '💰 Gerar lançamento'}</button>` : ''}
          ${orig && M.LIXO?.opp === 'opps' ? `<button type="button" class="btn danger" id="oppLixo" style="${toque}">🗑️ Mandar para a lixeira</button>` : ''}
          <button class="btn" style="${toque}">Salvar oportunidade</button></div>
      </form>`, { small: true, onClose: () => { M.render(); if (voltar) voltar(); } });
    $('#x', m).onclick = M.closeModal;
    const campos = $$('#oppForm input, #oppForm select, #oppForm textarea', m);
    const iniciais = campos.map((el) => el.value);
    for (const [id, valor] of rascunho) $('#' + id, m).value = valor;
    if (rascunho.length) M.marcarSujo();
    function salvarDados() {
      const form = $('#oppForm', m);
      if (!form.reportValidity()) return;
      const titulo = $('#oppTitulo', m).value.trim(), valor = M.lerValor($('#oppValor', m).value);
      if (!titulo) return M.falta($('#oppTitulo', m), 'Dê um título à oportunidade');
      if (valor < 0) return M.falta($('#oppValor', m), 'Informe um valor a partir de zero');
      const agora = Date.now();
      const atual = orig ? opps().find((x) => x.id === orig.id) : { id: M.uid(), created: agora, finId: '' };
      if (!atual) { M.toast('Esta oportunidade não está mais disponível'); return; }
      Object.assign(atual, { titulo, valor, client: $('#oppCli', m).value, estagio: $('#oppEst', m).value,
        previsao: $('#oppData', m).value, obs: $('#oppObs', m).value.trim(), updated: agora });
      if (!orig) opps().push(atual);
      return atual;
    }
    $('#oppForm', m).onsubmit = (e) => { e.preventDefault(); if (salvarDados()) { M.save(); M.closeModal(); } };
    const lixeira = $('#oppLixo', m);
    if (lixeira) lixeira.onclick = () => {
      const atual = opps().find((x) => x.id === orig.id);
      if (!atual) return;
      M.paraLixeira('opp', atual); M.save(); M.hist.registrarAgora(true); M.closeModal();
    };
    if (orig) $('#oppFin', m).onclick = () => {
      const existente = conversao(orig);
      if (existente) {
        const digitado = campos.filter((el, i) => el.value !== iniciais[i]).map((el) => [el.id, el.value]);
        M.finEditar(existente, { onClose: () => {
          const atual = opps().find((x) => x.id === orig.id);
          if (atual || digitado.length) M.editarOpp(atual, orig.client, voltar, digitado);
          else { M.render(); if (voltar) voltar(); }
        } });
        return;
      }
      M.hist.registrarAgora(false);
      const atual = salvarDados();
      if (!atual) return;
      // As edições da ficha ficam salvas mesmo se a conversão for desfeita.
      M.hist.registrarAgora(false);
      const fin = { id: M.uid(), escopo: 'empresa', tipo: 'entrada', desc: atual.titulo, valor: atual.valor,
        data: atual.previsao || M.today(), pago: false, pagoEm: '', cat: 'Serviço / cliente',
        client: atual.client, forma: '', serie: '', parc: '', obs: 'Convertido da oportunidade: ' + atual.titulo, oppId: atual.id };
      (M.db.fin || (M.db.fin = [])).push(fin);
      atual.finId = fin.id;
      if (!['ganho', 'perdido'].includes(atual.estagio)) atual.estagio = 'ganho';
      M.save(); M.hist.registrarAgora(true); M.closeModal();
    };
  };

  function linhaOpp(o, ficha = false) {
    return `<button class="btn ghost" type="button" data-opp="${esc(o.id)}" draggable="${!ficha}" style="${toque};display:block;width:100%;margin:6px 0;text-align:left">
      <b>${esc(o.titulo || 'Oportunidade')}</b> · ${M.reais(o.valor)}<br><small>${esc(ficha ? estagio(o.estagio)[1] : nomeCliente(o.client))}${o.previsao ? ' · ' + esc(prazo(o.previsao)) : ''}</small></button>`;
  }

  function visoes() {
    return `<div class="seg" id="cliV" style="display:flex;flex-wrap:wrap">${[['cards', M.uiIc('grade', '▦', { size: 16 }) + ' Cartões'], ['funil', M.uiIc('quadro', '▥', { size: 16 }) + ' Funil'], ['opps', M.uiIc('fin', '💼', { size: 16 }) + ' Oportunidades']].map(([k, n]) =>
      `<button type="button" data-v="${k}" class="${modo === k ? 'on' : ''}" style="${toque};flex:0 0 auto;white-space:nowrap">${n}</button>`).join('')}</div>`;
  }

  function ligaVisoes(v) {
    $('#cliV', v).onclick = (e) => {
      const b = e.target.closest('[data-v]');
      if (b) { modo = b.dataset.v; SFX.play('click'); M.render(); }
    };
  }

  function quadroOpps(v) {
    const todos = opps().filter((o) => !oppCliente || o.client === oppCliente);
    const clientes = new Map([...clientesOpcoes(), ...opps().filter((o) => !M.client(o.client) && o.client).map((o) => [o.client, nomeCliente(o.client)])]);
    v.innerHTML = `<div class="toolbar" style="flex-wrap:wrap">${visoes()}<button class="btn" id="oppNovo" style="${toque}">${M.uiIc('novo', '＋', { size: 15 })} Nova oportunidade</button></div>
      <div class="toolbar" style="flex-wrap:wrap">
        <label style="min-width:0;max-width:100%">Estágio<br><select id="oppFiltroEst" style="${toque}">${opcoes([['', 'Todos'], ...ESTAGIOS], oppEstagio)}</select></label>
        <label style="min-width:0;max-width:100%">Cliente<br><select id="oppFiltroCli" style="${toque}">${opcoes([['', 'Todos'], ...clientes], oppCliente)}</select></label>
      </div>
      <div class="toolbar" style="flex-wrap:wrap">${ESTAGIOS.map(([id, nome]) => {
        const L = todos.filter((o) => estagio(o.estagio)[0] === id);
        return `<span class="tag">${nome} · ${L.length} · ${M.reais(L.reduce((s, o) => s + Math.round(o.valor * 100), 0) / 100)}</span>`;
      }).join('')}</div>
      <div class="board">${ESTAGIOS.filter(([id]) => !oppEstagio || id === oppEstagio).map(([id, nome, cor]) =>
        `<div class="col" data-opp-est="${id}" style="--c:${cor}"><h4 class="col-h">${nome}</h4><div class="cards">${todos.filter((o) => estagio(o.estagio)[0] === id).map((o) => linhaOpp(o)).join('')}</div></div>`).join('')}</div>`;
    ligaVisoes(v);
    $('#oppNovo', v).onclick = () => M.db.clients.length ? M.editarOpp(null, oppCliente) : M.toast('Cadastre um cliente para criar a oportunidade');
    $('#oppFiltroEst', v).onchange = (e) => { oppEstagio = e.target.value; M.render(); };
    $('#oppFiltroCli', v).onchange = (e) => { oppCliente = e.target.value; M.render(); };
    v.onclick = (e) => {
      const b = e.target.closest('[data-opp]');
      if (b) M.editarOpp(opps().find((o) => o.id === b.dataset.opp));
    };
    v.oncontextmenu = null;
    let drag = '';
    v.ondragstart = (e) => {
      drag = e.target.closest('[data-opp]')?.dataset.opp || '';
      if (drag) e.dataTransfer.setData('text/plain', drag);
    };
    v.ondragover = (e) => { if (drag && e.target.closest('[data-opp-est]')) e.preventDefault(); };
    v.ondragend = () => { drag = ''; };
    v.ondrop = (e) => {
      const col = e.target.closest('[data-opp-est]'), o = opps().find((x) => x.id === drag);
      if (!col || !o) return;
      e.preventDefault();
      if (o.estagio !== col.dataset.oppEst) {
        o.estagio = col.dataset.oppEst; o.updated = Date.now(); M.save(); M.render();
      }
    };
  }

  function crmFicha(c, contato) {
    const contatos = Array.isArray(c.contatos) ? c.contatos : [];
    return `<section class="panel" style="margin:10px 0;overflow-wrap:anywhere">
      <h4>${M.uiIc('proxima', '⏭️')} Próxima ação</h4>
      <div class="fld"><label for="acaoTexto">O que fazer</label><input id="acaoTexto" data-k="proxAcao" value="${esc(c.proxAcao)}"></div>
      <div class="row" style="flex-wrap:wrap"><div class="fld"><label for="acaoData">Prazo</label><input id="acaoData" type="date" data-k="proxAcaoEm" value="${esc(c.proxAcaoEm)}"></div>
        <button class="btn ghost" id="acaoOk" style="${toque}" ${String(c.proxAcao || '').trim() ? '' : 'disabled'}>${M.uiIc('check', '✔')} Concluir ação</button></div>
      <h4>${M.uiIc('conversa', '💬')} Histórico de contatos</h4>
      <div class="row" style="flex-wrap:wrap"><div class="fld"><label for="contCanal">Canal</label><select id="contCanal">${opcoes(CANAIS, contato.canal)}</select></div>
        <div class="fld"><label for="contData">Data e hora (vazio = agora)</label><input type="datetime-local" id="contData" value="${esc(contato.em)}"></div></div>
      <div class="fld"><label for="contResumo">Resumo do contato</label><textarea id="contResumo">${esc(contato.resumo)}</textarea></div>
      <button class="btn ghost" id="contOk" style="${toque}">＋ Registrar</button>
      <ul style="padding-inline-start:20px">${contatos.slice().sort((a, b) => b.em - a.em).map((x) => `<li>
        <b>${(CANAIS.find(([id]) => id === x.canal) || CANAIS.at(-1))[1]}</b>
        <small>${esc(new Date(x.em).toLocaleString('pt-BR'))}</small><br>${esc(x.resumo)}
        <button class="btn ghost" data-cont-del="${esc(x.id)}" aria-label="Remover contato" style="${toque}">🗑️</button></li>`).join('')}</ul>
      <h4>${M.uiIc('fin', '💼', { size: 16 })} Oportunidades</h4>
      ${opps().filter((o) => o.client === c.id).map((o) => linhaOpp(o, true)).join('')}
      <button class="btn ghost" id="cOppNovo" style="${toque}">＋ Nova oportunidade</button>
    </section>`;
  }

  function cardHTML(c) {
    const s = cst(c.status), tA = M.db.tasks.filter((t) => t.client === c.id && M.tarefaPendente(t)).length, nI = M.db.items.filter((i) => i.client === c.id).length;
    // quanto falta receber desse cliente (e se tem atrasado): aparece no cartão para cobrar sem abrir a ficha
    const hoje = M.today(), valeF = M.valem('fin'), aReceber = (M.db.fin || []).filter((f) => f.client === c.id && f.tipo === 'entrada' && valeF.has(f.id) && FIN_CALC.emAberto(f));
    const somaR = aReceber.reduce((x, f) => x + FIN_CALC.faltaCentavos(f), 0) / 100, atrasado = aReceber.some((f) => f.data < hoje);
    return `<div class="card cli" data-cli="${esc(c.id)}" draggable="true" style="--c:${s.color}">
      <div class="top"><span class="av" style="background:${corDe(c.nome)}">${esc(iniciais(c.nome))}</span><div style="min-width:0;flex:1"><h3>${esc(c.nome || 'Sem nome')}</h3>${c.empresa ? `<p class="cli-empresa">${esc(c.empresa)}</p>` : ''}</div><span class="badge">${statusIcon(s)} ${esc(s.name)}</span></div>
      <div class="meta">${c.rascunho ? `<span class="tag rasc" title="Tem alterações não salvas. Abra para salvar ou descartar.">${M.uiIc('editar', '📝', { size: 13 })} rascunho</span>` : ''}${tA ? `<span class="mi">${M.uiIc('tasks', '✅', { size: 13 })} ${tA} tarefa${tA > 1 ? 's' : ''}</span>` : ''}${nI ? `<span class="mi">${M.uiIc('lib', '📦', { size: 13 })} ${nI} ite${nI > 1 ? 'ns' : 'm'}</span>` : ''}${somaR ? `<span class="mi ${atrasado ? 'atras' : ''}" title="${atrasado ? 'Tem recebimento atrasado' : 'Recebimentos em aberto'}">${M.uiIc('fin', '💰', { size: 13 })} ${M.reais ? M.reais(somaR) : somaR} a receber${atrasado ? ' · atrasado' : ''}</span>` : ''}${c.tags.slice(0, 3).map((x) => `<span class="tag">#${esc(x)}</span>`).join('')}</div>
      ${c.proxAcao ? `<div class="meta"><span class="tag mi ${acaoVencida(c) && c.proxAcaoEm < hoje ? 'atras' : ''}" style="white-space:normal;overflow-wrap:anywhere;${c.proxAcaoEm === hoje ? 'color:var(--accent,#b77900)' : ''}">${M.uiIc('proxima', '⏭️', { size: 13 })} ${esc(c.proxAcao)}${c.proxAcaoEm ? ' · ' + esc(prazo(c.proxAcaoEm)) : ''}</span></div>` : ''}
      ${M.cliLinks(c).length ? `<div class="cli-bar">${botoes(c)}</div>` : ''}<div class="cli-abrir"><span>Abrir ficha →</span><button type="button" class="cli-del" data-del="${esc(c.id)}" title="Mandar para a lixeira" aria-label="Mandar ${esc(c.nome || 'cliente')} para a lixeira">${M.uiIc('apagar', '🗑️', { size: 16 })}</button></div></div>`;
  }

  M.pages.clients = () => {
    const v = $('#view'), C = M.db.clients || (M.db.clients = []);
    if (modo === 'opps') return quadroOpps(v);
    const q = M.norm(busca);
    const COLS = M.cliCols();
    if (filtro && !COLS.some((s) => s.id === filtro)) filtro = '';
    const L = C.filter((c) => (!soAcoes || acaoVencida(c)) && (!filtro || colDe(c) === filtro) && (!q || M.norm([c.nome, c.empresa, c.email, c.insta, c.notas, c.tags.join(' ')].join(' ')).includes(q)))
      .sort((a, b) => b.updated - a.updated);
    const cnt = (id) => C.filter((c) => colDe(c) === id).length;
    v.innerHTML = `
      <div class="hotbar" id="cliF" data-lab="Status"><div class="slot ${!filtro ? 'on' : ''}" data-f="">${M.uiIc('clients', '👥', { size: 16 })} Todos <span class="n">${C.length}</span></div>${COLS.map((s) => `<div class="slot ${filtro === s.id ? 'on' : ''}" data-f="${esc(s.id)}" style="--c:${s.color}">${statusIcon(s)} ${esc(s.name)} <span class="n">${cnt(s.id)}</span></div>`).join('')}<div class="slot col-mais" data-colnova="1" title="Criar uma coluna nova no funil">${M.uiIc('novo', '＋', { size: 15 })} Coluna</div></div>
      <div class="toolbar"><button class="btn" id="cliNovo">${M.uiIc('novo', '＋', { size: 16 })} Novo cliente</button>${M.opcBtn('cliCampos', 'Campos da ficha')}
        <input class="search" id="cliQ" type="search" placeholder="Buscar cliente…" value="${esc(busca)}">
        <button class="btn ghost" id="cliAcao" style="${toque}" aria-pressed="${soAcoes}"><span class="mc-voxel" style="display:contents">⏰ Ação hoje/atrasada</span><span class="mc-icon" hidden>${window.Icone?.('relogio', { size: 16 }) || ''} Ação hoje/atrasada</span></button><span class="grow"></span><div class="cli-visao" style="max-width:100%;flex-wrap:wrap">${visoes()}${M.hint('Cartões: todos os clientes lado a lado. Funil: uma coluna por status, como no Trello. Arraste o cliente de uma coluna para outra; crie colunas em “＋ Nova coluna”, edite ou apague no ⋯ da coluna e arraste o título para mudar a ordem.')}</div></div>
      <div id="cliRes">${!C.length ? `<div class="empty"><div class="big">${M.uiIc('clients', '👥', { size: 28 })}</div><h3>Nenhum cliente ainda</h3><p>Guarde contato, status, link do Trello e a pasta de cada cliente,<br>e junte as tarefas e os itens dele num lugar só.</p><button class="btn" data-novo="1" style="margin-top:12px">${M.uiIc('novo', '＋', { size: 16 })} Cadastrar o primeiro</button></div>`
        : modo === 'funil' ? `<div class="board">${COLS.map((s) => { const cs = L.filter((c) => colDe(c) === s.id); return `<div class="col" data-col="${esc(s.id)}" style="--c:${s.color}"><h4 class="col-h" data-colh="${esc(s.id)}" draggable="true" title="Arraste para mudar a ordem"><span class="col-nm">${statusIcon(s)} ${esc(s.name)}</span><span class="n">${cs.length}</span><button type="button" class="col-mn" data-coled="${esc(s.id)}" title="Editar, mover ou apagar a coluna" aria-label="Opções da coluna ${esc(s.name)}">${M.uiIc('mais', '⋯', { size: 16 })}</button></h4><div class="cards">${cs.map(cardHTML).join('')}</div><button type="button" class="col-add" data-novo-em="${esc(s.id)}">${M.uiIc('novo', '＋', { size: 14 })} Cliente aqui</button></div>`; }).join('')}<div class="col col-nova"><button type="button" class="btn ghost" data-colnova="1">${M.uiIc('novo', '＋', { size: 15 })} Nova coluna</button></div></div>`
        : L.length ? `<div class="grid">${L.map(cardHTML).join('')}${L.length < 4 ? `<div class="cli-dica">${M.uiIc('info', '💡', { size: 16 })} <span><b>Dica:</b> abra a ficha para ver as tarefas, os materiais e os pagamentos do cliente.</span></div>` : ''}</div>` : `<div class="empty"><div class="big">${M.uiIc('buscar', '🔎', { size: 28 })}</div><h3>Ninguém encontrado</h3></div>`}</div>`;
    $('#cliF').onclick = (e) => { const x = e.target.closest('[data-f]'); if (!x) return; filtro = x.dataset.f; SFX.play('click'); M.render(); };
    $('#cliQ').oninput = (e) => { busca = e.target.value; const p = e.target.selectionStart; M.render(); const i = $('#cliQ'); i.focus(); i.setSelectionRange(p, p); };
    ligaVisoes(v);
    $('#cliAcao', v).onclick = () => { soAcoes = !soAcoes; M.render(); };
    $('#cliNovo').onclick = () => M.novoCliente();
    v.onclick = (e) => {
      if (e.target.closest('[data-novo]')) return M.novoCliente();
      if (e.target.closest('[data-colnova]')) return M.editarColuna();
      const ne = e.target.closest('[data-novo-em]'); if (ne) return M.novoCliente({ status: ne.dataset.novoEm });
      const ce = e.target.closest('[data-coled]'); if (ce) { e.stopPropagation(); return colMenu(e, ce.dataset.coled); }
      const dl = e.target.closest('[data-del]'); if (dl) { e.stopPropagation(); const c = M.client(dl.dataset.del); if (c) M.trashClient(c); return; }
      const pa = e.target.closest('[data-pasta]'); if (pa) { e.stopPropagation(); return M.abrirPastaCliente(M.client(pa.dataset.pasta)); }
      if (e.target.closest('a')) return;
      const c = e.target.closest('[data-cli]'); if (c) M.openClient(c.dataset.cli);
    };
    v.oncontextmenu = (e) => {
      const h = e.target.closest('[data-colh]'); if (h) return colMenu(e, h.dataset.colh);
      const c = e.target.closest('[data-cli]'); if (c) M.clientMenu(e, M.client(c.dataset.cli));
    };
    let drag = null, dragCol = null;
    v.ondragstart = (e) => {
      const c = e.target.closest('[data-cli]'); if (c) { drag = c.dataset.cli; e.dataTransfer.setData('text/x-myloot', drag); return; }
      const h = e.target.closest('[data-colh]'); if (h) { dragCol = h.dataset.colh; e.dataTransfer.setData('text/x-myloot-col', dragCol); }
    };
    v.ondragover = (e) => { const col = e.target.closest('.col[data-col]'); if (col && (drag || dragCol)) { e.preventDefault(); $$('.col.over').forEach((x) => x.classList.remove('over')); col.classList.add('over'); } };
    v.ondrop = (e) => {
      const col = e.target.closest('.col[data-col]'); if (!col || !(drag || dragCol)) return; e.preventDefault();
      if (dragCol) { // muda a ordem das colunas: a arrastada entra no lugar da coluna onde foi solta
        const L = M.cliCols(), a = L.findIndex((s) => s.id === dragCol), b = L.findIndex((s) => s.id === col.dataset.col); dragCol = null;
        if (a >= 0 && b >= 0 && a !== b) { const [s] = L.splice(a, 1); L.splice(b, 0, s); reordena(L); M.save(); SFX.play('drop'); }
        return M.render();
      }
      const c = M.client(drag); drag = null;
      if (c && colDe(c) !== col.dataset.col) { c.status = col.dataset.col; c.updated = Date.now(); M.save(); SFX.play('drop'); M.toast(`${cst(c.status).em} ${c.nome}: ${cst(c.status).name}`); }
      M.render();
    };
    v.ondragend = () => { drag = null; dragCol = null; $$('.col.over').forEach((x) => x.classList.remove('over')); };
  };

  function colMenu(e, id) {
    const L = M.cliCols(), s = L.find((x) => x.id === id); if (!s) return;
    const i = L.indexOf(s);
    const move = (d) => { [L[i], L[i + d]] = [L[i + d], L[i]]; reordena(L); M.save(); SFX.play('drop'); M.render(); };
    M.ctxMenu(e, [
      { em: '✏️', t: 'Editar nome, emoji e cor', fn: () => M.editarColuna(s) },
      { em: '＋', t: 'Novo cliente nesta coluna', fn: () => M.novoCliente({ status: s.id }) },
      ...(i > 0 ? [{ em: '◀', t: 'Mover para a esquerda', fn: () => move(-1) }] : []),
      ...(i < L.length - 1 ? [{ em: '▶', t: 'Mover para a direita', fn: () => move(1) }] : []),
      { em: '➕', t: 'Nova coluna', fn: () => M.editarColuna() },
      '-', { em: '🗑️', t: 'Apagar coluna', fn: () => apagarColuna(s) },
    ]);
  };

  let novoAberto = null; // cliente recém-criado com a ficha ainda aberta (mostra "Descartar")
  M.novoCliente = (o) => {
    const t = Date.now();
    const L = M.cliCols(), pad = (L.find((s) => s.id === filtro) || L.find((s) => s.id === 'ativo') || L[0]).id;
    const c = Object.assign({ id: M.uid(), nome: '', empresa: '', status: pad, email: '', whats: '', insta: '', site: '', trello: '', pasta: '', notas: '', tags: [], created: t, updated: t, _novo: true }, o);
    (M.db.clients || (M.db.clients = [])).push(c);
    novoAberto = c.id;
    M.openClient(c.id);
  };

  M.clientMenu = (e, c) => {
    if (!c) return;
    M.ctxMenu(e, [
      { em: '📂', t: 'Abrir', fn: () => M.openClient(c.id) },
      ...M.cliLinks(c).map(([em, n, u]) => ({ em, t: 'Abrir ' + n, fn: () => { if (u === '#pasta') return M.abrirPastaCliente(c); open(u, '_blank', 'noopener'); } })),
      { em: '📤', t: 'Enviar para o Trello', fn: () => enviarTrello(c) },
      '-', { sub: 'Mudar status' }, ...M.CST.filter((s) => s.id !== colDe(c)).map((s) => ({ em: s.em, t: s.name, fn: () => { c.status = s.id; c.updated = Date.now(); M.save(); M.render(); } })),
      '-', { em: '🗑️', t: 'Mandar para a lixeira', fn: () => M.trashClient(c) },
    ]);
  };
  async function enviarTrello(c) {
    try { const r = await M.api('/api/int/trello/enviar', { method: 'POST', body: JSON.stringify({ cliente: c.id }) }); SFX.play('done'); M.toast('📤 Cliente enviado para o Trello'); const uOk = M.urlOk(r.url); if (uOk) open(uOk, '_blank', 'noopener'); }
    catch (e) { M.toast('⚠️ ' + e.message); }
  }
  // manda para a Lixeira já com a versão que está na tela (sem rascunho pendurado) e confere que saiu da lista
  M.trashClient = (c) => {
    if (!c) return;
    M.rasc.salvar(c); delete c._novo;
    M.paraLixeira('client', c);
    M.db.clients = M.db.clients.filter((x) => x !== c && x.id !== c.id);
    M.save(); SFX.play('trash'); M.toast(`🗑️ ${c.nome || 'Cliente'} foi para a lixeira`, () => M.restoreFromTrash(c.id, true)); M.render();
  };

  // ----- ficha do cliente -----
  M.openClient = (id) => {
    const c = M.client(id); if (!c) return;
    M.cliAberto = c.id;
    SFX.play('open');
    let base = M.rasc.abrir(c); // traz de volta o rascunho guardado (se houver) e tira a foto da versão salva
    const contato = { canal: 'whats', em: '', resumo: '' };
    const abrirOpp = (o) => {
      if (!c.nome.trim()) return M.falta($('#cNome', m), 'Dê um nome ao cliente primeiro');
      M.closeModal();
      M.editarOpp(o, c.id, () => M.openClient(c.id));
    };
    M.arruma('client', c); if (!c._salvo) base = M.rasc.foto(c);
    const touch = () => { if (novoAberto !== c.id) M.rasc.tocar(c, base); c.updated = Date.now(); delete c._novo; M.save(); M.rodapePinta(m, c, novoAberto === c.id); };
    const m = M.modal('<div></div>', { onClose: () => {
      M.cliAberto = null;
      const eraNovo = novoAberto === c.id; novoAberto = null;
      if (c._novo && !c.nome.trim()) M.db.clients = M.db.clients.filter((x) => x !== c);
      else if (eraNovo && M.db.clients.includes(c)) M.toast('✅ Cliente salvo'); // fechou no ✕: avisa que ficou guardado
      // cliente que já existia e foi mudado sem "Salvar": fica a versão antiga e as mudanças viram rascunho
      if (!eraNovo && M.db.clients.includes(c) && M.rasc.guardar(c)) M.toast('📝 Alterações guardadas como rascunho. Abra a ficha de novo para salvar ou descartar.');
      delete c._novo; M.save(); M.render();
    } });
    m.classList.add('cli-ficha');
    m.setAttribute('aria-labelledby', 'clienteTituloJanela');
    const oc = M.db.settings.cliOcultos || []; // campos prontos que a pessoa escondeu (o que já estava escrito continua guardado)
    const campo = (k, lbl, ph, tipo) => oc.includes(k) && !c[k] ? '' : `<div class="fld"><label for="cf_${k}">${lbl}</label><input type="${tipo || 'text'}" id="cf_${k}" data-k="${k}" value="${esc(c[k])}" placeholder="${ph}"></div>`;
    const TIPO_IN = { texto: 'text', numero: 'text', data: 'date', link: 'url' };
    const extras = () => M.opc('cliCampos').map((f) => { const val = (c.extra || {})[f.id] || ''; const link = f.tipo === 'link' && /^https?:\/\//i.test(val) ? ` <a href="${esc(val)}" target="_blank" rel="noopener" title="Abrir">↗</a>` : ''; return `<div class="fld"><label for="cx_${esc(f.id)}">${document.documentElement.dataset.visual === 'modern' ? '' : esc(f.em) + ' '}${esc(f.name)}${link}</label><input type="${TIPO_IN[f.tipo] || 'text'}" ${f.tipo === 'numero' ? 'inputmode="decimal"' : ''} id="cx_${esc(f.id)}" data-x="${esc(f.id)}" value="${esc(f.tipo === 'data' ? M.dia(val) : val)}">${f.tipo === 'data' ? M.cru(val, M.dia(val)) : ''}</div>`; }).join('');
    // redesenha a ficha (atalhos de contato, cabeçalho) sem perder o campo em que a pessoa entrou com Tab ou clique
    const redesenha = () => setTimeout(() => {
      if (!m.isConnected) return;
      const rolagem = $('.modal-b', m).scrollTop;
      const f = document.activeElement, id = f && m.contains(f) && f.id, pos = f && typeof f.selectionStart === 'number' ? f.selectionStart : null;
      draw();
      $('.modal-b', m).scrollTop = rolagem;
      const e = id && m.querySelector('#' + CSS.escape(id));
      if (e) { e.focus(); if (pos != null) try { e.setSelectionRange(pos, pos); } catch (_) {} }
    }, 0);
    if (novoAberto !== c.id) M.versaoGuardar('client', c); // como a ficha estava ao abrir
    function draw() {
      const s = cst(c.status);
      const ts = M.db.tasks.filter((t) => t.client === c.id).sort((a, b) => a.done - b.done || (M.diaOrd(a.date) || '9').localeCompare(M.diaOrd(b.date) || '9'));
      const its = M.db.items.filter((i) => i.client === c.id).sort((a, b) => b.updated - a.updated);
      const soltos = M.db.items.filter((i) => !i.client && !i.modelo);
      m.innerHTML = `
        <div class="modal-h" style="border-bottom-color:${s.color}"><span class="av" aria-hidden="true" style="background:${corDe(c.nome)}">${c.nome.trim() ? esc(iniciais(c.nome)) : M.uiIc('cliente', '?', { size: 18 })}</span><h2 id="clienteTituloJanela">${esc(c.nome || 'Novo cliente')}</h2>
          ${novoAberto === c.id ? '' : `<button class="icon-btn" id="cVer" title="Versões anteriores desta ficha" aria-label="Versões anteriores">${M.uiIc('historico', '🕘', { size: 16 })}</button>`}<button class="icon-btn" id="cDel" title="Lixeira" aria-label="Mandar para a lixeira">${M.uiIc('apagar', '🗑️', { size: 16 })}</button><button class="icon-btn" id="cX" title="Fechar (Esc)" aria-label="Fechar">${M.uiIc('fechar', '✕', { size: 16 })}</button></div>
        <div class="modal-b">
          <div class="fld"><input class="title-in" id="cNome" type="text" aria-label="Nome do cliente" placeholder="Nome do cliente" value="${esc(c.nome)}"></div>
          <div class="types" id="cSt" role="group" aria-label="Etapa do cliente">${M.CST.map((x) => `<div class="slot ${x.id === colDe(c) ? 'on' : ''}" id="etapaCliente_${esc(x.id)}" data-s="${esc(x.id)}" role="button" tabindex="0" aria-pressed="${x.id === colDe(c)}" style="--c:${x.color}">${statusIcon(x)} ${esc(x.name)}</div>`).join('')}</div>
          ${M.cliLinks(c).length ? `<div class="cli-bar big">${botoes(c)}</div>` : ''}
          <div class="row">${campo('empresa', 'Empresa / marca', 'Ex: Padaria do João')}${campo('whats', 'WhatsApp', '(11) 99999-9999', 'tel')}</div>
          <div class="row">${campo('email', 'E-mail', 'nome@email.com', 'email')}${campo('insta', 'Instagram', '@perfil')}</div>
          ${acharDuplicatas(c).map((x) => `<div class="fin-filtro" style="flex-wrap:wrap;overflow-wrap:anywhere"><span>⚠️ Possível cadastro parecido: ${esc(x.nome || x.empresa || 'Sem nome')}</span>
            <button class="btn ghost" data-duplicata="${esc(x.id)}" style="${toque}">Abrir outro</button></div>`).join('')}
          <div class="row">${campo('site', 'Site', 'site.com.br')}${campo('trello', 'Quadro do Trello', 'Link do quadro')}</div>
          ${extras() ? `<div class="cli-extra">${extras()}</div>` : ''}
          ${oc.includes('pasta') && !c.pasta ? '' : `<div class="fld"><label for="cPasta">Pasta do cliente ${M.hint('Caminho da pasta no computador (ex.: D:\\Clientes\\João) ou link do Google Drive. O botão 📁 abre direto.')}</label><input id="cPasta" aria-label="Pasta do cliente" type="text" data-k="pasta" value="${esc(c.pasta)}" placeholder="${M.sistema === 'win32' ? 'D:\\Clientes\\Nome' : '/Users/voce/Clientes/Nome'} ou link do Drive"></div>`}
          <div class="fld"><label for="cTags">Etiquetas</label><input type="text" id="cTags" value="${esc(c.tags.join(', '))}" placeholder="social media, mensal…"></div>
          <div class="fld"><label for="cNotas">Anotações${M.micBtn('[data-k=notas]')}</label><textarea id="cNotas" aria-label="Anotações" data-k="notas" style="font-family:var(--f);min-height:80px" placeholder="Briefing, combinados, valores, preferências…">${esc(c.notas)}</textarea></div>
          <div class="fld"><label>${M.uiIc('tasks', '✅', { size: 15 })} Tarefas do cliente</label>
            ${ts.map(M.taskHTML).join('') || '<small style="color:var(--faint)">Nenhuma tarefa ainda.</small>'}
            <div class="row" style="margin-top:8px;align-items:center"><input type="text" id="cTk" aria-label="Nova tarefa do cliente" placeholder="Nova tarefa… (ex.: Postar carrossel amanhã)" style="flex:3">${M.micBtn('#cTk')}<button class="btn" id="cTkGo" style="flex:none">${M.uiIc('novo', '＋', { size: 15 })} Adicionar</button></div></div>
          <div class="fld"><label>${M.uiIc('lib', '📦', { size: 15 })} Itens do cliente ${M.hint('Briefings, roteiros, prompts, arquivos e links deste cliente. Crie aqui ou ligue um item que já existe.')}</label>
            ${its.map((it) => `<div class="rowi" data-it="${esc(it.id)}" style="--c:${M.type(it.type).color}"><span class="ic">${M.iconeTipo(M.type(it.type))}</span><b>${esc(it.title || 'Sem título')}</b><button type="button" class="xbtn desv" data-solta="${esc(it.id)}" title="Desvincular do cliente (o item continua na Biblioteca)" aria-label="Desvincular ${esc(it.title || 'item sem título')} do cliente"><span class="dv-i" aria-hidden="true">${M.uiIc('link', '🔗', { size: 14 })}</span><span class="dv-t">Desvincular</span></button></div>`).join('') || '<small style="color:var(--faint)">Nenhum item ligado.</small>'}
            <div class="row" style="margin-top:8px;gap:8px"><button class="btn ghost sm" id="cItNovo" style="flex:none">${M.uiIc('novo', '＋', { size: 15 })} Novo item</button>${M.modelos().length ? `<button class="btn sm ghost" id="cItMod" style="flex:none">${M.uiIc('personalizar', '📐', { size: 15 })} Usar modelo</button>` : ''}
              ${soltos.length ? `<select id="cItLiga" aria-label="Ligar item ao cliente" style="flex:1;min-width:160px"><option value="">Ligar item que já existe…</option>${soltos.slice(0, 300).map((i) => `<option value="${esc(i.id)}">${document.documentElement.dataset.visual === 'modern' ? '' : M.type(i.type).em + ' '}${esc(i.title || 'Sem título')}</option>`).join('')}</select>` : ''}</div></div>
          ${crmFicha(c, contato)}
          ${M.finDoCliente(c)}
          <div class="row" style="gap:8px"><button class="btn ghost sm" id="cTrello" style="flex:none">${M.uiIc('enviar', '📤', { size: 15 })} Enviar para o Trello</button>${M.hint('Cria um cartão com os contatos, as anotações e as tarefas abertas na lista que você conectou em Configurações → Integrações.')}</div>
        </div>${M.rodapeSalvar(novoAberto === c.id)}`;
      bind();
      M.rodapePinta(m, c, novoAberto === c.id);
    }
    function bind() {
      const registrar = (canal, resumo, em = Date.now()) => {
        if (!Array.isArray(c.contatos)) c.contatos = [];
        c.contatos.push({ id: M.uid(), canal, resumo, em });
      };
      $('#acaoOk', m).onclick = () => {
        if (!String(c.proxAcao || '').trim()) return;
        registrar('acao', '✔ ' + c.proxAcao.trim());
        c.proxAcao = ''; c.proxAcaoEm = ''; touch(); draw();
      };
      $('#contCanal', m).onchange = (e) => { contato.canal = e.target.value; };
      $('#contData', m).oninput = (e) => { contato.em = e.target.value; };
      $('#contResumo', m).oninput = (e) => { contato.resumo = e.target.value; };
      $('#contOk', m).onclick = () => {
        if (!contato.resumo.trim()) return M.falta($('#contResumo', m), 'Escreva o resumo do contato');
        const em = contato.em ? new Date(contato.em).getTime() : Date.now();
        if (!Number.isFinite(em)) return M.falta($('#contData', m), 'Confira a data do contato');
        registrar(contato.canal, contato.resumo.trim(), em);
        contato.resumo = ''; contato.em = ''; touch(); draw();
      };
      $$('[data-cont-del]', m).forEach((b) => {
        b.onclick = () => { c.contatos = c.contatos.filter((x) => x.id !== b.dataset.contDel); touch(); draw(); };
      });
      $$('[data-duplicata]', m).forEach((b) => { b.onclick = () => { M.closeModal(); M.openClient(b.dataset.duplicata); }; });
      $$('[data-opp]', m).forEach((b) => { b.onclick = () => abrirOpp(opps().find((o) => o.id === b.dataset.opp)); });
      $('#cOppNovo', m).onclick = () => abrirOpp(null);
      $('#cX', m).onclick = M.closeModal;
      if ($('#cVer', m)) $('#cVer', m).onclick = () => { M.closeModal(); M.versoesAbrir('client', c.id); };
      $('#svOk', m).onclick = () => { if (!c.nome.trim()) return M.falta($('#cNome', m), '✍️ Dê um nome ao cliente primeiro'); const novo = novoAberto === c.id; novoAberto = null; delete c._novo; M.rasc.salvar(c); M.save(); M.versaoGuardar('client', c); M.closeModal(); M.toast(novo ? '✅ Cliente cadastrado' : '✅ Cliente salvo'); };
      if ($('#svRev', m)) $('#svRev', m).onclick = () => { M.rasc.reverter(c); base = M.rasc.foto(c); M.save(); SFX.play('undo'); draw(); M.toast('↩ Alterações descartadas: voltou a versão salva'); };
      if ($('#svNo', m)) $('#svNo', m).onclick = () => { M.db.clients = M.db.clients.filter((x) => x !== c); novoAberto = null; M.save(); M.closeModal(); M.toast('Cadastro descartado'); };
      // apaga ANTES de fechar: assim o fechamento da ficha (rascunho, "cliente salvo", volta para a ficha) não mexe mais nele
      $('#cDel', m).onclick = () => {
        const cheio = !!(c.nome.trim() || c.empresa || c.email || c.whats || c.insta || c.site || c.notas);
        novoAberto = null; M.cliAberto = null;
        if (!cheio) { M.rasc.salvar(c); M.db.clients = M.db.clients.filter((x) => x !== c); M.closeModal(); return M.toast('Cadastro vazio descartado'); }
        M.rasc.salvar(c); delete c._novo; M.paraLixeira('client', c); M.db.clients = M.db.clients.filter((x) => x !== c);
        M.closeModal(); // o onClose grava e redesenha a tela
        SFX.play('trash'); M.toast(`🗑️ ${c.nome || 'Cliente'} foi para a lixeira`, () => M.restoreFromTrash(c.id, true));
      };
      $('#cNome', m).oninput = (e) => { c.nome = e.target.value; touch(); $('.modal-h h2', m).textContent = c.nome || 'Novo cliente'; };
      $('#cNome', m).onchange = redesenha;
      m.querySelectorAll('[data-k]').forEach((el) => {
        el.oninput = () => {
          c[el.dataset.k] = el.value; touch();
          if (el.dataset.k === 'proxAcao') $('#acaoOk', m).disabled = !el.value.trim();
        };
        el.onchange = () => { if (el.tagName === 'INPUT' && !el.dataset.k.startsWith('proxAcao')) redesenha(); };
      });
      m.querySelectorAll('[data-x]').forEach((el) => { el.oninput = () => { c.extra = Object.assign({}, c.extra, { [el.dataset.x]: el.value.slice(0, 2000) }); if (!el.value) delete c.extra[el.dataset.x]; touch(); }; });
      $('#cTags', m).oninput = (e) => { c.tags = [...new Set(e.target.value.split(',').map((x) => x.trim().replace(/^#/, '')).filter(Boolean))]; touch(); };
      $('#cSt', m).onclick = (e) => { const x = e.target.closest('[data-s]'); if (!x) return; c.status = x.dataset.s; touch(); SFX.play('click'); draw(); $('#cSt .slot.on', m)?.focus({ preventScroll: true }); };
      m.querySelectorAll('.cli-bar [data-pasta]').forEach((b) => { b.onclick = () => M.abrirPastaCliente(c); });
      const addT = () => { const i = $('#cTk', m); const t = M.addTask(i.value); if (t) { t.client = c.id; M.save(); draw(); $('#cTk', m).focus(); } else M.falta(i, '✍️ Escreva a tarefa primeiro'); };
      $('#cTkGo', m).onclick = addT; $('#cTk', m).onkeydown = (e) => { if (e.key === 'Enter') addT(); };
      m.querySelectorAll('.task').forEach((row) => {
        row.onclick = (e) => {
          const t = M.db.tasks.find((x) => x.id === row.dataset.id); if (!t) return;
          if (e.target.type === 'checkbox') { M.toggleTask(t, e); M.openClient(c.id); }
          else if (e.target.closest('[data-a]')?.dataset.a === 'rm') { M.trashTask(t); M.openClient(c.id); }
          else if (e.target.closest('[data-a]')?.dataset.a === 'prio') { t.prio = M.proxPrio(t.prio); M.save(); draw(); }
          else M.editTask(t, () => M.openClient(c.id));
        };
      });
      m.querySelectorAll('[data-it]').forEach((r) => { r.onclick = (e) => { if (e.target.closest('[data-solta]')) return; M.openItem(r.dataset.it); }; });
      m.querySelectorAll('[data-solta]').forEach((b) => { b.onclick = () => { const it = M.db.items.find((i) => i.id === b.dataset.solta); if (it) { it.client = ''; it.updated = Date.now(); M.save(); draw(); } }; });
      $('#cItNovo', m).onclick = () => { const it = M.createItem({ title: '', client: c.id, cat: '', _new: true }, true); M.openItem(it.id); };
      if ($('#cItMod', m)) $('#cItMod', m).onclick = () => M.novoComModelo({ client: c.id });
      if ($('#cItLiga', m)) $('#cItLiga', m).onchange = (e) => { const it = M.db.items.find((i) => i.id === e.target.value); if (it) { it.client = c.id; it.updated = Date.now(); M.save(); SFX.play('drop'); draw(); } };
      $('#cTrello', m).onclick = () => enviarTrello(c);
      M.finClienteLiga(m, c, draw); // pagamentos do cliente: abrir, marcar recebido/pago e ver todos (fica no financeiro.js)
    }
    draw();
    if (!c.nome) $('#cNome', m).focus();
  };
})();
