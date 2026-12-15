// Páginas: lixeira, conquistas e configurações.
(function () {
  const { esc, $, $$ } = M;
  M.pages = M.pages || {};

  // ----- lixeira -----
  M.pages.trash = () => {
    const v = $('#view'), T = M.db.trash;
    if (!T.length) { v.innerHTML = '<div class="empty"><div class="big">' + M.uiIc('vassoura', '🧹') + '</div><h3>Lixeira vazia</h3><p>O que você apagar fica aqui para dar para voltar atrás.</p><button class="btn ghost sm" data-hist style="margin-top:12px">' + M.uiIc('historico', '🕘') + ' Ver o histórico de ações</button></div>'; return; }
    // um painel por tipo, lado a lado: o olho não precisa atravessar a tela para achar o botão
    const GR = [['item', `${M.uiIc('lib', '📦', { size: 16 })} Itens`], ['task', `${M.uiIc('tasks', '✅', { size: 16 })} Tarefas`], ['client', `${M.uiIc('clients', '👥', { size: 16 })} Clientes`], ['opp', `${M.uiIc('clients', '🎯', { size: 16 })} Oportunidades`], ['fin', `${M.uiIc('fin', '💰', { size: 16 })} Lançamentos`], ['habit', `${M.uiIc('rot', '🎯', { size: 16 })} Hábitos`], ['goal', `${M.uiIc('ach', '🏆', { size: 16 })} Metas`], ['tool', `${M.uiIc('tools', '🧰', { size: 16 })} Ferramentas`]];
    const tipo = (e) => (M.LIXO[e.kind] ? e.kind : 'task');
    const quando = (ms) => { const d = new Date(ms); return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' às ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
    const entradas = new Map(T.map((e, i) => [e, i]));
    const mod = document.documentElement.dataset.visual === 'modern';
    const linha = (e) => {
      const it = e.data, k = tipo(e);
      const [em, nome, sub] = k === 'item' ? [mod ? M.uiIc('lib', M.type(it.type).em, { size: 16 }) : M.type(it.type).em, it.title || 'Sem título', M.type(it.type).name]
        : k === 'client' ? [M.uiIc('cliente', '👤', { size: 16 }), it.nome || 'Cliente', it.empresa || 'Cliente']
        : k === 'opp' ? [M.uiIc('rot', '🎯', { size: 16 }), it.titulo || 'Oportunidade', M.reais(it.valor)]
        : k === 'fin' ? [M.uiIc(it.tipo === 'saida' ? 'saida' : 'entrada', it.tipo === 'saida' ? '💸' : '💵', { size: 16 }), it.desc || 'Lançamento', M.reais(it.valor)]
        : k === 'habit' ? [mod ? M.uiIc('repetir', it.em || '🎯', { size: 16 }) : esc(it.em || '🎯'), it.nome || 'Hábito', 'Hábito']
        : k === 'goal' ? [mod ? M.uiIc('rot', it.em || '🏆', { size: 16 }) : esc(it.em || '🏆'), it.nome || 'Meta', 'Meta']
        : k === 'tool' ? [M.uiIc('tools', '🧰', { size: 16 }), it.n || 'Ferramenta', 'Ferramenta']
        : [M.uiIc('tasks', '☑️', { size: 16 }), it.text || 'Tarefa', 'Tarefa'];
      return `<div class="lix-row" data-lix="${entradas.get(e)}"><span class="em">${em}</span><div class="tx"><b>${esc(nome)}</b><small>${esc(sub)} · apagado em ${quando(e.at)}</small></div>
        <button class="btn sm" data-r="${esc(it.id)}" title="Devolve para o lugar de onde saiu">${M.uiIc('desfazer', '↩')} Restaurar</button><button class="xbtn" data-x="${esc(it.id)}" title="Apagar de vez" aria-label="Apagar ${esc(nome)} de vez">${M.uiIc('trash', '🗑️')}</button></div>`;
    };
    v.innerHTML = `<div class="toolbar"><button class="btn danger sm" id="empty">${M.uiIc('vassoura', '🧹')} Esvaziar lixeira</button><button class="btn ghost sm" data-hist title="Tudo o que você fez nesta sessão, com desfazer e refazer">${M.uiIc('historico', '🕘')} Histórico de ações</button>
        <span style="color:var(--dim)">${T.length} ${T.length === 1 ? 'coisa apagada' : 'coisas apagadas'}</span>${M.hint('O que você apaga fica aqui até esvaziar a lixeira. “Restaurar” devolve para o lugar de onde saiu; o ✕ apaga só aquela coisa de vez.')}</div>
      <div class="lix-grid">${GR.map(([k, n]) => { const L = T.filter((e) => tipo(e) === k); return L.length ? `<section class="panel"><h4>${n} <span class="rot-n">${L.length}</span></h4>${L.map(linha).join('')}</section>` : ''; }).join('')}</div>`;
    v.onclick = async (e) => {
      const linha = e.target.closest('[data-lix]'), entrada = linha && T[Number(linha.dataset.lix)];
      if (e.target.closest('[data-r]') && entrada) return M.restoreFromTrash(entrada);
      const x = e.target.closest('[data-x]');
      if (x && entrada) {
        if (await M.confirm('Apagar isto de vez? Não dá para desfazer.', 'Apagar de vez') && M.db.trash.includes(entrada)) {
          M.db.trash = M.db.trash.filter((y) => y !== entrada); M.save(); SFX.play('trash'); M.render();
        }
        return;
      }
      if (e.target.closest('#empty') && await M.confirm('Apagar de vez tudo da lixeira? Não dá para desfazer. (Os anexos continuam na pasta data/anexos.)', 'Esvaziar')) { M.db.trash = []; M.save(); SFX.play('trash'); M.render(); }
    };
  };

  // ----- conquistas -----
  M.pages.ach = () => {
    const g = M.db.game, lv = M.levelOf(g.xp), v = $('#view');
    const quandoAch = (v) => { const t = typeof v === 'number' && v > 1e11 && v < 1e14 ? M.fmtDate(M.ymd(new Date(v))) : typeof v === 'string' ? M.fmtDate(v) : ''; return t ? ' · ' + t : ''; };
    const days = Array.from({ length: 7 }, (_, i) => { const k = M.addDays(M.today(), i - 6); return [k, Number((g.log[k] || { xp: 0 }).xp) || 0]; });
    const max = Math.max(Number(M.db.settings.dailyGoal) || 50, ...days.map((d) => d[1]), 1);
    v.innerHTML = `
      <div class="stats">
        <div class="stat"><b>${lv}</b><small>Nível · ${esc(M.levelName(lv))}</small></div>
        <div class="stat"><b>${Number(g.xp) || 0}</b><small>XP total</small></div>
        <div class="stat"><b>${M.uiIc('streak', '🔥')} ${Number(g.streak.count) || 0}</b><small>Dias seguidos</small></div>
        <div class="stat"><b>${Number(g.counters.item) || 0}</b><small>Itens criados</small></div>
        <div class="stat"><b>${Number(g.counters.task) || 0}</b><small>Tarefas concluídas</small></div>
        <div class="stat"><b>${Number(g.counters.copy) || 0}</b><small>Prompts copiados</small></div>
      </div>
      <h2 class="sec">XP dos últimos 7 dias ${M.hint('A linha tracejada é a sua meta do dia.')}</h2>
      <div class="stat ach-grafico" style="display:flex;gap:10px;align-items:flex-end;height:150px;position:relative">
        <div style="position:absolute;left:14px;right:14px;bottom:${14 + ((Number(M.db.settings.dailyGoal) || 50) / max) * 100}px;border-top:2px dashed var(--green);opacity:.5"></div>
        ${days.map(([k, x]) => `<div style="flex:1;text-align:center"><div title="${x} XP" style="height:${Math.max(4, (x / max) * 100)}px;background:linear-gradient(var(--cyan),var(--accent));border-radius:4px 4px 0 0;border:2px solid #0004"></div><small style="font:10px var(--mono);color:var(--faint)">${k.slice(8)}/${k.slice(5, 7)}</small></div>`).join('')}
      </div>
      <h2 class="sec">Conquistas · ${Object.keys(g.achievements).length}/${M.ACH.length}</h2>
      <div class="ach">${M.ACH.map((a) => `<div class="a ${g.achievements[a.id] ? 'on' : 'off'}"><div class="ic">${M.uiIc('ach', a.em)}</div><div><b>${a.n}</b><small>${a.d}${g.achievements[a.id] ? ' · ' + M.fmtDate(g.achievements[a.id]) : ''}</small><small class="mc-status" hidden>${g.achievements[a.id] ? 'Obtida' : 'Bloqueada'}</small></div></div>`).join('')}</div>`;
  };

  // ----- configurações -----
  M.pages.cfg = () => {
    const s = M.db.settings, v = $('#view');
    v.innerHTML = `<div class="cfg-wrap"><nav class="cfg-menu" id="cfgMenu" aria-label="Seções das configurações"></nav><div class="cfg-cols" id="cfgCols">
      <section class="stat"><div class="cfg-h">🎨 Aparência</div>
        <div class="cfg-row"><span class="l">Seguir o tema do aparelho ${M.hint('Fica claro ou escuro sozinho, igual ao sistema do computador ou do celular.')}</span>${M.sw('cAuto', s.themeAuto)}</div>
        <div class="cfg-row" id="rowTheme" style="${s.themeAuto ? 'opacity:.45;pointer-events:none' : ''}"><span class="l">Tema escuro</span>${M.sw('cTheme', s.theme === 'dark')}</div>
        <div class="cfg-row"><span class="l">Tamanho das letras ${M.hint('Aumenta ou diminui tudo na tela.')}</span><div class="seg" id="cFont">${[[0.9, 'A−'], [1, 'Normal'], [1.1, 'A+'], [1.25, 'A++']].map(([v, n]) => `<button data-f="${v}" class="${(+s.fontScale || 1) === v ? 'on' : ''}">${n}</button>`).join('')}</div></div>
        <div class="cfg-row"><span class="l">Modo compacto ${M.hint('Deixa tudo mais apertadinho, cabe mais coisa na tela.')}</span>${M.sw('cCompact', s.compact)}</div>
      </section>
      <section class="stat"><div class="cfg-h"><span class="mc-voxel" style="display:contents">🎮 Diversão</span><span class="mc-icon" hidden>Mascote e sons</span></div>
        <div class="cfg-row cfg-game-only"><span class="l">Pontos e níveis ${M.hint('Desligando, somem o XP, a meta, a sequência e o level up. Suas conquistas ficam guardadas.')}</span>${M.sw('cGame', s.gamify)}</div>
        <div class="cfg-row"><span class="l"><span class="mc-voxel">Sons de jogo</span><span class="mc-icon" hidden>Sons da interface</span> ${M.hint('Toques sutis feitos no próprio aplicativo.')}</span>${M.sw('cSnd', s.sounds)}</div>
        <div class="cfg-row cfg-game-only"><span class="l">Confete ${M.hint('Explosão de quadradinhos ao subir de nível ou concluir algo.')}</span>${M.sw('cConf', s.confetti)}</div>
        <div class="cfg-mascote">${M.pet ? M.pet.cfgHTML() : ''}</div>
        <div class="cfg-row cfg-game-only"><span class="l">Meta do dia (XP) ${M.hint('Quantos pontos você quer fazer por dia.')}</span><input type="number" id="cGoal" min="10" max="500" step="10" value="${esc(s.dailyGoal)}" style="width:90px"></div>
      </section>
      <section class="stat"><div class="cfg-h">🏷️ Categorias</div><div id="cCats"></div><button class="btn ghost sm" id="cCatAdd" style="margin-top:6px">${M.uiIc('novo', '＋')} Nova categoria</button></section>
      <section class="stat"><div class="cfg-h">🧩 Personalizar</div><p class="opc-dica">Deixe o MyLoot do seu jeito: crie, renomeie, mude a cor, a ordem ou apague. Tudo tem Desfazer.</p><div class="cfg-pers">${['itemTypes', 'itemStatus', 'taskPrios', 'taskLists', 'finCats', 'finFormas', 'cliCampos', 'toolGroups'].map((k) => `<button class="btn ghost sm" data-opc="${k}">${M.uiIc('ajustes', M.OPC_DEF[k].em)} ${M.OPC_DEF[k].t}</button>`).join('')}<button class="btn ghost sm" id="cOrgHome">${M.uiIc('home', '🏠')} Organizar o Início</button><button class="btn ghost sm" id="cMenu">${M.uiIc('menu', '🧭')} Menu e barra do celular</button><button class="btn ghost sm" data-go-col="1">${M.uiIc('quadro','▥')} Colunas do funil</button></div></section>
      ${M.tourSection()}
      <div class="so-pc" style="display:contents">${M.intSection()}</div>
      ${M.cnxSection()}
      ${M.celSection()}
      ${M.iaSection()}
      <section class="stat so-pc"><div class="cfg-h">☁️ Google Drive</div>
        <div class="cfg-row"><span class="l">Copiar para o Drive ${M.hint('Precisa do app “Google Drive para computador”. Cada item vira um arquivo .md numa pasta por tipo, com os anexos junto. Se você mexer num arquivo lá no Drive, ou apagar o item aqui, o MyLoot não apaga nem troca a sua versão: ela vai para a pasta _substituidos.')}</span>${M.sw('cDrive', s.drive.on)}</div>
        <div class="row" style="margin-top:8px;align-items:center"><input type="text" id="cPath" value="${esc(s.drive.path)}" placeholder="Ex: G:\\Meu Drive" style="flex:3"><button class="btn ghost" id="cFind" style="flex:none">${M.uiIc('buscar', '🔎')} Procurar</button><button class="btn" id="cSync" style="flex:none">${M.uiIc('drive', '☁️')} Copiar para o Drive agora</button></div>
        <small id="cDriveMsg" style="color:var(--dim);display:block;margin-top:8px"></small>
      </section>
      <section class="stat"><div class="cfg-h">💾 Dados e backup</div>${M.dadosExtras()}
      </section>
      <div class="so-pc" style="display:contents">${M.versaoSection()}</div>
      ${M.suporteSection()}
      <section class="stat"><div class="cfg-h">⚡ Atalhos do teclado</div><div class="sc">
        <kbd>Ctrl K</kbd><span>Busca global (ou a tecla <kbd>/</kbd>)</span><kbd>N</kbd><span>Novo item</span><kbd>V</kbd><span>Criar por voz</span><kbd>H</kbd><span>Início</span><kbd>B</kbd><span>Biblioteca</span><kbd>T</kbd><span>Tarefas</span><kbd>R</kbd><span>Rotina</span><kbd>C</kbd><span>Calendário</span><kbd>F</kbd><span>Começar ou parar o foco</span><kbd>Esc</kbd><span>Fechar janela</span><kbd>Clique direito</kbd><span>Menu do cartão</span></div></section>
      <section class="stat so-pc"><div class="cfg-h">🖥️ Servidor</div>
        ${M.sistema === 'win32' ? `<div class="cfg-row"><span class="l">Abrir o MyLoot ${M.hint('Vale para o atalho da área de trabalho e o ícone perto do relógio. Janela própria: abre sozinho, sem abas nem barra de endereço, como um programa. Fechar a janela não desliga o MyLoot; para desligar, use “Fechar MyLoot” no ícone perto do relógio.')}</span><div class="seg" id="cJanela">${[['app', 'Em janela própria'], ['navegador', 'No navegador']].map(([k, n]) => `<button data-j="${k}" class="${(s.janela || 'app') === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>` : ''}
        <button class="btn danger" id="cOff">${M.uiIc('desligar', '⏻')} Desligar o MyLoot</button> ${M.hint('Desliga o servidor. Para abrir de novo, use o atalho da área de trabalho.')}</section>
    </div></div>`;
    const set = (k, val) => { s[k] = val; M.save(); M.applySettings(); };
    $('#cAuto').onchange = (e) => { set('themeAuto', e.target.checked); SFX.play('click'); M.render(); };
    $('#cFont').onclick = (e) => { const b = e.target.closest('[data-f]'); if (!b) return; set('fontScale', +b.dataset.f); SFX.play('click'); M.render(); };
    $('#cTheme').onchange = (e) => { set('theme', e.target.checked ? 'dark' : 'light'); SFX.play('click'); };
    $('#cCompact').onchange = (e) => { set('compact', e.target.checked); SFX.play('click'); };
    $('#cGame').onchange = (e) => { set('gamify', e.target.checked); M.renderHud(); SFX.play('click'); };
    $('#cSnd').onchange = (e) => { set('sounds', e.target.checked); SFX.play('coin'); };
    $('#cConf').onchange = (e) => { set('confetti', e.target.checked); FX.burst(null, null, 30); };
    if ($('#cJanela')) $('#cJanela').onclick = (e) => { const b = e.target.closest('[data-j]'); if (!b) return; set('janela', b.dataset.j); $$('#cJanela [data-j]').forEach((x) => x.classList.toggle('on', x === b)); SFX.play('click'); M.toast && M.toast(b.dataset.j === 'app' ? 'Na próxima vez, o MyLoot abre em janela própria.' : 'Na próxima vez, o MyLoot abre no navegador.'); };
    $('#cGoal').onchange = (e) => { set('dailyGoal', Math.max(10, Math.min(500, +e.target.value || 50))); M.renderHud(); };

    M.intBind();
    M.iaBind(set);
    M.versaoBind();
    M.tourBind();
    M.dadosBind();
    M.suporteBind();
    M.cnxBind();
    M.celBind();
    if (M.pet) M.pet.cfgBind();

    // menu das seções, no jeito do Canva e da Hostinger: grupos à esquerda (em cima no celular) e uma seção por vez à direita
    const GRUPOS = [['Geral', /Aparência|Diversão|Categorias|Personalizar|Tutorial|Atalhos/], ['Conectar', /celular|IA \(|Notion|Conexões|Drive/], ['Sistema', /backup|Versão|Ajuda|Servidor/]];
    const DESC = { 'Aparência': '', 'Diversão': 'Pontos, níveis, sons, confete, mascote e a meta do dia.', 'Categorias': 'Crie, renomeie e pinte as categorias da Biblioteca.', 'Personalizar': 'Tipos, status, prioridades, listas, categorias, formas de pagamento, campos do cliente, menu e o Início.',
      'Tutorial': 'Reveja a explicação de cada tela.', 'Atalhos do teclado': 'Teclas para ir mais rápido.',
      'IA (Claude e Codex)': 'Escolha a IA que melhora, corrige e resume seus textos.', 'Notion e Trello': 'Mande itens para o Notion e para o Trello com um clique.',
      'Acesso pelo celular': 'Com o computador ligado, o celular acompanha o que você liberar.',
      'Conexões': 'Deixe outros programas do computador mandarem itens ao MyLoot.', 'Google Drive': 'Copie tudo para a pasta do Drive em arquivos de texto.',
      'Dados e backup': 'Faça backup, traga do outro computador, restaure e exporte.', 'Versão': 'Veja a versão e procure atualização.', 'Ajuda e problemas': 'Relate um problema ou peça ajuda.', 'Servidor': 'Como o MyLoot abre neste computador e como desligar.' };
    const secs = $$('#cfgCols section.stat').filter((x) => x.offsetParent !== null);
    const nomeSec = (x) => { const h = x.querySelector('.cfg-h'); return ((h && h.firstChild && h.firstChild.textContent) || '').trim(); };
    const semEmoji = (s) => s.replace(/^[^\p{L}]+/u, '').trim();
    secs.forEach((x, i) => { if (!x.id) x.id = 'cfgS' + i; });
    const secIcon = { 'Aparência': 'aparencia', 'Diversão': 'diversao', 'Categorias': 'etiqueta',
      'Personalizar': 'personalizar', 'Tutorial': 'video', 'Atalhos do teclado': 'ajustes',
      'IA (Claude e Codex)': 'ia', 'IA (Claude, Codex e Gemini)': 'ia', 'Notion e Trello': 'conexoes', 'Conexões': 'conexoes', 'Acesso pelo celular': 'celular',
      'Google Drive': 'drive', 'Dados e backup': 'backup', 'Versão': 'atualizacao',
      'Ajuda e problemas': 'info', 'Servidor': 'servidor' };
    const nomeCurto = (secao) => {
      const nome = semEmoji(nomeSec(secao));
      if (document.documentElement.dataset.visual !== 'modern') return nome;
      if (secIcon[nome] === 'ia') return 'Provedores de IA';
      return nome === 'Diversão' ? 'Mascote e sons' : nome;
    };
    const tituloSec = (x, menu = false) => {
      const original = nomeSec(x), texto = semEmoji(original), nome = secIcon[texto];
      if (menu && nome === 'ia' && document.documentElement.dataset.visual === 'modern') return M.uiIc(nome, '🤖') + ' ' + nomeCurto(x);
      const visTexto = texto === 'Diversão' ? '<span class="mc-voxel">Diversão</span><span class="mc-icon" hidden>Mascote e sons</span>' : esc(texto);
      if (!nome) return esc(texto || original);
      return M.uiIc(nome, original.slice(0, original.indexOf(texto)).trim()) + ' ' + visTexto;
    };
    const grupoDe = (x) => (GRUPOS.find(([, re]) => re.test(nomeSec(x))) || ['Mais'])[0];
    const ordem = [...GRUPOS.map((g) => g[0]), 'Mais'];
    $('#cfgMenu').innerHTML = ordem.map((g) => { const L = secs.filter((x) => grupoDe(x) === g); return L.length ? `<div class="cfg-gt">${g}</div>` + L.map((x) => `<button data-s="${esc(x.id)}">${tituloSec(x, true)}</button>`).join('') : ''; }).join('');
    const seletor = document.createElement('select');
    seletor.id = 'cfgSeletor';
    seletor.setAttribute('aria-label', 'Seção das configurações');
    for (const grupo of ordem) {
      const opcoes = document.createElement('optgroup');
      opcoes.label = grupo;
      for (const secao of secs.filter((secao) => grupoDe(secao) === grupo)) {
        opcoes.append(new Option(nomeCurto(secao), secao.id));
      }
      if (opcoes.children.length) seletor.append(opcoes);
    }
    $('#cfgMenu').before(seletor);
    $('#cfgCols').classList.add('uma');
    const topo = document.createElement('div'); topo.className = 'cfg-topo'; $('#cfgCols').prepend(topo);
    const mostra = (id, som) => {
      const x = secs.find((s) => s.id === id) || secs[0]; if (!x) return;
      M.ui.cfgSec = nomeSec(x);
      seletor.value = x.id;
      secs.forEach((s) => { s.style.display = s === x ? '' : 'none'; });
      $$('#cfgMenu [data-s]').forEach((b) => {
        const active = b.dataset.s === x.id;
        b.classList.toggle('on', active);
        if (active) b.setAttribute('aria-current', 'true');
        else b.removeAttribute('aria-current');
      });
      const n = semEmoji(nomeSec(x));
      const descTxt = document.documentElement.dataset.visual === 'modern' && n === 'Diversão' ? 'Escolha seu mascote e ajuste os sons da interface.' : DESC[n];
      topo.innerHTML = `<h2>${tituloSec(x)}</h2>${descTxt ? `<p>${esc(descTxt)}</p>` : ''}`;
      if (som) SFX.play('click');
    };
    seletor.onchange = () => mostra(seletor.value, true);
    $('#cfgCols').addEventListener('change', (event) => {
      if (event.target.id !== 'visualStyle') return;
      for (const opcao of seletor.options) opcao.text = nomeCurto(secs.find((secao) => secao.id === opcao.value));
    });
    mostra((secs.find((s) => nomeSec(s) === M.ui.cfgSec) || secs[0] || {}).id);
    $('#cfgMenu').onclick = (e) => { const b = e.target.closest('[data-s]'); if (b) mostra(b.dataset.s, true); };

    function drawCats() {
      $('#cCats').innerHTML = M.db.categories.map((c) => `<div class="catrow" data-id="${esc(c.id)}"><input type="text" class="ico" value="${esc(c.icon)}" maxlength="4"><input type="text" class="nm" value="${esc(c.name)}"><input type="color" value="${c.color}"><button class="xbtn" title="Apagar categoria">${M.uiIc('fechar', '✕')}</button></div>`).join('') || '<small style="color:var(--faint)">Nenhuma categoria ainda.</small>';
    }
    drawCats();
    $('#cCats').oninput = (e) => {
      const row = e.target.closest('.catrow'); if (!row) return;
      const c = M.cat(row.dataset.id);
      if (e.target.classList.contains('ico')) c.icon = e.target.value; else if (e.target.classList.contains('nm')) c.name = e.target.value; else if (e.target.type === 'color') c.color = e.target.value;
      M.save();
    };
    $('#cCats').onclick = async (e) => {
      if (!e.target.closest('.xbtn')) return;
      const id = e.target.closest('.catrow').dataset.id;
      if (await M.confirm('Apagar esta categoria? Os itens dela ficam sem categoria.', 'Apagar')) {
        M.db.categories = M.db.categories.filter((c) => c.id !== id); M.db.items.forEach((i) => { if (i.cat === id) i.cat = ''; }); M.save(); drawCats();
      }
    };
    $('#cOrgHome').onclick = () => M.organizarInicio();
    $('#cMenu').onclick = () => M.menuEditar();
    $('[data-go-col]').onclick = () => M.go('clients');
    $('#cCatAdd').onclick = () => { M.db.categories.push({ id: M.uid(), name: 'Nova categoria', icon: '📁', color: '#8b5cf6' }); M.save(); SFX.play('pop'); drawCats(); const r = $$('.catrow .nm'); r[r.length - 1].select(); };

    const msg = (t, bad) => { const el = $('#cDriveMsg'); el.textContent = t; el.style.color = bad ? 'var(--red)' : 'var(--green)'; };
    $('#cDrive').onchange = (e) => { s.drive.on = e.target.checked; M.save(); SFX.play('click'); if (e.target.checked && !s.drive.path) $('#cFind').click(); };
    $('#cPath').oninput = (e) => { s.drive.path = e.target.value.trim(); M.save(); };
    $('#cFind').onclick = async () => {
      try {
        const r = await M.api('/api/drive/find');
        if (!r.pastas.length) return msg('Não achei o Google Drive. Instale o app “Google Drive para computador” ou digite a pasta.', true);
        s.drive.path = r.pastas[0]; $('#cPath').value = r.pastas[0]; M.save(); msg('Achei: ' + r.pastas.join('  |  ')); SFX.play('coin');
      } catch (e) { msg(e.message, true); }
    };
    $('#cSync').onclick = async () => {
      try {
        // primeiro a gravação normal (a que confere a revisão, para não passar por cima de outro aparelho); só depois a cópia
        msg('Salvando antes de copiar…');
        await M.exigeSalvo('não copiei');
        if ((await M.api('/api/rev')).rev !== M.rev) throw new Error('Outro aparelho acabou de salvar. Espere uns segundos e tente de novo.');
        msg('Copiando para o Drive…');
        const r = await M.api('/api/drive/sync', { method: 'POST' });
        const pl = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
        msg(`Pronto! ${pl(r.itens, 'item', 'itens')} · ${pl(r.escritos, 'arquivo atualizado', 'arquivos atualizados')}` + (r.movidos ? ` · ${pl(r.movidos, 'guardado', 'guardados')} na pasta _substituidos (mexidos fora do MyLoot ou que saíram da cópia)` : '') + (r.erros ? ` · ⚠️ ${pl(r.erros, 'arquivo', 'arquivos')} não consegui copiar` : '') + '.', !!r.erros); SFX.play('done');
      } catch (e) { msg(e.message, true); SFX.play('error'); }
    };
    $('#cOff').onclick = async () => {
      if (!(await M.confirm('Desligar o servidor do MyLoot?', 'Desligar'))) return;
      try { await M.exigeSalvo('não desliguei'); } catch (e) { M.mostraErro(e); return; }
      let fim; try { fim = await M.api('/api/shutdown', { method: 'POST' }); } catch (_) {}
      document.body.innerHTML = '<div style="display:grid;place-items:center;height:100vh;font:700 20px monospace;color:#aaa;background:#070b18">MyLoot desligado. Pode fechar esta janela. 👋</div>';
      if (fim && fim.aviso) { document.body.firstChild.textContent = 'MyLoot desligado. ' + fim.aviso; return; } // janela fica aberta para a pessoa ler
      setTimeout(() => { try { window.close(); } catch (_) {} }, 1200); // na janela própria ela fecha sozinha
    };
  };
})();
