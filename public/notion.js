// Notion dentro do MyLoot: ver as bases (como quadro ou tabela) e as páginas que a pessoa ligou à integração, e mexer nelas.
// O segredo fica no computador (data/segredos.json); o app só pede ao MyLoot o que mostrar ou mudar.
(function () {
  const { esc, $ } = M;
  let lista = null, base = null, pagina = null, carregando = false, deNovo = false, erro = '', busca = '';
  let ger = 0; // muda ao trocar de conta: resposta atrasada da conta anterior vai fora
  const descobertos = new Map(), ramos = new Map();
  let mostrarArvore = null;
  M.notionReset = () => { lista = base = pagina = null; erro = ''; ger++; pilha.length = 0; descobertos.clear(); ramos.clear(); mostrarArvore = null; aberto = ''; busca = ''; if (M.db) delete M.db.settings.notionAlvo; if (carregando) deNovo = true; }; // trocou ou desligou a conta: nada da anterior fica na tela
  const pilha = []; // páginas abertas antes (para o ← dentro das subpáginas)
  const COR = { default: '#9b9a97', gray: '#9b9a97', brown: '#ba856f', orange: '#ffa344', yellow: '#ffdc49', green: '#4dab9a', blue: '#529cca', purple: '#9a6dd7', pink: '#e255a1', red: '#ff7369' };
  const cor = (c) => COR[c] || COR.default;
  const api = (p, o) => M.api('/api/notion/' + p, o);
  // enquanto algo vai para o Notion, a ficha aberta fica travada (inert): nada de envios cruzados nem texto sumindo
  let ocup = 0;
  const trava = () => { const mb = document.querySelector('#ntFb'); if (mb) { mb.inert = ocup > 0; mb.setAttribute('aria-busy', String(ocup > 0)); } };
  const acao = async (b) => { ocup++; trava(); try { return await api('acao', { method: 'POST', body: JSON.stringify(b) }); } finally { ocup--; trava(); } };
  const alvo = () => M.db.settings.notionAlvo || ''; // "b:<id>" (base) ou "p:<id>" (página)
  const EDITA = ['title', 'rich_text', 'select', 'status', 'multi_select', 'date', 'checkbox', 'number', 'url', 'email', 'phone_number'];
  const GRUPO = ['status', 'select']; // dá para montar o quadro por estes tipos
  const chip = (o) => `<span class="nt-chip" style="--c:${cor(o.cor)}">${esc(o.nome)}</span>`;
  const fmtData = (d) => { if (!d) return ''; const x = new Date(d.length === 10 ? d + 'T12:00' : d); return x.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '') + (d.length > 10 ? ' ' + x.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : ''); };
  // valor curto para mostrar no cartão ou na tabela
  function mostra(tipo, v) {
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) return '';
    if (tipo === 'select' || tipo === 'status') return chip(v);
    if (tipo === 'multi_select') return v.map(chip).join('');
    if (tipo === 'date') return `<span class="nt-dt">${M.uiIc('cal', '🗓️', { size: 13 })} ${esc(fmtData(v.ini))}${v.fim ? ' → ' + esc(fmtData(v.fim)) : ''}</span>`;
    if (tipo === 'checkbox') return v ? `<span class="nt-dt">${M.uiIc('check', '☑', { size: 13 })}</span>` : '';
    if (tipo === 'url') return `<span class="nt-dt">${M.uiIc('link', '🔗', { size: 13 })} ${esc(String(v).replace(/^https?:\/\/(www\.)?/, '').slice(0, 30))}</span>`;
    if (tipo === 'relation' || tipo === 'files') return `<span class="nt-dt">${tipo === 'files' ? M.uiIc('anexo', '📎', { size: 13 }) : M.uiIc('abrir', '↗', { size: 13 })} ${esc(v)}</span>`;
    if (tipo === 'created_time' || tipo === 'last_edited_time') return `<span class="nt-dt">${esc(fmtData(v))}</span>`;
    return `<span class="nt-dt">${esc(String(v).slice(0, 60))}</span>`;
  }

  // ----- passo a passo para cada pessoa ligar o PRÓPRIO Notion -----
  function conectarHTML(st) {
    const temT = st && st.temToken;
    return M.guiaHTML('notion', { icone: 'notion', emoji: '📓', titulo: 'Conecte o seu Notion', sub: 'Três etapas, uns dois minutos. É grátis.',
      dica: 'O segredo fica só neste computador (data/segredos.json), fora do backup, do Drive e do GitHub. Para cortar o acesso: Configurações → Desconectar, ou no Notion, na página da integração.',
      etapas: [
        { t: 'Criar a integração', itens: [`Abrir o Notion: <a class="btn ghost sm" data-marca="0" href="https://www.notion.so/profile/integrations" target="_blank" rel="noopener">${M.uiIc('abrir', '↗', { size: 14 })} Integrações</a>`, 'Clicar em <b>Nova integração</b>, com o nome <b>MyLoot</b>', 'Deixar o tipo <b>Interna</b> e <b>Salvar</b>'] },
        { t: 'Colar o segredo', itens: ['Na página da integração, copiar o <b>Segredo</b>', 'Conferir em <b>Recursos</b>: ler, atualizar e inserir'],
          depois: `<div class="guia-campo"><span aria-hidden="true">🔑</span><input type="password" id="ntTok" autocomplete="off" placeholder="${temT ? 'Guardado ✔ (cole outro para trocar)' : 'Cole aqui: ntn_…'}" aria-label="Segredo da integração do Notion"></div>` },
        { t: 'Escolher o que aparece aqui', itens: ['No Notion, abrir a página ou base e clicar em <b>•••</b>', 'Em <b>Conexões</b>, escolher <b>MyLoot</b> e confirmar ' + M.hint('Tudo o que estiver dentro dela também aparece. Dá para repetir em outras páginas quando quiser.')],
          fim: `<button type="button" class="btn" id="ntSalva">${M.uiIc('check', '✔', { size: 15 })} Conectar</button>` },
      ] });
  }
  function conectarBind() {
    const falta = () => { if ($('#ntTok').value.trim()) return false; M.falta($('#ntTok'), '🔑 Cole o segredo aqui'); return true; };
    const guia = M.guiaBind('notion', (i) => !(i === 1 && falta()));
    $('#ntSalva').onclick = async () => {
      const token = $('#ntTok').value.trim();
      if (!token) { guia.vai(1, false); return falta(); }
      try {
        await M.api('/api/int/salvar', { method: 'POST', body: JSON.stringify({ notion: { token } }) });
        M.notionReset(); const eu = await api('eu');
        guia.fim(); SFX.play('coin'); M.toast('✅ Notion conectado' + (eu.espaco ? ': ' + eu.espaco : ''));
        if (M.intStatus) await M.intStatus(true).catch(() => {});
        lista = null; erro = ''; M.render();
      } catch (e) { M.toast('⚠️ ' + e.message); }
    };
  }

  async function carregar(forcar) {
    if (carregando) { deNovo = true; return; } carregando = true; erro = '';
    const g = ger;
    try {
      if (!lista || forcar) { const l = await api('lista'); if (g !== ger) throw 0; lista = l; }
      let a = alvo();
      // subpágina ou base aberta por dentro de uma página não aparece na busca do Notion: vale porque a pessoa clicou nela
      const existe = (x) => x === aberto || descobertos.has(x) || (x.startsWith('b:') ? lista.bases : lista.paginas).some((o) => o.id === x.slice(2)) || pilha.some((p) => 'p:' + p.id === x);
      if (!a || !existe(a)) { a = lista.bases[0] ? 'b:' + lista.bases[0].id : lista.paginas[0] ? 'p:' + lista.paginas[0].id : ''; M.db.settings.notionAlvo = a; M.save(); }
      if (a.startsWith('b:')) { const x = await api('base?id=' + encodeURIComponent(a.slice(2))); if (g !== ger || a !== alvo()) throw 0; base = x; pagina = null; }
      else if (a) { const x = await api('pagina?id=' + encodeURIComponent(a.slice(2))); if (g !== ger || a !== alvo()) throw 0; pagina = x; base = null; descobre(x.blocos, x.id); }
      else { base = pagina = null; }
    } catch (e) { if (e !== 0 && g === ger && !deNovo) erro = e.message; }
    carregando = false;
    if (deNovo) { deNovo = false; return carregar(); }
    if (g !== ger) return;
    if (M.ui.page === 'notion') M.render();
  }
  let aberto = ''; // o que a pessoa abriu por último clicando (subpágina ou base de dentro de uma página)
  const abrirAlvo = (a, empilha) => {
    if (empilha && pagina) {
      const i = pilha.findIndex((p) => 'p:' + p.id === a);
      if (i >= 0) pilha.length = i;
      else if (a !== alvo()) pilha.push({ id: pagina.id, titulo: pagina.titulo });
    } else if (!empilha) pilha.length = 0;
    aberto = a; busca = ''; M.db.settings.notionAlvo = a; M.save(); base = pagina = null; carregar(); M.render();
  };

  function descobre(blocos, pai) {
    let mudou = false;
    for (const b of blocos) {
      if (b.tipo === 'child_page' || b.tipo === 'child_database') {
        const pre = b.tipo === 'child_page' ? 'p:' : 'b:';
        const k = pre + b.id, nome = b.texto || 'Sem título', antes = descobertos.get(k);
        if (!antes || antes.nome !== nome || antes.parent.id !== pai) {
          descobertos.set(k, { id: b.id, nome, parent: { tipo: 'page_id', id: pai } });
          mudou = true;
        }
      }
      if (b._filhos && descobre(b._filhos, pai)) mudou = true;
    }
    return mudou;
  }
  function arvore() {
    const nos = new Map(descobertos);
    for (const [pre, itens] of [['p:', lista.paginas], ['b:', lista.bases]]) {
      for (const o of itens) {
        const k = pre + o.id;
        nos.set(k, { ...o, parent: o.parent?.tipo === 'block_id' ? nos.get(k)?.parent || o.parent : o.parent });
      }
    }
    const idIgual = (id) => String(id || '').replace(/-/g, '').toLowerCase();
    const porId = new Map([...nos].map(([k, o]) => [idIgual(o.id), k]));
    const pai = new Map([...nos].map(([k, o]) => [k, porId.get(idIgual(o.parent?.id))]));
    // Um parent inconsistente fica na raiz, inclusive se formar um ciclo.
    for (const k of nos.keys()) {
      const visitados = new Set([k]);
      for (let p = pai.get(k); p; p = pai.get(p)) {
        if (visitados.has(p)) { pai.delete(k); break; }
        visitados.add(p);
      }
    }
    const filhos = new Map();
    for (const k of nos.keys()) {
      const p = pai.get(k), itens = filhos.get(p) || [];
      itens.push(k); filhos.set(p, itens);
    }
    return { nos, pai, filhos };
  }
  function navegacao(vazio) {
    if (vazio) return { arvoreHTML: '', caminhoHTML: '' };
    const a = alvo(), { nos, pai, filhos } = arvore();
    const ancestrais = [];
    for (let p = pai.get(a); p; p = pai.get(p)) ancestrais.unshift(p);
    const caminho = pilha.length ? pilha.map((p) => ['p:' + p.id, p.titulo]) : ancestrais.map((k) => [k, nos.get(k).nome]);
    const atual = base?.base.nome || pagina?.titulo || nos.get(a)?.nome;
    const caminhoHTML = atual && caminho.length ? `<nav class="nt-caminho" aria-label="Caminho no Notion"><button type="button" class="btn ghost sm" id="ntRaiz">Raiz</button>${caminho.map(([k, nome]) => `<span aria-hidden="true">›</span><button type="button" class="btn ghost sm" data-caminho="${esc(k)}">${esc(nome)}</button>`).join('')}<span aria-hidden="true">›</span><span aria-current="page">${esc(atual)}</span></nav>` : '';
    const html = (p) => `<ul>${(filhos.get(p) || []).map((k) => {
      const o = nos.get(k);
      const icone = o.icone || (k.startsWith('b:') ? '🗃️' : filhos.has(k) ? '📁' : '📄');
      const rotulo = `<button type="button" class="nt-no" data-arvore="${esc(k)}"${a === k ? ' aria-current="page"' : ''}><span aria-hidden="true">${esc(icone)}</span> ${esc(o.nome)}</button>`;
      if (!filhos.has(k)) return '<li>' + rotulo + '</li>';
      const abrir = ancestrais.includes(k) || (ramos.get(k) ?? a === k);
      return `<li class="nt-ramo">${rotulo}<details data-ramo="${esc(k)}"${abrir ? ' open' : ''}><summary aria-label="Subitens de ${esc(o.nome)}"></summary>${html(k)}</details></li>`;
    }).join('')}</ul>`;
    const navHTML = html();
    return { caminhoHTML, navHTML, arvoreHTML: `<details class="nt-tree"${(mostrarArvore ?? (innerWidth >= 1024)) ? ' open' : ''}><summary>Páginas e bases</summary><nav aria-label="Páginas e bases do Notion">${navHTML}</nav></details>` };
  }
  function ligaArvore(arv) {
    arv.firstElementChild.onclick = () => { mostrarArvore = !arv.open; };
    arv.onclick = (e) => {
      const d = e.target.closest('summary')?.parentElement;
      if (d?.dataset.ramo) ramos.set(d.dataset.ramo, !d.open);
      const k = e.target.closest('[data-arvore]')?.dataset.arvore;
      if (k && k !== alvo()) abrirAlvo(k, false);
    };
  }
  function atualizaArvore() {
    const arv = $('.nt-tree');
    if (!arv) return;
    const nav = arv.querySelector('nav'), y = nav.scrollTop;
    nav.innerHTML = navegacao(false).navHTML;
    nav.scrollTop = y;
  }

  M.pages.notion = () => {
    const v = $('#view');
    v.innerHTML = '<div class="empty" role="status">Abrindo o Notion…</div>';
    M.intStatus().then((st) => {
      if (M.ui.page !== 'notion') return;
      if (!st.notion.temToken) { v.innerHTML = conectarHTML(st.notion); conectarBind(); return; }
      if (!lista && carregando) { v.innerHTML = `<div class="empty"><div class="big">${M.uiIc('notion', '📓', { size: 28 })}</div><h3>Abrindo o seu Notion…</h3></div>`; return; } // segundo desenho no meio da primeira busca
      if (!lista && !carregando && !erro) { v.innerHTML = `<div class="empty"><div class="big">${M.uiIc('notion', '📓', { size: 28 })}</div><h3>Abrindo o seu Notion…</h3></div>`; carregar(); return; }
      desenha(v);
    }).catch((e) => { if (M.ui.page === 'notion') v.innerHTML = `<div class="empty"><div class="big">${M.uiIc('alerta', '⚠️', { size: 28 })}</div><h3>Não consegui abrir o Notion</h3><p>${esc(e.message)}</p></div>`; });
  };

  function desenha(v) {
    if (erro && !lista) {
      v.innerHTML = `<div class="empty"><div class="big">⚠️</div><h3>O Notion não respondeu</h3><p>${esc(erro)}</p><div class="row" style="justify-content:center;margin-top:12px"><button class="btn" id="ntDeNovo" style="flex:none">${M.uiIc('atualizar', '🔁', { size: 15 })} Tentar de novo</button><button class="btn ghost" id="ntRecon" style="flex:none">${M.uiIc('conexoes', '🔑', { size: 15 })} Conectar de novo</button></div></div>`;
      $('#ntDeNovo').onclick = () => { erro = ''; carregar(true); M.render(); };
      $('#ntRecon').onclick = desconectar;
      return;
    }
    const a = alvo(), vazio = !lista.bases.length && !lista.paginas.length && !descobertos.size;
    const { caminhoHTML, arvoreHTML } = navegacao(vazio);
    const opt = (pre, o) => `<option value="${pre}:${esc(o.id)}" ${a === pre + ':' + o.id ? 'selected' : ''}>${esc((o.icone ? o.icone + ' ' : '') + o.nome)}</option>`;
    const extra = pagina && !lista.paginas.some((o) => o.id === pagina.id) ? `<option value="p:${esc(pagina.id)}" selected>${esc((pagina.icone ? pagina.icone + ' ' : '') + pagina.titulo)}</option>`
      : base && !lista.bases.some((o) => o.id === base.base.id) ? `<option value="b:${esc(base.base.id)}" selected>${esc((base.base.icone ? base.base.icone + ' ' : '') + base.base.nome)}</option>` : '';
    const url = base ? base.base.url : pagina ? pagina.url : '';
    v.innerHTML = `
      <div class="toolbar tr-topo nt-topo">
        <select id="ntQ" aria-label="Base ou página do Notion">${lista.bases.length ? `<optgroup label="🗃️ Bases">${lista.bases.map((o) => opt('b', o)).join('')}</optgroup>` : ''}${lista.paginas.length || extra ? `<optgroup label="📄 Páginas">${extra}${lista.paginas.map((o) => opt('p', o)).join('')}</optgroup>` : ''}</select>
        ${base ? `<input class="search" id="ntBusca" type="search" placeholder="Filtrar…" value="${esc(busca)}">` : ''}
        <button class="btn ghost sm" id="ntAtu" title="Buscar de novo no Notion">${carregando ? M.uiIc('historico', '⏳', { size: 15 }) : M.uiIc('atualizar', '🔄', { size: 15 })} Atualizar</button>
        ${M.urlOk(url) ? `<a class="btn ghost sm" href="${esc(M.urlOk(url))}" target="_blank" rel="noopener">${M.uiIc('abrir', '↗', { size: 15 })} Abrir no Notion</a>` : ''}
        <span class="grow"></span>
        <button class="btn ghost sm" id="ntCfg" title="Trocar o segredo ou desconectar" aria-label="Opções do Notion">${M.uiIc('cfg', '⚙️', { size: 16 })}</button>
      </div>
      ${erro ? `<div class="carrega-erro" role="alert">${M.uiIc('alerta', '⚠️', { size: 16 })} ${esc(erro)}</div>` : ''}
      ${lista.mais ? '<small style="color:var(--faint);display:block;margin:-4px 0 8px">A lista mostra as páginas e bases mais recentes (até 300). Se faltar alguma, abra-a pelo link de uma página que aparece aqui.</small>' : ''}
      <div class="nt-wrap">${arvoreHTML}<div class="nt-conteudo">${caminhoHTML}
      <div id="ntCorpo">${vazio ? `<div class="empty"><div class="big">${M.uiIc('conexoes', '🔌', { size: 28 })}</div><h3>O MyLoot ainda não enxerga nada no seu Notion</h3><p>No Notion, abra a página ou a base → <b>•••</b> → <b>Conexões</b> → adicione <i>MyLoot</i>. Depois clique em Atualizar.</p></div>`
        : carregando && !base && !pagina ? `<div class="empty"><div class="big">${M.uiIc('relogio', '⏳', { size: 28 })}</div><h3>Abrindo…</h3></div>`
        : base ? baseHTML() : pagina ? paginaHTML() : ''}</div></div></div>`;
    $('#ntQ').onchange = (e) => { busca = ''; abrirAlvo(e.target.value, false); };
    const arv = $('.nt-tree', v);
    if (arv) ligaArvore(arv);
    $$('[data-caminho]', v).forEach((b) => { b.onclick = () => abrirAlvo(b.dataset.caminho, !!pilha.length); });
    if ($('#ntRaiz')) $('#ntRaiz').onclick = () => {
      if (arv) { mostrarArvore = arv.open = true; arv.querySelector('summary').focus(); }
    };
    if ($('#ntBusca')) $('#ntBusca').oninput = (e) => { busca = e.target.value; const c = $('#ntCorpo'); if (c && base) { c.innerHTML = baseHTML(); ligaBase(); } }; // só a lista muda: o campo de busca não perde o cursor
    $('#ntAtu').onclick = () => { SFX.play('click'); carregar(true); M.render(); };
    $('#ntCfg').onclick = (e) => M.ctxMenu(e, [
      { em: '🔄', t: 'Atualizar a lista do Notion', fn: () => carregar(true) },
      { em: '🔑', t: 'Trocar o segredo ou desconectar', fn: desconectar },
      { em: '⚙️', t: 'Configurações → Notion e Trello', fn: () => M.go('cfg') },
    ]);
    if (base) ligaBase(); else if (pagina) ligaPagina();
  }

  // ----- base (database): quadro ou tabela -----
  const vista = () => (M.db.settings.notionVista || {})[base.base.id] || {};
  const mudaVista = (o) => { const s = M.db.settings; s.notionVista = Object.assign({}, s.notionVista, { [base.base.id]: Object.assign({}, vista(), o) }); M.save(); M.render(); };
  const campoTitulo = () => (base.props.find((p) => p.tipo === 'title') || { nome: 'Name' }).nome;
  const scrollHTML = (nome, classe, html, id = '') => `<div class="nt-scroll">
    <div class="nt-scroll-acoes" hidden><button type="button" class="btn ghost sm nt-scroll-btn" data-dir="-1" aria-label="Rolar para a esquerda">◀</button><button type="button" class="btn ghost sm nt-scroll-btn" data-dir="1" aria-label="Rolar para a direita">▶</button></div>
    <div ${id ? 'id="' + id + '"' : ''} class="${classe}" data-nt-scroll tabindex="0" role="region" aria-label="${nome}">${html}</div></div>`;
  function ligaScroll(box) {
    $$('[data-nt-scroll]', box).forEach((el) => {
      const acoes = el.previousElementSibling, [esq, dir] = acoes.children;
      el.onscroll = () => {
        acoes.hidden = el.scrollWidth <= el.clientWidth + 2;
        esq.disabled = el.scrollLeft < 2;
        dir.disabled = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
      };
      for (const b of acoes.children) b.onclick = () => el.scrollBy({ left: (+b.dataset.dir) * Math.max(120, el.clientWidth * .8) });
      el.onscroll();
    });
  }
  addEventListener('resize', () => $$('[data-nt-scroll]').forEach((el) => el.onscroll?.()));
  function baseHTML() {
    const grupos = base.props.filter((p) => GRUPO.includes(p.tipo));
    const vs = vista(), modo = vs.modo || (grupos.length ? 'quadro' : 'tabela');
    const g = grupos.find((p) => p.nome === vs.grupo) || grupos[0];
    const qb = M.norm(busca), L = base.linhas.filter((r) => !qb || M.norm(r.titulo).includes(qb));
    const outros = base.props.filter((p) => p.tipo !== 'title' && (!g || modo !== 'quadro' || p.nome !== g.nome));
    const cab = `<div class="row nt-vista" style="align-items:center;gap:8px;margin:0 0 10px">
      <h2 class="nt-tit">${esc((base.base.icone ? base.base.icone + ' ' : '') + base.base.nome)}</h2><span class="grow"></span>
      ${grupos.length ? `<div class="seg" role="group" aria-label="Como ver"><button type="button" data-modo="quadro" class="${modo === 'quadro' ? 'on' : ''}">${M.uiIc('quadro', '▦', { size: 15 })} Quadro</button><button type="button" data-modo="tabela" class="${modo === 'tabela' ? 'on' : ''}">${M.uiIc('tabela', '☰', { size: 15 })} Tabela</button></div>` : ''}
      ${modo === 'quadro' && grupos.length > 1 ? `<select id="ntGrupo" aria-label="Agrupar o quadro por" style="width:auto">${grupos.map((p) => `<option ${p === g ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select>` : ''}
      <button type="button" class="btn sm" id="ntNova" style="flex:none">${M.uiIc('novo', '＋', { size: 15 })} Nova</button></div>`;
    const mais = base.nextCursor ? `<button type="button" class="btn ghost sm nt-mais-btn" id="ntMaisLinhas"${base.buscandoMais ? ' disabled' : ''}>${base.buscandoMais ? 'Carregando…' : 'Carregar mais linhas'}</button>`
      : base.mais ? '<small class="nt-mais">Há mais linhas no Notion.</small>' : '';
    if (modo === 'quadro' && g) {
      const cols = g.opcoes.map((o) => ({ k: o.nome, nome: o.nome, cor: o.cor }));
      if (g.tipo === 'select' || L.some((r) => !r.props[g.nome])) cols.push({ k: '', nome: 'Sem ' + g.nome, cor: 'default' });
      return cab + scrollHTML('Quadro do Notion', 'tr-cols nt-cols', cols.map((c) => {
        const cs = L.filter((r) => ((r.props[g.nome] || {}).nome || '') === c.k);
        return `<div class="tr-col" data-g="${esc(c.k)}"><div class="tr-col-h"><b><span class="nt-bola" style="background:${cor(c.cor)}"></span>${esc(c.nome)}</b><span class="n">${cs.length}</span></div>
          <div class="tr-cards">${cs.map((r) => linhaCartao(r, outros)).join('')}</div>
          ${c.k || g.tipo === 'select' ? `<button type="button" class="tr-add" data-nova="${esc(c.k)}">${M.uiIc('novo', '＋', { size: 15 })} Nova</button>` : ''}</div>`;
      }).join(''), 'ntCols') + mais;
    }
    return cab + scrollHTML('Tabela do Notion', 'nt-tab-w', `<table class="nt-tab"><thead><tr><th class="nt-t" scope="col">${esc(campoTitulo())}</th>${outros.map((p) => `<th scope="col">${esc(p.nome)}</th>`).join('')}</tr></thead>
      <tbody>${L.map((r) => `<tr data-r="${esc(r.id)}" tabindex="0"><td class="nt-t">${r.icone ? esc(r.icone) + ' ' : ''}${esc(r.titulo)}</td>${outros.map((p) => `<td>${p.tipo === 'checkbox' ? `<input type="checkbox" data-cb="${esc(p.nome)}" ${r.props[p.nome] ? 'checked' : ''} aria-label="${esc(p.nome)}">` : mostra(p.tipo, r.props[p.nome])}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${outros.length + 1}" style="color:var(--faint)">Nada por aqui.</td></tr>`}</tbody></table>`) + mais;
  }
  function linhaCartao(r, outros) {
    const extras = outros.map((p) => mostra(p.tipo, r.props[p.nome])).filter(Boolean).slice(0, 4).join('');
    return `<div class="tr-card nt-card" draggable="true" data-r="${esc(r.id)}" tabindex="0" role="button" aria-label="Abrir ${esc(r.titulo)}"><div class="tr-nome">${r.icone ? esc(r.icone) + ' ' : ''}${esc(r.titulo)}</div>${extras ? `<div class="nt-ex">${extras}</div>` : ''}</div>`;
  }
  function ligaBase() {
    const corpo = $('#ntCorpo'), grupos = base.props.filter((p) => GRUPO.includes(p.tipo)), vs = vista();
    ligaScroll(corpo);
    const mais = $('#ntMaisLinhas');
    if (mais) mais.onclick = carregarMaisLinhas;
    const g = grupos.find((p) => p.nome === vs.grupo) || grupos[0];
    if ($('#ntGrupo')) $('#ntGrupo').onchange = (e) => mudaVista({ grupo: e.target.value });
    $('#ntNova').onclick = () => novaLinha(null);
    corpo.onclick = (e) => {
      const b = (s) => e.target.closest(s); let x;
      if ((x = b('[data-modo]'))) return mudaVista({ modo: x.dataset.modo });
      if ((x = b('[data-nova]'))) return novaLinha(x.dataset.nova);
      if (b('[data-cb]')) return;
      if ((x = b('[data-r]'))) return abrirLinha(x.dataset.r);
    };
    corpo.onkeydown = (e) => { const r = e.target.closest && e.target.closest('[data-r]'); if (r && e.target === r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); abrirLinha(r.dataset.r); } };
    corpo.onchange = (e) => { // caixinha da tabela: muda na hora
      const cb = e.target.closest('[data-cb]'); if (!cb) return;
      const r = base.linhas.find((x) => x.id === cb.closest('[data-r]').dataset.r), nome = cb.dataset.cb, antes = r.props[nome];
      r.props[nome] = cb.checked; SFX.play(cb.checked ? 'coin' : 'click');
      acao({ op: 'props', id: r.id, props: [{ nome, tipo: 'checkbox', v: cb.checked }] }).catch((er) => { r.props[nome] = antes; M.render(); M.toast('⚠️ ' + er.message); });
    };
    // arrastar entre colunas do quadro muda o status (ou a seleção) da linha
    const cols = $('#ntCols'); if (!cols || !g) return;
    let arr = null;
    cols.ondragstart = (e) => { const c = e.target.closest('[data-r]'); if (!c) return; arr = c.dataset.r; c.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', arr); };
    cols.ondragend = () => { arr = null; cols.querySelectorAll('.dragging,.over').forEach((x) => x.classList.remove('dragging', 'over')); };
    cols.ondragover = (e) => { if (!arr) return; const col = e.target.closest('.tr-col[data-g]'); if (!col) return; e.preventDefault(); cols.querySelectorAll('.tr-col.over').forEach((x) => x !== col && x.classList.remove('over')); col.classList.add('over'); };
    cols.ondrop = (e) => {
      if (!arr) return; const col = e.target.closest('.tr-col[data-g]'); if (!col) return; e.preventDefault();
      const id = arr; cols.ondragend(); mudaGrupo(id, g, col.dataset.g);
    };
  }
  async function carregarMaisLinhas() {
    const ed = base;
    if (!ed.nextCursor || ed.buscandoMais) return;
    const botao = $('#ntMaisLinhas');
    ed.buscandoMais = botao.disabled = true; botao.textContent = 'Carregando…';
    try {
      const r = await api('base?id=' + encodeURIComponent(ed.base.id) + '&cursor=' + encodeURIComponent(ed.nextCursor));
      if (base !== ed) return;
      const ids = new Set(ed.linhas.map((l) => l.id));
      for (const l of r.linhas) if (!ids.has(l.id)) { ed.linhas.push(l); ids.add(l.id); }
      ed.mais = r.mais; ed.nextCursor = r.nextCursor;
    } catch (e) { if (base === ed && M.ui.page === 'notion') M.toast('⚠️ ' + e.message); }
    finally {
      ed.buscandoMais = false;
      const box = M.ui.page === 'notion' && $('#ntCorpo');
      if (base === ed && box) {
        const x = box.querySelector('[data-nt-scroll]')?.scrollLeft || 0;
        box.innerHTML = baseHTML(); ligaBase();
        const regiao = box.querySelector('[data-nt-scroll]');
        regiao.scrollLeft = x;
        ($('#ntMaisLinhas') || regiao).focus({ preventScroll: true });
      }
    }
  }
  function mudaGrupo(id, g, k) {
    const r = base.linhas.find((x) => x.id === id); if (!r) return;
    const antes = r.props[g.nome]; if (((antes || {}).nome || '') === k) return;
    if (!k && g.tipo === 'status') return M.toast('Status não pode ficar vazio no Notion');
    const op = g.opcoes.find((o) => o.nome === k);
    r.props[g.nome] = k ? { nome: k, cor: op ? op.cor : 'default' } : null; SFX.play('drop'); M.render();
    acao({ op: 'props', id, props: [{ nome: g.nome, tipo: g.tipo, v: k }] }).catch((e) => { r.props[g.nome] = antes; M.render(); M.toast('⚠️ ' + e.message); });
  }
  async function novaLinha(k) {
    const titulo = await pedeTexto('＋ Nova linha em ' + base.base.nome, '', 'Título');
    if (!titulo) return;
    const grupos = base.props.filter((p) => GRUPO.includes(p.tipo)), g = grupos.find((p) => p.nome === vista().grupo) || grupos[0];
    const props = k && g ? [{ nome: g.nome, tipo: g.tipo, v: k }] : [];
    try {
      const r = await acao({ op: 'linhaNova', base: base.base.id, campoTitulo: campoTitulo(), titulo, props });
      const pr = {}; base.props.forEach((p) => { pr[p.nome] = null; }); pr[campoTitulo()] = titulo;
      if (k && g) pr[g.nome] = { nome: k, cor: (g.opcoes.find((o) => o.nome === k) || {}).cor || 'default' };
      base.linhas.unshift({ id: r.id, url: r.url, titulo, icone: '', props: pr }); SFX.play('pop'); M.render(); M.toast('✅ Criado no Notion');
    } catch (e) { M.toast('⚠️ ' + e.message); }
  }

  // ----- conteúdo de uma página (blocos) -----
  const notionLink = (u) => M.urlOk(u) || (/^\/(?![\/\\\s])/.test(u || '') ? M.urlOk('https://www.notion.so' + u) : '');
  function estiloCor(c) {
    const fundo = c?.endsWith('_background'), k = fundo ? c.slice(0, -11) : c;
    if (!Object.hasOwn(COR, k) || k === 'default') return '';
    const tom = fundo ? `background:color-mix(in srgb,${COR[k]} 24%,transparent)`
      : `color:color-mix(in srgb,${COR[k]} 57%,var(--text))`;
    return ` style="${tom}"`;
  }
  function rtHTML(b) {
    if (!Array.isArray(b.rt)) return esc(b.texto);
    return b.rt.map((r) => {
      let t = esc(r.t);
      for (const [flag, tag] of [['b', 'strong'], ['i', 'em'], ['s', 's'], ['c', 'code'], ['u', 'u']]) {
        if (r[flag]) t = `<${tag}>${t}</${tag}>`;
      }
      if (r.cor) t = `<span${estiloCor(r.cor)}>${t}</span>`;
      const href = notionLink(r.href);
      return href ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${t}</a>` : t;
    }).join('');
  }
  function blocoFilhosHTML(b, pg) {
    const B = b._filhos || [];
    let html = '';
    if (b.tipo === 'table' && B.length) {
      const linhas = B.filter((r) => r.tipo === 'table_row');
      const linha = (r, i) => `<tr>${r.celulas.map((rt, j) => {
        const scope = b.cabCol && i === 0 ? 'col' : b.cabLin && j === 0 ? 'row' : '';
        const tag = scope ? 'th' : 'td';
        return `<${tag}${scope ? ' scope="' + scope + '"' : ''}>${rtHTML({ rt })}</${tag}>`;
      }).join('')}</tr>`;
      html = scrollHTML('Tabela da página do Notion', 'nt-tab-w nt-blk-tab',
        `<table class="nt-tab">${b.cabCol && linhas.length ? '<thead>' + linha(linhas[0], 0) + '</thead>' : ''}<tbody>${linhas.map((r, i) => b.cabCol && i === 0 ? '' : linha(r, i)).join('')}</tbody></table>`);
    } else if (b.tipo === 'column_list' && B.length) {
      html = `<div class="nt-col-list" style="--nt-n:${B.length}">${blocosHTML(B, pg)}</div>`;
    } else html = blocosHTML(B, pg);
    if (b.nextCursor) html += '<button type="button" class="btn ghost sm nt-mais-btn" data-nt-mais>Carregar mais blocos</button>';
    return html || (b._filhos ? '<small class="nt-mais">Sem itens internos.</small>' : '');
  }
  function blocosHTML(B, pg) {
    let n = 0;
    const detalhes = (b, t, aberto = b._aberto) => `<details class="nt-tog" data-blk="${esc(b.id)}"${aberto ? ' open' : ''}>
      <summary>${t}</summary><div class="nt-filhos" data-nt-filhos>${blocoFilhosHTML(b, pg)}</div></details>`;
    const midia = (b, t) => {
      const src = M.urlOk(b.url), url = M.urlOk(pg.url);
      const fallback = `<div class="nt-midia-falha"${src ? ' hidden' : ''}>🖼️ ${b.tipoArq === 'file' ? 'Mídia do Notion expirada' : 'Imagem do Notion indisponível'}${url ? ` · <a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Abrir no Notion ↗</a>` : ''}</div>`;
      return `<figure class="nt-midia">${src ? `<img class="nt-img" src="${esc(src)}" alt="${esc(b.texto || b.nome || 'Imagem do Notion')}" loading="lazy">` : ''}${fallback}${t ? `<figcaption>${t}</figcaption>` : ''}</figure>`;
    };
    return B.map((b) => {
      if (b.tipo !== 'numbered_list_item') n = 0;
      const t = rtHTML(b);
      let html;
      switch (b.tipo) {
        case 'paragraph': html = t ? `<p>${t}</p>` : '<div class="nt-esp"></div>'; break;
        case 'heading_1': html = `<h3>${t}</h3>`; break;
        case 'heading_2': html = `<h4>${t}</h4>`; break;
        case 'heading_3': html = `<h5>${t}</h5>`; break;
        case 'bulleted_list_item': html = `<div class="nt-li">•<span>${t}</span></div>`; break;
        case 'numbered_list_item': html = `<div class="nt-li">${++n}.<span>${t}</span></div>`; break;
        case 'to_do': html = `<label class="tr-ck nt-todo"><input type="checkbox" data-todo="${esc(b.id)}" ${b.ok ? 'checked' : ''}> <span>${t}</span></label>`; break;
        case 'toggle': return detalhes(b, t || 'Itens internos');
        case 'quote': html = `<blockquote class="nt-q">${t}</blockquote>`; break;
        case 'callout': html = `<div class="nt-call"${estiloCor(b.cor)}>${esc(b.icone || '💡')}<span>${t}</span></div>`; break;
        case 'code': case 'equation': html = `<pre class="nt-code">${esc(b.texto)}</pre>`; break;
        case 'divider': return '<hr class="nt-hr">';
        case 'image': return midia(b, t);
        case 'column_list': case 'column': case 'table': {
          const nome = { column_list: 'Ver colunas', column: 'Ver conteúdo da coluna', table: 'Ver tabela' }[b.tipo];
          const conteudo = b._filhos && !b.nextCursor ? blocoFilhosHTML(b, pg)
            : b.filhos ? detalhes(b, nome, b._aberto ?? !!b._filhos) : '';
          return `<div class="nt-estrutura">${conteudo}</div>`;
        }
        case 'bookmark': case 'link_preview': case 'embed': case 'video': case 'file': case 'pdf': {
          const href = M.urlOk(b.url);
          return href ? `<div><a class="tr-anx" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${M.uiIc('link', '🔗', { size: 15 })} ${esc(b.nome || (t ? 'Abrir link' : href))}</a>${t ? `<p>${t}</p>` : ''}</div>` : t;
        }
        case 'child_page': return `<button type="button" class="nt-sub" data-sub="p:${esc(b.id)}">${M.uiIc('arquivo', '📄', { size: 16 })} ${t || 'Sem título'}</button>`;
        case 'child_database': return `<button type="button" class="nt-sub" data-sub="b:${esc(b.id)}">${M.uiIc('tabela', '🗃️', { size: 16 })} ${t || 'Base sem título'}</button>`;
        default: html = `<small class="nt-outro">[${esc(b.tipo.replace(/_/g, ' '))}: abra no Notion para ver]</small>`;
      }
      return b.filhos ? '<div>' + html + detalhes(b, 'Ver itens internos') + '</div>' : html;
    }).join('');
  }
  const novoBlocoHTML = () => `<div class="row nt-novo" style="margin-top:10px;align-items:center"><select data-ntipo style="width:auto;flex:none" aria-label="Tipo do bloco novo"><option value="paragraph">Texto</option><option value="to_do">☑ Tarefa</option></select><input type="text" data-nbloco placeholder="Escreva e aperte Enter para acrescentar no fim da página" aria-label="Texto do bloco novo"></div>`;
  function paginaHTML() {
    return `<div class="nt-pag">
      <h2 class="nt-tit">${esc((pagina.icone ? pagina.icone + ' ' : '') + pagina.titulo)}</h2>
      <div class="nt-blocos">${blocosHTML(pagina.blocos, pagina) || '<p style="color:var(--faint)">Página vazia.</p>'}</div>
      ${pagina.mais ? '<small style="color:var(--amber);display:block;margin-top:8px">⚠️ Página muito longa: aparecem só os primeiros 1.000 blocos. O resto continua no Notion.</small>' : ''}
      ${novoBlocoHTML()}
      <div class="row nt-vista" style="margin-top:12px;gap:8px"><button type="button" class="btn ghost sm" id="ntSubNova" style="flex:none">${M.uiIc('novo', '＋', { size: 15 })} Subpágina</button><button type="button" class="btn ghost sm" id="ntPgMy" style="flex:none">${M.uiIc('baixar', '📥', { size: 15 })} Guardar no MyLoot</button></div>
    </div>`;
  }
  function* todosBlocos(B) {
    for (const b of B) {
      yield b;
      if (b._filhos) yield* todosBlocos(b._filhos);
    }
  }
  function ligaMidia(box) {
    $$('img.nt-img', box).forEach((img) => {
      const falhou = () => { img.hidden = true; img.nextElementSibling.hidden = false; };
      img.onerror = falhou;
      if (img.complete && !img.naturalWidth) falhou();
    });
  }
  function ligaBlocos(box, pg, redesenha, sub) {
    const achar = (id) => {
      for (const b of todosBlocos(pg.blocos)) if (b.id === id) return b;
    };
    async function carga(d, b, continuar) {
      if (b._buscando || !b.filhos || (b._filhos && !continuar)) return;
      const filhos = d.querySelector(':scope > [data-nt-filhos]');
      const status = filhos.querySelector(':scope > [role="status"]') || document.createElement('small');
      status.className = 'nt-mais'; status.setAttribute('role', 'status'); status.textContent = 'Carregando…';
      const botao = filhos.querySelector(':scope > [data-nt-mais], :scope > [data-nt-retry]');
      if (botao) botao.disabled = true;
      filhos.appendChild(status); b._buscando = true;
      try {
        const r = await api('blocos?id=' + encodeURIComponent(b.id) + (continuar ? '&cursor=' + encodeURIComponent(b.nextCursor) : ''));
        b._filhos = [...(b._filhos || []), ...r.blocos]; b.nextCursor = r.nextCursor;
        if (pagina === pg && descobre(r.blocos, pg.id) && M.ui.page === 'notion') atualizaArvore();
        // A página pode ter sido redesenhada enquanto a resposta estava em trânsito.
        const regiao = !box.isConnected && pagina === pg ? $('#ntCorpo') : box;
        if (!regiao) return;
        const atual = $$('[data-blk]', regiao).find((el) => el.dataset.blk === b.id);
        if (!atual) return;
        const corpo = atual.querySelector(':scope > [data-nt-filhos]');
        corpo.innerHTML = blocoFilhosHTML(b, pg); ligaScroll(corpo); ligaMidia(corpo);
        if (botao) (corpo.querySelector(':scope > [data-nt-mais]') || atual.firstElementChild).focus({ preventScroll: true });
      } catch (e) {
        status.textContent = 'Abra no Notion para ver o conteúdo aninhado. ' + e.message;
        if (botao) botao.disabled = false;
        else status.insertAdjacentHTML('afterend', ' <button type="button" class="btn ghost sm" data-nt-retry>Tentar de novo</button>');
      } finally { b._buscando = false; }
    }
    ligaScroll(box); ligaMidia(box);
    box.addEventListener('toggle', (e) => {
      const d = e.target, b = achar(d.dataset.blk);
      if (!b) return;
      b._aberto = d.open;
      if (d.open) { carga(d, b, false); ligaScroll(d); }
    }, true);
    box.addEventListener('click', (e) => {
      const bt = e.target.closest('[data-nt-mais], [data-nt-retry], [data-sub]');
      if (!bt) return;
      if (bt.dataset.sub) return sub(bt.dataset.sub);
      const d = bt.closest('[data-blk]'), b = achar(d.dataset.blk);
      if (b) carga(d, b, bt.hasAttribute('data-nt-mais'));
    });
    box.addEventListener('change', async (e) => {
      const ck = e.target.closest('[data-todo]'); if (!ck) return;
      try { await acao({ op: 'todo', id: ck.dataset.todo, ok: ck.checked }); const b = achar(ck.dataset.todo); if (b) b.ok = ck.checked; SFX.play(ck.checked ? 'coin' : 'click'); }
      catch (er) { ck.checked = !ck.checked; M.toast('⚠️ ' + er.message); }
    });
    box.addEventListener('keydown', async (e) => {
      const i = e.target.closest('[data-nbloco]'); if (!i || e.key !== 'Enter') return; e.preventDefault();
      const texto = i.value.trim(); if (!texto || i.readOnly) return;
      const tipo = box.querySelector('[data-ntipo]').value; i.readOnly = true; // um envio por vez
      try { const r = await acao({ op: 'blocoNovo', pagina: pg.id, tipo, texto }); pg.blocos.push({ id: r.id, tipo, texto, ok: false }); SFX.play('pop'); redesenha(); const n = box.querySelector('[data-nbloco]'); if (n) n.focus(); }
      catch (er) { i.readOnly = false; M.toast('⚠️ ' + er.message); }
    });
  }
  function ligaPagina() {
    const corpo = $('#ntCorpo');
    const pg = pagina;
    ligaBlocos(corpo, pg, () => M.render(), (a) => abrirAlvo(a, true));
    $('#ntSubNova').onclick = async () => {
      const titulo = await pedeTexto('＋ Subpágina em ' + pg.titulo, '', 'Título'); if (!titulo) return;
      try {
        const r = await acao({ op: 'paginaNova', pai: pg.id, titulo });
        const novo = { id: r.id, tipo: 'child_page', texto: titulo };
        pg.blocos.push(novo); if (pagina === pg) descobre([novo], pg.id);
        SFX.play('pop'); if (M.ui.page === 'notion') M.render();
      }
      catch (er) { M.toast('⚠️ ' + er.message); }
    };
    $('#ntPgMy').onclick = () => guardarNoMyLoot(pagina);
  }

  // ----- ficha de uma linha da base -----
  async function abrirLinha(id, volta) { // volta: ficha que reabre com o que já estava digitado (depois de cancelar uma pergunta)
    const m = M.modal(`<div class="modal-h"><h2>${M.uiIc('notion', '📓')} Notion</h2><button class="icon-btn" id="x" aria-label="Fechar">${M.uiIc('fechar', '✕', { size: 16 })}</button></div><div class="modal-b" id="ntFb"><div class="empty"><div class="big">⏳</div><h3>Abrindo…</h3></div></div>`);
    $('#x', m).onclick = M.closeModal;
    let pg; if (volta) pg = volta.pg; else { try { pg = await api('pagina?id=' + encodeURIComponent(id)); } catch (e) { $('#ntFb', m).innerHTML = `<div class="carrega-erro" role="alert">⚠️ ${esc(e.message)}</div>`; return; } }
    if (!m.isConnected) return;
    const schema = base ? base.props : [], ops = (nome) => (schema.find((p) => p.nome === nome) || { opcoes: [] }).opcoes;
    const novo = JSON.parse(JSON.stringify(volta ? volta.novo : pg.props)), tipos = pg.tipos;
    const tit = Object.keys(tipos).find((k) => tipos[k] === 'title');
    const ed = Object.keys(tipos).filter((k) => k !== tit);
    const campo = (k, i) => {
      const t = tipos[k], v = novo[k], idc = 'ntp' + i;
      const lab = `<label for="${idc}">${esc(k)}</label>`;
      if (t === 'select' || t === 'status') return `<div class="fld">${lab}<select id="${idc}" data-p="${esc(k)}">${t === 'select' ? '<option value="">—</option>' : ''}${ops(k).map((o) => `<option ${v && v.nome === o.nome ? 'selected' : ''}>${esc(o.nome)}</option>`).join('')}</select></div>`;
      if (t === 'multi_select') return `<div class="fld"><div class="lbl">${esc(k)}</div><div class="tr-ets-ed">${ops(k).map((o) => `<button type="button" class="nt-chip nt-opc ${(v || []).some((x) => x.nome === o.nome) ? 'on' : ''}" data-ms="${esc(k)}" data-o="${esc(o.nome)}" style="--c:${cor(o.cor)}">${esc(o.nome)}</button>`).join('') || '<small style="color:var(--faint)">Sem opções nesta base.</small>'}</div></div>`;
      if (t === 'date') { const ini = (v && v.ini) || '', hora = ini.length > 10 || /T/.test(ini); return `<div class="fld">${lab}<input type="${hora ? 'datetime-local' : 'date'}" id="${idc}" data-p="${esc(k)}" value="${esc(hora ? ini.slice(0, 16) : ini)}"></div>`; }
      if (t === 'checkbox') return `<div class="fld" style="flex:none;align-self:flex-end;padding-bottom:6px"><label class="sw"><input type="checkbox" id="${idc}" data-p="${esc(k)}" ${v ? 'checked' : ''}><span class="t"></span><span>${esc(k)}</span></label></div>`;
      if (t === 'number') return `<div class="fld">${lab}<input type="number" id="${idc}" data-p="${esc(k)}" value="${v == null ? '' : esc(v)}"></div>`;
      if (['rich_text', 'url', 'email', 'phone_number'].includes(t)) return `<div class="fld">${lab}<input type="text" id="${idc}" data-p="${esc(k)}" value="${esc(v || '')}"></div>`;
      const mo = mostra(t, v); return mo ? `<div class="fld"><div class="lbl">${esc(k)}</div><div class="nt-ro">${mo}</div></div>` : '';
    };
    const draw = () => {
      $('#ntFb', m).innerHTML = `
        <div class="fld"><label for="ntTit">${esc(tit || 'Título')}</label><input type="text" id="ntTit" value="${esc(tit && typeof novo[tit] === 'string' ? novo[tit] : pg.titulo === 'Sem título' ? '' : pg.titulo)}" placeholder="Sem título"></div>
        <div class="row nt-props" style="flex-wrap:wrap">${ed.map(campo).join('')}</div>
        <div class="fld"><div class="lbl">Conteúdo</div><div class="nt-blocos">${blocosHTML(pg.blocos, pg) || '<small style="color:var(--faint)">Sem conteúdo ainda.</small>'}</div>${pg.mais ? '<small style="color:var(--amber);display:block;margin-top:6px">⚠️ Página muito longa: aparecem só os primeiros 1.000 blocos.</small>' : ''}${novoBlocoHTML()}</div>
        <div class="row" style="justify-content:space-between;margin-top:6px">
          <span class="row" style="flex:none"><button class="btn ghost" id="ntLix" style="flex:none">${M.uiIc('trash', '🗑️', { size: 15 })} Lixeira do Notion</button><button class="btn ghost" id="ntMy" style="flex:none">${M.uiIc('baixar', '📥', { size: 15 })} Guardar no MyLoot</button><a class="btn ghost" href="${esc(M.urlOk(pg.url) || '#')}" target="_blank" rel="noopener" style="flex:none">${M.uiIc('abrir', '↗', { size: 15 })} Abrir no Notion</a></span>
          <button class="btn" id="ntSalva" style="flex:none">${M.uiIc('check', '✔', { size: 15 })} Salvar e fechar</button></div>`;
      ligaScroll(m); ligaMidia(m);
    };
    const le = () => { // o que está na tela vai para "novo"
      $$('[data-p]', m).forEach((el) => {
        const k = el.dataset.p, t = tipos[k];
        if (t === 'select' || t === 'status') { const o = ops(k).find((x) => x.nome === el.value); novo[k] = el.value ? { nome: el.value, cor: o ? o.cor : 'default' } : null; }
        else if (t === 'date') { // campo mostra só até o minuto: se a pessoa não mexeu, a data do Notion (segundos, fuso, intervalo) fica igual
          const o = pg.props[k], ini = (o && o.ini) || '', tela = ini.length > 10 ? ini.slice(0, 16) : ini;
          novo[k] = el.value === tela ? (o ? JSON.parse(JSON.stringify(o)) : null) : el.value ? { ini: el.value, fim: (o || {}).fim || '' } : null;
        }
        else if (t === 'checkbox') novo[k] = el.checked;
        else if (t === 'number') novo[k] = el.value === '' ? null : Number(el.value);
        else novo[k] = el.value;
      });
      const ti = $('#ntTit', m); if (ti) novo[tit] = ti.value;
    };
    m.dataset.rkOk = '1'; draw(); trava(); if (volta && M.marcarSujo) M.marcarSujo();
    if (volta && volta.ex) { const i = m.querySelector('[data-nbloco]'), t = m.querySelector('[data-ntipo]'); if (i) i.value = volta.ex.bloco || ''; if (t && volta.ex.tipo) t.value = volta.ex.tipo; } // bloco que estava sendo escrito // sem rascunho (as opções de várias escolhas são botões): ao sair, a janela avisa
    const box = $('#ntFb', m);
    const extras = () => ({ bloco: (m.querySelector('[data-nbloco]') || {}).value || '', tipo: (m.querySelector('[data-ntipo]') || {}).value || '' });
    ligaBlocos(box, pg, () => { le(); draw(); }, async (a) => {
      le();
      const ex = extras(), guardado = JSON.parse(JSON.stringify(novo));
      const editou = ex.bloco.trim() || JSON.stringify(guardado) !== JSON.stringify(pg.props);
      if (editou && !(await M.confirm('Sair desta ficha e descartar as alterações pendentes?', 'Abrir subitem'))) {
        return abrirLinha(id, { pg, novo: guardado, ex });
      }
      descobre(pg.blocos, pg.id);
      if (m.isConnected) M.closeModal();
      abrirAlvo(a, false);
    });
    box.addEventListener('click', (e) => {
      const ms = e.target.closest('[data-ms]'); if (!ms) return;
      const k = ms.dataset.ms, L = novo[k] || (novo[k] = []), i = L.findIndex((x) => x.nome === ms.dataset.o);
      if (i < 0) L.push({ nome: ms.dataset.o, cor: (ops(k).find((o) => o.nome === ms.dataset.o) || {}).cor }); else L.splice(i, 1);
      ms.classList.toggle('on', i < 0); SFX.play('click');
    });
    box.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.id === 'ntLix') {
        le(); const guardado = JSON.parse(JSON.stringify(novo)), ex0 = extras();
        if (!(await M.confirm(`Mandar “${pg.titulo}” para a lixeira do Notion? Lá dá para restaurar por 30 dias.`, 'Mandar para a lixeira'))) return abrirLinha(id, { pg, novo: guardado, ex: ex0 });
        try { await acao({ op: 'lixeira', id: pg.id }); if (base) base.linhas = base.linhas.filter((x) => x.id !== pg.id); SFX.play('trash'); if (m.isConnected) M.closeModal(); M.render(); M.toast('🗑️ Na lixeira do Notion'); } catch (er) { M.toast('⚠️ ' + er.message); }
      }
      if (b.id === 'ntMy') { le(); const guardado = JSON.parse(JSON.stringify(novo)); const ex = extras(); guardarNoMyLoot(pg, () => abrirLinha(id, { pg, novo: guardado, ex })); }
      if (b.id === 'ntSalva') {
        le();
        if (tit && !String(novo[tit] || '').trim()) return M.falta($('#ntTit', m), '✍️ Escreva o título');
        const mud = Object.keys(novo).filter((k) => EDITA.includes(tipos[k]) && JSON.stringify(novo[k]) !== JSON.stringify(pg.props[k]))
          .map((k) => ({ nome: k, tipo: tipos[k], v: tipos[k] === 'select' || tipos[k] === 'status' ? (novo[k] ? novo[k].nome : '') : tipos[k] === 'multi_select' ? (novo[k] || []).map((x) => x.nome) : novo[k] }));
        if (!mud.length) { M.closeModal(); return; }
        if (mud.length > 100) return M.toast('⚠️ São ' + mud.length + ' campos mudados de uma vez; o limite é 100. Salve em partes.');
        if (b.disabled) return; b.disabled = true; b.textContent = '⏳ Salvando…'; // um envio por vez
        try {
          await acao({ op: 'props', id: pg.id, props: mud });
          const r = base && base.linhas.find((x) => x.id === pg.id); if (r) { Object.assign(r.props, novo); r.titulo = (tit && novo[tit]) || r.titulo; }
          SFX.play('coin'); if (m.isConnected) M.closeModal(); M.render(); M.toast('✅ Salvo no Notion'); // só fecha a própria ficha
        } catch (er) { M.toast('⚠️ ' + er.message); if (b.isConnected) { b.disabled = false; b.textContent = '✔ Salvar e fechar'; } }
      }
    });
  }
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];

  // a página do Notion vira uma nota na Biblioteca, com link para ela
  // depois: reabre a ficha de onde veio (com o que estava digitado) se a pessoa não for abrir a nota nova
  async function guardarNoMyLoot(pg, depois) {
    if (pg.mais && !(await M.confirm('Esta página é muito longa: só os primeiros 1.000 blocos vão para a nota (o link para a página inteira vai junto). Guardar assim mesmo?', 'Guardar'))) return depois && depois();
    const blocos = [...todosBlocos(pg.blocos)];
    const txt = blocos.filter((b) => !['to_do', 'child_page', 'child_database', 'divider'].includes(b.tipo)).map((b) => (b.tipo.startsWith('heading') ? '## ' : b.tipo.endsWith('list_item') ? '- ' : '') + (b.texto || b.celulas?.map((rt) => rt.map((r) => r.t).join('')).join(' | ') || b.url || '')).filter((s) => s.trim()).join('\n\n');
    const check = blocos.filter((b) => b.tipo === 'to_do').map((b) => ({ id: M.uid(), t: b.texto, done: !!b.ok }));
    const de = base ? base.base.nome : 'página';
    const it = M.createItem({ cat: '', type: 'nota', title: pg.titulo, desc: 'Do Notion: ' + de, content: txt, checklist: check, links: pg.url ? [{ id: M.uid(), url: pg.url, label: 'Página no Notion' }] : [], tags: ['notion'] });
    M.save(); SFX.play('coin');
    M.confirm(`📥 “${pg.titulo}” foi guardado na Biblioteca, com o link para o Notion. Abrir agora?`, 'Abrir').then((ok) => { if (ok) { if (M.modalOpen()) M.closeModal(); M.openItem(it.id); } else if (depois) depois(); });
  }

  const pedeTexto = (titulo, valor, rot) => new Promise((ok) => {
    const m = M.modal(`<div class="modal-h"><h2>${esc(titulo)}</h2><button class="icon-btn" id="x" aria-label="Fechar">✕</button></div><div class="modal-b"><div class="fld"><label for="ptV">${esc(rot || 'Nome')}</label><input type="text" id="ptV" maxlength="1900" value="${esc(valor || '')}"></div><div class="row" style="justify-content:flex-end"><button class="btn ghost" id="ptNo" style="flex:none">Cancelar</button><button class="btn" id="ptOk" style="flex:none">✔ Criar</button></div></div>`, { small: true, onClose: () => ok(null) });
    const i = $('#ptV', m), fim = (v) => { const f = ok; ok = () => {}; M.closeModal(); f(v); };
    $('#x', m).onclick = $('#ptNo', m).onclick = () => fim(null);
    $('#ptOk', m).onclick = () => fim(i.value.trim());
    i.onkeydown = (e) => { if (e.key === 'Enter') fim(i.value.trim()); };
    setTimeout(() => i.focus(), 30);
  });

  async function desconectar() {
    if (!(await M.confirm('Desconectar o Notion deste MyLoot? O segredo sai deste computador. Suas páginas no Notion não mudam.', 'Desconectar'))) return;
    try { await M.api('/api/int/salvar', { method: 'POST', body: JSON.stringify({ notion: null }) }); M.notionReset(); if (M.intStatus) await M.intStatus(true); M.render(); M.toast('Notion desconectado'); }
    catch (e) { M.toast('⚠️ ' + e.message); }
  }
})();
