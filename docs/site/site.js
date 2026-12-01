// Página do MyLoot: abas que trocam a tela, barra de XP do Slime, abas de sistema, menu do celular, música e a palavra de cada seção.
(function () {
  const q = (s, r) => (r || document).querySelector(s), qa = (s, r) => [...(r || document).querySelectorAll(s)];
  const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const TELAS_V = '33'; // trocar quando os prints de site/telas mudarem (o CDN da Hostinger guarda imagem por dias)
  const ALT = {
    inicio: 'Tela Início do MyLoot com o bloco “O que você quer guardar?” e o mapa de conexões',
    biblioteca: 'Biblioteca com cartões de prompts, notas e links, com etiquetas e filtros',
    busca: 'Busca aberta com Ctrl K mostrando resultados para “brief”',
    ficha: 'Ficha de uma nota com conteúdo, categoria, status e etiquetas',
    tarefas: 'Tela Tarefas com as colunas Hoje, Próximas e Concluídas',
    calendario: 'Calendário com tarefas nos dias',
    rotina: 'Rotina com hábitos do dia, metas com barra de progresso e o mapa do mês',
    foco: 'Janela do Modo foco com o timer de 25 minutos',
    funil: 'Funil com clientes distribuídos por etapa',
    oportunidades: 'Quadro de oportunidades com negociações em diferentes etapas',
    financeiro: 'Financeiro com saldo do mês, lançamentos e gráfico',
    ia: 'Conversa com duas IAs na aba IA do MyLoot',
    'ia-menu': 'Menu da caixa do chat com modelos, esforço em barra, velocidade e permissão',
    contas: 'Ferramentas locais e perfis fictícios disponíveis na aba IA',
    video: 'Edição de vídeo em formato de conversa, com o vídeo pronto ao lado',
    celular: 'Configurações de acesso pelo celular via Tailscale',
    conquistas: 'Tela Conquistas com XP dos últimos 7 dias e as medalhas',
    mascote: 'Configurações de Diversão com a escolha entre os 48 mascotes',
    musica: 'Player de música aberto no topo do app',
    desfazer: 'Aviso de tarefa concluída com o botão Desfazer',
    historico: 'Histórico de ações com Desfazer em cada linha',
    lixeira: 'Lixeira com itens e tarefas apagados e o botão Restaurar',
    backup: 'Dados e backup: backup completo, cópias automáticas e restaurar',
    versao: 'Configurações de versão do MyLoot com a opção de procurar atualização',
  };

  // abas das seções: trocam a imagem da janela
  qa('.secao').forEach((sec) => {
    const abas = qa('[data-tela]', sec), img = q('.janela img', sec);
    const pre = new Set();
    const ativa = (b, foco) => {
      abas.forEach((x) => { const on = x === b; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; });
      fig.setAttribute('aria-labelledby', b.id);
      const t = b.dataset.tela, src = 'site/telas/' + t + '.webp?v=' + TELAS_V;
      if (img.getAttribute('src') !== src) {
        img.classList.remove('troca'); void img.offsetWidth;
        img.src = src; img.alt = ALT[t] || ''; if (!calmo) img.classList.add('troca');
      }
      if (foco) b.focus();
    };
    abas.forEach((b, i) => {
      b.id = b.id || sec.id + '-aba-' + i; b.setAttribute('aria-controls', sec.id + '-tela'); b.tabIndex = i ? -1 : 0;
      b.addEventListener('click', () => ativa(b));
      b.addEventListener('pointerenter', () => { if (!pre.has(b)) { pre.add(b); new Image().src = 'site/telas/' + b.dataset.tela + '.webp?v=' + TELAS_V; } });
      b.addEventListener('keydown', (e) => {
        const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d) return;
        e.preventDefault(); ativa(abas[(i + d + abas.length) % abas.length], true);
      });
    });
    const fig = q('.janela', sec); fig.id = sec.id + '-tela'; fig.setAttribute('role', 'tabpanel');
    fig.setAttribute('aria-labelledby', abas[0].id);
  });

  // palavra grande de cada seção: letras em blocos que caem uma vez quando a seção chega
  qa('[data-letras]').forEach((el) => {
    const t = el.textContent; el.textContent = '';
    [...t].forEach((c, i) => { const s = document.createElement('span'); s.textContent = c; s.style.setProperty('--i', i); el.appendChild(s); });
  });


  // XP do Slime: carinho e pouso na seção dão XP; 50 XP sobem de nível com confete
  const div = q('#diversao');
  if (div) {
    let xp = 0, nivel = 1;
    const ganha = (n, pet) => {
      xp += n;
      if (xp >= 50) { xp -= 50; nivel++; q('#xpNivel').textContent = nivel; if (pet) pet.festa(3, true, 'LEVEL UP!!'); }
      q('#xpNum').textContent = xp; q('#xpBarra').style.width = (xp / 50 * 100) + '%';
      const bar = q('.xp'); bar.classList.remove('ganhou'); void bar.offsetWidth; bar.classList.add('ganhou');
    };
    div.addEventListener('pet:carinho', (e) => ganha(10, e.detail));
    div.addEventListener('pet:pousou', (e) => ganha(e.detail.el && e.detail.el.classList.contains('xp') ? 25 : 10, e.detail.pet));
  }

  // abas de sistema na instalação (já abre no sistema de quem visita)
  const sos = qa('.so [role=tab]');
  const mostra = (b, foco) => {
    sos.forEach((x) => { const on = x === b; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; q('#' + x.getAttribute('aria-controls')).hidden = !on; });
    if (foco) b.focus();
  };
  sos.forEach((b, i) => {
    b.addEventListener('click', () => mostra(b));
    b.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); mostra(sos[(i + d + sos.length) % sos.length], true); } });
  });
  const ua = navigator.userAgent;
  if (sos.length) mostra(/Mac OS X|Macintosh/.test(ua) && !/iPhone|iPad/.test(ua) ? sos[1] : /Linux/.test(ua) && !/Android/.test(ua) ? sos[2] : sos[0]);

  // os seis comemoram quando alguém clica para baixar
  const baixar = q('#btnBaixar');
  if (baixar) baixar.addEventListener('click', () => { if (window.Mascotes) Mascotes.festa(q('#baixar'), true); });

  // menu do celular
  const bt = q('.menu-bt'), menu = q('#menu');
  const fecha = () => { document.body.classList.remove('menu-aberto'); bt.setAttribute('aria-expanded', 'false'); bt.setAttribute('aria-label', 'Abrir o menu'); };
  bt.addEventListener('click', () => {
    const abre = !document.body.classList.contains('menu-aberto');
    document.body.classList.toggle('menu-aberto', abre); bt.setAttribute('aria-expanded', abre); bt.setAttribute('aria-label', abre ? 'Fechar o menu' : 'Abrir o menu');
    if (abre) q('a', menu).focus();
  });
  qa('a', menu).forEach((a) => a.addEventListener('click', fecha));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('menu-aberto')) { fecha(); bt.focus(); } });

  // pausar: os mascotes param de passear e os cubos param de flutuar (pegar e soltar continua valendo)
  const pausa = q('.pausa');
  pausa.addEventListener('click', () => {
    const on = pausa.getAttribute('aria-pressed') !== 'true';
    pausa.setAttribute('aria-pressed', on); const t = on ? 'Retomar animações' : 'Pausar animações'; pausa.setAttribute('aria-label', t); pausa.title = t; pausa.firstChild.textContent = on ? '▶' : '❚❚';
    document.body.classList.toggle('pausado', on); if (window.Mascotes) Mascotes.estado.pausado = on;
  });

  // seção ativa: troca a música e avisa o mascote dela. Não há mais animação de transição entre as seções (pedido de 01/12/2026)
  const secoes = qa('main > section'); let ativa = null;

  // música: uma faixa do app por personagem, como no vídeo; troca com crossfade quando a seção muda
  const som = q('.som'), vol = q('.vol'), players = [new Audio(), new Audio()]; let atual = 0, faixa = '', tocando = false, volume = 0.35;
  try { const v = parseFloat(localStorage.getItem('myloot-site-volume')); if (v >= 0 && v <= 1) { volume = v; vol.value = Math.round(v * 100); } } catch (_) {}
  // barrinha de volume (computador); no celular vale o volume do próprio aparelho
  vol.addEventListener('input', () => { volume = vol.value / 100; players[atual].volume = volume; vol.style.setProperty('--v', vol.value + '%'); try { localStorage.setItem('myloot-site-volume', volume); } catch (_) {} });
  vol.style.setProperty('--v', vol.value + '%');
  players.forEach((a) => { a.loop = true; a.preload = 'none'; a.volume = 0; });
  function fade(a, alvo, ms, fim) {
    const v0 = a.volume, t0 = performance.now();
    const f = (now) => { const k = Math.max(0, Math.min(1, (now - t0) / ms)); a.volume = v0 + (alvo - v0) * k; if (k < 1) requestAnimationFrame(f); else if (fim) fim(); };
    requestAnimationFrame(f);
  }
  function toca(nome) {
    if (!tocando || nome === faixa) return;
    if (!nome) { faixa = ''; players.forEach((a) => fade(a, 0, 600, () => a.pause())); return; }   // seção do vídeo: a música do site sai
    faixa = nome; const velho = players[atual]; atual = 1 - atual; const novo = players[atual];
    novo.src = 'site/musica/' + nome + '.mp3'; novo.currentTime = 0; novo.volume = 0;
    novo.play().then(() => fade(novo, volume, 700)).catch(() => {});
    fade(velho, 0, 700, () => velho.pause());
  }
  function liga(on) {
    tocando = on; som.setAttribute('aria-pressed', on); document.body.classList.toggle('com-som', on); const t = on ? 'Parar a música' : 'Tocar a música'; som.setAttribute('aria-label', t); som.title = t;
    try { localStorage.setItem('myloot-site-musica', on ? '1' : '0'); } catch (_) {}
    if (on) { faixa = ''; toca((ativa || secoes[0]).dataset.faixa); } else { faixa = ''; players.forEach((a) => fade(a, 0, 400, () => a.pause())); }
  }
  som.addEventListener('click', () => liga(!tocando));
  // o vídeo tem som próprio: ao dar play, a música do site para
  const vid = q('.tela-video video');
  if (vid && matchMedia('(max-width: 700px) and (orientation: portrait)').matches) vid.poster = 'site/video/apresentacao-3-3-vertical.jpg?v=6'; if (vid) vid.addEventListener('play', () => { if (tocando) liga(false); });
  // quem ligou a música antes volta com ela no primeiro toque ou tecla (o navegador não deixa tocar sozinho)
  let lembra = false; try { lembra = localStorage.getItem('myloot-site-musica') === '1'; } catch (_) {}
  if (lembra) { const um = (e) => { if (e.target.closest && e.target.closest('.som')) return; removeEventListener('pointerdown', um, true); removeEventListener('keydown', um, true); if (!tocando) liga(true); }; addEventListener('pointerdown', um, true); addEventListener('keydown', um, true); }

  // seção ativa = a última cujo topo já passou de 80% da altura da tela
  let ordem = -1, rTick = 0, pulo = null, tPulo = 0;   // pulo: navegação por link em andamento (as seções do caminho não trocam a música)
  function confere() {
    rTick = 0; const linha = innerHeight * 0.8; let i = 0;
    secoes.forEach((s, n) => { if (s.getBoundingClientRect().top <= linha) i = n; });
    if (i === ordem) return;
    ordem = i; ativa = secoes[i];
    if (pulo && ativa !== pulo) return;
    pulo = null;
    ativa.dispatchEvent(new CustomEvent('secao:entra'));
    toca(ativa.dataset.faixa);
  }
  addEventListener('scroll', () => { if (!rTick) rTick = requestAnimationFrame(confere); }, { passive: true });
  // clique em link interno (menu, Baixar, Ver o vídeo): a página rola até lá; só a seção de destino troca a música
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href^="#"]'); if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || a.target === '_blank') return;
    const dest = document.getElementById(a.getAttribute('href').slice(1));
    if (!dest || !secoes.includes(dest) || dest === ativa) return;
    pulo = dest; clearTimeout(tPulo); tPulo = setTimeout(() => { if (pulo) { pulo = null; ordem = -1; confere(); } }, 1800);
  });
  addEventListener('scrollend', () => { if (pulo) { clearTimeout(tPulo); pulo = null; ordem = -1; confere(); } });
  addEventListener('resize', () => { if (!rTick) rTick = requestAnimationFrame(confere); });
  confere();

  // número da versão: vem sozinho do versao.json do app no GitHub (sem precisar mexer na página a cada versão)
  const ver = q('#versao');
  if (ver) fetch('https://raw.githubusercontent.com/edirsooo/myloot/estavel/versao.json', { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : null)).then((d) => {
      const v = d && String(d.versao || '').match(/^(\d+)\.(\d+)/); if (!v) return;
      ver.textContent = 'v' + v[1] + '.' + v[2]; ver.hidden = false;
    }).catch(() => {});

  // topo com fundo depois de rolar
  const topo = q('#topo'), rola = () => topo.classList.toggle('cheio', scrollY > 20);
  addEventListener('scroll', rola, { passive: true }); rola();
})();
