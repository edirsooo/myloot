// Aba IA: Chat com as ferramentas locais e subaba de vídeo.
// Nada que vem da IA vira HTML: tudo entra por textContent e createElement.
(function () {
  const LS = { aba: 'ml.ia.aba', id: 'ml.ia.conversa', novo: 'ml.ia.nova-conversa', rasc: 'ml.ia.rascunho.' };
  const ler = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
  const gravar = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (_) {} };
  const S = { tok: null, estado: 'abrindo', erro: null, providers: [], catalogs: new Map(), projs: [], sess: [], prox: null, filtro: 'active', id: null, s: null, novo: null, seq: 0, runs: new Map(), sse: null, gen: 0, enviando: false, aba: ler(LS.aba) === 'video' ? 'video' : 'chat', agent: null, desenho: null, quotes: [] };

  // ---------- ajudantes de tela ----------
  function h(tag, a, ...filhos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(a || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'value') e.value = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const f of filhos.flat()) if (f != null && f !== false) e.append(f);
    return e;
  }
  const bt = (txt, fn, cls = 'ghost sm', extra) => h('button', Object.assign({ type: 'button', class: 'btn ' + cls, onclick: fn }, extra), txt);
  const icone = (nome, emoji) => { const s = h('span', { class: 'ia-ic', 'aria-hidden': 'true' }); s.innerHTML = M.uiIc ? M.uiIc(nome, emoji) : emoji; return s; }; // só ícones fixos do app
  const rotuloIcone = (nome, emoji, texto) => {
    const sinal = h('span', { style: 'display:contents', 'aria-hidden': 'true' });
    sinal.innerHTML = M.uiIc(nome, emoji);
    return h('span', null, sinal, ' ' + texto);
  };
  const botaoIc = (nome, emoji, rotulo, fn) => h('button', { type: 'button', class: 'icon-btn', title: rotulo, 'aria-label': rotulo, onclick: fn }, icone(nome, emoji));
  const hora = (t) => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const uuid = () => crypto.randomUUID();
  function janela(titulo, ...corpo) {
    const m = M.modal('<div class="modal-h"><h2></h2><button class="icon-btn" id="x" aria-label="Fechar">✕</button></div><div class="modal-b ia-janela"></div>', { small: true });
    m.querySelector('h2').textContent = titulo;
    m.querySelector('#x').onclick = () => M.closeModal();
    m.querySelector('.modal-b').append(...corpo.flat().filter((f) => f != null && f !== false));
    return m;
  }
  const avisa = (e) => M.toast('⚠️ ' + (e && e.message ? e.message : 'Algo deu errado.'));

  // ---------- API ----------
  class Erro extends Error { constructor(s, o) { super((o && o.message) || 'Não consegui falar com o MyLoot. Confira se ele está aberto.'); this.status = s; this.code = o?.code || 'rede'; this.participantId = o?.participantId; this.folders = o?.folders; } }
  async function cru(m, rota, corpo, sinal, keepalive = false) {
    let r;
    try { r = await fetch('/api/chat' + rota, { method: m, cache: 'no-store', credentials: 'same-origin', signal: sinal, keepalive, headers: Object.assign({ 'X-MyLoot-Chat': '1' }, S.tok ? { 'X-MyLoot-Chat-Token': S.tok } : {}, m === 'GET' ? {} : { 'Content-Type': 'application/json' }), body: m === 'GET' ? undefined : typeof corpo === 'string' ? corpo : JSON.stringify(corpo || {}) }); }
    catch (e) { if (e.name === 'AbortError') throw e; if (e.name === 'TimeoutError') throw new Error('O MyLoot demorou a responder. Você pode tentar de novo.'); throw new Erro(0); }
    return r;
  }
  async function erroDe(r) { let j = null; try { j = await r.json(); } catch (_) {} return new Erro(r.status, j && j.erro); }
  async function boot() { const r = await cru('GET', '/bootstrap'); if (!r.ok) throw await erroDe(r); S.tok = (await r.json()).token; }
  async function pede(m, rota, corpo, sinal, keepalive) {
    if (!S.tok) await boot();
    let r = await cru(m, rota, corpo, sinal, keepalive);
    if (r.status === 401) { S.tok = null; await boot(); r = await cru(m, rota, corpo, sinal, keepalive); } // o MyLoot foi reiniciado
    if (!r.ok) throw await erroDe(r);
    return r;
  }
  const api = async (m, rota, corpo, sinal) => (await pede(m, rota, corpo, sinal)).json();

  // ---------- texto da IA: marcação simples, sempre por nós de texto ----------
  function link(url, txt) {
    let u = null; try { u = new URL(url); } catch (_) {}
    if (!u || !/^https?:$/.test(u.protocol)) return document.createTextNode(txt === url ? url : txt + ' (' + url + ')');
    return h('a', { href: u.href, target: '_blank', rel: 'noopener noreferrer', title: u.href, onclick: async (e) => { e.preventDefault(); if (await M.escolha('Este link abre fora do MyLoot: ' + u.href, [{ k: 's', t: 'Abrir o link' }], 'Abrir link?')) window.open(u.href, '_blank', 'noopener,noreferrer'); } }, txt);
  }
  function miudo(alvo, t) {
    const re = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|\[([^\]\n]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>"'`)\]]+)/g;
    let i = 0, m;
    while ((m = re.exec(t))) {
      if (m.index > i) alvo.append(t.slice(i, m.index));
      if (m[1] != null) alvo.append(h('code', null, m[1]));
      else if (m[2] != null) alvo.append(h('strong', null, m[2]));
      else if (m[3] != null) alvo.append(link(m[4], m[3]));
      else { const u = m[5].replace(/[.,;:!?]+$/, ''); alvo.append(link(u, u), m[5].slice(u.length)); }
      i = re.lastIndex;
    }
    if (i < t.length) alvo.append(t.slice(i));
    return alvo;
  }
  const copiar = (t) => navigator.clipboard.writeText(t).then(() => M.toast('📋 Copiado'), () => M.toast('⚠️ O navegador não deixou copiar.'));
  function marcado(t) {
    const out = document.createDocumentFragment(), L = t.split('\n');
    let i = 0;
    const celulas = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    while (i < L.length) {
      const l = L[i]; let m;
      if ((m = l.match(/^\s*(`{3,}|~{3,})\s*([\w+#.-]*)/))) {
        const fim = m[1], c = []; i++;
        while (i < L.length && !L[i].trim().startsWith(fim)) c.push(L[i++]);
        i++;
        const txt = c.join('\n');
        out.append(h('div', { class: 'ia-cod' }, h('div', { class: 'ia-cod-h' }, h('span', null, m[2] || 'texto'), bt('Copiar', () => copiar(txt))), h('pre', { tabindex: '0' }, h('code', null, txt))));
      } else if ((m = l.match(/^(#{1,6})\s+(.*)/))) { out.append(miudo(h('h' + Math.min(6, m[1].length + 2)), m[2])); i++; }
      else if (/^\s*([-*+]|\d+[.)])\s+/.test(l)) {
        const num = /^\s*\d/.test(l), ul = h(num ? 'ol' : 'ul', num ? { start: parseInt(l, 10) || 1 } : null);
        while (i < L.length && /^\s*([-*+]|\d+[.)])\s+/.test(L[i])) { const li = h('li', { style: 'margin-left:' + Math.min(4, Math.floor(L[i].match(/^\s*/)[0].length / 2)) * 16 + 'px' }); miudo(li, L[i].replace(/^\s*([-*+]|\d+[.)])\s+/, '')); ul.append(li); i++; }
        out.append(ul);
      } else if (/^\s*\|.*\|\s*$/.test(l) && i + 1 < L.length && /^\s*\|[\s:|-]+\|\s*$/.test(L[i + 1])) {
        const tb = h('table', null, h('thead', null, h('tr', null, celulas(l).map((c) => miudo(h('th'), c))))), b = h('tbody'); i += 2;
        while (i < L.length && /^\s*\|/.test(L[i])) b.append(h('tr', null, celulas(L[i++]).map((c) => miudo(h('td'), c))));
        tb.append(b); out.append(h('div', { class: 'ia-tab', tabindex: '0' }, tb));
      } else if (/^\s*>/.test(l)) { const q = h('blockquote'); while (i < L.length && /^\s*>/.test(L[i])) { miudo(q, L[i++].replace(/^\s*>\s?/, '')); q.append(h('br')); } out.append(q); }
      else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out.append(h('hr')); i++; }
      else if (!l.trim()) i++;
      else {
        const p = h('p'); let n = 0;
        while (i < L.length && L[i].trim() && !/^\s*(`{3,}|~{3,}|#{1,6}\s|[-*+]\s|\d+[.)]\s|>|\|)/.test(L[i]) || (n === 0 && i < L.length)) { if (n++) p.append(h('br')); miudo(p, L[i++]); }
        out.append(p);
      }
    }
    return out;
  }

  // ---------- esqueleto (um só, reaproveitado a cada desenho da tela) ----------
  const abas = h('div', { class: 'ia-abas', role: 'tablist', 'aria-label': 'IA' });
  const corpo = h('div', { class: 'ia-corpo' }), raiz = h('div', { class: 'ia' }, abas, corpo);
  const lado = h('aside', { class: 'ia-lado', 'aria-label': 'Conversas' }), fundo = h('div', { class: 'ia-fundo', onclick: () => painel(false) });
  const topo = h('header', { class: 'ia-topo' }), rolo = h('div', { class: 'ia-rolo', tabindex: '0', role: 'log', 'aria-label': 'Conversa', 'aria-live': 'polite' }), fala = h('div', { class: 'ia-fala' });
  const aviso = h('div', { class: 'ia-aviso', hidden: true, role: 'status' }), status = h('div', { class: 'ia-status', role: 'status' });
  const citacoes = h('div', { class: 'ia-citacoes' }), parando = h('div', { class: 'ia-parando', hidden: true });
  const permissoes = h('small', { class: 'ia-permissoes', hidden: true });
  const compor = h('div', { class: 'ia-compor' }); // a caixa entra quando o compositor é criado, mais abaixo
  const meio = h('section', { class: 'ia-meio' }, topo, rolo, compor);
  rolo.append(fala);
  const chat = h('div', { class: 'ia-chat' }, lado, fundo, meio);
  const painel = (sim) => { chat.classList.toggle('aberto', sim); if (sim) { const b = lado.querySelector('button'); if (b) b.focus(); } };
  raiz.addEventListener('keydown', (e) => { if (e.key === 'Escape' && chat.classList.contains('aberto')) { e.stopPropagation(); painel(false); const b = topo.querySelector('.ia-menu'); if (b) b.focus(); } });
  const noFim = () => rolo.scrollHeight - rolo.scrollTop - rolo.clientHeight < 80;
  const desce = () => { rolo.scrollTop = rolo.scrollHeight; };

  function pintaAbas() {
    abas.replaceChildren(...[['chat', 'conversa', '💬', 'Chat'], ['video', 'video', '🎬', 'Edição de vídeo']].map(([k, ic, em, n]) => h('button', { type: 'button', role: 'tab', class: 'ia-aba' + (S.aba === k ? ' on' : ''), 'aria-selected': String(S.aba === k), onclick: () => { S.aba = k; gravar(LS.aba, k); SFX.play('click'); pinta(); } }, icone(ic, em), n)));
  }
  const cartao = (...f) => h('div', { class: 'ia-centro' }, h('div', { class: 'panel ia-cartao' }, f.flat()));
  function pinta() {
    pintaAbas();
    if (S.aba === 'video' && M.videoPanel) {
      cx.fecharMenu(); cx.pararDitado(false);
      M.videoPanel(corpo, { abrirConversa: M.iaAbrirSessao });
      return;
    }
    if (S.estado === 'abrindo') corpo.replaceChildren(cartao(h('p', { role: 'status' }, 'Abrindo o chat…')));
    else if (S.estado === 'erro') corpo.replaceChildren(telaErro());
    else { if (corpo.firstChild !== chat) corpo.replaceChildren(chat); pintaLado(); pintaTopo(); pintaCompor(); if (!S.id && !S.novo) vazio(); }
  }
  function telaErro() {
    if (S.erro && S.erro.code === 'forbidden_host' && location.hostname !== '127.0.0.1') {
      const u = 'http://127.0.0.1:' + location.port + '/#ia';
      return cartao(h('h2', null, 'Abra pelo endereço seguro'), h('p', null, 'Por segurança, o chat só funciona quando o MyLoot é aberto por este endereço:'), h('p', null, h('a', { href: u, class: 'btn' }, u)));
    }
    return cartao(h('h2', null, 'O chat não abriu'), h('p', null, S.erro ? S.erro.message : ''), bt('Tentar de novo', iniciar, ''));
  }
  const prontoStatus = (st) => st === 'ready' || st === 'unknown';
  const perfis = () => S.providers.flatMap((pr) => pr.profiles.map((pf) => ({ ...pf, providerLabel: pr.label, status: pf.status || pr.status })));
  const disponiveis = () => perfis().filter((pf) => prontoStatus(pf.status));
  const pronto = () => disponiveis().length > 0;
  const comando = (c) => h('div', { class: 'ia-cmd' }, h('code', null, c), bt('Copiar', () => copiar(c)));
  const loginCmd = { claude: 'claude', codex: 'codex login', antigravity: 'agy acp --login' };
  const situacao = { ready: 'Disponível', unknown: 'Login não confirmado', missing: 'Instale a ferramenta e deixe o executável no PATH', login_required: 'Falta entrar na conta', broken: 'A instalação ou o perfil não respondeu' };
  function instrucoesPerfil(pf) {
    if (!pf.home) return comando(loginCmd[pf.provider]);
    const d = pf.home.replace(/'/g, S.platform === 'win32' ? "''" : "'\''");
    const op = S.platform === 'win32' ? "$env:CODEX_HOME = '" + d + "'" : "export CODEX_HOME='" + d + "'";
    return h('div', null, h('p', null, 'Abra um terminal separado e rode as duas linhas para entrar neste perfil.'), comando(op + '\ncodex -c \'cli_auth_credentials_store="file"\' login'));
  }
  // abre na hora com o que já se sabe e procura sozinha as outras contas deste computador
  let contasVistas = false;
  function telaContas() {
    const m = desenhaContas(!contasVistas), fim = (e) => { if (m.isConnected) { desenhaContas(); if (e) avisa(e); } };
    contasVistas = true;
    api('GET', '/providers?accounts=1').then((r) => { S.providers = r.providers; S.platform = r.platform; cx.atualizar(); fim(); }, fim);
  }
  function avisoContas(pr) {
    const L = pr.detected || [], itens = [];
    if (pr.moreThanOneAccount) itens.push(h('p', { class: 'ia-varias' }, '⚠️ Há mais de uma conta do ' + pr.label + ' neste computador. Confira qual está em uso antes de pedir.'));
    if (L.length > 1) {
      itens.push(h('ul', { class: 'ia-achadas' }, L.map((d) => h('li', null, h('code', null, d.folder), h('small', null,
        [d.inUse ? 'em uso' : '', d.account ? 'conta ' + d.account : d.status === 'login_required' ? 'sem login' : 'conta não confirmada'].filter(Boolean).join(' · '))))));
      itens.push(h('p', null, pr.id === 'codex' ? 'O perfil padrão usa a pasta marcada "em uso". Para usar outra conta no chat, adicione um perfil Codex e entre com ela.' : 'O chat usa só a pasta marcada "em uso". Para trocar, entre com a outra conta na própria ferramenta.'));
    }
    if (pr.accountsUnverified) itens.push(h('p', null, L.length > 1 ? 'Alguma destas pastas não informou a conta: não dá para confirmar se há outra.' : 'O ' + pr.label + ' não informou a conta: não dá para confirmar se há mais de uma.'));
    return itens;
  }
  function desenhaContas(procurando) {
    const lista = h('div', { class: 'ia-contas' });
    for (const pr of S.providers) {
      const perf = perfis().filter((pf) => pf.provider === pr.id);
      lista.append(h('section', null, h('h3', null, pr.label), h('p', null, situacao[pr.status] || pr.status),
        avisoContas(pr),
        perf.some((pf) => pf.accountVerifiable === false && prontoStatus(pf.status)) ? h('p', null, 'O MyLoot não consegue detectar trocas de conta em alguns perfis desta ferramenta.') : null,
        pr.t3Available ? bt('Usar Antigravity instalado pelo T3', async () => {
          if (!(await M.escolha('O MyLoot vai abrir o Antigravity encontrado nas ferramentas locais do T3 com as permissões da CLI.', [{ k: 's', t: 'Usar esta instalação' }], 'Instalação do Antigravity'))) return;
          try { await api('POST', '/providers/antigravity/installation', { source: 't3', confirmed: true }); await procurar(true); pinta(); telaContas(); } catch (e) { avisa(e); }
        }) : null,
        perf.map((pf) => h('div', { class: 'ia-perfil' }, h('b', null, pf.label), h('small', null, pf.issue || situacao[pf.status] || pf.status), pf.issue ? null : bt('Como entrar', () => janela(pf.label + ' · ' + pr.label, instrucoesPerfil(pf))))),
        pr.id === 'codex' && perf.length ? bt('Adicionar perfil Codex', () => perguntaTexto('Nome do perfil Codex', '', async (label) => {
          const pf = await api('POST', '/profiles', { provider: pr.id, label });
          setTimeout(() => janela('Entrar em ' + pf.label, instrucoesPerfil(pf), bt('Contas e ferramentas', async () => { await procurar(true); telaContas(); })), 0);
        })) : null));
    }
    return janela('Contas e ferramentas', procurando ? h('p', { role: 'status' }, 'Procurando contas neste computador…') : [], lista, bt('Procurar de novo', async () => { try { await procurar(true, true); telaContas(); pinta(); } catch (e) { avisa(e); } }, ''));
  }
  function vazio() {
    if (!pronto()) { fala.replaceChildren(cartao(h('h2', null, 'Conecte uma ferramenta local'), h('p', null, 'Instale ou faça login no Claude Code, Codex ou Antigravity.'), bt('Contas e ferramentas', telaContas, ''))); return; }
    fala.replaceChildren(cartao(h('h2', null, rotuloIcone('conversa', '💬', 'Converse com suas IAs')), h('p', null, 'Escolha uma pasta e use as ferramentas e permissões da sua instalação.'), bt(rotuloIcone('novo', '➕', 'Nova conversa'), novaConversa, '')));
  }

  // ---------- painel da esquerda ----------
  const ativos = { active: 'Ativas', archived: 'Arquivadas', trashed: 'Lixeira' };
  const dono = document.createElement('div');
  let selo = '';
  function pintaLado() {
    const nova = JSON.stringify([S.filtro, S.sess, S.prox, S.projs, S.id, !!S.novo, pronto()]);
    if (nova === selo && lado.firstChild) return;
    selo = nova;
    const grupos = new Map();
    for (const p of S.projs) if (!p.archivedAt) grupos.set(p.id, []);
    for (const s of S.sess) { if (!grupos.has(s.projectId)) grupos.set(s.projectId, []); grupos.get(s.projectId).push(s); }
    const lista = h('div', { class: 'ia-lista' });
    for (const [pid, L] of grupos) {
      const p = S.projs.find((x) => x.id === pid);
      if (!L.length && S.filtro !== 'active') continue;
      lista.append(h('div', { class: 'ia-proj' }, h('span', { class: 'ia-proj-n', title: p ? p.cwd : '' }, icone('pasta', '📁'), p ? p.name : 'Pasta', p && p.missing ? h('small', { class: 'ia-ruim' }, 'pasta não encontrada') : null),
        p ? botaoIc('novo', '＋', 'Nova conversa em ' + p.name, () => comecar(p)) : null, p ? botaoIc('mais', '⋯', 'Opções da pasta ' + p.name, () => menuProjeto(p)) : null));
      for (const s of L) lista.append(h('div', { class: 'ia-item' + (s.id === S.id ? ' on' : '') },
        h('button', { type: 'button', class: 'ia-abre', 'aria-current': s.id === S.id ? 'true' : null, onclick: () => { painel(false); abrir(s.id); } }, h('span', { class: 'ia-item-t' }, s.title), h('small', null, s.unsaved && !s.running ? '⚠️ final não gravado' : s.waiting ? '🟠 esperando você' : s.running ? '🔵 trabalhando…' : hora(s.updatedAt))),
        botaoIc('mais', '⋯', 'Opções da conversa ' + s.title, () => menuSessao(s))));
    }
    if (!lista.firstChild) lista.append(h('p', { class: 'ia-nada' }, S.filtro === 'active' ? 'Nenhuma conversa ainda.' : S.filtro === 'archived' ? 'Nada arquivado.' : 'A lixeira está vazia.'));
    if (S.prox) lista.append(bt('Mostrar mais', () => listar(true)));
    const rola = lado.querySelector('.ia-lista'), y = rola ? rola.scrollTop : 0;
    lado.replaceChildren(h('div', { class: 'ia-lado-h' }, bt(rotuloIcone('novo', '➕', 'Nova conversa'), novaConversa, '', { 'aria-label': 'Nova conversa', disabled: !pronto() }), botaoIc('mais', '⋯', 'Retomar sessão e backup do chat', menuGeral)),
      h('div', { class: 'ia-filtro', role: 'group', 'aria-label': 'Quais conversas mostrar' }, Object.entries(ativos).map(([k, n]) => h('button', { type: 'button', class: S.filtro === k ? 'on' : '', 'aria-label': n, 'aria-pressed': String(S.filtro === k), onclick: () => { S.filtro = k; listar(); } }, n))), lista);
    lista.scrollTop = y;
  }
  async function listar(mais, quieto) {
    const f = S.filtro;
    try {
      const r = await api('GET', '/sessions?state=' + f + (mais && S.prox ? '&cursor=' + encodeURIComponent(S.prox) : ''));
      if (f !== S.filtro) return;
      S.sess = mais ? S.sess.concat(r.items.filter((x) => !S.sess.some((y) => y.id === x.id))) : r.items; S.prox = r.nextCursor;
      if (S.estado === 'ok' && S.aba === 'chat') pintaLado();
    } catch (e) { if (!quieto) avisa(e); }
  }
  async function projetos() { S.projs = (await api('GET', '/projects')).items; }
  async function refresca() { try { await projetos(); await listar(); } catch (_) {} }

  async function menuSessao(s) {
    const L = [{ k: 'nome', t: '✏️ Mudar o nome' }];
    if (s.state === 'active') L.push({ k: 'archive', t: '📥 Arquivar' });
    else L.push({ k: 'restore', t: s.state === 'trashed' ? '↩️ Tirar da lixeira (vai para Arquivadas)' : '↩️ Voltar para Ativas' });
    if (s.state !== 'trashed') L.push({ k: 'lixo', t: '🗑️ Mandar para a lixeira', perigo: true });
    const k = await M.escolha(s.title, L, 'Conversa');
    if (!k) return;
    try {
      if (k === 'nome') return perguntaTexto('Nome da conversa', s.title, async (t) => { aplicaSessao(await api('PATCH', '/sessions/' + s.id, { revision: (await atual(s.id)).revision, title: t })); refresca(); });
      if (k === 'lixo' && !(await M.confirm('Mandar “' + s.title + '” para a lixeira? Nada é apagado: você pode tirar de lá quando quiser.', 'Mandar para a lixeira'))) return;
      const rev = (await atual(s.id)).revision;
      const r = k === 'lixo' ? await api('DELETE', '/sessions/' + s.id, { revision: rev, confirmed: true }) : await api('POST', '/sessions/' + s.id + '/' + k, { revision: rev });
      M.toast(k === 'lixo' ? '🗑️ Foi para a lixeira' : k === 'archive' ? '📥 Arquivada' : '↩️ Restaurada');
      if (S.id === s.id) await abrir(s.id);
      aplicaSessao(r); refresca();
    } catch (e) { avisa(e); }
  }
  const atual = async (id) => (await api('GET', '/sessions/' + id)).session;
  function perguntaTexto(titulo, valor, ok) {
    const i = h('input', { type: 'text', value: valor, maxlength: '120', 'aria-label': titulo });
    const vai = async () => { const t = i.value.trim(); if (!t) return; try { await ok(t); M.closeModal(); } catch (e) { avisa(e); } };
    i.addEventListener('keydown', (e) => { if (e.key === 'Enter') vai(); });
    janela(titulo, i, h('div', { class: 'row ia-fim' }, bt('Cancelar', () => M.closeModal(), 'ghost'), bt('Salvar', vai, '')));
    setTimeout(() => i.select(), 90);
  }
  async function menuProjeto(p) {
    const k = await M.escolha(p.cwd, [{ k: 'nome', t: '✏️ Mudar o nome' }, { k: 'pasta', t: '📂 Trocar a pasta (vale para conversas novas)' }, { k: 'sessao', t: '🔗 Retomar sessão da ferramenta' }, { k: 'arq', t: '📥 Tirar esta pasta da lista' }], p.name);
    try {
      const muda = async (o) => { await api('PATCH', '/projects/' + p.id, Object.assign({ revision: (S.projs.find((x) => x.id === p.id) || p).revision }, o)); await refresca(); pintaTopo(); };
      if (k === 'nome') perguntaTexto('Nome da pasta na lista', p.name, (t) => muda({ name: t }));
      else if (k === 'pasta') escolherPasta(async (cwd) => { await muda({ cwd, trusted: true }); M.toast('📂 Pasta trocada'); });
      else if (k === 'arq') { await muda({ archived: true }); M.toast('📥 Saiu da lista. As conversas continuam guardadas.'); }
      else if (k === 'sessao') retomar(p);
    } catch (e) { avisa(e); }
  }
  async function menuGeral() {
    const k = await M.escolha('O que você quer fazer?', [{ k: 'contas', t: 'Contas e ferramentas' }, { k: 'sessao', t: '🔗 Retomar sessão da ferramenta' }, { k: 'exp', t: '💾 Exportar backup do chat' }, { k: 'imp', t: '📥 Importar backup do chat' }], 'Chat');
    if (k === 'sessao') { if (!pronto()) return; const L = S.projs.filter((p) => !p.archivedAt); if (!L.length) return escolherPasta(async (cwd) => retomar(await criarProjeto(cwd))); if (L.length === 1) return retomar(L[0]); const id = await M.escolha('Em qual pasta a sessão foi aberta?', L.slice(0, 30).map((p) => ({ k: p.id, t: p.name, fraco: true })), 'Retomar sessão'); if (id) retomar(L.find((p) => p.id === id)); }
    else if (k === 'exp') exportar();
    else if (k === 'imp') importar();
    else if (k === 'contas') telaContas();
  }
  const baixar = (b, nome) => { const u = URL.createObjectURL(b), a = h('a', { href: u, download: nome }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); };
  const tam = (n) => (n < 1024 * 1024 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1024 / 1024).toFixed(1).replace('.', ',') + ' MB');
  const SO_CHAT = 'Este backup tem só o chat: o texto das conversas e a lista de pastas. Não tem os seus itens, tarefas, clientes e anexos do MyLoot (para eles, use Configurações → Dados e backup → Backup completo), nem os arquivos das pastas ou as contas das ferramentas.';
  async function exportar() {
    try {
      const p = await api('GET', '/backup/plan'), d = new Date(), dia = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), n = p.parts.length;
      const foi = h('p', { class: 'ia-nada', role: 'status' });
      const b = bt(n > 1 ? '💾 Baixar os ' + n + ' arquivos' : '💾 Baixar backup do chat', async () => {
        b.disabled = true;
        try {
          for (let k = 1; k <= n; k++) { foi.textContent = n > 1 ? 'Baixando o arquivo ' + k + ' de ' + n + '…' : 'Baixando…'; baixar(await (await pede('GET', '/backup?plan=' + p.nonce + '&part=' + k)).blob(), 'myloot-chat_' + dia + (n > 1 ? '_parte-' + k + '-de-' + n : '') + '.json'); await new Promise((ok) => setTimeout(ok, 400)); }
          foi.textContent = '✅ Pronto. Guarde em um lugar seguro: o arquivo tem o texto das conversas.';
        } catch (e) { foi.textContent = '⚠️ ' + e.message; } finally { b.disabled = false; }
      }, '');
      janela('Exportar backup do chat', h('p', { class: 'ia-so-chat' }, SO_CHAT),
        h('p', null, p.conversations - p.leftCount === 1 ? 'Vai 1 conversa, ' + tam(p.parts[0].bytes) + '.' : 'Vão ' + (p.conversations - p.leftCount) + ' conversas, ' + tam(p.parts.reduce((x, y) => x + y.bytes, 0)) + (n > 1 ? ', em ' + n + ' arquivos. Guarde todos: na importação dá para escolher todos de uma vez.' : '.')),
        p.leftCount ? [h('p', { class: 'ia-ruim' }, '⚠️ Ficam de fora, porque não daria para importar de volta (limite de ' + tam(p.limit) + ' por arquivo):'), h('ul', null, p.left.map((x) => h('li', null, x.title + (x.bytes ? ' (' + tam(x.bytes) + ')' : ''))))] : null,
        p.unreadable ? h('p', { class: 'ia-ruim' }, '⚠️ ' + p.unreadable + (p.unreadable === 1 ? ' conversa danificada no disco não entra' : ' conversas danificadas no disco não entram') + ' no backup. Nada foi apagado.') : null,
        foi, h('div', { class: 'row ia-fim' }, bt('Fechar', () => M.closeModal(), 'ghost'), b));
    } catch (e) { avisa(e); }
  }
  function importar() {
    const i = h('input', { type: 'file', accept: '.json,application/json', multiple: true });
    i.onchange = async () => { for (const f of [...i.files].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }))) if (!(await importarUm(f, i.files.length > 1))) return; };
    i.click();
  }
  // devolve false para parar a fila de arquivos
  async function importarUm(f, varios) {
    const nome = varios ? f.name + ': ' : '';
    if (f.size > 200 * 1024 * 1024) { M.toast('⚠️ ' + nome + 'esse arquivo passa de 200 MB.'); return false; }
    try {
      const r = await api('POST', '/backup/preview', await f.text());
      const n = (x, s, p) => x + ' ' + (x === 1 ? s : p), m = [nome + n(r.novas, 'conversa entra', 'conversas entram') + '.'];
      if (r.iguais) m.push(n(r.iguais, 'já está aqui', 'já estão aqui') + '.');
      if (r.conflitos.length) m.push(n(r.conflitos.length, 'ficou diferente da daqui e não entra', 'ficaram diferentes das daqui e não entram') + ' (' + r.conflitos.slice(0, 3).join(', ') + ').');
      if (r.invalidas) m.push(n(r.invalidas, 'conversa inválida fica', 'conversas inválidas ficam') + ' de fora.');
      if (r.projetos) m.push(n(r.projetos, 'pasta entra na lista', 'pastas entram na lista') + '.');
      if (r.pastasFaltando.length) m.push('Pastas que não existem neste computador: ' + r.pastasFaltando.slice(0, 3).join(', ') + '.');
      m.push('Nada do que você já tem muda. ' + SO_CHAT);
      if (!r.novas && !r.projetos) { if (varios) M.toast(m[0]); else janela('Importar backup do chat', h('p', null, m.join(' '))); return true; }
      if (!(await M.escolha(m.join(' '), [{ k: 's', t: 'Importar' }], 'Importar backup do chat'))) return false;
      const o = await api('POST', '/backup/import', { nonce: r.nonce });
      M.toast('✅ ' + n(o.importadas, 'conversa importada', 'conversas importadas')); refresca();
      return true;
    } catch (e) { avisa(e); return false; }
  }

  // ---------- pasta, projeto e nova conversa ----------
  async function confiar(p, ok) {
    const r = await api('GET', '/folders?path=' + encodeURIComponent(p));
    if (!(await M.escolha('A IA vai poder ler e, com a sua permissão, mudar arquivos nesta pasta. Instruções e automações guardadas nela também passam a valer. Só continue se você confia no que está lá.', [{ k: 's', t: 'Confio nesta pasta' }], 'Você confia nesta pasta?', { icone: '📁', caminhos: [r.path] }))) return;
    await ok(r.path);
  }
  // abre o seletor do próprio computador; o navegador de pastas do app fica de reserva
  async function escolherPasta(ok) {
    if (!M.escolherPasta) return navegarPastas(ok);
    let p;
    try { p = await M.escolherPasta({ titulo: 'Escolha a pasta em que a IA vai trabalhar' }); }
    catch (_) { return navegarPastas(ok); }
    if (!p) return;
    try { await confiar(p, ok); } catch (e) { avisa(e); }
  }
  function navegarPastas(ok) {
    const cam = h('input', { type: 'text', placeholder: 'Cole aqui o caminho da pasta, ou escolha abaixo', 'aria-label': 'Caminho da pasta' }), L = h('div', { class: 'ia-pastas' });
    let aqui = '', vez = 0;
    const usar = bt('Usar esta pasta', async () => {
      const p = cam.value.trim() || aqui; if (!p) return;
      usar.disabled = true;
      try {
        await confiar(p, ok);
      } catch (e) { avisa(e); } finally { usar.disabled = false; }
    }, '');
    const ir = async (p, cursor) => {
      const v = ++vez;
      try {
        const r = await api('GET', '/folders?path=' + encodeURIComponent(p) + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
        if (v !== vez) return;
        aqui = r.path; cam.value = r.path;
        if (!cursor) { L.replaceChildren(); if (r.parent !== null) L.append(h('button', { type: 'button', onclick: () => ir(r.parent) }, '⬆️ Voltar uma pasta')); }
        L.append(...r.items.map((x) => h('button', { type: 'button', onclick: () => ir(x.path) }, icone('pasta', '📁'), x.name)));
        if (!r.items.length && !cursor) L.append(h('p', { class: 'ia-nada' }, 'Não há pastas aqui dentro. Se é esta, clique em “Usar esta pasta”.'));
        if (r.nextCursor) { const b = bt('Mostrar mais', () => { b.remove(); ir(p, r.nextCursor); }); L.append(b); }
        if (!cursor) L.scrollTop = 0;
      } catch (e) { avisa(e); }
    };
    cam.addEventListener('keydown', (e) => { if (e.key === 'Enter') ir(cam.value.trim()); });
    janela('Escolher pasta', h('div', { class: 'row ia-cam' }, cam, bt('Ir', () => ir(cam.value.trim()), 'ghost')), L, h('div', { class: 'row ia-fim' }, bt('Cancelar', () => M.closeModal(), 'ghost'), usar));
    ir('');
  }
  async function criarProjeto(cwd) { const p = await api('POST', '/projects', { cwd, trusted: true }); await projetos(); return p; }
  async function novaConversa(contexto) {
    if (!pronto()) return;
    painel(false);
    const L = S.projs.filter((p) => !p.archivedAt && !p.missing);
    if (L.length) {
      const k = await M.escolha('Em qual pasta a IA vai trabalhar?', L.slice(0, 30).map((p) => ({ k: p.id, t: '📁 ' + p.name, fraco: true })).concat({ k: 'nova', t: '📂 Escolher pasta' }), 'Nova conversa');
      if (!k) return;
      if (k !== 'nova') return comecar(L.find((p) => p.id === k), contexto);
    }
    escolherPasta(async (cwd) => comecar(await criarProjeto(cwd), contexto));
  }
  async function comecar(p, contexto, restaurando = false) {
    if (!pronto()) return;
    painel(false);
    fecharVoz(); guardaRascunho(); despeja(); cx.fecharMenu(); cx.pararDitado(false); pararSse(); S.gen++;
    S.id = null; S.s = null; S.novo = { projectId: p.id, participants: [] };
    equipeNova();
    S.runs.clear(); gravar(LS.id, ''); gravar(LS.novo, p.id);
    cx.definirEscolha(null); seloCx = '';
    fala.replaceChildren(h('div', { class: 'ia-centro' }, h('p', { class: 'ia-nada' }, 'Conversa nova em ' + p.cwd)));
    trazRascunho(); pinta(); if (!restaurando) campo.focus();
    if (typeof contexto === 'string' && contexto) acrescentaContexto(contexto);
  }
  async function retomar(p) {
    const perf = disponiveis();
    const k = perf.length === 1 ? perf[0].id : await M.escolha('De qual ferramenta é a sessão?', perf.map((pf) => ({ k: pf.id, t: pf.providerLabel + ' · ' + pf.label })), 'Retomar sessão');
    const pf = perf.find((x) => x.id === k);
    if (!pf) return;
    const L = h('div', { class: 'ia-pastas' }, h('p', { class: 'ia-nada' }, 'Procurando sessões…')), cod = h('input', { type: 'text', placeholder: 'Código da sessão', 'aria-label': 'Código da sessão' });
    const liga = async (id) => { try { const s = await api('POST', '/sessions/import-native', { projectId: p.id, profileId: pf.id, nativeSessionId: id }); M.closeModal(); S.filtro = 'active'; await listar(); abrir(s.id); if (s.already) M.toast('Essa sessão já estava aqui.'); } catch (e) { avisa(e); } };
    const ajuda = pf.provider === 'codex' ? 'Depois de vincular, você pode consultar as mensagens anteriores nas opções do participante.' : 'As próximas respostas aparecem aqui. Para ler as mensagens anteriores, abra a ferramenta.';
    janela('Retomar sessão · ' + pf.providerLabel, h('p', null, 'Sessões em “' + p.name + '”. ' + ajuda), L, h('div', { class: 'row ia-cam' }, cod, bt('Retomar', () => liga(cod.value), '')));
    async function listarNativas(cursor) {
      try {
        const r = await api('GET', '/projects/' + p.id + '/native-sessions?profileId=' + pf.id + '&limit=30' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
        if (!cursor) L.replaceChildren();
        L.append(...r.items.map((x) => h('button', { type: 'button', disabled: x.active && pf.provider === 'codex', onclick: async () => {
          if (x.active && !(await M.escolha('Usar a sessão em duas janelas ao mesmo tempo pode misturar as respostas.', [{ k: 's', t: 'Retomar mesmo assim', perigo: true }], 'Sessão aberta'))) return;
          liga(x.id);
        } }, x.name, x.active ? ' (aberta agora)' : '')));
        if (!r.items.length && !cursor) L.append(h('p', { class: 'ia-nada' }, 'Nenhuma sessão encontrada nesta pasta.'));
        if (r.nextCursor) L.append(bt('Mostrar mais', (e) => { e.currentTarget.remove(); listarNativas(r.nextCursor); }));
      } catch (e) { L.replaceChildren(h('p', { class: 'ia-nada' }, e.message)); }
    }
    listarNativas();
  }

  // ---------- topo e caixa de escrever ----------
  const logo = (provider, n) => { const s = M.logoIA(provider, n); s.setAttribute('aria-hidden', 'true'); return s; };
  function pintaTopo() {
    const base = S.s || S.novo, escolhido = S.desenho ? null : parte();
    const p = S.projs.find((x) => x.id === (escolhido?.workspaceProjectId || base?.projectId));
    const onde = S.s ? escolhido?.cwd || S.s.cwd : p?.cwd || '';
    const isolada = p && p.id !== base?.projectId ? p.name + ' · ' : '';
    const L = participantes(), vistas = L.slice(0, 4);
    const bEquipe = base && L.length ? h('button', { type: 'button', class: 'ia-equipe-b', title: 'IAs desta conversa', 'aria-label': 'IAs desta conversa: ' + L.map((x) => x.label).join(', '), onclick: () => janelaEquipe() }, vistas.map((x) => logo(x.provider, 18)), L.length > 4 ? h('span', null, '+' + (L.length - 4)) : null) : '';
    topo.replaceChildren(h('button', { type: 'button', class: 'icon-btn ia-menu', 'aria-label': 'Ver conversas', title: 'Ver conversas', onclick: () => painel(true) }, icone('menu', '☰')),
      h('div', { class: 'ia-tit' }, h('b', null, S.s ? S.s.title : S.novo ? 'Nova conversa' : 'Chat'), h('small', { title: onde }, isolada + onde), permissoes), bEquipe,
      S.s ? botaoIc('mais', '⋯', 'Opções da conversa', () => menuSessao(S.s)) : '');
  }
  const todos = () => (S.s || S.novo)?.participants || [];
  const participantes = () => todos().filter((p) => !p.inactive);
  const parte = () => todos().find((p) => p.id === S.agent) || (S.s ? participantes()[0] : null);
  const autor = (id) => S.s?.participants.find((p) => p.id === id)?.label || 'IA';
  const iaDe = (id) => S.s?.participants.find((p) => p.id === id)?.provider;
  const perfilDe = (p) => perfis().find((x) => x.id === p?.profileId);
  function equipeNova() { S.agent = null; S.desenho = null; S.quotes = []; }
  function rascParticipante(pf, workspaceProjectId, label = pf.providerLabel, e) {
    const c = e || { modelId: pf.defaultModelId, effort: pf.defaultEffort, modeId: null };
    if (!c.modeId && (pf.provider === 'claude' || pf.provider === 'codex')) {
      throw new Error('Não consegui confirmar as permissões de ' + pf.providerLabel + '. Confira as opções da ferramenta e tente de novo.');
    }
    return { id: uuid(), profileId: pf.id, provider: pf.provider, label, workspaceProjectId, modelId: c.modelId ?? null, effort: c.effort ?? null, modeId: c.modeId ?? null, confirmedWide: c.confirmedWide || undefined, speed: c.speed || null, ultracode: !!c.ultracode };
  }
  // velocidade e Ultracode só vão quando ligados: um servidor 3.1 não conhece esses campos
  const serializa = ({ label, profileId, workspaceProjectId, modelId, effort, modeId, confirmedWide, speed, ultracode }) =>
    ({ label, profileId, workspaceProjectId, modelId, effort, modeId, confirmedWide, ...(speed ? { speed } : {}), ...(ultracode ? { ultracode: true } : {}) });
  const escolhaDe = (p) => ({ profileId: p.profileId, provider: p.provider, modelId: p.modelId ?? null, effort: p.effort ?? null, modeId: p.modeId ?? null, speed: p.speed === 'fast' ? 'fast' : null, ultracode: p.ultracode === true, confirmedWide: !!p.confirmedWide });
  const chaveNome = (n) => n.normalize('NFC').toLowerCase();
  function nomeLivre(nome, L) { const usados = new Set(L.map((p) => chaveNome(p.label))); let n = nome; for (let i = 2; usados.has(chaveNome(n)); i++) n = nome + ' ' + i; return n; }
  // a segunda conta da mesma ferramenta entra com o nome da conta, o mesmo que o @ mostra
  const nomeNovo = (pf, L, nome) => nomeLivre(nome?.length <= 56 && L.some((p) => p.provider === pf.provider) ? nome : (L.some((p) => p.provider === pf.provider || p.profileId && perfis().find((x) => x.id === p.profileId)?.provider === pf.provider) ? pf.providerLabel + ' ' + pf.label : pf.providerLabel).slice(0, 56), L);
  // quem já está na conversa com este perfil; a IA em uso vem primeiro
  function comPerfil(profileId) {
    const a = parte();
    if (a && a.profileId === profileId) return a;
    const L = todos().filter((p) => p.profileId === profileId);
    return L.find((p) => !p.inactive) || L[0] || null;
  }
  const doAlvo = (a) => a.participantId ? todos().find((p) => p.id === a.participantId && p.profileId === a.profileId) : (a.profileId ? comPerfil(a.profileId) : null);
  function trocaAgente(p) { S.agent = p.id; S.desenho = null; seloCx = ''; pintaTopo(); pintaCompor(); guardaRascunho(); }

  function janelaEquipe() {
    const trava = rodando() || (S.s && S.s.state !== 'active');
    const linha = (p) => {
      const pf = perfilDe(p), emUso = !S.desenho && parte()?.id === p.id && !p.inactive;
      const b = h('div', { class: 'ia-membro' + (p.inactive ? ' fora' : '') }, logo(p.provider, 22),
        h('div', null, h('b', null, p.label), h('small', null, [pf ? pf.providerLabel + ' · ' + pf.label : 'Perfil desligado', p.inactive ? 'fora da conversa' : emUso ? 'em uso' : '', p.cwd || S.projs.find((x) => x.id === p.workspaceProjectId)?.cwd].filter(Boolean).join(' · '))),
        p.inactive ? bt('Trazer de volta', async () => { if (await muda(p, { inactive: false })) janelaEquipe(); }, 'ghost sm', { disabled: trava })
          : emUso ? null : bt('Usar', () => { M.closeModal(); trocaAgente(p); cx.focar(); }, 'ghost sm', { 'aria-label': 'Usar ' + p.label }),
        p.inactive ? null : bt('Opções', () => menuAgente(p), 'ghost sm', { disabled: trava, 'aria-label': 'Opções de ' + p.label }));
      return b;
    };
    janela('IAs desta conversa', h('p', null, 'Para chamar mais de uma na mesma mensagem, escreva @ na caixa e escolha. Cada uma recebe o texto que vem depois da sua marcação.'), todos().map(linha),
      trava && S.s && rodando() ? h('p', { class: 'ia-nada', role: 'status' }, 'Espere a resposta terminar para mudar quem participa.') : null,
      bt('Adicionar IA (outra pasta ou conta)', adicionar, 'ghost', { disabled: trava || S.enviando || !pronto() || todos().length >= 20 }));
  }
  async function adicionar() {
    const s = S.s || S.novo, lista = disponiveis();
    const escolha = h('select', { 'aria-label': 'Ferramenta e perfil' }, lista.map((pf) => h('option', { value: pf.id }, pf.providerLabel + ' · ' + pf.label)));
    const pastas = h('select', { 'aria-label': 'Pasta do participante' }, h('option', { value: s.projectId }, 'Pasta da conversa'),
      S.projs.filter((p) => !p.archivedAt && !p.missing && p.id !== s.projectId).map((p) => h('option', { value: p.id }, p.name)));
    const nome = h('input', { type: 'text', maxlength: '60', 'aria-label': 'Nome do participante' });
    const sugerir = () => { nome.value = nomeLivre(lista.find((pf) => pf.id === escolha.value)?.providerLabel || 'IA', todos()); };
    escolha.addEventListener('change', sugerir); sugerir();
    const salvar = bt('Adicionar', async () => {
      if (!nome.value.trim()) return;
      salvar.disabled = true;
      try {
        const pf = lista.find((x) => x.id === escolha.value), draft = rascParticipante(pf, pastas.value, nome.value.trim(), await cx.escolhaPronta(pf.id));
        let p = draft;
        if (S.s) {
          const result = await api('PATCH', '/sessions/' + s.id, { revision: S.s.revision, participants: [serializa(draft)] });
          p = result.participants.at(-1); aplicaSessao(result);
        } else S.novo.participants.push(p);
        M.closeModal(); trocaAgente(p);
      } catch (e) { avisa(e); } finally { salvar.disabled = false; }
    }, '');
    janela('Adicionar IA', h('label', null, 'Ferramenta e perfil', escolha), h('label', null, 'Nome', nome), h('label', null, 'Pasta do participante', pastas), salvar);
  }
  async function menuAgente(p) {
    const pf = perfilDe(p), L = [];
    if (S.s && pf) L.push({ k: 'padrao', t: 'Como mudar o padrão da ferramenta' });
    if (S.s && p.provider === 'codex' && p.imported) L.push({ k: 'historico', t: 'Ver histórico do Codex' });
    if (participantes().length > 1 || !S.s) L.push({ k: 'remover', t: 'Retirar participante' });
    if (!p.started && disponiveis().some((f) => f.id !== p.profileId && (!S.s || f.provider === p.provider))) L.push({ k: 'perfil', t: 'Trocar ferramenta ou perfil' });
    L.unshift({ k: 'nome', t: 'Mudar nome' });
    const k = await M.escolha((pf?.providerLabel || p.provider) + ' · ' + (pf?.label || 'Perfil desligado') + (p.cwd ? '\n' + p.cwd : ''), L, p.label);
    if (k === 'nome') perguntaTexto('Nome do participante', p.label, (label) => muda(p, { label }));
    if (k === 'perfil') {
      const escolhas = disponiveis().filter((f) => f.id !== p.profileId && (!S.s || f.provider === p.provider));
      const id = await M.escolha('Escolha quem vai usar este lugar na conversa.', escolhas.map((f) => ({ k: f.id, t: f.providerLabel + ' · ' + f.label })), 'Ferramenta e perfil');
      const f = escolhas.find((f) => f.id === id);
      if (f) {
        if (S.s) await muda(p, { profileId: f.id, modelId: null, effort: null, modeId: null, speed: null, ultracode: false });
        else await muda(p, Object.assign({ profileId: f.id, provider: f.provider, label: f.providerLabel }, (({ modelId, effort, modeId, speed, ultracode }) => ({ modelId, effort, modeId, speed, ultracode }))(await cx.escolhaPronta(f.id))), false);
      }
    }
    if (k === 'remover') {
      if (S.s) await muda(p, { inactive: true });
      else S.novo.participants = todos().filter((x) => x.id !== p.id);
      if (S.agent === p.id) { S.agent = S.s ? participantes().find((x) => x.id !== p.id)?.id || null : null; if (!S.s) cx.definirEscolha(null); }
      seloCx = ''; pintaTopo(); pintaCompor();
    }
    if (k === 'historico') historicoCodex(p);
    if (k === 'padrao') {
      try {
        const r = await api('POST', '/profiles/' + pf.id + '/native-default/preview', { modeId: p.modeId });
        janela('Padrão de ' + pf.providerLabel, h('p', null, r.instruction), pf.home ? h('code', null, pf.home) : null);
      } catch (e) { avisa(e); }
    }
  }
  function historicoCodex(p) {
    const id = S.id, lista = h('div', { class: 'ia-historico-nativo' }), nota = h('p', { role: 'status' }), mais = bt('Ver mensagens mais antigas', () => carregar(cursor));
    let cursor = null;
    async function carregar(pagina) {
      mais.disabled = true; nota.textContent = 'Consultando o Codex…';
      try {
        const r = await api('GET', '/sessions/' + id + '/participants/' + p.id + '/native-history' + (pagina ? '?cursor=' + encodeURIComponent(pagina) : ''));
        cursor = r.nextCursor;
        const cards = r.entries.map((e) => h('article', { class: 'ia-msg' }, h('b', null, e.role === 'user' ? 'Você' : p.label), h('pre', null, e.text),
          e.shortened ? h('small', null, 'Trecho exibido. Abra a sessão no Codex para ler a mensagem inteira.') : null));
        lista.prepend(...cards);
        nota.textContent = r.shortened ? 'Esta página contém um trecho do histórico.' : !cards.length && !pagina ? 'Nenhuma mensagem de texto nesta sessão.' : '';
      } catch (e) { nota.textContent = e.message; cursor = null; }
      finally { mais.hidden = !cursor; mais.disabled = false; }
    }
    mais.hidden = true;
    janela('Histórico do Codex', mais, lista, nota);
    carregar(null);
  }
  function catalogo(pf) {
    const p = S.s && comPerfil(pf.id);
    if (p?.options) return Promise.resolve(p.options);
    if (!S.catalogs.has(pf.id)) {
      const cache = S.catalogs;
      cache.set(pf.id, api('GET', '/providers/' + pf.provider + '/profiles/' + pf.id + '/options').catch((e) => { cache.delete(pf.id); throw e; }));
    }
    return S.catalogs.get(pf.id);
  }
  let opcoesDe = new Map(); // perfil -> catálogo já lido, para os avisos da caixa
  async function consultaAcp(pf) {
    if (S.enviando || rodando()) return;
    S.enviando = true; pintaCompor();
    try {
      await despeja();
      const pd = { alvos: [{ profileId: pf.id, provider: pf.provider }], escolha: cx.escolha() };
      const parts = S.id ? await garante(pd) : await materializa(pd);
      if (!parts) return;
      const id = S.id, p = parts[0];
      S.agent = p.id; S.desenho = null;
      const s = await comConfianca(() => api('POST', '/sessions/' + id + '/participants/' + p.id + '/options', {}), id, [p]);
      if (s) {
        aplicaSessao(s);
        const atual = s.participants.find((a) => a.id === p.id), o = atual?.options;
        const modo = o?.modes?.find((m) => m.id === o.defaultModeId && !m.wide);
        if (atual && !atual.started && !atual.imported && !atual.modeId && modo) await muda(atual, { modeId: modo.id });
        cx.atualizar();
        M.toast('✅ Opções de ' + p.label + ' carregadas.');
      }
    } catch (e) { avisa(e); }
    finally { S.enviando = false; seloCx = ''; pintaCompor(); }
  }
  const rodando = () => [...S.runs.values()].some((r) => r.status === 'queued' || r.status === 'running');
  async function confirmaModo(p, label) {
    const persistencia = p.provider === 'codex' && p.modeId === 'danger-full-access' ? ' O Codex pode gravar esta pasta como confiável (trust_level) na própria configuração. Isso pode afetar o uso do Codex fora do MyLoot.' : '';
    return M.escolha('Com “' + label + '”, a ferramenta pode ampliar o acesso e executar ações sem perguntar.' + persistencia, [{ k: 's', t: 'Entendi, ligar ' + label, perigo: true }], 'Tem certeza?');
  }

  // ---------- a caixa ----------
  // nomes que o @ reconhece: quem está na conversa e as outras IAs deste computador
  function mencionaveis() {
    const ativas = todos(), L = [], usados = new Set();
    const por = (nome, x) => { let n = nome; for (let i = 2; usados.has(chaveNome(n)); i++) n = nome + ' ' + i; usados.add(chaveNome(n)); L.push(Object.assign({ nome: n }, x)); };
    for (const p of ativas) { const pf = perfilDe(p); por(p.label, { participantId: p.id, profileId: p.profileId, provider: p.provider, pronto: !!pf && prontoStatus(pf.status), detalhe: [pf ? (pf.providerLabel === p.label ? pf.label : pf.providerLabel + ' · ' + pf.label) : 'Perfil desligado', p.cwd && S.s && p.cwd !== S.s.cwd ? p.cwd : '', p.inactive ? 'Fora da conversa' : ''].filter(Boolean).join(' · ') }); }
    const resto = perfis().filter((pf) => !ativas.some((p) => p.profileId === pf.id));
    for (const pf of resto) {
      const unica = perfis().filter((x) => x.provider === pf.provider).length === 1;
      por(unica ? pf.providerLabel : pf.providerLabel + ' ' + pf.label, { profileId: pf.id, provider: pf.provider, pronto: prontoStatus(pf.status), detalhe: unica ? pf.label : 'Outra conta' });
    }
    // o nome da conta continua valendo depois que ela entra na conversa; o nome curto vai para a primeira IA da ferramenta
    const apelido = (x, nome) => { if (x && nome && !usados.has(chaveNome(nome))) { usados.add(chaveNome(nome)); (x.apelidos = x.apelidos || []).push(nome); } };
    for (const x of L) { const pf = perfis().find((y) => y.id === x.profileId); if (pf) apelido(x, pf.providerLabel + ' ' + pf.label); }
    for (const [prov, curto] of [['claude', 'Claude'], ['codex', 'Codex'], ['antigravity', 'Antigravity']]) {
      const x = L.find((y) => y.provider === prov && y.pronto && !todos().find((p) => p.id === y.participantId)?.inactive) || L.find((y) => y.provider === prov && y.pronto) || L.find((y) => y.provider === prov);
      apelido(x, curto); apelido(x, S.providers.find((pr) => pr.id === prov)?.label);
    }
    return L;
  }
  const jaFalou = (p) => p.imported || [...S.runs.values()].some((r) => r.participantId === p.id && r.status !== 'interrupted');
  const novaNaConversa = (a) => { if (!S.s || !S.runs.size) return false; const p = doAlvo(a); return !p || !jaFalou(p); };
  const enviarAnexo = (file, progresso, sinal, denovo) => new Promise((ok, ruim) => {
    (S.tok ? Promise.resolve() : boot()).then(() => {
      if (sinal?.aborted) return ruim(new DOMException('Envio cancelado.', 'AbortError'));
      const x = new XMLHttpRequest();
      x.open('POST', '/api/chat/attachments?name=' + encodeURIComponent(file.name || 'imagem.png'));
      x.timeout = 120000;
      x.ontimeout = () => ruim(new Error('O anexo demorou a subir. Tente de novo.'));
      for (const [k, v] of [['X-MyLoot', '1'], ['X-MyLoot-Chat', '1'], ['X-MyLoot-Chat-Token', S.tok], ['Content-Type', file.type || 'application/octet-stream']]) x.setRequestHeader(k, v);
      x.upload.onprogress = (e) => { if (e.lengthComputable && progresso) progresso(e.loaded / e.total); };
      const cancelar = () => x.abort();
      sinal?.addEventListener('abort', cancelar, { once: true });
      x.onloadend = () => sinal?.removeEventListener('abort', cancelar);
      x.onabort = () => ruim(new DOMException('Envio cancelado.', 'AbortError'));
      x.onerror = () => ruim(new Erro(0));
      x.onload = () => {
        let j = null; try { j = JSON.parse(x.responseText); } catch (_) {}
        if (x.status === 201 && j) return ok(j);
        if (x.status === 401 && !denovo) { S.tok = null; return enviarAnexo(file, progresso, sinal, true).then(ok, ruim); }
        ruim(x.status === 404 ? new Error('Feche e abra o MyLoot para usar anexos.') : new Erro(x.status, j && j.erro));
      };
      x.send(file);
    }, ruim);
  });
  let bancoAnexos;
  function abreAnexos() {
    if (!bancoAnexos) bancoAnexos = new Promise((ok, falha) => {
      const r = indexedDB.open('ml.ia.anexos-pendentes', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('arquivos', { keyPath: ['chave', 'id'] }).createIndex('rascunho', 'chave');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => falha(r.error);
    });
    return bancoAnexos;
  }
  async function pendenteAnexo(modo, op) {
    const b = await abreAnexos();
    return new Promise((ok, falha) => {
      const tx = b.transaction('arquivos', modo), r = op(tx.objectStore('arquivos'));
      tx.oncomplete = () => ok(r.result);
      tx.onabort = () => falha(tx.error);
    });
  }
  const rascunhoAnexo = {
    listar: (chave) => pendenteAnexo('readonly', (s) => s.index('rascunho').getAll(chave)),
    guardar: (a) => pendenteAnexo('readwrite', (s) => s.put(a)),
    tirar: (chave, id) => pendenteAnexo('readwrite', (s) => s.delete([chave, id])),
  };
  function miniatura(a) {
    return pede('GET', '/attachments/' + encodeURIComponent(a.id)).then((r) => r.blob())
      .then((b) => /^image\/(png|jpeg|webp|gif)$/.test(b.type) ? URL.createObjectURL(b) : null).catch(() => null);
  }
  function aoMudar(e, campos, trocou) {
    if (trocou) {
      const p = comPerfil(e.profileId);
      if (!p) { S.agent = S.s ? S.agent : null; S.desenho = S.s ? e : null; pintaTopo(); pintaCompor(); return guardaRascunho(); }
      S.agent = p.id; S.desenho = null; pintaTopo();
    }
    if (S.desenho) S.desenho = e;
    else if (parte() && parte().profileId === e.profileId) {
      const x = {};
      for (const k of campos) if (['modelId', 'effort', 'modeId', 'speed', 'ultracode'].includes(k)) x[k] = e[k];
      if (Object.keys(x).length) { if (S.s) agendaMuda(parte(), x, e); else Object.assign(parte(), x, 'modeId' in x ? { confirmedWide: e.confirmedWide || undefined } : {}); }
    }
    pintaCompor(); guardaRascunho();
  }
  // A barra agrupa ajustes. O PATCH sai mesmo se a página fechar antes do prazo.
  let pend = null, pendId = 0, gravando = null;
  const camposEscolha = ['modelId', 'effort', 'modeId', 'speed', 'ultracode'];
  const chaveAjuste = (s, p) => 'ml.ia.ajuste.' + s + '.' + p;
  function lerAjuste(k) { try { return JSON.parse(ler(k) || 'null'); } catch (_) { return null; } }
  function agendaMuda(p, x, e) {
    if (pend && (pend.s !== S.id || pend.p !== p.id)) despeja();
    pend = pend || { s: S.id, p: p.id, perfil: p.profileId, revision: S.s.revision, antes: escolhaDe(p), x: {}, amplo: false };
    Object.assign(pend.x, x);
    if ('modeId' in x) pend.amplo = e.confirmedWide;
    const k = chaveAjuste(pend.s, pend.p), anterior = lerAjuste(k);
    const campos = anterior?.perfil === p.profileId ? anterior.campos || {} : {};
    for (const [nome, valor] of Object.entries(pend.x)) {
      if (nome === 'modeId' && pend.amplo) delete campos[nome];
      else campos[nome] = { antes: campos[nome] ? campos[nome].antes : escolhaDe(p)[nome], valor };
    }
    pend.marca = JSON.stringify({ perfil: p.profileId, campos });
    gravar(k, pend.marca);
    clearTimeout(pendId);
    if (pend.amplo) despeja(); else pendId = setTimeout(despeja, 300);
  }
  function retomaAjustes(s) {
    for (const p of s.participants) {
      const k = chaveAjuste(s.id, p.id), marca = ler(k), salvo = lerAjuste(k);
      if (!salvo) continue;
      const x = {}, opcoes = p.options || opcoesDe.get(p.profileId);
      let conflito = false;
      if (salvo.perfil === p.profileId) for (const nome of camposEscolha) {
        const c = salvo.campos?.[nome], antes = escolhaDe(p)[nome];
        if (!c || c.valor === antes) continue;
        if (nome === 'modeId' && c.valor != null && !['manual', 'acceptEdits', 'plan', 'auto', 'read-only', 'workspace-write'].includes(c.valor) &&
          !opcoes?.modes?.some((m) => m.id === c.valor && !m.wide)) { conflito = true; continue; }
        if (c.antes === antes) x[nome] = c.valor;
        else conflito = true;
      }
      if (conflito) M.toast('Um ajuste mudou em outra janela. Confira as opções desta IA.');
      if (Object.keys(x).length) {
        if (pend) despeja();
        pend = { s: s.id, p: p.id, perfil: p.profileId, revision: s.revision, antes: escolhaDe(p), x, marca, amplo: false };
        despeja();
      } else if (ler(k) === marca) gravar(k, '');
    }
  }
  function despeja() {
    clearTimeout(pendId);
    const d = pend; pend = null;
    if (!d) return gravando;
    const grava = async () => {
      const k = chaveAjuste(d.s, d.p);
      const manda = async (revision) => (await pede('PATCH', '/sessions/' + d.s, Object.assign({ revision, participants: [Object.assign({ id: d.p }, d.x)] }, d.amplo ? { confirmedWide: true } : {}), undefined, true)).json();
      const atualiza = (s, conferir) => {
        const p = s?.participants.find((x) => x.id === d.p && x.profileId === d.perfil);
        if (!p || p.inactive) throw new Erro(409, { message: 'O participante mudou. Confira a conta e os ajustes.', code: 'alvo_mudou' });
        if (conferir) {
          const escolha = escolhaDe(p);
          if (Object.keys(d.x).some((nome) => escolha[nome] !== d.antes[nome] && escolha[nome] !== d.x[nome])) {
            throw new Erro(409, { message: 'Um ajuste mudou em outra janela. Confira as opções desta IA.' });
          }
        }
        return manda(s.revision);
      };
      try {
        let r;
        try { r = S.id === d.s && S.s ? await atualiza(S.s) : await manda(d.revision); }
        catch (e) { if (e.status !== 409 || d.amplo || ['wide_unconfirmed', 'alvo_mudou'].includes(e.code)) throw e; r = await atualiza(await atual(d.s), true); }
        if (ler(k) === d.marca) gravar(k, '');
        aplicaSessao(r);
        return true;
      } catch (e) {
        if (e.status >= 400 && e.status < 500 && ler(k) === d.marca) gravar(k, '');
        avisa(e);
        if (S.id === d.s) try { aplicaSessao(await atual(d.s)); } catch (_) {}
        return false;
      }
    };
    const fim = gravando ? gravando.then(grava) : grava();
    gravando = fim;
    fim.then(() => { if (gravando === fim) { gravando = null; seloCx = ''; pintaCompor(); } });
    return fim;
  }
  const cx = M.compositor({
    rotulo: 'Mensagem para a IA', placeholder: 'Escreva para a IA. Use @ para chamar mais de uma', rotuloEnviar: 'Enviar', mencoes: true, anexos: true, vozVivo: true, chaveEscolha: 'ml.ia.escolha',
    perfis, catalogo: async (pf) => { const o = await catalogo(pf); opcoesDe.set(pf.id, o); if (S.estado === 'ok' && S.aba === 'chat') setTimeout(pintaCompor, 0); return o; },
    enviarAnexo, rascunhoAnexo, miniatura, mencionaveis, novaNaConversa, aoMudar,
    aoAnexoFora: (k, a) => {
      const r = leRascunho(k) || { t: '', e: null, targets: [], quotes: [] };
      gravaRascunhoEm(k, { ...r, attachments: [...(r.attachments || []), a] });
    },
    salvaDe: (id) => { const p = comPerfil(id); return p ? escolhaDe(p) : null; },
    travado: () => (S.s && rodando() ? 'Espere a resposta terminar para trocar modelo e ajustes.' : ''),
    confirmarModo: (e, m) => confirmaModo(e, m.label),
    aoConectar: () => { const p = parte(); if (S.s && p && !p.profileId && !S.desenho) religar(); else telaContas(); },
    aoConsultar: consultaAcp, aoEnviar, aoParar: parar, aoVozVivo: falarAoVivo,
    aoTexto: () => { guardaRascunho(); pintaParar(); },
  });
  const campo = cx.campo;
  campo.classList.add('ia-campo');
  compor.append(aviso, citacoes, cx.el, parando, status);

  let seloCx = '';
  function sincroniza() {
    if (S.enviando || (pend && pend.s === S.id && pend.p === S.agent)) return;
    const p = S.desenho ? null : parte();
    const e = S.desenho || (p ? escolhaDe(p) : null), selo = JSON.stringify([S.id, S.novo && S.novo.projectId, e]);
    if (selo === seloCx) return;
    seloCx = selo;
    if (!e) return; // conversa nova sem IA fixa: vale o que está na caixa
    const a = cx.escolha();
    if (gravando && a?.profileId === e.profileId && e.profileId && !cx.ehNova()) return;
    if (S.desenho && a && a.profileId === e.profileId) return;
    if (!a || cx.ehNova() || ['profileId', 'modelId', 'effort', 'modeId', 'speed', 'ultracode'].some((k) => a[k] !== e[k])) cx.definirEscolha(e);
  }
  let seloParar = '';
  function pintaParar() {
    const ult = [...S.runs.values()].filter((r) => r.status === 'running' || r.status === 'queued'), ids = [...new Set(ult.map((r) => r.participantId))];
    const mostra = ids.length > 1 || (ids.length === 1 && (cx.texto().trim() || cx.anexos().length));
    const selo = JSON.stringify(mostra ? ids.map((id) => [id, autor(id), ult.some((r) => r.participantId === id && r.status === 'running')]) : []);
    if (selo === seloParar) return;
    seloParar = selo;
    parando.hidden = !mostra;
    parando.replaceChildren(...(mostra ? ids.map((id) => h('button', { type: 'button', class: 'ia-para', 'aria-label': 'Parar ' + autor(id), onclick: () => pararAgente(id) }, logo(iaDe(id), 16), ult.some((r) => r.participantId === id && r.status === 'running') ? 'Parar ' + autor(id) : autor(id) + ' na fila · tirar')) : []));
  }
  function pintaCompor() {
    const base = S.s || S.novo, vivo = rodando(), ativa = !S.s || S.s.state === 'active';
    compor.hidden = !base;
    permissoes.hidden = true;
    if (!base) return;
    sincroniza();
    const p = S.desenho ? null : parte(), solta = !!S.s && !!p && !p.profileId;
    const pf = p ? perfilDe(p) : perfis().find((x) => x.id === cx.escolha()?.profileId), o = p?.options || (pf && opcoesDe.get(pf.id));
    const semDisco = !!(S.s && S.s.unsaved && !vivo);
    cx.estado({ ocupado: S.enviando, desativado: !ativa, bloqueado: semDisco, motivo: semDisco ? 'Libere espaço no disco para continuar.' : !ativa ? 'Restaure a conversa para enviar.' : '', rodando: vivo });
    pintaParar();
    const ult = [...S.runs.entries()].filter(([, r]) => r.status === 'running' || r.status === 'queued');
    aviso.replaceChildren(); aviso.hidden = true;
    const mostra = (t, ...b) => { aviso.hidden = false; aviso.append(h('span', null, t), ...b); };
    if (!ativa) mostra(S.s.state === 'trashed' ? 'Esta conversa está na lixeira.' : 'Esta conversa está arquivada.', bt('Restaurar', async () => { try { await api('POST', '/sessions/' + S.id + '/restore', { revision: (await atual(S.id)).revision }); await abrir(S.id); refresca(); } catch (e) { avisa(e); } }));
    else if (semDisco) mostra('⚠️ Não consegui gravar no disco o final da última resposta. Libere espaço no disco: o MyLoot continua tentando sozinho, e a conversa volta quando conseguir.');
    else if (solta) mostra('Vincule um perfil local para este participante.', bt('Ligar', religar, 'sm', { disabled: !pronto() }));
    else if (!pf || !prontoStatus(pf.status)) mostra('Este perfil está indisponível.', bt('Contas e ferramentas', telaContas));
    else if (o?.status === 'unavailable') mostra('O catálogo desta ferramenta está indisponível.', bt('Contas e ferramentas', telaContas));
    else if (p?.needsModeConfirmation) mostra('Confirme as permissões restauradas antes de enviar.', bt('Rever permissões', async () => {
      const label = o?.modes.find((m) => m.id === p.modeId)?.label || p.modeId;
      if (await confirmaModo(p, label)) await muda(p, { modeId: p.modeId }, true);
    }));
    else if (pf.accountVerifiable === false) mostra('O MyLoot não consegue detectar se você trocar a conta deste perfil.');
    const modo = S.s && p?.effectiveMode && (o?.modes.find((x) => x.id === (p.effectiveMode === 'default' ? 'manual' : p.effectiveMode))?.label || p.effectiveMode);
    permissoes.hidden = !modo;
    permissoes.textContent = modo ? 'Permissões em uso: ' + modo : '';
    permissoes.title = permissoes.textContent;
    status.textContent = !navigator.onLine && vivo ? 'Sem internet…' : S.queda ? 'Reconectando ao MyLoot…' : ult.some(([, r]) => r.status === 'running' && r.reason === 'background') ? 'Uma tarefa continua em segundo plano…' : ult.some(([, r]) => r.status === 'running') ? (fala.querySelector('.ia-pede:not(.feito)') ? 'Uma IA pede sua decisão.' : 'Trabalhando…') : ult.length ? 'Na fila: aguarde uma pasta ou vaga ficar livre.' : '';
    status.classList.toggle('vivo', vivo);
  }
  async function muda(p, x, confirmado) {
    const id = S.id, gen = S.gen;
    if (!todos().some((a) => a.id === p.id)) return false;
    let ok = true;
    if (!S.s) { Object.assign(p, x); if ('modeId' in x) p.confirmedWide = !!confirmado || undefined; }
    else {
      await despeja();
      if (S.gen !== gen) return false;
      try { aplicaSessao(await api('PATCH', '/sessions/' + id, Object.assign({ revision: S.s.revision, participants: [Object.assign({ id: p.id }, x)] }, confirmado ? { confirmedWide: true } : {}))); }
      catch (e) { ok = false; avisa(e); if (e.status === 409) { try { aplicaSessao(await atual(id)); } catch (_) {} } }
    }
    seloCx = ''; pintaTopo(); pintaCompor();
    return ok;
  }
  async function religar() {
    const p = parte(), L = disponiveis().filter((pf) => pf.provider === p.provider);
    if (!L.length) return telaContas();
    const id = await M.escolha('O participante só continua de onde parou se o histórico existir neste perfil.', L.map((pf) => ({ k: pf.id, t: pf.label })), 'Vincular perfil');
    if (!id) return;
    await muda(p, { profileId: id });
    pinta();
  }
  // resposta que acabou sem o final gravado não fica "Trabalhando…" para sempre
  function semFinal(ids) { for (const id of ids || []) { const r = S.runs.get(id) || {}; if (!r.status || ['queued', 'running'].includes(r.status)) { r.status = 'unsaved'; S.runs.set(id, r); } } for (const n of fala.querySelectorAll('.ia-pede:not(.feito)')) if (ids && ids.length && !rodando()) for (const b of n.querySelectorAll('button,input')) b.disabled = true; }
  function aplicaSessao(s) {
    if (!S.s || !s || s.id !== S.id) return;
    const antes = JSON.stringify(S.s.participants.map((p) => [p.id, p.label, p.inactive, p.profileId, p.options]));
    S.s = s;
    if (antes !== JSON.stringify(s.participants.map((p) => [p.id, p.label, p.inactive, p.profileId, p.options]))) cx.atualizar();
    pintaTopo(); pintaCompor();
  }

  // rascunho: sobrevive a trocar de conversa, sair da tela e recarregar. Leva junto o código do envio, para não repetir o turno.
  // t, e, targets e quotes são os mesmos da 3.1; o resto é opcional
  const chaveR = () => LS.rasc + (S.id || (S.novo ? 'novo.' + S.novo.projectId : ''));
  // A 3.1 regrava o rascunho com os campos que conhece. A referência dos anexos fica acessível ao voltar à 3.2.
  const chaveExtra = (chave) => 'ml.ia.rascunho-extra.' + chave.slice(LS.rasc.length);
  function leObjeto(chave) {
    try { const r = JSON.parse(ler(chave) || 'null'); return r && typeof r === 'object' && !Array.isArray(r) ? r : null; }
    catch (_) { return null; }
  }
  function leRascunho(chave) {
    const r = leObjeto(chave), extra = leObjeto(chaveExtra(chave));
    return extra ? Object.assign({}, extra, r) : r;
  }
  function gravaRascunhoEm(chave, r) {
    const extra = r?.attachments?.length || r?.levar === false
      ? JSON.stringify({ ...(r.attachments?.length ? { attachments: r.attachments } : {}), ...(r.levar === false ? { levar: false } : {}) }) : '';
    gravar(chaveExtra(chave), extra);
    gravar(chave, r ? JSON.stringify(r) : '');
  }
  let envio = null, alvosLegados = [];
  function rascunho() {
    const t = cx.texto(), anexos = cx.anexos(), marcados = cx.partes(t).map((x) => doAlvo(x.alvo)?.id).filter(Boolean);
    if (!t && !S.quotes.length && !anexos.length && !cx.anexosPendentes()) return null;
    const targets = envio?.text === t && alvosLegados.length ? alvosLegados : marcados.length ? marcados : parte() ? [parte().id] : [];
    const e = (S.desenho || S.novo) && cx.escolha();
    const escolha = e ? { profileId: e.profileId, modelId: e.modelId, effort: e.effort, speed: e.speed, ultracode: e.ultracode, modeId: e.confirmedWide ? null : e.modeId } : null;
    return { t, e: envio?.text === t ? envio : null, targets, quotes: S.quotes, agent: S.agent, ...(envio?.text === t && alvosLegados.length ? { legado: true } : {}), ...(cx.levar() ? {} : { levar: false }), ...(anexos.length ? { attachments: anexos } : {}), ...(S.desenho ? { perfil: S.desenho.profileId } : {}), ...(escolha ? { escolha } : {}) };
  }
  function guardaRascunho() { if (S.id || S.novo) gravaRascunhoEm(chaveR(), rascunho()); }
  function trazRascunho() {
    const r = leRascunho(chaveR());
    alvosLegados = [];
    let t = typeof r?.t === 'string' ? r.t : '';
    envio = typeof r?.e === 'string' ? { id: r.e, text: r.t } : typeof r?.e?.id === 'string' ? r.e : null;
    if (Array.isArray(r?.quotes)) S.quotes = r.quotes;
    const ativas = participantes(), dest = Array.isArray(r?.targets) ? ativas.filter((p) => r.targets.includes(p.id)) : [];
    if (envio && !('levar' in envio) && (!('agent' in r) || r.legado) && dest.length > 1) alvosLegados = dest.map((p) => p.id);
    if (S.id && r && 'agent' in r) { if (todos().some((p) => p.id === r.agent)) S.agent = r.agent; }
    else if (S.id && dest.length > 1 && t && !alvosLegados.length) {
      // rascunho da 3.1 para várias IAs: os destinos das caixas de marcar viram marcações no começo do texto
      const marcados = cx.partes(t).map((x) => x.alvo.participantId);
      if (dest.length !== marcados.length || !dest.every((p) => marcados.includes(p.id))) {
        const L = mencionaveis();
        t = dest.map((p) => '@' + L.find((x) => x.participantId === p.id).nome).join(' ') + ' ' + t;
        envio = null;
      }
    } else if (S.id && dest.length === 1) S.agent = dest[0].id;
    const id = r?.escolha?.profileId || r?.perfil, pf = perfis().find((x) => x.id === id);
    if (pf && prontoStatus(pf.status) && (!S.id || !comPerfil(pf.id))) {
      const escolha = cx.restaurarEscolha(pf, r?.escolha);
      if (S.id) S.desenho = escolha;
    }
    cx.definirAnexos(r?.attachments, chaveR()); cx.definirLevar(r?.levar !== false); cx.definirTexto(t);
    pintaCitacoes();
  }
  function acrescentaContexto(texto) {
    if (S.enviando) return M.toast('Aguarde o envio atual para anexar o item.');
    const novo = [cx.texto(), texto].filter(Boolean).join('\n\n');
    if (new TextEncoder().encode(novo).length > 128 * 1024) {
      M.toast('⚠️ O contexto excede o limite da mensagem. Reduza o texto do item ou do rascunho.');
      return;
    }
    cx.definirTexto(novo); guardaRascunho(); campo.focus();
    M.toast('📎 Contexto no rascunho. Revise antes de enviar.');
  }
  // a conversa só nasce no primeiro envio, com quem a mensagem chama e quem já foi adicionado à mão
  async function materializa(pd, manterVoz = false) {
    const n = S.novo, gen = S.gen, chave = chaveR(), novos = [...n.participants], meus = [];
    for (const a of pd.alvos) {
      const fixo = doAlvo(a);
      let p = novos.find((x) => (fixo ? x.id === fixo.id : x.profileId === a.profileId));
      if (!p) {
        if (a.participantId) throw new Error('O destinatário mudou. Confira as marcações antes de enviar.');
        const pf = perfis().find((x) => x.id === a.profileId);
        if (!pf || !prontoStatus(pf.status)) throw new Error('Este perfil está indisponível. Confira as contas antes de enviar.');
        const e = pd.escolha?.profileId === a.profileId && (!pd.marcado || !pd.escolha.confirmedWide)
          ? pd.escolha : await cx.escolhaPronta(a.profileId);
        novos.push(p = rascParticipante(pf, n.projectId, nomeNovo(pf, novos, a.nome), e));
      }
      meus.push(novos.indexOf(p));
    }
    if (S.gen !== gen) return null;
    const original = ler(chave), r = leRascunho(chave);
    const m = await api('POST', '/sessions', { projectId: n.projectId, participants: novos.map(serializa) }, AbortSignal.timeout(20000));
    if (r) gravaRascunhoEm(LS.rasc + m.id, { ...r, targets: meus.map((i) => m.participants[i].id), agent: m.participants[meus[0]].id });
    if (gen === S.gen) {
      if (!await abrir(m.id, manterVoz)) return null;
    } else refresca();
    if (ler(chave) === original) gravaRascunhoEm(chave, null);
    return S.id === m.id ? meus.map((i) => S.s.participants.find((p) => p.id === m.participants[i].id)) : null;
  }
  // traz para a conversa quem a mensagem chama: reativa, vincula o perfil solto ou cria o participante
  async function garante(pd) {
    const id = S.id, gen = S.gen, s = S.s, pedidos = [], onde = [];
    for (const a of pd.alvos) {
      if (S.gen !== gen) return null;
      const p = doAlvo(a);
      if (a.participantId && !p) throw new Error('O destinatário mudou. Confira as marcações antes de enviar.');
      if (p) { if (p.inactive) pedidos.push({ id: p.id, inactive: false }); onde.push(p.id); continue; }
      const pf = perfis().find((x) => x.id === a.profileId);
      if (!pf || !prontoStatus(pf.status)) throw new Error('Este perfil está indisponível. Confira as contas antes de enviar.');
      const solta = participantes().find((x) => !x.profileId && x.provider === a.provider && !onde.includes(x.id));
      if (solta) {
        const k = await M.escolha('“' + solta.label + '” está sem perfil nesta conversa. Só continua de onde parou se o histórico existir em ' + pf.label + '.', [{ k: 'liga', t: 'Vincular a ' + pf.label }, { k: 'nova', t: 'Entrar como outra IA' }], 'Vincular perfil');
        if (!k || S.gen !== gen) return null;
        if (k === 'liga') { pedidos.push({ id: solta.id, profileId: pf.id }); onde.push(solta.id); continue; }
      }
      const e = pd.escolha?.profileId === pf.id && (!pd.marcado || !pd.escolha.confirmedWide)
        ? pd.escolha : await cx.escolhaPronta(pf.id);
      const novos = pedidos.filter((x) => !x.id);
      pedidos.push(serializa(rascParticipante(pf, S.s.projectId, nomeNovo(pf, s.participants.concat(novos), a.nome), e)));
      onde.push(novos.length);
    }
    if (S.gen !== gen) return null;
    if (pedidos.length) {
      if (rodando()) { M.toast('Espere a resposta atual terminar para chamar outra IA. O texto continua na caixa.'); return null; }
      const antes = new Set(todos().map((p) => p.id));
      const r = await api('PATCH', '/sessions/' + id, { revision: S.s.revision, participants: pedidos }, AbortSignal.timeout(20000));
      const nasceram = r.participants.filter((p) => !antes.has(p.id));
      for (const [i, x] of onde.entries()) if (typeof x === 'number') onde[i] = nasceram[x].id;
      if (S.id !== id) return null;
      aplicaSessao(r);
    }
    return S.id === id ? onde.map((x) => S.s.participants.find((p) => p.id === x)) : null;
  }
  async function comConfianca(acao, id, parts, sinal) {
    for (let n = 0; ; n++) {
      sinal?.throwIfAborted();
      try { return await acao(); }
      catch (e) {
        if (e.code !== 'folder_untrusted' || n >= parts.length) throw e;
        const p = parts.find((x) => x.id === e.participantId) || (parts.length === 1 ? parts[0] : null);
        if (!p) throw e;
        const pastas = Array.isArray(e.folders) && e.folders.length ? e.folders : [p.cwd], extras = Array.isArray(p.extraDirs) ? p.extraDirs : [];
        if (!(await M.escolha(p.label + ' trabalha em: ' + pastas.join(' e ') + '. Só continue se você confia no que está ' + (pastas.length > 1 ? 'nestas pastas.' : 'nesta pasta.'), [{ k: 's', t: pastas.length > 1 ? 'Confio nestas pastas' : 'Confio nesta pasta' }], pastas.length > 1 ? 'Você confia nestas pastas?' : 'Você confia nesta pasta?'))) return null;
        sinal?.throwIfAborted();
        await api('POST', '/sessions/' + id + '/trust', Object.assign({ participantId: p.id, cwd: p.cwd }, extras.length ? { extraDirs: extras } : {}));
      }
    }
  }
  // manda a mensagem e devolve { id, runs }; null quando a pessoa desistiu ou falta algum passo. O texto da caixa não é tocado aqui
  async function manda(pd, guardado, sinal) {
    const gen = S.gen;
    if (await despeja() === false || S.gen !== gen) return null;
    sinal?.throwIfAborted();
    if (guardado && envio?.text === pd.texto && alvosLegados.length) {
      const alvos = alvosLegados.map((id) => todos().find((p) => p.id === id));
      if (alvos.every((p) => p?.profileId && !p.inactive && perfilDe(p) && prontoStatus(perfilDe(p).status))) {
        pd = { ...pd, marcado: false, levarConversa: false, alvos: alvos.map((p) => ({ profileId: p.profileId, participantId: p.id, texto: pd.texto })) };
      } else { M.toast('Confira quem vai receber este rascunho antes de enviar.'); return null; }
    }
    const nova = !S.id, parts = nova ? await materializa(pd, !!sinal) : await garante(pd);
    if (!parts) return null;
    if (parts.some((p) => p.provider === 'antigravity' && !p.modeId && !p.started && !p.imported)) {
      M.toast('Antes da primeira mensagem ao Antigravity, use Consultar opções no menu e escolha uma permissão.');
      return null;
    }
    const id = S.id, textos = new Map();
    pd.alvos.forEach((a, i) => { const x = parts[i].id; textos.set(x, textos.has(x) ? textos.get(x) + '\n\n' + a.texto : a.texto); });
    const ids = [...textos.keys()], quotes = guardado ? S.quotes.map((q) => q.ref) : [], attachments = (pd.anexos || []).map((a) => a.id);
    const partes = pd.marcado ? ids.map((participantId) => ({ participantId, text: textos.get(participantId) })) : null;
    let carry = pd.levarConversa && !nova && S.runs.size ? ids.filter((x) => !jaFalou(parts.find((p) => p.id === x))) : [];
    let env = { id: uuid() };
    if (guardado) {
      const assinatura = JSON.stringify(attachments.length || partes ? [ids, quotes, attachments, partes] : [ids, quotes]);
      // o mesmo envio repetido leva o mesmo código e o mesmo histórico: o servidor não abre o turno duas vezes
      if (!envio || envio.text !== pd.texto || (envio.assinatura && envio.assinatura !== assinatura) || (Array.isArray(envio.carry) && !!envio.levar !== !!pd.levarConversa)) envio = { id: uuid(), text: pd.texto, assinatura, carry, levar: !!pd.levarConversa };
      else if (Array.isArray(envio.carry)) carry = envio.carry;
      env = envio; guardaRascunho();
    }
    const corpoMsg = Object.assign({ clientMessageId: env.id, text: pd.texto, participantIds: ids, quotes }, attachments.length ? { attachments } : {}, partes ? { parts: partes } : {}, carry.length ? { carry } : {});
    let r;
    const enviar = () => {
      const prazo = AbortSignal.timeout(20000);
      return api('POST', '/sessions/' + id + '/messages', corpoMsg, sinal ? AbortSignal.any([prazo, sinal]) : prazo);
    };
    try { r = await comConfianca(enviar, id, parts, sinal); }
    catch (e) { e.rascunhoEnvio = { id, clientMessageId: env.id }; throw e; }
    if (!r) return null;
    if (S.id === id) { if (ids.length === 1 || !ids.includes(S.agent)) S.agent = ids[0]; S.desenho = null; }
    return { id, runs: r.runs || [], clientMessageId: env.id };
  }
  async function aoEnviar(pd) {
    if (S.enviando) return false;
    S.enviando = true; pintaCompor();
    try {
      const r = await manda(pd, true);
      if (!r) return false;
      setTimeout(() => listar(false, true), 300);
      if (S.id !== r.id) {
        const k = LS.rasc + r.id, salvo = leRascunho(k);
        if (salvo?.e?.id === r.clientMessageId && salvo.t === pd.texto) gravaRascunhoEm(k, null);
        return false;
      }
      envio = null; alvosLegados = [];
      S.quotes = []; pintaCitacoes(); desce();
      if (cx.texto() === pd.texto) gravaRascunhoEm(LS.rasc + r.id, null);
      return true;
    } catch (e) {
      if (e.code === 'message_not_started' && e.rascunhoEnvio) {
        const { id, clientMessageId } = e.rascunhoEnvio, chave = LS.rasc + id, r = leRascunho(chave);
        if (S.id === id && envio?.id === clientMessageId) { envio = null; guardaRascunho(); }
        else if (r?.e?.id === clientMessageId) gravaRascunhoEm(chave, { ...r, e: null });
      }
      // este aviso fica na conversa: é longo demais para um recado que some, e o texto continua no campo
      if (e.code === 'folder_in_use' && S.id === e.rascunhoEnvio?.id) { linhaEstado('⚠️ ' + e.message, 'ruim'); desce(); } else avisa(e);
      if (S.id && (e.status === 422 || e.status === 409)) { try { aplicaSessao(await atual(S.id)); } catch (_) {} }
      return false;
    } finally { S.enviando = false; seloCx = ''; pintaTopo(); pintaCompor(); }
  }
  // voz ao vivo: cada fala é um envio de verdade; o rascunho digitado fica como está
  // a conversa por voz continua enquanto a pessoa navega pelo MyLoot ou usa outra janela: só acaba se ela encerrar ou abrir outra conversa
  let vozAtiva = null, parciais = new Map();
  function fecharVoz() {
    const v = vozAtiva;
    if (!v) return;
    vozAtiva = null;
    v.espera.abort();
    v.painel?.fechar?.();
  }
  function falarAoVivo() {
    if (!M.vozVivo || S.enviando || vozAtiva) return;
    if (M.vozVivo.motivo && M.vozVivo.motivo()) return M.toast('⚠️ ' + M.vozVivo.motivo());
    const e = cx.escolha(), pf = e && perfis().find((x) => x.id === e.profileId);
    if (!pf || !prontoStatus(pf.status)) return telaContas();
    const gen0 = chaveR();
    let alvo = S.desenho ? null : parte(), escolhaVoz = e;
    const temAcessoAmplo = (esc, p) => esc?.confirmedWide || p?.needsModeConfirmation ||
      [esc?.modeId, p?.effectiveMode].some((modo) => modo && (['danger-full-access', 'dangerFullAccess', 'bypassPermissions', 'externalSandbox'].includes(modo) ||
        (p?.options || opcoesDe.get(esc.profileId))?.modes?.some((m) => m.id === modo && m.wide)));
    if (temAcessoAmplo(e, alvo) || (S.s && !e.modeId) || (alvo && (!alvo.modeId || alvo.profileId !== e.profileId))) return M.toast('Para conversar por voz, escolha uma permissão no menu, como Automático ou Só leitura.');
    const configuracao = (c) => JSON.stringify([c.profileId, c.modelId, c.effort, c.modeId, c.speed, c.ultracode]);
    let conversa = S.id;
    const v = { espera: new AbortController(), painel: null };
    let vezes = 0; parciais = new Map();
    vozAtiva = v;
    const mesmaConversa = () => vozAtiva === v && (conversa ? S.id === conversa : chaveR() === gen0 || S.enviando);
    v.painel = M.vozVivo({
      titulo: parte()?.label || pf.providerLabel,
      conversaAtiva: mesmaConversa,
      abrirConversa: () => mostrarChat().catch(avisa),
      aoFalar: async (texto, turno, aoParte) => {
        const sinal = turno ? AbortSignal.any([turno, v.espera.signal]) : v.espera.signal;
        if (!mesmaConversa()) throw new Error('A conversa mudou. Abra a voz de novo.');
        if (S.enviando) throw new Error('Um envio ainda está em andamento.');
        S.enviando = true; pintaCompor();
        let r;
        try {
          const esc = S.s ? cx.escolha() : await cx.escolhaPronta(pf.id);
          sinal.throwIfAborted();
          if (!esc?.modeId || temAcessoAmplo(esc, parte()) || (conversa && (parte()?.id !== alvo?.id || configuracao(esc) !== configuracao(escolhaVoz)))) throw new Error('A IA ou seus ajustes mudaram. Abra a voz de novo.');
          // na primeira fala a IA fica sabendo que é voz: resposta curta começa e termina mais rápido
          const pedido = vezes ? texto : texto + '\n\n[Conversa por voz: daqui em diante responda curto, em até 3 frases faladas, sem listas, tabelas nem código. Só use ferramentas quando o pedido precisar.]';
          r = await manda({ texto, marcado: !vezes, escolha: esc, alvos: [{ profileId: esc.profileId, provider: esc.provider, participantId: alvo?.id, texto: pedido }], anexos: [], levarConversa: false }, false, sinal);
        }
        finally { S.enviando = false; seloCx = ''; pintaTopo(); pintaCompor(); }
        sinal.throwIfAborted();
        if (!r) throw new Error('A mensagem não foi enviada.');
        vezes++;
        if (!conversa && S.id === r.id) { alvo = parte(); escolhaVoz = cx.escolha(); }
        conversa = r.id;
        setTimeout(() => listar(false, true), 300);
        desce();
        return respostaDe(r, sinal, aoParte);
      },
      aoInterromper: () => { if (mesmaConversa()) return parar(); },
      aoFechar: (motivo, tinhaFoco) => {
        v.espera.abort();
        if (vozAtiva === v) { vozAtiva = null; if (dentro && tinhaFoco) cx.focar(); }
        if (!dentro && !vozAtiva) { pararSse(); S.gen++; }
      },
      precisaDecisao: () => mesmaConversa() && rodando() && !!fala.querySelector('.ia-pede:not(.feito)'),
    });
    if (v.painel === null) fecharVoz();
  }
  let finais = new Map(), erros = new Map();
  async function respostaDe({ id, runs }, sinal, aoParte) {
    sinal.throwIfAborted();
    await new Promise((ok, falha) => {
      const limpar = () => { clearInterval(timer); sinal.removeEventListener('abort', cancelar); };
      const cancelar = () => { limpar(); falha(sinal.reason); };
      const conferir = () => {
        if (aoParte) { const t = runs.map((r) => parciais.get(r.id)?.t).filter(Boolean).join('\n\n'); if (t) aoParte(t); }
        if (S.id !== id) { limpar(); falha(new Error('A conversa mudou. A resposta continua nela.')); }
        else if (runs.every((r) => { const x = S.runs.get(r.id); return x && x.status && !['queued', 'running'].includes(x.status); })) { limpar(); ok(); }
      };
      const timer = setInterval(conferir, 150);
      sinal.addEventListener('abort', cancelar, { once: true });
      conferir();
    });
    const textos = runs.map((r) => finais.get(r.id)).filter(Boolean);
    if (textos.length) return textos.join('\n\n');
    const erro = runs.map((r) => erros.get(r.id)).find(Boolean);
    if (erro) throw new Error(erro);
    return '';
  }
  async function parar() { try { await api('POST', '/sessions/' + S.id + '/cancel', {}); status.textContent = 'Parando…'; } catch (e) { avisa(e); } }
  async function pararAgente(id) {
    const session = S.id;
    const runs = [...S.runs.entries()].filter(([, r]) => r.participantId === id && ['running', 'queued'].includes(r.status));
    try { await Promise.all(runs.map(([r]) => api('POST', '/sessions/' + session + '/runs/' + r + '/cancel', {}))); }
    catch (e) { avisa(e); }
  }
  function pintaCitacoes() {
    const embaixo = noFim();
    citacoes.replaceChildren(...S.quotes.map((q, i) => h('div', { class: 'ia-citacao' }, h('b', null, 'Trecho de ' + q.author),
      h('pre', null, q.text), bt('Tirar trecho', () => { S.quotes.splice(i, 1); pintaCitacoes(); guardaRascunho(); }))));
    if (embaixo) desce();
  }
  function citar(id, p, n) {
    if (S.quotes.length >= 5) return M.toast('Você já selecionou cinco trechos.');
    const texto = h('textarea', { readonly: true, rows: '7', 'aria-label': 'Resposta para selecionar' });
    texto.value = n.texto;
    janela('Citar resposta de ' + autor(p), h('p', null, 'Selecione o trecho no texto abaixo. Se nada estiver selecionado, serão usados até os primeiros 8 mil caracteres.'), texto,
      bt('Usar trecho', () => {
        const start = texto.selectionStart === texto.selectionEnd ? 0 : texto.selectionStart;
        const end = Math.min(start + 8000, texto.selectionStart === texto.selectionEnd ? n.texto.length : texto.selectionEnd);
        if (end <= start) return;
        S.quotes.push({ ref: { messageId: id, start, end }, author: autor(p), text: n.texto.slice(start, end) });
        M.closeModal(); pintaCitacoes(); guardaRascunho(); campo.focus();
      }, ''));
  }

  // ---------- conversa: eventos viram elementos, uma vez só ----------
  let nos = new Map(), sujos = new Set(), quadro = 0;
  function pintaTexto(n) { n.alvo.replaceChildren(n.texto.length > 200000 ? h('pre', null, n.texto) : marcado(n.texto)); }
  function agenda(n) { sujos.add(n); if (!quadro) quadro = requestAnimationFrame(() => { quadro = 0; const f = noFim(); for (const x of sujos) pintaTexto(x); sujos.clear(); if (f) desce(); }); }
  function bolha(id, participante) {
    let n = nos.get(id);
    if (!n) {
      const alvo = h('div', { class: 'ia-txt' });
      const quote = h('button', { type: 'button', class: 'ia-copia', hidden: true, onclick: () => citar(id, participante, n) }, 'Citar');
      n = { texto: '', alvo, quote, el: h('article', { class: 'ia-msg ia-dela' }, h('div', { class: 'ia-quem' }, logo(iaDe(participante), 18), h('b', null, autor(participante)), h('button', { type: 'button', class: 'ia-copia', onclick: () => copiar(n.texto) }, 'Copiar'), quote), alvo) };
      nos.set(id, n); fala.append(n.el);
    }
    return n;
  }
  const SIT = { running: '⏳', done: '✔', error: '✖' };
  function ferramenta(d) {
    let n = nos.get('f' + d.itemId);
    if (!n) {
      n = { ic: h('span', { class: 'ia-fer-s' }), nome: h('b'), res: h('code'), el: null };
      n.el = h('div', { class: 'ia-fer' }, n.ic, n.nome, n.res);
      nos.set('f' + d.itemId, n); fala.append(n.el);
    }
    n.ic.textContent = SIT[d.status] || '•'; n.ic.title = d.status === 'error' ? 'Não deu certo ou foi negado' : d.status === 'done' ? 'Feito' : 'Em andamento';
    n.el.dataset.s = d.status; if (d.name) n.nome.textContent = d.name; if (d.summary) { n.res.textContent = d.summary; n.res.title = d.summary; }
  }
  function pedido(e) {
    const d = e.data, acao = h('div', { class: 'ia-pede-a' }), el = h('section', { class: 'ia-pede', 'aria-label': 'Pedido da IA' }), id = S.id;
    const deQuem = S.s?.participants.length > 1 ? autor(e.participantId) + ' · ' : '';
    const responde = async (corpo) => {
      for (const b of el.querySelectorAll('button,input')) b.disabled = true;
      try { await api('POST', '/sessions/' + id + '/approvals/' + d.approvalId, corpo); }
      catch (x) { avisa(x); if (x.code !== 'approval_closed') for (const b of el.querySelectorAll('button,input')) b.disabled = b.dataset.sim != null && !el.dataset.visto; }
    };
    if (d.kind === 'question' && Array.isArray(d.questions)) {
      el.append(h('h4', null, '❓ ' + deQuem + 'Pergunta'));
      const campos = d.questions.map((q, qi) => {
        const nome = 'q' + d.approvalId + qi, tipo = q.multiSelect ? 'checkbox' : 'radio', outro = h('input', { type: 'text', placeholder: 'Escreva a sua resposta', 'aria-label': 'Outra resposta' });
        const mk = (v, t, desc) => h('label', { class: 'ia-op' }, h('input', { type: tipo, name: nome, value: v }), h('span', null, t, desc ? h('small', null, desc) : null));
        const l = mk('outro', 'Outra resposta'); l.querySelector('input').dataset.outro = '1'; outro.addEventListener('input', () => { l.querySelector('input').checked = true; });
        const f = h('fieldset', null, h('legend', null, q.question), q.options.map((o) => mk(o.label, o.label, o.description)), l, outro);
        el.append(f);
        return () => [...f.querySelectorAll('input:checked')].map((i) => (i.dataset.outro ? outro.value.trim() : i.value)).filter(Boolean).join(', ');
      });
      acao.append(bt('Responder', () => { const answers = Object.create(null); for (let i = 0; i < campos.length; i++) { const v = campos[i](); if (!v) return M.toast('Responda todas as perguntas.'); answers[d.questions[i].question] = v; } responde({ answers }); }, 'sm'), bt('Não responder', () => responde({ decisionId: 'deny' })));
    } else {
      el.append(h('h4', null, d.kind === 'plan' ? '📋 ' + deQuem + 'Plano para aprovar' : '🔐 ' + deQuem + 'Permissão: ' + d.title));
      // o texto vai cru e inteiro (até o plano): formatar poderia esconder um pedaço do que está sendo aprovado
      const txt = d.description || '', inteiro = d.reviewable === true && d.chars === txt.length;
      const det = h('pre', { class: 'ia-det', tabindex: '0', 'aria-label': 'Pedido completo' }, txt || 'Sem detalhes.'), nota = h('p', { class: 'ia-rever', role: 'status' });
      el.append(det, nota);
      let visto = false;
      const libera = () => {
        if (visto || el.classList.contains('feito')) return;
        // só libera depois que o fim do pedido apareceu na tela
        if (inteiro && det.isConnected && det.clientHeight > 0 && det.scrollHeight - det.scrollTop - det.clientHeight < 4) { visto = true; el.dataset.visto = '1'; nota.textContent = ''; for (const b of acao.querySelectorAll('button[data-sim]')) b.disabled = false; }
      };
      nota.textContent = inteiro ? 'Leia o pedido até o fim para liberar o botão de permitir.' : 'O pedido completo não está disponível para revisão. Negue e peça à IA uma ação menor ou com os detalhes necessários.';
      for (const o of d.options || []) {
        if (o.id !== 'deny' && !inteiro) continue;
        acao.append(bt(o.label, () => { if (o.id === 'deny' || visto) responde({ decisionId: o.id }); }, o.id === 'deny' ? 'ghost sm' : 'sm', o.id === 'deny' ? null : { disabled: true, 'data-sim': true }));
      }
      det.addEventListener('scroll', libera, { passive: true });
      new ResizeObserver(libera).observe(det);
    }
    el.append(acao);
    nos.set('a' + d.approvalId, { el, acao }); fala.append(el);
  }
  function linhaEstado(t, cls, ...b) { const e = h('div', { class: 'ia-linha ' + (cls || ''), role: cls === 'ruim' ? 'alert' : null }, h('span', null, t), ...b); fala.append(e); return e; }
  let depoisId = 0;
  const depois = () => { clearTimeout(depoisId); depoisId = setTimeout(async () => { const id = S.id; listar(false, true); if (!id) return; try { const d = await api('GET', '/sessions/' + id); if (S.id === id) { semFinal(d.unsavedRuns); aplicaSessao(d.session); } } catch (_) {} }, 250); };
  function anexoDaMensagem(a) {
    const nome = String(a.name || 'arquivo'), img = /^image\/(png|jpeg|webp|gif)$/.test(a.type || ''), mini = h('span', { class: 'ia-an-mini', 'aria-hidden': 'true' }, icone('anexo', '📎'));
    if (img) miniatura(a).then((u) => {
      if (!u) return;
      if (!mini.isConnected) return URL.revokeObjectURL(u);
      const libera = () => URL.revokeObjectURL(u);
      mini.replaceChildren(h('img', { src: u, alt: '', onload: libera, onerror: libera }));
    });
    return h('button', { type: 'button', class: 'ia-anexo', title: nome, 'aria-label': 'Baixar o anexo ' + nome, onclick: async () => { try { baixar(await (await pede('GET', '/attachments/' + a.id)).blob(), nome); } catch (e) { avisa(e); } } }, mini, h('span', null, h('b', null, nome), h('small', null, tam(Number(a.size) || 0))));
  }
  function aplica(e, vivo) {
    if (e.seq <= S.seq) return;
    S.seq = e.seq;
    const d = e.data, f = noFim();
    if (e.type === 'message.user') {
      const ids = Array.isArray(d.participantIds) ? d.participantIds : [], partes = Array.isArray(d.parts) ? d.parts.filter((x) => x && typeof x.text === 'string') : [];
      if (ids.length) S.ultimo = ids[0];
      for (const r of Array.isArray(d.runs) ? d.runs : []) if (r && r.id && !S.runs.has(r.id)) S.runs.set(r.id, { participantId: r.participantId });
      const quem = (id) => h('span', { class: 'ia-dest' }, logo(iaDe(id), 15), autor(id));
      fala.append(h('article', { class: 'ia-msg ia-sua', title: hora(e.ts) },
        ids.length ? h('small', { class: 'ia-para-quem' }, 'Para ', ids.map(quem)) : null,
        h('div', { class: 'ia-txt' }, d.text),
        Array.isArray(d.attachments) ? h('div', { class: 'ia-anexos' }, d.attachments.filter((a) => a && typeof a.id === 'string').map(anexoDaMensagem)) : null,
        partes.length > 1 || (partes.length === 1 && partes[0].text !== d.text) ? h('details', { class: 'ia-partes' }, h('summary', null, partes.length > 1 ? 'O que cada IA recebeu' : 'O que a IA recebeu'), partes.map((x) => h('div', { class: 'ia-parte' }, quem(x.participantId), h('div', null, x.text)))) : null,
        Array.isArray(d.quotes) ? d.quotes.filter((q) => typeof q?.author === 'string' && typeof q.text === 'string').map((q) =>
          h('details', null, h('summary', null, 'Trecho de ' + q.author), h('pre', null, q.text))) : null));
    }
    else if (e.type === 'message.delta') { const n = bolha(d.messageId, e.participantId); n.texto += d.delta; agenda(n); if (vozAtiva && e.runId) { const x = parciais.get(e.runId) || { t: '', m: d.messageId }; if (x.m !== d.messageId) { x.t += '\n\n'; x.m = d.messageId; } x.t += d.delta; parciais.set(e.runId, x); } }
    else if (e.type === 'message.final') { const n = bolha(d.messageId, e.participantId); n.texto = d.text; if (e.runId && d.text) finais.set(e.runId, d.text); n.quote.hidden = !d.text; sujos.delete(n); pintaTexto(n); }
    else if (e.type.startsWith('tool.')) ferramenta(S.s?.participants.length > 1 ? { ...d, name: autor(e.participantId) + ' · ' + d.name } : d);
    else if (e.type === 'approval.requested') pedido(e);
    else if (e.type === 'approval.resolved') { const n = nos.get('a' + d.approvalId); if (n && !n.el.classList.contains('feito')) { n.el.classList.add('feito'); for (const i of n.el.querySelectorAll('input')) i.disabled = true; n.acao.replaceChildren(h('span', null, { allowed: '✔ Permitido', denied: '✖ Negado', answered: '✔ Respondido', expired: 'Pedido encerrado' }[d.status] || d.status)); } }
    else if (e.type === 'run.state') {
      const r = S.runs.get(e.runId) || {}; Object.assign(r, { status: d.status, reason: d.reason, participantId: e.participantId }); S.runs.set(e.runId, r);
      const nome = S.s?.participants.length > 1 ? autor(e.participantId) + ' · ' : '';
      if (d.status === 'cancelled') linhaEstado('⏹ ' + nome + 'Resposta cancelada.');
      else if (d.status === 'interrupted') linhaEstado('⚠️ ' + nome + 'Resposta interrompida. ' + (d.reason || ''), 'ruim');
      if (vivo && !['queued', 'running'].includes(d.status)) { SFX.play(d.status === 'completed' ? 'done' : 'undo'); depois(); }
    } else if (e.type === 'run.error') {
      if (e.runId) erros.set(e.runId, d.message);
      const b = [];
      if (['account_changed', 'account_unknown', 'native_session_missing', 'cwd_changed', 'native_link', 'native_session_busy'].includes(d.code)) { const p = S.projs.find((x) => x.id === S.s.projectId); if (p) b.push(bt('Nova conversa nesta pasta', () => comecar(p))); }
      if (['login_required', 'account_identity_missing', 'cli_missing', 'cli_broken'].includes(d.code)) b.push(bt('Contas e ferramentas', telaContas));
      linhaEstado('⚠️ ' + (S.s?.participants.length > 1 ? autor(e.participantId) + ' · ' : '') + d.message, 'ruim', ...b);
    } else if (e.type === 'session.changed' && vivo) depois();
    if (vivo) { if (f) desce(); pintaCompor(); }
  }
  async function abrir(id, manterVoz = false) {
    if (S.id !== id) {
      if (!manterVoz) fecharVoz();
      guardaRascunho(); despeja(); cx.fecharMenu(); cx.pararDitado(false);
    }
    const gen = ++S.gen, trocou = S.id !== id;
    pararSse();
    try {
      const d = await api('GET', '/sessions/' + id);
      let after = 0; const ev = [];
      for (;;) { const r = await api('GET', '/sessions/' + id + '/history?limit=100&after=' + after); ev.push(...r.items); after = r.lastEventId; if (!r.nextCursor) break; if (gen !== S.gen) return; }
      if (gen !== S.gen) return;
      if (quadro) { cancelAnimationFrame(quadro); quadro = 0; }
      S.id = id; S.s = d.session; S.novo = null; S.seq = 0; S.runs = new Map(); nos = new Map(); sujos = new Set(); finais = new Map(); erros = new Map(); seloCx = ''; S.ultimo = null;
      if (trocou) equipeNova();
      fala.replaceChildren();
      if (d.session.participants.some((p) => p.imported) && !ev.length) linhaEstado('🔗 Sessão retomada. Esta conversa começa com os próximos envios.');
      for (const e of ev) aplica(e, false);
      for (const n of sujos) pintaTexto(n);
      sujos.clear();
      S.seq = Math.max(S.seq, after); semFinal(d.unsavedRuns);
      gravar(LS.id, id); gravar(LS.novo, '');
      if (trocou) { cx.atualizar(); S.agent = (participantes().find((p) => p.id === S.ultimo) || participantes()[0])?.id || null; trazRascunho(); }
      if (trocou && !gravando) retomaAjustes(d.session);
      pinta(); desce();
      if (M.ui.page === 'ia' || vozAtiva) ouvir(gen);
      return true;
    } catch (e) {
      if (gen !== S.gen) return;
      if (e.status === 404) { gravar(LS.id, ''); if (S.id === id) { S.id = null; S.s = null; } pinta(); } else { avisa(e); if (S.id === id && M.ui.page === 'ia') setTimeout(() => { if (gen === S.gen) abrir(id); }, 3000); }
    }
  }
  function pararSse() { clearTimeout(depoisId); if (S.sse) { S.sse.abort(); S.sse = null; } S.queda = false; }
  async function ouvir(gen) {
    pararSse();
    const ac = new AbortController(); S.sse = ac;
    let espera = 500;
    while (!ac.signal.aborted && gen === S.gen) {
      try {
        const r = await pede('GET', '/sessions/' + S.id + '/events?after=' + S.seq, null, ac.signal);
        if (S.queda) { S.queda = false; pintaCompor(); }
        const l = r.body.getReader(), dec = new TextDecoder(); let b = '';
        for (;;) {
          const { done, value } = await l.read();
          if (done) break;
          espera = 500; b += dec.decode(value, { stream: true });
          let i;
          while ((i = b.indexOf('\n\n')) >= 0) {
            const q = b.slice(0, i); b = b.slice(i + 2);
            let tipo = '', dados = '';
            for (const x of q.split('\n')) { if (x.startsWith('event: ')) tipo = x.slice(7); else if (x.startsWith('data: ')) dados += x.slice(6); }
            if (gen !== S.gen) return;
            if (tipo === 'chat') aplica(JSON.parse(dados), true);
            else if (tipo === 'disk') linhaEstado('⚠️ Não consegui gravar no disco. O que aparece aqui pode estar incompleto: confira o espaço livre.', 'ruim'), depois();
          }
        }
      } catch (e) {
        if (ac.signal.aborted || gen !== S.gen) return;
        if (e.code === 'cursor_invalid') return abrir(S.id);
        if (e.status === 404) return abrir(S.id);
      }
      if (ac.signal.aborted || gen !== S.gen) return;
      S.queda = true; pintaCompor();
      await new Promise((ok) => setTimeout(ok, espera)); espera = Math.min(8000, espera * 2);
    }
  }

  // ---------- abrir e fechar a tela ----------
  async function procurar(refresh, contas) {
    const r = await api('GET', '/providers' + (refresh ? '?refresh=1' + (contas ? '&accounts=1' : '') : ''));
    S.providers = r.providers;
    S.platform = r.platform;
    S.catalogs = new Map(); opcoesDe = new Map(); selo = '';
    cx.atualizar();
  }
  let abrindo = null;
  function iniciar() {
    if (abrindo) return abrindo;
    S.estado = 'abrindo'; S.erro = null; pinta();
    abrindo = (async () => {
      try {
        await boot(); await procurar(); await projetos(); await listar();
        S.estado = 'ok'; pinta();
        const id = ler(LS.id), novo = ler(LS.novo);
        if (id) await abrir(id);
        else if (novo) {
          const pasta = S.projs.find((p) => p.id === novo && !p.missing && !p.archivedAt);
          if (pasta && leRascunho(LS.rasc + 'novo.' + novo)) await comecar(pasta, null, true);
        }
      } catch (e) { S.estado = 'erro'; S.erro = e; pinta(); }
      finally { abrindo = null; }
    })();
    return abrindo;
  }
  let posicao = 0, dentro = false;
  rolo.addEventListener('scroll', () => { if (raiz.isConnected) posicao = rolo.scrollTop; }, { passive: true });
  M.pages.ia = () => {
    const v = M.$('#view');
    if (v.firstElementChild === raiz && v.children.length === 1) return; // a sincronização redesenha a tela: a conversa não pode piscar
    const y = posicao;
    v.replaceChildren(raiz);
    rolo.scrollTop = y;
    if (dentro) return;
    dentro = true;
    if (S.estado !== 'ok') iniciar();
    else { pinta(); refresca(); if (S.id && !vozAtiva) abrir(S.id); else desce(); if (!pronto()) procurar().then(pinta, () => {}); }
  };
  const antes = M.onRender;
  M.onRender = (p) => { if (antes) antes(p); if (p !== 'ia' && dentro) { dentro = false; guardaRascunho(); despeja(); if (!vozAtiva) { pararSse(); S.gen++; } chat.classList.remove('aberto'); cx.fecharMenu(); cx.pararDitado(false); } };
  // trabalho em outras conversas: a lista se atualiza sozinha enquanto a tela está aberta
  setInterval(() => { if (dentro && !document.hidden && S.estado === 'ok' && S.aba === 'chat' && S.sess.length <= 30) listar(false, true); }, 10000);
  addEventListener('pagehide', () => { fecharVoz(); guardaRascunho(); despeja(); });

  async function sessoes(estado) {
    const lista = [];
    let cursor;
    do {
      const r = await api('GET', '/sessions?state=' + estado + '&limit=100' + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
      lista.push(...r.items);
      cursor = r.nextCursor;
    } while (cursor);
    return lista;
  }
  M.iaContas = telaContas;
  M.iaSessoesListar = async () => {
    const listas = await Promise.all(['active', 'archived'].map(sessoes));
    return listas.flat();
  };

  async function mostrarChat() {
    S.aba = 'chat'; gravar(LS.aba, 'chat');
    if (M.ui.page !== 'ia') M.go('ia');
    if (abrindo) await abrindo;
    else if (S.estado !== 'ok') await iniciar();
    if (S.estado !== 'ok') throw S.erro || new Error('Não consegui abrir o Chat.');
    pinta();
  }

  M.iaAbrirSessao = async (id) => {
    if (S.id !== id) fecharVoz();
    try {
      await mostrarChat();
      const s = await atual(id);
      S.filtro = s.state;
      await listar();
      return await abrir(id);
    } catch (e) {
      avisa(e.status === 404 ? new Error('Essa conversa não está neste computador.') : e);
      return false;
    }
  };

  M.chatAnexarContexto = async ({ title, text, attachments = [] }) => {
    if (S.enviando) throw new Error('Aguarde o envio atual.');
    const ativas = await sessoes('active');
    const destino = await new Promise((resolve) => {
      let terminou = false;
      const fim = (v) => { if (!terminou) { terminou = true; resolve(v); } };
      const destino = h('select', { 'aria-label': 'Conversa de destino' },
        ...ativas.map((s) => h('option', { value: s.id }, s.title + ' · ' + s.cwd)),
        h('option', { value: 'nova' }, 'Nova conversa'));
      if (ativas.some((s) => s.id === S.id)) destino.value = S.id;
      const m = M.modal('<div class="modal-h"><h2>Anexar à conversa de IA</h2></div><div class="modal-b ia-janela"></div>', { small: true, onClose: () => fim(null) });
      m.querySelector('.modal-b').append(h('p', null, title), destino, h('div', { class: 'row ia-fim' },
        bt('Cancelar', () => M.closeModal(), 'ghost'), bt('Anexar ao rascunho', () => { fim(destino.value); M.closeModal(); }, '')));
    });
    if (!destino) return;
    const refs = attachments.filter((a) => a?.file).map((a) => '- ' + (a.name || a.file) + ' · ' + location.origin + '/anexos/' + encodeURIComponent(a.file));
    const contexto = ['Contexto da Biblioteca', text, refs.length ? 'Referências aos arquivos anexados no MyLoot:\n' + refs.join('\n') : ''].filter(Boolean).join('\n\n');
    if (destino === 'nova') {
      await mostrarChat();
      if (!pronto()) throw new Error('Configure uma ferramenta de IA para iniciar uma conversa.');
      if (S.novo) acrescentaContexto(contexto);
      else await novaConversa(contexto);
    } else if (await M.iaAbrirSessao(destino)) acrescentaContexto(contexto);
  };
})();
