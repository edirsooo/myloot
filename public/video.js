(function () {
  const url = '/api/video';
  const ready = new Set(['done', 'failed', 'cancelled', 'interrompido']);
  const status = { idle: 'Ainda não começou', aguardando: 'A IA está preparando', running: '● Ao vivo', done: 'Vídeo pronto', failed: 'Não ficou pronto', semVideo: 'Sem vídeo ainda', cancelled: 'Cancelado', parando: 'Parando', interrompido: 'Interrompido' };
  const elemento = (tag, t) => Object.assign(document.createElement(tag), t == null ? {} : { textContent: t });
  const botao = (texto, acao, classe = 'ghost') => Object.assign(elemento('button', texto), { type: 'button', className: 'btn sm ' + classe, onclick: acao });
  const tempo = (t) => t == null ? '' : Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0');
  async function api(rota, dados, signal) {
    const r = await fetch(rota, {
      cache: 'no-store', signal, ...(dados ? { method: 'POST', headers: { 'X-MyLoot': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(dados) } : {}),
    }).catch((erro) => { throw erro.name === 'AbortError' ? erro : new Error('Não consegui falar com o MyLoot. Confira se ele está aberto.'); });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error((typeof d.erro === 'string' && d.erro) || 'Não consegui acessar o MyLoot.'), { status: r.status });
    return d;
  }
  function opcoes(select, titulo, itens, anterior) {
    select.replaceChildren(new Option(titulo, ''), ...itens.map((x) => new Option(x.nome || x.titulo, x.id)));
    select.value = itens.some((x) => x.id === anterior) ? anterior : '';
  }

  function caminhoColado(valor) {
    const s = valor.trim();
    if (s.length > 1 && (/^(["']).*\1$/.test(s) || /^[“”].*[“”]$/.test(s))) return s.slice(1, -1).trim();
    return s;
  }
  function caminhoLocal(valor) {
    const s = caminhoColado(valor);
    if (!/^file:\/\/\//i.test(s)) return s;
    try {
      const p = decodeURIComponent(new URL(s).pathname);
      return /^\/[a-z]:\//i.test(p) ? p.slice(1).replaceAll('/', '\\') : p;
    } catch (_) { return s; }
  }
  function dialogo(titulo, aoFechar) {
    const d = elemento('dialog'), h = elemento('h2', titulo), aviso = elemento('p');
    h.id = 'vd-dialogo-' + crypto.randomUUID();
    d.className = 'vd-dialogo';
    d.setAttribute('aria-labelledby', h.id);
    aviso.setAttribute('role', 'status');
    const foco = document.activeElement;
    let fechado = false;
    const fechar = (valor) => {
      if (fechado) return;
      fechado = true; d.close(); d.remove(); foco?.focus(); aoFechar(valor);
    };
    d.oncancel = (ev) => { ev.preventDefault(); fechar(); };
    d.append(h, aviso);
    document.body.append(d);
    return { d, aviso, fechar };
  }
  function navegarSeletor(titulo, inicio, arquivos, tipos) {
    return new Promise((resolver) => {
      const chat = M.videoChat();
      const nulo = arquivos ? [] : null;
      const { d, aviso, fechar } = dialogo(titulo, (r) => resolver(r ?? nulo));
      const busca = elemento('input'), lista = elemento('div'), linha = elemento('div'), acoes = elemento('div');
      const escolhidos = new Set();
      let vez = 0;
      busca.setAttribute('aria-label', 'Caminho da pasta');
      busca.placeholder = 'Digite ou cole o caminho';
      lista.className = 'vd-navegador'; linha.className = acoes.className = 'vd-actions';
      const usar = botao(arquivos ? 'Usar arquivos selecionados' : 'Usar esta pasta', async () => {
        if (arquivos) { fechar([...escolhidos]); return; }
        const r = await api(url + '/pasta/validar', { caminho: busca.value, contar: false }).catch((e) => ({ mensagem: e.message }));
        if (r.ok) fechar(r.caminho); else aviso.textContent = r.mensagem;
      }, '');
      usar.disabled = true;
      async function ir(caminho, cursor) {
        const v = ++vez, p = caminhoLocal(caminho);
        aviso.textContent = 'Carregando…';
        try {
          const r = await chat.pastas(p, cursor);
          if (!d.isConnected || v !== vez) return;
          busca.value = r.path;
          if (!cursor) {
            lista.replaceChildren();
            if (r.parent !== null) lista.append(botao('Voltar uma pasta', () => ir(r.parent)));
          }
          lista.append(...r.items.map((p) => botao(p.name, () => ir(p.path))));
          if (r.nextCursor) {
            const mais = botao('Mostrar mais pastas', () => { mais.remove(); ir(r.path, r.nextCursor); });
            lista.append(mais);
          }
          if (!arquivos) usar.disabled = !r.path;
          if (arquivos && r.path && !cursor) {
            const d2 = await api(url + '/pasta/arquivos', { caminho: r.path, recursivo: false });
            if (!d.isConnected || v !== vez) return;
            for (const a of d2.arquivos) {
              if (Array.isArray(tipos) && tipos.length && !tipos.includes(a.tipo) &&
                  !tipos.some((ext) => typeof ext === 'string' && ext.startsWith('.') && a.nome.toLowerCase().endsWith(ext.toLowerCase()))) continue;
              const l = elemento('label'), c = elemento('input');
              c.type = 'checkbox'; c.checked = escolhidos.has(a.caminho);
              c.onchange = () => {
                if (c.checked) escolhidos.add(a.caminho); else escolhidos.delete(a.caminho);
                usar.disabled = !escolhidos.size;
                usar.textContent = 'Usar arquivos selecionados (' + escolhidos.size + ')';
              };
              l.append(c, elemento('span', a.nome)); lista.append(l);
            }
            if (d2.cortes.includes('quantidade')) { aviso.textContent = 'A pasta é muito grande: a lista mostra só uma parte dos arquivos.'; return; }
          }
          aviso.textContent = r.items.length || r.path ? '' : 'Nenhuma pasta disponível.';
        } catch (e) { if (d.isConnected && v === vez) aviso.textContent = e.message; }
      }
      linha.append(busca, botao('Ir', () => ir(busca.value)));
      busca.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); ir(busca.value); } };
      busca.oninput = () => { aviso.textContent = ''; if (!arquivos) usar.disabled = !busca.value.trim(); };
      acoes.append(botao('Cancelar', () => fechar()), usar);
      d.append(linha, lista, acoes); d.showModal();
      ir(inicio || '');
      if (inicio) linha.append(botao('Ver discos e pastas', () => ir('')));
    });
  }
  let seletorAberto = false;
  async function escolherNoComputador(rota, { titulo, inicio, tipos } = {}) {
    const arquivos = rota === 'arquivos', nulo = arquivos ? [] : null;
    if (seletorAberto) return nulo;
    seletorAberto = true;
    titulo ||= arquivos ? 'Escolher arquivos' : 'Escolher pasta';
    try {
      const id = crypto.randomUUID(), controle = new AbortController();
      let esperar;
      const r = await new Promise((resolver, rejeitar) => {
        esperar = dialogo(titulo, () => {
          if (!controle.signal.aborted) {
            controle.abort();
            api(url + '/pasta/cancelar-seletor', { id }).catch(() => {});
          }
          resolver(null);
        });
        esperar.aviso.textContent = 'A janela do computador está abrindo. Se ela não aparecer, procure na barra de tarefas.';
        esperar.d.append(botao('Cancelar', () => esperar.fechar()));
        esperar.d.showModal();
        api(url + '/' + rota + '/escolher', { id, titulo, inicio: caminhoColado(inicio || ''), tipos }, controle.signal)
          .then(resolver, rejeitar);
      }).finally(() => { controle.abort(); esperar?.fechar(); });
      if (r?.estado === 'indisponivel') return await navegarSeletor(titulo, inicio, arquivos, tipos);
      if (r?.aviso) throw new Error(r.aviso);
      return (arquivos ? r?.caminhos : r?.caminho) || nulo;
    } finally { seletorAberto = false; }
  }
  M.escolherPasta = (opts) => escolherNoComputador('pasta', opts);
  M.escolherArquivos = (opts) => escolherNoComputador('arquivos', opts);
  // ---------- texto da IA: marcação simples, sempre por nós de texto ----------
  function link(destino, rotulo) {
    let u = null;
    try { u = new URL(destino); } catch (_) {}
    if (!u || !/^https?:$/.test(u.protocol)) return document.createTextNode(rotulo === destino ? destino : rotulo + ' (' + destino + ')');
    const a = Object.assign(elemento('a', rotulo), { href: u.href, target: '_blank', rel: 'noopener noreferrer', title: u.href });
    a.onclick = async (ev) => {
      ev.preventDefault();
      if (await M.escolha('Este link abre fora do MyLoot: ' + u.href, [{ k: 's', t: 'Abrir o link' }], 'Abrir link?')) window.open(u.href, '_blank', 'noopener,noreferrer');
    };
    return a;
  }
  function miudo(alvo, t) {
    const re = /`([^`\n]+)`|\*\*([^*\n]+)\*\*|\[([^\]\n]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>"'`)\]]+)/g;
    let i = 0, m;
    while ((m = re.exec(t))) {
      alvo.append(t.slice(i, m.index));
      if (m[1] != null) alvo.append(elemento('code', m[1]));
      else if (m[2] != null) alvo.append(elemento('strong', m[2]));
      else if (m[3] != null) alvo.append(link(m[4], m[3]));
      else { const u = m[5].replace(/[.,;:!?]+$/, ''); alvo.append(link(u, u), m[5].slice(u.length)); }
      i = re.lastIndex;
    }
    alvo.append(t.slice(i));
    return alvo;
  }
  const copiar = (t) => navigator.clipboard.writeText(t).then(() => M.toast('📋 Copiado'), () => M.toast('⚠️ O navegador não deixou copiar.'));
  function marcado(t) {
    if (t.length > 200000) return elemento('pre', t);
    const out = document.createDocumentFragment(), L = t.split('\n'), item = /^\s*([-*+]|\d+[.)])\s+/;
    let i = 0;
    while (i < L.length) {
      const l = L[i];
      let m;
      if ((m = l.match(/^\s*(`{3,}|~{3,})/))) {
        const c = [];
        i++;
        while (i < L.length && !L[i].trim().startsWith(m[1])) c.push(L[i++]);
        i++;
        const caixa = elemento('div'), pre = elemento('pre');
        caixa.className = 'ia-cod'; pre.tabIndex = 0; pre.append(elemento('code', c.join('\n'))); caixa.append(pre); out.append(caixa);
      } else if ((m = l.match(/^(#{1,6})\s+(.*)/))) { out.append(miudo(elemento('h' + Math.min(6, m[1].length + 2)), m[2])); i++; }
      else if (item.test(l)) {
        const ul = elemento(/^\s*\d/.test(l) ? 'ol' : 'ul');
        while (i < L.length && item.test(L[i])) ul.append(miudo(elemento('li'), L[i++].replace(item, '')));
        out.append(ul);
      } else if (!l.trim()) i++;
      else {
        const p = elemento('p');
        let n = 0;
        while (i < L.length && L[i].trim() && (!n || !(item.test(L[i]) || /^\s*(`{3,}|~{3,}|#{1,6}\s)/.test(L[i])))) {
          if (n++) p.append(elemento('br'));
          miudo(p, L[i++]);
        }
        out.append(p);
      }
    }
    return out;
  }

  const icone = (nome, emoji) => { const s = elemento('span'); s.className = 'ia-ic'; s.setAttribute('aria-hidden', 'true'); s.innerHTML = M.uiIc(nome, emoji); return s; }; // só ícones fixos do app
  function botaoIcone(nome, emoji, rotulo, acao) {
    const b = botao('', acao, '');
    b.className = 'icon-btn'; b.title = rotulo; b.setAttribute('aria-label', rotulo); b.append(icone(nome, emoji));
    return b;
  }
  const nomePasta = (p) => String(p || '').split(/[\\/]/).filter(Boolean).at(-1) || '';
  const mesmaPasta = (a, b) => {
    const n = (s) => { const t = String(s || '').replace(/[\\/]+/g, '/').replace(/\/$/, ''); return /^[a-z]:/i.test(t) ? t.toLowerCase() : t; };
    return n(a) === n(b);
  };
  const hora = (t) => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const guarda = {
    ler(k) { try { return localStorage.getItem(k) || ''; } catch (_) { return ''; } },
    gravar(k, valor) { try { if (valor) localStorage.setItem(k, valor); else localStorage.removeItem(k); } catch (_) {} },
  };

  // ---------- o painel ----------
  function painel() {
    const el = elemento('section');
    el.className = 'ml-video';
    el.innerHTML = `
      <aside class="vd-lado" aria-label="Edições de vídeo">
        <div class="vd-lado-h">
          <button type="button" class="btn" data-v="novo"><span data-ic="novo|➕"></span> Nova edição</button>
          <button type="button" class="icon-btn vd-fecha" data-fecha aria-label="Fechar a lista" title="Fechar a lista"><span data-ic="fechar|✕"></span></button>
        </div>
        <div class="vd-lista" data-v="projetos"></div>
      </aside>
      <div class="vd-fundo" data-fecha></div>
      <div class="vd-col">
        <header class="ia-topo vd-topo">
          <button type="button" class="icon-btn vd-menu" data-v="menu" aria-label="Edições salvas" title="Edições salvas"><span data-ic="lista|☰"></span></button>
          <div class="ia-tit"><b data-v="nomeProjeto">Nova edição</b><small data-v="caminho"></small></div>
          <button type="button" class="btn ghost sm vd-ver" data-v="verVideo" hidden></button>
          <button type="button" class="icon-btn" data-v="pastaAbrir" aria-label="Abrir pasta do vídeo" title="Abrir pasta do vídeo" hidden><span data-ic="pasta|📁"></span></button>
          <button type="button" class="icon-btn" data-v="chatAbrir" aria-label="Abrir conversa" title="Abrir a conversa no Chat" hidden><span data-ic="conversa|💬"></span></button>
        </header>
        <div class="vd-rolo" data-v="rolo" tabindex="-1">
          <div class="vd-fala">
            <div class="vd-novo" data-v="tela">
              <section class="vd-passo">
                <h2><i>1</i>Escolha as pastas</h2>
                <div class="vd-pastas" data-v="materiais">
                  <div class="vd-pasta">
                    <div class="vd-pasta-t"><b>Pasta do vídeo</b><small>As gravações ficam nela. O vídeo pronto volta para ela.</small></div>
                    <strong class="vd-pasta-n" data-v="pastaNome" hidden></strong>
                    <div class="vd-actions"><button type="button" class="btn" data-v="pastaEscolher">Escolher pasta</button></div>
                    <input class="vd-caminho" data-v="pasta" aria-label="Caminho da pasta do vídeo" aria-describedby="vd-pasta-video" placeholder="ou cole o caminho aqui" spellcheck="false">
                    <p id="vd-pasta-video" class="vd-status" data-v="pastaResumo" role="status" hidden></p>
                  </div>
                  <div class="vd-pasta">
                    <div class="vd-pasta-t"><b>Pasta do estúdio <em>opcional</em></b><small>Logos, fontes, trilhas e skills de todos os vídeos. Fica lembrada.</small></div>
                    <strong class="vd-pasta-n" data-v="estudioNome" hidden></strong>
                    <div class="vd-actions"><button type="button" class="btn ghost" data-v="estudioEscolher">Escolher pasta</button><button type="button" class="btn ghost" data-v="estudioTirar" hidden>Tirar</button></div>
                    <input class="vd-caminho" data-v="estudio" aria-label="Caminho da pasta do estúdio" aria-describedby="vd-pasta-estudio" placeholder="ou cole o caminho aqui" spellcheck="false">
                    <p id="vd-pasta-estudio" class="vd-status" data-v="estudioResumo" role="status" hidden></p>
                  </div>
                </div>
              </section>
              <section class="vd-passo">
                <h2><i>2</i>Confira os arquivos</h2>
                <p class="vd-status" data-v="semArquivos">Os arquivos da pasta do vídeo aparecem aqui para você marcar o que a IA pode usar.</p>
                <div data-v="lugarArquivos"></div>
              </section>
              <section class="vd-passo">
                <h2><i>3</i>Escreva o pedido na caixa e envie</h2>
                <p class="vd-status">Na caixa você escolhe a IA, anexa referências e dita por voz.</p>
                <details class="vd-detalhe" data-v="ajustes">
                  <summary>Mais opções<small>nome, formato, skill, roteiro do Trello ou do Notion</small></summary>
                  <div class="vd-fields">
                    <label class="vd-field" data-v="nomeCampo"><span>Nome da edição</span><input data-v="nome" maxlength="120" placeholder="Se vazio, usa o nome da pasta"></label>
                    <label class="vd-field"><span>Skill</span><select data-v="skill"></select></label>
                    <label class="vd-field"><span>Formato</span><input data-ajuste="formato" maxlength="240" placeholder="Ex.: vertical 9:16"></label>
                    <label class="vd-field"><span>Duração</span><input data-ajuste="duracao" maxlength="240" placeholder="Ex.: até 45 segundos"></label>
                    <label class="vd-field"><span>Legenda</span><input data-ajuste="legenda" maxlength="240" placeholder="Ex.: português, com destaque"></label>
                    <label class="vd-field"><span>Trilha</span><input data-ajuste="trilha" maxlength="240" placeholder="Ex.: instrumental leve"></label>
                  </div>
                  <p class="vd-status">As skills são as deste computador. Nada disso vai junto com o MyLoot.</p>
                  <div class="vd-fields" data-v="setup">
                    <label class="vd-field"><span>Roteiro</span><select data-v="tipo"><option value="">Só o que eu escrever</option><option value="trello">De um cartão do Trello</option><option value="notion">De uma página do Notion</option></select></label>
                    <label class="vd-field" hidden><span data-v="grupoNome"></span><select data-v="grupo"></select></label>
                    <label class="vd-field" hidden><span data-v="listaNome">Lista</span><select data-v="lista"></select></label>
                    <label class="vd-field" hidden><span>Buscar</span><input data-v="busca" type="search"></label>
                    <label class="vd-field" hidden><span data-v="itemNome"></span><select data-v="item"></select></label>
                    <div data-v="conexao" hidden></div>
                  </div>
                  <div data-v="lugarFonte"></div>
                  <label class="vd-marca" data-v="copiarCampo" hidden><input data-v="copiarOriginais" type="checkbox"> Copiar os anexos do cartão para a pasta do vídeo</label>
                </details>
                <button type="button" class="btn ghost sm vd-limpar" data-v="limpar" hidden>Limpar tudo e recomeçar</button>
              </section>
            </div>
            <details class="vd-detalhe vd-resumo" data-v="resumo" hidden>
              <summary data-v="resumoTitulo">Pastas e arquivos</summary>
              <dl class="vd-dados" data-v="pastasSalvas"></dl>
              <div data-v="lugarResumo"></div>
            </details>
            <div class="vd-log" data-v="chat" role="log" aria-live="polite" aria-label="Conversa da edição" hidden></div>
            <section class="vd-cartao" data-v="passo" role="status" hidden></section>
          </div>
        </div>
        <div class="ia-compor vd-compor">
          <div class="ia-aviso vd-aviso" data-v="aviso" role="status" hidden></div>
          <div class="ia-aviso" data-v="semIA" hidden><span>Nenhuma IA conectada neste computador.</span></div>
          <div data-v="caixa" hidden></div>
          <div class="vd-fields" data-v="modelos" hidden>
            <label class="vd-field"><span>IA</span><select data-v="perfil"></select></label>
            <label class="vd-field"><span>Modelo</span><select data-v="modelo"></select></label>
            <label class="vd-field"><span>Esforço</span><select data-v="esforco"></select></label>
            <label class="vd-field"><span>Permissões</span><select data-v="modo"></select></label>
          </div>
          <label class="vd-field" data-v="dir"><span>Direção</span><textarea data-v="direcao" rows="3" maxlength="12000" placeholder="Como você quer que o vídeo fique?"></textarea></label>
          <button type="button" class="btn" data-v="comecar">Pedir a edição</button>
          <form class="vd-field" data-v="extra" hidden>
            <label class="vd-field"><span>Mensagem para a IA</span><textarea data-v="mensagem" rows="2" maxlength="12000"></textarea></label>
            <button type="submit" class="btn ghost sm">Enviar mensagem</button>
          </form>
          <div class="ia-status" data-v="statusIA" role="status"></div>
          <button type="button" class="btn ghost sm" data-v="recuperarFila" hidden>Acrescentar pedido guardado à caixa</button>
          <button type="button" class="btn ghost sm" data-v="confirmarFila" hidden>Já recuperei este pedido</button>
        </div>
      </div>
      <aside class="vd-resultado" aria-label="Vídeo e mudanças">
        <div class="vd-resultado-h">
          <h3 data-v="estado">Vídeo</h3><output data-v="tempo"></output>
          <button type="button" class="icon-btn vd-fecha" data-fecha aria-label="Fechar o vídeo" title="Fechar o vídeo"><span data-ic="fechar|✕"></span></button>
        </div>
        <div class="vd-resultado-c">
          <div class="vd-preview">
            <p data-v="espera">Os quadros aparecem aqui enquanto o vídeo é feito.</p>
            <img alt="Quadro da edição" data-v="img" hidden>
            <video data-v="player" controls playsinline preload="metadata" hidden></video>
          </div>
          <p data-v="erroCopia" role="status" hidden></p>
          <progress max="1" data-v="progress" aria-label="Andamento do vídeo" hidden></progress>
          <label class="vd-field vd-versao" hidden><span>Versão</span><select data-v="saida"></select></label>
          <div class="vd-actions">
            <button type="button" class="btn ghost sm" data-v="freeze" hidden>Congelar quadro</button>
            <button type="button" class="btn ghost sm" data-v="voltar" hidden>Voltar à prévia</button>
            <button type="button" class="btn ghost sm" data-v="abrirMP4" hidden>Abrir no player</button>
            <button type="button" class="btn ghost sm" data-v="mostrarMP4" hidden>Mostrar na pasta</button>
            <button type="button" class="btn ghost sm" data-v="entregar" hidden>Copiar para a pasta do vídeo</button>
            <button type="button" class="btn danger sm" data-v="cancel" hidden>Parar</button>
          </div>
          <p class="vd-dica" data-v="dicaPonto" hidden>Quer mudar um ponto? Clique num quadro ou pause o vídeo nele.</p>
          <div class="vd-tira" data-v="tira" role="group" aria-label="Quadros do vídeo" hidden></div>
          <details class="vd-detalhe" data-v="correcoes">
            <summary>Pedir mudança num ponto<small>um instante, um trecho ou o vídeo inteiro</small></summary>
            <label class="vd-field"><span>Onde</span><select data-v="escopo"><option value="instante">Neste instante</option><option value="trecho">Num trecho</option><option value="geral">No vídeo inteiro</option></select></label>
            <div class="vd-ponto" data-v="ponto" role="status" hidden><canvas data-v="pontoImg" aria-hidden="true"></canvas><span data-v="pontoT"></span></div>
            <div class="vd-fields">
              <label class="vd-field"><span>Início (segundos)</span><input data-v="t" type="number" step="0.1" min="0"></label>
              <label class="vd-field" hidden><span>Fim (segundos)</span><input data-v="tf" type="number" step="0.1" min="0"></label>
            </div>
            <label class="vd-field"><span>O que precisa mudar?</span><textarea data-v="pedido" rows="3" maxlength="12000"></textarea></label>
            <div class="vd-actions">
              <button type="button" class="btn sm" data-v="refazer">Aplicar agora</button>
              <button type="button" class="btn ghost sm" data-v="enfileirar">Guardar para depois</button>
            </div>
          </details>
          <ul class="vd-pedidos" data-v="pedidos"></ul>
        </div>
      </aside>
      <details class="vd-detalhe vd-inventario" data-v="arquivos" hidden open>
        <summary><output data-v="contagem" role="status"></output></summary>
        <div class="vd-files">
          <div class="vd-files-h" data-v="todosArquivos">
            <button type="button" class="btn ghost sm" data-v="marcarTudo">Marcar todos</button>
            <button type="button" class="btn ghost sm" data-v="desmarcarTudo">Desmarcar todos</button>
            <button type="button" class="btn ghost sm" data-v="addArquivos">Acrescentar arquivos</button>
          </div>
          <input type="search" data-v="buscarArquivo" aria-label="Buscar arquivo" placeholder="Buscar arquivo">
          <p class="vd-status" data-v="notaArquivos" hidden></p>
          <ul class="vd-file-groups" data-v="fileList"></ul>
        </div>
      </details>
      <details class="vd-detalhe" data-v="detalhes" hidden>
        <summary data-v="titulo">Material da fonte</summary>
        <pre class="vd-sample" data-v="roteiro"></pre>
        <ul class="vd-checks" data-v="anexos"></ul>
      </details>`;
    for (const n of el.querySelectorAll('[data-ic]')) n.replaceWith(icone(...n.dataset.ic.split('|')));
    const v = Object.fromEntries([...el.querySelectorAll('[data-v]')].map((n) => [n.dataset.v, n]));
    let fonte, grupos, itens = [], versaoFonte = 0, grupoVersao = 0, itemVersao = 0, skillVersao = 0, pastaSugerida;
    let job, e, pedidos = [], entregas = [], quadro, exibido, congelado, assistindo, stream, usando = false, bloqueado = false, carregar = 0;
    let intent, fila, lendoChat = false, ultimoEvento = 0, chatId, chatReady = false, chatBoot, perfis = [], catalogo, abrirChat, entregaSelo = '';
    let runAtivo, turnoExtra, cancelamento, cancelamentoEnviado, validacaoPasta = 0, validacaoEstudio = 0, pastaSumiu = false;
    let leituraPasta, pastaValidada, limiteArquivos, arquivos = new Map(), marcados = new Set(), soltos = [], jobs = [];
    let mensagens = new Map(), aprovacoes = new Map(), participantes = new Map(), passos = null;
    let compositor, escolhaManual = false, seloPasso = '', seloAviso = '', assistiu = '', abrindoEdicao = false;
    const chat = M.videoChat();
    const req = (rota, dados) => api(url + rota, dados);
    const apiJob = (acao, dados, j = job) => req('/jobs/' + j.id + acao, dados);
    function avisar(texto = '', erro = false) {
      v.aviso.hidden = !texto;
      v.aviso.classList.toggle('vd-error', erro);
      if (!texto) { v.aviso.replaceChildren(); return; }
      const fechar = botaoIcone('fechar', '✕', 'Fechar aviso', () => avisar());
      v.aviso.replaceChildren(elemento('span', texto), fechar);
    }
    const seguro = (fn) => async () => { try { await fn(); } catch (erro) { avisar(erro.message, true); } };
    const acao = (fn) => seguro(async () => {
      if (bloqueado) return;
      bloqueado = true;
      avisar();
      estadoCaixa();
      try { await fn(); } finally { bloqueado = false; estadoCaixa(); }
    });
    const campo = (n, mostrar) => { v[n].parentElement.hidden = !mostrar; };
    const origem = () => v.tipo.value;
    const perfisProntos = () => perfis.filter((p) => ['ready', 'unknown'].includes(p.status));
    const lembrar = (id) => guarda.gravar('ml-video-edicao', id);
    v.estudio.value = guarda.ler('ml-video-estudio');

    // ---------- gavetas (tela estreita) ----------
    function gaveta(qual = '') {
      if (qual) el.dataset.gaveta = qual; else delete el.dataset.gaveta;
      const alvo = qual && el.querySelector(qual === 'lado' ? '.vd-lado .vd-fecha' : '.vd-resultado .vd-fecha');
      if (alvo?.offsetParent) alvo.focus();
    }
    for (const n of el.querySelectorAll('[data-fecha]')) n.onclick = () => gaveta();
    v.menu.onclick = () => gaveta('lado');
    v.verVideo.onclick = () => gaveta('video');
    el.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && el.dataset.gaveta) { ev.stopPropagation(); gaveta(); v.menu.focus(); } });
    new ResizeObserver(([x]) => {
      const l = x.contentRect.width;
      if (l) el.dataset.l = l < 800 ? 'p' : l < 1080 ? 'm' : 'g';
    }).observe(el);

    // ---------- rascunhos: o que foi escrito e escolhido volta depois de recarregar ou trocar de edição ----------
    const CHAVE = 'ml-video-rascunho';
    let esperaRascunho, carregandoRascunho = true;
    const rascunhos = () => { try { const r = JSON.parse(guarda.ler(CHAVE) || '{}'); return r && typeof r === 'object' ? r : {}; } catch (_) { return {}; } };
    const chaveAtual = () => job?.id || 'novo';
    function gravarRascunho() {
      clearTimeout(esperaRascunho);
      if (carregandoRascunho) return;
      const L = rascunhos(), chave = chaveAtual();
      const r = { texto: compositor ? compositor.texto() : v.direcao.value, anexos: compositor?.anexos() || [] };
      if (!job) {
        Object.assign(r, { nome: v.nome.value, pasta: pastaValidada || caminhoColado(v.pasta.value), skill: v.skill.value,
          ajustes: Object.fromEntries([...el.querySelectorAll('[data-ajuste]')].map((c) => [c.dataset.ajuste, c.value])),
          sim: [...arquivos.values()].filter((a) => !a.marcado && marcados.has(a.caminho)).map((a) => a.caminho),
          nao: [...arquivos.values()].filter((a) => a.marcado && !marcados.has(a.caminho)).map((a) => a.caminho),
          soltos: soltos.map((a) => a.caminho) });
      }
      const erro = erroGuardado();
      if (erro && devolvidos.has(job.id + idErro(erro))) r.erroDevolvido = idErro(erro);
      if (job && v.pedido.value.trim()) r.ponto = { texto: v.pedido.value, escopo: v.escopo.value, t: v.t.value, tf: v.tf.value, rev: assistindo || null };
      const vazio = !r.texto.trim() && !r.anexos.length && !r.nome && !r.pasta && !r.ponto && !Object.values(r.ajustes || {}).some(Boolean);
      if (vazio) delete L[chave]; else L[chave] = r;
      guarda.gravar(CHAVE, Object.keys(L).length ? JSON.stringify(L) : '');
      v.limpar.hidden = !!job || vazio;
    }
    const rascunho = () => { clearTimeout(esperaRascunho); esperaRascunho = setTimeout(gravarRascunho, 250); };
    function esquecer(chave) {
      const L = rascunhos();
      delete L[chave];
      guarda.gravar(CHAVE, Object.keys(L).length ? JSON.stringify(L) : '');
    }
    function definirCaixa(r) {
      if (compositor) { compositor.definirTexto(r?.texto || ''); compositor.definirAnexos(r?.anexos || [], chaveAtual()); }
      else v.direcao.value = r?.texto || '';
    }
    async function restaurarNovo() {
      const r = rascunhos().novo, n = carregar;
      carregandoRascunho = true;
      try {
        v.nome.value = r?.nome || ''; v.pasta.value = r?.pasta || '';
        for (const c of el.querySelectorAll('[data-ajuste]')) c.value = r?.ajustes?.[c.dataset.ajuste] || '';
        soltos = []; leituraPasta = null; arquivos = new Map(); marcados = new Set();
        if (!compositor?.texto().trim()) definirCaixa(r); // não apaga o que já foi digitado enquanto a tela abria
        desenharArquivos();
        const valida = await validarPasta();
        if (n !== carregar || job) return;
        if (valida && r?.soltos?.length) {
          const d = await req('/arquivos/validar', { caminhos: r.soltos, pasta: pastaValidada }).catch(() => ({ arquivos: [] }));
          if (n !== carregar || job) return;
          for (const a of d.arquivos) if (!arquivos.has(a.caminho)) { soltos.push(a); arquivos.set(a.caminho, a); if (a.marcado) marcados.add(a.caminho); }
        }
        for (const c of r?.sim || []) if (arquivos.has(c)) marcados.add(c);
        for (const c of r?.nao || []) marcados.delete(c);
        desenharArquivos();
        await skills().catch(() => {});
        if (r?.skill && [...v.skill.options].some((o) => o.value === r.skill)) v.skill.value = r.skill;
      } finally { if (n === carregar) carregandoRascunho = false; }
      v.limpar.hidden = !!job || !r;
    }
    addEventListener('pagehide', gravarRascunho);
    for (const n of [v.nome, v.direcao, ...el.querySelectorAll('[data-ajuste]')]) n.addEventListener('input', rascunho);
    v.skill.addEventListener('change', rascunho);

    // ---------- roteiro do Trello ou do Notion ----------
    function limparFonte() {
      fonte = null;
      v.detalhes.hidden = true;
      v.anexos.replaceChildren();
      if (pastaSugerida && v.pasta.value === pastaSugerida) {
        v.pasta.value = '';
        seguro(validarPasta)();
      }
      pastaSugerida = null;
      v.copiarCampo.hidden = true;
      v.copiarOriginais.checked = false;
    }
    function preencherItens() {
      const busca = v.busca.value.trim().toLocaleLowerCase('pt-BR');
      opcoes(v.item, origem() === 'trello' ? 'Escolha um cartão' : 'Escolha uma página', itens.filter((x) =>
        (!v.lista.value || x.lista === v.lista.value) && (x.titulo || x.nome).toLocaleLowerCase('pt-BR').includes(busca)
      ).map((x) => ({ ...x, nome: (x.nome || x.titulo) + (x.anexos ? ' · ' + x.anexos + ' anexo(s)' : '') + (x.desc ? ' ≡' : '') + (x.check?.[1] ? ' ☑' : '') })), v.item.value);
    }
    v.tipo.onchange = seguro(async () => {
      const tipo = origem(), versao = ++versaoFonte;
      grupoVersao++; itemVersao++;
      limparFonte();
      avisar();
      itens = []; v.busca.value = ''; v.lista.value = '';
      for (const n of ['grupo', 'lista', 'busca', 'item']) campo(n, false);
      v.conexao.hidden = true;
      if (!tipo) return;
      avisar('Buscando no ' + (tipo === 'trello' ? 'Trello' : 'Notion') + '…');
      try {
        grupos = await api(tipo === 'trello' ? '/api/trello/quadros' : '/api/notion/lista');
        if (versao !== versaoFonte) return;
        v.grupoNome.textContent = tipo === 'trello' ? 'Quadro' : 'Base do Notion';
        v.itemNome.textContent = tipo === 'trello' ? 'Cartão' : 'Página do Notion';
        const antiga = tipo === 'trello' && guarda.ler('ml-video-quadro');
        opcoes(v.grupo, tipo === 'trello' ? 'Escolha um quadro' : 'Páginas soltas', tipo === 'trello' ? grupos.quadros : grupos.bases, antiga);
        campo('grupo', true);
        avisar();
        await v.grupo.onchange();
      } catch (erro) {
        if (versao !== versaoFonte) return;
        v.conexao.replaceChildren(botao(tipo === 'trello' ? 'Abrir conexão do Trello' : 'Abrir conexão do Notion', () => M.go(tipo)));
        v.conexao.hidden = false;
        throw erro;
      }
    });
    v.grupo.onchange = seguro(async () => {
      const versao = ++grupoVersao, tipo = origem(), id = v.grupo.value;
      itemVersao++; limparFonte(); campo('item', false); campo('lista', false); campo('busca', false);
      v.lista.replaceChildren(); v.busca.value = '';
      if (tipo === 'trello' && !id) return;
      if (tipo === 'trello') {
        const d = await api('/api/trello/quadro?id=' + encodeURIComponent(id));
        if (versao !== grupoVersao) return;
        guarda.gravar('ml-video-quadro', id);
        v.listaNome.textContent = 'Lista';
        opcoes(v.lista, 'Todas as listas', d.listas);
        itens = d.cartoes;
        campo('lista', true);
      } else {
        const d = id ? await api('/api/notion/base?id=' + encodeURIComponent(id)) : null;
        if (versao !== grupoVersao) return;
        itens = d ? d.linhas : grupos.paginas;
        const prop = d?.props?.find((p) => p.tipo === 'status');
        if (prop && prop.opcoes.length) {
          itens = itens.map((x) => ({ ...x, lista: x.props?.[prop.nome]?.nome }));
          v.listaNome.textContent = prop.nome;
          opcoes(v.lista, 'Todos os estados', prop.opcoes.map((o) => ({ id: o.nome, nome: o.nome })));
          campo('lista', true);
        }
      }
      campo('busca', true); campo('item', true); preencherItens();
    });
    v.lista.onchange = v.busca.oninput = () => {
      const antes = v.item.value;
      preencherItens();
      if (v.item.value !== antes) v.item.onchange();
    };
    function mostrarFonte(c) {
      v.titulo.textContent = c.titulo;
      v.roteiro.textContent = c.roteiroTexto || 'Sem roteiro no cartão.';
      v.anexos.replaceChildren(...c.anexos.map((a) => {
        const li = elemento('li'), label = elemento('label'), cb = elemento('input');
        cb.type = 'checkbox'; cb.value = a.id; cb.checked = a.upload;
        label.append(cb, document.createTextNode(a.nome + (a.upload ? '' : ' (link)')));
        li.append(label); return li;
      }));
      v.detalhes.hidden = false;
    }
    v.item.onchange = seguro(async () => {
      const versao = ++itemVersao, id = v.item.value;
      limparFonte();
      avisar();
      if (!id) return;
      avisar('Carregando roteiro e anexos…');
      const c = await req('/fonte/cartao?tipo=' + origem() + '&id=' + encodeURIComponent(id));
      if (versao !== itemVersao) return;
      fonte = c;
      mostrarFonte(c);
      if (c.subpaginas.length) v.anexos.prepend(...c.subpaginas.map((p) => {
        const li = elemento('li');
        li.append(botao('Abrir ' + p.nome, () => {
          if (!Array.from(v.item.options).some((o) => o.value === p.id)) v.item.add(new Option(p.nome, p.id));
          v.item.value = p.id; v.item.onchange();
        }));
        return li;
      }));
      if (!v.pasta.value && c.pastasDetectadas[0]) v.pasta.value = pastaSugerida = c.pastasDetectadas[0];
      await validarPasta();
      avisar(c.pastasNaoEncontradas?.length ? 'A pasta citada na fonte não está neste computador. Escolha a pasta deste vídeo.' : '');
    });
    async function skills() {
      const versao = ++skillVersao;
      const d = await req('/skills?pasta=' + encodeURIComponent(caminhoColado(v.pasta.value)) + '&estudio=' + encodeURIComponent(caminhoColado(v.estudio.value)));
      if (versao !== skillVersao) return;
      const anterior = v.skill.value;
      v.skill.replaceChildren(new Option('Sem skill (direção livre)', ''));
      for (const ehVideo of [true, false]) {
        const g = elemento('optgroup'); g.label = ehVideo ? 'Vídeo e criação' : 'Outras skills';
        for (const s of d.skills.filter((s) => s.ehVideo === ehVideo)) {
          const o = new Option(s.nome + ' · ' + s.origem, s.id); o.title = s.descricao; g.append(o);
        }
        if (g.children.length) v.skill.append(g);
      }
      if (d.skills.some((s) => s.id === anterior)) v.skill.value = anterior;
    }

    // ---------- pastas e arquivos ----------
    const tipoArquivo = { video: 'Vídeos', audio: 'Áudios', imagem: 'Imagens', texto: 'Roteiros e textos', outro: 'Outros' };
    const dataArquivo = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short' });
    const numero = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
    const tamanho = (n) => n < 1024 ? n + ' B' : n < 1024 ** 2 ? numero.format(n / 1024) + ' KB' : n < 1024 ** 3 ? numero.format(n / 1024 ** 2) + ' MB' : numero.format(n / 1024 ** 3) + ' GB';
    function contarArquivos() {
      v.contagem.textContent = job ? (marcados.size === 1 ? '1 arquivo escolhido' : marcados.size + ' arquivos escolhidos') :
        arquivos.size ? marcados.size + ' de ' + arquivos.size + ' vão para a IA' : 'Nenhum arquivo nesta pasta';
      pintarPastas();
    }
    function pintarPastas() {
      const pronta = !job && !!pastaValidada;
      v.semArquivos.hidden = pronta;
      v.pastaNome.hidden = !pronta; v.pastaNome.textContent = pronta ? nomePasta(pastaValidada) : '';
      v.pastaNome.closest('.vd-pasta').classList.toggle('ok', pronta);
      v.pastaEscolher.textContent = pronta ? 'Trocar pasta' : 'Escolher pasta';
      v.pastaEscolher.classList.toggle('ghost', pronta);
      const estudio = caminhoColado(v.estudio.value), ruim = v.estudio.getAttribute('aria-invalid') === 'true';
      v.estudioNome.hidden = !estudio || ruim; v.estudioNome.textContent = nomePasta(estudio);
      v.estudioNome.closest('.vd-pasta').classList.toggle('ok', !v.estudioNome.hidden);
      v.estudioEscolher.textContent = estudio ? 'Trocar pasta' : 'Escolher pasta';
      v.estudioTirar.hidden = !estudio;
      pintarStatus();
    }
    function marcar(L, valor) {
      for (const a of L) {
        if (valor) marcados.add(a.caminho); else marcados.delete(a.caminho);
      }
      for (const input of v.fileList.querySelectorAll('input[type=checkbox]')) input.checked = marcados.has(input.value);
      contarArquivos();
      rascunho();
    }
    function desenharArquivos() {
      v.fileList.replaceChildren();
      v.todosArquivos.hidden = !!job;
      v.buscarArquivo.hidden = arquivos.size < 9;
      const busca = v.buscarArquivo.hidden ? '' : v.buscarArquivo.value.trim().toLocaleLowerCase('pt-BR');
      for (const [tipo, rotulo] of Object.entries(tipoArquivo)) {
        const grupo = [...arquivos.values()].filter((a) => a.tipo === tipo);
        const visiveis = grupo.filter((a) => a.relativo.toLocaleLowerCase('pt-BR').includes(busca));
        if (!visiveis.length) continue;
        const li = elemento('li'), h = elemento('div'), lista = elemento('ul');
        h.className = 'vd-file-heading';
        h.append(elemento('strong', rotulo), elemento('small', String(grupo.length)));
        if (!job && grupo.length > 1) {
          const marcarTipo = botao('Marcar', () => marcar(grupo, true)), desmarcarTipo = botao('Desmarcar', () => marcar(grupo, false));
          marcarTipo.className = desmarcarTipo.className = 'vd-link';
          marcarTipo.setAttribute('aria-label', 'Marcar todos em ' + rotulo);
          desmarcarTipo.setAttribute('aria-label', 'Desmarcar todos em ' + rotulo);
          h.append(marcarTipo, desmarcarTipo);
        }
        for (const a of visiveis) {
          const item = elemento('li'), label = elemento(job ? 'div' : 'label'), nome = elemento('span', a.externo ? nomePasta(a.caminho) : a.relativo);
          label.className = 'vd-file'; label.title = a.caminho;
          if (!job) {
            const c = elemento('input');
            c.type = 'checkbox'; c.value = a.caminho; c.checked = marcados.has(a.caminho);
            c.onchange = () => marcar([a], c.checked);
            label.append(c);
          }
          label.append(nome, elemento('small', (a.externo ? 'de outra pasta · ' : '') + tamanho(a.tamanho) + ' · ' + dataArquivo.format(new Date(a.data))));
          item.append(label); lista.append(item);
        }
        li.append(h, lista); v.fileList.append(li);
      }
      if (busca && !v.fileList.children.length) v.fileList.append(elemento('li', 'Nenhum arquivo com esse nome.'));
      contarArquivos();
    }
    function avisoPasta(campo, resumo, msg, erro = false) {
      campo.setAttribute('aria-invalid', String(erro));
      resumo.hidden = !msg; resumo.textContent = msg;
      resumo.classList.toggle('vd-error', erro);
    }
    async function validarPasta() {
      const entrada = caminhoColado(v.pasta.value), versao = ++validacaoPasta;
      const estaAtual = () => !job && versao === validacaoPasta && entrada === caminhoColado(v.pasta.value);
      if (!entrada) {
        pastaValidada = null; v.arquivos.hidden = true; v.copiarCampo.hidden = true;
        avisoPasta(v.pasta, v.pastaResumo, '');
        pintarPastas();
        return false;
      }
      if (entrada !== leituraPasta) avisoPasta(v.pasta, v.pastaResumo, 'Lendo os arquivos…');
      const estudio = caminhoColado(v.estudio.value);
      const d = await req('/pasta/arquivos', { caminho: entrada, ...(estudio ? { fora: estudio } : {}) }).catch((erro) => ({ erro: erro.message }));
      if (!estaAtual()) return false;
      const valido = !!d.caminho;
      pastaValidada = valido ? d.caminho : null;
      v.arquivos.hidden = !valido;
      v.copiarCampo.hidden = !valido || !fonte?.anexos.length;
      v.copiarOriginais.checked &&= !v.copiarCampo.hidden;
      if (!valido) { // a última leitura fica: se a falha passar, as marcações voltam
        avisoPasta(v.pasta, v.pastaResumo, d.erro || 'Não consegui ler esta pasta.', true);
        pintarPastas();
        return false;
      }
      v.pasta.value = d.caminho;
      const mesma = leituraPasta === d.caminho;
      if (!mesma) { soltos = []; v.buscarArquivo.value = ''; v.arquivos.open = true; }
      const anteriores = arquivos, selecao = marcados;
      arquivos = new Map([...d.arquivos, ...soltos.filter((a) => !d.arquivos.some((x) => x.caminho === a.caminho))].map((a) => [a.caminho, a]));
      marcados = new Set([...arquivos.values()].filter((a) => mesma && anteriores.has(a.caminho) ? selecao.has(a.caminho) : a.marcado).map((a) => a.caminho));
      leituraPasta = d.caminho;
      limiteArquivos = d.limites.arquivos;
      const nota = [
        d.cortes.includes('quantidade') && (d.total > d.arquivos.length ? 'A pasta tem ' + numero.format(d.total) + ' arquivos ou mais. ' : 'A pasta é muito grande. ') +
          'A lista mostra ' + numero.format(d.arquivos.length) + ', com as mídias primeiro. Uma pasta só deste vídeo funciona melhor.',
        d.cortes.includes('profundidade') && 'Subpastas com mais de ' + d.limites.profundidade + ' níveis ficaram de fora.',
        d.cortes.includes('acesso') && 'Alguns itens não puderam ser lidos.',
      ].filter(Boolean).join(' ');
      v.notaArquivos.textContent = nota; v.notaArquivos.hidden = !nota;
      avisoPasta(v.pasta, v.pastaResumo, '');
      desenharArquivos();
      rascunho();
      await skills().catch(() => {});
      return true;
    }
    async function validarEstudio() {
      const entrada = caminhoColado(v.estudio.value), vez = ++validacaoEstudio;
      const d = entrada ? await req('/pasta/validar', { caminho: entrada, contar: false }) : null;
      if (job || vez !== validacaoEstudio || entrada !== caminhoColado(v.estudio.value)) return;
      if (d && (!d.ok || mesmaPasta(d.caminho, pastaValidada))) {
        avisoPasta(v.estudio, v.estudioResumo, d.ok ? 'Escolha uma pasta diferente da pasta do vídeo.' : d.mensagem, true);
        pintarPastas();
        return;
      }
      if (d) v.estudio.value = d.caminho;
      avisoPasta(v.estudio, v.estudioResumo, '');
      guarda.gravar('ml-video-estudio', v.estudio.value);
      pintarPastas();
      await skills();
      return d?.caminho || '';
    }
    // o que está dentro da pasta do estúdio não conta como gravação do vídeo
    async function trocouEstudio() { await validarEstudio(); if (!job && pastaValidada) await validarPasta(); }
    v.pasta.oninput = () => {
      ++validacaoPasta; pastaValidada = null; v.arquivos.hidden = true;
      avisar(); avisoPasta(v.pasta, v.pastaResumo, '');
      pintarPastas();
      rascunho();
    };
    v.estudio.oninput = () => { ++validacaoEstudio; avisar(); avisoPasta(v.estudio, v.estudioResumo, ''); pintarPastas(); };
    v.pasta.onchange = seguro(async () => { if (await validarPasta() && v.estudio.value) await validarEstudio(); });
    v.estudio.onchange = seguro(trocouEstudio);
    v.estudioTirar.onclick = seguro(async () => { v.estudio.value = ''; await trocouEstudio(); v.estudioEscolher.focus(); });
    function escolherPastaPara(campo, resumo, titulo) {
      return seguro(async () => {
        avisar();
        let p;
        try { p = await M.escolherPasta({ titulo, inicio: campo.value }); }
        catch (erro) { avisoPasta(campo, resumo, erro.message, true); return; }
        if (!p || job) return;
        campo.value = p;
        await campo.onchange();
      });
    }
    v.pastaEscolher.onclick = escolherPastaPara(v.pasta, v.pastaResumo, 'Escolher pasta do vídeo');
    v.estudioEscolher.onclick = escolherPastaPara(v.estudio, v.estudioResumo, 'Escolher pasta do estúdio');
    v.buscarArquivo.oninput = desenharArquivos;
    v.marcarTudo.onclick = () => marcar(arquivos.values(), true);
    v.desmarcarTudo.onclick = () => marcar(arquivos.values(), false);
    v.addArquivos.onclick = seguro(async () => {
      avisar();
      const base = pastaValidada, caminhos = await M.escolherArquivos({ titulo: 'Acrescentar arquivos ao vídeo', inicio: base });
      if (!caminhos.length || pastaValidada !== base || job) return;
      const d = await req('/arquivos/validar', { caminhos, pasta: base });
      if (pastaValidada !== base || job) return;
      const novos = d.arquivos.filter((a) => !arquivos.has(a.caminho));
      if (arquivos.size + novos.length > limiteArquivos) throw new Error('A lista comporta até ' + numero.format(limiteArquivos) + ' arquivos.');
      soltos.push(...novos);
      for (const a of novos) arquivos.set(a.caminho, a);
      for (const a of d.arquivos) marcados.add(a.caminho); // quem foi buscar o arquivo quer usá-lo
      desenharArquivos();
      rascunho();
    });
    v.limpar.onclick = acao(async () => {
      if (!await M.escolha('O pedido, os anexos e a seleção de arquivos desta nova edição saem da tela. As pastas e as edições salvas continuam iguais.',
        [{ k: 's', t: 'Limpar', perigo: true }], 'Limpar e recomeçar?')) return;
      esquecer('novo');
      carregandoRascunho = true;
      compositor?.definirTexto('');
      v.tipo.value = ''; await v.tipo.onchange();
      await restaurarNovo();
    });

    // ---------- IA: perfis, modelos e caixa ----------
    const nivel = { low: 'Baixo', medium: 'Médio', high: 'Alto', xhigh: 'Muito alto', max: 'Máximo' };
    function esforcos() {
      const m = catalogo?.models?.find((x) => x.id === v.modelo.value);
      const niveis = (m || catalogo?.inherited)?.efforts || [];
      opcoes(v.esforco, 'Esforço da ferramenta', niveis.map((x) => ({ id: x, nome: nivel[x] || x })),
        niveis.includes('medium') ? 'medium' : (m || catalogo?.inherited)?.defaultEffort);
    }
    v.modelo.onchange = esforcos;
    v.perfil.onchange = seguro(async () => {
      const pf = perfis.find((x) => x.id === v.perfil.value);
      catalogo = null;
      if (pf) {
        const op = await chat.opcoes(pf);
        if (v.perfil.value !== pf.id) return;
        catalogo = op;
      }
      opcoes(v.modelo, 'Padrão da ferramenta', (catalogo?.models || []).map((x) => ({ id: x.id, nome: x.label })));
      opcoes(v.modo, 'Automático', (catalogo?.modes || []).map((x) => ({ id: x.id, nome: x.label })), catalogo?.defaultModeId);
      esforcos();
    });
    async function conectar(atualizarPerfis = false) {
      if (chatReady && !atualizarPerfis) return;
      if (!chatBoot) chatBoot = (async () => {
        try {
          perfis = await chat.conectar(true, chatReady && !perfisProntos().length);
          const prontos = perfisProntos();
          opcoes(v.perfil, 'Escolha a IA', prontos.map((p) => ({ id: p.id, nome: p.label })), v.perfil.value || prontos[0]?.id);
          if (!v.perfil.value && prontos[0]) v.perfil.value = prontos[0].id;
          if (!compositor) await v.perfil.onchange();
          chatReady = true;
          v.modelos.hidden = !!job || !!compositor;
          compositor?.atualizar();
          estadoCaixa();
        } finally { chatBoot = null; }
      })();
      return chatBoot;
    }
    const entrarNaConta = botao('Conectar uma IA', () => { if (M.iaContas) M.iaContas(); else M.go('ia'); }, '');
    v.semIA.append(entrarNaConta);
    // quem foi entrar na conta em outra janela volta com a lista atualizada
    addEventListener('focus', () => { if (el.isConnected && chatReady && !perfisProntos().length) conectar(true).catch(() => {}); });
    async function listaJobs() {
      let d;
      try { d = await req('/jobs'); }
      catch (erro) {
        const p = elemento('p', erro.message);
        p.className = 'ia-nada';
        v.projetos.replaceChildren(p, botao('Tentar de novo', () => listaJobs().catch(() => {})));
        throw erro;
      }
      jobs = d.jobs;
      const porPasta = new Map();
      for (const j of jobs) {
        const chave = j.pastaDoUsuario ? j.pastaTrabalho : '';
        if (!porPasta.has(chave)) porPasta.set(chave, []);
        porPasta.get(chave).push(j);
      }
      v.projetos.replaceChildren(...[...porPasta].map(([pasta, edicoes]) => {
        const bloco = elemento('section'), h = elemento('div'), nome = pasta ? nomePasta(pasta) || 'Projeto' : 'Sem pasta escolhida';
        h.className = 'ia-proj';
        const titulo = elemento('span');
        titulo.className = 'ia-proj-n'; titulo.title = pasta;
        titulo.append(icone('pasta', '📁'), nome);
        h.append(titulo);
        if (pasta) {
          const abrir = botaoIcone('abrir', '↗', 'Abrir pasta de ' + nome, seguro(() => req('/jobs/' + edicoes[0].id + '/abrir', { alvo: 'pasta' })));
          h.append(abrir);
        }
        bloco.append(h);
        for (const j of edicoes) {
          const linha = elemento('div'), abre = botao('', acao(async () => { gaveta(); await selecionarEdicao(j.id); }), ''), t = elemento('span', j.titulo);
          linha.className = 'ia-item' + (j.id === job?.id ? ' on' : '');
          abre.className = 'ia-abre'; abre.dataset.job = j.id; abre.title = j.titulo; t.className = 'ia-item-t';
          abre.append(t, elemento('small', 'v' + j.revisao + ' · ' + hora(j.atualizadoEm)));
          if (j.id === job?.id) abre.setAttribute('aria-current', 'true');
          linha.append(abre); bloco.append(linha);
        }
        return bloco;
      }));
      if (!jobs.length) {
        const p = elemento('p', 'Suas edições aparecem aqui.');
        p.className = 'ia-nada';
        v.projetos.append(p);
      }
    }
    const iaRodando = () => !!runAtivo || !!turnoExtra || !!(job?.execucao?.rev === e?.rev && job?.execucao?.runId && !job.execucao.fim) ||
      !!job?.turnosExtras?.some((t) => t.rev === e?.rev && !t.fim);
    const devolvidos = new Set();
    const erroGuardado = () => job?.errosFilaAnteriores?.[0] || job?.erroFila;
    const idErro = (erro) => erro.id || JSON.stringify(erro.pedido);
    const textoDevolvido = (erro) => erro.texto ?? (erro.pedido.direcao || pedidos.find((p) => p.id === erro.pedido.pedidoId)?.texto || job.direcao || '');
    function recuperarFila() {
      const erro = erroGuardado();
      if (!erro || !compositor) return;
      const p = erro.pedido, anterior = compositor.texto();
      const texto = textoDevolvido(erro);
      const anexos = compositor.anexos();
      for (const id of p.anexos || []) if (!anexos.some((a) => a.id === id)) anexos.push({ id, name: 'Anexo do pedido' });
      if (anexos.length > 20) { avisar('A caixa comporta 20 anexos. Envie o rascunho atual e depois recupere o pedido guardado.', true); return; }
      definirCaixa({ texto: anterior.includes(texto) ? anterior : anterior ? anterior + '\n\n' + texto : texto, anexos });
      devolvidos.add(job.id + idErro(erro));
      gravarRascunho(); estadoCaixa();
    }
    v.recuperarFila.onclick = recuperarFila;
    v.confirmarFila.onclick = acao(async () => {
      const j = job, d = await apiJob('/recuperado', { id: idErro(erroGuardado()) }, j);
      if (job?.id === j.id) atualizar(d);
    });
    function estadoCaixa() {
      const erro = erroGuardado(), devolvido = erro && devolvidos.has(job.id + idErro(erro));
      v.recuperarFila.hidden = !erro || !compositor;
      v.confirmarFila.hidden = !devolvido;
      if (erro && !devolvido && compositor && !bloqueado && !abrindoEdicao && !carregandoRascunho && !intent &&
          !compositor.texto() && !compositor.anexos().length) recuperarFila();
      const rodando = !!intent || !!job?.esperaVideo || iaRodando() || ['parando', 'running'].includes(e?.estado);
      const iaDisponivel = perfisProntos().length > 0;
      v.semIA.hidden = !chatReady || iaDisponivel;
      compositor?.estado({ ocupado: bloqueado, rodando, bloqueado: !iaDisponivel || abrindoEdicao,
        motivo: abrindoEdicao ? 'Abrindo a edição…' : chatReady ? 'Conecte uma IA para enviar.' : 'Procurando as IAs deste computador…' });
      pintarStatus(); desenharPasso();
    }
    function pintarStatus() {
      let t = '';
      if (job?.esperaVideo) t = job.avisoFila || 'Pedido na fila' + (fila ? ' · ' + fila + (fila === 1 ? ' edição à frente' : ' edições à frente') : '') + '. Ele começa mesmo com esta tela fechada.';
      else if (erroGuardado() && !intent) t = erroGuardado().mensagem;
      else if (intent) t = intent.espera ? 'Esperando a IA terminar a resposta anterior…' : fila ? 'Na fila: ' + (fila > 1 ? 'há ' + fila + ' edições na frente.' : 'outra edição está sendo feita.') : 'Enviando o pedido…';
      else if (usando || (bloqueado && e?.estado === 'idle')) t = 'Enviando o pedido…';
      else if (e?.estado === 'parando') t = 'Parando…';
      else if (aprovacoes.size) t = 'A IA espera a sua resposta.';
      else if (iaRodando()) t = e?.estado === 'done' ? 'Vídeo pronto. A IA está terminando a resposta…' : 'A IA está trabalhando…';
      else if (e?.estado === 'running') t = 'O vídeo está sendo montado…';
      else if (!job) t = !pastaValidada ? 'Falta escolher a pasta do vídeo.' : 'A IA recebe ' + (marcados.size === 1 ? '1 arquivo' : marcados.size + ' arquivos') +
        (caminhoColado(v.estudio.value) ? ' e a pasta do estúdio.' : '.');
      if (v.statusIA.textContent !== t) v.statusIA.textContent = t;
      v.statusIA.classList.toggle('vivo', !!job && !!t);
    }
    function montarCaixa() {
      if (compositor || !M.compositor) return;
      compositor = M.compositor({
        rotulo: 'Pedido da edição', placeholder: 'Como você quer que o vídeo fique?', rotuloEnviar: 'Pedir a edição',
        mencoes: false, anexos: true, vozVivo: false,
        perfis: () => perfis, catalogo: chat.opcoes, enviarAnexo: chat.enviarAnexo, miniatura: chat.miniatura,
        chaveEscolha: 'ml-video-compositor', aoMudar: () => { escolhaManual = true; },
        travado: () => (iaRodando() ? 'Espere a resposta terminar para trocar modelo e ajustes.' : ''),
        aoTexto: rascunho,
        aoAnexoFora: (chave, a) => {
          const L = rascunhos(), r = L[chave] || { texto: '', anexos: [] };
          r.anexos = [...(r.anexos || []), a]; L[chave] = r;
          guarda.gravar(CHAVE, JSON.stringify(L));
        },
        aoEnviar: async ({ texto, escolha, anexos = [] }) => {
          if (bloqueado || abrindoEdicao) return false;
          bloqueado = true;
          avisar();
          estadoCaixa();
          try {
            const j = job, erro = erroGuardado(), ids = anexos.map((a) => a.id);
            const guardado = erro && textoDevolvido(erro);
            const recuperado = erro && devolvidos.has(j.id + idErro(erro)) && (guardado || erro.pedido.anexos?.length)
              && texto.includes(guardado) && (erro.pedido.anexos || []).every((id) => ids.includes(id));
            const enviado = await enviarPedido(texto, escolha, ids);
            if (enviado && recuperado) {
              try {
                const d = await apiJob('/recuperado', { id: idErro(erro) }, j);
                if (job?.id === j.id) atualizar(d);
              } catch { avisar('Pedido enviado. Confirme a recuperação pelo botão para retirar o aviso anterior.', true); }
            }
            return enviado;
          }
          catch (erro) { avisar(erro.message, true); return false; }
          finally { bloqueado = false; estadoCaixa(); }
        },
        aoParar: acao(parar),
      });
      const anterior = v.direcao.value;
      if (anterior) compositor.definirTexto(anterior);
      v.caixa.append(compositor.el); v.caixa.hidden = false;
      v.modelos.hidden = v.dir.hidden = v.comecar.hidden = v.extra.hidden = true;
      estadoCaixa();
    }

    // ---------- vídeo, versões e pedidos ----------
    // o próximo passo da edição, logo depois da conversa
    // como terminou a última conversa desta versão que ainda não tem vídeo
    const semVideo = () => e?.estado === 'failed' && e.semVideo && ((job?.turnosExtras || []).filter((t) => t.rev === e.rev && t.fim).at(-1)?.fim || e.semVideo);
    function situacao() {
      if (job && intent?.adiado) return { t: 'Seu pedido está esperando a vez.', d: intent.texto.length > 300 ? intent.texto.slice(0, 300) + '…' : intent.texto };
      if (!job || !e || abrindoEdicao || intent || usando) return null;
      const abrirBt = (rotulo, fn, classe) => botao(rotulo, fn, classe);
      if (job.erroEntrega) return { ruim: true, t: 'O MP4 está pronto, mas a cópia falhou.', d: job.erroEntrega,
        b: () => [abrirBt('Tentar copiar novamente', acao(async () => { await apiJob('/entregar', { rev: e.rev }); }))] };
      if (iaRodando() || job.esperaVideo) return null;
      if (pastaSumiu) return { ruim: true, t: 'A pasta do vídeo não está mais no lugar.', d: job.pastaTrabalho + '. Devolva a pasta para lá (ou conecte o disco) e abra a edição de novo.' };
      if (e.estado === 'idle' && bloqueado) return null;
      if (e.estado === 'idle') return job.revisao > 1 || job.chatSessionId ?
        { t: 'Este pedido ainda não chegou à IA.', d: 'Nada se perdeu. É só enviar de novo.', b: () => [abrirBt('Enviar para a IA', acao(comecarSalva), '')] } :
        { t: 'Edição salva. Falta enviar para a IA.', d: 'Confira a IA na caixa abaixo e comece quando quiser.', b: () => [abrirBt('Começar com a IA', acao(comecarSalva), '')] };
      if (e.estado === 'done') return { bom: true, t: 'Vídeo pronto · versão ' + e.rev, d: 'Quer mudar algo? Escreva na caixa e sai uma nova versão.',
        b: () => [abrirBt('Assistir', () => { assistir(e.rev); gaveta('video'); }, 'vd-so-gaveta'), abrirBt('Mostrar na pasta', seguro(() => apiJob('/abrir', { alvo: 'mostrar-saida', rev: e.rev })))] };
      if (semVideo() === 'cancelled') return { t: 'Você parou a resposta.', d: 'Escreva na caixa para continuar.' };
      if (semVideo() === 'completed') return { t: 'A IA respondeu e ainda não fez o vídeo.', d: 'Se ela perguntou algo, responda na caixa. Se não, peça para continuar.' };
      if (semVideo()) return { ruim: true, t: 'A IA parou antes de fazer o vídeo.', d: 'Escreva na caixa para tentar de novo.' };
      if (e.estado === 'failed') return { ruim: true, t: 'A versão ' + e.rev + ' não ficou pronta.', d: (e.erro ? e.erro + ' ' : '') + 'Escreva na caixa o que fazer e sai uma nova versão.' };
      if (e.estado === 'cancelled') return { t: 'Você parou a versão ' + e.rev + '.', d: 'Escreva na caixa para fazer a próxima.' };
      if (e.estado === 'interrompido') return { ruim: true, t: 'O vídeo parou no meio da montagem.', d: 'Escreva na caixa para a IA fazer de novo.' };
      return null;
    }
    function desenharPasso() {
      const s = situacao(), selo = s ? [job.id, e.rev, s.t, s.d].join('|') : '';
      if (selo === seloPasso) return;
      const fim = noFim();
      seloPasso = selo;
      v.passo.hidden = !s;
      v.passo.className = 'vd-cartao' + (s?.ruim ? ' ruim' : s?.bom ? ' bom' : '');
      v.passo.replaceChildren();
      if (s) {
        const textos = elemento('div'), botoes = elemento('div');
        textos.append(elemento('b', s.t), elemento('p', s.d));
        botoes.className = 'vd-actions'; botoes.append(...(s.b?.() || []));
        v.passo.append(textos, botoes);
      }
      if (fim) descer();
    }
    function exibirEstado() {
      const ativo = !!e && ['aguardando', 'running', 'parando'].includes(e.estado);
      v.estado.textContent = e ? (status[['completed', 'cancelled'].includes(semVideo()) ? 'semVideo' : e.estado] || e.estado) + ' · v' + e.rev : 'Vídeo';
      v.verVideo.textContent = e?.estado === 'running' ? '● Ao vivo' : entregas.length ? 'Ver vídeo' : 'Prévia';
      v.progress.hidden = !ativo;
      if (e?.progresso != null) v.progress.value = e.progresso; else v.progress.removeAttribute('value');
      const extraAtivo = job?.turnosExtras?.some((t) => t.rev === e?.rev && !t.fim);
      v.cancel.hidden = !ativo && !intent && !job?.esperaVideo && !extraAtivo;
      v.cancel.disabled = e?.estado === 'parando' && !job.chatSessionId;
      v.cancel.textContent = extraAtivo && !ativo ? 'Parar a IA' : 'Parar';
      v.refazer.textContent = ativo ? 'Parar e refazer' : 'Aplicar agora';
      v.refazer.disabled = e?.estado === 'parando';
      v.correcoes.hidden = !job;
      v.comecar.hidden = !!compositor || (!!job && !['idle', 'aguardando'].includes(e?.estado));
      const tem = !!job && (!!quadro || entregas.length > 0 || pedidos.length > 0 || ['running', 'parando'].includes(e?.estado));
      el.classList.toggle('tem-video', tem);
      v.verVideo.hidden = !tem;
      if (!tem && el.dataset.gaveta === 'video') gaveta();
      estadoCaixa();
    }
    function desenharQuadro() {
      const falhaCopia = assistindo && (assistindo === job?.revisao ? job.erroEntrega : job?.falhasEntrega?.[assistindo]?.mensagem);
      v.erroCopia.hidden = !falhaCopia;
      v.erroCopia.textContent = falhaCopia || '';
      v.player.hidden = !assistindo;
      v.abrirMP4.hidden = v.mostrarMP4.hidden = !assistindo;
      v.entregar.hidden = !job?.pastaVideo || !assistindo || !!job.entregasLocais?.[assistindo];
      if (assistindo) {
        v.espera.hidden = true; v.img.hidden = true; v.freeze.hidden = true; v.voltar.hidden = !exibido && !quadro;
        v.tempo.textContent = 'v' + assistindo + ' · ' + tempo(v.player.currentTime);
        return;
      }
      const alvo = congelado || quadro;
      v.voltar.hidden = !congelado;
      v.freeze.hidden = !exibido || !!congelado;
      v.espera.hidden = !!exibido;
      v.espera.textContent = entregas.length && ready.has(e?.estado) ? 'Escolha uma versão abaixo para assistir.' : e?.estado === 'running' ? 'A versão ' + e.rev + ' está sendo montada. O primeiro quadro aparece aqui.' : 'Os quadros aparecem aqui enquanto o vídeo é feito.';
      v.img.hidden = !exibido;
      if (!alvo || alvo.url === exibido?.url) return;
      const img = new Image();
      img.src = alvo.url;
      img.decode().then(() => {
        if (assistindo || alvo !== (congelado || quadro)) return;
        exibido = alvo; v.img.src = alvo.url; v.img.hidden = false; v.espera.hidden = true;
        v.freeze.hidden = !!congelado;
        v.tempo.textContent = (congelado ? 'Congelado · ' : '') + 'v' + alvo.rev + ' · ' + tempo(alvo.t);
      }).catch(() => { /* mantém o último quadro que o navegador conseguiu decodificar */ });
    }
    function desenharPedidos() {
      const nomes = { pendente: 'Guardado', feito: 'Aplicado', cancelado: 'Cancelado' };
      v.pedidos.replaceChildren(...pedidos.slice().reverse().map((p) => {
        const li = elemento('li');
        li.dataset.s = p.status;
        li.append(elemento('small', 'v' + p.rev + ' · ' + (p.t == null ? 'Vídeo inteiro' : tempo(p.t) + (p.tFim == null ? '' : ' a ' + tempo(p.tFim))) + ' · ' + (p.status === 'pendente' && job?.execucao?.pedidoId === p.id ? (e?.estado === 'done' ? 'Aplicado em v' : 'Enviado em v') + job.execucao.rev : nomes[p.status] || p.status) + (p.revAplicada ? ' em v' + p.revAplicada : '') + (p.origem === 'celular' ? ' · Pedido pelo celular' : '')), elemento('p', p.texto));
        if (p.snapshot) {
          const a = elemento('a', 'Ver quadro do pedido');
          a.href = url + '/jobs/' + job.id + '/snapshot/' + encodeURIComponent(p.snapshot.split(/[\\/]/).pop());
          a.target = '_blank'; a.rel = 'noopener'; li.append(a);
        }
        const enviado = job?.execucao?.pedidoId === p.id;
        if (p.status === 'pendente' && !(enviado && e && !ready.has(e.estado) && e.estado !== 'idle')) {
          const botoes = elemento('div'); botoes.className = 'vd-actions';
          botoes.append(botao(enviado ? 'Aplicar de novo' : 'Aplicar', acao(() => pedirAplicacao(p))));
          if (!(enviado && e?.estado === 'done')) botoes.append(botao('Cancelar pedido', acao(() => apiJob('/pedidos/' + p.id + '/cancelar', {}))));
          li.append(botoes);
        }
        return li;
      }));
      exibirEstado();
    }
    function assistir(rev) {
      assistindo = rev;
      v.saida.value = String(rev);
      v.player.src = url + '/jobs/' + job.id + '/saida?rev=' + rev;
      desenharQuadro(); montarTira();
    }
    // tira de quadros da versão no player: clicar leva o vídeo ao instante e marca o início do pedido
    let tiraDe = null, tiraVez = 0;
    const miniatura = (video, canvas, lado) => {
      const s = lado / Math.max(video.videoWidth, video.videoHeight, 1);
      canvas.width = Math.max(1, Math.round(video.videoWidth * s)); canvas.height = Math.max(1, Math.round(video.videoHeight * s));
      canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    };
    function marcarPonto() {
      const p = v.player, ok = !!assistindo && p.readyState >= 2 && !p.seeking && p.paused && v.escopo.value !== 'geral';
      v.ponto.hidden = !ok; v.dicaPonto.hidden = !assistindo || v.escopo.value === 'geral';
      if (!ok) return;
      try { miniatura(p, v.pontoImg, 160); } catch { v.ponto.hidden = true; return; }
      v.pontoT.textContent = (v.escopo.value === 'trecho' ? 'Começa em ' : 'Mudança em ') + tempo(Number(v.t.value === '' ? p.currentTime : v.t.value));
    }
    function irPara(t) {
      if (!assistindo) return;
      if (v.escopo.value === 'geral') { v.escopo.value = 'instante'; v.escopo.onchange(); }
      v.player.pause(); v.player.currentTime = t; v.t.value = t;
      if (v.escopo.value === 'trecho' && v.tf.value !== '' && Number(v.tf.value) <= t) v.tf.value = '';
      v.correcoes.open = true; rascunho();
    }
    async function montarTira() {
      const chave = job && assistindo ? job.id + ':' + assistindo : null;
      if (chave === tiraDe) return;
      tiraDe = chave; const vez = ++tiraVez;
      v.tira.replaceChildren(); v.tira.hidden = true; v.ponto.hidden = true; v.dicaPonto.hidden = !chave || v.escopo.value === 'geral';
      if (!chave) return;
      const vid = elemento('video'); vid.muted = true; vid.preload = 'auto'; vid.src = v.player.src;
      try {
        await new Promise((ok, erro) => { vid.onloadeddata = ok; vid.onerror = erro; });
        const dur = vid.duration;
        if (!Number.isFinite(dur) || dur <= 0) return;
        const n = dur < 3 ? 4 : 8;
        for (let i = 0; i < n; i++) {
          const t = Math.round(dur * (i + 0.5) / n * 10) / 10;
          await new Promise((ok, erro) => { vid.onseeked = ok; vid.onerror = erro; vid.currentTime = t; });
          if (vez !== tiraVez) return;
          const b = elemento('button'), c = elemento('canvas');
          b.type = 'button'; b.dataset.t = t; b.title = 'Marcar ' + tempo(t); b.setAttribute('aria-label', 'Marcar ' + tempo(t)); b.setAttribute('aria-pressed', 'false');
          miniatura(vid, c, 96); b.append(c, elemento('small', tempo(t)));
          b.onclick = () => irPara(t);
          v.tira.append(b); v.tira.hidden = v.escopo.value === 'geral';
        }
      } catch { /* sem a tira, o campo de segundos e a pausa do player continuam valendo */ }
      finally { vid.onloadeddata = vid.onseeked = vid.onerror = null; vid.removeAttribute('src'); vid.load(); }
    }
    function aoVivo() {
      assistindo = congelado = null; v.saida.value = ''; v.t.value = '';
      v.player.pause(); v.player.removeAttribute('src'); v.player.load();
      desenharQuadro(); montarTira();
    }
    function atualizar(d) {
      const revAntes = job?.revisao;
      job = d.job; e = d.estado; entregas = d.entregas;
      job.erroEntrega = d.erroEntrega; job.avisoFila = d.avisoFila;
      if (job.esperaVideo) fila = d.fila || 0;
      const selo = entregas.join(',');
      if (entregaSelo !== selo) {
        entregaSelo = selo;
        opcoes(v.saida, 'Escolha a versão', entregas.map((r) => ({ id: String(r), nome: 'Versão ' + r })), assistindo && String(assistindo));
      }
      campo('saida', entregas.length > 0);
      v.chatAbrir.hidden = !job.chatSessionId || !abrirChat;
      v.extra.hidden = !!compositor || !job.chatSessionId;
      v.entregar.hidden = !job.pastaVideo || !assistindo || !!job.entregasLocais?.[assistindo];
      // versão nova começou: volta para a prévia. Vídeo ficou pronto: já fica no player
      if (revAntes && revAntes !== job.revisao) { if (quadro?.rev !== job.revisao) quadro = null; exibido = null; v.img.removeAttribute('src'); aoVivo(); listaJobs().catch(() => {}); }
      const pronta = e.estado === 'done' && job.id + ':' + e.rev;
      if (pronta && assistiu !== pronta && !congelado) { assistiu = pronta; assistir(e.rev); }
      desenharQuadro(); desenharPedidos(); estadoCaixa();
    }
    function ouvir() {
      if (stream || !job || !el.isConnected) return;
      const id = job.id;
      const s = stream = new EventSource(url + '/jobs/' + id + '/stream');
      const on = (tipo, fn) => s.addEventListener(tipo, (ev) => { if (s === stream && job?.id === id) fn(JSON.parse(ev.data)); });
      on('job.estado', atualizar);
      on('job.quadro', (q) => { quadro = q; desenharQuadro(); exibirEstado(); });
      on('job.pedido', (p) => { pedidos = p; desenharPedidos(); });
    }
    function pararEscuta() { stream?.close(); stream = null; }
    function baseVisual() {
      el.dataset.tela = job ? 'edicao' : 'novo';
      v.tela.hidden = !!job; v.resumo.hidden = !job;
      (job ? v.lugarResumo : v.lugarArquivos).append(v.arquivos);
      (job ? v.lugarResumo : v.lugarFonte).append(v.detalhes);
      v.dir.hidden = !!job || !!compositor;
      v.nomeProjeto.textContent = job?.titulo || 'Nova edição';
      v.caminho.textContent = job ? job.pastaTrabalho : 'Três passos e a IA começa';
      v.caminho.classList.toggle('novo', !job);
      v.caminho.title = job?.pastaTrabalho || '';
      v.modelos.hidden = !!job || !!compositor || !chatReady;
      v.pastaAbrir.hidden = !job;
      v.chatAbrir.hidden = !job?.chatSessionId || !abrirChat;
      v.extra.hidden = !!compositor || !job?.chatSessionId;
      limparConversa();
      campo('saida', false);
      entregaSelo = '';
      v.tempo.textContent = '';
      v.player.pause(); v.player.removeAttribute('src'); v.player.load();
      v.img.removeAttribute('src');
      v.pedidos.replaceChildren();
      desenharQuadro(); exibirEstado();
    }
    function reset() {
      ++carregar;
      pararEscuta();
      carregandoRascunho = true;
      clearTimeout(esperaRascunho);
      job = e = quadro = exibido = congelado = assistindo = intent = fila = null;
      tiraDe = null; ++tiraVez; v.tira.replaceChildren(); v.tira.hidden = v.ponto.hidden = v.dicaPonto.hidden = true;
      assistiu = ''; pedidos = []; entregas = []; runAtivo = turnoExtra = null; chatId = null; ultimoEvento = 0; cancelamentoEnviado = null; pastaSumiu = false;
      v.pedido.value = v.t.value = v.tf.value = '';
      v.escopo.value = 'instante'; v.escopo.onchange();
      v.correcoes.open = false;
      gaveta();
      baseVisual();
    }
    function dado(rotulo, valor, ruim) {
      const dd = elemento('dd', valor);
      if (ruim) dd.className = 'vd-error';
      return [elemento('dt', rotulo), dd];
    }
    async function abrir(d) {
      reset();
      job = d.job; e = d.estado; baseVisual();
      pastaSumiu = d.pastaExiste === false;
      lembrar(job.id);
      v.titulo.textContent = 'Roteiro e anexos da fonte';
      v.roteiro.textContent = d.contexto?.roteiroTexto || '';
      v.roteiro.hidden = !v.roteiro.textContent;
      v.detalhes.hidden = !job.fonte && !v.roteiro.textContent && !d.anexos?.length; v.detalhes.open = false;
      const ajustes = [job.skill && 'Skill: ' + job.skill.nome, ...Object.entries(job.ajustes || {}).map(([k, val]) => k + ': ' + val)].filter(Boolean).join(' · ');
      v.pastasSalvas.replaceChildren(...dado('Pasta do vídeo', job.pastaTrabalho + (pastaSumiu ? ' (não encontrada)' : ''), pastaSumiu),
        ...(job.pastaEstudio ? dado('Pasta do estúdio', job.pastaEstudio) : []), ...(ajustes ? dado('Ajustes', ajustes) : []));
      arquivos = new Map((job.arquivosSelecionados || []).map((a) => [a.caminho, a]));
      marcados = new Set(arquivos.keys());
      v.buscarArquivo.value = ''; v.notaArquivos.hidden = true;
      v.arquivos.hidden = !arquivos.size;
      v.arquivos.open = false;
      v.resumo.open = false;
      v.resumoTitulo.replaceChildren('Pastas e arquivos', elemento('small', [nomePasta(job.pastaTrabalho), job.pastaEstudio && 'estúdio ' + nomePasta(job.pastaEstudio),
        arquivos.size && (arquivos.size === 1 ? '1 arquivo' : arquivos.size + ' arquivos')].filter(Boolean).join(' · ')));
      desenharArquivos();
      v.anexos.replaceChildren(...(d.anexos || []).map((a) => elemento('li', a.nomeOriginal + ' · ' + (a.status === 'ok' ? 'Pronto' : a.status === 'erro' ? a.erro : a.status))));
      quadro = d.ultimo; pedidos = d.pedidos; atualizar(d);
      desenharQuadro(); desenharPedidos(); ouvir();
      const idAberto = job?.id;
      await listaJobs().catch(() => {});
      if (job?.id === idAberto) carregandoRascunho = false; // só solta depois da lista: gravar antes punha a caixa da edição anterior nesta
    }
    async function selecionarEdicao(id) {
      gravarRascunho();
      const n = ++carregar;
      abrindoEdicao = true;
      avisar();
      try {
        const d = await req('/jobs/' + id);
        if (n !== carregar) return;
        await abrir(d);
        if (job?.id !== id) return;
        carregandoRascunho = true;
        escolhaManual = false;
        const salvo = rascunhos()[id];
        if (salvo?.erroDevolvido) devolvidos.add(id + salvo.erroDevolvido);
        definirCaixa(salvo);
        const ponto = rascunhos()[id]?.ponto;
        if (ponto?.texto) { v.pedido.value = ponto.texto; v.escopo.value = ['instante', 'trecho', 'geral'].includes(ponto.escopo) ? ponto.escopo : 'instante'; v.escopo.onchange(); v.t.value = ponto.t ?? ''; v.tf.value = ponto.tf ?? ''; v.correcoes.open = true;
          // o instante só vale na versão em que foi escolhido
          const rev = ponto.rev == null ? null : Number(ponto.rev), temPonto = v.escopo.value !== 'geral' && v.t.value !== '';
          if (rev != null && temPonto && !entregas.some((r) => Number(r) === rev)) { v.t.value = v.tf.value = ''; avisar('A versão ' + rev + ' do seu pedido não está mais aqui. O texto voltou; escolha o ponto de novo.'); }
          else if (rev != null && temPonto) {
            const t = v.t.value, tf = v.tf.value;
            if (assistindo !== rev) assistir(rev);
            v.t.value = t; v.tf.value = tf;
            const ir = () => { if (job?.id === id && assistindo === rev && Number(t) <= (v.player.duration || 0)) { v.player.pause(); v.player.currentTime = Number(t); } };
            if (v.player.readyState >= 1) ir(); else v.player.addEventListener('loadedmetadata', ir, { once: true });
          }
        }
        carregandoRascunho = false;
        if (compositor) {
          const { session } = d.job.chatSessionId ? await chat.dados(d.job.chatSessionId).catch(() => ({})) : {};
          if (job?.id !== id) return;
          const p = session?.participants.filter((p) => !p.inactive).at(-1);
          compositor.definirEscolha(p?.profileId ? p : null);
          escolhaManual = false;
        }
      } finally { abrindoEdicao = false; estadoCaixa(); }
    }
    async function novaEdicao() {
      gravarRascunho();
      reset();
      lembrar();
      escolhaManual = false;
      compositor?.definirEscolha(null);
      compositor?.definirTexto('');
      v.mensagem.value = '';
      if (fonte) mostrarFonte(fonte); else v.detalhes.hidden = true;
      await Promise.all([restaurarNovo(), listaJobs().catch(() => {}), conectar().catch(() => {})]);
      v.rolo.scrollTop = 0;
    }
    v.novo.onclick = acao(async () => {
      gaveta();
      if (job) await novaEdicao();
      else if (!pastaValidada) v.pastaEscolher.focus();
      else compositor?.focar();
    });

    // ---------- enviar ----------
    async function escolhasChat() {
      const profileId = v.perfil.value;
      if (!profileId) return null;
      const modeId = v.modo.value || null;
      const mode = catalogo?.modes?.find((o) => o.id === modeId);
      if (mode?.wide && !await M.escolha('Com “' + mode.label + '”, a IA poderá mudar arquivos fora desta pasta sem perguntar.', [{ k: 's', t: 'Permitir nesta conversa' }], 'Permitir “' + mode.label + '”?')) return null;
      return { profileId, modelId: v.modelo.value || null, effort: v.esforco.value || null, modeId, confirmedWide: !!mode?.wide };
    }
    async function sessao(escolha) {
      await conectar();
      if (job.chatSessionId) return (await chat.dados(job.chatSessionId)).session;
      const opcoes = escolha || await escolhasChat();
      if (!opcoes) throw new Error('Selecione uma IA disponível para começar.');
      const j = job, s = await chat.criar(j, opcoes);
      await apiJob('/chat', { chatSessionId: s.id }, j);
      if (job?.id === j.id) job.chatSessionId = s.id;
      return s;
    }
    async function iniciar(p, escolha, anexos, direcao) {
      const j = job, jaTinhaSessao = !!j.chatSessionId, s = await sessao(escolha);
      if (j.id !== job?.id) return false;
      const participante = await chat.escolher(j, s, jaTinhaSessao ? escolha : null);
      if (!participante) throw new Error('Selecione quem vai responder.');
      if (j.id !== job?.id) return false;
      intent = { texto: p?.texto || direcao || j.direcao || '', pedidoId: p?.id, j: j.id, sid: s.id, participante: participante.id,
        anexos: anexos?.length ? anexos : !p ? j.anexosChat : [], direcao, caixa: !p && compositor && { texto: compositor.texto() || j.direcao, anexos: compositor.anexos() } };
      return despachar();
    }
    async function comConfianca(s, p, enviar, continuar = () => true) {
      try { return await enviar(); }
      catch (erro) {
        if (erro.code !== 'folder_untrusted' || (erro.participantId && erro.participantId !== p?.id) || !p) throw erro;
        const pastas = erro.folders?.length && erro.folders.every((f) => typeof f === 'string') ?
          erro.folders : [p.cwd, ...(p.extraDirs || [])];
        if (!continuar() || !await M.escolha('A IA vai ler e mudar arquivos ' + (pastas.length > 1 ? 'nestas pastas' : 'nesta pasta') + '. Instruções e automações guardadas ' + (pastas.length > 1 ? 'nelas' : 'nela') + ' também passam a valer. Só continue se você confia no que está lá.', [{ k: 's', t: pastas.length > 1 ? 'Confio nestas pastas' : 'Confio nesta pasta' }], pastas.length > 1 ? 'Você confia nestas pastas?' : 'Você confia nesta pasta?', { icone: '📁', caminhos: pastas })) return null;
        await chat.confiar(s, p);
        return continuar() ? enviar() : null;
      }
    }
    async function despachar() {
      if (!intent || usando || job?.id !== intent.j) return false;
      usando = true;
      const i = intent;
      const j = job;
      let r, runId;
      const reservar = () => apiJob('/iniciar', { pedidoId: i.pedidoId }, j);
      const liberar = () => r?.clientMessageId && !runId ?
        apiJob('/liberar', { clientMessageId: r.clientMessageId }, j).catch(() => {}) : null;
      try {
        pintarStatus();
        const d = await chat.dados(i.sid);
        if (intent !== i) return false;
        const p = d.session.participants.find((p) => p.id === i.participante && !p.inactive);
        const guardar = async () => {
          const salvo = await comConfianca(i.sid, p, () => chat.enfileirar(i, j), () => intent === i);
          if (intent === i) { intent = null; if (!salvo) devolver(i); }
          return !!salvo;
        };
        i.espera = !!d.activeRuns?.length;
        if (i.espera) { i.adiado = true; return await guardar(); }
        r = await reservar();
        if (intent !== i) { await liberar(); return false; }
        if (r.fila && await soltarFila(r.donos).catch(() => false) && intent === i) r = await reservar();
        if (intent !== i) { await liberar(); return false; }
        fila = r.fila;
        if (fila) { i.adiado = true; exibirEstado(); return await guardar(); }
        const enviar = () => chat.mensagem(i.sid, r.promptInicial + (i.direcao ? '\n\nDireção atualizada pelo usuário: ' + i.direcao : ''),
          r.clientMessageId, i.participante, i.anexos);
        const turno = await comConfianca(i.sid, p, enviar, () => intent === i);
        if (!turno) {
          if (intent === i) { intent = null; devolver(i); }
          await liberar();
          return false;
        }
        runId = turno.runs?.[0]?.id;
        if (!runId) throw new Error('O chat não confirmou o envio do pedido.');
        if (job?.id === j.id) runAtivo = { rev: r.job.revisao, id: runId, sid: i.sid };
        await apiJob('/turno-chat', { rev: r.job.revisao, runId }, j);
        if (intent === i) intent = null;
        return true;
      } catch (erro) {
        await liberar();
        if (intent === i) { intent = null; fila = null; devolver(i); exibirEstado(); avisar(erro.message, true); }
        return false;
      } finally { usando = false; estadoCaixa(); }
    }
    // o envio que ficou esperando já tinha saído da caixa: se não der certo, o texto volta para ela
    function devolver(i) {
      if (!i.adiado || !i.caixa || job?.id !== i.j || compositor.texto().trim() || compositor.anexos().length) return;
      compositor.definirTexto(i.caixa.texto);
      compositor.definirAnexos(i.caixa.anexos, i.j);
      gravarRascunho();
    }
    // a tela pode ter fechado antes de anotar o fim da resposta: quem está na fila confere no chat e libera a vez
    async function soltarFila(donos) {
      let soltou = false;
      for (const id of donos || []) {
        const d = await req('/jobs/' + id), j = d.job, x = j.execucao, sid = j.chatSessionId;
        if (!sid || (d.estado.estado === 'aguardando' ? !x?.runId || x.fim : d.estado.estado !== 'parando')) continue;
        let status = 'interrupted';
        try {
          if ((await chat.dados(sid)).activeRuns.length) continue;
          for (let apos = 0, mais = true; mais;) {
            const h = await chat.historico(sid, apos);
            for (const ev of h.items) if (ev.type === 'run.state' && ev.runId === x?.runId) status = ev.data.status;
            apos = h.lastEventId; mais = !!h.nextCursor;
          }
        } catch (erro) { if (erro.status !== 404) throw erro; }
        if (d.estado.estado === 'parando') await apiJob('/cancelar', { rev: j.revisao, confirmado: true }, j);
        else await apiJob('/fim-chat', { rev: x.rev, runId: x.runId, status: ['completed', 'failed', 'cancelled'].includes(status) ? status : 'interrupted' }, j);
        soltou = true;
      }
      return soltou;
    }
    const comecarSalva = async () => iniciar(null, compositor?.escolha() || (job.chatSessionId ? null : await escolhasChat()));
    // pedido depois de a versão ter terminado: vira uma correção do vídeo inteiro, que sai numa versão nova e preserva a anterior
    async function novaVersao(texto, escolha, anexos) {
      const j = job, antes = j.revisao;
      const p = await apiJob('/corrigir', { texto, escopo: 'geral', rev: entregas.includes(antes) ? antes : entregas.at(-1) || antes, modo: 'aplicar_agora' }, j);
      let ok = false;
      try { ok = await iniciar(p, escolha, anexos); } catch (erro) { avisar(erro.message, true); }
      if (ok || job?.id !== j.id) return !!ok;
      const d = await req('/jobs/' + j.id);
      if (d.job.revisao === antes) await apiJob('/pedidos/' + p.id + '/cancelar', {}, j).catch(() => {});
      if (job?.id === j.id) atualizar(d);
      return false;
    }
    async function enviarPedido(texto, escolha, anexos = []) {
      const direcao = texto.trim();
      const pf = perfis.find((p) => p.id === escolha?.profileId);
      if (!job || ready.has(e?.estado)) {
        if (direcao.length > 12000) throw new Error('O pedido passou de 12 mil caracteres. Encurte o texto ou anexe um arquivo com o resto.');
      }
      if (!job) {
        if (!direcao) throw new Error('Escreva como você quer o vídeo.');
        if (!escolha) throw new Error('Selecione uma IA disponível para começar.');
        if (origem() && !fonte) { v.ajustes.open = true; throw new Error('Escolha um cartão ou uma página, ou troque o roteiro para “Só o que eu escrever”.'); }
        if (!caminhoColado(v.pasta.value)) {
          avisoPasta(v.pasta, v.pastaResumo, 'Escolha a pasta deste vídeo.', true);
          v.pastaEscolher.focus();
          return false;
        }
        if (!await validarPasta()) { v.pasta.focus(); return false; }
        const estudio = await validarEstudio();
        if (estudio === undefined) { v.estudio.focus(); throw new Error('Confira a pasta do estúdio: escolha outra ou use “Tirar”.'); }
        if (!pastaValidada || pastaValidada !== v.pasta.value) return false;
        if (pf?.provider === 'antigravity' && (estudio || [...arquivos.values()].some((a) => a.externo && marcados.has(a.caminho)))) {
          throw new Error('O Antigravity só trabalha na pasta do vídeo. Tire a pasta do estúdio e os arquivos de outras pastas, ou escolha outra IA.');
        }
        v.statusIA.textContent = 'Salvando a edição…';
        const n = carregar;
        const d = await req('/jobs', { fonte: fonte?.fonte, titulo: v.nome.value, direcao, pastaVideo: pastaValidada,
          pastaEstudio: estudio, arquivosSelecionados: [...marcados].filter((c) => arquivos.has(c)), anexosChat: anexos,
          ajustes: Object.fromEntries([...el.querySelectorAll('[data-ajuste]')].map((c) => [c.dataset.ajuste, c.value])),
          skillId: v.skill.value, copiarOriginais: !v.copiarCampo.hidden && v.copiarOriginais.checked,
          baixarAnexos: [...v.anexos.querySelectorAll('input:checked')].map((c) => c.value) });
        if (n !== carregar) { await listaJobs().catch(() => {}); return true; }
        const meus = compositor?.anexos() || [];
        esquecer('novo');
        fonte = null; v.tipo.value = ''; for (const n of ['grupo', 'lista', 'busca', 'item']) campo(n, false);
        v.copiarCampo.hidden = true; v.copiarOriginais.checked = false;
        await abrir(d);
        if (compositor) { compositor.definirAnexos(meus, job.id); gravarRascunho(); }
      }
      if (pastaSumiu) throw new Error('A pasta do vídeo não está mais no lugar: ' + job.pastaTrabalho);
      if (e?.estado === 'idle' || (e?.estado === 'aguardando' && !job.execucao?.runId)) {
        const pendente = pedidos.find((p) => p.id === job.execucao?.pedidoId);
        const repetido = !direcao || direcao === job.direcao || direcao === pendente?.texto;
        return iniciar(null, escolha, anexos, repetido ? '' : direcao);
      }
      // com a resposta anterior ainda no fim, despachar() espera e envia sozinho
      if (ready.has(e?.estado) && !e.semVideo) return novaVersao(direcao, escolha, anexos);
      return enviarExtra(direcao, escolha, anexos);
    }
    v.comecar.onclick = acao(async () => {
      const escolha = job?.chatSessionId ? null : await escolhasChat();
      if (!escolha && v.perfil.value && !job?.chatSessionId) return;
      if (await enviarPedido(job ? '' : v.direcao.value, escolha)) v.direcao.value = '';
    });
    v.pastaAbrir.onclick = seguro(() => apiJob('/abrir', { alvo: 'pasta' }));
    v.chatAbrir.onclick = () => { if (job?.chatSessionId) abrirChat?.(job.chatSessionId); };
    async function enviarExtra(mensagem, escolha, anexos) {
      if (!mensagem && !anexos?.length) return false;
      const j = job, s = await sessao(escolha);
      if ((await chat.dados(s.id)).activeRuns.length) throw new Error('A IA ainda está trabalhando. Espere terminar ou pare a resposta antes de enviar.');
      const p = await chat.escolher(j, s, escolha), mid = crypto.randomUUID();
      if (!p) throw new Error('Selecione quem vai responder.');
      const turno = await comConfianca(s.id, p, () => chat.mensagem(s.id, mensagem || 'Considere os arquivos anexados.', mid, p.id, anexos));
      if (!turno) return false;
      const runId = turno.runs?.[0]?.id;
      if (!runId) throw new Error('O chat não confirmou o envio da mensagem.');
      if (job?.id === j.id) turnoExtra = { rev: j.revisao, runId };
      await apiJob('/turno-chat', { rev: j.revisao, runId, extra: true }, j);
      estadoCaixa();
      return true;
    }
    v.extra.onsubmit = (ev) => {
      ev.preventDefault();
      acao(async () => { if (await enviarPedido(v.mensagem.value, null)) v.mensagem.value = ''; })();
    };
    v.saida.onchange = () => { if (v.saida.value) assistir(Number(v.saida.value)); else aoVivo(); };
    v.player.ontimeupdate = () => { if (assistindo) v.tempo.textContent = 'v' + assistindo + ' · ' + tempo(v.player.currentTime); };
    // pausar ou arrastar a barra marca o instante; o fim do vídeo não troca o que já estava marcado
    const marcarDoPlayer = (ev) => {
      if (assistindo && v.player.paused && !(ev?.type === 'pause' && v.player.currentTime >= (v.player.duration || Infinity) - 0.05)) {
        const agora = Math.round(v.player.currentTime * 1000) / 1000, foco = document.activeElement;
        // quem está digitando manda no campo; no trecho, parar depois do início marca o fim
        if (foco !== v.t && foco !== v.tf) {
          const noFim = v.escopo.value === 'trecho' && v.t.value !== '' && agora > Number(v.t.value) + 0.05;
          (noFim ? v.tf : v.t).value = agora; rascunho();
        }
        for (const b of v.tira.children) { const ligado = Math.abs(Number(b.dataset.t) - v.player.currentTime) < 0.05; b.classList.toggle('on', ligado); b.setAttribute('aria-pressed', ligado); }
      }
      marcarPonto();
    };
    v.player.onpause = v.player.onseeked = marcarDoPlayer;
    v.player.onplay = () => { v.ponto.hidden = true; };
    v.t.oninput = () => { const t = Number(v.t.value); if (assistindo && v.t.value !== '' && t >= 0 && t <= (v.player.duration || 0)) { v.player.pause(); v.player.currentTime = t; } };
    v.abrirMP4.onclick = seguro(() => apiJob('/abrir', { alvo: 'saida', rev: assistindo }));
    v.mostrarMP4.onclick = seguro(() => apiJob('/abrir', { alvo: 'mostrar-saida', rev: assistindo }));
    v.entregar.onclick = acao(async () => {
      const r = await apiJob('/entregar', { rev: assistindo });
      avisar('Vídeo copiado para a pasta: ' + r.caminho);
    });
    v.freeze.onclick = acao(async () => {
      const f = exibido;
      if (!f) return;
      congelado = await apiJob('/congelar', { rev: f.rev, seq: f.seq });
      v.t.value = congelado.t;
      v.correcoes.open = true;
      desenharQuadro();
    });
    v.voltar.onclick = aoVivo;
    function concluirCancelamento(j) {
      if (cancelamento) return cancelamento;
      const rev = j.revisao, sid = j.chatSessionId, chave = j.id + ':' + rev;
      if (!sid) return;
      cancelamento = (async () => {
        if (cancelamentoEnviado !== chave) {
          await chat.cancelar(sid);
          cancelamentoEnviado = chave;
        }
        for (let n = 0; n < 24; n++) {
          if (!(await chat.dados(sid)).activeRuns.length) {
            if (job?.id === j.id && job.revisao === rev && e.estado === 'parando') {
              const d = await apiJob('/cancelar', { rev, confirmado: true }, j);
              if (job?.id === j.id && job.revisao === rev) atualizar(d);
            }
            return;
          }
          await new Promise((r) => setTimeout(r, 250));
        }
      })().finally(() => { cancelamento = null; });
      return cancelamento;
    }
    async function parar() {
      const j = job;
      if (!j) return;
      intent = fila = cancelamentoEnviado = null;
      const d = await apiJob('/cancelar', { rev: j.revisao }, j);
      if (job?.id === j.id) atualizar(d);
      await concluirCancelamento(j);
    }
    v.cancel.onclick = acao(parar);
    v.escopo.onchange = () => { campo('tf', v.escopo.value === 'trecho'); campo('t', v.escopo.value !== 'geral'); v.tira.hidden = v.escopo.value === 'geral' || !v.tira.children.length; marcarPonto(); };
    function captura() {
      const player = v.player;
      if (!assistindo || player.readyState < 2 || player.seeking || !player.paused) return null;
      const s = Math.min(1, 720 / Math.max(player.videoWidth, player.videoHeight));
      const canvas = elemento('canvas');
      canvas.width = Math.round(player.videoWidth * s); canvas.height = Math.round(player.videoHeight * s);
      canvas.getContext('2d').drawImage(player, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
    }
    async function pedirAplicacao(p) {
      if (!ready.has(e.estado) && e.estado !== 'idle') await parar();
      if (e.estado === 'parando') { avisar('O pedido ficou guardado. Aplique assim que o vídeo parar.'); return; }
      if (e.estado === 'idle' && job.execucao?.pedidoId !== p.id) throw new Error('Comece a edição antes de aplicar uma mudança.');
      try { await iniciar(p, escolhaManual ? compositor?.escolha() : null); } catch (erro) { avisar('O pedido ficou guardado. ' + erro.message, true); }
    }
    async function corrigir(imediato) {
      const escopo = v.escopo.value;
      const t = v.t.value === '' ? (assistindo ? v.player.currentTime : (congelado || exibido)?.t) : Number(v.t.value);
      let snapshot = congelado?.t === t && !assistindo ? congelado.id : null;
      if (!v.pedido.value.trim()) { v.pedido.focus(); throw new Error('Escreva o que precisa mudar.'); }
      const dur = assistindo && Number.isFinite(v.player.duration) ? v.player.duration : null;
      if (escopo !== 'geral' && dur != null && (t > dur + 0.05 || (escopo === 'trecho' && v.tf.value !== '' && Number(v.tf.value) > dur + 0.05))) {
        (t > dur + 0.05 ? v.t : v.tf).focus(); throw new Error('Esta versão vai até ' + tempo(dur) + '. Escolha um ponto dentro do vídeo.');
      }
      if (!snapshot && !assistindo && escopo !== 'geral' && exibido?.t === t) {
        snapshot = (await apiJob('/congelar', { rev: exibido.rev, seq: exibido.seq })).id;
      }
      const imagem = escopo !== 'geral' && Math.abs(v.player.currentTime - t) < 0.04 ? captura() : null;
      const ativo = e && !ready.has(e.estado) && e.estado !== 'idle';
      const p = await apiJob('/corrigir', { texto: v.pedido.value, escopo, t, tFim: v.tf.value === '' ? null : Number(v.tf.value),
        rev: assistindo || congelado?.rev || exibido?.rev || job.revisao, snapshot, imagem,
        modo: imediato ? (ativo ? 'interromper_e_refazer' : 'aplicar_agora') : 'enfileirar' });
      v.pedido.value = ''; gravarRascunho();
      if (!imediato) avisar('Pedido guardado na versão ' + p.rev + '. Use Aplicar quando quiser.');
      if (imediato) { gaveta(); await pedirAplicacao(p); }
    }
    v.pedido.oninput = v.tf.oninput = rascunho; v.t.addEventListener('input', rascunho); v.escopo.addEventListener('change', rascunho);
    v.enfileirar.onclick = acao(() => corrigir(false));
    v.refazer.onclick = acao(() => corrigir(true));

    // ---------- conversa ----------
    const noFim = () => v.rolo.scrollHeight - v.rolo.scrollTop - v.rolo.clientHeight < 80;
    const descer = () => { v.rolo.scrollTop = v.rolo.scrollHeight; };
    function limparConversa() {
      v.chat.replaceChildren(); v.chat.hidden = true;
      mensagens = new Map(); aprovacoes = new Map(); participantes = new Map(); passos = null;
    }
    function por(n) { v.chat.append(n); v.chat.hidden = false; return n; }
    function linha(texto, ruim) {
      const n = elemento('div', texto);
      n.className = 'ia-linha' + (ruim ? ' ruim' : '');
      passos = null;
      return por(n);
    }
    // o envio leva instruções para a IA; na conversa entra só o que a pessoa pediu
    function pedidoDoEnvio(t) {
      if (!t.startsWith('Edição de vídeo no MyLoot.')) return { texto: t };
      const [, atual] = t.split('\n\nDireção atualizada pelo usuário: ');
      const m = /\n\nPedido (ped-[a-f\d]{24}), relativo à revisão (\d+)/.exec(t);
      const rev = /^Edição de vídeo no MyLoot\. Revisão (\d+)\./.exec(t)?.[1];
      const p = m && pedidos.find((x) => x.id === m[1]);
      const base = m ? (p?.texto || t.slice(m.index).replace(/^\n\nPedido [^:]*: /, '').split(/\n\n(?:Quadro do pedido|Render anterior e seus arquivos|Pasta do vídeo): /)[0]) : job.direcao;
      const ponto = p?.t != null ? tempo(p.t) + (p.tFim == null ? '' : ' a ' + tempo(p.tFim)) : '';
      return { texto: [base, atual].filter(Boolean).join('\n\n'), rotulo: ['Versão ' + rev, ponto].filter(Boolean).join(' · ') };
    }
    async function quemE(id, sid) {
      if (!participantes.size || (id && !participantes.has(id))) {
        const { session } = await chat.dados(sid);
        for (const p of session.participants) participantes.set(p.id, p);
      }
      return participantes.get(id) || [...participantes.values()].at(-1);
    }
    function falaUsuario(d) {
      const n = elemento('article'), { texto, rotulo } = pedidoDoEnvio(String(d.text)), corpo = elemento('div', texto);
      n.className = 'ia-msg ia-sua'; corpo.className = 'ia-txt';
      if (rotulo) { const q = elemento('small', rotulo); q.className = 'ia-para-quem'; n.append(q); }
      n.append(corpo);
      const L = (Array.isArray(d.attachments) ? d.attachments : []).filter((a) => a && typeof a.name === 'string');
      if (L.length) {
        const c = elemento('div');
        c.className = 'vd-anexos';
        c.append(...L.map((a) => { const s = elemento('span'); s.append(icone('anexo', '📎'), a.name); return s; }));
        n.append(c);
      }
      passos = null;
      return n;
    }
    function falaIA(p) {
      const n = elemento('article'), quem = elemento('div'), corpo = elemento('div'), m = { el: n, corpo, texto: '' };
      const pf = perfis.find((x) => x.id === p?.profileId);
      const logo = M.logoIA?.(p?.provider, 18);
      logo?.setAttribute('aria-hidden', 'true');
      const cp = botao('Copiar', () => copiar(m.texto), '');
      n.className = 'ia-msg'; quem.className = 'ia-quem'; corpo.className = 'ia-txt'; cp.className = 'ia-copia';
      quem.append(...(logo ? [logo] : []), elemento('b', pf?.providerLabel || p?.label || 'IA'), cp);
      n.append(quem, corpo);
      passos = null;
      return m;
    }
    const SIT = { running: '⏳', done: '✔', error: '✖' };
    function ferramenta(d) {
      let f = mensagens.get('f' + d.itemId);
      if (!f) {
        if (!passos) {
          passos = { el: elemento('details'), t: elemento('summary'), n: 0 };
          passos.el.className = 'vd-passos'; passos.el.append(passos.t); por(passos.el);
        }
        f = { el: elemento('div'), s: elemento('span'), nome: elemento('b'), res: elemento('code'), de: passos };
        f.el.className = 'ia-fer'; f.s.className = 'ia-fer-s'; f.el.append(f.s, f.nome, f.res);
        mensagens.set('f' + d.itemId, f);
        passos.el.append(f.el); passos.n++;
      }
      f.s.textContent = SIT[d.status] || '•'; f.el.dataset.s = d.status;
      if (d.name) f.nome.textContent = d.name;
      if (d.summary) { f.res.textContent = d.summary; f.res.title = d.summary; }
      f.de.t.textContent = f.de.n === 1 ? '1 passo da IA' : f.de.n + ' passos da IA';
    }
    function pedirResposta(ev) {
      const n = elemento('section'), b = botao('Responder', () => abrirChat?.(job.chatSessionId), '');
      n.className = 'vd-cartao vd-pede'; n.setAttribute('role', 'alert');
      const t = elemento('div');
      t.append(elemento('b', 'A IA precisa da sua resposta'), elemento('p', String(ev.data.title || 'Abra a conversa para ler o pedido e responder.')));
      n.append(t);
      if (abrirChat) { const a = elemento('div'); a.className = 'vd-actions'; a.append(b); n.append(a); }
      passos = null;
      aprovacoes.set(ev.data.approvalId, { el: por(n), runId: ev.runId });
    }
    function tirarResposta(filtro) {
      for (const [id, a] of aprovacoes) if (filtro(id, a)) { a.el.remove(); aprovacoes.delete(id); }
    }
    // registra no trabalho o começo e o fim de cada resposta; sem isso a edição não sabe que a IA terminou
    async function anotarTurno(ev, sid) {
      const d = ev.data;
      const gravar = (rota, dados) => apiJob(rota, dados).catch((erro) => { if (!erro.status) throw erro; });
      if (ev.type === 'message.user' && job.execucao?.mensagem && job.execucao.mensagem === d.clientMessageId && !job.execucao.runId && d.runs?.[0]?.id) {
        runAtivo = { id: d.runs[0].id, rev: job.execucao.rev, sid };
        await gravar('/turno-chat', { rev: runAtivo.rev, runId: runAtivo.id });
      }
      if (ev.type === 'run.state' && ['completed', 'failed', 'cancelled', 'interrupted'].includes(d.status)) {
        const r = [job.execucao, turnoExtra, ...(job.turnosExtras || [])].find((x) => x?.runId === ev.runId)
          || (runAtivo?.id === ev.runId ? runAtivo : null);
        if (r && !r.fim && r.rev === job.revisao) await gravar('/fim-chat', { rev: r.rev, runId: ev.runId, status: d.status });
        if (runAtivo?.id === ev.runId) runAtivo = null;
        if (turnoExtra?.runId === ev.runId) turnoExtra = null;
      }
    }
    async function mostrarEvento(ev, sid) {
      const d = ev.data;
      if (ev.type === 'message.user') {
        if (!mensagens.has(d.messageId)) { const n = falaUsuario(d); mensagens.set(d.messageId, { el: n }); por(n); }
      } else if (ev.type === 'message.delta' || ev.type === 'message.final') {
        let m = mensagens.get(d.messageId);
        if (!m) {
          const p = await quemE(ev.participantId, sid).catch(() => null);
          if (job?.chatSessionId !== sid) return;
          m = falaIA(p); mensagens.set(d.messageId, m); por(m.el);
        }
        m.texto = ev.type === 'message.delta' ? m.texto + d.delta : String(d.text ?? '');
        m.sujo = true;
      } else if (ev.type === 'tool.started' || ev.type === 'tool.finished') ferramenta(d);
      else if (ev.type === 'approval.requested') pedirResposta(ev);
      else if (ev.type === 'approval.resolved') tirarResposta((id) => id === d.approvalId);
      else if (ev.type === 'run.error') linha(d.message || 'A IA encontrou um erro.', true);
      else if (ev.type === 'run.state' && ['completed', 'failed', 'cancelled', 'interrupted'].includes(d.status)) {
        tirarResposta((id, a) => a.runId === ev.runId);
        if (d.status === 'cancelled') linha('Resposta cancelada.');
        else if (d.status === 'interrupted') linha('Resposta interrompida. ' + (d.reason || ''), true);
      }
    }
    async function atualizarChat() {
      const sid = job?.chatSessionId;
      if (!sid || lendoChat) return;
      lendoChat = true;
      try {
        await conectar();
        if (chatId !== sid) {
          chatId = sid; ultimoEvento = 0; limparConversa();
        }
        for (let primeira = ultimoEvento === 0, mais = true; mais;) {
          const r = await chat.historico(sid, ultimoEvento);
          if (job?.chatSessionId !== sid || !el.isConnected) return;
          const fim = primeira || noFim();
          for (const ev of r.items) {
            await anotarTurno(ev, sid);
            await mostrarEvento(ev, sid);
            if (job?.chatSessionId !== sid) return;
            ultimoEvento = ev.seq || ultimoEvento;
          }
          for (const m of mensagens.values()) if (m.sujo) { m.corpo.replaceChildren(marcado(m.texto)); m.sujo = false; }
          ultimoEvento = r.lastEventId;
          if (r.items.length) { estadoCaixa(); if (fim) descer(); }
          mais = !!r.nextCursor;
        }
      } catch (_) { /* o histórico volta assim que o servidor responder */ }
      finally { lendoChat = false; estadoCaixa(); }
    }
    let volta = 0;
    async function ciclo() {
      if (!el.isConnected) { pararEscuta(); compositor?.pararDitado?.(false); return; }
      if (document.hidden && !intent && e?.estado !== 'parando' && ++volta % 6) return; // janela escondida: consulta de vez em quando
      ouvir();
      if (e?.estado === 'parando' && job?.chatSessionId) await concluirCancelamento(job)?.catch(() => {});
      if (intent) await despachar();
      await atualizarChat();
    }
    setInterval(ciclo, 900);
    montarCaixa();
    reset();
    seguro(async () => {
      abrindoEdicao = true;
      try {
        await listaJobs();
        const anterior = guarda.ler('ml-video-edicao');
        if (job) return;
        if (jobs.some((j) => j.id === anterior)) { await selecionarEdicao(anterior); return; }
        lembrar();
      } finally { abrindoEdicao = false; estadoCaixa(); if (!job) await restaurarNovo(); if (!job && v.estudio.value) await validarEstudio().catch(() => {}); }
    })();
    return {
      el,
      montar(container, opts) {
        abrirChat = opts?.abrirConversa;
        montarCaixa();
        if (el.parentElement !== container) container.replaceChildren(el);
        v.chatAbrir.hidden = !job?.chatSessionId || !abrirChat;
        conectar(true).catch((erro) => avisar(erro.message, true));
        ciclo();
      },
    };
  }
  let instalacao;
  M.videoPanel = (container, opts) => (instalacao ||= painel()).montar(container, opts);
  M.pages.video = () => M.videoPanel(M.$('#view'));
})();
