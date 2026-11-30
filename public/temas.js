(() => {
  'use strict';

  const lista = Object.freeze([
    ['loot', 'Loot', '#ff7e00', '#ff7e00', '#8b5cf6'],
    ['lagoa', 'Lagoa', '#38bdf8', '#1378bd', '#8b5cf6'],
    ['mata', 'Mata', '#50d18a', '#258151', '#0e91bb'],
    ['ametista', 'Ametista', '#b49aff', '#7545cc', '#3177d5'],
    ['pitanga', 'Pitanga', '#ff83ab', '#c63769', '#8b5cf6'],
    ['brasa', 'Brasa', '#ee896b', '#b44c31', '#a16b37'],
    ['ouro', 'Ouro', '#f9c64d', '#f1b51f', '#5d74bb'],
    ['grafite', 'Grafite', '#a9b0bd', '#616b7c', '#7567a6'],
  ].map(([id, nome, escuro, claro, segunda]) => Object.freeze({ id, nome, escuro, claro, segunda })));
  const padrao = lista[0];
  const limite = 12;
  const corValida = (cor) => typeof cor === 'string' && /^#[0-9a-f]{6}$/i.test(cor);
  const idValido = (id) => typeof id === 'string' && /^[a-z0-9_-]{1,80}$/i.test(id);
  const nomeValido = (nome) => typeof nome === 'string' && nome.trim().length > 0;
  const nivel = (v) => Number.isInteger(v) && v >= 80 && v <= 140 ? v : 100;
  const fontes = new Map([
    ['padrao', ['Padrão', '']],
    ['sistema', ['Sistema', 'system-ui, sans-serif']],
    ['leitura', ['Leitura', 'Georgia, "Times New Roman", serif']],
    ['mono', ['Monoespaçada', '"JBMono", Consolas, monospace']],
  ]);
  const fonte = (v) => fontes.has(v) ? v : 'padrao';
  const registros = (s) => Array.isArray(s.temasProprios) ? s.temasProprios : [];
  const proprios = (s) => validos(s).slice(0, limite);
  function validos(s) {
    const vistos = new Set(lista.map((t) => t.id));
    const temas = [];
    for (const t of registros(s)) {
      if (!t || !idValido(t.id) || vistos.has(t.id) || !nomeValido(t.nome) ||
          !corValida(t.claro) || !corValida(t.escuro)) continue;
      vistos.add(t.id);
      temas.push({ id: t.id, nome: t.nome.trim().slice(0, 40), claro: t.claro, escuro: t.escuro });
    }
    return temas;
  }
  const todos = (s) => [...lista, ...proprios(s)];
  const chave = (modo) => modo === 'light' ? 'corClaro' : 'corEscuro';
  const atual = (modo = globalThis.document?.documentElement.dataset.theme, s = globalThis.M?.db?.settings || {}) =>
    todos(s).find((t) => t.id === s[chave(modo)]) || padrao;

  const limite01 = (x) => Math.max(0, Math.min(1, x));
  const linear = (v) => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  const srgb = (v) => v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055;
  const canais = (hex) => [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255));
  const luminancia = (hex) => {
    const [r, g, b] = canais(hex);
    return .2126 * r + .7152 * g + .0722 * b;
  };
  function contraste(a, b) {
    const l = luminancia(a), r = luminancia(b);
    return (Math.max(l, r) + .05) / (Math.min(l, r) + .05);
  }

  // Conversão em sRGB linear. Reduz o croma quando a cor sai do gamut da tela.
  function deHex(hex) {
    const [r, g, b] = canais(hex);
    const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
    const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
    const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
    const a = 1.9779984951 * l - 2.4285922050 * m + .4505937099 * s;
    const v = .0259040371 * l + .7827717662 * m - .8086757660 * s;
    return { l: .2104542553 * l + .7936177850 * m - .0040720468 * s, c: Math.hypot(a, v), h: Math.atan2(v, a) };
  }
  function oklch(l, c, h) {
    l = limite01(l);
    let rgb;
    for (let i = 0; i < 24; i++, c *= .83) {
      const a = c * Math.cos(h), b = c * Math.sin(h);
      const x = (l + .3963377774 * a + .2158037573 * b) ** 3;
      const y = (l - .1055613458 * a - .0638541728 * b) ** 3;
      const z = (l - .0894841775 * a - 1.2914855480 * b) ** 3;
      rgb = [
        4.0767416621 * x - 3.3077115913 * y + .2309699292 * z,
        -1.2684380046 * x + 2.6097574011 * y - .3413193965 * z,
        -.0041960863 * x - .7034186147 * y + 1.7076147010 * z,
      ];
      if (rgb.every((v) => v >= -1e-7 && v <= 1 + 1e-7)) break;
    }
    return '#' + rgb.map((v) => Math.round(srgb(limite01(v)) * 255).toString(16).padStart(2, '0')).join('');
  }
  function legivel(cor, l, fundos, alvo, paraClaro) {
    const { c, h } = cor;
    let hex = oklch(l, c, h);
    while (!fundos.every((fundo) => contraste(hex, fundo) >= alvo) && l > 0 && l < 1) {
      l = limite01(l + (paraClaro ? .008 : -.008));
      hex = oklch(l, c, h);
    }
    return hex;
  }
  const alpha = (hex, opacidade) => hex + Math.round(opacidade * 255).toString(16).padStart(2, '0');

  function paleta(tema, visual, modo, valor) {
    const t = typeof tema === 'string' ? lista.find((t) => t.id === tema) : tema;
    const temaValido = corValida(t?.claro) && corValida(t?.escuro) ? t : padrao;
    const contrasteUI = nivel(valor);
    const moderno = visual === 'modern';
    if (!moderno && temaValido.id === padrao.id && contrasteUI === 100) return {};

    const claro = modo === 'light';
    const base = deHex(claro ? temaValido.claro : temaValido.escuro);
    const h = base.c < .005 ? -1.6 : base.h;
    const acento = { c: Math.min(base.c, .24), h };
    const segunda = lista.find((t) => t.id === temaValido.id && t.claro === temaValido.claro && t.escuro === temaValido.escuro)?.segunda;
    const sec = segunda ? deHex(segunda) : { c: .15, h: h + 2.05 };
    const ajuste = (contrasteUI - 100) / 100;
    // Fundos quase neutros: a cor do tema fica para ação e seleção. O Loot escuro usa o azul-marinho da marca.
    const marinho = moderno && !claro && temaValido.id === padrao.id;
    const tom = (escuro, dia, c = moderno ? (claro ? .009 : .014) : .018) =>
      oklch(claro ? dia : escuro, Math.min(c, base.c * .38 + .006), marinho && c < .03 ? 4.72 : h);
    const app = tom(.16, moderno ? .966 : .955);
    const side = tom(.195, moderno ? .982 : .977);
    const panel = claro ? '#ffffff' : tom(.225, 1);
    const pop = tom(.27, .99);
    const inset = tom(.18, moderno ? .958 : .928);
    const selected = tom(.33 + ajuste * .045, .912 - ajuste * .045, .062);
    const hover = tom(.295 + ajuste * .04, .938 - ajuste * .044);
    const pressed = tom(.35 + ajuste * .04, .897 - ajuste * .048);
    const heroA = tom(moderno ? .275 : .26, moderno ? .945 : .98, moderno ? .05 : .036);
    const heroB = oklch(claro ? (moderno ? .95 : .97) : .262, moderno ? .045 : .031, sec.h);
    const secBg = oklch(claro ? .94 : .29, .036, sec.h);
    const superficies = [app, side, panel, pop, inset, heroA, heroB];
    const fundos = [...superficies, selected, hover, pressed, secBg];
    const leitura = (l, c) => legivel({ c, h }, l + (claro ? -1 : 1) * ajuste * .18, fundos, 4.55, !claro);
    const ink = leitura(claro ? .23 : .974, .015);
    const muted = leitura(claro ? .427 : .825, .027);
    const hint = leitura(claro ? .524 : .728, .032);
    const accentInk = legivel(acento, claro ? .476 : .795, fundos, 4.55, !claro);
    const secondInk = legivel(sec, claro ? .476 : .795, fundos, 4.55, !claro);
    const focus = legivel(acento, claro ? .52 : .76, fundos, 3.05, !claro);
    const control = legivel({ c: .034, h }, (claro ? .56 : .586) + (claro ? -1 : 1) * ajuste * .15, fundos, 3.05, !claro);
    const line = tom(.315 + ajuste * .10, .898 - ajuste * .10);
    const second = legivel(sec, claro ? .535 : .69, superficies, 3.05, !claro);
    const graphDim = alpha(muted, .16);
    const cubos = {
      '--tema-cubo-topo': oklch(.77, acento.c, h), '--tema-cubo-base': oklch(.47, acento.c, h),
      '--tema-cubo-frente': oklch(.67, acento.c, h), '--tema-cubo-lado': oklch(.59, acento.c, h),
      '--tema-cubo-segunda': oklch(.77, sec.c, sec.h), '--tema-cubo-sombra': oklch(.37, acento.c, h),
    };

    if (moderno) {
      // Âmbar e laranja conservam o preenchimento vivo e a legenda escura.
      const graus = (h * 180 / Math.PI + 360) % 360;
      const quente = base.c > .05 && graus >= 36 && graus <= 105;
      const actionInk = claro && !quente ? '#ffffff' : '#070707';
      const action = !claro
        ? legivel(acento, .755, superficies, 3.05, true)
        : quente
          ? oklch(Math.max(.74, Math.min(.82, base.l)), acento.c, h)
          : legivel(acento, .51, superficies, 4.55, false);
      const actionHover = claro
        ? legivel(acento, deHex(action).l - .04, [actionInk], 4.55, quente)
        : oklch(.82, acento.c, h);
      return {
        '--surface-side': side, '--surface-app': app, '--surface-panel': panel,
        '--surface-pop': pop, '--surface-inset': inset,
        '--ink': ink, '--ink-muted': muted, '--ink-hint': hint, '--line': line,
        '--line-strong': tom(.375 + ajuste * .12, .86 - ajuste * .12), '--control-edge': control, '--accent-ink': accentInk,
        '--focus': focus, '--action': action, '--action-hover': actionHover,
        '--action-ink': actionInk, '--action-edge': accentInk, '--selected': selected, '--hover': hover, '--pressed': pressed,
        '--second': second, '--second-ink': secondInk, '--second-bg': secBg,
        '--hero-a': heroA, '--hero-b': heroB, '--graph-edge': control, '--graph-dim': graphDim,
        ...cubos,
      };
    }

    const onAccent = claro ? '#ffffff' : '#0b0a0e';
    const hi = legivel(acento, deHex(accentInk).l + .052, [onAccent], 4.55, !claro);
    const sombra = oklch(claro ? .835 : .105, .03, h);
    return {
      '--bg': app, '--bg2': side, '--panel': panel, '--panel2': pop, '--edge': line, '--edge2': control,
      '--text': ink, '--dim': muted, '--faint': hint, '--accent': accentInk, '--accent2': accentInk,
      '--accent-soft': selected, '--on-accent': onAccent, '--abas-on': onAccent, '--abas-n': 'transparent',
      '--violet': legivel(sec, claro ? .51 : .735, fundos, 4.55, !claro),
      '--violet2': secondInk, '--violet-soft': secBg,
      '--shadow': '0 4px 0 ' + sombra, '--accent-hi': hi, '--tema-sombra': sombra,
      '--tema-foco': focus,
      '--tema-brilho': alpha(accentInk, .10), '--tema-brilho-2': alpha(second, .13),
      '--tema-progresso-brilho': alpha(second, .60), '--tema-destaque-suave': alpha(accentInk, .22),
      '--tema-destaque-sombra': alpha(accentInk, .50), '--tema-tour-brilho': alpha(accentInk, .55),
      '--tema-grade': alpha(accentInk, claro ? .065 : .055),
      '--tema-dica-fundo': oklch(.225, .037, h),
      '--tema-violeta-topo': legivel(sec, .53, ['#ffffff'], 4.55, false),
      '--tema-violeta-base': oklch(.40, sec.c, sec.h),
      ...cubos,
      '--tema-pet-centro': oklch(.32, .075, sec.h), '--tema-pet-meio': oklch(.19, .037, h),
      '--tema-pet-fundo': oklch(.15, .025, h),
      '--tema-grafo-aresta': control, '--tema-grafo-suave': graphDim,
    };
  }

  if (typeof module !== 'undefined') module.exports = { lista, atual, paleta, proprios, validos, fonte, nivel };
  if (typeof M === 'undefined') return;

  const html = document.documentElement;
  let htmlVars = [], bodyVars = [], anterior;
  function aplicar() {
    const s = M.db.settings;
    const { visual, theme } = html.dataset;
    const tema = atual(theme, s);
    const assinatura = JSON.stringify([visual, theme, tema.id, tema.claro, tema.escuro, nivel(s.contraste), fonte(s.fonteInterface)]);
    if (assinatura === anterior) return false;
    anterior = assinatura;
    const cores = paleta(tema, visual, theme, s.contraste);
    const fonteUI = fontes.get(fonte(s.fonteInterface))[1];
    const moderno = visual === 'modern';
    const body = {
      ...(!moderno ? cores : {}),
      ...(fonteUI ? { '--f': fonteUI } : {}),
    };
    htmlVars = escrever(html.style, moderno ? cores : {}, htmlVars);
    bodyVars = escrever(document.body.style, body, bodyVars);
    return true;
  }

  function escrever(style, valores, anteriores) {
    for (const chave of anteriores) if (!(chave in valores)) style.removeProperty(chave);
    for (const [chave, valor] of Object.entries(valores)) style.setProperty(chave, valor);
    return Object.keys(valores);
  }

  function salvarProprio(dados, id) {
    const s = M.db.settings;
    const temas = proprios(s);
    if (id ? !temas.some((t) => t.id === id) : temas.length >= limite) return null;
    if (!nomeValido(dados.nome) || !corValida(dados.claro) || !corValida(dados.escuro)) return null;
    const novo = {
      id: id || 'tema-' + M.uid(), nome: dados.nome.trim().slice(0, 40),
      claro: dados.claro.toLowerCase(), escuro: dados.escuro.toLowerCase(),
    };
    s.temasProprios = id ? registros(s).map((t) => t?.id === id ? novo : t) : [...registros(s), novo];
    return novo;
  }


  function montar(raiz, opcoes) {
    const { esc } = M;
    const campo = (id) => raiz.querySelector('#' + id);
    const dados = () => M.db.settings;
    const modos = [['light', 'claro', 'Claro', '☀'], ['dark', 'escuro', 'Escuro', '☾']];
    function seletor(id, rotulo, escolhas) {
      return `<div class="tema-grupo" role="group" aria-label="${rotulo}"><h3>${rotulo}</h3>
        <select id="${id}" aria-label="${rotulo}" hidden>
          ${escolhas.map(([v, n]) => `<option value="${v}">${n}</option>`).join('')}
        </select>
        <div class="tema-opcoes">
          ${escolhas.map(([v, n]) => `<button type="button" class="tema-opcao" data-controle="${id}" data-valor="${v}" aria-pressed="false">
            <span class="tema-mini tema-mini-${v}" aria-hidden="true"><i></i><i></i><i></i></span><span>${n}</span>
          </button>`).join('')}
        </div></div>`;
    }
    raiz.innerHTML = seletor('visualStyle', 'Estilo', [['voxel', 'Voxel'], ['modern', 'Moderno']]) +
      seletor('visualTheme', 'Esquema de cores', [['system', 'Sistema'], ['light', 'Claro'], ['dark', 'Escuro']]) + `
      <div class="tema-grupo" role="group" aria-labelledby="temaRotulo">
        <h3 id="temaRotulo">Cor do tema</h3>
        <p>A primeira cor vale no modo claro. A segunda, no escuro.</p>
        <div id="temaGrade" class="tema-grade"></div>
        <button type="button" class="tema-acao" id="temaCriar" aria-expanded="false" aria-controls="temaEditor">＋ Criar tema</button>
        <p id="temaLimite" hidden>Limite de 12 temas próprios atingido.</p>
        <form id="temaEditor" class="tema-editor" hidden>
          <label>Nome do tema <input name="nome" type="text" maxlength="40" required></label>
          <div class="tema-amostras">
            ${modos.map(([modo, chave, nome]) => `<div class="tema-amostra" data-amostra="${modo}">
              <label>${nome} <input type="color" name="${chave}"></label>
              <span class="tema-amostra-barra" aria-hidden="true"></span>
              <span class="tema-amostra-acao" aria-hidden="true">Prévia</span>
            </div>`).join('')}
          </div>
          <div class="tema-acoes">
            <button class="tema-acao tema-primaria" type="submit">Salvar tema</button>
            <button class="tema-acao" type="button" id="temaCancelar">Cancelar</button>
          </div>
        </form>
      </div>
      <div class="tema-grupo">
        <div class="tema-contraste-topo"><label for="temaContraste">Contraste</label><output id="temaNivel" for="temaContraste"></output></div>
        <div class="tema-contraste">
          <input id="temaContraste" type="range" min="80" max="140" step="1">
          <button id="temaReset" type="button" class="tema-acao">Voltar a 100%</button>
        </div>
      </div>
      <div class="cfg-row tema-fonte">
        <label class="l" for="temaFonte">Fonte da interface</label>
        <select id="temaFonte">${[...fontes].map(([id, [nome]]) => `<option value="${id}">${nome}</option>`).join('')}</select>
      </div>`;

    const grade = campo('temaGrade'), form = campo('temaEditor'), criar = campo('temaCriar');
    const nomeTema = form.elements.namedItem('nome');
    const contrasteInput = campo('temaContraste');
    let emEdicao = '';
    let catalogo;

    function sync() {
      const temas = todos(dados());
      const assinatura = JSON.stringify(temas);
      if (assinatura !== catalogo) {
        catalogo = assinatura;
        desenhar(temas);
      }
      campo('visualStyle').value = opcoes.estilo(dados());
      campo('visualTheme').value = opcoes.esquema(dados());
      campo('temaFonte').value = fonte(dados().fonteInterface);
      contrasteInput.value = nivel(dados().contraste);
      campo('temaNivel').value = contrasteInput.value + '%';
      for (const botao of raiz.querySelectorAll('[data-controle]')) {
        botao.setAttribute('aria-pressed', String(botao.dataset.valor === campo(botao.dataset.controle).value));
      }
      const selecao = { light: atual('light', dados()).id, dark: atual('dark', dados()).id };
      for (const botao of grade.querySelectorAll('[data-modo]')) {
        botao.setAttribute('aria-pressed', String(botao.dataset.tema === selecao[botao.dataset.modo]));
      }
      if (!form.hidden) previa();
    }

    function desenhar(temas) {
      grade.innerHTML = temas.map((t, i) => `<div class="tema-cartao">
        <span class="tema-nome" title="${esc(t.nome)}">${esc(t.nome)}</span>
        <div class="tema-cores">
          ${modos.map(([modo, chave, nome, simbolo]) => `<button type="button" class="tema-cor" data-modo="${modo}" data-tema="${esc(t.id)}"
            aria-label="${esc(t.nome)}, modo ${chave}" title="${esc(t.nome)} · ${nome}">
            <span class="tema-bola" style="--amostra:${t[chave]}" aria-hidden="true"><span>${simbolo}</span></span>
          </button>`).join('')}
        </div>
        ${i >= lista.length ? `<div class="tema-cartao-acoes">
          <button type="button" class="tema-acao" data-editar="${esc(t.id)}" aria-label="Editar ${esc(t.nome)}">Editar</button>
          <button type="button" class="tema-acao" data-apagar="${esc(t.id)}" aria-label="Apagar ${esc(t.nome)}">Apagar</button>
        </div>` : ''}
      </div>`).join('');
      criar.disabled = temas.length >= lista.length + limite;
      campo('temaLimite').hidden = !criar.disabled;
    }

    function salvar() {
      M.save();
      M.applySettings();
      SFX.play('click');
    }

    function previa() {
      const rascunho = Object.fromEntries(new FormData(form));
      const visual = opcoes.estilo(dados());
      for (const [modo] of modos) {
        const p = paleta(rascunho, visual, modo, dados().contraste);
        const el = form.querySelector('[data-amostra="' + modo + '"]');
        el.style.setProperty('--previa-fundo', p['--surface-panel'] || p['--panel']);
        el.style.setProperty('--previa-texto', p['--ink'] || p['--text']);
        el.style.setProperty('--previa-cor', p['--action'] || p['--accent']);
        el.style.setProperty('--previa-legenda', p['--action-ink'] || p['--on-accent']);
        el.style.setProperty('--previa-segunda', p['--second'] || p['--violet']);
      }
    }

    function abrir(tema) {
      if (!tema && criar.disabled) return;
      emEdicao = tema?.id || '';
      nomeTema.value = tema?.nome || '';
      for (const [modo, chave] of modos) {
        form.elements.namedItem(chave).value = (tema || atual(modo, dados()))[chave];
      }
      form.hidden = false;
      criar.setAttribute('aria-expanded', 'true');
      previa();
      nomeTema.focus();
    }

    function focarTema(atributo, id) {
      const botoes = [...grade.querySelectorAll('button')];
      const alvo = botoes.find((b) => b.dataset[atributo] === id);
      (alvo || (criar.disabled ? botoes[0] : criar)).focus();
    }

    function fechar() {
      form.hidden = true;
      criar.setAttribute('aria-expanded', 'false');
      const id = emEdicao;
      emEdicao = '';
      return id;
    }

    for (const b of raiz.querySelectorAll('[data-controle]')) {
      b.onclick = () => {
        const select = campo(b.dataset.controle);
        if (select.value === b.dataset.valor) return;
        select.value = b.dataset.valor;
        select.dispatchEvent(new Event('change'));
      };
    }
    campo('visualStyle').onchange = (e) => {
      dados().visualStyle = e.target.value === 'modern' ? 'modern' : 'voxel';
      salvar();
    };
    campo('visualTheme').onchange = (e) => {
      const s = dados();
      s.themeAuto = e.target.value === 'system';
      if (!s.themeAuto) s.theme = e.target.value === 'light' ? 'light' : 'dark';
      salvar();
    };
    campo('temaFonte').onchange = (e) => {
      dados().fonteInterface = fonte(e.target.value);
      salvar();
    };
    contrasteInput.oninput = () => {
      dados().contraste = nivel(contrasteInput.valueAsNumber);
      M.applySettings();
    };
    contrasteInput.onchange = () => M.save();
    campo('temaReset').onclick = () => {
      dados().contraste = 100;
      salvar();
    };
    criar.onclick = () => abrir();
    campo('temaCancelar').onclick = () => focarTema('editar', fechar());
    form.oninput = previa;
    form.onsubmit = (e) => {
      e.preventDefault();
      const t = salvarProprio(Object.fromEntries(new FormData(form)), emEdicao);
      if (!t) { M.toast('Confira o nome e as cores do tema.'); return; }
      if (!emEdicao) {
        dados().corClaro = t.id;
        dados().corEscuro = t.id;
      }
      fechar();
      salvar();
      focarTema('editar', t.id);
    };
    grade.onclick = async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.modo) {
        dados()[chave(b.dataset.modo)] = b.dataset.tema;
        salvar();
      } else if (b.dataset.editar) {
        abrir(proprios(dados()).find((t) => t.id === b.dataset.editar));
      } else if (b.dataset.apagar) {
        const s = dados();
        const t = proprios(s).find((t) => t.id === b.dataset.apagar);
        if (!t || !await M.confirm('Apagar o tema “' + t.nome + '”?', 'Apagar tema') || dados() !== s) return;
        const entradas = registros(s).filter((p) => p?.id === t.id);
        if (!entradas.length) return;
        s.temasProprios = registros(s).filter((p) => p?.id !== t.id);
        if (emEdicao === t.id) fechar();
        salvar();
        focarTema('editar', '');
        M.toast('Tema apagado', () => {
          if (dados() !== s || !entradas.length || proprios(s).length >= limite) return;
          s.temasProprios = [...registros(s), ...entradas];
          salvar();
        });
      }
    };
    sync();
    return sync;
  }

  M.temas = { lista, atual, paleta, aplicar, salvarProprio, montar };
})();
