(function () {
  const url = '/api/video';
  const ready = new Set(['done', 'failed', 'cancelled', 'interrompido']);
  const status = { idle: 'Pronto para começar', aguardando: 'Aguardando os primeiros quadros', running: '● Ao vivo', done: 'Vídeo pronto', failed: 'Render com erro', cancelled: 'Render cancelado', parando: 'Parando o render', interrompido: 'Render interrompido' };
  const elemento = (tag, t) => Object.assign(document.createElement(tag), t == null ? {} : { textContent: t });
  const botao = (texto, acao, classe = 'ghost') => Object.assign(elemento('button', texto), { type: 'button', className: 'btn sm ' + classe, onclick: acao });
  const tempo = (t) => t == null ? '' : Math.floor(t / 60) + ':' + (t % 60).toFixed(1).padStart(4, '0');
  async function api(rota, dados) {
    const r = await fetch(rota, {
      cache: 'no-store', ...(dados ? { method: 'POST', headers: { 'X-MyLoot': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(dados) } : {}),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.erro || 'Não consegui acessar o MyLoot.');
    return d;
  }
  function opcoes(select, titulo, itens, anterior) {
    select.replaceChildren(new Option(titulo, ''), ...itens.map((x) => new Option(x.nome || x.titulo, x.id)));
    select.value = itens.some((x) => x.id === anterior) ? anterior : '';
  }
  function painel() {
    const el = elemento('section');
    el.className = 'ml-video';
    el.innerHTML = `
      <div class="vd-bar">
        <label class="vd-field"><span>Edições salvas</span><select data-v="jobs"></select></label>
        <button type="button" class="btn ghost" data-v="novo">Nova edição</button>
      </div>
      <p class="vd-status" role="status" data-v="aviso"></p>
      <div class="vd-col">
        <section class="vd-card" aria-label="Contexto e conversa da edição">
          <div class="vd-fields" data-v="setup">
            <label class="vd-field"><span>Fonte</span><select data-v="tipo"><option value="">Projeto local</option><option value="trello">Trello</option><option value="notion">Notion</option></select></label>
            <label class="vd-field" hidden><span data-v="grupoNome"></span><select data-v="grupo"></select></label>
            <label class="vd-field" hidden><span data-v="listaNome">Lista</span><select data-v="lista"></select></label>
            <label class="vd-field" hidden><span>Buscar</span><input data-v="busca" type="search"></label>
            <label class="vd-field" hidden><span data-v="itemNome"></span><select data-v="item"></select></label>
            <div data-v="conexao" hidden></div>
          </div>
          <details data-v="detalhes" hidden open>
            <summary data-v="titulo">Material da fonte</summary>
            <pre class="vd-sample" data-v="roteiro"></pre>
            <ul class="vd-checks" data-v="anexos"></ul>
          </details>
          <div class="vd-fields" data-v="materiais">
            <label class="vd-field"><span>Pasta de materiais (opcional)</span><input data-v="pasta" placeholder="Digite ou cole o caminho da pasta"></label>
            <div class="vd-actions"><button type="button" class="btn ghost" data-v="pastaEscolher">Escolher pasta</button></div>
            <p class="vd-status" data-v="pastaResumo" role="status" hidden></p>
            <label class="vd-field" data-v="copiarCampo" hidden><span><input data-v="copiarOriginais" type="checkbox"> Copiar originais também para esta pasta</span></label>
            <label class="vd-field"><span>Skill</span><select data-v="skill"></select></label>
          </div>
          <div class="vd-fields" data-v="modelos" hidden>
            <label class="vd-field"><span>IA</span><select data-v="perfil"></select></label>
            <label class="vd-field"><span>Modelo</span><select data-v="modelo"></select></label>
            <label class="vd-field"><span>Esforço</span><select data-v="esforco"></select></label>
            <label class="vd-field"><span>Permissões</span><select data-v="modo"></select></label>
          </div>
          <label class="vd-field" data-v="dir"><span>Direção</span><textarea data-v="direcao" rows="4" maxlength="12000" placeholder="Como você quer que o vídeo fique?"></textarea></label>
          <div class="vd-actions">
            <button type="button" class="btn" data-v="comecar">Começar edição</button>
            <button type="button" class="btn ghost" data-v="pastaAbrir" hidden>Abrir pasta</button>
            <button type="button" class="btn ghost" data-v="chatAbrir" hidden>Abrir conversa</button>
          </div>
          <div class="vd-log" data-v="chat" aria-label="Conversa da edição" hidden></div>
          <form class="vd-field" data-v="extra" hidden>
            <label class="vd-field"><span>Mensagem para a IA</span><textarea data-v="mensagem" rows="2" maxlength="12000"></textarea></label>
            <button type="submit" class="btn ghost sm">Enviar mensagem</button>
          </form>
        </section>
        <section class="vd-card" aria-label="Prévia e correções do vídeo">
          <div class="vd-state"><h3 data-v="estado">Prévia</h3><output data-v="tempo"></output></div>
          <div class="vd-preview">
            <p data-v="espera">Os quadros aparecem aqui durante a geração.</p>
            <img alt="Quadro da edição" data-v="img" hidden>
            <video data-v="player" controls playsinline preload="metadata" hidden></video>
          </div>
          <progress max="1" data-v="progress" aria-label="Progresso do render" hidden></progress>
          <div class="vd-actions">
            <button type="button" class="btn ghost sm" data-v="freeze" hidden>Congelar quadro</button>
            <button type="button" class="btn ghost sm" data-v="voltar" hidden>Voltar à prévia</button>
            <label class="vd-field" hidden><span>Assistir vídeo</span><select data-v="saida"></select></label>
            <button type="button" class="btn ghost sm" data-v="abrirMP4" hidden>Abrir MP4</button>
            <button type="button" class="btn ghost sm" data-v="mostrarMP4" hidden>Mostrar na pasta</button>
            <button type="button" class="btn danger sm" data-v="cancel" hidden>Parar render</button>
          </div>
          <section class="vd-card" data-v="correcoes" hidden>
            <h3>Pedir correção</h3>
            <div class="vd-fields">
              <label class="vd-field"><span>Alvo</span><select data-v="escopo"><option value="instante">Instante</option><option value="trecho">Trecho</option><option value="geral">Vídeo inteiro</option></select></label>
              <label class="vd-field"><span>Início em segundos</span><input data-v="t" type="number" step="0.1" min="0"></label>
              <label class="vd-field" hidden><span>Fim em segundos</span><input data-v="tf" type="number" step="0.1" min="0"></label>
            </div>
            <label class="vd-field"><span>O que precisa mudar?</span><textarea data-v="pedido" rows="3" maxlength="12000"></textarea></label>
            <div class="vd-actions">
              <button type="button" class="btn ghost sm" data-v="enfileirar">Enfileirar</button>
              <button type="button" class="btn sm" data-v="refazer">Aplicar correção</button>
            </div>
            <ul class="vd-pedidos" data-v="pedidos"></ul>
          </section>
        </section>
      </div>`;
    const v = Object.fromEntries([...el.querySelectorAll('[data-v]')].map((n) => [n.dataset.v, n]));
    let fonte, grupos, itens = [], versaoFonte = 0, grupoVersao = 0, itemVersao = 0, skillVersao = 0, pastaSugerida;
    let job, e, pedidos = [], quadro, exibido, congelado, assistindo, stream, usando = false, bloqueado = false, carregar = 0;
    let intent, fila, lendoChat = false, ultimoEvento = 0, chatId, chatReady = false, chatBoot, perfis = [], catalogo, opcoesExec, abrirChat, entregaSelo = '';
    let mensagens = new Map(), runAtivo, turnoExtra, cancelamento, cancelamentoEnviado, validacaoPasta = 0;
    const chat = M.videoChat();
    const req = (rota, dados) => api(url + rota, dados);
    const apiJob = (acao, dados, j = job) => req('/jobs/' + j.id + acao, dados);
    const avisar = (texto = '', erro = false) => { v.aviso.textContent = texto; v.aviso.classList.toggle('vd-error', erro); };
    const seguro = (fn) => async () => { try { await fn(); } catch (erro) { avisar(erro.message, true); } };
    const acao = (fn) => seguro(async () => {
      if (bloqueado) return;
      bloqueado = true;
      try { await fn(); } finally { bloqueado = false; }
    });
    const campo = (n, mostrar) => { v[n].parentElement.hidden = !mostrar; };
    const origem = () => v.tipo.value;
    function lembrar(id) { try { localStorage.setItem('ml-video-edicao', id || ''); } catch (_) {} }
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
        let antiga;
        try { antiga = tipo === 'trello' && localStorage.getItem('ml-video-quadro'); } catch (_) {}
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
        try { localStorage.setItem('ml-video-quadro', id); } catch (_) {}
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
      avisar(c.pastasNaoEncontradas?.length ? 'A pasta citada na fonte não está neste computador. Você pode indicar outra ou continuar sem ela.' : '');
    });
    async function skills() {
      const versao = ++skillVersao;
      const d = await req('/skills?pasta=' + encodeURIComponent(v.pasta.value.trim()));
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
    async function validarPasta() {
      const entrada = v.pasta.value.trim(), versao = ++validacaoPasta;
      const [p] = await Promise.all([entrada ? req('/pasta/validar', { caminho: entrada }) : null, skills()]);
      if (versao !== validacaoPasta || entrada !== v.pasta.value.trim()) return;
      v.pastaResumo.hidden = !p;
      v.pastaResumo.textContent = p?.existe ? p.arquivos + ' arquivo(s) na pasta' + (p.temEstruturaEstudio ? ' · Estrutura do estúdio' : '') :
        'Informe uma pasta existente abaixo da raiz do disco.';
      v.copiarCampo.hidden = !p?.existe || !fonte?.anexos.length;
      if (v.copiarCampo.hidden) v.copiarOriginais.checked = false;
    }
    v.pasta.onchange = seguro(validarPasta);
    v.pastaEscolher.onclick = acao(async () => {
      const p = await req('/pasta/escolher', {});
      if (p.aviso) avisar(p.aviso);
      if (!p.caminho) return;
      v.pasta.value = p.caminho;
      await validarPasta();
    });
    const nivel = { low: 'Baixo', medium: 'Médio', high: 'Alto', xhigh: 'Muito alto', max: 'Máximo' };
    function esforcos() {
      const m = catalogo?.models?.find((x) => x.id === v.modelo.value);
      const niveis = (m || catalogo?.inherited)?.efforts || [];
      opcoes(v.esforco, 'Padrão', niveis.map((x) => ({ id: x, nome: nivel[x] || x })), m?.defaultEffort);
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
      opcoes(v.modo, 'Padrão da ferramenta', (catalogo?.modes || []).map((x) => ({ id: x.id, nome: x.label })));
      esforcos();
    });
    async function conectar(atualizarPerfis = false) {
      if (chatReady && (!atualizarPerfis || perfis.length)) return;
      if (!chatBoot) chatBoot = (async () => {
        try {
          perfis = await chat.conectar();
          opcoes(v.perfil, 'Escolha a IA', perfis.map((p) => ({ id: p.id, nome: p.label })), perfis[0]?.id);
          await v.perfil.onchange();
          chatReady = true;
          v.modelos.hidden = !!job;
          if (!perfis.length && !job) avisar('Configure uma IA disponível na aba Chat para iniciar a edição.');
        } finally { chatBoot = null; }
      })();
      return chatBoot;
    }
    async function listaJobs() {
      const d = await req('/jobs');
      opcoes(v.jobs, 'Escolher edição', d.jobs.map((j) => ({ ...j, nome: j.titulo + ' · v' + j.revisao })), job?.id);
    }
    function exibirEstado() {
      const ativo = !!e && ['aguardando', 'running', 'parando'].includes(e.estado);
      v.estado.textContent = e ? (status[e.estado] || e.estado) + ' · v' + e.rev : 'Prévia';
      v.progress.hidden = !ativo;
      if (e?.progresso != null) v.progress.value = e.progresso; else v.progress.removeAttribute('value');
      const extraAtivo = job?.turnosExtras?.some((t) => t.rev === e?.rev && !t.fim);
      v.cancel.hidden = !ativo && !fila && !extraAtivo;
      v.cancel.disabled = e?.estado === 'parando' && !job.chatSessionId;
      v.cancel.textContent = extraAtivo && !ativo ? 'Parar IA' : 'Parar render';
      v.refazer.textContent = ativo ? 'Parar e refazer' : 'Aplicar correção';
      v.refazer.disabled = e?.estado === 'parando';
      v.comecar.hidden = !!job && !['idle', 'aguardando'].includes(e?.estado);
      v.comecar.textContent = job ? 'Iniciar com a IA' : 'Começar edição';
      if (e?.erro && !v.aviso.textContent) avisar(e.erro, true);
    }
    function desenharQuadro() {
      v.player.hidden = !assistindo;
      v.abrirMP4.hidden = v.mostrarMP4.hidden = !assistindo;
      if (assistindo) {
        v.espera.hidden = true; v.img.hidden = true; v.freeze.hidden = true; v.voltar.hidden = false;
        v.tempo.textContent = 'v' + assistindo + ' · ' + tempo(v.player.currentTime);
        return;
      }
      const alvo = congelado || quadro;
      v.voltar.hidden = !congelado;
      v.freeze.hidden = !exibido || !!congelado;
      v.espera.hidden = !!exibido;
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
      const nomes = { pendente: 'Pendente', feito: 'Aplicado', cancelado: 'Cancelado' };
      v.pedidos.replaceChildren(...pedidos.slice().reverse().map((p) => {
        const li = elemento('li');
        li.append(elemento('strong', 'v' + p.rev + ' · ' + (p.t == null ? 'Vídeo inteiro' : tempo(p.t) + (p.tFim == null ? '' : ' a ' + tempo(p.tFim))) + ' · ' + (nomes[p.status] || p.status) + (p.revAplicada ? ' em v' + p.revAplicada : '') + (p.origem === 'celular' ? ' · Pedido pelo celular' : '')), elemento('p', p.texto));
        if (p.snapshot) {
          const a = elemento('a', 'Ver quadro do pedido');
          a.href = url + '/jobs/' + job.id + '/snapshot/' + encodeURIComponent(p.snapshot.split(/[\\/]/).pop());
          a.target = '_blank'; a.rel = 'noopener'; li.append(a);
        }
        if (p.status === 'pendente') {
          const botoes = elemento('div'); botoes.className = 'vd-actions';
          botoes.append(botao('Aplicar', acao(() => pedirAplicacao(p))), botao('Cancelar pedido', acao(() => apiJob('/pedidos/' + p.id + '/cancelar', {}))));
          li.append(botoes);
        }
        return li;
      }));
    }
    function atualizar(d) {
      job = d.job; e = d.estado;
      const selo = d.entregas.join(',');
      if (entregaSelo !== selo) {
        entregaSelo = selo;
        opcoes(v.saida, 'Escolha a revisão', d.entregas.map((r) => ({ id: String(r), nome: 'Revisão ' + r })), assistindo && String(assistindo));
      }
      campo('saida', d.entregas.length > 0);
      v.chatAbrir.hidden = !job.chatSessionId || !abrirChat;
      v.extra.hidden = !job.chatSessionId;
      exibirEstado();
    }
    function ouvir() {
      if (stream || !job || !el.isConnected) return;
      const id = job.id;
      const s = stream = new EventSource(url + '/jobs/' + id + '/stream');
      const on = (tipo, fn) => s.addEventListener(tipo, (ev) => { if (s === stream && job?.id === id) fn(JSON.parse(ev.data)); });
      on('job.estado', atualizar);
      on('job.quadro', (q) => { quadro = q; desenharQuadro(); });
      on('job.pedido', (p) => { pedidos = p; desenharPedidos(); });
    }
    function pararEscuta() { stream?.close(); stream = null; }
    function baseVisual() {
      v.setup.hidden = v.materiais.hidden = v.dir.hidden = !!job;
      v.modelos.hidden = !!job || !chatReady;
      v.pastaAbrir.hidden = !job; v.correcoes.hidden = !job;
      v.chatAbrir.hidden = !job?.chatSessionId || !abrirChat;
      v.extra.hidden = !job?.chatSessionId;
      v.chat.hidden = true; v.chat.replaceChildren();
      campo('saida', false);
      entregaSelo = '';
      v.tempo.textContent = '';
      v.player.pause(); v.player.removeAttribute('src'); v.player.load();
      v.img.removeAttribute('src');
      if (!job) avisar();
      desenharQuadro(); exibirEstado();
    }
    function reset() {
      ++carregar;
      pararEscuta();
      job = e = quadro = exibido = congelado = assistindo = intent = fila = null;
      pedidos = []; runAtivo = turnoExtra = null; chatId = null; ultimoEvento = 0; mensagens = new Map(); cancelamentoEnviado = null;
      v.pedido.value = v.t.value = v.tf.value = '';
      baseVisual();
    }
    async function abrir(d) {
      reset();
      job = d.job; baseVisual();
      lembrar(job.id);
      v.detalhes.hidden = false; v.detalhes.open = false; v.titulo.textContent = job.titulo;
      v.roteiro.textContent = [job.direcao, d.contexto?.roteiroTexto, job.pastaMateriais ? 'Pasta de materiais: ' + job.pastaMateriais : '', job.skill ? 'Skill: ' + job.skill.nome : ''].filter(Boolean).join('\n\n');
      const arquivos = d.anexos || [];
      v.anexos.replaceChildren(...arquivos.map((a) => elemento('li', a.nomeOriginal + ' · ' + (a.status === 'ok' ? 'Pronto' : a.status === 'erro' ? a.erro : a.status))));
      atualizar(d); quadro = d.ultimo; pedidos = d.pedidos;
      desenharQuadro(); desenharPedidos(); ouvir();
      await listaJobs();
    }
    v.jobs.onchange = acao(async () => {
      const n = ++carregar, id = v.jobs.value;
      if (!id) return;
      const d = await req('/jobs/' + id);
      if (n === carregar) await abrir(d);
    });
    v.novo.onclick = acao(async () => {
      reset();
      lembrar();
      v.jobs.value = '';
      if (fonte) { mostrarFonte(fonte); v.detalhes.open = true; } else v.detalhes.hidden = true;
      await conectar().catch(() => {});
    });
    function escolhasChat() {
      const profileId = v.perfil.value;
      if (!profileId) return null;
      const modeId = v.modo.value || null;
      const mode = catalogo?.modes?.find((o) => o.id === modeId);
      if (mode?.wide && !window.confirm('Permitir “' + mode.label + '” nesta conversa? A IA poderá mudar arquivos fora desta pasta.')) return null;
      return { profileId, modelId: v.modelo.value || null, effort: v.esforco.value || null, modeId, confirmedWide: !!mode?.wide };
    }
    async function sessao() {
      await conectar();
      if (job.chatSessionId) return (await chat.dados(job.chatSessionId)).session;
      if (!opcoesExec) opcoesExec = escolhasChat();
      if (!opcoesExec) throw new Error('Selecione uma IA disponível para começar.');
      const j = job, s = await chat.criar(j, opcoesExec);
      await apiJob('/chat', { chatSessionId: s.id }, j);
      if (job?.id === j.id) job.chatSessionId = s.id;
      return s;
    }
    async function iniciar(p) {
      const j = job, s = await sessao();
      if (j.id !== job?.id) return;
      intent = { pedidoId: p?.id, j: j.id, sid: s.id };
      await despachar();
    }
    async function despachar() {
      if (!intent || usando || job?.id !== intent.j) return;
      usando = true;
      const i = intent;
      const j = job;
      let r, runId;
      const reservar = () => apiJob('/iniciar', { pedidoId: i.pedidoId }, j);
      const liberar = () => r?.clientMessageId && !runId ?
        apiJob('/liberar', { clientMessageId: r.clientMessageId }, j).catch(() => {}) : null;
      const aguardar = () => {
        fila = r.fila;
        if (fila) { avisar('Na fila de edição · posição ' + fila); exibirEstado(); }
        return fila;
      };
      try {
        const d = await chat.dados(i.sid);
        if (intent !== i || d.activeRuns?.length) return;
        r = await reservar();
        if (intent !== i) { await liberar(); return; }
        if (aguardar()) return;
        const enviar = () => chat.mensagem(i.sid, r.promptInicial, r.clientMessageId);
        let turno;
        try { turno = await enviar(); }
        catch (erro) {
          if (erro.code !== 'folder_untrusted') throw erro;
          const ativos = d.session.participants.filter((p) => !p.inactive);
          const p = ativos.find((p) => p.id === erro.participantId) || (ativos.length === 1 && !erro.participantId ? ativos[0] : null);
          if (!p) throw erro;
          if (!window.confirm('A IA vai trabalhar nesta pasta. Você confia nos arquivos e instruções dela?\n\n' + p.cwd)) {
            if (intent === i) intent = null;
            await liberar();
            return;
          }
          await chat.confiar(i.sid, p);
          if (intent !== i) { await liberar(); return; }
          r = await reservar();
          if (intent !== i) { await liberar(); return; }
          if (aguardar()) return;
          turno = await enviar();
        }
        runId = turno.runs?.[0]?.id;
        if (!runId) throw new Error('O chat não confirmou o envio da direção.');
        if (job?.id === j.id) runAtivo = { rev: r.job.revisao, id: runId, sid: i.sid };
        await apiJob('/turno-chat', { rev: r.job.revisao, runId }, j);
        if (intent === i) { intent = null; avisar('Direção enviada à IA.'); }
      } catch (erro) {
        await liberar();
        if (intent === i) { intent = null; fila = null; exibirEstado(); avisar(erro.message, true); }
      } finally { usando = false; }
    }
    v.comecar.onclick = acao(async () => {
      opcoesExec = escolhasChat();
      if (!opcoesExec && v.perfil.value) return; // recusou o modo amplo: não criar nem perguntar de novo
      if (!job) {
        if (origem() && !fonte) throw new Error('Escolha um cartão ou página.');
        avisar('Preparando roteiro e anexos…');
        const d = await req('/jobs', { fonte: fonte?.fonte, direcao: v.direcao.value, pastaMateriais: v.pasta.value.trim(),
          skillId: v.skill.value, copiarOriginais: !v.copiarCampo.hidden && v.copiarOriginais.checked, baixarAnexos: [...v.anexos.querySelectorAll('input:checked')].map((c) => c.value) });
        await abrir(d);
      }
      try { await iniciar(); }
      catch (erro) { avisar('Edição salva. ' + erro.message, true); }
    });
    v.pastaAbrir.onclick = seguro(() => apiJob('/abrir', { alvo: 'pasta' }));
    v.chatAbrir.onclick = () => { if (job?.chatSessionId) abrirChat?.(job.chatSessionId); };
    v.extra.onsubmit = (ev) => {
      ev.preventDefault();
      acao(async () => {
        const mensagem = v.mensagem.value.trim();
        if (!mensagem || !job?.chatSessionId) return;
        if ((await chat.dados(job.chatSessionId)).activeRuns.length) throw new Error('Espere a IA terminar antes de enviar outra mensagem.');
        const j = job;
        const turno = await chat.mensagem(j.chatSessionId, mensagem, crypto.randomUUID());
        const runId = turno.runs?.[0]?.id;
        if (!runId) throw new Error('O chat não confirmou o envio da mensagem.');
        if (job?.id === j.id) turnoExtra = { rev: j.revisao, runId };
        await apiJob('/turno-chat', { rev: j.revisao, runId, extra: true }, j);
        v.mensagem.value = '';
      })();
    };
    v.saida.onchange = () => {
      if (!v.saida.value) return v.voltar.click();
      assistindo = Number(v.saida.value);
      v.player.src = url + '/jobs/' + job.id + '/saida?rev=' + assistindo;
      desenharQuadro();
    };
    v.player.ontimeupdate = () => { if (assistindo) v.tempo.textContent = 'v' + assistindo + ' · ' + tempo(v.player.currentTime); };
    v.player.onpause = () => { if (assistindo) v.t.value = v.player.currentTime; };
    v.abrirMP4.onclick = seguro(() => apiJob('/abrir', { alvo: 'saida', rev: assistindo }));
    v.mostrarMP4.onclick = seguro(() => apiJob('/abrir', { alvo: 'mostrar-saida', rev: assistindo }));
    v.freeze.onclick = acao(async () => {
      const f = exibido;
      if (!f) return;
      congelado = await apiJob('/congelar', { rev: f.rev, seq: f.seq });
      v.t.value = congelado.t;
      desenharQuadro();
    });
    v.voltar.onclick = () => {
      assistindo = congelado = null; v.saida.value = ''; v.t.value = '';
      v.player.pause(); v.player.removeAttribute('src'); v.player.load();
      desenharQuadro();
    };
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
      intent = fila = cancelamentoEnviado = null;
      atualizar(await apiJob('/cancelar', { rev: j.revisao }, j));
      await concluirCancelamento(j);
    }
    v.cancel.onclick = acao(parar);
    v.escopo.onchange = () => { campo('tf', v.escopo.value === 'trecho'); campo('t', v.escopo.value !== 'geral'); };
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
      if (e.estado === 'parando') { avisar('O pedido ficou salvo. Aplique assim que o render parar.'); return; }
      if (e.estado === 'idle') throw new Error('Comece a edição antes de aplicar uma correção.');
      try { await iniciar(p); } catch (erro) { avisar('Pedido salvo. ' + erro.message, true); }
    }
    async function corrigir(imediato) {
      const escopo = v.escopo.value;
      const t = v.t.value === '' ? (assistindo ? v.player.currentTime : (congelado || exibido)?.t) : Number(v.t.value);
      let snapshot = congelado?.t === t && !assistindo ? congelado.id : null;
      if (!v.pedido.value.trim()) throw new Error('Descreva a correção.');
      if (!snapshot && !assistindo && escopo !== 'geral' && exibido?.t === t) {
        snapshot = (await apiJob('/congelar', { rev: exibido.rev, seq: exibido.seq })).id;
      }
      const imagem = escopo !== 'geral' && Math.abs(v.player.currentTime - t) < 0.04 ? captura() : null;
      const ativo = e && !ready.has(e.estado) && e.estado !== 'idle';
      const p = await apiJob('/corrigir', { texto: v.pedido.value, escopo, t, tFim: v.tf.value === '' ? null : Number(v.tf.value),
        rev: assistindo || congelado?.rev || exibido?.rev || job.revisao, snapshot, imagem,
        modo: imediato ? (ativo ? 'interromper_e_refazer' : 'aplicar_agora') : 'enfileirar' });
      v.pedido.value = ''; avisar('Correção salva na revisão ' + p.rev + '.');
      if (imediato) await pedirAplicacao(p);
    }
    v.enfileirar.onclick = acao(() => corrigir(false));
    v.refazer.onclick = acao(() => corrigir(true));
    async function atualizarChat() {
      const sid = job?.chatSessionId;
      if (!sid || lendoChat) return;
      lendoChat = true;
      try {
        await conectar();
        if (chatId !== sid) {
          chatId = sid; ultimoEvento = 0; mensagens = new Map(); v.chat.replaceChildren();
        }
        const r = await chat.historico(sid, ultimoEvento);
        if (job?.chatSessionId !== sid) return;
        for (const ev of r.items) {
          const d = ev.data;
          if (ev.type === 'message.user' && job.execucao?.mensagem && job.execucao.mensagem === d.clientMessageId && !job.execucao.runId && d.runs?.[0]?.id) {
            runAtivo = { id: d.runs[0].id, rev: job.execucao.rev, sid };
            await apiJob('/turno-chat', { rev: runAtivo.rev, runId: runAtivo.id });
          }
          if (ev.type === 'run.state' && ['completed', 'failed', 'cancelled', 'interrupted'].includes(d.status)) {
            const r = [job.execucao, turnoExtra, ...(job.turnosExtras || [])].find((x) => x?.runId === ev.runId)
              || (runAtivo?.id === ev.runId ? runAtivo : null);
            if (r && !r.fim && r.rev === job.revisao) {
              await apiJob('/fim-chat', { rev: r.rev, runId: ev.runId, status: d.status });
              if (runAtivo?.id === ev.runId) runAtivo = null;
              if (turnoExtra?.runId === ev.runId) turnoExtra = null;
            }
          }
          if (ev.type === 'approval.requested') {
            const n = elemento('p', 'A IA precisa da sua resposta. Abra a conversa para revisar.');
            v.chat.append(n); v.chat.hidden = false;
          }
          if (!['message.user', 'message.delta', 'message.final'].includes(ev.type)) continue;
          let n = mensagens.get(d.messageId);
          if (!n) { n = elemento('p'); mensagens.set(d.messageId, n); v.chat.append(n); }
          n.textContent = ev.type === 'message.delta' ? n.textContent + d.delta : d.text;
          if (ev.type === 'message.user' && String(d.text).startsWith('Edição de vídeo no MyLoot.')) {
            n.textContent = String(d.text).split('\n\n').slice(1, 4).filter((s) => /^Direção do usuário:|^Pedido /.test(s)).join('\n');
          }
          v.chat.hidden = false;
        }
        if (r.items.length) v.chat.scrollTop = v.chat.scrollHeight;
        ultimoEvento = r.lastEventId;
      } catch (_) { /* o histórico volta assim que o servidor responder */ }
      finally { lendoChat = false; }
    }
    async function ciclo() {
      if (!el.isConnected) { pararEscuta(); return; }
      ouvir();
      if (e?.estado === 'parando' && job?.chatSessionId) await concluirCancelamento(job)?.catch(() => {});
      if (intent) await despachar();
      await atualizarChat();
    }
    setInterval(ciclo, 900);
    reset();
    seguro(skills)();
    seguro(async () => {
      await listaJobs();
      let anterior;
      try { anterior = localStorage.getItem('ml-video-edicao'); } catch (_) {}
      if (!job && [...v.jobs.options].some((o) => o.value && o.value === anterior)) {
        v.jobs.value = anterior;
        await v.jobs.onchange();
      }
    })();
    return {
      el,
      montar(container, opts) {
        abrirChat = opts?.abrirConversa;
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
