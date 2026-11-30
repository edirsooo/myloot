// Extras: modelos de item e a seção Dados e backup das Configurações (backup completo, só dos registros, cópias automáticas, exportar).
(function () {
  const { esc, $ } = M;

  // ----- modelos -----
  M.modelos = () => M.db.items.filter((i) => i.modelo).sort((a, b) => (a.title || '').localeCompare(b.title || '', 'pt'));
  M.novoComModelo = (o) => {
    o = o || {};
    const L = M.modelos();
    const irLib = () => { if (!o.client && M.ui.page !== 'lib') { M.ui.page = 'lib'; M.render(); } };
    if (!L.length) { irLib(); return M.newItemDialog(o); }
    const m = M.modal(`<div class="modal-h"><h2>${M.uiIc('novo', '＋')} Novo item</h2><button class="icon-btn" id="x" aria-label="Fechar">${M.uiIc('fechar', '✕')}</button></div>
      <div class="modal-b novo-b"><div class="mod-grid">
        <button class="mod destaque" data-m=""><span class="em">${M.uiIc('arquivo', '📄')}</span><span class="tx"><b>Em branco</b><small>Começar do zero</small></span></button>
        <button class="mod destaque" data-m="voz"><span class="em">${M.uiIc('voz','🎙️')}</span><span class="tx"><b>Por voz</b><small>Fale e a IA organiza</small></span></button>
        ${L.map((it) => { const d = it.desc || M.type(it.type).name; return `<button class="mod" data-m="${esc(it.id)}" style="--c:${M.type(it.type).color}" title="${esc(d)}"><span class="em">${M.type(it.type).em}</span><span class="tx"><b>${esc((it.title || 'Sem título').replace(/^modelo:?\s*/i, ''))}</b><small>${esc(d)}</small></span></button>`; }).join('')}
      </div><small style="color:var(--faint)">Os modelos são exemplos para adaptar à sua marca. Para criar o seu, abra um item e ligue “${M.uiIc('personalizar', '📐', { size: 14 })} Usar como modelo”.</small></div>`);
    $('#x', m).onclick = M.closeModal;
    m.onclick = (e) => {
      const b = e.target.closest('[data-m]'); if (!b) return;
      if (b.dataset.m === 'voz') { M.closeModal(); return M.voz(); }
      M.closeModal(); irLib();
      const base = M.db.items.find((i) => i.id === b.dataset.m);
      if (!base) return M.newItemDialog(o);
      const it = M.createItem(Object.assign({
        type: base.type, title: (base.title || '').replace(/^modelo:?\s*/i, ''), desc: base.desc, content: base.content, cat: base.cat, tags: base.tags.slice(),
        checklist: base.checklist.filter(Boolean).map((c) => ({ id: M.uid(), t: c.t, done: false })), links: base.links.map((l) => Object.assign({}, l, { id: M.uid() })),
      }, o));
      M.openItem(it.id);
      setTimeout(() => { const t = $('#eTitle'); if (t) { t.focus(); t.select(); } }, 50);
    };
  };

  // ----- Configurações → Dados e backup -----
  // Do mais completo ao mais leve: backup completo (.zip com os anexos), backup só dos registros (.json ou .myloot com senha),
  // as cópias automáticas que o servidor guarda sozinho e a exportação em Markdown. Restaurar é um botão só: o arquivo escolhido decide o caminho.
  const tam = (n) => (n >= 1073741824 ? (n / 1073741824).toFixed(1).replace('.', ',') + ' GB' : M.size(n));
  const plural = (n, um, varios) => { n = Number(n) || 0; return n + ' ' + (n === 1 ? um : varios); }; // número de fora do arquivo nunca vira HTML
  const contagem = (o) => [plural(o.itens, 'item', 'itens'), plural(o.tarefas, 'tarefa', 'tarefas'), plural(o.clientes, 'cliente', 'clientes')].join(' · ');
  const agora = () => ({ itens: M.db.items.length, tarefas: M.db.tasks.length, clientes: M.db.clients.length });
  const dataHora = (ms) => { const d = new Date(ms), p = (n) => String(n).padStart(2, '0'); return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} às ${p(d.getHours())}:${p(d.getMinutes())}`; };
  M.dadosExtras = () => {
    const n = (k) => (M.db[k] || []).length;
    return `
    <div class="bk-bloco">
      <div class="bk-t">${M.uiIc('backup', '💾')} Backup completo <span class="tag">recomendado</span></div>
      <p class="bk-p">Um arquivo .zip com os registros, as versões antigas das fichas e os arquivos anexados (PDFs, imagens, áudios). É o que serve para trocar de computador ou guardar num HD externo.</p>
      <p class="bk-p" id="cBakChat"><b>Não inclui as conversas do Chat da aba IA.</b> Para guardá-las, abra IA → Chat → ⋯ → “Exportar backup do chat”. As edições de vídeo também não vão.</p>
      <div class="row bk-btns"><a class="btn" id="cBakC" href="/api/backup/completo" download style="flex:none">${M.uiIc('backup', '💾')} Backup completo (com anexos)</a>${M.hint('As chaves da IA, do Notion e do Trello não entram no backup. No outro computador, conecte de novo.')}</div>
      <small class="bk-info" id="cBakInfo"></small>
    </div>
    <div class="bk-bloco">
      <div class="bk-t">${M.uiIc('arquivo', '📄')} Backup só dos registros (sem anexos)</div>
      <p class="bk-p">Arquivo pequeno com itens, tarefas, clientes, Financeiro, Rotina e as versões antigas das fichas. Os arquivos anexados não vão junto: em outro computador os itens abrem, mas os anexos ficam faltando.</p>
      <div class="row bk-btns"><a class="btn ghost" id="cBak" href="/api/backup" download="myloot-backup.json" style="flex:none">${M.uiIc('baixar', '⬇️')} Baixar registros (.json)</a><button class="btn ghost" id="cBakS" style="flex:none">${M.uiIc('backup', '🔒')} Baixar registros com senha</button>${M.hint('O arquivo .myloot só abre com a senha (criptografia AES-256). Bom para guardar no Drive ou mandar por e-mail. Se esquecer a senha, não tem como recuperar.')}</div>
    </div>
    <div class="bk-bloco so-pc">
      <div class="bk-t">${M.uiIc("enviar", "📥")} Trazer do outro computador ou restaurar um backup</div>
      <p class="bk-p">Usa o MyLoot em dois computadores, ou trocou de computador? É assim que os dados passam de um para o outro:</p>
      <ol class="bk-passos"><li><b>No computador de onde os dados saem:</b> clique em “Backup completo (com anexos)” e leve o arquivo .zip (pen drive, Drive, e-mail).</li><li><b>Neste computador:</b> clique no botão abaixo e escolha esse arquivo.</li><li><b>Escolha o jeito:</b> <b>Juntar</b> acrescenta o que falta e não apaga nada daqui. <b>Substituir tudo</b> troca o que está aqui pelo backup (é o restaurar).</li></ol>
      <div class="row bk-btns"><button class="btn" id="cRes" style="flex:none">${M.uiIc("enviar", "📥")} Trazer ou restaurar</button><button class="btn ghost" id="cTrz" style="flex:none" hidden></button>${M.hint('Aceita o .zip do backup completo e também o .json ou .myloot (só os registros, sem os anexos). Para Juntar, aceita ainda os arquivos da pasta MyLoot-sync/aparelhos, da antiga sincronização.')}<input type="file" id="cResF" accept=".zip,.json,.myloot,application/zip,application/json" hidden></div>
      <small class="bk-info">🔑 As chaves da IA, do Notion e do Trello não vão no backup: neste computador, conecte de novo em Configurações → Notion e Trello.</small>
    </div>
    <div class="bk-bloco so-pc" id="cSaiu" hidden>
      <div class="bk-t" id="cSaiuT">🔄 Sincronização entre computadores (saiu)</div>
      <div id="cSaiuP"></div>
    </div>
    <div class="bk-bloco so-pc">
      <div class="bk-t">🕘 Cópias automáticas</div>
      <p class="bk-p">O MyLoot guarda sozinho uma cópia dos registros por dia (ficam as 20 mais novas) e mais uma sempre que você restaura ou junta algo. Voltar para uma cópia não mexe nos arquivos anexados.</p>
      <div class="bk-lista" id="cCopias"><small style="color:var(--faint)">Procurando as cópias…</small></div>
    </div>
    <div class="bk-bloco">
      <div class="bk-t">${M.uiIc('pasta', '🗂️')} Exportar para usar fora do MyLoot</div>
      <p class="bk-p">Vem dentro do .zip: ${plural(n('items'), 'item', 'itens')} da Biblioteca (um arquivo .md por item, com os anexos), ${plural(n('clients'), 'cliente', 'clientes')}, ${plural(n('tasks'), 'tarefa', 'tarefas')}, ${plural(n('fin'), 'lançamento', 'lançamentos')} do Financeiro (planilha .csv), ${plural(n('habits'), 'hábito', 'hábitos')}, ${plural(n('goals'), 'meta', 'metas')} e ${plural(n('tools'), 'ferramenta sua', 'ferramentas suas')}. Não vem: Lixeira, pontos e configurações. Serve para ler no Obsidian ou em outro app. Para guardar e restaurar, use o backup completo.</p>
      <div class="row bk-btns">${M.remoto ? '<small style="color:var(--faint)">💻 Só dá para exportar no computador onde o MyLoot está instalado.</small>' : '<a class="btn ghost" id="cExp" href="/api/exportar-md" style="flex:none">' + M.uiIc('pasta', '🗂️') + ' Exportar tudo em Markdown (.zip)</a>'}${M.hint('Extraia o .zip e abra a pasta no Obsidian como cofre. Dentro vem um LEIA-ME com a lista do que foi exportado.')}</div>
    </div>`;
  };

  // pergunta antes de trocar os dados, dizendo o que entra e o que sai (as linhas já chegam prontas e com o texto de fora escapado)
  const confirmaTroca = (titulo, linhas, botao, icone = 'enviar', emoji = '⬆️') => new Promise((res) => {
    let feito = false; const fim = (v) => { if (!feito) { feito = true; res(v); } };
    const m = M.modal(`<div class="modal-h"><h2>${M.uiIc(icone, emoji)} ${esc(titulo)}</h2><button class="icon-btn" id="x" aria-label="Fechar">${M.uiIc('fechar', '✕')}</button></div><div class="modal-b"><ul class="bk-troca">${linhas.filter(Boolean).map((l) => `<li>${l}</li>`).join('')}</ul>
      <div class="row" style="justify-content:flex-end"><button class="btn ghost" id="cn" style="flex:none">Cancelar</button><button class="btn danger" id="cy" style="flex:none">${M.uiIc(icone, emoji)} ${esc(botao)}</button></div></div>`, { small: true, onClose: () => fim(false) });
    $('#x', m).onclick = M.closeModal; $('#cn', m).onclick = M.closeModal;
    $('#cy', m).onclick = () => { fim(true); M.closeModal(); };
  });
  const saiAgora = () => `<b>Sai:</b> o que está no MyLoot agora (${contagem(agora())}). Fica guardado em Cópias automáticas, como “guardada antes de restaurar”.`;
  const CHAVES = '<b>Chaves:</b> as da IA, do Notion e do Trello não vão no backup. Em outro computador, conecte de novo.';
  const recarrega = async (msg, nav) => {
    await M.load(); M.fichasSoltar(); M.applySettings(); M.toast(msg);
    if (M.navRevisao === nav && !M.modalOpen()) M.go('lib');
    else M.render();
  };
  // o anexo que espera num nome próprio (regra em juntar.js) aparece com o nome de sempre
  const nomeAnexo = (f) => String(f).replace(/^(tv-falta-[0-9a-f]{12}-)+/, '');
  const anexosPendentes = (a) => {
    const pendentes = a.pendentes || [], conferir = a.conferir || [];
    if (!pendentes.length && !conferir.length) return '';
    const itens = (L) => L.map(({ arquivo, caminhos }) => '<li>' + esc(nomeAnexo(arquivo))
      + (caminhos.length ? '<br>Arquivos com o mesmo nome: ' + caminhos.map(esc).join('<br>') : '') + '</li>').join('');
    const escolha = pendentes.some((p) => p.caminhos.length) ? ' Se só tiver a pasta antiga, confira o conteúdo nesses caminhos e anexe manualmente o arquivo que você escolher.' : '';
    const faltam = pendentes.length ? '<b>Anexos pendentes (' + pendentes.length + '):</b> estes arquivos faltam neste computador. '
      + 'No outro computador, gere um “Backup completo (com anexos)” e use “Trazer ou restaurar” → “Juntar” com o ZIP.' + escolha
      + '<ul style="overflow-wrap:anywhere">' + itens(pendentes) + '</ul>' : '';
    const checar = conferir.length ? '<b>Anexos com cópias a conferir (' + conferir.length + '):</b> a cópia local e a da pasta antiga têm o mesmo nome. Compare o conteúdo para identificar a versão que você quer manter.'
      + '<ul style="overflow-wrap:anywhere">' + itens(conferir) + '</ul>' : '';
    return faltam + checar;
  };

  // a etiqueta é o primeiro arquivo do ZIP e não é compactada: dá para ler só o começo, sem carregar o backup inteiro
  async function lerEtiqueta(f) {
    try {
      const b = new Uint8Array(await f.slice(0, 4096).arrayBuffer()), v = new DataView(b.buffer), dec = new TextDecoder();
      if (v.getUint32(0, true) !== 0x04034b50) return null;
      const nl = v.getUint16(26, true), ini = 30 + nl + v.getUint16(28, true);
      if (dec.decode(b.subarray(30, 30 + nl)) !== 'myloot-backup.json') return null;
      const j = JSON.parse(dec.decode(b.subarray(ini, ini + v.getUint32(18, true))));
      return j.formato === 'myloot-completo' ? j : null;
    } catch (_) { return null; }
  }
  // manda o ZIP direto do disco (não passa pela memória) e mostra o andamento
  function enviarZip(f, rota, titulo) {
    const m = M.modal(`<div class="modal-h"><h2>${titulo || M.uiIc('enviar', '⬆️') + ' Restaurando o backup'}</h2></div><div class="modal-b"><div class="bk-barra"><i id="bkP"></i></div><small id="bkT" style="color:var(--dim)" aria-live="polite">Enviando o arquivo…</small><small style="color:var(--faint)">Não feche o MyLoot até terminar. Backup grande pode levar alguns minutos.</small></div>`, { small: true });
    const fecha = () => { if (m.isConnected) M.closeModal(); };
    return new Promise((ok, no) => {
      const x = new XMLHttpRequest();
      x.open('POST', rota || '/api/restore/completo'); x.setRequestHeader('X-MyLoot', '1'); x.setRequestHeader('Content-Type', 'application/zip');
      x.upload.onprogress = (e) => {
        if (!e.lengthComputable || !m.isConnected) return;
        const p = Math.round((e.loaded / e.total) * 100);
        $('#bkP', m).style.width = p + '%'; $('#bkT', m).textContent = p < 100 ? `Enviando o arquivo… ${p}% de ${tam(e.total)}` : rota ? 'Comparando com o que está aqui…' : 'Conferindo o backup e copiando os anexos…';
      };
      x.onload = () => { fecha(); let j = {}; try { j = JSON.parse(x.responseText); } catch (_) {} if (x.status === 200) ok(j); else no(new Error(j.erro || 'erro ' + x.status)); };
      x.onerror = () => { fecha(); no(new Error('A conexão com o MyLoot caiu no meio do envio. Tente de novo.')); };
      x.send(f);
    });
  }
  // ----- Trazer do outro computador: um botão só, e a pessoa escolhe entre juntar (padrão) e substituir tudo -----
  const ROT = { items: ['item', 'itens'], tasks: ['tarefa', 'tarefas'], clients: ['cliente', 'clientes'], opps: ['oportunidade', 'oportunidades'], fin: ['lançamento', 'lançamentos'], habits: ['hábito', 'hábitos'], goals: ['meta', 'metas'], tools: ['ferramenta', 'ferramentas'], homeWidgets: ['bloco do Início', 'blocos do Início'] };
  const porTipo = (g) => Object.keys(ROT).filter((k) => g[k]).map((k) => plural(g[k], ...ROT[k])).join(', ');
  M.trazerArquivo = (f) => {
    const m = M.modal(`<div class="modal-h"><h2>📥 Como trazer?</h2><button class="icon-btn" id="x" aria-label="Fechar">✕</button></div><div class="modal-b">
      <small style="color:var(--dim);overflow-wrap:anywhere">${esc(f.name)} · ${tam(f.size)}</small>
      <button class="mod destaque bk-modo" id="tJ"><span class="em">➕</span><span class="tx"><b>Juntar com o que está aqui (recomendado)</b><small>Acrescenta o que falta. Nada deste computador é apagado nem trocado. Você vê a prévia antes de confirmar.</small></span></button>
      <button class="mod bk-modo" id="tS"><span class="em">♻️</span><span class="tx"><b>Substituir tudo (restaurar)</b><small>O que está aqui sai e entra o backup. Antes, o MyLoot guarda uma cópia automática do que está aqui.</small></span></button>
    </div>`, { small: true });
    $('#x', m).onclick = M.closeModal;
    $('#tJ', m).onclick = () => { M.closeModal(); juntarArquivo(f); };
    $('#tS', m).onclick = () => { M.closeModal(); M.restaurarArquivo(f); };
  };
  async function juntarArquivo(f) {
    let id = '';
    try {
      const pk = new Uint8Array(await f.slice(0, 4).arrayBuffer()), zip = pk[0] === 0x50 && pk[1] === 0x4b && pk[2] === 3 && pk[3] === 4;
      const corpo = zip ? f : new Blob([await M.corpoRestaurar(f)]);
      await M.exigeSalvo('não comecei a juntar');
      const p = await enviarZip(corpo, '/api/trazer/previa', '📥 Preparando a prévia'); id = p.id;
      const ver = (c) => { // c: como fica (r, anexos, muda, versoes), sem ou com a confirmação dos anexos que não deu para conferir
      const r = c.r, ax = c.anexos, nada = !c.muda && !ax.novos && !ax.dois && !c.versoes, soAnexo = !nada && !c.muda;
      const linhas = [
        p.aparelho ? `<b>Arquivo da antiga sincronização:</b> os registros que o computador “${esc(p.aparelho)}” deixou na nuvem. ${p.pasta ? 'Pasta identificada: <span style="overflow-wrap:anywhere">' + esc(p.pasta) + '</span>.' : ''}` : '',
        nada ? `<b>Nada novo:</b> ${(ax.faltam || ax.conferir?.length) ? 'os registros deste arquivo já estão aqui.' : 'tudo o que está neste backup já está aqui.'}` : soAnexo ? '<b>Registros:</b> nada novo, todos já estão aqui.' : '',
        anexosPendentes(ax),
        (r.semConferir || []).length ? `<b>Anexos que não deu para conferir (${r.semConferir.length}):</b> este arquivo não diz qual era o conteúdo deles no outro computador. Os daqui continuam como estão, e a ficha de lá fica ao lado, esperando o arquivo dela. Para não repetir fichas, traga o Backup completo (com anexos) de lá.<ul style="overflow-wrap:anywhere">${r.semConferir.map((f) => '<li>' + esc(nomeAnexo(f)) + '</li>').join('')}</ul>` : '',
        c.versoes ? `<b>Versões antigas das fichas:</b> ${plural(c.versoes, 'entra', 'entram')} ao lado das que já estão aqui.` : '',
        p.versoesRuins ? `<b>Atenção:</b> ${plural(p.versoesRuins, 'histórico de versões do backup não abre e fica', 'históricos de versões do backup não abrem e ficam')} de fora (continuam no backup).` : '',
        p.versoesFora ? '<b>Versões antigas das fichas:</b> eram grandes demais para este arquivo. Elas vêm no Backup completo.' : '',
        r.totalNovos ? `<b>Entram (${r.totalNovos}):</b> ${porTipo(r.novos)}.` : '',
        r.totalDuas ? `<b>Ficam em duas versões (${r.totalDuas}):</b> ${porTipo(r.duas)}. O mesmo registro está diferente nos dois computadores: a versão daqui continua como está, e a outra entra ao lado com “(do outro computador)” no nome.${r.duas.fin ? ' No Financeiro, a segunda versão aparece mas não entra nas contas até você escolher qual vale.' : ''}` : '',
        r.iguais + r.jaTrazidos ? `<b>Já estão aqui:</b> ${plural(r.iguais + r.jaTrazidos, 'registro', 'registros')}. Não duplicam.` : '',
        r.naLixeira ? `<b>Na Lixeira daqui:</b> ${plural(r.naLixeira, 'registro que você apagou neste computador continua', 'registros que você apagou neste computador continuam')} na Lixeira.` : '',
        r.lixeira ? `<b>Lixeira:</b> ${plural(r.lixeira, 'entrada', 'entradas')} da Lixeira do outro computador.` : '',
        ax.novos || ax.dois ? `<b>Anexos:</b> ${plural(ax.novos + ax.dois, 'arquivo entra', 'arquivos entram')}${ax.dois ? ` (${plural(ax.dois, 'tem o mesmo nome de um daqui com outro conteúdo: os dois ficam', 'têm o mesmo nome de um daqui com outro conteúdo: os dois ficam')})` : ''}.` : '',
        r.pontos ? '<b>Pontos e conquistas:</b> o que o outro computador tem a mais entra aqui, sem somar duas vezes. O que já deu pontos lá não dá de novo aqui.' : '',
        r.ajustes ? '<b>Ajustes:</b> entra o que aqui ainda não existe.' : '',
        p.semAnexos && !(ax.faltam || ax.conferir?.length) ? '<b>Arquivo de registros:</b> para trazer os arquivos anexados junto, escolha um Backup completo (com anexos).' : '',
        ax.ignorados ? `<b>Atenção:</b> ${plural(ax.ignorados, 'arquivo de nome inválido fica', 'arquivos de nome inválido ficam')} de fora (continuam no backup).` : '',
        r.opcoes || r.mantidos ? `<b>Categorias, colunas e listas:</b> ${[r.opcoes ? plural(r.opcoes, 'que falta aqui entra', 'que faltam aqui entram') : '', r.mantidos ? plural(r.mantidos, 'diferente fica como está neste computador', 'diferentes ficam como estão neste computador') : ''].filter(Boolean).join('; ')}.` : '',
        nada || soAnexo ? '' : 'Configurações: ficam as deste computador. Pontos e nível: fica o maior, sem somar duas vezes.',
        nada || soAnexo ? '' : 'Antes de juntar, o MyLoot guarda uma cópia automática do que está aqui.'];
      return { html: `<ul class="bk-troca">${linhas.filter(Boolean).map((l) => `<li>${l}</li>`).join('')}</ul>${duasHTML(r.lista)}`, nada, botao: !soAnexo ? '➕ Juntar agora' : ax.novos || ax.dois ? '📎 Trazer os anexos' : '🕘 Trazer as versões' };
      };
      const ms = p.mesmos, N = ms ? ms.nomes.length : 0, um = N === 1, jeito = ver(p), jeitoM = ms && ver(ms);
      const caixa = !ms ? '' : `<section class="bk-mesmos" aria-labelledby="bmT"><b id="bmT">${um ? '1 anexo não pôde ser conferido' : N + ' anexos não puderam ser conferidos'}</b>
          <p>O arquivo que você escolheu não diz qual era o conteúdo ${um ? 'dele' : 'deles'} no outro computador.</p>
          <label class="bk-mesmos-l"><input type="checkbox" id="bmC" aria-describedby="bmD"><span>${um ? 'É o mesmo arquivo' : 'São os mesmos arquivos'} deste computador: juntar sem duplicar</span></label>
          <ul id="bmD"><li><b>Desmarcado:</b> ficam as duas versões. A de lá entra ao lado da daqui, esperando o anexo dela. Na dúvida, deixe assim.</li><li><b>Marcado:</b> vale o anexo deste computador, e a ficha não se repete por causa dele. Se o texto ou outro campo estiver diferente, ficam as duas versões, com o mesmo anexo. Marque só se ninguém editou ${um ? 'esse arquivo' : 'esses arquivos'} no outro computador.</li><li>Nos dois casos, nenhum arquivo daqui é trocado nem apagado.</li></ul>
          <details><summary>Ver ${um ? 'o anexo' : 'os anexos'}</summary><ul>${ms.nomes.map((f) => '<li>' + esc(nomeAnexo(f)) + '</li>').join('')}</ul></details></section>`;
      let mesmos = false;
      const m = await new Promise((res) => {
        let ok = false;
        const w = M.modal(`<div class="modal-h"><h2>📥 O que vai acontecer</h2><button class="icon-btn" id="x" aria-label="Fechar">✕</button></div><div class="modal-b">${caixa}<div id="bmL">${jeito.html}</div>
          <div class="row" style="justify-content:flex-end"><button class="btn ghost" id="cn" style="flex:none">${jeito.nada ? 'Fechar' : 'Cancelar'}</button>${jeito.nada ? '' : `<button class="btn" id="cy" style="flex:none">${jeito.botao}</button>`}</div></div>`, { small: true, onClose: () => { if (!ok) res(false); } });
        $('#x', w).onclick = M.closeModal; $('#cn', w).onclick = M.closeModal;
        if ($('#cy', w)) $('#cy', w).onclick = () => { ok = true; M.closeModal(); res(true); };
        if ($('#bmC', w)) $('#bmC', w).onchange = (e) => {
          mesmos = e.target.checked; const j = mesmos ? jeitoM : jeito, cy = $('#cy', w);
          $('#bmL', w).innerHTML = j.html; $('#cn', w).textContent = j.nada ? 'Fechar' : 'Cancelar';
          if (cy) { cy.style.display = j.nada ? 'none' : ''; cy.textContent = j.botao; }
        };
      });
      if (!m) { M.api('/api/trazer/cancelar', { method: 'POST' }).catch(() => {}); return; }
      try { await M.exigeSalvo('não juntei e nada foi mudado'); } catch (e) { M.api('/api/trazer/cancelar', { method: 'POST' }).catch(() => {}); throw e; }
      const esp = M.modal('<div class="modal-h"><h2>➕ Juntando</h2></div><div class="modal-b"><small style="color:var(--dim)" aria-live="polite">Copiando os anexos e juntando os registros. Não feche o MyLoot até terminar.</small></div>', { small: true });
      let q; try { q = await M.api('/api/trazer/juntar', { method: 'POST', body: JSON.stringify({ id, mesmos }) }); } finally { if (esp.isConnected) M.closeModal(); }
      await M.load(true); M.applySettings(); M.render(); SFX.play('done');
      const w = M.modal(`<div class="modal-h"><h2>✅ Juntado</h2><button class="icon-btn" id="x" aria-label="Fechar">✕</button></div><div class="modal-b"><ul class="bk-troca"><li><b>Entraram:</b> ${q.r.totalNovos ? porTipo(q.r.novos) : 'nenhum registro novo'}${q.anexos.novos + q.anexos.dois ? ' · ' + plural(q.anexos.novos + q.anexos.dois, 'anexo', 'anexos') : ''}.</li>
        ${q.r.totalDuas ? `<li><b>Em duas versões:</b> ${porTipo(q.r.duas)}. Para conferir agora ou depois: Configurações → Dados e backup → “🔀 Em duas versões”.</li>` : ''}
        ${q.anexos.faltam ? '<li>' + anexosPendentes(q.anexos) + '</li>' + (q.anexos.pendentes.some((x) => x.caminhos.length) ? '<li><b>📁 Achei anexos na pasta antiga.</b> Em Configurações → Dados e backup, confirme a pasta do outro computador para copiar os arquivos para cá.</li>' : '') : ''}
        ${q.versoes ? `<li><b>Versões antigas das fichas:</b> ${plural(q.versoes, 'entrou', 'entraram')} ao lado das daqui.</li>` : ''}
        <li><b>Nada daqui saiu.</b> O que estava antes também ficou em Cópias automáticas, como “guardada antes de juntar”.</li><li>🔑 Notion, Trello e IA: as chaves não vão no backup. Se ainda não conectou neste computador, conecte em Configurações.</li></ul>
        <div class="row" style="justify-content:flex-end">${q.r.totalDuas ? '<button class="btn ghost" id="cv" style="flex:none">🔀 Ver as duas versões</button>' : ''}<button class="btn" id="cy" style="flex:none">Entendi</button></div></div>`, { small: true });
      $('#x', w).onclick = M.closeModal; $('#cy', w).onclick = () => { M.closeModal(); if (q.anexos.faltam) M.avisoPendentes(q.anexos.faltam); };
      if ($('#cv', w)) $('#cv', w).onclick = () => { M.closeModal(); M.verTrazidos(); };
    } catch (er) { if (er.message !== 'Cancelado.') M.mostraErro(er); }
  }
  const duasHTML = (L) => (L && L.length ? `<details class="fld"><summary>Ver quais ficam em duas versões</summary><ul class="bk-troca">${L.slice(0, 200).map((x) => `<li>${esc((ROT[x.k] || [''])[0])}: ${esc(x.nome)}</li>`).join('')}${L.length > 200 ? `<li>e mais ${L.length - 200}</li>` : ''}</ul></details>` : '');

  // ----- registros em duas versões: a que veio do outro computador tem `trazido` até a pessoa conferir -----
  const NOMEC = { items: 'title', tasks: 'text', clients: 'nome', opps: 'titulo', fin: 'desc', habits: 'nome', goals: 'nome', tools: 'n' }, SUF = ' (do outro computador)';
  M.trazidos = () => Object.keys(NOMEC).flatMap((k) => (M.db[k] || []).filter((o) => o.trazido).map((o) => ({ k, o })));
  // nestes, uma versão só entra nas contas, e quem escolhe é a pessoa (public/versoes.js)
  const ESCOLHE = ['fin', 'habits', 'goals'];
  // esta versão passa a valer; as outras do mesmo registro continuam guardadas e visíveis, fora das contas. Nada é apagado.
  M.versaoVale = (k, o) => {
    const G = VERSOES.grupo(M.db[k], o);
    VERSOES.escolher(M.db[k], o);
    for (const x of G) if (x.trazido) { const s = String(x[NOMEC[k]] || ''); if (x.id === o.id && s.endsWith(SUF)) x[NOMEC[k]] = s.slice(0, -SUF.length); delete x.trazido; if (x.updated) x.updated = Date.now(); }
    M.save(); SFX.play('done'); M.render();
    if (G.length > 1) M.toast('🔀 Esta versão conta. A outra continua guardada, fora das contas.');
  };
  // a daqui continua valendo (ou, se ela está na Lixeira, a que veio continua fora das contas): a marca sai e a que veio fica guardada, sem contar
  M.versaoDaqui = (k, o) => {
    const v = VERSOES.grupo(M.db[k], o).find((x) => x.id !== o.id && M.conta(k, x));
    if (v) return M.versaoVale(k, v);
    delete o.trazido; M.save(); SFX.play('done'); M.render();
  };
  // não é o mesmo lançamento: deixa de ser versão do daqui e os dois passam a contar. Nada é apagado.
  M.versaoOutro = (k, o) => {
    const c = NOMEC[k]; if (String(o[c] || '').endsWith(SUF)) o[c] = o[c].slice(0, -SUF.length);
    VERSOES.tira(o); if (o.updated) o.updated = Date.now();
    M.save(); SFX.play('done'); M.render(); M.toast('🔀 São dois registros diferentes: os dois contam.');
  };
  // conferido: a marca sai e o registro vira um registro comum. Nada é apagado.
  M.trazidoOk = (k, o) => {
    if (ESCOLHE.includes(k)) return M.versaoVale(k, o);
    const limpa = (x) => {
      const c = NOMEC[k]; if (typeof x[c] === 'string' && x[c].endsWith(SUF)) x[c] = x[c].slice(0, -SUF.length);
      if (Array.isArray(x.tags)) x.tags = x.tags.filter((t) => t !== 'do-outro-computador');
      delete x.trazido;
    };
    limpa(o);
    for (const f of ['_salvo', 'rascunho']) if (typeof o[f] === 'string') try { const d = JSON.parse(o[f]); limpa(d); o[f] = M.rasc.foto(d); } catch (_) {}
    if (o.updated) o.updated = Date.now();
    M.save(); SFX.play('done'); M.render();
  };
  M.verTrazidos = () => {
    const m = M.modal('<div class="modal-h"><h2>🔀 Em duas versões</h2><button class="icon-btn" id="x" aria-label="Fechar">✕</button></div><div class="modal-b"><p class="bk-p">O mesmo registro estava diferente nos dois computadores. A versão daqui continua no lugar; estas são as que vieram. Abra, compare e copie o que quiser. “Conferido” tira a marca. Em lançamento, hábito e meta, escolha qual das duas vale: só ela entra nas contas, e a outra continua guardada. Se no Financeiro forem mesmo dois lançamentos, “São dois” faz os dois contarem. Para descartar uma delas, mande para a Lixeira como sempre.</p><div class="bk-lista" id="tzL"></div></div>');
    $('#x', m).onclick = M.closeModal;
    const pinta = () => {
      const L = M.trazidos();
      const resumo = (k, x) => (k === 'fin' ? `${M.reais(x.valor)} · ${esc(String(x.data || '').split('-').reverse().join('/'))} · ${x.pago ? (x.tipo === 'entrada' ? 'recebido' : 'pago') : 'em aberto'}` : k === 'goals' ? esc(`${Number(x.atual) || 0} de ${Number(x.alvo) || 0}`) : esc(Object.keys(x.log || {}).length + ' dias marcados'));
      const par = (k, o) => { if (!ESCOLHE.includes(k)) return ''; const v = VERSOES.grupo(M.db[k], o).find((x) => x.id !== o.id && M.conta(k, x)); return `<small>Esta: ${resumo(k, o)}</small><small>${v ? 'A daqui, que conta agora: ' + resumo(k, v) : 'A daqui está na Lixeira. Esta não entra nas contas.'}</small>`; };
      const botoes = (k, o, i) => { if (!ESCOLHE.includes(k)) return `<button class="btn ghost sm" data-c="${i}" style="flex:none">✔ Conferido</button>`; const v = VERSOES.grupo(M.db[k], o).some((x) => x.id !== o.id && M.conta(k, x)); return `<button class="btn ghost sm" data-d="${i}" style="flex:none">${v ? 'Vale a daqui' : 'Não contar'}</button><button class="btn ghost sm" data-v="${i}" style="flex:none">${v ? 'Vale esta' : 'Contar'}</button>${v && k === 'fin' ? `<button class="btn ghost sm" data-o="${i}" style="flex:none" title="Não é o mesmo lançamento: os dois entram nas contas">São dois</button>` : ''}`; };
      $('#tzL', m).innerHTML = L.map(({ k, o }, i) => `<div class="bk-copia"><div class="bk-ct"><span class="bk-q">${esc(String(o[NOMEC[k]] || 'Sem nome'))}</span><small>${esc(ROT[k][0])} · veio em ${dataHora(Number(o.trazido.em) || 0)}</small>${par(k, o)}</div><button class="btn ghost sm" data-a="${i}" style="flex:none">Abrir</button>${botoes(k, o, i)}</div>`).join('') || '<small style="color:var(--faint)">Nenhum registro em duas versões.</small>';
      $('#tzL', m).onclick = (e) => {
        const a = e.target.closest('[data-a]'), c = e.target.closest('[data-c]'), vv = e.target.closest('[data-v]'), dd = e.target.closest('[data-d]'), oo = e.target.closest('[data-o]'), b = a || c || vv || dd || oo, x = b && L[b.dataset[a ? 'a' : c ? 'c' : vv ? 'v' : dd ? 'd' : 'o']]; if (!x) return;
        const real = M.db[x.k].find((y) => y.id === x.o.id) || x.o;
        if (c) { M.trazidoOk(x.k, real); return pinta(); }
        if (vv) { M.versaoVale(x.k, real); return pinta(); }
        if (dd) { M.versaoDaqui(x.k, real); return pinta(); }
        if (oo) { M.versaoOutro(x.k, real); return pinta(); }
        M.closeModal();
        if (x.k === 'items') M.openItem(x.o.id); else if (x.k === 'clients') M.openClient(x.o.id); else if (x.k === 'opps') { M.go('clients'); M.editarOpp(real); } else if (x.k === 'fin') M.finEditar(x.o); else if (x.k === 'tasks' && M.editTask) M.editTask(x.o); else M.go({ tasks: 'tasks', habits: 'rot', goals: 'rot', tools: 'tools' }[x.k]);
      };
    };
    pinta();
  };

  // ----- a sincronização entre computadores saiu: aviso para quem usava -----
  M.avisoSaidaNuvem = async (esperar) => {
    if (esperar && (M.modalOpen() || document.querySelector('.pet-ola'))) return setTimeout(() => M.avisoSaidaNuvem(true), 1500);
    let s; try { s = await M.api('/api/saida-nuvem'); } catch (e) { return; }
    if (!s.usava) return;
    if (esperar && (M.modalOpen() || document.querySelector('.pet-ola'))) return setTimeout(() => M.avisoSaidaNuvem(true), 1500);
    const m = M.modal(`<div class="modal-h"><h2>🔄 A sincronização acabou</h2><button class="icon-btn" id="x" aria-label="Fechar">✕</button></div><div class="modal-b"><div id="sdP"></div>
      <div class="row sd-btns" style="justify-content:flex-end"><button class="btn ghost" id="cv" style="flex:none">Abrir Dados e backup</button><button class="btn" id="cy" style="flex:none">Entendi</button></div></div>`, { small: true, onClose: () => { M.api('/api/saida-nuvem', { method: 'POST', body: '{"visto":true}' }).catch(() => {}); } });
    painelSaida($('#sdP', m), s);
    $('#x', m).onclick = M.closeModal; $('#cy', m).onclick = M.closeModal;
    $('#cv', m).onclick = () => { M.closeModal(); M.ui.cfgSec = '💾 Dados e backup'; M.ui.page === 'cfg' ? M.render() : M.go('cfg'); };
  };
  // o mesmo conteúdo no aviso da abertura e em Configurações → Dados e backup
  const anexoLi = (x) => `<li><b>${esc(x.nome)}</b>${x.item ? ' · ' + esc(x.item) : ''}${x.txt ? `<br><small>${esc(x.txt)}</small>` : ''}${x.caminho ? `<br><small>${esc(x.caminho)}</small>` : ''}</li>`;
  const listaAnexos = (t, L, aberta) => (L.length ? `<details class="sd-det"${aberta ? ' open' : ''}><summary>${t} (${L.length})</summary><ul>${L.map(anexoLi).join('')}</ul></details>` : '');
  const cam = (s) => `<span class="sd-cam">${esc(s.pasta)}</span>`;
  function resultadoSaida(t) {
    const de = (k) => t.resultado.filter((x) => x.estado === k), falhou = de('falhou'), dif = de('diferente'), sem = de('semcomparar'), novos = de('copiado'), ja = de('ja');
    if (t.rodando) return `<small aria-live="polite">Conferindo ${t.feitos} de ${t.total}. Não feche o MyLoot até terminar.</small><div class="bk-barra" role="progressbar" aria-label="Anexos conferidos" aria-valuemin="0" aria-valuemax="${t.total}" aria-valuenow="${t.feitos}"><i style="width:${t.total ? Math.round(t.feitos / t.total * 100) : 100}%"></i></div>`;
    const fim = falhou.length ? `⚠️ ${plural(falhou.length, 'anexo ainda não veio', 'anexos ainda não vieram')}. Não apague a pasta antiga. Veja o motivo de cada um e tente de novo.`
      : dif.length || sem.length ? '⚠️ Todos os anexos estão neste computador, mas há arquivos a conferir. Não apague a pasta antiga antes de ver a lista.'
        : '✅ Todos os anexos dos registros deste computador estão aqui.';
    return `<p class="bk-p" role="status"><b>${fim}</b></p>${listaAnexos('Não vieram', falhou, true)}${listaAnexos('Conteúdo diferente na pasta antiga', dif, true)}${listaAnexos('Aqui, mas sem comparar', sem, true)}${listaAnexos('Trazidos agora', novos)}${listaAnexos('Já estavam aqui', ja)}`;
  }
  // pastas achadas no Juntar: o MyLoot só copia delas depois que a pessoa confirma qual é a do outro computador
  const origensHTML = (s) => (s.origens || []).map((o, i) => o.aqui ? `<li class="sd-alerta"><b>📎 ${plural(o.arquivos.length, 'anexo veio sem o arquivo', 'anexos vieram sem os arquivos')}.</b> Neste computador há ${o.arquivos.length === 1 ? 'um arquivo' : 'arquivos'} com o mesmo nome, mas não dá para saber se o conteúdo é o mesmo. Se foi editado no outro computador, traga o Backup completo (com anexos) de lá. Se é o mesmo, use o daqui: o MyLoot faz uma cópia e não mexe no original.${listaAnexos('Ver quais', o.arquivos)}<button type="button" class="btn ghost sm" data-so="${i}">Usar ${o.arquivos.length === 1 ? 'o' : 'os'} deste computador</button></li>` : `<li class="sd-alerta"><b>📁 ${plural(o.arquivos.length, 'anexo que falta aqui está', 'anexos que faltam aqui estão')} nesta pasta:</b> <span class="sd-cam">${esc(o.pasta)}</span>. ${o.confirmada ? 'Você já confirmou esta pasta.' : 'Se ela é a pasta da sincronização do outro computador, confirme para copiar os arquivos para cá.'} O MyLoot confere os bytes da cópia e não troca nenhum arquivo daqui.${listaAnexos('Ver quais', o.arquivos)}<button type="button" class="btn ghost sm" data-so="${i}">${o.confirmada ? 'Copiar o que falta' : 'É a pasta certa: copiar para cá'}</button></li>`).join('');
  function ligaOrigens(box, s, acompanha) {
    for (const b of box.querySelectorAll('[data-so]')) b.onclick = async () => {
      const o = s.origens[Number(b.dataset.so)];
      if (o.aqui) { if (!(await M.confirm('Os arquivos deste computador com o mesmo nome vão ser copiados para esses anexos. Confirme só se o conteúdo é o mesmo.', 'Usar os daqui'))) return; }
      else if (!o.confirmada && !(await M.confirm('Os anexos que faltam aqui vão ser copiados de ' + o.pasta + '. Confirme só se essa é a pasta da sincronização do outro computador.', 'Copiar para cá'))) return;
      b.disabled = true;
      try { await M.exigeSalvo('não comecei a trazer os anexos'); await acompanha(await M.api('/api/saida-nuvem', { method: 'POST', body: JSON.stringify({ confirmarOrigem: o.pasta, arquivos: o.arquivos.map((a) => a.arquivo) }) })); } catch (e) { M.mostraErro(e); }
      b.disabled = false;
    };
  }
  // quem nunca sincronizou neste computador, mas juntou registros de um que sincronizava
  function painelOrigens(box, s) {
    box.innerHTML = `<ul class="bk-troca sd">${origensHTML(s)}</ul><div class="sd-res"></div>`;
    const res = $('.sd-res', box);
    const acompanha = async (t) => {
      while (box.isConnected) {
        res.innerHTML = resultadoSaida(t);
        if (!t.rodando) break;
        await new Promise((ok) => setTimeout(ok, 600));
        t = await M.api('/api/saida-nuvem?andamento=1');
      }
    };
    ligaOrigens(box, s, acompanha);
    if (s.trabalho) acompanha(s.trabalho).catch(() => {});
  }
  // depois de restaurar ou juntar: anexos que vieram sem o arquivo e o que dá para fazer com eles
  M.avisoPendentes = async (n) => {
    let s; try { s = await M.api('/api/saida-nuvem'); } catch (_) { return; }
    const L = s.origens || [];
    const w = M.modal(`<div class="modal-h"><h2>📎 ${plural(n, 'anexo pendente', 'anexos pendentes')}</h2><button class="icon-btn" id="x" style="min-width:44px;min-height:44px" aria-label="Fechar">✕</button></div><div class="modal-b">
      <p class="bk-p">O backup não trouxe ${n === 1 ? 'esse arquivo' : 'esses arquivos'} nem a prova de que o daqui é o mesmo, então o MyLoot não abriu outro no lugar. Nada foi perdido: os arquivos daqui continuam em data/anexos.</p>
      <div id="pd"></div>${L.length ? '' : '<p class="bk-p">Para trazer, gere um Backup completo (com anexos) no outro computador e use “Juntar”.</p>'}
      <div class="row" style="justify-content:flex-end"><button class="btn" id="cy" style="flex:none">Entendi</button></div></div>`, { small: true });
    $('#x', w).onclick = $('#cy', w).onclick = M.closeModal;
    if (L.length) painelOrigens($('#pd', w), { ...s, trabalho: null });
  };
  function painelSaida(box, s) {
    if (!s.usava) return painelOrigens(box, s);
    const o = s.outro, n = s.naNuvem.length;
    const pende = !o ? '' : o.semPasta ? `<li><b>Não consegui ver se falta chegar algo do outro computador.</b> Abra o programa da nuvem (Google Drive, OneDrive ou Dropbox) e volte aqui.</li>`
      : `${(o.total || o.lixeira) && !o.conferido ? `<li class="sd-alerta"><b>⚠️ Confira o outro computador antes:</b> ${[o.total ? plural(o.total, 'registro mudou', 'registros mudaram') : '', o.lixeira ? plural(o.lixeira, 'entrada da Lixeira existe só', 'entradas da Lixeira existem só') : ''].filter(Boolean).join(' e ')} lá e ainda não ${o.total + (o.lixeira || 0) === 1 ? 'chegou' : 'chegaram'} aqui (${o.pcs.filter((x) => x.n || x.lixeira).map((x) => `${esc(x.nome)}: ${[x.n ? plural(x.n, 'registro', 'registros') : '', x.lixeira ? plural(x.lixeira, 'entrada da Lixeira', 'entradas da Lixeira') : ''].filter(Boolean).join(' e ')}`).join('; ')}). Baixe o backup lá e traga para cá. Se você já trouxe ou conferiu tudo, marque abaixo.<br><button type="button" class="btn ghost sm" data-sd="conf">Já conferi</button></li>` : ''}${o.ilegiveis ? `<li class="sd-alerta"><b>⚠️ Não consegui ler ${plural(o.ilegiveis, 'arquivo', 'arquivos')} de outro computador.</b> Pode haver algo que ainda não chegou. Espere a nuvem terminar de baixar e volte aqui.</li>` : ''}`;
    box.innerHTML = `<ul class="bk-troca sd">
      <li><b>A sincronização acabou neste computador.</b> Seus dados continuam aqui. Nada foi apagado, nem aqui nem na nuvem, e o MyLoot não grava mais na pasta antiga.</li>
      <li><b>O que você mudar no outro computador não chega mais sozinho.</b> Para trazer: no outro computador, Configurações → Dados e backup → “Backup completo (com anexos)”. Neste, no mesmo lugar, “Trazer ou restaurar” → escolha o arquivo → “Juntar”. Juntar não apaga nada.</li>
      <li><b>Antes de continuar, abra o MyLoot no outro computador</b> e confira se o que está lá também está aqui. O que mudou lá depois da última sincronização deste computador${s.ultima ? ' (' + dataHora(s.ultima) + ')' : ''} pode não ter chegado.</li>
      ${pende}
      <li><b>Anexos:</b> ${s.pastaFora ? `⚠️ ${esc(s.txtFora)}` : n ? `${plural(n, 'arquivo está só', 'arquivos estão só')} na pasta antiga. ${s.ligada ? 'Abrem normalmente, mas dependem dela.' : 'Use o botão abaixo para trazer.'}` : s.semArquivo.length ? 'a lista abaixo mostra o que falta.' : 'os arquivos dos registros já estão neste computador.'}${s.conferir.length ? ` ${plural(s.conferir.length, 'arquivo é diferente', 'arquivos são diferentes')} nos dois lugares: vale o deste computador, e o outro vai junto no Backup completo.` : ''}${(s.semComparar || []).length ? ` ${plural(s.semComparar.length, 'arquivo ainda não foi comparado', 'arquivos ainda não foram comparados')} com o da pasta antiga: o botão abaixo compara.` : ''}</li>
      ${origensHTML(s)}
      <li><b>Não apague a pasta da nuvem</b> até trazer todos os anexos aqui e conferir todos os computadores: ${cam(s)}</li>
      <li><b>O outro computador não abre mais?</b> Em “Trazer ou restaurar”, escolha o arquivo dele dentro da pasta antiga, em <b>MyLoot-sync → aparelhos</b> (um .json por computador) → “Juntar”. Esse arquivo traz só os registros.</li></ul>
      ${s.trabalho ? '' : listaAnexos('Anexos que não encontrei', s.semArquivo) + listaAnexos('Conteúdo diferente na pasta antiga', s.conferir, true)}
      <div class="row bk-btns sd-btns"><button type="button" class="btn" data-sd="traz" style="flex:none">📎 Trazer todos os anexos para este computador</button></div><div class="sd-res"></div>`;
    ligaOrigens(box, s, (t) => acompanha(t));
    const bt = $('[data-sd=traz]', box), res = $('.sd-res', box), cf = $('[data-sd=conf]', box);
    const acompanha = async (t) => {
      let falhas = 0;
      bt.disabled = true;
      while (box.isConnected) {
        res.innerHTML = resultadoSaida(t);
        if (!t.rodando) break;
        await new Promise((ok) => setTimeout(ok, 600));
        try { t = await M.api('/api/saida-nuvem?andamento=1'); falhas = 0; } catch (e) { if (++falhas > 20) { res.innerHTML = `<p class="bk-p">⚠️ ${esc(e.message)}</p>`; break; } }
      }
      bt.disabled = false;
    };
    bt.onclick = async () => { bt.disabled = true; try { await M.exigeSalvo('não comecei a trazer os anexos'); await acompanha(await M.api('/api/saida-nuvem', { method: 'POST', body: '{"trazerTodos":true}' })); } catch (e) { bt.disabled = false; M.mostraErro(e); } };
    if (cf) cf.onclick = async () => { try { await M.api('/api/saida-nuvem', { method: 'POST', body: JSON.stringify({ conferi: o.assinatura }) }); if (box.isConnected) cf.closest('li').remove(); } catch (e) { M.mostraErro(e); } };
    if (s.trabalho) acompanha(s.trabalho);
  }
  // anexo que não abre: diz o motivo (pasta da nuvem fora do ar, por exemplo) em vez de deixar a prévia vazia
  M.anexoAbre = async (file) => {
    let r; try { r = await M.api('/api/anexo-estado?file=' + encodeURIComponent(file || '')); } catch (_) { return true; }
    if (!r.ok) M.toast('⚠️ ' + (r.txt || 'Não achei o arquivo.'));
    return r.ok;
  };
  document.addEventListener('click', async (e) => {
    const a = e.target.closest && e.target.closest('a[download][href^="/anexos/"]'); if (!a || a.dataset.visto) return;
    e.preventDefault();
    if (!(await M.anexoAbre(decodeURIComponent(a.getAttribute('href').slice(8).split('?')[0])))) return;
    a.dataset.visto = '1'; a.click(); delete a.dataset.visto;
  }, true);

  // restaurar (substituir tudo): .zip é o backup completo; .json e .myloot são só os registros
  M.restaurarArquivo = async (f) => {
    try {
      const pk = new Uint8Array(await f.slice(0, 4).arrayBuffer());
      if (/\.zip$/i.test(f.name) || (pk[0] === 0x50 && pk[1] === 0x4b && pk[2] === 3 && pk[3] === 4)) {
        const et = await lerEtiqueta(f);
        // sem a etiqueta no começo, pode ser um backup que alguém abriu e compactou de novo: o nome dela aparece no índice, no fim do arquivo
        if (!et && !new TextDecoder('latin1').decode(await f.slice(Math.max(0, f.size - 4e6)).arrayBuffer()).includes('myloot-backup.json')) throw new Error('Esse ZIP não é um backup completo do MyLoot. Use o arquivo baixado no botão “Backup completo (com anexos)”.');
        const ok = await confirmaTroca('Restaurar backup completo', [
          et ? `<b>Entra:</b> o backup completo de ${dataHora(Date.parse(et.criado) || f.lastModified)}, com ${contagem(et)} e ${plural(et.anexos || 0, 'anexo', 'anexos')} (${tam(f.size)}).`
            : `<b>Entra:</b> o backup completo do arquivo ${esc(f.name)} (${tam(f.size)}). Ele foi compactado de novo fora do MyLoot, então o resumo só aparece depois. O MyLoot confere tudo antes de trocar qualquer coisa.`, et && et.anexosFaltaram ? `<b>⚠️ Backup incompleto:</b> ${plural(et.anexosFaltaram, 'anexo não entrou', 'anexos não entraram')} nele. A lista está dentro do .zip, em ANEXOS-QUE-FALTARAM.txt.` : '', et && et.anexosConferir ? `<b>⚠️ Anexos a conferir:</b> ${plural(et.anexosConferir, 'caso', 'casos')} de versão diferente ou que não deu para comparar. A lista está dentro do .zip, em ANEXOS-A-CONFERIR.txt.` : '', saiAgora(),
          '<b>Anexos:</b> os do backup entram na pasta de anexos. Arquivo igual que já existe é pulado; se já houver outro com o mesmo nome, o do backup entra com outro nome. Nenhum arquivo daqui é apagado nem trocado.', '<b>Versões antigas das fichas:</b> as do backup entram ao lado das daqui.', CHAVES], '⬆️ Restaurar');
        if (!ok) return;
        const nav = M.navRevisao;
        await M.exigeSalvo('não restaurei e nada foi trocado');
        const r = await enviarZip(f), a = r.anexos || {};
        await recarrega(`✅ Backup completo restaurado: ${contagem(r)} · ${plural((a.novos || 0) + (a.trocados || 0), 'anexo copiado', 'anexos copiados')}${a.pulados ? ' · ' + plural(a.pulados, 'já estava aqui', 'já estavam aqui') : ''}${a.ignorados ? ' · ' + plural(a.ignorados, 'arquivo de nome inválido ficou de fora', 'arquivos de nome inválido ficaram de fora') : ''}${r.versoesRuins ? ' · ' + plural(r.versoesRuins, 'histórico de versões não abriu', 'históricos de versões não abriram') : ''}`, nav);
        if (r.pendentes) M.avisoPendentes(r.pendentes);
        return;
      }
      const corpo = await M.corpoRestaurar(f);
      let j = null; try { j = JSON.parse(corpo); } catch (_) {}
      if (j && j.app === 'myloot' && j.reg && !Array.isArray(j.items)) throw new Error('Esse arquivo é da antiga sincronização e só serve para “Juntar”. Para substituir tudo, use um backup.');
      if (!j || (!j.cripto && !Array.isArray(j.items))) throw new Error('Esse arquivo não parece um backup do MyLoot.');
      const ok = await confirmaTroca('Restaurar backup dos registros', [
        `<b>Entra:</b> o arquivo ${esc(f.name)}${j.cripto ? '' : `, com ${contagem({ itens: j.items.length, tarefas: (j.tasks || []).length, clientes: (j.clients || []).length })}`}.`, saiAgora(),
        '<b>Anexos:</b> este backup não traz arquivos anexados. Os que já estão neste computador continuam onde estão. Só é ligado à ficha o que tem prova de ser o mesmo; o resto fica pendente, para você escolher.', '<b>Versões antigas das fichas:</b> as do backup entram ao lado das daqui.', CHAVES], '⬆️ Restaurar');
      if (!ok) return;
      const nav = M.navRevisao;
      await M.exigeSalvo('não restaurei e nada foi trocado');
      const r = await M.api('/api/restore', { method: 'POST', body: corpo });
      await recarrega('✅ Backup dos registros restaurado' + (r.versoesFora ? ' · as versões antigas das fichas só vêm no Backup completo' : ''), nav);
      if (r.pendentes) M.avisoPendentes(r.pendentes);
    } catch (er) { if (er.message !== 'Cancelado.') M.mostraErro(er); }
  };

  // lista das cópias que o servidor guarda sozinho, com o que tem dentro de cada uma
  async function desenhaCopias() {
    const box = $('#cCopias'); if (!box || M.remoto) return;
    let L;
    try { L = (await M.api('/api/backups')).copias; } catch (e) { if (box.isConnected) box.innerHTML = `<small style="color:var(--dim)">⚠️ Não consegui ler as cópias: ${esc(e.message)}</small>`; return; }
    if (!box.isConnected) return;
    if (!L.length) { box.innerHTML = '<small style="color:var(--faint)">Ainda não há cópias. A primeira é feita no dia em que você salvar algo.</small>'; return; }
    const anx = (c) => (c.anexosFaltando ? ` · ⚠️ ${plural(c.anexosFaltando, 'anexo não está', 'anexos não estão')} mais na pasta` : c.anexos ? ` · ${plural(c.anexos, 'anexo', 'anexos')} na pasta` : '');
    const linha = (c) => `<div class="bk-copia"><div class="bk-ct"><span class="bk-q">${c.ruim ? esc(c.arquivo) : dataHora(c.quando)}</span><span class="tag">${c.tipo === 'antes' ? 'guardada antes de restaurar' : c.tipo === 'nuvem' ? 'guardada antes de sincronizar' : c.tipo === 'juntar' ? 'guardada antes de juntar' : 'cópia do dia'}</span>
      <small>${c.ruim ? '⚠️ Não consegui abrir esta cópia.' : contagem(c) + ' · ' + tam(c.tamanho) + anx(c)}</small></div>
      ${c.ruim ? '' : `<button class="btn ghost sm" data-copia="${esc(c.arquivo)}" style="flex:none">${M.uiIc('desfazer', '↩')} Restaurar esta cópia</button>`}</div>`;
    const N = 6;
    box.innerHTML = L.slice(0, N).map(linha).join('') + (L.length > N ? `<div class="bk-mais" hidden>${L.slice(N).map(linha).join('')}</div><button class="btn ghost sm" id="cCopMais" style="align-self:flex-start">Ver as outras ${L.length - N} cópias</button>` : '');
    box.onclick = async (e) => {
      if (e.target.id === 'cCopMais') { box.querySelector('.bk-mais').hidden = false; e.target.remove(); return; }
      const b = e.target.closest('[data-copia]'), c = b && L.find((x) => x.arquivo === b.dataset.copia);
      if (!c) return;
      const ok = await confirmaTroca('Restaurar esta cópia', [
        `<b>Entra:</b> a cópia de ${dataHora(c.quando)}, com ${contagem(c)}.`, saiAgora(),
        '<b>Anexos:</b> os arquivos anexados não mudam.' + (c.anexosFaltando ? ` ⚠️ ${plural(c.anexosFaltando, 'anexo citado nessa cópia não está', 'anexos citados nessa cópia não estão')} mais na pasta.` : '')], 'Restaurar', 'desfazer', '↩');
      if (!ok) return;
      try {
        const nav = M.navRevisao;
        await M.exigeSalvo('não restaurei e nada foi trocado');
        await M.api('/api/backups/restaurar', { method: 'POST', body: JSON.stringify({ arquivo: c.arquivo }) });
        await recarrega(`✅ Voltei para a cópia de ${dataHora(c.quando)}. O que estava antes ficou em Cópias automáticas.`, nav);
      } catch (er) { M.mostraErro(er); }
    };
  }

  M.dadosBind = () => {
    const b = $('#cBakS'); if (!b) return;
    // baixar logo depois de mexer em algo: espera a gravação terminar para o arquivo sair com a última mudança
    const assimMesmo = () => M.confirm('As últimas mudanças desta tela ainda não foram salvas e não entram neste arquivo. Baixar assim mesmo?', 'Baixar assim mesmo');
    const faltamNoBackup = async () => { // diz antes de baixar o que não vai no backup; só segue se a pessoa quiser
      M.toast('⏳ Conferindo os anexos do backup…');
      let r; try { r = await M.api('/api/backup/completo?info=1&conferir=1'); } catch (e) { M.mostraErro(e); return false; }
      const cf = r.conferir || [];
      if (!r.faltaram.length && !cf.length) return true;
      return new Promise((ok) => {
        let sim = false;
        const m = M.modal(`<div class="modal-h"><h2>⚠️ ${r.faltaram.length ? 'O backup vai sair incompleto' : 'Confira estes anexos'}</h2><button class="icon-btn" id="x" aria-label="Fechar">✕</button></div><div class="modal-b">${r.faltaram.length ? `<p class="bk-p"><b>${plural(r.faltaram.length, 'anexo não pode', 'anexos não podem')} entrar.</b> Os registros e os outros anexos entram. A lista também vai dentro do .zip, em ANEXOS-QUE-FALTARAM.txt.</p>${listaAnexos('O que falta', r.faltaram, true)}` : ''}${cf.length ? `<p class="bk-p"><b>Anexos daqui diferentes da pasta antiga, ou que não deu para comparar.</b> Quando há duas versões e as duas abrem, as duas vão no .zip. A lista vai em ANEXOS-A-CONFERIR.txt.</p>${listaAnexos('O que conferir', cf.map((x) => ({ ...x, caminho: (x.caminhos || []).join(' · ') })), true)}` : ''}
          <div class="row sd-btns" style="justify-content:flex-end"><button class="btn ghost" id="cn" style="flex:none">Cancelar</button><button class="btn" id="cy" style="flex:none">${r.faltaram.length ? 'Baixar mesmo assim' : 'Baixar o backup'}</button></div></div>`, { small: true, onClose: () => ok(sim) });
        $('#x', m).onclick = M.closeModal; $('#cn', m).onclick = M.closeModal;
        $('#cy', m).onclick = () => { sim = true; M.closeModal(); };
      });
    };
    ['#cBakC', '#cBak', '#cExp'].forEach((s) => { const a = $(s); if (a) a.onclick = async (e) => {
      if (s === '#cBakC' && !a.dataset.assim) {
        e.preventDefault(); if (a.dataset.vendo) return;
        a.dataset.vendo = '1';
        try {
          if ((M.salvando() || M.naoSalvo()) && !(await M.gravado()) && !(await assimMesmo())) return;
          if (!(await faltamNoBackup())) return;
          a.dataset.assim = '1'; if (a.isConnected) a.click(); delete a.dataset.assim;
        } finally { delete a.dataset.vendo; }
        return;
      }
      if (!a.dataset.assim && (M.salvando() || M.naoSalvo())) { e.preventDefault(); if (!(await M.gravado()) && !(await assimMesmo())) return; a.dataset.assim = '1'; a.click(); delete a.dataset.assim; return; }
      // backup feito: guarda a data (o Início lembra depois de 14 dias) e avisa, porque um backup grande demora a começar a baixar
      if (s !== '#cExp') { M.db.settings.bkUlt = Date.now(); M.save(); M.toast('⏳ Preparando o backup… o download começa em instantes'); }
    }; });
    M.api('/api/backup/completo?info=1').then((r) => { const el = $('#cBakInfo'); if (el) el.textContent = `Hoje o backup completo leva ${contagem(r)} e ${plural(r.anexos, 'anexo', 'anexos')}: cerca de ${tam(r.bytes)}.${r.faltaram.length ? ` ⚠️ ${plural(r.faltaram.length, 'anexo não está acessível e fica', 'anexos não estão acessíveis e ficam')} de fora.` : ''}${(r.conferir || []).length ? ` ⚠️ ${plural(r.conferir.length, 'ponto a conferir', 'pontos a conferir')} nos anexos: a lista aparece antes de baixar.` : ''}`; }).catch(() => {});
    const rs = $('#cRes'), rf = $('#cResF');
    if (rs && rf) { rs.onclick = () => rf.click(); rf.onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) M.trazerArquivo(f); }; }
    const tz = $('#cTrz'), nTz = M.trazidos().length; if (tz && nTz) { tz.hidden = false; tz.textContent = `🔀 Em duas versões (${nTz})`; tz.onclick = M.verTrazidos; }
    if (!M.remoto && $('#cSaiu')) M.api('/api/saida-nuvem').then((s) => {
      const bx = $('#cSaiu');
      if (!bx || !(s.usava || (s.origens && s.origens.length))) return;
      if (!s.usava && $('#cSaiuT')) $('#cSaiuT').textContent = '📎 Anexos de outro computador';
      bx.hidden = false;
      painelSaida($('#cSaiuP'), s);
    }).catch(() => {});
    desenhaCopias();
    b.onclick = () => {
      const m = M.modal(`<div class="modal-h"><h2>${M.uiIc('backup', '🔒')} Backup com senha</h2><button class="icon-btn" id="x" aria-label="Fechar">${M.uiIc('fechar', '✕')}</button></div><div class="modal-b">
        <input type="password" id="s1" aria-label="Senha do backup" placeholder="Senha (mínimo 6 caracteres)" autocomplete="new-password"><input type="password" id="s2" aria-label="Repita a senha" placeholder="Repita a senha" autocomplete="new-password">
        <small style="color:var(--dim)">Anote a senha num lugar seguro. Sem ela, o backup não abre. Este arquivo leva só os registros, sem os anexos.</small>
        <div class="row" style="justify-content:flex-end"><button class="btn" id="ok" style="flex:none">${M.uiIc('baixar', '⬇️')} Baixar</button></div></div>`, { small: true });
      $('#x', m).onclick = M.closeModal; $('#s1', m).focus();
      $('#ok', m).onclick = async () => {
        const s = $('#s1', m).value;
        if (s.length < 6) return M.toast('Use pelo menos 6 caracteres.');
        if (s !== $('#s2', m).value) return M.toast('As senhas não são iguais.');
        try {
          if (!(await M.gravado()) && !(await assimMesmo())) return;
          const r = await M.api('/api/backup/senha', { method: 'POST', body: JSON.stringify({ senha: s }) });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([JSON.stringify(r)], { type: 'application/octet-stream' }));
          a.download = `myloot-backup-${M.today()}.myloot`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
          M.closeModal(); SFX.play('done'); M.toast('🔒 Backup dos registros com senha baixado');
        } catch (e) { M.toast('⚠️ ' + e.message); }
      };
    };
  };
  // restaurar aceita o .json comum e o .myloot com senha
  M.corpoRestaurar = async (f) => {
    const txt = await f.text();
    let j; try { j = JSON.parse(txt); } catch (_) { throw new Error('Esse arquivo não parece um backup do MyLoot.'); }
    if (j.formato !== 'myloot-cripto') return txt;
    const senha = await new Promise((ok) => {
      const m = M.modal(`<div class="modal-h"><h2>${M.uiIc('backup', '🔒')} Senha do backup</h2></div><div class="modal-b"><input type="password" id="sp" aria-label="Senha do backup" placeholder="Senha"><div class="row" style="justify-content:flex-end"><button class="btn ghost" id="no" style="flex:none">Cancelar</button><button class="btn" id="ok" style="flex:none">Abrir</button></div></div>`, { small: true });
      $('#sp', m).focus();
      $('#no', m).onclick = () => { M.closeModal(); ok(null); };
      const go = () => { const v = $('#sp', m).value; M.closeModal(); ok(v); };
      $('#ok', m).onclick = go; $('#sp', m).onkeydown = (e) => { if (e.key === 'Enter') go(); };
    });
    if (senha == null) throw new Error('Cancelado.');
    return JSON.stringify({ cripto: j, senha });
  };
})();
