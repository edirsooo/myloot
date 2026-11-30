// Caixa de escrever das IAs (chat e edição de vídeo): texto, anexos, menu de modelo, marcações com @ e voz.
// Nada que vem da ferramenta vira HTML: tudo entra por textContent e createElement.
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  function h(tag, a, ...filhos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(a || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const f of filhos.flat()) if (f != null && f !== false && f !== '') e.append(f);
    return e;
  }
  const TRACOS = {
    anexo: 'M16.2 9.3l-6.6 6.6a3.7 3.7 0 0 1-5.3-5.3l6.9-6.9a2.5 2.5 0 0 1 3.5 3.6l-6.8 6.8a1.25 1.25 0 0 1-1.8-1.8l6.1-6.1',
    mic: 'M10 2.8a2.5 2.5 0 0 0-2.5 2.5v3.4a2.5 2.5 0 0 0 5 0V5.3A2.5 2.5 0 0 0 10 2.8zM4.8 9.4a5.2 5.2 0 0 0 10.4 0M10 14.6v2.6',
    voz: 'M3.5 8.5v3M6.75 5.5v9M10 3v14M13.25 6.5v7M16.5 8.5v3',
    subir: 'M10 16V4.5M5 9.2l5-5 5 5',
    parar: 'M6 6h8v8H6z',
    buscar: 'M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM13.2 13.2l3.8 3.8',
    estrela: 'M10 2.9l2.2 4.5 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5-3.6-3.5 5-.7z',
    raio: 'M11.2 2.5L4.5 11.3h4.6l-.6 6.2 7-9.3h-4.7z',
    escudo: 'M10 2.8l6 2.2v4.6c0 3.7-2.5 6.3-6 7.6-3.5-1.3-6-3.9-6-7.6V5zM10 7v3.4M10 13h.01',
    certo: 'M4.5 10.5l3.7 3.7 7.3-8',
    fechar: 'M5.5 5.5l9 9M14.5 5.5l-9 9',
    seta: 'M5 8l5 5 5-5',
    tomada: 'M7 3v4M13 3v4M5 7h10v2.5a5 5 0 0 1-10 0zM10 14.5V17.5',
    arquivo: 'M5.5 2.8h6l3.5 3.6v10.8h-9.5zM11.2 2.8v3.9h3.8',
    denovo: 'M4 10a6 6 0 1 1 1.9 4.4M4 14.8v-4h4',
  };
  function ic(nome) {
    const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    for (const [k, v] of Object.entries({ viewBox: '0 0 20 20', width: 18, height: 18, 'aria-hidden': 'true', focusable: 'false', class: 'cx-ic cx-ic-' + nome })) s.setAttribute(k, v);
    p.setAttribute('d', TRACOS[nome]); s.append(p);
    return s;
  }
  const logo = (provider, n) => { const s = M.logoIA ? M.logoIA(provider, n) : ic('tomada'); s.setAttribute('aria-hidden', 'true'); return s; };
  const ler = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (_) { return null; } };
  const gravar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
  const simples = (t) => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const pronto = (st) => st == null || st === 'ready' || st === 'unknown';
  const MB = 1024 * 1024, MAX_ANEXOS = 20, MAX_ANEXO = 100 * MB;
  const tam = (n) => (n < MB ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / MB).toFixed(1).replace('.', ',') + ' MB');
  const NIVEL = { none: 'Nenhum', minimal: 'Mínimo', low: 'Baixo', medium: 'Médio', high: 'Alto', xhigh: 'Muito alto', max: 'Máximo', ultra: 'Ultra', ultracode: 'Ultracode' };
  const nivel = (n) => (Object.hasOwn(NIVEL, n) ? NIVEL[n] : String(n));
  const FAV = 'ml.ia.favoritos';
  M.iaNivel = nivel;

  // ---------- marcações ----------
  const letra = /^[\p{L}\p{M}\p{N}_]/u;
  const nomeCanonico = (t) => t.normalize('NFD').toLowerCase();
  const codigoEm = (t) => /(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)|`{3,}[\s\S]*$/g;
  // acha as marcações do texto. nomes: [{ nome, alvo }]. E-mail, @ desconhecido e trecho de código ficam de fora
  function marcacoes(texto, nomes) {
    const L = nomes.filter((x) => x.nome).map(({ nome, alvo }) => ({ tamanho: nome.normalize('NFC').length, n: nomeCanonico(nome), alvo })).sort((a, b) => b.n.length - a.n.length);
    const codigo = texto.matchAll(codigoEm()), out = [];
    let trecho = codigo.next().value;
    for (let i = texto.indexOf('@'); i >= 0; i = texto.indexOf('@', i + 1)) {
      const antes = Array.from(texto.slice(Math.max(0, i - 2), i)).at(-1) || '';
      if (antes && (letra.test(antes) || /[.@+\-/\\]/.test(antes))) continue;
      while (trecho && i >= trecho.index + trecho[0].length) trecho = codigo.next().value;
      if (trecho && i >= trecho.index) continue;
      for (const { tamanho, n, alvo } of L) {
        const inicio = i + 1;
        let fim = inicio + tamanho;
        let lido = nomeCanonico(texto.slice(inicio, fim));
        while (lido !== n && n.startsWith(lido) && fim < texto.length) lido = nomeCanonico(texto.slice(inicio, ++fim));
        const depois = texto.slice(fim, fim + 3);
        if (lido !== n || letra.test(depois) || /^[.@+\-/\\][\p{L}\p{M}\p{N}_]/u.test(depois)) continue;
        out.push({ ini: i, fim, alvo }); i = fim - 1;
        break;
      }
    }
    return out;
  }
  const vazio = (t) => /^[\s,;:&+]*(?:(?:e|and)(?=[\s,;:]|$))?[\s,;:]*$/i.test(t);
  // divide o texto: o começo é comum a todas; marcações coladas dividem o texto que vem depois
  function dividir(texto, nomes, ms = marcacoes(texto, nomes)) {
    if (!ms.length) return [];
    const comeco = texto.slice(0, ms[0].ini).replace(/[(\[{"'“‘]+$/, '').trim(), comum = vazio(comeco) ? '' : comeco;
    const por = new Map();
    let grupo = [];
    ms.forEach((m, k) => {
      grupo.push(m.alvo);
      const ultimo = k === ms.length - 1, bruto = texto.slice(m.fim, ultimo ? undefined : ms[k + 1].ini);
      if (!ultimo && vazio(bruto)) return;
      let t = vazio(bruto) ? '' : bruto.replace(/^[)\]}"'”’]+/, '').replace(/^\s*[,;:]?\s*/, '').trimEnd();
      if (!ultimo) t = t.replace(/[\s,;]+e$/i, '').trimEnd();
      for (const a of grupo) { const id = a.participantId || a.profileId; if (!por.has(id)) por.set(id, { alvo: a, textos: [] }); if (t && !por.get(id).textos.includes(t)) por.get(id).textos.push(t); }
      grupo = [];
    });
    return [...por.values()].map(({ alvo, textos }) => ({ alvo, texto: [comum, ...textos].filter(Boolean).join('\n\n') }));
  }
  M.compositorDividir = dividir;

  let seq = 0;
  // Além do contrato, aceita (todos opcionais): mencionaveis(), salvaDe(profileId), novaNaConversa(alvo), travado(), aoConectar(perfil),
  // aoConsultar(perfil), confirmarModo(escolha, modo), miniatura(anexo), aoTexto().
  M.compositor = (opts) => {
    const id = 'cx' + (++seq);
    const E = { ocupado: false, bloqueado: false, motivo: '', rodando: false, desativado: false };
    let esc = null, nova = false, anexos = [], enviando = false, vivo = true, levar = true, ditado = null, ditando = '', nivelMic = 0;
    const porRascunho = new Map();
    let chaveAnexos = null, fimArraste = null, carregandoAnexos = null;
    const cats = new Map(); // profileId -> { o, vez, carregando }

    // ---------- esqueleto ----------
    const campo = h('textarea', { class: 'cx-campo', rows: '1', placeholder: opts.placeholder || 'Escreva para a IA…', 'aria-label': opts.rotulo || 'Mensagem para a IA', spellcheck: 'true' });
    const tras = h('div', { class: 'cx-tras', 'aria-hidden': 'true' });
    const faixa = h('div', { class: 'cx-faixa', hidden: true, role: 'status', 'aria-label': 'Quem vai receber' });
    const chips = h('div', { class: 'cx-anexos', hidden: true, role: 'list', 'aria-label': 'Anexos' });
    const lista = h('div', { class: 'cx-mencoes', id: id + 'm', role: 'listbox', 'aria-label': 'Marcar uma IA', hidden: true });
    const arquivo = h('input', { type: 'file', multiple: true, hidden: true, tabindex: '-1', 'aria-hidden': 'true' });
    const bAnexo = h('button', { type: 'button', class: 'cx-b', title: 'Anexar arquivos (ou cole e arraste para cá)', 'aria-label': 'Anexar arquivos', onclick: () => arquivo.click() }, ic('anexo'));
    const pilula = h('button', { type: 'button', class: 'cx-pilula', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', onclick: () => (menu ? fechaMenu(true) : abreMenu()) });
    const bMic = h('button', { type: 'button', class: 'cx-b cx-mic', title: 'Falar em vez de digitar', 'aria-label': 'Ditar a mensagem', 'aria-pressed': 'false', onclick: ditar }, ic('mic'));
    const bVoz = h('button', { type: 'button', class: 'cx-b', title: 'Conversar por voz', 'aria-label': 'Conversar por voz', onclick: () => opts.aoVozVivo && opts.aoVozVivo() }, ic('voz'));
    const bEnviar = h('button', { type: 'button', class: 'cx-enviar', onclick: () => (modoParar() ? opts.aoParar && opts.aoParar() : enviar()) });
    const caixa = h('div', { class: 'cx-caixa' }, chips, h('div', { class: 'cx-texto' }, tras, campo), h('div', { class: 'cx-pe' }, bAnexo, arquivo, h('span', { class: 'cx-vao' }), pilula, bMic, bVoz, bEnviar));
    const soltar = h('div', { class: 'cx-soltar', hidden: true, 'aria-hidden': 'true' }, ic('anexo'), 'Solte para anexar');
    const el = h('div', { class: 'cx', 'data-cx': id }, lista, faixa, caixa, soltar);

    // ---------- perfis, catálogo e escolha ----------
    const perfis = () => opts.perfis() || [];
    const perfil = (pid) => perfis().find((p) => p.id === pid);
    const cat = (pid) => (cats.get(pid) || {}).o || null;
    const modelo = (o, mid) => {
      if (!o) return null;
      if (mid == null) return Object.assign({ efforts: [] }, o.inherited, { id: null });
      return (o.models || []).find((m) => m.id === mid) || { id: mid, label: mid, efforts: [], fora: true };
    };
    const esforcos = (m) => (m && Array.isArray(m.efforts) ? m.efforts : []);
    const esforcoPadrao = (m) => { const L = esforcos(m); return L.includes('medium') ? 'medium' : L.includes(m && m.defaultEffort) ? m.defaultEffort : L[0] || null; };
    const modoPadrao = (o) => {
      const L = (o && o.modes) || [], pega = (x) => L.find((m) => m.id === x && !m.wide);
      const m = pega(o && o.defaultModeId) || pega('auto') || pega('workspace-write') || pega('manual') || L.find((x) => !x.wide);
      return m ? m.id : null;
    };
    const modoHerdado = (pf) => 'Configuração do ' + pf.providerLabel;
    const temRapido = (m) => !!(m && Array.isArray(m.speeds) && m.speeds.includes('fast'));
    const nomeModelo = (o, mid) => { const m = modelo(o, mid); return mid == null ? (m && m.label) || 'Modelo padrão' : m ? m.label || mid : mid; };
    const esforcoVisto = (e, m) => (e.effort != null ? e.effort : esforcos(m).includes('medium') ? 'medium' : null); // sem esforço salvo, a ferramenta responde no médio
    const copia = () => (esc ? Object.assign({}, esc) : null);
    const memoria = () => { const x = opts.chaveEscolha ? ler(opts.chaveEscolha) : null; return x && typeof x === 'object' ? x : {}; };
    function lembra() {
      if (!opts.chaveEscolha || !esc) return;
      const m = memoria();
      const por = Object.assign({}, m.por, { [esc.profileId]: { modelId: esc.modelId, effort: esc.effort, speed: esc.speed, ultracode: esc.ultracode } });
      gravar(opts.chaveEscolha, { profileId: esc.profileId, por });
    }
    // a permissão não é lembrada: toda conversa começa no Automático
    function escolhaNova(pf) {
      const g = (memoria().por || {})[pf.id] || {};
      return { profileId: pf.id, provider: pf.provider, modelId: typeof g.modelId === 'string' ? g.modelId : null, effort: typeof g.effort === 'string' ? g.effort : null, modeId: null, speed: g.speed === 'fast' ? 'fast' : null, ultracode: g.ultracode === true, confirmedWide: false };
    }
    // acerta uma escolha nova com o que o catálogo anuncia de verdade
    function assenta(e, o) {
      if (!o) return e;
      const conhece = (o.models || []).some((m) => m.id === e.modelId);
      if (e.modelId && !conhece) { e.modelId = null; e.effort = null; }
      const m = modelo(o, e.modelId);
      if (!esforcos(m).includes(e.effort)) e.effort = esforcoPadrao(m);
      if (!temRapido(m)) e.speed = null;
      if (!(m && m.ultracode)) e.ultracode = false;
      if (e.modeId == null || !(o.modes || []).some((x) => x.id === e.modeId)) { e.modeId = modoPadrao(o); e.confirmedWide = false; }
      return e;
    }
    function carrega(pf, forca) {
      const c = cats.get(pf.id) || { o: null, carregando: false, vez: 0 };
      cats.set(pf.id, c);
      if ((c.carregando && !forca) || !pronto(pf.status)) return c.fim;
      const vez = ++c.vez;
      c.carregando = true;
      return c.fim = Promise.resolve().then(() => opts.catalogo(pf)).then((o) => o, () => ({ models: [], modes: [], inherited: { efforts: [] }, status: 'unavailable' })).then((o) => {
        if (!vivo || vez !== c.vez) return;
        c.carregando = false; c.o = o || c.o;
        if (nova && esc && esc.profileId === pf.id) assenta(esc, c.o);
        pinta(); if (menu) pintaMenu();
      });
    }
    // a escolha só sai daqui assentada no catálogo; se ele demorar demais, segue com o padrão da ferramenta
    const espera = (pf) => { if (cat(pf.id)) return Promise.resolve(); let prazo; return Promise.race([Promise.resolve(carrega(pf)).catch(() => {}), new Promise((ok) => { prazo = setTimeout(ok, 8000); })]).finally(() => clearTimeout(prazo)); };
    async function escolhaPronta(pid) {
      const pf = perfil(pid);
      if (!pf) return null;
      await espera(pf);
      if (esc && esc.profileId === pid && nova) {
        const e = copia();
        if (e.confirmedWide) { e.modeId = modoPadrao(cat(pid)); e.confirmedWide = false; }
        return Object.assign(e, { nova: true });
      }
      return Object.assign(assenta(escolhaNova(pf), cat(pid)), { nova: true });
    }
    function inicial() {
      const L = perfis(), m = memoria();
      const pf = L.find((p) => p.id === m.profileId && pronto(p.status)) || L.find((p) => pronto(p.status));
      if (!pf) return;
      esc = escolhaNova(pf); nova = true;
      assenta(esc, cat(pf.id)); carrega(pf);
    }
    function mudou(campos, trocou) {
      lembra(); pinta(); if (menu) pintaMenu();
      if (opts.aoMudar) opts.aoMudar(copia(), campos, !!trocou);
    }
    function escolherModelo(pf, mid) {
      const trocou = !esc || esc.profileId !== pf.id, salva = trocou && opts.salvaDe ? opts.salvaDe(pf.id) : null;
      const base = trocou ? Object.assign(escolhaNova(pf), salva) : esc, o = cat(pf.id), antes = JSON.stringify(base);
      const e = Object.assign({}, base);
      if (trocou && !salva) { assenta(e, o); }
      if (mid !== base.modelId) {
        const m = modelo(o, mid);
        e.modelId = mid; e.effort = esforcoPadrao(m); // trocar de modelo volta o esforço para médio
        if (!temRapido(m)) e.speed = null;
        if (!(m && m.ultracode)) e.ultracode = false;
      }
      if (!trocou && JSON.stringify(e) === antes) return;
      nova = trocou ? !salva : nova;
      const campos = Object.keys(e).filter((k) => e[k] !== base[k]);
      esc = e;
      mudou(campos, trocou);
    }
    function ajusta(x, confirmado) {
      if (!esc) return;
      const campos = Object.keys(x).filter((k) => esc[k] !== x[k]);
      if (!campos.length && !confirmado) return;
      Object.assign(esc, x);
      if ('modeId' in x) esc.confirmedWide = !!confirmado;
      mudou(campos, false);
    }
    async function trocaModo(m) {
      if (!esc || esc.modeId === (m ? m.id : null)) return;
      const modeId = m ? m.id : null;
      if (m && m.wide) {
        const pf = perfil(esc.profileId), alvo = esc;
        if (menu) menu.hidden = true;
        if (fundo) fundo.hidden = true;
        const ok = opts.confirmarModo ? await opts.confirmarModo(Object.assign(copia(), { modeId }), m) : await confirmaPadrao(pf, m);
        if (!vivo) return;
        if (menu) { menu.hidden = false; fundo.hidden = false; posiciona(); }
        if (!ok || esc !== alvo) { if (menu) { pintaAjustes(); focaModo(); } return; }
        ajusta({ modeId }, true);
        if (menu) fecharPermissao();
      } else { ajusta({ modeId }, false); fecharPermissao(); }
    }
    function confirmaPadrao(pf, m) {
      const extra = pf && pf.provider === 'codex' && m.id === 'danger-full-access' ? ' O Codex pode gravar esta pasta como confiável (trust_level) na própria configuração. Isso pode afetar o uso do Codex fora do MyLoot.' : '';
      return M.escolha('Com “' + m.label + '”, a ferramenta pode ampliar o acesso e executar ações sem perguntar.' + extra, [{ k: 's', t: 'Entendi, ligar ' + m.label, perigo: true }], 'Tem certeza?');
    }
    const conectar = (pf) => { fechaMenu(); const f = opts.aoConectar || M.iaContas; if (f) f(pf); else M.toast('Entre na sua conta pela própria ferramenta e tente de novo.'); };

    // ---------- marcações na caixa ----------
    function mencionaveis() {
      if (!opts.mencoes) return [];
      if (opts.mencionaveis) return opts.mencionaveis();
      const L = perfis();
      return L.map((p) => ({ profileId: p.id, provider: p.provider, pronto: pronto(p.status), nome: L.filter((x) => x.provider === p.provider).length > 1 ? p.providerLabel + ' ' + p.label : p.providerLabel, detalhe: p.label }));
    }
    const nomesDe = (L) => L.flatMap((x) => [x.nome, ...(x.apelidos || [])].map((nome) => ({ nome, alvo: x })));
    let ultimaAnalise;
    function analisa(t) {
      if (ultimaAnalise?.t === t) return ultimaAnalise;
      const ms = opts.mencoes && t.includes('@') ? marcacoes(t, nomesDe(mencionaveis())) : [];
      return ultimaAnalise = { t, ms, partes: dividir(t, [], ms) };
    }
    const partes = (t = campo.value) => analisa(t).partes;
    const modeloDe = (pid) => { if (esc && esc.profileId === pid) return esc.modelId; const s = opts.salvaDe && opts.salvaDe(pid); return s ? s.modelId : ((memoria().por || {})[pid] || {}).modelId || null; };
    function alvos(t = campo.value) {
      const P = partes(t);
      if (P.length) return P.map(({ alvo, texto }) => Object.assign({ profileId: alvo.profileId, provider: alvo.provider, modelId: modeloDe(alvo.profileId), texto, nome: alvo.nome }, alvo.participantId ? { participantId: alvo.participantId } : {}));
      return esc ? [{ profileId: esc.profileId, provider: esc.provider, modelId: esc.modelId, texto: t }] : [];
    }
    let seloFaixa = '';
    function pintaFaixa() {
      const P = partes(), novos = opts.novaNaConversa && campo.value.trim() ? alvos().filter((a) => opts.novaNaConversa(a)) : [];
      const selo = JSON.stringify([P.map((p) => [p.alvo.nome, p.alvo.pronto, !!p.texto]), novos.map((a) => a.profileId), levar]);
      if (selo === seloFaixa) return;
      seloFaixa = selo;
      const itens = P.map(({ alvo, texto }) => h('span', { class: 'cx-alvo' + (alvo.pronto === false ? ' ruim' : ''), title: texto ? alvo.nome + ' vai receber: ' + texto.slice(0, 300) : alvo.nome + ': escreva o pedido depois da marcação' },
        logo(alvo.provider, 16), h('b', null, alvo.nome), alvo.pronto === false ? h('button', { type: 'button', class: 'cx-lk', onclick: () => conectar(perfil(alvo.profileId)) }, 'não conectada · conectar') : !texto ? h('small', null, 'sem pedido') : null));
      if (novos.length) itens.push(h('button', { type: 'button', class: 'cx-levar', 'aria-pressed': String(levar), title: 'Quem entra agora recebe as últimas mensagens desta conversa', onclick: () => { levar = !levar; pintaFaixa(); if (opts.aoTexto) opts.aoTexto(); } }, h('span', { class: 'cx-cx', 'aria-hidden': 'true' }, levar ? ic('certo') : null), 'Levar a conversa para ' + novos.map((a) => nomeAlvo(a)).join(' e ')));
      faixa.replaceChildren(...(P.length ? [h('span', { class: 'cx-para' }, 'Para')] : []), ...itens);
      faixa.hidden = !itens.length;
    }
    const nomeAlvo = (a) => { const x = mencionaveis().find((m) => (a.participantId ? m.participantId === a.participantId : m.profileId === a.profileId)); return x ? x.nome : (perfil(a.profileId) || {}).providerLabel || 'IA'; };
    // realce atrás do texto: mesmas medidas do campo, só o fundo da marcação aparece
    function pintaTras() {
      const t = campo.value, ms = analisa(t).ms;
      tras.hidden = !ms.length;
      if (!ms.length) { tras.replaceChildren(); return; }
      const out = []; let i = 0;
      for (const m of ms) { out.push(t.slice(i, m.ini), h('mark', { class: m.alvo.pronto === false ? 'ruim' : '' }, t.slice(m.ini, m.fim))); i = m.fim; }
      out.push(t.slice(i) + '\n');
      tras.replaceChildren(...out);
      rolaTras();
    }
    const rolaTras = () => { tras.style.width = campo.clientWidth + 'px'; tras.style.height = campo.clientHeight + 'px'; tras.scrollTop = campo.scrollTop; };
    let sug = [], sel = 0, gatilho = -1, negado = -1;
    function buscaMencao() {
      if (!opts.mencoes || campo.selectionStart !== campo.selectionEnd || document.activeElement !== campo) return fechaLista();
      const ate = campo.value.slice(0, campo.selectionStart), m = ate.match(/(?:^|[^\p{L}\p{N}_.@+\-/\\])@([^\n@]{0,40})$/u);
      if (!m) { negado = -1; return fechaLista(); }
      const ini = ate.length - m[1].length - 1;
      if (ini === negado || [...campo.value.matchAll(codigoEm())].some((c) => c.index < ini && ini < c.index + c[0].length)) return fechaLista();
      const q = simples(m[1]), todas = mencionaveis();
      const bate = (x) => [x.nome, ...(x.apelidos || [])].some((n) => simples(n).startsWith(q));
      const L = todas.filter((x) => bate(x) || (q && !q.includes(' ') && simples([x.nome, x.detalhe, x.provider].join(' ')).includes(q)));
      if (!L.length) return fechaLista();
      if (gatilho !== ini || L.length !== sug.length) sel = 0;
      gatilho = ini; sug = L.sort((a, b) => (b.pronto !== false) - (a.pronto !== false) || bate(b) - bate(a));
      sel = Math.min(sel, sug.length - 1);
      lista.replaceChildren(...sug.map((x, i) => h('div', { class: 'cx-men' + (i === sel ? ' on' : '') + (x.pronto === false ? ' fora' : ''), id: id + 'm' + i, role: 'option', 'aria-selected': String(i === sel), onmousedown: (e) => e.preventDefault(), onclick: () => poeMencao(i), onmousemove: () => { if (sel !== i) { sel = i; marcaSel(); } } },
        logo(x.provider, 18), h('b', null, x.nome), h('small', null, x.pronto === false ? 'Não conectada' : x.detalhe || ''))));
      lista.hidden = false;
      campo.setAttribute('aria-autocomplete', 'list'); campo.setAttribute('aria-controls', id + 'm');
      marcaSel();
    }
    function marcaSel() {
      [...lista.children].forEach((c, i) => { c.classList.toggle('on', i === sel); c.setAttribute('aria-selected', String(i === sel)); });
      campo.setAttribute('aria-activedescendant', id + 'm' + sel);
      const c = lista.children[sel]; if (c) c.scrollIntoView({ block: 'nearest' });
    }
    function fechaLista() { if (lista.hidden) return; lista.hidden = true; lista.replaceChildren(); sug = []; gatilho = -1; campo.removeAttribute('aria-activedescendant'); campo.removeAttribute('aria-controls'); }
    function poeMencao(i) {
      const x = sug[i], fim = campo.selectionStart, ini = gatilho;
      if (!x) return;
      fechaLista();
      if (x.pronto === false) { negado = ini; return avisaFora(x); }
      const txt = '@' + x.nome + (/^\s/.test(campo.value.slice(fim)) ? '' : ' ');
      campo.focus(); campo.setSelectionRange(ini, fim);
      let ok = false; try { ok = document.execCommand('insertText', false, txt); } catch (_) {} // assim o Ctrl+Z do campo continua valendo
      if (!ok) { campo.setRangeText(txt, ini, fim, 'end'); aoDigitar(); }
      if (txt.endsWith(' ') === false) campo.setSelectionRange(ini + txt.length + 1, ini + txt.length + 1);
    }
    async function avisaFora(x) {
      if (await M.escolha(x.nome + ' não está conectada neste computador. A mensagem não foi enviada e o texto continua na caixa.', [{ k: 's', t: 'Conectar' }], 'IA não conectada')) conectar(perfil(x.profileId));
    }

    // ---------- texto ----------
    function altura() {
      campo.style.height = 'auto';
      const alto = campo.scrollHeight;
      if (alto) { campo.style.height = Math.min(220, alto) + 'px'; campo.style.overflowY = alto > 220 ? 'auto' : 'hidden'; } else campo.style.height = '';
      rolaTras();
    }
    function refaz() { altura(); pintaTras(); pintaFaixa(); pintaBotoes(); }
    function aoDigitar() { refaz(); buscaMencao(); if (opts.aoTexto) opts.aoTexto(); }
    campo.addEventListener('input', aoDigitar);
    campo.addEventListener('scroll', rolaTras, { passive: true });
    campo.addEventListener('click', buscaMencao);
    campo.addEventListener('blur', fechaLista);
    campo.addEventListener('keyup', (e) => { if (/^(Arrow(Left|Right)|Home|End)$/.test(e.key)) buscaMencao(); });
    campo.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (!lista.hidden) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : sug.length - 1)) % sug.length; return marcaSel(); }
        if ((e.key === 'Enter' && !e.ctrlKey && !e.metaKey) || (e.key === 'Tab' && !e.shiftKey)) { e.preventDefault(); e.stopPropagation(); return poeMencao(sel); }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); negado = gatilho; return fechaLista(); }
      }
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!e.repeat) enviar(); }
    });
    campo.addEventListener('paste', (e) => {
      const L = [...((e.clipboardData && e.clipboardData.files) || [])];
      if (!opts.anexos || !L.length || e.clipboardData.types.includes('text/plain')) return;
      e.preventDefault(); e.stopPropagation(); anexa(L);
    });

    // ---------- anexos ----------
    function anexa(L) {
      if (!opts.anexos || E.desativado || ocupado() || carregandoAnexos) return;
      for (const f of L) {
        if (anexos.length >= MAX_ANEXOS) { M.toast('⚠️ São até ' + MAX_ANEXOS + ' anexos por mensagem.'); break; }
        if (!f.size) { M.toast('⚠️ “' + f.name + '” está vazio ou é uma pasta. Escolha um arquivo.'); continue; }
        if (f.size > MAX_ANEXO) { M.toast('⚠️ “' + f.name + '” passa de 100 MB.'); continue; }
        const a = novoAnexo(f, chaveAnexos);
        anexos.push(a); sobe(a);
      }
      pintaAnexos(); pintaBotoes(); if (opts.aoTexto) opts.aoTexto();
    }
    const novoAnexo = (file, chave, id = crypto.randomUUID()) => ({ nome: file.name || 'imagem.png', file, size: file.size, type: file.type, prog: 0, estado: 'enviando', chave, id, url: /^image\/(png|jpeg|webp|gif)$/.test(file.type) ? URL.createObjectURL(file) : null });
    const registroAnexo = (a, erro = '') => ({ chave: a.chave, id: a.id, file: a.file, erro });
    function limpaRegistro(a) {
      if (a.id && a.chave && opts.rascunhoAnexo) opts.rascunhoAnexo.tirar(a.chave, a.id).catch(() => {});
    }
    async function sobe(a) {
      a.estado = 'enviando'; a.prog = 0; a.erro = '';
      a.controle = new AbortController();
      try {
        if (!a.guardado && a.chave && opts.rascunhoAnexo) {
          try { await opts.rascunhoAnexo.guardar(registroAnexo(a)); a.guardado = true; }
          catch (_) { M.toast('O navegador não conseguiu guardar a cópia temporária do anexo. Mantenha a aba aberta até o envio terminar.'); }
        }
        if (a.controle.signal.aborted) return limpaRegistro(a);
        const r = await opts.enviarAnexo(a.file, (p) => { a.prog = Math.max(0, Math.min(1, p || 0)); if (a.barra) a.barra.style.width = Math.round(a.prog * 100) + '%'; }, a.controle.signal);
        if (!r || typeof r.id !== 'string') throw new Error('O arquivo não foi guardado. Tente de novo.');
        a.meta = { id: r.id, name: r.name, size: r.size, type: r.type, ...(a.chave ? { rascunhoId: a.id } : {}) }; a.nome = r.name || a.nome; a.estado = 'ok';
      } catch (e) {
        a.estado = 'erro'; a.erro = (e && e.message) || 'Não deu para anexar.';
        if (a.guardado && !a.controle.signal.aborted) opts.rascunhoAnexo.guardar(registroAnexo(a, a.erro)).catch(() => {});
      }
      if (!vivo || a.controle.signal.aborted) return;
      if (!anexos.includes(a)) {
        if (a.meta && a.chave && opts.aoAnexoFora) {
          const L = porRascunho.get(a.chave) || [];
          porRascunho.delete(a.chave);
          const resto = L.filter((x) => x !== a);
          if (resto.length) porRascunho.set(a.chave, resto);
          opts.aoAnexoFora(a.chave, a.meta); limpaRegistro(a); larga(a);
        }
        return;
      }
      pintaAnexos(); pintaBotoes(); if (opts.aoTexto) opts.aoTexto();
      if (a.meta) limpaRegistro(a);
    }
    const larga = (a) => { a.controle?.abort(); if (a.url) URL.revokeObjectURL(a.url); };
    function tira(a) { if (ocupado()) return; const i = anexos.indexOf(a); if (i < 0) return; anexos.splice(i, 1); larga(a); limpaRegistro(a); pintaAnexos(); pintaBotoes(); if (opts.aoTexto) opts.aoTexto(); const b = chips.querySelectorAll('.cx-tira')[Math.min(i, anexos.length - 1)]; (b || campo).focus(); }
    function pintaAnexos() {
      chips.hidden = !anexos.length;
      chips.replaceChildren(...anexos.map((a) => {
        a.barra = a.estado === 'enviando' ? h('i', { style: 'width:' + Math.round(a.prog * 100) + '%' }) : null;
        const mini = a.url ? h('img', { src: a.url, alt: '' }) : ic('arquivo');
        if (!a.url && a.meta && opts.miniatura && /^image\/(png|jpeg|webp|gif)$/.test(a.meta.type || '') && !a.pedi) { a.pedi = true; Promise.resolve(opts.miniatura(a.meta)).then((u) => { if (!u) return; if (vivo && anexos.includes(a)) { a.url = u; pintaAnexos(); } else URL.revokeObjectURL(u); }, () => {}); }
        return h('div', { class: 'cx-anexo ' + a.estado, role: 'listitem', title: a.erro || a.nome }, h('span', { class: 'cx-mini' }, mini),
          h('span', { class: 'cx-an-t' }, h('b', null, a.nome), h('small', { role: a.estado === 'erro' ? 'alert' : null }, a.estado === 'enviando' ? 'Enviando…' : a.estado === 'erro' ? a.erro : tam(a.size))),
          a.estado === 'erro' && a.file ? h('button', { type: 'button', class: 'cx-mb', title: 'Tentar de novo', 'aria-label': 'Tentar de novo: ' + a.nome, onclick: () => { sobe(a); pintaAnexos(); pintaBotoes(); } }, ic('denovo')) : null,
          h('button', { type: 'button', class: 'cx-mb cx-tira', title: 'Tirar anexo', 'aria-label': 'Tirar anexo ' + a.nome, onclick: () => tira(a) }, ic('fechar')),
          a.barra ? h('span', { class: 'cx-prog', 'aria-hidden': 'true' }, a.barra) : null);
      }));
    }
    arquivo.addEventListener('change', () => { anexa([...arquivo.files]); arquivo.value = ''; campo.focus(); });
    // arrastar: com a caixa na tela, a janela inteira anexa aqui (sem isto o arquivo viraria um item da Biblioteca)
    let fundo2 = 0;
    const meu = (e) => opts.anexos && !E.desativado && el.isConnected && el.offsetParent && !M.modalOpen() && !document.querySelector('dialog[open]') && e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
    const arrasta = {
      dragenter: (e) => { if (!meu(e)) return; e.preventDefault(); e.stopPropagation(); fundo2++; soltar.hidden = false; },
      dragover: (e) => { if (!meu(e)) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; },
      dragleave: (e) => { if (!meu(e)) return; e.stopPropagation(); if (--fundo2 <= 0) { fundo2 = 0; soltar.hidden = true; } },
      drop: (e) => { if (!meu(e)) return; e.preventDefault(); e.stopPropagation(); fundo2 = 0; soltar.hidden = true; anexa([...e.dataTransfer.files]); campo.focus(); },
    };
    for (const k of Object.keys(arrasta)) window.addEventListener(k, arrasta[k], true);

    // ---------- microfone ----------
    function ditar() {
      if (ditado && ditado.ativo) { ditado.parar(true); return; }
      if (!M.ditar) return;
      ditado = M.ditar(campo, { aoEstado: (st, n) => { ditando = st === 'parado' ? '' : st; nivelMic = n || 0; if (vivo) pintaMic(); } });
    }
    let seloMic = '';
    function pintaMic() {
      bMic.style.setProperty('--n', nivelMic.toFixed(2));
      const selo = ditando;
      if (selo === seloMic) return;
      seloMic = selo;
      const grava = ditando === 'gravando' || ditando === 'pedindo', espera = ditando === 'transcrevendo';
      bMic.classList.toggle('on', grava); bMic.classList.toggle('espera', espera);
      bMic.setAttribute('aria-pressed', String(grava));
      bMic.setAttribute('aria-label', grava ? 'Parar e usar o que falei' : espera ? 'Transcrevendo…' : 'Ditar a mensagem');
      bMic.title = grava ? 'Parar e usar o que falei' : espera ? 'Transcrevendo…' : 'Falar em vez de digitar';
      bMic.replaceChildren(ic(grava ? 'parar' : 'mic'));
    }

    // ---------- enviar ----------
    const modoParar = () => E.rodando && !campo.value.trim() && !anexos.length && !!opts.aoParar;
    const subindo = () => !!carregandoAnexos || anexos.some((a) => a.estado === 'enviando');
    const ocupado = () => E.ocupado || enviando;
    function pintaBotoes() {
      const p = modoParar(), vazioT = !campo.value.trim();
      const motivo = E.bloqueado || E.desativado ? E.motivo || 'Não dá para enviar agora' : ocupado() ? 'Enviando…' : subindo() ? 'Espere os anexos terminarem de subir' : vazioT ? 'Escreva a mensagem' : '';
      bEnviar.disabled = p ? false : !!motivo;
      bEnviar.classList.toggle('parar', p);
      const rot = p ? 'Parar' : opts.rotuloEnviar || 'Enviar';
      if (bEnviar.dataset.k !== rot + p) { bEnviar.dataset.k = rot + p; bEnviar.replaceChildren(ic(p ? 'parar' : 'subir'), h('span', { class: 'cx-oculto' }, rot)); }
      bEnviar.title = p ? 'Parar a resposta' : motivo || rot + ' (Enter). Shift + Enter pula linha';
      campo.disabled = E.desativado; bAnexo.disabled = E.desativado; pilula.disabled = E.desativado || (ocupado() && !menu);
      campo.readOnly = ocupado(); bAnexo.disabled ||= ocupado() || !!carregandoAnexos;
      bAnexo.hidden = !opts.anexos;
      bMic.hidden = !M.ditar || (M.ditarPode ? !M.ditarPode() : !window.isSecureContext); bMic.disabled = E.desativado || ocupado();
      bVoz.hidden = !opts.vozVivo || !M.vozVivo || !opts.aoVozVivo || !window.isSecureContext; bVoz.disabled = E.desativado || E.bloqueado || ocupado() || !esc;
    }
    async function enviar() {
      const texto = campo.value;
      if (ocupado() || E.desativado) return;
      if (E.bloqueado) { if (E.motivo) M.toast(E.motivo); return; }
      if (!texto.trim()) { if (anexos.length) M.toast('Escreva o que a IA deve fazer com o anexo.'); return; }
      if (new TextEncoder().encode(texto).length > 128 * 1024) return M.toast('A mensagem é grande demais (limite de 128 KB).');
      if (subindo()) return M.toast('Espere os anexos terminarem de subir.');
      if (anexos.some((a) => a.estado === 'erro')) return M.toast('⚠️ Um anexo não subiu. Tente de novo ou tire-o antes de enviar.');
      const P = partes(texto), fora = P.find((p) => p.alvo.pronto === false);
      if (fora) return avisaFora(fora.alvo);
      const mudo = P.find((p) => !p.texto.trim());
      if (mudo) return M.toast('Escreva o que ' + mudo.alvo.nome + ' deve fazer depois da marcação.');
      if (!esc && !P.length) return conectar(null);
      if (!P.length) { const pf = perfil(esc.profileId); if (!pf || !pronto(pf.status)) return avisaFora({ nome: pf ? pf.providerLabel : 'Essa IA', profileId: esc.profileId }); }
      const chave = chaveAnexos;
      enviando = true; pintaBotoes();
      if (esc && nova && perfil(esc.profileId)) await espera(perfil(esc.profileId));
      if (!vivo || campo.value !== texto || chave !== chaveAnexos) { enviando = false; pintaBotoes(); return; }
      const meus = [...anexos], pedido = { texto, escolha: copia(), alvos: alvos(texto), marcado: P.length > 0, anexos: meus.map((a) => a.meta), levarConversa: levar };
      let ok = false;
      try { ok = await opts.aoEnviar(pedido); } catch (e) { M.toast('⚠️ ' + ((e && e.message) || 'Não deu para enviar.')); } finally { enviando = false; }
      if (!vivo) return;
      if (ok === true) {
        if (campo.value === texto) campo.value = '';
        for (const a of meus) { const i = anexos.findIndex((x) => x === a || (x.meta && x.meta.id === a.meta?.id)); if (i >= 0) { larga(anexos[i]); anexos.splice(i, 1); } larga(a); }
        levar = true; negado = -1;
        pintaAnexos();
        if (opts.aoTexto) opts.aoTexto();
      }
      refaz();
    }

    // ---------- pílula ----------
    function pinta() {
      if (!esc && perfis().length) inicial();
      const pf = esc && perfil(esc.profileId), o = esc && cat(esc.profileId), m = esc && modelo(o, esc.modelId);
      const modo = esc && o && (o.modes || []).find((x) => x.id === esc.modeId);
      const herdado = pf && !nova && esc.modeId == null ? modoHerdado(pf) : '';
      const selo = JSON.stringify([esc, pf && [pf.status, pf.providerLabel], m && m.label, modo && [modo.label, modo.wide], herdado, perfis().length]);
      if (pilula.dataset.k !== selo) {
        pilula.dataset.k = selo;
        if (!esc) pilula.replaceChildren(ic('tomada'), h('b', null, 'Conectar uma IA'));
        else {
          const ef = esforcoVisto(esc, m), semNome = esc.modelId == null && !(m && m.label), nome = semNome ? (pf ? pf.providerLabel : 'IA') : nomeModelo(o, esc.modelId);
          const fora = !pf || !pronto(pf.status);
          pilula.replaceChildren(logo(esc.provider, 18), h('b', null, nome), fora ? h('span', { class: 'cx-fora' }, 'não conectada') : ef ? h('span', null, nivel(ef)) : '', esc.ultracode ? h('span', { class: 'cx-tag' }, 'Ultracode') : '', esc.speed === 'fast' ? ic('raio') : '', modo && modo.wide ? ic('escudo') : '', herdado && !fora ? h('span', { class: 'cx-config' }, herdado) : '');
          pilula.title = [pf ? pf.providerLabel : '', nome, ef ? 'esforço ' + nivel(ef).toLowerCase() : '', esc.speed === 'fast' ? 'rápido' : '', modo || herdado ? 'permissão: ' + (modo?.label || herdado) : ''].filter(Boolean).join(' · ');
          pilula.setAttribute('aria-label', 'Modelo, esforço e permissão: ' + pilula.title);
        }
      }
      pintaFaixa(); pintaTras(); pintaBotoes();
    }

    // ---------- menu ----------
    let permissaoAberta = false, focoMenu = null;
    let menu = null, fundo = null, vista = '', busca = null, trilho = null, col = null, aj = null, linhas = [], atalhos = [];
    const favoritos = () => { const L = ler(FAV); return Array.isArray(L) ? L.filter((x) => x && typeof x.p === 'string') : []; };
    function favoritar(pid, mid) { const L = favoritos(), n = L.filter((x) => !(x.p === pid && (x.m || null) === mid)); if (n.length === L.length) n.push({ p: pid, m: mid }); gravar(FAV, n.slice(-60)); }
    const ferramentas = () => { const L = []; for (const p of perfis()) { let f = L.find((x) => x.provider === p.provider); if (!f) L.push(f = { provider: p.provider, label: p.providerLabel, perfis: [] }); f.perfis.push(p); } return L; };
    function abreMenu() {
      const L = perfis();
      if (!L.length) return conectar(null);
      focoMenu = document.activeElement;
      for (const p of L) if (!cat(p.id)) carrega(p);
      vista = esc ? esc.profileId : (L.find((p) => pronto(p.status)) || L[0]).id;
      busca = h('input', { type: 'search', class: 'cx-busca', placeholder: 'Buscar modelo', 'aria-label': 'Buscar modelo', autocomplete: 'off', spellcheck: 'false', oninput: () => { pintaModelos(); }, onkeydown: teclaBusca });
      trilho = h('div', { class: 'cx-trilho', role: 'tablist', 'aria-label': 'IAs instaladas', 'aria-orientation': 'vertical' });
      col = h('div', { class: 'cx-lista', id: id + 'l', role: 'tabpanel', 'aria-label': 'Modelos', onkeydown: teclaLista });
      aj = h('div', { class: 'cx-ajustes' });
      fundo = h('div', { class: 'cx-fundo', onmousedown: () => fechaMenu(true) });
      menu = h('div', { class: 'cx-menu', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Modelo, esforço e permissão', tabindex: '-1', onkeydown: teclaMenu },
        h('div', { class: 'cx-alca' }, h('b', null, 'Modelo e ajustes'), h('button', { type: 'button', class: 'cx-mb', 'aria-label': 'Fechar', onclick: () => fechaMenu(true) }, ic('fechar'))),
        trilho, h('div', { class: 'cx-modelos' }, h('label', { class: 'cx-busca-l' }, ic('buscar'), busca), col), aj);
      document.body.append(fundo, menu);
      pilula.setAttribute('aria-expanded', 'true');
      window.addEventListener('resize', posiciona);
      window.visualViewport?.addEventListener('resize', posiciona);
      window.visualViewport?.addEventListener('scroll', posiciona);
      pintaMenu(); posiciona();
      const on = col.querySelector('[aria-current="true"]'); if (on) on.scrollIntoView({ block: 'nearest' });
      focaNoMenu();
      fechaLista();
    }
    // no celular o teclado não deve subir sozinho por causa da busca
    const focaNoMenu = () => { if (!menu) return; (matchMedia('(max-width: 700px)').matches || matchMedia('(pointer: coarse)').matches ? menu : busca).focus({ preventScroll: true }); };
    function fechaMenu(foco) {
      if (!menu) return;
      fimArraste?.(); permissaoAberta = false;
      menu.remove(); fundo.remove(); menu = fundo = null; linhas = []; atalhos = [];
      window.removeEventListener('resize', posiciona);
      window.visualViewport?.removeEventListener('resize', posiciona);
      window.visualViewport?.removeEventListener('scroll', posiciona);
      pilula.setAttribute('aria-expanded', 'false');
      pintaBotoes();
      if (foco && pilula.isConnected) (focoMenu === campo && !campo.disabled ? campo : pilula).focus({ preventScroll: true });
      focoMenu = null;
    }
    function posiciona() {
      if (!menu) return;
      if (!pilula.isConnected || !pilula.offsetParent) return fechaMenu();
      const v = window.visualViewport, x = v?.offsetLeft || 0, y = v?.offsetTop || 0;
      const w = v?.width || innerWidth, h = v?.height || innerHeight;
      menu.classList.toggle('cx-estreito', w <= 700);
      fundo.classList.toggle('cx-estreito', w <= 700);
      if (w <= 700) {
        menu.style.cssText = 'left:' + x + 'px;width:' + w + 'px;right:auto;bottom:' + (innerHeight - y - h) + 'px;height:' + Math.min(h * .86, 720) + 'px';
        return;
      }
      const r = pilula.getBoundingClientRect(), b = caixa.getBoundingClientRect(), larg = Math.min(760, w - 16);
      const cima = r.top - y - 16, baixo = y + h - r.bottom - 16, sobe = cima >= 300 || cima >= baixo;
      const alt = Math.min(520, Math.max(0, sobe ? cima : baixo));
      const esq = Math.max(x + 8, Math.min(b.right - larg, x + w - larg - 8));
      const top = alt < 180 ? y + 8 : sobe ? r.top - alt - 8 : r.bottom + 8;
      menu.style.cssText = 'left:' + Math.round(esq) + 'px;width:' + larg + 'px;height:' + Math.round(alt < 180 ? Math.min(520, h - 16) : alt) + 'px;top:' + Math.round(top) + 'px';
    }
    function teclaMenu(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return permissaoAberta ? fecharPermissao() : fechaMenu(true); }
      if ((e.ctrlKey || e.metaKey) && /^[1-9]$/.test(e.key)) { const f = atalhos[e.key - 1]; e.preventDefault(); e.stopPropagation(); if (f && !f.disabled) { f.click(); fechaMenu(true); } return; }
      if (e.key === 'Tab') {
        const L = [...menu.querySelectorAll('button,input,[tabindex="0"]')].filter((x) => !x.disabled && x.tabIndex >= 0 && x.offsetParent);
        const a = document.activeElement, p = L[0], u = L[L.length - 1];
        if (!p) return;
        if (!L.includes(a) ? true : e.shiftKey ? a === p : a === u) { e.preventDefault(); (e.shiftKey ? u : p).focus(); }
      }
      e.stopPropagation(); // os atalhos do app (N, V, /…) não valem dentro do menu
    }
    function teclaBusca(e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); const b = linhas.find((x) => x.tabIndex === 0) || linhas[0]; if (b) b.focus(); }
      else if (e.key === 'Enter') { e.preventDefault(); const b = (busca.value.trim() ? null : linhas.find((x) => x.getAttribute('aria-current') === 'true')) || linhas.find((x) => !x.disabled); if (b) { b.click(); fechaMenu(true); } }
    }
    function teclaLista(e) {
      const a = document.activeElement, est = a.classList.contains('cx-fav'), b = est ? a.parentNode.querySelector('.cx-mod') : a, i = linhas.indexOf(b);
      if (i < 0) return;
      const vai = (x) => { if (!x) return; e.preventDefault(); linhas.forEach((y) => { y.tabIndex = y === x ? 0 : -1; }); x.focus(); };
      if (e.key === 'ArrowDown') vai(linhas[Math.min(linhas.length - 1, i + 1)]);
      else if (e.key === 'ArrowUp') { if (i === 0) { e.preventDefault(); busca.focus(); } else vai(linhas[i - 1]); }
      else if (e.key === 'Home') vai(linhas[0]);
      else if (e.key === 'End') vai(linhas[linhas.length - 1]);
      else if (e.key === 'ArrowRight' && !est) { e.preventDefault(); b.parentNode.querySelector('.cx-fav').focus(); }
      else if (e.key === 'ArrowLeft' && est) { e.preventDefault(); b.focus(); }
    }
    function pintaMenu() { if (!menu) return; pintaTrilho(); pintaModelos(); pintaAjustes(); posiciona(); }
    function pintaTrilho() {
      const foco = trilho.contains(document.activeElement) ? document.activeElement.dataset.v : null, F = ferramentas();
      const aba = (v, on, rot, cls, ...f) => h('button', { type: 'button', role: 'tab', class: 'cx-ia ' + (cls || '') + (on ? ' on' : ''), 'aria-selected': String(on), tabindex: on ? '0' : '-1', 'data-v': v, title: rot, 'aria-label': rot, 'aria-controls': id + 'l', onclick: () => { vista = v; busca.value = ''; pintaMenu(); col.scrollTop = 0; } }, ...f);
      const atual = perfil(vista), itens = [aba('fav', vista === 'fav', 'Favoritos', 'cx-ia-fav', ic('estrela'))];
      for (const f of F) {
        const on = !!atual && atual.provider === f.provider, algum = f.perfis.some((p) => pronto(p.status));
        const v = on ? vista : (f.perfis.find((p) => esc && p.id === esc.profileId) || f.perfis.find((p) => pronto(p.status)) || f.perfis[0]).id;
        itens.push(aba(v, on, f.label + (algum ? '' : ' (não conectada)'), (esc && esc.provider === f.provider ? 'usa ' : '') + (algum ? '' : 'fora'), logo(f.provider, 24), h('span', { class: 'cx-ia-n' }, f.label), algum ? null : h('span', { class: 'cx-ponto', 'aria-hidden': 'true' }, '!')));
      }
      // as que ainda não foram ligadas ao MyLoot também aparecem, e levam às contas
      for (const [p, label] of [['codex', 'Codex'], ['claude', 'Claude Code'], ['antigravity', 'Antigravity']]) {
        if (!F.some((f) => f.provider === p)) itens.push(h('button', { type: 'button', class: 'cx-ia fora', 'data-v': 'ligar-' + p, title: label + ' (conectar)', 'aria-label': 'Conectar ' + label, tabindex: '0', onclick: () => conectar(null) }, logo(p, 24), h('span', { class: 'cx-ia-n' }, label), h('span', { class: 'cx-ponto', 'aria-hidden': 'true' }, '+')));
      }
      trilho.replaceChildren(...itens, h('span', { class: 'cx-vao' }), h('button', { type: 'button', class: 'cx-ia', title: 'Contas e ferramentas', 'aria-label': 'Contas e ferramentas', 'data-v': 'contas', tabindex: '0', onclick: () => conectar(null) }, ic('tomada'), h('span', { class: 'cx-ia-n' }, 'Contas')));
      trilho.onkeydown = (e) => {
        const L = [...trilho.querySelectorAll('[role=tab]')], i = L.indexOf(document.activeElement), d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
        if (i < 0 || !d) return;
        e.preventDefault(); const x = L[(i + d + L.length) % L.length]; x.focus(); x.click();
      };
      if (foco != null) { const b = trilho.querySelector('[data-v="' + CSS.escape(foco) + '"]'); if (b) b.focus(); }
    }
    let travou = '';
    const travado = () => (opts.travado && opts.travado()) || '';
    function pintaModelos() {
      const tinha = col.contains(document.activeElement) ? [document.activeElement.dataset.p, document.activeElement.dataset.m, document.activeElement.classList.contains('cx-fav')] : null;
      const y = col.scrollTop, q = simples(busca.value.trim()), out = [], favs = favoritos(), salvos = new Map();
      linhas = []; atalhos = [];
      const trava = travado();
      const linha = (pf, m, sub) => {
        const atual = !!esc && esc.profileId === pf.id;
        if (!salvos.has(pf.id)) salvos.set(pf.id, !atual && opts.salvaDe ? opts.salvaDe(pf.id) : null);
        const salva = salvos.get(pf.id);
        const on = atual && (esc.modelId || null) === m.id, guardado = !!salva && (salva.modelId || null) === m.id, n = linhas.length;
        const b = h('button', { type: 'button', class: 'cx-mod', 'aria-current': on ? 'true' : null, 'data-p': pf.id, 'data-m': m.id || '', tabindex: '-1', title: m.description || null, 'aria-keyshortcuts': n < 9 ? 'Control+' + (n + 1) : null,
          disabled: !!trava && (atual ? !nova && !on : !!salva && !guardado), onclick: () => escolherModelo(pf, m.id) },
        logo(pf.provider, 18), h('span', { class: 'cx-mod-n' }, h('b', null, m.nome), sub || m.sub ? h('small', null, sub || m.sub) : null), on ? ic('certo') : guardado ? h('small', { class: 'cx-nesta' }, 'nesta conversa') : null, n < 9 ? h('kbd', { 'aria-hidden': 'true' }, 'Ctrl+' + (n + 1)) : null);
        linhas.push(b); if (n < 9) atalhos.push(b);
        const fav = favs.some((x) => x.p === pf.id && (x.m || null) === m.id);
        return h('div', { class: 'cx-linha' + (on ? ' on' : '') }, b, h('button', { type: 'button', class: 'cx-fav' + (fav ? ' on' : ''), 'aria-pressed': String(fav), tabindex: '-1', 'data-p': pf.id, 'data-m': m.id || '', title: fav ? 'Tirar dos favoritos' : 'Favoritar', 'aria-label': (fav ? 'Tirar dos favoritos: ' : 'Favoritar: ') + m.nome, onclick: () => { favoritar(pf.id, m.id); pintaModelos(); } }, ic('estrela')));
      };
      const bate = (m) => !q || simples([m.nome, m.sub, m.id].join(' ')).includes(q);
      const modelosDe = (o) => [{ id: null, nome: 'Modelo padrão da ferramenta', sub: (o && o.inherited && o.inherited.label) || '' }].concat(((o && o.models) || []).map((m) => ({ id: m.id, nome: m.label || m.id, sub: '', description: m.description, rec: !!m.recommended })));
      if (vista === 'fav') {
        const todos = [];
        for (const pf of perfis()) if (pronto(pf.status)) for (const m of modelosDe(cat(pf.id))) if (q ? bate(m) : favs.some((x) => x.p === pf.id && (x.m || null) === m.id)) todos.push([pf, m]);
        if (todos.length) out.push(...todos.map(([pf, m]) => linha(pf, m, m.sub || pf.providerLabel)));
        else out.push(h('p', { class: 'cx-nada' }, q ? 'Nenhum modelo com esse nome.' : 'Toque na estrela de um modelo para ele aparecer aqui.'));
      } else {
        const pf = perfil(vista);
        if (!pf) out.push(h('p', { class: 'cx-nada' }, 'Esta conta não está mais disponível.'));
        else {
          const irmas = perfis().filter((p) => p.provider === pf.provider);
          if (irmas.length > 1) out.push(h('div', { class: 'cx-contas', role: 'group', 'aria-label': 'Conta de ' + pf.providerLabel }, irmas.map((p) => h('button', { type: 'button', class: p.id === pf.id ? 'on' : '', 'aria-pressed': String(p.id === pf.id), title: p.label, onclick: () => { vista = p.id; carrega(p); pintaMenu(); } }, p.label, pronto(p.status) ? null : h('span', { class: 'cx-ponto', 'aria-hidden': 'true' }, '!')))));
          const c = cats.get(pf.id), o = c && c.o;
          if (!pronto(pf.status)) out.push(h('div', { class: 'cx-nada' }, h('p', null, pf.providerLabel + ' não está conectada. ' + (pf.issue || { login_required: 'Falta entrar na conta.', missing: 'Falta instalar a ferramenta.', broken: 'A instalação não respondeu.' }[pf.status] || '')), h('button', { type: 'button', class: 'btn sm', onclick: () => conectar(pf) }, 'Conectar')));
          else if (!o) out.push(h('p', { class: 'cx-nada', role: 'status' }, 'Carregando modelos…'));
          else {
            const L = modelosDe(o).filter(bate), rec = L.filter((m) => m.rec), resto = L.filter((m) => !m.rec);
            if (trava && esc && esc.profileId === pf.id && !nova) out.push(h('p', { class: 'cx-trava', role: 'status' }, trava));
            if (rec.length) out.push(h('div', { class: 'cx-grupo' }, 'Recomendados'), ...rec.map((m) => linha(pf, m)));
            if (resto.length) { if (rec.length) out.push(h('div', { class: 'cx-grupo' }, 'Outros modelos')); out.push(...resto.map((m) => linha(pf, m))); }
            if (!L.length) out.push(h('p', { class: 'cx-nada' }, 'Nenhum modelo com esse nome.'));
            if (o.status === 'sessionRequired') out.push(h('div', { class: 'cx-nada' }, h('p', null, pf.providerLabel + ' mostra os modelos e as permissões depois que a sessão abre.'), opts.aoConsultar ? h('button', { type: 'button', class: 'btn ghost sm', disabled: !!trava || ocupado(), onclick: () => { if (!esc || esc.profileId !== pf.id) escolherModelo(pf, (opts.salvaDe && (opts.salvaDe(pf.id) || {}).modelId) || null); fechaMenu(); opts.aoConsultar(pf); } }, 'Consultar opções') : null));
            else if (o.status === 'unavailable') out.push(h('div', { class: 'cx-nada' }, h('p', null, 'Não consegui ler os modelos desta ferramenta.'), h('button', { type: 'button', class: 'btn ghost sm', onclick: () => carrega(pf, true) }, 'Tentar de novo')));
          }
        }
      }
      col.replaceChildren(...out); col.scrollTop = y;
      const roda = linhas.find((b) => b.getAttribute('aria-current') === 'true') || linhas[0]; if (roda) roda.tabIndex = 0;
      if (tinha) { const s = (tinha[2] ? '.cx-fav' : '.cx-mod') + '[data-p="' + CSS.escape(tinha[0] || '') + '"][data-m="' + CSS.escape(tinha[1] || '') + '"]', b = tinha[0] && col.querySelector(s); (b && !b.disabled ? b : busca).focus({ preventScroll: true }); }
    }
    function barraEsforco(L, atual, trava) {
      const i = Math.max(0, L.indexOf(atual)), ult = L.length - 1, texto = L.includes(atual) ? nivel(atual) : 'não definido';
      const vai = (k) => { k = Math.max(0, Math.min(ult, k)); if (L[k] !== esc.effort) ajusta({ effort: L[k] }); };
      const curto = L.length > 7;
      const b = h('div', { class: 'cx-barra', role: 'slider', tabindex: trava ? '-1' : '0', 'data-f': 'esforco', 'aria-label': 'Esforço', 'aria-valuemin': '0', 'aria-valuemax': String(ult), 'aria-valuenow': String(i), 'aria-valuetext': texto, 'aria-disabled': trava ? 'true' : null, style: '--n:' + L.length + ';--i:' + i,
        onkeydown: (e) => { if (trava) return; const k = { ArrowRight: i + 1, ArrowUp: i + 1, PageUp: i + 1, ArrowLeft: i - 1, ArrowDown: i - 1, PageDown: i - 1, Home: 0, End: ult }[e.key]; if (k == null) return; e.preventDefault(); vai(k); } },
      h('span', { class: 'cx-trilha' }, h('i')), L.map((n, k) => h('span', { class: 'cx-nivel' + (k <= i ? ' ate' : '') + (k === i ? ' on' : ''), title: nivel(n) }, h('i'), h('small', { class: curto && k !== 0 && k !== ult && k !== i ? 'cx-oculto' : '' }, nivel(n)))));
      if (!trava) {
        const doPonto = (e) => { const r = b.getBoundingClientRect(); return Math.round(((e.clientX - r.left) / r.width) * L.length - 0.5); };
        b.addEventListener('pointerdown', (e) => {
          if (e.button) return;
          e.preventDefault(); b.focus({ preventScroll: true });
          const mv = (ev) => { if (L[Math.max(0, Math.min(ult, doPonto(ev)))] !== esc.effort) vai(doPonto(ev)); };
          const fim = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', fim); window.removeEventListener('pointercancel', fim); fimArraste = null; };
          fimArraste?.(); fimArraste = fim;
          vai(doPonto(e));
          // cada mudança redesenha a barra: o arraste segue na janela e mede a barra nova, que fica no mesmo lugar
          window.addEventListener('pointermove', mv); window.addEventListener('pointerup', fim); window.addEventListener('pointercancel', fim);
        });
      }
      return b;
    }
    const focaModo = () => (aj.querySelector('.cx-modo.on:not(:disabled)') || aj.querySelector('.cx-permissao-voltar'))?.focus({ preventScroll: true });
    function fecharPermissao() {
      if (!permissaoAberta) return;
      permissaoAberta = false;
      pintaAjustes();
      aj.querySelector('.cx-permissao')?.focus({ preventScroll: true });
    }
    function pintaAjustes() {
      const foco = aj.contains(document.activeElement) ? document.activeElement.dataset.f : null, y = aj.scrollTop;
      const pf = esc && perfil(esc.profileId), o = esc && cat(esc.profileId);
      if (!esc || !pf || !pronto(pf.status) || !o) { aj.replaceChildren(h('p', { class: 'cx-nada' }, !esc || !pf || !pronto(pf && pf.status) ? 'Escolha um modelo para ver os ajustes.' : 'Carregando…')); return; }
      const m = modelo(o, esc.modelId), L = esforcos(m), ef = esforcoVisto(esc, m), trava = !nova && travado(), out = [];
      const tit = (t, d) => h('div', { class: 'cx-aj-t' }, h('b', null, t), d ? h('span', null, d) : null);
      const seg = (f, rot, itens, atual, fn) => h('div', { class: 'cx-seg', role: 'radiogroup', 'aria-label': rot }, itens.map(([v, t, icn]) => { const on = v === atual; return h('button', { type: 'button', role: 'radio', 'aria-checked': String(on), class: on ? 'on' : '', 'data-f': f + v, tabindex: on ? '0' : '-1', disabled: !!trava, onclick: () => fn(v), onkeydown: (e) => { if (/^Arrow/.test(e.key)) { e.preventDefault(); const x = itens.find((z) => z[0] !== v); fn(x[0]); const b = aj.querySelector('[data-f="' + f + x[0] + '"]'); if (b) b.focus(); } } }, icn ? ic(icn) : null, t); }));
      out.push(h('div', { class: 'cx-aj-m' }, logo(pf.provider, 16), h('b', null, esc.modelId == null && !(m && m.label) ? pf.providerLabel : nomeModelo(o, esc.modelId))));
      if (trava) out.push(h('p', { class: 'cx-trava', role: 'status' }, trava));
      if (L.length > 1) {
        out.push(tit('Esforço', ef ? nivel(ef) : 'não definido'), barraEsforco(L, ef, trava));
        const k = L.indexOf(ef);
        out.push(h('p', { class: 'cx-nota' }, k === L.length - 1 ? 'É o nível mais alto: demora mais e consome bem mais do seu limite.' : k > L.indexOf('medium') && k > 0 ? 'Níveis altos demoram mais e consomem mais do seu limite.' : 'Quanto mais alto, mais a IA pensa e mais consome do seu limite.'));
      } else if (o.status !== 'sessionRequired') out.push(tit('Esforço', L.length ? nivel(L[0]) : ''), L.length ? null : h('p', { class: 'cx-nota' }, 'Este modelo não tem ajuste de esforço.'));
      if (temRapido(m)) out.push(tit('Velocidade'), seg('vel', 'Velocidade', [['padrao', 'Padrão'], ['rapido', 'Rápido', 'raio']], esc.speed === 'fast' ? 'rapido' : 'padrao', (v) => ajusta({ speed: v === 'rapido' ? 'fast' : null })));
      if (m && m.ultracode) out.push(h('button', { type: 'button', class: 'cx-ultra', role: 'switch', 'aria-checked': String(!!esc.ultracode), 'data-f': 'ultra', disabled: !!trava, onclick: () => ajusta({ ultracode: !esc.ultracode }) }, h('span', null, h('b', null, 'Ultracode'), h('small', null, 'Divide o trabalho entre várias IAs. Consome bem mais.')), h('i', { 'aria-hidden': 'true' })));
      if (o.modes && o.modes.length) {
        const modos = [...o.modes];
        if (!nova || esc.modeId == null) modos.push({ id: null, label: modoHerdado(pf), hint: 'Usa a configuração da própria ferramenta.' });
        if (esc.modeId && !o.modes.some((x) => x.id === esc.modeId)) modos.push({ id: esc.modeId, label: esc.modeId });
        const atual = modos.find((x) => x.id === esc.modeId);
        if (!permissaoAberta) out.push(h('button', { type: 'button', class: 'cx-permissao', 'aria-expanded': 'false', 'data-f': 'permissao', disabled: !!trava,
          onclick: () => { permissaoAberta = true; pintaAjustes(); aj.scrollTop = 0; focaModo(); } },
        h('b', null, 'Permissão'), h('span', null, atual.label), ic('seta')));
        else out.splice(0, out.length, h('button', { type: 'button', class: 'cx-permissao cx-permissao-voltar', 'aria-expanded': 'true', 'aria-controls': id + 'p', onclick: fecharPermissao }, h('b', null, 'Permissão'), h('span', null, 'Voltar'), ic('seta')),
          h('div', { id: id + 'p', class: 'cx-modos', role: 'radiogroup', 'aria-label': 'Permissão' }, modos.map((x, i) => {
            const on = atual === x;
            return h('button', { type: 'button', role: 'radio', class: 'cx-modo' + (on ? ' on' : '') + (x.wide ? ' amplo' : ''), 'aria-checked': String(on), tabindex: on ? '0' : '-1', 'data-f': 'modo' + (x.id || ''), disabled: !!trava, onclick: () => { if (on) fecharPermissao(); else trocaModo(x.id ? x : null); },
              onkeydown: (e) => { const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const t = [...aj.querySelectorAll('.cx-modo')]; t[(i + d + t.length) % t.length].focus(); } },
            h('i', { 'aria-hidden': 'true' }), h('span', null, h('b', null, x.label), x.hint || x.wide ? h('small', null, x.hint || 'Faz tudo sem perguntar.') : null), x.wide ? ic('escudo') : null);
          })));
      }
      aj.replaceChildren(...out.filter(Boolean)); aj.scrollTop = y;
      if (foco != null) { const b = aj.querySelector('[data-f="' + CSS.escape(foco) + '"]'); if (b) b.focus({ preventScroll: true }); }
    }

    const ro = new ResizeObserver(() => { altura(); if (menu) posiciona(); });
    ro.observe(el);
    const api = {
      el, campo,
      escolha: copia,
      definirEscolha(e) { // sem aviso: é o que já estava salvo
        if (!e) { esc = null; inicial(); }
        else {
          nova = e.nova === true;
          esc = { profileId: e.profileId, provider: e.provider, modelId: e.modelId || null, effort: e.effort || null, modeId: e.modeId || null, speed: e.speed === 'fast' ? 'fast' : null, ultracode: e.ultracode === true, confirmedWide: e.confirmedWide === true };
          const pf = perfil(esc.profileId); if (pf) { if (nova) assenta(esc, cat(pf.id)); carrega(pf); }
        }
        pinta(); if (menu) pintaMenu();
      },
      escolhaPronta,
      restaurarEscolha(pf, g) {
        const e = escolhaNova(pf);
        if (g) {
          e.modelId = typeof g.modelId === 'string' ? g.modelId : null;
          e.effort = typeof g.effort === 'string' ? g.effort : null;
          e.speed = g.speed === 'fast' ? 'fast' : null;
          e.ultracode = g.ultracode === true;
        }
        const modoSeguro = (o) => o?.modes?.find((m) => !m.wide && m.id === g?.modeId)?.id;
        e.modeId = modoSeguro(cat(pf.id)) || null;
        nova = true; esc = assenta(e, cat(pf.id));
        carrega(pf)?.then(() => {
          if (!vivo || esc !== e) return;
          const modo = modoSeguro(cat(pf.id));
          if (modo) { e.modeId = modo; pinta(); if (menu) pintaAjustes(); }
        });
        pinta();
        return copia();
      },
      ehNova: () => nova,
      texto: () => campo.value,
      definirTexto(t) { ultimaAnalise = null; campo.value = t || ''; fechaLista(); refaz(); },
      anexos: () => anexos.filter((a) => a.meta).map((a) => Object.assign({}, a.meta)),
      definirAnexos(L, chave = null) {
        const pendentes = anexos.filter((a) => !a.meta);
        if (chaveAnexos && pendentes.length) porRascunho.set(chaveAnexos, pendentes);
        for (const a of anexos) if (a.meta || !chaveAnexos) larga(a);
        chaveAnexos = chave;
        const doRascunho = porRascunho.get(chave) || [];
        porRascunho.delete(chave);
        const salvos = (Array.isArray(L) ? L : []).filter((a) => a && typeof a.id === 'string').slice(0, MAX_ANEXOS).map((a) => ({ nome: String(a.name || 'arquivo'), size: Number(a.size) || 0, type: a.type, estado: 'ok', meta: { id: a.id, name: a.name, size: a.size, type: a.type, ...(a.rascunhoId ? { rascunhoId: a.rascunhoId } : {}) } }));
        anexos = salvos.concat(doRascunho);
        const consulta = carregandoAnexos = chave && opts.rascunhoAnexo ? opts.rascunhoAnexo.listar(chave) : null;
        pintaAnexos(); pintaBotoes();
        if (!consulta) return;
        consulta.then((registros) => {
          if (!vivo || carregandoAnexos !== consulta) return;
          const vistos = new Set(anexos.map((a) => a.id || a.meta?.rascunhoId));
          for (const r of registros) {
            if (!r.file || vistos.has(r.id)) continue;
            const a = novoAnexo(r.file, chave, r.id);
            a.guardado = true; anexos.push(a);
            if (r.erro) { a.estado = 'erro'; a.erro = r.erro; } else sobe(a);
          }
          pintaAnexos();
        }).catch(() => {}).finally(() => { if (carregandoAnexos === consulta) { carregandoAnexos = null; if (vivo) pintaBotoes(); } });
      },
      anexosPendentes: () => anexos.some((a) => !a.meta),
      levar: () => levar,
      definirLevar(v) { levar = v; pintaFaixa(); },
      alvos, partes, enviar,
      estado(x) {
        const antes = JSON.stringify(E) + travou;
        for (const k of Object.keys(E)) if (x && k in x) E[k] = k === 'motivo' ? String(x[k] || '') : !!x[k];
        travou = travado();
        pintaBotoes();
        if (menu && (E.desativado || ocupado())) fechaMenu();
        else if (menu && antes !== JSON.stringify(E) + travou) pintaMenu();
      },
      atualizar() { // relê perfis e catálogos
        ultimaAnalise = null;
        if (esc) { const pf = perfil(esc.profileId); if (pf) carrega(pf, true); }
        if (menu) for (const p of perfis()) if (!esc || p.id !== esc.profileId) carrega(p, true);
        seloFaixa = ''; pilula.dataset.k = ''; pinta(); altura(); pintaMic(); if (menu) pintaMenu();
      },
      focar() { campo.focus(); },
      fecharMenu: fechaMenu,
      pararDitado(usar) { if (ditado && ditado.ativo) ditado.parar(!!usar); },
      destruir() { vivo = false; fechaMenu(); ro.disconnect(); if (ditado && ditado.ativo) ditado.parar(false); for (const k of Object.keys(arrasta)) window.removeEventListener(k, arrasta[k], true); anexos.forEach(larga); for (const L of porRascunho.values()) L.forEach(larga); porRascunho.clear(); anexos = []; el.remove(); },
    };
    pinta();
    return api;
  };
})();
