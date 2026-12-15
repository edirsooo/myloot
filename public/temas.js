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
    ['leitura', ['Leitura', '"Avenir Next", "Segoe UI", system-ui, sans-serif']],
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

  // ----- contraste -----
  // Cores do Voxel Loot como estão no CSS: em 100% ele continua só com o CSS, fora de 100% parte destas.
  const LOOT_VOXEL = {
    dark: {
      '--bg': '#070b18', '--bg2': '#0b1122', '--panel': '#0e1630', '--panel2': '#131d3f', '--edge': '#1c2a4a', '--edge2': '#2a3d6b',
      '--text': '#eaeeff', '--dim': '#9aa3c9', '--faint': '#8c94bf', '--accent': '#ff7e00', '--accent2': '#ffb36b',
      '--violet': '#8b5cf6', '--violet2': '#a78bfa', '--green': '#3cffaa', '--red': '#ff486e', '--amber': '#ffbe46', '--cyan': '#3ad7ff',
    },
    light: {
      '--bg': '#f3f1fb', '--bg2': '#ffffff', '--panel': '#ffffff', '--panel2': '#f1eefb', '--edge': '#ddd6f3', '--edge2': '#c2b6ea',
      '--text': '#1c1737', '--dim': '#4c476e', '--faint': '#57517a', '--accent': '#ff7e00', '--accent2': '#9e4400',
      '--violet': '#7c3aed', '--violet2': '#6d28d9', '--green': '#0a7347', '--red': '#c4183c', '--amber': '#945300', '--cyan': '#006d8f',
    },
  };
  // Cores de estado que o tema não troca (verde, vermelho, amarelo): também precisam continuar legíveis.
  const ESTADOS = {
    dark: { '--ok': ['#90e3b5', '#21392e'], '--warn': ['#f5cc82', '#3e3424'], '--danger': ['#ffacb7', '#452930'] },
    light: { '--ok': ['#14633f', '#e8f5ed'], '--warn': ['#805000', '#fff1d5'], '--danger': ['#a02236', '#fdecef'] },
  };
  const PAPEL = {};
  for (const [papel, chaves] of Object.entries({
    fundo: '--bg --surface-app', lado: '--bg2 --surface-side', painel: '--panel --surface-panel', topo: '--panel2 --surface-pop',
    interno: '--surface-inset', capa: '--hero-a --hero-b', tinta: '--accent-soft --violet-soft --selected --hover --pressed --second-bg',
    linha: '--edge --line --line-strong', controle: '--edge2 --control-edge --graph-edge --tema-grafo-aresta',
    texto: '--text --ink', apoio: '--dim --ink-muted', dica: '--faint --ink-hint', sombra: '--tema-sombra',
  })) for (const c of chaves.split(' ')) PAPEL[c] = papel;

  // Igual ao oklch, mas com o corte de gamut contínuo: o controle não pode dar degrau de cor.
  function naTela(l, c, h) {
    const rgbDe = (croma) => {
      const a = croma * Math.cos(h), b = croma * Math.sin(h);
      const x = (l + .3963377774 * a + .2158037573 * b) ** 3;
      const y = (l - .1055613458 * a - .0638541728 * b) ** 3;
      const z = (l - .0894841775 * a - 1.2914855480 * b) ** 3;
      return [
        4.0767416621 * x - 3.3077115913 * y + .2309699292 * z,
        -1.2684380046 * x + 2.6097574011 * y - .3413193965 * z,
        -.0041960863 * x - .7034186147 * y + 1.7076147010 * z,
      ];
    };
    l = limite01(l);
    const cabe = (rgb) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4);
    let rgb = rgbDe(c);
    if (!cabe(rgb)) {
      let de = 0, ate = c;
      for (let i = 0; i < 14; i++) { const m = (de + ate) / 2; if (cabe(rgbDe(m))) de = m; else ate = m; }
      rgb = rgbDe(de);
    }
    return '#' + rgb.map((v) => Math.round(srgb(limite01(v)) * 255).toString(16).padStart(2, '0')).join('');
  }
  function mistura(cor, fundo, k) {
    const n = (hex, i) => parseInt(hex.slice(i, i + 2), 16);
    return '#' + [1, 3, 5].map((i) => Math.round(n(cor, i) * k + n(fundo, i) * (1 - k)).toString(16).padStart(2, '0')).join('');
  }
  const menor = (hex, fundos) => Math.min(...fundos.map((f) => contraste(hex, f)));
  // Afasta a cor dos fundos só o necessário para chegar ao contraste pedido.
  function afastar(hex, fundos, alvo, paraClaro) {
    if (menor(hex, fundos) >= alvo) return hex;
    const { l, c, h } = deHex(hex);
    let perto = l, longe = paraClaro ? 1 : 0;
    for (let i = 0; i < 12; i++) {
      const m = (perto + longe) / 2;
      if (menor(naTela(m, c, h), fundos) >= alvo) longe = m; else perto = m;
    }
    return naTela(longe, c, h);
  }

  // Tudo sai das cores do próprio tema em 100%: muda a luminosidade de cada papel, o matiz fica.
  // m vai de 0 a 1 (100 a 140: mais forte) e s de 0 a 1 (100 a 80: mais suave).
  function contrastar(base, claro, moderno, loot, valor) {
    const m = Math.max(0, valor - 100) / 40, s = Math.max(0, 100 - valor) / 20;
    const modo = claro ? 'light' : 'dark';
    const painel = deHex(base['--panel'] || base['--surface-panel']).l;
    const meio = claro ? .984 : painel;
    const rumo = (l, alvo, k) => l + (alvo - l) * k * s;
    const para = claro ? {
      fundo: (l) => rumo(l, meio, .6) - .062 * m, lado: (l) => rumo(l, meio, .6) - .035 * m, painel: (l) => rumo(l, meio, .5),
      topo: (l) => rumo(l, meio, .6) - .045 * m, interno: (l) => rumo(l, meio, .6) - .06 * m, capa: (l) => rumo(l, meio, .4) - .035 * m,
      tinta: (l) => rumo(l, meio, .4) - .045 * m, linha: (l) => rumo(l, .945, .8) - .38 * m, controle: (l) => rumo(l, .8, .55) - .2 * m,
      texto: (l) => rumo(l, .42, .8) * (1 - .7 * m), apoio: (l) => l + .05 * s - .17 * m, dica: (l) => l + .02 * s - .18 * m, sombra: (l) => rumo(l, .9, .5) - .28 * m,
    } : {
      fundo: (l) => rumo(l, meio, .72) * (1 - .5 * m), lado: (l) => rumo(l, meio, .72) * (1 - .36 * m), painel: (l) => rumo(l, meio, .72) * (1 - .10 * m),
      topo: (l) => rumo(l, meio, .72) + .03 * m, interno: (l) => rumo(l, meio, .72) * (1 - .45 * m), capa: (l) => rumo(l, meio, .4) + .015 * m,
      tinta: (l) => rumo(l, meio, .4) + .025 * m, linha: (l) => rumo(l, meio + .04, .8) + .31 * m, controle: (l) => rumo(l, meio + .1, .55) + .18 * m,
      texto: (l) => rumo(l, .84, 1) + (1 - l) * m, apoio: (l) => l - .03 * s + .12 * m, dica: (l) => l - .015 * s + .15 * m, sombra: (l) => l * (1 - .9 * m),
    };
    const p = { ...base };
    for (const chave of Object.keys(base)) {
      const ajusta = para[PAPEL[chave]];
      if (!ajusta) continue;
      const { l, c, h } = deHex(base[chave]);
      p[chave] = naTela(ajusta(l), c, h);
    }

    // Onde o texto pode cair, antes (100%) e agora.
    const tinta = claro ? { '--accent-soft': .13, '--violet-soft': .12 } : { '--accent-soft': .14, '--violet-soft': .16 };
    const forca = 1 + .5 * m - .3 * s;
    const superficies = (o) => Object.keys(o).filter((k) => ['fundo', 'lado', 'painel', 'topo', 'interno', 'capa'].includes(PAPEL[k])).map((k) => o[k]);
    const lisos = (o, x) => {
      const L = superficies(o);
      if (!moderno) L.push(mistura(o['--accent'], o['--panel'], .12), mistura(o['--violet'], o['--panel'], .2)); // cabeçalho do Início
      if (!loot) return [...L, ...Object.keys(o).filter((k) => PAPEL[k] === 'tinta').map((k) => o[k])];
      return [...L, ...L.map((f) => mistura(o['--accent'], f, tinta['--accent-soft'] * x)), ...L.map((f) => mistura(o['--violet'], f, tinta['--violet-soft'] * x))];
    };
    const antes = lisos(base, 1);
    let agora = lisos(p, forca);
    const supAntes = superficies(base), supAgora = superficies(p);
    // O que já passava em 100% nunca cai do mínimo; o que não passava chega nele aos poucos (em 120 ou 90).
    const k = Math.min(1, 2 * m + 2 * s);
    const garante = (chaves, alvo, fAntes, fAgora) => {
      for (const c of chaves.split(' ')) {
        if (!p[c]) continue;
        const tinha = Math.min(alvo, menor(base[c], fAntes));
        p[c] = afastar(p[c], fAgora, tinha * (alvo / tinha) ** k, !claro);
      }
    };
    if (!claro || !loot) garante('--accent', 4.55, antes, agora);
    else if (m) garante('--accent', 3.05, supAntes, supAgora); // é preenchimento de botão com letra escura: só escurece até o contorno aparecer
    garante('--violet', 4.55, antes, agora);
    agora = lisos(p, forca);
    garante('--text --dim --faint --ink --ink-muted --ink-hint --accent2 --violet2 --accent-ink --second-ink --action-edge', 4.55, antes, agora);
    garante('--focus --tema-foco', 3.05, antes, agora);
    if (m) garante('--edge2 --control-edge --graph-edge --tema-grafo-aresta', 3.05, antes, agora);
    if (m) garante('--edge --line --line-strong', 3.05, supAntes, supAgora); // muito campo usa a linha comum como contorno
    garante('--second', 3.05, supAntes, supAgora);
    p['--tema-cheio'] = k.toFixed(3); // tira a transparência dos textos apagados (temas.css)
    if (moderno) {
      if (m) p['--area-l'] = (claro ? .5 - .07 * m : .79 + .05 * m).toFixed(4);
      for (const [c, [cor, fundo]] of Object.entries(ESTADOS[modo])) {
        base = { ...base, [c]: cor };
        p[c] = cor;
        garante(c, 4.55, [...antes, fundo], [...agora, fundo]);
      }
      p['--graph-dim'] = alpha(p['--ink-muted'], .16);
    } else {
      const cores = LOOT_VOXEL[modo];
      for (const c of ['--green', '--red', '--amber', '--cyan']) {
        base = { ...base, [c]: cores[c] };
        p[c] = cores[c];
        garante(c, 4.55, antes.slice(0, supAntes.length + 2), agora.slice(0, supAntes.length + 2));
      }
      if (loot) {
        const fraca = (cor, k) => alpha(cor, k * forca);
        p['--accent-soft'] = fraca('#ff7e00', tinta['--accent-soft']);
        p['--violet-soft'] = fraca(claro ? '#7c3aed' : '#8b5cf6', tinta['--violet-soft']);
        p['--abas-n'] = alpha('#000000', .2 * (1 - k));
        const { l, c, h } = deHex(claro ? '#cfc6ee' : '#04070f');
        p['--shadow'] = '0 4px 0 ' + naTela(para.sombra(l), c, h);
      } else {
        p['--shadow'] = '0 4px 0 ' + p['--tema-sombra'];
        p['--tema-grafo-suave'] = alpha(p['--dim'], .16);
      }
    }
    return p;
  }

  function paleta(tema, visual, modo, valor) {
    const contrasteUI = nivel(valor);
    const base = paletaBase(tema, visual, modo);
    if (contrasteUI === 100) return base;
    const loot = !Object.keys(base).length;
    return contrastar(loot ? LOOT_VOXEL[modo === 'light' ? 'light' : 'dark'] : base, modo === 'light', visual === 'modern', loot, contrasteUI);
  }

  // As cores do tema em 100%.
  function paletaBase(tema, visual, modo) {
    const t = typeof tema === 'string' ? lista.find((t) => t.id === tema) : tema;
    const temaValido = corValida(t?.claro) && corValida(t?.escuro) ? t : padrao;
    const moderno = visual === 'modern';
    if (!moderno && temaValido.id === padrao.id) return {};

    const claro = modo === 'light';
    const base = deHex(claro ? temaValido.claro : temaValido.escuro);
    const h = base.c < .005 ? -1.6 : base.h;
    const acento = { c: Math.min(base.c, .24), h };
    const segunda = lista.find((t) => t.id === temaValido.id && t.claro === temaValido.claro && t.escuro === temaValido.escuro)?.segunda;
    const sec = segunda ? deHex(segunda) : { c: .15, h: h + 2.05 };
    // Fundos quase neutros: a cor do tema fica para ação e seleção. O Loot escuro usa o azul-marinho da marca.
    const marinho = moderno && !claro && temaValido.id === padrao.id;
    const tom = (escuro, dia, c = moderno ? (claro ? .009 : .014) : .018) =>
      oklch(claro ? dia : escuro, Math.min(c, base.c * .38 + .006), marinho && c < .03 ? 4.72 : h);
    const app = tom(.16, moderno ? .966 : .955);
    const side = tom(.195, moderno ? .982 : .977);
    const panel = claro ? '#ffffff' : tom(.225, 1);
    const pop = tom(.27, .99);
    const inset = tom(.18, moderno ? .958 : .928);
    const selected = tom(.33, .912, .062);
    const hover = tom(.295, .938);
    const pressed = tom(.35, .897);
    const heroA = tom(moderno ? .275 : .26, moderno ? .945 : .98, moderno ? .05 : .036);
    const heroB = oklch(claro ? (moderno ? .95 : .97) : .262, moderno ? .045 : .031, sec.h);
    const secBg = oklch(claro ? .94 : .29, .036, sec.h);
    const superficies = [app, side, panel, pop, inset, heroA, heroB];
    const fundos = [...superficies, selected, hover, pressed, secBg];
    const leitura = (l, c) => legivel({ c, h }, l, fundos, 4.55, !claro);
    const ink = leitura(claro ? .23 : .974, .015);
    const muted = leitura(claro ? .427 : .825, .027);
    const hint = leitura(claro ? .524 : .728, .032);
    const accentInk = legivel(acento, claro ? .476 : .795, fundos, 4.55, !claro);
    const secondInk = legivel(sec, claro ? .476 : .795, fundos, 4.55, !claro);
    const focus = legivel(acento, claro ? .52 : .76, fundos, 3.05, !claro);
    const control = legivel({ c: .034, h }, claro ? .56 : .586, fundos, 3.05, !claro);
    const line = tom(.315, .898);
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
        '--line-strong': tom(.375, .86), '--control-edge': control, '--accent-ink': accentInk,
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

  if (typeof module !== 'undefined') module.exports = { lista, atual, paleta, proprios, validos, fonte, nivel, LOOT_VOXEL };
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
    htmlVars = escrever(html.style, moderno ? { ...cores, ...(fonteUI ? { '--fonte': fonteUI } : {}) } : {}, htmlVars);
    bodyVars = escrever(document.body.style, body, bodyVars);
    html.toggleAttribute('data-contraste', nivel(s.contraste) !== 100);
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
        <p>Esquerda para o claro, direita para o escuro.</p>
        <div id="temaGrade" class="tema-grade"></div>
        <button type="button" class="tema-acao" id="temaCriar" aria-expanded="false" aria-controls="temaEditor">＋ Criar tema</button>
        <p id="temaLimite" hidden>Limite de 12 temas próprios atingido.</p>
        <form id="temaEditor" class="tema-editor" hidden>
          <label>Nome do tema <input name="nome" type="text" placeholder="Ex. Horizonte" maxlength="40" required></label>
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
        <div class="tema-contraste-topo"><label for="temaContraste">Contraste</label></div>
        <div class="tema-contraste">
          <input id="temaContraste" type="range" min="80" max="140" step="1">
          <output id="temaNivel" for="temaContraste"></output>
          <button id="temaReset" type="button" class="tema-acao" title="Voltar a 100%" aria-label="Padrão: voltar o contraste a 100%">Padrão</button>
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
      mostrarNivel();
      for (const botao of raiz.querySelectorAll('[data-controle]')) {
        botao.setAttribute('aria-pressed', String(botao.dataset.valor === campo(botao.dataset.controle).value));
      }
      const selecao = { light: atual('light', dados()).id, dark: atual('dark', dados()).id };
      for (const botao of grade.querySelectorAll('[data-modo]')) {
        botao.setAttribute('aria-pressed', String(botao.dataset.tema === selecao[botao.dataset.modo]));
      }
      if (!form.hidden) previa();
    }

    function mostrarNivel() {
      const texto = contrasteInput.value + '%';
      campo('temaNivel').value = texto;
      contrasteInput.setAttribute('aria-valuetext', texto);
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
        select.dispatchEvent(new Event('change', { bubbles: true }));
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
    // Arrastando, só as cores mudam (uma vez por quadro); o resto da tela e o salvamento ficam para quando soltar.
    let quadro = 0, parou = 0;
    contrasteInput.oninput = () => {
      html.classList.add('tema-ao-vivo');
      clearTimeout(parou);
      parou = setTimeout(() => html.classList.remove('tema-ao-vivo'), 500);
      dados().contraste = nivel(contrasteInput.valueAsNumber);
      mostrarNivel();
      quadro = quadro || requestAnimationFrame(() => {
        quadro = 0;
        opcoes.aoVivo();
        if (!form.hidden) previa();
      });
    };
    contrasteInput.onchange = () => {
      cancelAnimationFrame(quadro);
      quadro = 0;
      dados().contraste = nivel(contrasteInput.valueAsNumber);
      M.save();
      M.applySettings();
    };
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
