// Aviso de versão nova do MyLoot e atualização com um clique (a pasta data/ nunca é tocada).
(function () {
  const { esc, $ } = M;

  // o app procura versão nova ao abrir e, com a aba aberta, de hora em hora (e quando a pessoa volta para a aba)
  let ultimaChecagem = 0;
  const HORA = 3600e3;
  const horaDeOlhar = () => !M.remoto && M.db && !document.hidden && ultimaChecagem && Date.now() - ultimaChecagem > HORA;
  setInterval(() => { if (horaDeOlhar()) M.checarAtualizacao(false); }, 5 * 60e3);
  document.addEventListener('visibilitychange', () => { if (horaDeOlhar()) M.checarAtualizacao(false); });

  M.checarAtualizacao = async (manual) => {
    let r;
    ultimaChecagem = Date.now();
    try { r = await M.api('/api/atualizacao' + (manual ? '?forcar=1' : '')); } catch (e) { if (manual) M.toast('⚠️ ' + e.message); return; }
    if (r.erro) { if (manual) M.toast('⚠️ Não consegui olhar o GitHub: ' + r.erro); return; }
    // selo no menu: fica aparecendo enquanto houver versão nova, mesmo para quem clicou em "Depois"
    const selo = $('#btnUpd');
    if (selo) { selo.hidden = !r.temNova; if (r.temNova) { selo.textContent = '⬇️ Atualizar para a ' + r.nova; selo.title = 'Saiu a versão ' + r.nova + ' do MyLoot. Clique para ver o que mudou e atualizar.'; } }
    if (!r.temNova) { if (manual) { SFX.play('coin'); M.toast(`✅ Você já está na versão mais nova (${r.atual}).`); } return; }
    if (!manual && M.db.settings.updPulada === r.nova) return;
    const nums = (x) => String(x || '0').split('.').map((n) => parseInt(n, 10) || 0);
    const acima = (x, y) => { const a = nums(x), b = nums(y); for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0); return false; };
    // novidades antigas de algo que já saiu (acesso pelo celular, 2.28; sincronização entre computadores) não aparecem para quem pula versões
    const vale = (t) => !/QR Code|Tailscale|Usar no celular|pelo celular|no celular|do celular|celular e PC|PC e celular|Sincronizar entre computadores|sincronização entre computadores para|sincroniza entre os seus computadores|identidade na sincronização/i.test(t);
    r.novidades = (r.novidades || []).concat(...Object.keys(r.historico || {}).filter((v) => acima(v, r.atual)).sort((x, y) => (acima(x, y) ? -1 : 1)).map((v) => r.historico[v].filter(vale)));
    // versão só com correções não tem lista própria: mostra os destaques da última versão com novidades
    let titLista = 'O que tem de novo:';
    if (!r.novidades.length) { const ult = Object.keys(r.historico || {}).sort((x, y) => (acima(x, y) ? -1 : 1))[0]; if (ult) { r.novidades = r.historico[ult]; titLista = 'Destaques do MyLoot:'; } }
    if (M.modalOpen() && !manual) { setTimeout(() => M.checarAtualizacao(false), 15000); return; }
    const m = M.modal(`<div class="modal-h"><h2>${M.uiIc('atualizacao', '🎁')} Saiu o MyLoot ${esc(r.nova)}</h2><button class="icon-btn" id="x" aria-label="Fechar">${M.uiIc('fechar', '✕')}</button></div>
      <div class="modal-b"><p style="margin:0;color:var(--dim)">Você está na versão ${esc(r.atual)}. ${titLista}</p>
      ${M.listaNovidades(r.novidades)}
      <p style="margin:0;color:var(--dim)">A nova versão vai para uma pasta ao lado. Sua cópia atual, com as personalizações, fica guardada para comparar os arquivos ou voltar. Itens, anexos, tarefas e chaves continuam na pasta de dados da instalação.</p>
      ${avisoDaCopia(r)}
      <div class="row" style="justify-content:flex-end;gap:8px;flex-wrap:wrap"><button class="btn ghost" id="dep" style="flex:none;min-height:44px">Depois</button><button class="btn" id="ok" style="flex:none;min-height:44px">${M.uiIc('baixar', '⬇️')} Abrir nova versão</button></div></div>`, { small: true });
    const depois = () => { M.db.settings.updPulada = r.nova; M.save(); M.closeModal(); };
    $('#dep', m).onclick = depois; $('#x', m).onclick = depois;
    $('#ok', m).onclick = () => aplicar(r);
  };

  function avisoDaCopia(r) {
    const zip = r.diagnosticoZip > 0 ? `A versão atual tem ${r.diagnosticoZip} arquivo(s) alterado(s), removido(s) ou extra(s). ` : '';
    if (!r.git) return zip ? `<p style="color:var(--dim)">${esc(zip)} A versão nova abre com os arquivos oficiais.</p>` : '';
    const g = r.diagnosticoGit;
    const estado = g?.alterado ? 'O Git encontrou mudanças locais.' : '';
    const commits = g?.locais > 0 ? ' Há commits locais em relação à última referência remota conhecida.' : '';
    return `<p style="color:var(--dim)">${esc(zip + estado + commits)} A pasta do Git fica como está. A nova versão abre com os arquivos oficiais.</p>`;
  }

  async function aplicar(r, voltar = false) {
    const titulo = voltar ? 'Voltando à outra versão…' : 'Preparando o MyLoot…';
    const mensagem = voltar ? 'Conferindo a versão guardada.' : `Baixando e conferindo a versão ${esc(r.nova)}. Mantenha o MyLoot aberto.`;
    const m = M.modal(`<div class="modal-b" style="text-align:center;padding:30px"><h2 style="margin:8px 0">${titulo}</h2><p style="color:var(--dim);margin:0" id="upMsg" role="status">${mensagem}</p></div>`, { small: true });
    const status = $('#upMsg', m);
    function aviso(texto) {
      status.textContent = texto;
      status.insertAdjacentHTML('afterend', '<div class="row" style="justify-content:center;margin-top:14px"><button class="btn ghost" id="upX" style="flex:none;min-height:44px">Fechar</button></div>');
      $('#upX', m).onclick = M.closeModal;
    }
    const acao = voltar ? 'voltar=1' : 'revisao=' + encodeURIComponent(r.revisao);
    let feito;
    try { await M.exigeSalvo('não comecei a trocar a versão'); feito = await M.api('/api/atualizacao/aplicar?' + acao, { method: 'POST' }); }
    catch (e) { aviso('⚠️ ' + e.message); return; }
    if (feito.aviso) { aviso('⚠️ ' + feito.aviso); return; }
    status.textContent = 'Pronto! Reabrindo o app…';
    const ini = Date.now();
    const tenta = async () => {
      try {
        const ping = await fetch('/api/ping', { cache: 'no-store' }).then((x) => x.json());
        if (ping.versao === feito.versao) {
          if (await M.gravado()) { location.reload(); return; }
          status.textContent = 'Versão pronta. Salvando as últimas alterações antes de reabrir…';
        }
        if (ping.recuperada) { aviso('A versão selecionada falhou ao abrir. O MyLoot voltou para a versão ' + ping.versao + '.'); return; }
      } catch (_) {}
      if (Date.now() - ini > 60000) { aviso('A versão foi selecionada. Abra pelo atalho do MyLoot. Se ela não abrir, feche o MyLoot e execute node atualizar.js --voltar na pasta original.'); return; }
      setTimeout(tenta, 1000);
    };
    setTimeout(tenta, 2000);
  }

  // lista de novidades com o emoji em destaque (o versao.json já traz cada linha começando com emoji)
  M.listaNovidades = (L) => `<div class="novs">${(L || []).map((n) => {
    const m = String(n).match(/^(\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic})*)\s*(.*)$/u);
    return `<div class="nov"><span>${m ? m[1] : '✨'}</span><p>${esc(m ? m[2] : n)}</p></div>`;
  }).join('')}</div>`;

  // depois de atualizar: mostra uma vez o resumo do que entrou nesta versão
  M.mostrarNovidades = async () => {
    let v; try { v = await M.api('/api/versao'); } catch (_) { return; }
    const s = M.db.settings;
    if (s.versaoVista === v.versao) return false;
    const jaUsava = s.versaoVista || s.aiSetupDone; // instalação nova não precisa do resumo
    s.versaoVistaAntes = s.versaoVista; s.versaoVista = v.versao; M.save();
    // junta as novidades de todas as versões que a pessoa pulou (ex.: da 2.3 direto para a 2.4.1)
    const num = (x) => String(x || '0').split('.').map((n) => parseInt(n, 10) || 0);
    const maior = (x, y) => { const a = num(x), b = num(y); for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0); return false; };
    const lista = (v.novidades || []).slice();
    const vale2 = (t) => !/QR Code|Tailscale|Usar no celular|pelo celular|no celular|do celular|celular e PC|PC e celular|Sincronizar entre computadores|sincronização entre computadores para|sincroniza entre os seus computadores|identidade na sincronização/i.test(t); // o que já saiu não volta como novidade
    Object.keys(v.historico || {}).sort((x, y) => (maior(x, y) ? -1 : 1)).forEach((ver) => { if (!s.versaoVistaAntes || maior(ver, s.versaoVistaAntes)) lista.push(...v.historico[ver].filter(vale2)); });
    v.novidades = lista;
    if (!jaUsava || !(v.novidades || []).length) return false;
    const abrir = () => {
      if (M.modalOpen()) return setTimeout(abrir, 1500);
      const m = M.modal(`<div class="modal-h"><h2>${M.uiIc('atualizacao', '🎉')} MyLoot atualizado: versão ${esc(v.versao)}</h2><button class="icon-btn" id="x" aria-label="Fechar">${M.uiIc('fechar', '✕')}</button></div>
        <div class="modal-b"><p style="margin:0;color:var(--dim)">Olha o que entrou agora:</p>${M.listaNovidades(v.novidades)}
        <div class="row" style="justify-content:flex-end"><button class="btn" id="ok" style="flex:none">Bora usar! 🚀</button></div></div>`, { small: true, onClose: () => { if (!M.db.settings.aiSetupDone) setTimeout(M.iaSetup, 300); } });
      SFX.play('ach'); FX.burst(null, null, 60, 9);
      $('#x', m).onclick = M.closeModal; $('#ok', m).onclick = M.closeModal;
    };
    abrir();
    return true;
  };

  M.versaoSection = () => `<section class="stat"><div class="cfg-h">🎁 Versão</div>
    <div class="cfg-row"><span class="l">MyLoot <span id="verAtual" style="font:700 12px var(--mono)">…</span> ${M.hint('O MyLoot guarda a versão anterior para você poder voltar. Seus dados ficam na pasta da instalação original.')}</span><button class="btn ghost sm" id="verChk" style="flex:none;min-height:44px">${M.uiIc('buscar', '🔎')} Procurar atualização</button></div>
    <div class="cfg-row" id="verVoltarLinha" hidden><span class="l">Versão guardada</span><button class="btn ghost sm" id="verVoltar" style="flex:none;min-height:44px">Voltar à outra versão</button></div>
    <div class="cfg-row" id="verPastas" hidden><span class="l"></span></div></section>`;
  M.versaoBind = () => {
    M.api('/api/versao').then((v) => {
      const e = $('#verAtual'); if (e) e.textContent = 'v' + v.versao;
      const linha = $('#verVoltarLinha'); if (linha) linha.hidden = !v.podeVoltar;
      const pastas = $('#verPastas');
      if (pastas) {
        const { versoes, descartadas } = v.pastasGuardadas || {};
        const textos = [];
        if (versoes) textos.push('Versões guardadas em ' + versoes);
        if (descartadas) textos.push('Tentativas incompletas guardadas em ' + descartadas);
        pastas.hidden = !textos.length;
        pastas.firstElementChild.textContent = textos.join('. ');
      }
    }).catch(() => {});
    const b = $('#verChk'); if (b) b.onclick = () => { M.toast('🔎 Olhando o GitHub…'); M.checarAtualizacao(true); };
    const voltar = $('#verVoltar');
    if (voltar) voltar.onclick = () => {
      const m = M.modal(`<div class="modal-b"><h2>Voltar à outra versão?</h2><p>O MyLoot vai reabrir com a versão guardada e continuar usando os mesmos dados.</p><div class="row" style="justify-content:flex-end;gap:8px;flex-wrap:wrap"><button class="btn ghost" id="cancelar" style="flex:none;min-height:44px">Cancelar</button><button class="btn" id="confirmar" style="flex:none;min-height:44px">Voltar e reabrir</button></div></div>`, { small: true });
      $('#cancelar', m).onclick = M.closeModal;
      $('#confirmar', m).onclick = () => aplicar(null, true);
    };
  };
})();
