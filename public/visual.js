// Aplica a aparência sem trocar de tela nem reabrir fichas.
(() => {
  const { $ } = M;
  const html = document.documentElement;
  const themeMeta = $('meta[name="theme-color"]');
  const systemLight = matchMedia('(prefers-color-scheme: light)');
  const colors = {
    voxel: { dark: '#070b18', light: '#f3f1fb' },
    modern: { dark: '#15171b', light: '#f5f6f8' },
  };

  const styleOf = (s) => s.visualStyle === 'modern' ? 'modern' : 'voxel';
  const themeOf = (s) => (s.themeAuto ? systemLight.matches : s.theme === 'light') ? 'light' : 'dark';
  const modern = () => html.dataset.visual === 'modern';
  const navIcons = {
    home: 'home', ia: 'conversa', lib: 'lib', tasks: 'tasks', rot: 'rot',
    cal: 'cal', clients: 'clients', fin: 'fin', trello: 'trello',
    notion: 'notion', tools: 'tools', ach: 'ach', trash: 'trash',
    cfg: 'cfg', novo: 'novo', mais: 'menu',
  };
  const shellIcons = {
    menuBtn: 'menu', navVolta: 'voltar', navAvanca: 'avancar', histBtn: 'historico',
  };
  const originalIcons = new WeakMap();

  function icon(el, name) {
    if (!el) return;
    const svg = modern() && typeof window.Icone === 'function' && window.Icone(name);
    if (svg) {
      if (!originalIcons.has(el)) originalIcons.set(el, el.innerHTML);
      el.innerHTML = svg;
    } else if (originalIcons.has(el)) {
      el.innerHTML = originalIcons.get(el);
      originalIcons.delete(el);
    }
  }

  function navigation() {
    const search = $('#btnSearch');
    const wordmark = $('#side .brand b');
    const atalho = search.querySelector('kbd');
    if (atalho && /Mac|iPhone|iPad/.test(navigator.platform)) atalho.textContent = '⌘ K';
    if (modern()) {
      if (search.parentElement !== $('#side')) $('#side').insertBefore(search, $('#nav'));
      wordmark.textContent = 'MyLoot';
    } else {
      if (search.parentElement === $('#side')) $('#btnUpd').before(search);
      wordmark.textContent = 'MYLOOT';
    }
    document.querySelectorAll('#nav [data-p], #bnav [data-b]').forEach((button) => {
      const id = button.dataset.p || button.dataset.b;
      icon(button.querySelector('span'), navIcons[id]);
      if (modern() && button.classList.contains('on')) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    Object.entries(shellIcons).forEach(([id, name]) => icon(document.getElementById(id), name));
    document.querySelectorAll('[data-ui-ic]').forEach((el) => icon(el, el.dataset.uiIc));
  }

  function library() {
    const views = $('#views');
    if (!views) return;
    $('#fq').setAttribute('aria-label', 'Filtrar a Biblioteca');
    $('#fcat').setAttribute('aria-label', 'Categoria');
    $('#fst').setAttribute('aria-label', 'Status');
    $('#ftag').setAttribute('aria-label', 'Etiqueta');
    const picker = $('#modernLibView');
    if (!modern()) {
      if (picker) picker.remove();
      $('#modernLibType')?.remove();
      views.querySelectorAll('[aria-pressed]').forEach((button) => button.removeAttribute('aria-pressed'));
      return;
    }
    if (picker) return;
    const options = [...views.querySelectorAll('[data-v]')];
    const select = document.createElement('select');
    select.id = 'modernLibView';
    select.setAttribute('aria-label', 'Visualização da Biblioteca');
    options.forEach((button) => {
      const active = button.classList.contains('on');
      button.setAttribute('aria-pressed', String(active));
      const label = button.dataset.label;
      select.add(new Option(label, button.dataset.v, false, active));
    });
    select.onchange = () => {
      const button = options.find((option) => option.dataset.v === select.value);
      if (button) button.click();
      $('#modernLibView')?.focus();
    };
    views.before(select);
    const barra = $('#hotbar');
    if (!barra) return;
    const tipos = [...barra.querySelectorAll('[data-type]')];
    const filtro = document.createElement('select');
    filtro.id = 'modernLibType';
    filtro.setAttribute('aria-label', 'Tipo de item');
    for (const tipo of tipos) {
      const nome = tipo.querySelector('.tipo-rotulo')?.textContent || 'Todos os tipos';
      const total = tipo.querySelector('.n')?.textContent;
      filtro.add(new Option(nome + ' (' + total + ')', tipo.dataset.type, false, tipo.classList.contains('on')));
    }
    filtro.onchange = () => {
      tipos.find((tipo) => tipo.dataset.type === filtro.value)?.click();
      $('#modernLibType')?.focus();
    };
    barra.prepend(filtro);
  }

  let appearanceControls;
  let previewed = false;
  function paint() {
    const changed = M.temas?.aplicar();
    if (themeMeta) {
      const bg = modern() ? html.style.getPropertyValue('--surface-app') : document.body.style.getPropertyValue('--bg');
      themeMeta.content = bg || colors[html.dataset.visual][html.dataset.theme];
    }
    return changed;
  }
  // Prévia do contraste: só as cores. O aviso às telas sai no applySettings, quando a pessoa solta o controle.
  function preview() {
    if (paint()) previewed = true;
  }
  const schemeOf = (s) => s.themeAuto ? 'system' : themeOf(s);

  const applySettings = M.applySettings;
  M.applySettings = function (...args) {
    const s = M.db.settings;
    const visual = styleOf(s);
    const theme = themeOf(s);
    const changedStyle = html.dataset.visual !== visual;
    const changed = changedStyle || html.dataset.theme !== theme;

    html.dataset.visual = visual;
    html.dataset.theme = theme;
    // O Voxel usa os controles nativos como antes (incluindo date/time no CSS existente).
    html.style.colorScheme = modern() ? theme : '';
    const changedPalette = paint() || previewed;
    previewed = false;

    const zoom = [0.9, 1, 1.1, 1.25].includes(+s.fontScale) ? +s.fontScale : 1;
    html.style.setProperty('--modern-touch-target', Math.max(44, 44 / zoom) + 'px');
    html.style.setProperty('--modern-touch-font', Math.max(16, 16 / zoom) + 'px');

    const result = applySettings.apply(this, args);
    appearanceControls?.();
    if (changedStyle) {
      navigation();
      library();
    }
    if (changed || changedPalette) document.dispatchEvent(new Event('myloot:appearance'));
    return result;
  };

  const render = M.onRender;
  M.onRender = (page) => {
    if (render) render(page);
    navigation();
    if (page !== 'cfg') appearanceControls = null;
    if (page === 'lib') library();
    if (modern()) M.pet?.reposicionar?.(page);
  };

  const configuration = M.pages.cfg;
  M.pages.cfg = () => {
    configuration();
    const oldAuto = $('#cAuto')?.closest('.cfg-row');
    const oldTheme = $('#rowTheme');
    appearanceControls = null;
    if (!oldAuto || !oldTheme || !M.temas) return;
    const controls = document.createElement('div');
    controls.className = 'tema-config';
    oldAuto.replaceWith(controls);
    oldTheme.remove();
    appearanceControls = M.temas.montar(controls, { estilo: styleOf, esquema: schemeOf, aoVivo: preview });
  };
})();
