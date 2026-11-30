// Configurações → Acesso pelo celular: liga e desliga a segunda porta, pareia, revoga e escolhe o que cada aparelho vê.
// O código de pareamento só existe nesta tela, em memória; o QR Code leva apenas o endereço.
(function () {
  const { esc, $ } = M;
  let token = '', codigo = '', relogio = 0, itens = null, aberto = '', rascunho = null, desenho = '', ocupado = false;
  const NOMES = { '': 'Não mostrar', ver: 'Acompanhar', pedir: 'Acompanhar e mandar pedidos' };

  async function api(acao, dados) {
    const r = await fetch('/api/celular' + (acao ? '/' + acao : ''), { method: dados ? 'POST' : 'GET', cache: 'no-store', credentials: 'same-origin',
      headers: { 'X-MyLoot-Celular': '1', ...(dados ? { 'Content-Type': 'application/json', 'X-MyLoot-Celular-Token': token } : {}) }, body: dados ? JSON.stringify(dados) : undefined })
      .catch(() => { throw new Error('O MyLoot não respondeu. Confira se ele continua aberto (baú perto do relógio).'); });
    const j = await r.json().catch(() => ({}));
    if (j.token) token = j.token;
    if (!r.ok) throw new Error(j.erro || 'Não consegui concluir. Tente de novo.');
    return j;
  }
  const dia = (t) => new Date(t).toLocaleDateString('pt-BR');
  const falta = (t) => { const s = Math.max(0, Math.round((t - Date.now()) / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

  M.celSection = () => `<section class="stat so-pc" id="celSec"><div class="cfg-h">📱 Acesso pelo celular ${M.hint('Com o computador ligado e o MyLoot aberto, o celular acompanha só as conversas e edições que você liberar aqui. Começa desligado e usa a rede privada do Tailscale.')}</div><div id="celBox"><small class="cel-dim">…</small></div></section>`;

  function itensHTML(a) {
    if (!itens) return '<small class="cel-dim">Carregando…</small>';
    const linha = (tipo, x) => {
      const n = a.itens[tipo][x.id] || '';
      const op = Object.entries(NOMES).map(([k, t]) => `<option value="${k}" ${k === n ? 'selected' : ''}>${t}</option>`).join('');
      return `<label class="cel-item"><span>${M.uiIc(tipo === 'chat' ? 'ia' : 'video', tipo === 'chat' ? '💬' : '🎬', { size: 16 })} ${esc(x.titulo)}</span><select data-perm="${tipo}" data-id="${esc(x.id)}" aria-label="Acesso a ${esc(x.titulo)}">${op}</select></label>`;
    };
    // o que já não aparece nas listas (arquivado) continua visível aqui, para poder ser retirado
    const lista = (tipo) => {
      const fora = Object.keys(a.itens[tipo]).filter((id) => !itens[tipo].some((x) => x.id === id));
      return [...itens[tipo], ...fora.map((id) => ({ id, titulo: tipo === 'chat' ? 'Conversa arquivada ou retirada' : 'Edição retirada' }))].map((x) => linha(tipo, x)).join('');
    };
    return '<small class="cel-dim">A conversa pode conter dados pessoais que você ou a IA escreveram. Uma IA pode alterar arquivos do computador conforme as permissões da conversa. Autorizações de ferramentas continuam só no computador.</small>' +
      (lista('chat') + lista('video') || '<small class="cel-dim">Ainda não há conversas nem edições de vídeo.</small>');
  }
  function aparelhoHTML(a) {
    const total = Object.keys(a.itens.chat).length + Object.keys(a.itens.video).length;
    return `<div class="cnx cel-ap" data-ap="${esc(a.id)}"><div class="cnx-t"><b>${esc(a.apelido)}</b><small>${a.conectado ? 'Conectado agora' : 'Último uso: ' + dia(a.usoEm)} · vale até ${dia(a.expiraEm)} · ${total === 1 ? '1 item liberado' : total + ' itens liberados'}</small></div>
      <button class="btn ghost sm" data-c="itens" aria-expanded="${aberto === a.id}">O que ele vê</button>
      <button class="btn danger sm" data-c="revogar">Revogar</button>
      ${aberto === a.id ? `<div class="cel-itens">${itensHTML(a)}</div>` : ''}</div>`;
  }
  // pedidos do celular que esperam alguém aqui: o texto inteiro e o que a IA vai poder fazer
  function pedidoHTML(p) {
    const ac = p.acessos.map((a) => `<li><b>${esc(a.nome)}</b> (${esc(a.ia)}${a.modelo ? ' · ' + esc(a.modelo) : ''}) · acesso: <b>${esc(a.modo)}</b>${a.modoEfetivo && a.modoEfetivo !== a.modo ? ' (na última vez: ' + esc(a.modoEfetivo) + ')' : ''}${a.amplo ? ' ⚠️ pode fazer tudo sem perguntar' : ''}<br>Pasta: <code>${esc(a.pasta)}</code>${a.confia ? '' : '<br>⚠️ Confirme a pasta ou as permissões na conversa antes.'}</li>`).join('');
    return `<article class="cel-ped" data-ped="${esc(p.id)}"><b>${esc(p.apelido)}</b> pediu em <b>${esc(p.titulo)}</b><small class="cel-dim">${new Date(p.criadoEm).toLocaleString('pt-BR')} · vale até ${new Date(p.expiraEm).toLocaleString('pt-BR')}</small>
      <pre tabindex="0">${esc(M.iaVisivel(p.texto))}</pre><ul>${ac}</ul><small class="cel-dim">A IA pode alterar arquivos e usar ferramentas e conexões deste computador conforme esses acessos.</small>
      <div class="cel-acoes"><button class="btn" data-c="pedido-confirmar" data-id="${esc(p.id)}" data-m="${esc(p.marca)}" ${p.pode && ac ? '' : 'disabled'}>Enviar para a IA</button><button class="btn ghost" data-c="pedido-recusar" data-id="${esc(p.id)}">Recusar</button></div></article>`;
  }
  // caractere invisível ou que inverte a ordem do texto aparece pelo código: o que se lê é o que a IA recebe
  M.iaVisivel = (t) => String(t).replace(/\r\n/g, '\n').replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}\u034f\u115f\u1160\u17b4\u17b5\u3164\uffa0\u{e0100}-\u{e01ef}]/gu, (c) => (c === '\n' || c === '\t' ? c : '⟦U+' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0') + '⟧'));
  function pareamentoHTML(e) {
    const s = e.solicitacao;
    if (s && s.estado === 'pendente') {
      return `<p><b>${esc(s.apelido)}</b> quer entrar. É o seu aparelho?</p><div class="cel-acoes"><button class="btn" data-c="confirmar" data-id="${esc(s.id)}">Confirmar este aparelho</button><button class="btn ghost" data-c="recusar" data-id="${esc(s.id)}">Recusar</button></div>`;
    }
    if (s && s.estado === 'confirmada') return '<p>Confirmado. Conclua no celular.</p>';
    if (e.pareamento && codigo) {
      const restam = e.pareamento.restam === 1 ? 'resta 1 tentativa' : 'restam ' + e.pareamento.restam + ' tentativas';
      return `<div class="cel-codigo"><div class="cel-qr">${M.qrSvg(e.origem, 168)}</div><div><p>1. No celular, com o Tailscale conectado, abra <b>${esc(e.origem)}</b> (o QR Code leva ao mesmo endereço).</p><p>2. Digite este código lá:</p>
        <output class="cel-num">${esc(codigo.slice(0, 4))} ${esc(codigo.slice(4))}</output><small class="cel-dim">Vale por <span id="celFalta">${falta(e.pareamento.expiraEm)}</span> · ${restam}</small></div></div>
        <div class="cel-acoes"><button class="btn ghost sm" data-c="cancelar-pareamento">Cancelar</button></div>`;
    }
    return `<div class="cel-acoes"><button class="btn" data-c="parear">Parear aparelho</button></div>${e.pareamento ? '<small class="cel-dim">Há um código aberto em outra janela. Um código novo invalida aquele.</small>' : ''}`;
  }
  function configHTML(e) {
    const cmd = (t) => `<div class="cel-cmd"><code>${esc(t)}</code><button class="btn ghost sm" data-c="copiar" data-t="${esc(t)}">Copiar</button></div>`;
    return `<details class="cel-cfg" ${!e.conta || !e.origem ? 'open' : ''}><summary>Conta e endereço do Tailscale</summary>
      <label>Conta autorizada no Tailscale<input type="text" id="celConta" autocomplete="off" spellcheck="false" placeholder="como aparece no painel do Tailscale" value="${esc(rascunho.conta)}"></label>
      <label>Endereço que o Tailscale mostrou<input type="text" id="celOrigem" autocomplete="off" spellcheck="false" inputmode="url" placeholder="https://computador.rede.ts.net" value="${esc(rascunho.origem)}"></label>
      <label>Porta neste computador<input type="number" id="celPorta" min="1024" max="65535" value="${esc(rascunho.porta)}"></label>
      <div class="cel-acoes"><button class="btn ghost" data-c="salvar">Salvar</button></div>
      <small class="cel-dim">Comando para o terminal do computador, com o Tailscale instalado:</small>${cmd(e.comando)}
      <small class="cel-dim">Para desfazer no Tailscale, depois de desligar aqui:</small>${cmd(e.comandoDesligar)}
      <small class="cel-dim">Não use o Tailscale Funnel: ele publica na internet, e o MyLoot recusa.</small></details>`;
  }
  function pinta(e) {
    const box = $('#celBox'); if (!box) return;
    if (!rascunho) rascunho = { conta: e.conta, origem: e.origem, porta: e.porta };
    if (!e.pareamento) codigo = '';
    const pronto = e.conta && e.origem;
    const html = `
      ${e.erro ? `<p class="cel-erro" role="alert">${M.uiIc('alerta', '⚠️', { size: 16 })} ${esc(e.erro)}${e.naoGravado ? ' A retirada do acesso já vale agora; mantenha o MyLoot aberto até a gravação voltar.' : ''}</p>` : ''}
      <div class="cfg-row"><span class="l">Situação: <b>${e.noAr ? 'ligado' : e.ligado ? 'ligado, mas sem funcionar' : 'desligado'}</b></span>
        ${e.ligado && !e.noAr ? '<button class="btn ghost sm" data-c="ligar">Tentar de novo</button>' : ''}
        <button class="btn ${e.ligado ? 'danger' : ''} sm" data-c="${e.ligado ? 'desligar' : 'ligar'}" ${!e.ligado && !pronto ? 'disabled' : ''}>${e.ligado ? 'Desligar' : 'Ligar'}</button></div>
      ${!e.ligado && !pronto ? '<small class="cel-dim">Falta preencher e salvar a conta e o endereço abaixo.</small>' : ''}
      ${e.noAr ? `<div class="cel-par" aria-live="polite">${pareamentoHTML(e)}</div>${e.pedidos?.length ? `<h3 class="cel-h">Pedidos esperando você</h3>${e.pedidos.map(pedidoHTML).join('')}` : ''}<h3 class="cel-h">Aparelhos</h3>${e.aparelhos.map(aparelhoHTML).join('') || '<small class="cel-dim">Nenhum aparelho pareado. Depois de parear, nada fica visível até você liberar.</small>'}` : ''}
      ${configHTML(e)}`;
    // o relógio do código muda a cada volta sem redesenhar a tela (a lista aberta e o campo em edição ficam como estão)
    const marca = html.replace(/(id="celFalta">)[^<]*/, '$1').replace(/value="[^"]*"/g, '');
    if (marca === desenho) { const f = $('#celFalta'); if (f && e.pareamento) f.textContent = falta(e.pareamento.expiraEm); return; }
    const foco = box.contains(document.activeElement) ? document.activeElement : null;
    const chave = !foco ? '' : foco.id ? '#' + foco.id : foco.dataset.perm ? `[data-perm="${foco.dataset.perm}"][data-id="${foco.dataset.id}"]` : foco.dataset.c ? `[data-c="${foco.dataset.c}"]${foco.dataset.id ? `[data-id="${foco.dataset.id}"]` : ''}` : '';
    const estava = box.querySelector('.cel-cfg')?.open, sel = foco && foco.type === 'text' ? [foco.selectionStart, foco.selectionEnd] : null;
    desenho = marca; box.innerHTML = html;
    if (estava !== undefined) box.querySelector('.cel-cfg').open = estava;
    const novo = chave && box.querySelector(chave);
    if (novo) { novo.focus({ preventScroll: true }); if (sel) novo.setSelectionRange(...sel); }
  }
  async function atualiza() {
    const box = $('#celBox'); if (!box || ocupado || document.hidden) return;
    try { const e = await api(''); if (box.isConnected && !ocupado) pinta(e); }
    catch (x) { if (box.isConnected) { desenho = ''; box.innerHTML = `<small class="cel-dim">${esc(x.message)}</small>`; } }
  }
  function parar() { clearInterval(relogio); relogio = 0; codigo = ''; itens = null; aberto = ''; rascunho = null; desenho = ''; }
  async function faz(acao, dados, ok) {
    ocupado = true;
    try { const e = await api(acao, dados || {}); if (e.codigo) codigo = e.codigo; pinta(e); if (ok) M.toast(ok); return true; }
    catch (x) { M.toast('⚠️ ' + x.message); return false; }
    finally { ocupado = false; atualiza(); }
  }
  M.celBind = () => {
    parar();
    const box = $('#celBox'); if (!box || M.remoto) return;
    atualiza();
    relogio = setInterval(() => { if (!box.isConnected) return parar(); if (box.offsetParent !== null) atualiza(); }, 1500);
    box.oninput = (e) => {
      const k = { celConta: 'conta', celOrigem: 'origem', celPorta: 'porta' }[e.target.id];
      if (k && rascunho) rascunho[k] = e.target.value;
    };
    box.onchange = async (e) => {
      const s = e.target.closest('[data-perm]'); if (!s) return;
      const ap = s.closest('[data-ap]').dataset.ap;
      if (!(await faz('permissao', { aparelho: ap, tipo: s.dataset.perm, id: s.dataset.id, nivel: s.value || null }))) { desenho = ''; atualiza(); }
    };
    box.onclick = async (e) => {
      const b = e.target.closest('[data-c]'); if (!b || b.disabled) return;
      const c = b.dataset.c, ap = b.closest('[data-ap]')?.dataset.ap;
      if (c === 'copiar') { try { await navigator.clipboard.writeText(b.dataset.t); M.toast('📋 Comando copiado'); } catch (_) { M.toast('⚠️ Não deu para copiar'); } return; }
      if (c === 'salvar') {
        const d = { conta: String(rascunho.conta).trim(), origem: String(rascunho.origem).trim(), porta: Number(rascunho.porta) };
        const atual = await api('').catch(() => null);
        const mudou = atual && (atual.conta !== d.conta.toLowerCase() || atual.porta !== d.porta || atual.origem !== d.origem.replace(/\/$/, ''));
        if (mudou && atual.ligado && !(await M.confirm('Mudar a conta, o endereço ou a porta desliga o acesso e retira todos os aparelhos. Continuar?', 'Mudar'))) return;
        if (await faz('configurar', d, '✅ Salvo')) { rascunho = null; desenho = ''; atualiza(); }
        return;
      }
      if (c === 'itens') {
        aberto = aberto === ap ? '' : ap; itens = null; desenho = '';
        await atualiza();
        if (aberto) { try { itens = await api('itens'); } catch (x) { aberto = ''; M.toast('⚠️ ' + x.message); } desenho = ''; atualiza(); }
        return;
      }
      if (c === 'desligar' && !(await M.confirm('Desligar o acesso pelo celular? Todos os aparelhos saem e precisam ser pareados de novo.', 'Desligar'))) return;
      if (c === 'revogar') { if (await M.confirm('Retirar este aparelho? Ele perde o acesso na hora.', 'Revogar')) faz('revogar', { aparelho: ap }, '✅ Aparelho retirado'); return; }
      if (c === 'pedido-confirmar') { faz(c, { id: b.dataset.id, marca: b.dataset.m }, '✅ Enviado para a IA'); return; }
      if (c === 'pedido-recusar') { faz(c, { id: b.dataset.id }, 'Pedido recusado'); return; }
      faz(c, c === 'confirmar' || c === 'recusar' ? { id: b.dataset.id } : {});
    };
  };
})();
