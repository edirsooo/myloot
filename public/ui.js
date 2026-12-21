// Componentes de interface: dica "?", chaves, avisos, janelas, menu de clique direito e busca global.
(function () {
  const { esc, $, $$ } = M;

  const IC = {
    olho: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3.2"/>',
    clipe: '<path d="M21 11.5l-8.6 8.6a5.5 5.5 0 01-7.8-7.8l8.9-8.9a3.7 3.7 0 015.2 5.2l-8.8 8.8a1.8 1.8 0 01-2.6-2.6l8.1-8.1"/>',
    pasta: '<path d="M3 7a2 2 0 012-2h4l2 2.5h8a2 2 0 012 2V18a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>',
    abrir: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v4a2 2 0 01-2 2H6a2 2 0 01-2-2V8a2 2 0 012-2h4"/>',
    livro: '<path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2z"/><path d="M4 21V5"/><path d="M8.5 8h7M8.5 12h5"/>',
    data: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  };
  const icVoxel = (n, t) => `<svg class="ic" viewBox="0 0 24 24" width="${t || 16}" height="${t || 16}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;
  // Os dois tratamentos acompanham a mudança de estilo sem recriar o conteúdo.
  M.uiIc = (nome, fallback = '', opts) => {
    const svg = window.Icone?.(nome, opts);
    return svg ? '<span class="mc-voxel" style="display:contents" aria-hidden="true">' + esc(fallback) +
      '</span><span class="mc-icon" hidden>' + svg + '</span>' : esc(fallback);
  };
  const porTipo = { estudo: 'livro', prompt: 'ia', instrucao: 'lista', comando: 'ajustes', link: 'link', nota: 'arquivo' };
  M.iconeTipo = (tipo) => M.uiIc(porTipo[tipo.id] || 'arquivo', tipo.em);
  M.ic = (n, t) => {
    const svg = window.Icone?.(n, { size: t || 16 });
    return svg ? '<span class="mc-voxel" style="display:contents">' + icVoxel(n, t) +
      '</span><span class="mc-icon" hidden>' + svg + '</span>' : icVoxel(n, t);
  };
  M.hint = (t) => `<span class="hint" role="button" tabindex="0" aria-label="Ajuda" data-tip="${esc(t)}">?</span>`;
  M.sw = (id, on, label, tip) => `<label class="sw"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}><span class="t"></span>${label ? `<span>${label}</span>` : ''}${tip ? M.hint(tip) : ''}</label>`;

  const iconesAcao = {
    '✅': 'check', '⚠️': 'alerta', '📅': 'cal', '📋': 'copiar', '📦': 'arquivar', '📤': 'enviar',
    '🎯': 'rot', '🏆': 'ach', '🔁': 'repetir', '⏭': 'proxima', '🗑️': 'trash', '💾': 'backup',
    '✏️': 'editar', '✍️': 'editar', '⭐': 'estrela', '📑': 'duplicar', '📁': 'pasta', '🔗': 'link',
    '💰': 'fin', '📎': 'anexo', '🔍': 'buscar', '⬇️': 'baixar', '📌': 'fixar', '❌': 'alerta',
    '↗': 'abrir', '🧰': 'tools', '📄': 'arquivo', '✔': 'check', '➕': 'novo', '👁️': 'ver',
  };
  const avisoVisual = (mensagem) => {
    const texto = String(mensagem ?? '');
    const simbolo = texto.split(' ', 1)[0];
    if (texto.length === simbolo.length || !/^\p{Extended_Pictographic}/u.test(simbolo) || simbolo.length > 6) return esc(texto);
    return M.uiIc(iconesAcao[simbolo] || 'info', simbolo, { size: 16 }) + ' ' + esc(texto.slice(simbolo.length + 1));
  };

  M.toast = (msg, undo) => {
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = '<span>' + avisoVisual(msg) + '</span>';
    $('#toasts').appendChild(el);
    if (!undo) { setTimeout(() => el.remove(), 2800); return; }
    // aviso com Desfazer: fica 5 segundos, com uma barrinha mostrando o tempo; o mouse em cima segura o aviso
    const b = document.createElement('button');
    b.className = 'btn'; b.textContent = 'Desfazer';
    b.onclick = () => { el.remove(); undo(); };
    el.appendChild(b);
    let t = 0;
    const conta = () => { el.classList.remove('com-undo'); void el.offsetWidth; el.classList.add('com-undo'); clearTimeout(t); t = setTimeout(() => el.remove(), 5000); };
    const para = () => { clearTimeout(t); el.classList.remove('com-undo'); };
    el.onmouseenter = para; el.onmouseleave = conta;
    el.addEventListener('focusin', para); el.addEventListener('focusout', conta); // pelo teclado, o foco no botão também segura o aviso
    conta();
  };

  // campo obrigatório vazio: avisa, balança o campo e põe o cursor nele (o botão nunca fica "mudo")
  let proximoErro = 0;
  const erros = new WeakMap();
  M.falta = (el, msg) => {
    if (!el) return;
    if (el.matches('input, textarea, select') && el.closest('.fld')) {
      let aviso = erros.get(el);
      if (!aviso) {
        aviso = document.createElement('small');
        aviso.id = 'erroCampo' + ++proximoErro;
        aviso.className = 'aviso-campo';
        aviso.setAttribute('role', 'alert');
        el.closest('.fld').append(aviso);
        erros.set(el, aviso);
        el.setAttribute('aria-invalid', 'true');
        el.setAttribute('aria-errormessage', aviso.id);
        const limpar = () => {
          el.removeAttribute('aria-invalid');
          el.removeAttribute('aria-errormessage');
          aviso.remove();
          erros.delete(el);
          el.removeEventListener('input', limpar);
          el.removeEventListener('change', limpar);
        };
        el.addEventListener('input', limpar);
        el.addEventListener('change', limpar);
      }
      aviso.innerHTML = avisoVisual(msg);
    } else M.toast(msg);
    el.classList.remove('falta');
    void el.offsetWidth;
    el.classList.add('falta');
    el.focus();
    SFX.play('error');
    setTimeout(() => el.classList.remove('falta'), 900);
  };

  // clicar em qualquer parte de um campo de data ou hora abre o calendário / relógio (não só no ícone pequeno)
  document.addEventListener('click', (e) => { const el = e.target; if (el && el.tagName === 'INPUT' && (el.type === 'date' || el.type === 'time') && el.showPicker) { try { el.showPicker(); } catch (_) {} } });

  // rodapé das fichas que salvam sozinhas (item e cliente): mostra que está salvo e dá um botão claro para concluir
  M.rodapeSalvar = (novo) => `<div class="salvar-bar"><span class="sv-st" id="svSt"></span><span style="flex:1"></span>${novo ? '<button class="btn ghost" id="svNo" style="flex:none">Descartar</button>' : '<button class="btn ghost" id="svRev" style="flex:none" hidden>' + M.uiIc('desfazer', '↩') + ' Descartar alterações</button>'}<button class="btn" id="svOk" style="flex:none">${M.uiIc('check', '✔')} Salvar e fechar</button></div>`;
  M.rodapePinta = (m, o, novo) => {
    const st = m && $('#svSt', m); if (!st) return;
    const p = !novo && M.rasc.pendente(o);
    st.innerHTML = novo ? M.uiIc('novo', '🆕') + ' Ficha nova. Clique em Salvar para concluir.' : p ? M.uiIc('editar', '📝') + ' Alterações guardadas como rascunho' : M.uiIc('check', '✔') + ' Tudo salvo';
    st.parentElement.classList.toggle('pend', !!p);
    const r = $('#svRev', m); if (r) r.hidden = !p;
  };

  // ----- rascunho das fichas (item e cliente), no estilo do Trello -----
  // O que a pessoa muda numa ficha que já existia fica como rascunho até ela clicar em "Salvar".
  // Fechar sem salvar deixa o cartão com a versão antiga e guarda o rascunho; ao reabrir, ele volta para ela decidir.
  // Enquanto a ficha está aberta: os campos têm a versão em edição e `_salvo` guarda a versão salva.
  // Com a ficha fechada: os campos têm a versão salva e `rascunho` guarda a versão em edição.
  const FORA = M.RESERVADOS = ['_salvo', 'rascunho', 'rascunhosIlegiveis', '_new', '_novo', '_xp', 'updated', 'id', '__proto__'];
  // chaves em ordem alfabética: a comparação não depende da ordem em que os campos foram criados
  const foto = (o) => { const c = {}; for (const k of Object.keys(o).sort()) if (!FORA.includes(k)) c[k] = o[k]; return JSON.stringify(c); };
  // rascunho e versão salva podem ter vindo de um backup de fora: só valem os campos da ficha. Os reservados (id, marcas internas) nunca são trocados
  const fichaDe = (json) => { const d = JSON.parse(json); if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('não é uma ficha'); return d; };
  const LISTAS_F = ['tags', 'checklist', 'links', 'attachments'], TEXTOS_F = ['title', 'desc', 'content', 'nome', 'empresa', 'email', 'whats', 'insta', 'site', 'trello', 'pasta', 'notas'];
  const aplica = (o, json) => {
    const d = fichaDe(json), antes = Object.assign({}, o);
    for (const k of Object.keys(o)) if (!FORA.includes(k) && !Object.hasOwn(d, k)) delete o[k];
    for (const k of Object.keys(d)) if (!FORA.includes(k)) o[k] = d[k];
    // rascunho incompleto (veio de fora): o que as telas contam que existe fica vazio em vez de faltar
    for (const k of LISTAS_F) if (k in antes && !Array.isArray(o[k])) { if (o[k] != null) guardaIlegivel(o, json); o[k] = []; }
    for (const k of TEXTOS_F) if (k in antes && o[k] == null) o[k] = '';
  };
  // o que não dá para aplicar (texto estragado, ou rascunho dentro de rascunho) não é jogado fora: fica guardado na ficha e aparece nela
  const guardaIlegivel = (o, txt) => { const s = typeof txt === 'string' ? txt : JSON.stringify(txt); const L = Array.isArray(o.rascunhosIlegiveis) ? o.rascunhosIlegiveis : []; if (s && !L.includes(s)) o.rascunhosIlegiveis = [...L, s]; };
  const confere = (o, json) => { try { const d = fichaDe(json); if (['_salvo', 'rascunho', 'rascunhosIlegiveis', '__proto__'].some((k) => Object.hasOwn(d, k))) guardaIlegivel(o, json); return true; } catch (_) { guardaIlegivel(o, json); return false; } };
  M.rasc = {
    foto, confere,
    abrir(o) {
      if (o._salvo && !confere(o, o._salvo)) delete o._salvo; // versão salva estragada: vale o que está na ficha
      if (o.rascunho) { const r = o.rascunho; delete o.rascunho; if (confere(o, r)) { if (!o._salvo) o._salvo = foto(o); aplica(o, r); } else M.toast('📝 O rascunho desta ficha não abriu. O texto dele continua guardado nela.'); }
      return foto(o);
    },
    html: (o) => (Array.isArray(o.rascunhosIlegiveis) && o.rascunhosIlegiveis.length ? `<details class="fld"><summary>📝 Rascunho que não abriu (texto guardado)</summary>${o.rascunhosIlegiveis.map((t) => `<pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:240px;overflow:auto">${esc(t)}</pre>`).join('')}</details>` : ''),
    tocar(o, base) { if (!o._salvo) o._salvo = base; },
    pendente: (o) => !!o._salvo && o._salvo !== foto(o),
    salvar(o) { delete o._salvo; delete o.rascunho; },
    reverter(o) { if (o._salvo && confere(o, o._salvo)) { try { aplica(o, o._salvo); } catch (_) {} } delete o._salvo; delete o.rascunho; },
    guardar(o) {
      if (o._salvo && !confere(o, o._salvo)) { delete o._salvo; return false; } // não há versão salva para voltar: o que está na ficha fica nela
      if (M.rasc.pendente(o)) { const r = foto(o); try { aplica(o, o._salvo); } catch (_) {} o.rascunho = r; delete o._salvo; return true; }
      delete o._salvo; return false;
    },
    // ficha que ficou "em edição" sem janela (aba fechada no meio, queda de energia): vira rascunho.
    // Espera 2 minutos sem mexer, para não atrapalhar quem está editando a mesma ficha em outro aparelho.
    arruma() {
      if (!M.db) return;
      let mudou = false;
      const aberto = (o) => (M.cur && M.cur.id === o.id) || M.cliAberto === o.id || (M.fichaEstaAberta && M.fichaEstaAberta(o.id));
      for (const o of [...M.db.items, ...(M.db.clients || [])]) if (o._salvo && !aberto(o) && Date.now() - (o.updated || 0) > 120000) { M.rasc.guardar(o); mudou = true; }
      if (mudou) M.save();
    },
  };

  // ----- janelas -----
  let onClose = null;
  M.modal = (html, opt) => {
    opt = opt || {};
    const ov = $('#overlay');
    if (!ov.classList.contains('on')) abridor = document.activeElement; // para devolver o foco a quem abriu, quando fechar
    document.body.classList.remove('menu'); // no celular o menu lateral fica por cima das janelas: fecha antes de abrir qualquer uma
    ov.innerHTML = `<div class="modal ${opt.small ? 'sm' : ''}" role="dialog" aria-modal="true" tabindex="-1">${html}</div>`;
    ov.classList.add('on');
    ov.onmousedown = (e) => { if (e.target === ov) M.fecharPeloUsuario(); };
    onClose = opt.onClose || null;
    sujo = false; foto0 = null;
    atualId = opt.ficha ? opt.ficha.id : null; if (opt.ficha) fichas.set(opt.ficha.id, { it: opt.ficha, el: null, onClose: null });
    const m = ov.firstElementChild, h = m.querySelector('.modal-h h2');
    if (h) { h.id = h.id || 'modalTit'; m.setAttribute('aria-labelledby', h.id); }
    else if (opt.label) m.setAttribute('aria-label', opt.label);
    // teclado e leitor de tela: o foco entra na janela (se a tela não pôs o cursor num campo, fica na própria janela)
    setTimeout(() => { if (ov.firstElementChild === m && !m.contains(document.activeElement)) m.focus({ preventScroll: true }); }, 80);
    if (opt.ficha) M.fichasPinta();
    return m;
  };
  let abridor = null;

  // ----- várias fichas abertas ao mesmo tempo -----
  // "Minimizar" tira a ficha da frente e deixa um atalho na barra de baixo, com tudo como estava (texto, rascunho, caixas abertas).
  // Dá para abrir outra ficha, copiar de uma para a outra e voltar pela barra.
  const fichas = new Map(); // id -> { it, el (a janela guardada, ou null se é a que está na frente), onClose }
  let atualId = null;
  const dock = document.createElement('div'); dock.id = 'dock'; dock.hidden = true; dock.setAttribute('role', 'toolbar'); dock.setAttribute('aria-label', 'Fichas abertas');
  document.body.appendChild(dock);
  M.fichaEstaAberta = (id) => fichas.has(id);
  // o banco inteiro foi trocado (restaurar): a ficha minimizada mostra o registro que saiu, e escrever nela não chegaria a lugar nenhum
  M.fichasSoltar = () => { fichas.clear(); atualId = null; if (M.fichasAbertas) M.fichasAbertas.clear(); M.fichasPinta(); };
  M.fichasPinta = () => {
    const L = [...fichas.values()];
    dock.hidden = !L.some((f) => f.el); // sem ficha guardada, não tem barra
    if (dock.hidden) { dock.innerHTML = ''; return; }
    dock.innerHTML = L.map((f) => { const t = M.type(f.it.type), nome = f.it.title || 'Sem título', on = !f.el && atualId === f.it.id; return `<div class="dock-i ${on ? 'on' : ''}" data-d="${esc(f.it.id)}" style="--c:${esc(t.color)}" tabindex="0" role="button" aria-label="${on ? 'Ficha aberta' : 'Voltar para a ficha'}: ${esc(nome)}" title="${esc(nome)}"><span aria-hidden="true">${M.iconeTipo(t)}</span><b>${esc(nome.slice(0, 28))}</b><button type="button" class="xbtn" data-dx="${esc(f.it.id)}" title="Fechar esta ficha" aria-label="Fechar a ficha ${esc(nome)}">${M.uiIc('fechar', '✕')}</button></div>`; }).join('');
  };
  M.fichaMinimizar = () => {
    const ov = $('#overlay'), e = atualId && fichas.get(atualId), m = ov.querySelector('.modal');
    if (!e || !m || !ov.classList.contains('on')) return false;
    e.el = m; e.onClose = onClose; e.abridor = abridor; onClose = null;
    ov.removeChild(m); ov.classList.remove('on'); ov.innerHTML = ''; sujo = false; foto0 = null; atualId = null; abridor = null; M.cur = null;
    M.fichasPinta();
    dock.querySelector(`[data-d="${CSS.escape(e.it.id)}"]`)?.focus({ preventScroll: true });
    return true;
  };
  M.fichaRestaurar = (id) => {
    const e = fichas.get(id); if (!e || !e.el) return false;
    const ov = $('#overlay');
    if (ov.classList.contains('on')) { if (atualId) M.fichaMinimizar(); else return false; } // há outra janela (não ficha) na frente: não mexe
    document.body.classList.remove('menu');
    ov.innerHTML = ''; ov.appendChild(e.el); ov.classList.add('on'); ov.onmousedown = (ev) => { if (ev.target === ov) M.fecharPeloUsuario(); };
    abridor = e.abridor || document.getElementById('btnNew');
    e.abridor = null;
    onClose = e.onClose; e.el = null; e.onClose = null; atualId = id; M.cur = e.it; sujo = false; foto0 = null;
    M.fichasPinta(); SFX.play('open');
    { const el = ov.firstElementChild; if (el.onfichavolta) el.onfichavolta(); } // a tela da ficha acerta o que mudou enquanto estava minimizada
    ov.querySelector('#eMin')?.focus({ preventScroll: true });
    return true;
  };
  dock.onclick = (ev) => {
    const x = ev.target.closest('[data-dx]'), c = ev.target.closest('[data-d]'); if (!c) return;
    const id = (x || c).dataset.dx || c.dataset.d;
    if (!fichas.has(id)) return;
    if (!(atualId === id)) { if (!M.fichaRestaurar(id)) return; }
    if (x) setTimeout(() => M.fecharPeloUsuario(), 0); // ✕ do atalho: abre a ficha e fecha do jeito normal (guarda rascunho, se houver)
  };
  dock.onkeydown = (ev) => { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.matches('.dock-i')) { ev.preventDefault(); ev.target.click(); } };
  // Tab e Shift+Tab ficam dentro da janela aberta
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const m = $('#overlay.on .modal'); if (!m) return;
    const f = [...m.querySelectorAll('a[href],button,input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter((x) => !x.disabled && x.offsetParent !== null);
    if (!f.length) { e.preventDefault(); return; }
    const pri = f[0], ult = f[f.length - 1], a = document.activeElement;
    if (!m.contains(a)) { e.preventDefault(); pri.focus(); }
    else if (e.shiftKey && (a === pri || a === m)) { e.preventDefault(); ult.focus(); }
    else if (!e.shiftKey && a === ult) { e.preventDefault(); pri.focus(); }
  });
  // teclado e leitor de tela: botão só com símbolo ganha nome; coisas clicáveis que não são botão entram no Tab
  const NOMES = { '✕': 'Fechar', '×': 'Fechar', '‹': 'Anterior', '›': 'Próximo', '◀': 'Anterior', '▶': 'Próximo', '🗑️': 'Apagar', '✏️': 'Editar', '⋯': 'Mais ações', '↑': 'Subir', '↓': 'Descer', '＋': 'Adicionar', '+': 'Adicionar', '−': 'Diminuir' };
  const CLICAVEIS = '.slot, .cal .day, .tdate[data-a], .prio[data-a], .tev, th[data-sort], .card.cli, #focus, .rowi, .catrow .ico, a[data-bk], a[data-go], #gFull';
  M.acessivel = (root) => {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('button:not([aria-label])').forEach((b) => {
      const t = b.textContent.trim();
      if (t.length > 3 && !NOMES[t]) return; // já tem texto que diz o que faz
      const n = b.getAttribute('title') || NOMES[t]; if (n) b.setAttribute('aria-label', n);
    });
    root.querySelectorAll(CLICAVEIS).forEach((e) => {
      if (e.matches('button,a[href],input,select,textarea') || e.hasAttribute('tabindex')) return;
      e.tabIndex = 0; if (!e.getAttribute('role')) e.setAttribute('role', 'button');
      if (!e.getAttribute('aria-label') && e.getAttribute('title')) e.setAttribute('aria-label', e.getAttribute('title'));
    });
  };
  // roda depois de cada redesenho de tela e de janela (uma vez por quadro, por mais que a tela mude)
  let acPend = 0;
  const alterados = new Set();
  const acObs = new MutationObserver((mudancas) => {
    for (const mudanca of mudancas) {
      if (!mudanca.addedNodes.length) continue;
      const alvo = mudanca.target;
      if (alvo.nodeType !== 1) continue;
      if (alvo.matches('button')) alterados.add(alvo.parentElement);
      else if (Array.from(mudanca.addedNodes).some((novo) => novo.nodeType === 1)) alterados.add(alvo);
    }
    if (acPend || !alterados.size) return;
    acPend = requestAnimationFrame(() => {
      acPend = 0;
      for (const raiz of alterados) {
        if (!raiz?.isConnected) continue;
        let acima = raiz.parentElement;
        while (acima && !alterados.has(acima)) acima = acima.parentElement;
        if (!acima) M.acessivel(raiz);
      }
      alterados.clear();
    });
  });
  const observar = () => {
    for (const raiz of $$('#view, #overlay, #hud, #side, #bnav')) {
      M.acessivel(raiz);
      acObs.observe(raiz, { childList: true, subtree: true });
    }
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', observar);
  else observar();
  // Enter ou Espaço num cartão ou linha que funciona como botão (role="button") faz o mesmo que clicar
  document.addEventListener('keydown', (e) => {
    if ((e.key !== 'Enter' && e.key !== ' ') || e.target !== document.activeElement || e.defaultPrevented) return; // a tela já tratou: não abre duas vezes
    const t = e.target; if (!t.matches || !t.matches('[role="button"][tabindex]') || t.matches('button,a[href],input,textarea,select')) return;
    e.preventDefault(); t.click();
  });
  // ----- versões das fichas (item e cliente) -----
  // Guarda uma versão ao abrir a ficha (o jeito que estava) e ao salvar. O servidor fica com as 10 últimas e ignora repetidas.
  const SEM = ['_salvo', 'rascunho', 'rascunhosIlegiveis', '_new', '_novo', '_xp', 'updated'];
  const limpa = (o) => { const c = {}; for (const k of Object.keys(o).sort()) if (!SEM.includes(k)) c[k] = o[k]; return c; };
  M.versaoGuardar = (tipo, o) => { if (!o || !o.id || o._new || o._novo) return; let d = limpa(o); if (o._salvo) try { d = limpa(JSON.parse(o._salvo)); d.id = o.id; } catch (_) {} M.api('/api/versoes', { method: 'POST', body: JSON.stringify({ tipo, id: o.id, dados: d }) }).catch(() => {}); };
  M.versoesAbrir = async (tipo, id) => {
    const lista = tipo === 'client' ? M.db.clients : M.db.items, o = (lista || []).find((x) => x.id === id); if (!o) return;
    const reabre = () => (tipo === 'client' ? M.openClient(id) : M.openItem(id));
    let L = []; try { L = (await M.api('/api/versoes?tipo=' + tipo + '&id=' + encodeURIComponent(id))).versoes || []; } catch (e) { return M.toast('⚠️ ' + e.message); }
    const atual = J0(limpa(o)); L = L.filter((v) => J0(v.dados) !== atual);
    const NOMES = { title: 'Título', desc: 'Descrição', content: 'Conteúdo', nome: 'Nome', notas: 'Anotações', empresa: 'Empresa', status: 'Status', tags: 'Etiquetas', checklist: 'Checklist', links: 'Links', cat: 'Categoria', type: 'Tipo', date: 'Data', email: 'E-mail', whats: 'WhatsApp', extra: 'Campos próprios' };
    const dif = (d) => Object.keys(Object.assign({}, d, limpa(o))).filter((k) => k !== 'id' && J0(d[k]) !== J0(o[k])).map((k) => NOMES[k] || k);
    const quando = (t) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' }) + ' às ' + new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const m = M.modal(`<div class="modal-h"><h2>${M.uiIc('historico', '🕘')} Versões de “${esc((o.title || o.nome || 'Sem título').slice(0, 40))}”</h2><button class="icon-btn" id="x" aria-label="Fechar">${M.uiIc('fechar', '✕')}</button></div>
      <div class="modal-b"><p class="opc-dica">As últimas versões salvas desta ficha, e as que vieram de um backup. “Voltar a esta” troca a ficha pela versão escolhida (e dá para desfazer).</p>
        ${L.length ? L.map((v, i) => `<div class="ver-row"><div class="ver-tx"><b>${quando(v.em)}${v.trazido ? ' · veio de um backup' : ''}</b><small>Diferente de agora: ${esc(dif(v.dados).join(', ') || 'nada')}</small><div class="ver-pre" id="vp${i}" hidden>${esc(String(v.dados.content || v.dados.notas || v.dados.desc || '').slice(0, 600)) || '<i>(sem texto)</i>'}</div></div>
          <button type="button" class="btn ghost sm" data-ver="${i}">👁 Ver</button><button type="button" class="btn sm" data-volta="${i}">↩ Voltar a esta</button></div>`).join('') : '<div class="empty" style="padding:22px"><div class="big">🕘</div><h3>Ainda não há versões antigas</h3><p>Cada vez que você salvar a ficha, a versão anterior fica guardada aqui.</p></div>'}
        <div class="row" style="justify-content:flex-end"><button class="btn ghost" id="vOk" style="flex:none">Voltar para a ficha</button></div></div>`, { small: true });
    $('#x', m).onclick = $('#vOk', m).onclick = () => { M.closeModal(); reabre(); };
    m.querySelector('.modal-b').onclick = (e) => {
      const vb = e.target.closest('[data-ver]'); if (vb) { const p = $('#vp' + vb.dataset.ver, m); p.hidden = !p.hidden; return; }
      const b = e.target.closest('[data-volta]'); if (!b) return;
      const d = L[+b.dataset.volta].dados;
      for (const k of Object.keys(o)) if (!SEM.includes(k) && k !== 'id' && k !== 'created' && !(k in d)) delete o[k];
      for (const [k, v] of Object.entries(d)) if (k !== 'id') o[k] = JSON.parse(JSON.stringify(v));
      delete o.rascunho; delete o._salvo; o.updated = Date.now();
      M.save(); M.closeModal(); SFX.play('undo'); M.toast('↩ Ficha voltou para a versão de ' + quando(L[+b.dataset.volta].em)); M.render(); reabre();
    };
  };
  const J0 = (x) => JSON.stringify(x);

  // ----- não perder o que foi digitado -----
  // Fichas de item e de cliente guardam rascunho sozinhas. As janelas pequenas com botão de salvar (tarefa, lançamento, hábito, meta)
  // não têm rascunho: se a pessoa mudou algo e tenta sair pelo ✕, Esc ou clicando fora, a janela pergunta antes de fechar.
  let sujo = false, foto0 = null;
  M.marcarSujo = () => { sujo = true; }; // ficha que reabriu com edição ainda não salva (Trello, Notion)
  const temSalvar = (m) => !m.querySelector('#eX,#cX') && [...m.querySelectorAll('button')].some((b) => /Salvar|Lançar|Adicionar|Criar|Guardar/.test(b.textContent));
  // além dos campos digitados, conta o que não dispara "input": botões de escolha (dias, frequência, tipo) e texto que entrou ditado.
  // Na primeira vez que a pessoa mexe na janela, guarda como ela estava; ao sair, compara.
  const SEP = String.fromCharCode(1);
  const fotoJanela = (m) => [...m.querySelectorAll('input,textarea,select')].filter((e) => e.type !== 'search' && e.type !== 'file').map((e) => (e.type === 'checkbox' || e.type === 'radio' ? e.checked : e.value)).join(SEP)
    + SEP + SEP + [...m.querySelectorAll('button.on,[aria-pressed="true"]')].map((e) => e.id || Object.values(e.dataset).join('.') || e.textContent).join(SEP);
  const primeira = (e) => { const m = e.target.closest && e.target.closest('#overlay.on .modal'); if (m && foto0 == null && temSalvar(m)) foto0 = fotoJanela(m); };
  ['pointerdown', 'keydown', 'focusin'].forEach((ev) => document.addEventListener(ev, primeira, true));
  const mudou = (m) => sujo || (foto0 != null && foto0 !== fotoJanela(m));
  const marca = (e) => { const m = e.target.closest && e.target.closest('#overlay.on .modal'); if (m && e.target.matches('input,textarea,select') && e.target.type !== 'search' && temSalvar(m)) sujo = true; };
  document.addEventListener('input', marca, true); document.addEventListener('change', marca, true);
  const avisaSujo = (m) => {
    if (m.querySelector('.sair-aviso')) return M.falta(m.querySelector('.sair-aviso'), '✍️ Salve ou escolha “Sair sem salvar”');
    const d = document.createElement('div'); d.className = 'sair-aviso';
    d.innerHTML = `<span>${M.uiIc('editar', '✍️')} Há alterações sem salvar.</span><span class="sa-b"><button type="button" class="btn ghost sm" data-sa="fica">Continuar editando</button>${chaveJ(m) ? '<button type="button" class="btn sm" data-sa="rasc" title="Fecha e guarda o que você escreveu: ao abrir esta janela de novo, dá para recuperar">' + M.uiIc('arquivo', '📝') + ' Sair e guardar rascunho</button>' : ''}<button type="button" class="btn danger sm" data-sa="sai">Descartar</button></span>`;
    const campoAnterior = document.activeElement;
    d.setAttribute('role', 'group');
    d.setAttribute('aria-labelledby', 'tituloSair');
    d.firstElementChild.id = 'tituloSair';
    m.prepend(d); d.scrollIntoView({ block: 'nearest' });
    d.querySelector('[data-sa="fica"]').focus({ preventScroll: true });
    d.onclick = (e) => {
      const acao = e.target.closest('[data-sa]')?.dataset.sa;
      if (acao === 'fica') {
        d.remove();
        if (m.contains(campoAnterior)) campoAnterior.focus();
        return;
      }
      if (acao === 'rasc') {
        if (!rascGuarda(m)) {
          M.toast('O navegador não conseguiu guardar o rascunho. Salve antes de sair.');
          return;
        }
      } else if (acao === 'sai') rascTira(m);
      else return;
      sujo = false;
      foto0 = fotoJanela(m);
      const fechar = m.querySelector('.modal-h #x');
      if (fechar) fechar.click();
      else M.closeModal();
    };
  };
  // rascunho das janelas pequenas (tarefa, lançamento, hábito, meta, ferramenta…): a chave é o título da janela + como ela abriu,
  // então a mesma janela do mesmo objeto acha o rascunho de volta. Fica no navegador por 14 dias (até 30 rascunhos).
  const RK = 'myloot-rasc-janelas';
  const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
  const rascLe = () => { try { const o = JSON.parse(localStorage.getItem(RK) || '{}') || {}, lim = Date.now() - 14 * 864e5; for (const k of Object.keys(o)) if (!(o[k].at > lim)) delete o[k]; return o; } catch (_) { return {}; } };
  const rascGrava = (o) => {
    const ks = Object.keys(o).sort((a, b) => o[b].at - o[a].at);
    ks.slice(30).forEach((k) => delete o[k]);
    try {
      localStorage.setItem(RK, JSON.stringify(o));
      return true;
    } catch (_) { return false; }
  };
  // campos que já gravam na hora (checklist e blocos do Trello/Notion) não entram no rascunho: recuperar não pode disparar gravação
  const campos = (m) => [...m.querySelectorAll('input,textarea,select')].filter((e) => e.type !== 'search' && e.type !== 'file' && !e.closest('.tr-ckl,.nt-blocos,.nt-novo') && !e.matches('[data-cknovo]'));
  const chaveJ = (m) => m.dataset.rk || '';
  const valCampos = (m) => campos(m).map((e) => (e.type === 'checkbox' || e.type === 'radio' ? !!e.checked : e.value));
  // b: como os campos estavam ao abrir; na recuperação só volta o que a pessoa mudou (o resto fica com o valor novo)
  const rascGuarda = (m) => {
    const k = chaveJ(m); if (!k) return;
    const o = rascLe();
    const valores = valCampos(m);
    o[k] = {
      at: Date.now(), tit: (m.querySelector('.modal-h h2') || {}).textContent || '',
      v: valores, b: m._base || null,
      contexto: m.rascunho?.guardar(Object.fromEntries(campos(m).map((campo, indice) => [campo.id, valores[indice]]))),
    };
    return rascGrava(o);
  };
  const rascTira = (m) => { const k = chaveJ(m); if (!k) return; const o = rascLe(); if (o[k]) { delete o[k]; rascGrava(o); } };
  // janela nova com botão de salvar: marca a chave e, se tem rascunho dela, oferece recuperar
  // fichas que montam o formulário depois de buscar na internet (Trello, Notion) chamam M.rascVer() quando ele fica pronto
  const rascVer = () => {
    const m = $('#overlay.on .modal'); if (!m || m.dataset.rkOk || !temSalvar(m)) return;
    m.dataset.rkOk = '1'; m._base = valCampos(m);
    // a ficha pode trazer a própria chave (ex.: trello:<id>); as outras janelas usam o título + como abriram
    const h = m.querySelector('.modal-h h2'); if (!m.dataset.rk) m.dataset.rk = hash(((h && h.textContent) || '') + SEP + fotoJanela(m));
    const gravados = rascLe();
    if (m.rascunho?.origem && !gravados[m.dataset.rk]) m.dataset.rk += '-' + hash(m.rascunho.origem);
    const r = gravados[m.dataset.rk];
    if (!r || !Array.isArray(r.v) || (r.contexto ? !m.rascunho : r.v.length !== campos(m).length)) return;
    const d = document.createElement('div'); d.className = 'rasc-aviso';
    d.innerHTML = `<span>${M.uiIc('arquivo', '📝')} Você saiu daqui sem salvar em ${new Date(r.at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${new Date(r.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.</span><span class="sa-b"><button type="button" class="btn sm" data-ra="sim">Recuperar o que escrevi</button><button type="button" class="btn ghost sm" data-ra="nao">Descartar</button></span>`;
    m.querySelector('.modal-b') ? m.querySelector('.modal-b').prepend(d) : m.prepend(d);
    d.onclick = (e) => {
      const a = e.target.dataset.ra; if (!a) return;
      if (a === 'sim' && r.contexto) {
        if (!m.rascunho.recuperar(r.contexto)) {
          M.toast('Confira os dados do lançamento. O rascunho continua guardado.');
          return;
        }
      }
      else if (a === 'sim') campos(m).forEach((el, i) => { const v = r.v[i]; if (Array.isArray(r.b) && r.b.length === r.v.length && r.b[i] === v) return; if (el.type === 'checkbox' || el.type === 'radio') { if (el.checked !== !!v) { el.checked = !!v; el.dispatchEvent(new Event('change', { bubbles: true })); } } else if (el.value !== v) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } });
      const o = rascLe(); delete o[m.dataset.rk]; rascGrava(o); d.remove(); if (a === 'sim') M.toast('📝 Rascunho recuperado. Confira e salve.');
    };
  };
  M.rascVer = rascVer;
  new MutationObserver(rascVer).observe($('#overlay'), { childList: true });
  M.fecharPeloUsuario = () => { const m = $('#overlay.on .modal'); if (m && temSalvar(m) && mudou(m)) return avisaSujo(m); const x = m && m.querySelector('.modal-h #x,.modal-h #eX,.modal-h #cX'); if (x) x.click(); else M.closeModal(); };
  document.addEventListener('click', (e) => { const x = e.target.closest && e.target.closest('#overlay.on .modal-h #x'); if (!x) return; const m = x.closest('.modal'); if (!temSalvar(m) || !mudou(m)) return; e.stopPropagation(); e.preventDefault(); avisaSujo(m); }, true);
  M.closeModal = () => {
    const ov = $('#overlay');
    if (!ov.classList.contains('on')) return;
    ov.classList.remove('on'); ov.innerHTML = ''; sujo = false; foto0 = null;
    if (atualId) { fichas.delete(atualId); atualId = null; M.fichasPinta(); }
    const ab = abridor; abridor = null;
    if (ab && ab !== document.body) setTimeout(() => {
      if (M.modalOpen() || document.activeElement !== document.body) return;
      const reposicao = ab.id ? document.getElementById(ab.id) : ab.dataset.id && document.querySelector(`#view [data-id="${CSS.escape(ab.dataset.id)}"]`);
      const destino = ab.isConnected ? ab : reposicao;
      if (destino?.getClientRects().length) destino.focus({ preventScroll: true });
    }, 0);
    const f = onClose; onClose = null;
    if (f) f();
    // janela aberta de dentro da ficha de um cliente (tarefa, lançamento, modelos, confirmação): ao fechar de qualquer jeito
    // (✕, Esc ou clique fora), volta para a ficha em vez de sumir com ela
    setTimeout(() => { if (!M.modalOpen() && M.cliAberto && M.client && M.client(M.cliAberto)) M.openClient(M.cliAberto); }, 0);
  };
  M.modalOpen = () => $('#overlay').classList.contains('on');
  M.confirm = (msg, okLabel) => new Promise((res) => {
    // Esc ou clique fora também respondem (antes quem chamou ficava esperando para sempre)
    let feito = false; const fim = (v) => { if (feito) return; feito = true; res(v); };
    const m = M.modal(`<div class="modal-b"><div style="font-size:15px">${esc(msg)}</div><div class="row" style="justify-content:flex-end"><button class="btn ghost" id="cn" style="flex:none">Cancelar</button><button class="btn danger" id="cy" style="flex:none">${esc(okLabel || 'Confirmar')}</button></div></div>`, { small: true, label: okLabel || 'Confirmar ação', onClose: () => fim(false) });
    $('#cn', m).onclick = () => { fim(false); M.closeModal(); };
    $('#cy', m).onclick = () => { fim(true); M.closeModal(); };
  });

  // pergunta com várias respostas. opcoes = [{ k, t, perigo, fraco }]; devolve o k escolhido, ou null em Cancelar, ✕, Esc ou clique fora
  M.escolha = (msg, opcoes, titulo, extra) => new Promise((res) => {
    let feito = false; const fim = (v) => { if (feito) return; feito = true; res(v); };
    const m = M.modal(`<div class="modal-h"><h2>${esc(titulo || 'O que você quer fazer?')}</h2><button class="icon-btn" id="x" aria-label="Fechar">${M.uiIc('fechar', '✕')}</button></div><div class="modal-b">${extra?.icone ? `<div class="escolha-topo"><span class="escolha-ic" aria-hidden="true">${esc(extra.icone)}</span><div>${esc(msg)}</div></div>` : `<div style="font-size:15px">${esc(msg)}</div>`}${extra?.caminhos?.length ? `<div class="escolha-caminhos">${extra.caminhos.map((c) => `<code>${esc(c)}</code>`).join('')}</div>` : ''}<div class="escolha">${opcoes.map((o) => `<button type="button" class="btn ${o.perigo ? 'danger' : o.fraco ? 'ghost' : ''}" data-k="${esc(o.k)}">${esc(o.t)}</button>`).join('')}<button type="button" class="btn ghost" data-k="">Cancelar</button></div></div>`, { small: true, onClose: () => fim(null) });
    $('#x', m).onclick = M.closeModal;
    m.querySelector('.escolha').onclick = (e) => { const b = e.target.closest('[data-k]'); if (!b) return; fim(b.dataset.k || null); M.closeModal(); };
  });

  // ----- menu de clique direito -----
  M.ctxMenu = (e, entries) => {
    e.preventDefault();
    const c = $('#ctx');
    c.innerHTML = '';
    const temRodape = entries.some((en) => en.fixo);
    c.classList.toggle('ctx-com-rodape', temRodape);
    const lista = temRodape ? c.appendChild(document.createElement('div')) : c;
    if (temRodape) lista.className = 'ctx-lista';
    entries.forEach((en) => {
      if (en === '-') { lista.appendChild(document.createElement('hr')); return; }
      if (en.sub) { const s = document.createElement('div'); s.className = 'sub'; s.textContent = en.sub; lista.appendChild(s); return; }
      const b = document.createElement('button');
      if (en.fixo) b.className = 'ctx-end';
      b.innerHTML = `<span>${en.em || en.icone ? M.uiIc(en.icone || iconesAcao[en.em] || 'mais', en.em) : ''}</span><span>${esc(en.t)}</span>`;
      b.onclick = () => { c.hidden = true; en.fn(); };
      (en.fixo ? c : lista).appendChild(b);
    });
    c.hidden = false; M._ctxAt = Date.now();
    lista.scrollTop = 0;
    const r = c.getBoundingClientRect();
    c.style.left = Math.max(8, Math.min(e.clientX, innerWidth - r.width - 8)) + 'px';
    c.style.top = Math.max(8, Math.min(e.clientY, innerHeight - r.height - 8)) + 'px';
  };
  document.addEventListener('mousedown', (e) => { if (!e.target.closest('#ctx')) $('#ctx').hidden = true; });
  // rolagem logo depois de abrir (o navegador trazendo o botão clicado para a vista, num quadro que rola de lado) não fecha o menu
  document.addEventListener('scroll', (e) => {
    const menu = $('#ctx');
    if (e.target !== menu && e.target !== menu.querySelector('.ctx-lista') && Date.now() - (M._ctxAt || 0) > 400) menu.hidden = true;
  }, true);

  // ----- busca global (Ctrl+K ou /) -----
  M.openSearch = () => {
    const m = M.modal(`<div class="pal"><input id="gq" type="search" aria-label="Buscar ou dar um comando" placeholder="Buscar ou dar um comando…" autocomplete="off" aria-describedby="gFiltros">
      <div class="sub" id="gFiltros">Filtre por tipo com <strong>item:</strong> · <strong>tarefa:</strong> · <strong>cliente:</strong> · <strong>comando:</strong></div>
      <div class="res" id="gres"></div></div>`, { label: 'Busca e comandos' });
    m.style.cssText = 'background:none;border:0;box-shadow:none;width:min(620px,100%)';
    const input = $('#gq', m), res = $('#gres', m);
    let list = [], sel = 0;
    // destaca a primeira palavra buscada que aparecer no texto (M.norm mantém o tamanho, então as posições batem)
    const hi = (s, q) => {
      const t = esc(s); if (!q) return t;
      const n = M.norm(s);
      for (const w of q.split(' ').filter(Boolean)) {
        const i = n.indexOf(w); if (i < 0) continue;
        return esc(s.slice(0, i)) + '<mark>' + esc(s.slice(i, i + w.length)) + '</mark>' + esc(s.slice(i + w.length));
      }
      return t;
    };
    const vaiCfg = (sec) => { M.ui.cfgSec = sec; M.go('cfg'); };
    const cmdIcons = { '＋': 'novo', '🏠': 'home', '📦': 'lib', '✅': 'tasks', '🎯': 'rot',
      '🗓️': 'cal', '👥': 'clients', '💰': 'fin', '➕': 'entrada', '☑': 'tasks', '🔗': 'link',
      '💾': 'backup', '🤖': 'ia', '🧮': 'calculadora', '👤': 'cliente', '🧰': 'tools',
      '🏆': 'ach', '⚙️': 'cfg', '⏱': 'historico', '🌗': 'tema' };
    const CMDS = [
      ['＋', 'Novo item', 'N', () => { M.ui.page = 'lib'; M.render(); M.newItemDialog(); }],
      ['🏠', 'Ir para Início', 'H', () => M.go('home')],
      ['📦', 'Ir para Biblioteca', 'B', () => M.go('lib')],
      ['✅', 'Ir para Tarefas', 'T', () => M.go('tasks')],
      ['🎯', 'Ir para Rotina (hábitos e metas)', 'R', () => M.go('rot')],
      ['🗓️', 'Ir para Calendário', 'C', () => M.go('cal')],
      ['👥', 'Ir para Clientes', 'L', () => M.go('clients')],
      ['💰', 'Ir para Financeiro', 'M', () => M.go('fin')],
      ['➕', 'Lançar entrada ou saída', '', () => { M.go('fin'); M.finEditar({ tipo: 'entrada' }); }],
      ['☑', 'Nova tarefa', '', () => { M.go('tasks'); setTimeout(() => { const e = document.getElementById('tIn'); if (e) e.focus(); }, 60); }],
      ['🔗', 'Guardar o link copiado', '', async () => {
        let u = ''; try { u = (await navigator.clipboard.readText()).trim(); } catch (_) {}
        M.go('home'); setTimeout(() => { const e = document.getElementById('qcIn'); if (e) { e.value = /^https?:\/\//i.test(u) ? u : ''; e.focus(); } }, 60);
      }],
      ['💾', 'Fazer backup', '', () => vaiCfg('💾 Dados e backup')],
      ['🤖', 'Configurar a IA', '', () => vaiCfg('🤖 IA (Claude, Codex e Gemini)')],
      ['🧮', 'Calcular preço (valor da hora)', '', () => M.calcPreco()],
      ['👤', 'Novo cliente', '', () => { M.go('clients'); M.novoCliente(); }],
      ['🧰', 'Ir para Ferramentas', '', () => M.go('tools')],
      ['🏆', 'Ver Conquistas', '', () => M.go('ach')],
      ['⚙️', 'Abrir Configurações', '', () => M.go('cfg')],
      ['⏱', 'Começar ou parar o foco', 'F', () => M.focusToggle()],
      ['🌗', 'Trocar tema claro / escuro', '', () => { const s = M.db.settings; const claro = document.body.classList.contains('light'); s.themeAuto = false; s.theme = claro ? 'dark' : 'light'; M.save(); M.applySettings(); }],
    ];
    const filtros = new Map([
      ['item', 'item'], ['itens', 'item'], ['tarefa', 'task'], ['tarefas', 'task'],
      ['cliente', 'cli'], ['clientes', 'cli'], ['comando', 'cmd'], ['comandos', 'cmd'],
    ]);
    function run() {
      const entrada = M.norm(input.value).trimStart();
      const prefixo = entrada.match(/^([a-z]+):/);
      const tipo = prefixo && filtros.get(prefixo[1]);
      // busca por palavras, em qualquer ordem, ignorando acento e pontuação ("dra marina" acha "Dra. Marina")
      const q = (tipo ? entrada.slice(prefixo[0].length) : entrada).replace(/[^a-z0-9@]+/g, ' ').trim();
      const W = q ? q.split(' ') : [];
      const acha = (...partes) => {
        if (!q) return true;
        const texto = M.norm(partes.join(' '));
        return W.every((w) => texto.includes(w));
      };
      // Cada palavra pode estar em um campo diferente, sempre no mesmo item.
      function origem(it) {
        if (!q) return 'item';
        const titulo = M.norm(it.title);
        const faltam = W.filter((w) => !titulo.includes(w));
        if (!faltam.length) return 'título';
        const cobre = (campo) => faltam.every((w) => campo.includes(w));
        const tags = M.norm(it.tags.join(' '));
        if (cobre(tags)) return 'etiqueta';
        const anexos = M.norm(it.attachments.map((a) => a.name).join(' '));
        if (cobre(anexos)) return 'anexo';
        const pasta = M.norm(M.caminhoPasta(M.pastaDoItem(it)));
        if (cobre(pasta)) return 'pasta';
        const resto = faltam.filter((w) => !tags.includes(w) && !anexos.includes(w) && !pasta.includes(w));
        if (!resto.length) return 'vários';
        const texto = M.norm([it.desc, it.content, it.checklist.map((c) => c?.t).join(' '),
          it.links.map((l) => [l?.url, l?.label].join(' ')).join(' ')].join(' '));
        if (resto.every((w) => texto.includes(w))) return 'texto';
      }
      list = !tipo || tipo === 'cmd'
        ? CMDS.filter((c) => acha(c[1])).map((c) => ({ kind: 'cmd', c, score: q ? 3 : 0 })) : [];
      if (q || tipo) {
        // Com só o prefixo, todos empatam. Basta ler a primeira página.
        const candidatos = (lista) => q ? lista : lista.slice(0, 40);
        if (!tipo || tipo === 'item') candidatos(M.db.items).forEach((it) => {
          const where = origem(it);
          if (where) list.push({ kind: 'item', it, where, score: where === 'título' ? 0 : 1 });
        });
        if (!tipo || tipo === 'task') candidatos(M.db.tasks).forEach((t) => {
          if (acha(t.text)) list.push({ kind: 'task', t, where: 'tarefa', score: 2 });
        });
        if (!tipo || tipo === 'cli') candidatos(M.db.clients || []).forEach((c) => {
          if (acha(c.nome, c.empresa, c.email, c.insta, c.whats, (c.tags || []).join(' '))) list.push({ kind: 'cli', c, score: 0.5 });
        });
        if (!tipo) {
          (M.db.opps || []).forEach((o) => {
            const cliente = M.client(o.client)?.nome, estagio = M.oppEstagioNome(o.estagio);
            if (acha(o.titulo, cliente, estagio)) list.push({ kind: 'opp', o, cliente, estagio, score: 0.7 });
          });
          (M.db.fin || []).forEach((f) => { const cli = f.client && M.client ? M.client(f.client) : null; if (acha(f.desc, f.cat, f.obs, cli ? cli.nome : '')) list.push({ kind: 'fin', f, score: 2.2 }); });
          (M.db.habits || []).forEach((h) => { if (acha(h.nome)) list.push({ kind: 'hab', h, score: 2.4 }); });
          (M.db.goals || []).forEach((g) => { if (acha(g.nome)) list.push({ kind: 'meta', g, score: 2.4 }); });
          (M.db.tools || []).forEach((t) => { if (acha(t.n, t.p, t.u)) list.push({ kind: 'tool', t, score: 2.6 }); });
        }
        list.sort((a, b) => a.score - b.score);
        list = list.slice(0, 40);
      }
      sel = 0; draw(q, tipo);
      res.scrollTop = 0;
    }
    function draw(q, tipo) {
      if (!list.length) { res.innerHTML = '<div class="empty" style="padding:var(--busca-vazio-espaco,26px)">Nada encontrado<span class="mc-voxel" style="display:contents"> 🕳️</span></div>'; return; }
      res.innerHTML = (q || tipo ? '' : '<div class="sub">Comandos · digite para buscar em tudo</div>') + list.map((r, i) => r.kind === 'cmd'
        ? `<div class="r ${i === sel ? 'on' : ''}" data-i="${i}"><span>${M.uiIc(cmdIcons[r.c[0]], r.c[0])}</span><span>${hi(r.c[1], q)}</span>${r.c[2] ? `<kbd>${r.c[2]}</kbd>` : '<small>comando</small>'}</div>`
        : r.kind === 'item'
        ? `<div class="r ${i === sel ? 'on' : ''}" data-i="${i}"><span>${M.iconeTipo(M.type(r.it.type))}</span><span>${hi(r.it.title || 'Sem título', q)}</span><small>${r.where}</small></div>`
        : r.kind === 'cli'
        ? `<div class="r ${i === sel ? 'on' : ''}" data-i="${i}"><span>${M.uiIc('cliente', '👤')}</span><span>${hi(r.c.nome || 'Sem nome', q)}${r.c.empresa ? ' · ' + esc(r.c.empresa) : ''}</span><small>cliente</small></div>`
        : r.kind === 'opp'
        ? `<div class="r ${i === sel ? 'on' : ''}" data-i="${i}"><span>${M.uiIc('empresa', '💼')}</span><span>${hi(r.o.titulo || 'Oportunidade', q)}${r.cliente ? ' · ' + esc(r.cliente) : ''}</span><small>${esc(r.estagio)}</small></div>`
        : r.kind === 'fin'
        ? `<div class="r ${i === sel ? 'on' : ''}" data-i="${i}"><span>${r.f.tipo === 'saida' ? M.uiIc('saida', '🔻') : M.uiIc('entrada', '💰')}</span><span>${hi(r.f.desc || 'Lançamento', q)} · ${esc(M.reais(r.f.valor))}</span><small>${esc(FIN_CALC.estadoDe(r.f, M.today(), FIN_CALC.escopoDe(r.f)).rotulo)} · ${esc(M.fmtDate ? M.fmtDate(r.f.data) : r.f.data)}</small></div>`
        : r.kind === 'hab' || r.kind === 'meta'
        ? `<div class="r ${i === sel ? 'on' : ''}" data-i="${i}"><span>${M.uiIc('rot', (r.h || r.g).em || '🎯')}</span><span>${hi((r.h || r.g).nome || '', q)}</span><small>${r.kind === 'hab' ? 'hábito' : 'meta'}</small></div>`
        : r.kind === 'tool'
        ? `<div class="r ${i === sel ? 'on' : ''}" data-i="${i}"><span>${M.uiIc('tools', '🧰')}</span><span>${hi(r.t.n || '', q)}</span><small>ferramenta</small></div>`
        : `<div class="r ${i === sel ? 'on' : ''}" data-i="${i}"><span>${M.uiIc(r.t.ev ? 'cal' : 'tasks', r.t.ev ? '📅' : r.t.done ? '✅' : '☐')}</span><span>${hi(r.t.text, q)}</span><small>${r.t.ev ? 'compromisso' : r.t.done ? 'tarefa concluída' : 'tarefa'}</small></div>`).join('');
    }
    function go(i) {
      const r = list[i]; if (!r) return;
      M.closeModal();
      if (r.kind === 'cmd') r.c[3](); else if (r.kind === 'item') M.openItem(r.it.id); else if (r.kind === 'cli') { M.go('clients'); M.openClient(r.c.id); }
      else if (r.kind === 'opp') { M.go('clients'); M.editarOpp(r.o); }
      else if (r.kind === 'fin') { M.go('fin'); M.finEditar(r.f); }
      else if (r.kind === 'hab' || r.kind === 'meta') M.go('rot');
      else if (r.kind === 'tool') { M.go('tools'); const uOk = M.urlAbre(r.t.u); if (uOk) setTimeout(() => window.open(uOk, '_blank', 'noopener'), 50); }
      else M.abrirTarefa(r.t.id);
    }
    input.oninput = run;
    input.onkeydown = (e) => {
      if (e.key === 'Enter') return go(sel);
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      if (!list.length) return;
      res.querySelector('.r.on').classList.remove('on');
      sel = Math.max(0, Math.min(list.length - 1, sel + (e.key === 'ArrowDown' ? 1 : -1)));
      const on = res.querySelector('[data-i="' + sel + '"]');
      on.classList.add('on');
      on.scrollIntoView({ block: 'nearest' });
    };
    res.onclick = (e) => { const r = e.target.closest('.r'); if (r) go(+r.dataset.i); };
    run(); input.focus();
  };
})();
