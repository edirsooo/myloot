// Criar por voz: grava (ou recebe um arquivo de áudio), transcreve com o Whisper no próprio navegador
// e vira nota, tarefa ou vários itens organizados pela IA. No celular o áudio vai para o PC, que transcreve.
(function () {
  const { esc, $ } = M;

  // ----- motor (voz-worker.js) -----
  let worker = null, seq = 0, carregou = false;
  const marcaMotor = () => { carregou = true; try { localStorage.setItem('ml.voz.motor', '1'); } catch (_) {} };
  const pedidos = new Map();
  function fecharMotor(erro) {
    if (worker) worker.terminate();
    worker = null;
    for (const p of pedidos.values()) { clearTimeout(p.tempo); p.no(erro); }
    pedidos.clear();
  }
  // 5 minutos sem uso: solta o motor e devolve a memória (volta a carregar do navegador em segundos)
  let folga = 0;
  const descansa = () => { clearTimeout(folga); folga = setTimeout(() => { if (worker && !pedidos.size && !M.vozVivo?.ativo?.()) { worker.terminate(); worker = null; } else if (worker) descansa(); }, 5 * 60000); };
  function motor() {
    descansa();
    if (worker) return worker;
    worker = new Worker('/voz-worker.js', { type: 'module' });
    worker.onmessage = (e) => {
      const d = e.data || {}, p = pedidos.get(d.id); if (!p) return;
      if (d.tipo === 'pronto' || d.tipo === 'erro') { pedidos.delete(d.id); clearTimeout(p.tempo); }
      if (d.tipo === 'pronto') { marcaMotor(); p.ok(d.texto); }
      else if (d.tipo === 'erro') {
        p.no(new Error(d.msg));
        // o motor nem chegou a abrir (sem internet na primeira vez): começa de novo do zero na próxima tentativa
        if (!carregou && !pedidos.size && worker) { worker.terminate(); worker = null; }
      }
      else p.aviso(d);
    };
    worker.onerror = (e) => fecharMotor(new Error('O motor de voz não abriu (' + (e.message || 'sem internet?') + ').'));
    worker.onmessageerror = () => fecharMotor(new Error('O motor de voz enviou uma resposta inválida.'));
    return worker;
  }
  function pedirMotor(dados, aviso, transferir) {
    return new Promise((ok, no) => {
      const w = motor(), id = ++seq;
      const tempo = setTimeout(() => fecharMotor(new Error('O motor de voz demorou para responder. Tente de novo.')), 5 * 60000);
      pedidos.set(id, { ok, no, aviso, tempo });
      try { w.postMessage({ id, ...dados }, transferir || []); }
      catch (e) { clearTimeout(tempo); pedidos.delete(id); no(e); }
    });
  }
  // áudio (webm, ogg do WhatsApp, m4a, mp3…) → amostras mono a 16 kHz
  async function pcmDe(buf) {
    let dec;
    try { dec = await new OfflineAudioContext(1, 1, 16000).decodeAudioData(buf); }
    catch (_) { throw new Error('Não consegui ler esse áudio. Tente mp3, m4a, ogg ou wav.'); }
    const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(dec.duration * 16000)), 16000);
    const f = off.createBufferSource(); f.buffer = dec; f.connect(off.destination); f.start();
    return new Float32Array((await off.startRendering()).getChannelData(0));
  }
  M.transcrever = async (blob, aviso = () => {}) => {
    const pcm = await pcmDe(await blob.arrayBuffer());
    if (pcm.length < 8000) throw new Error('O áudio ficou curto demais.');
    return pedirMotor({ pcm }, aviso, [pcm.buffer]);
  };

  // já baixou o motor antes neste navegador?
  M.vozMotorPronto = async () => {
    if (carregou) return true;
    try {
      if (!(await caches.has('transformers-cache'))) return false;
      const L = await (await caches.open('transformers-cache')).keys();
      return L.filter((r) => /whisper-base/.test(r.url) && /\.onnx$/.test(r.url.split('?')[0])).length >= 2;
    } catch (_) { try { return localStorage.getItem('ml.voz.motor') === '1'; } catch (__) { return false; } }
  };
  // deixa o motor carregado antes da primeira fala; aviso recebe { tipo: 'baixando', fracao }
  M.vozPreparar = (aviso = () => {}) => pedirMotor({ preparar: true }, aviso);

  const titulo = (t) => { const p = String(t).split(/(?<=[.!?])\s/)[0].trim(); return (p.length > 60 ? p.slice(0, 57).replace(/\s\S*$/, '') + '…' : p) || 'Áudio'; };
  const agora = () => new Date().toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '');
  const arquivo = (blob) => new File([blob], 'audio-' + M.today() + '-' + Date.now().toString(36).slice(-4) + (/ogg/.test(blob.type) ? '.ogg' : /mp4|m4a|aac/.test(blob.type) ? '.m4a' : /mpeg|mp3/.test(blob.type) ? '.mp3' : /wav/.test(blob.type) ? '.wav' : '.webm'), { type: blob.type || 'audio/webm' });
  const fmt = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  const motivo = (e) => (/failed to fetch|networkerror|load failed/i.test(e || '') ? 'sem conexão com o computador' : e || 'sem resposta');

  // ----- gravador -----
  let captura = null;
  async function gravar(aoNivel, vale, dono) {
    if (captura || M.vozVivo?.ativo?.()) throw new Error('O microfone já está em uso no MyLoot.');
    if (M.micPermissao && !M.remoto) {
      if (!(await M.micPermissao())) throw new DOMException('Toque no microfone de novo quando quiser.', 'AbortError');
      if (!vale()) throw new DOMException('Gravação cancelada.', 'AbortError');
      if (captura || M.vozVivo?.ativo?.()) throw new Error('O microfone já está em uso no MyLoot.');
    }
    const sessao = { dono, parar: null };
    captura = sessao;
    const libera = () => { if (captura === sessao) captura = null; };
    const paraFaixas = (stream) => stream.getTracks().forEach((t) => t.stop());
    const abrir = Promise.resolve().then(() => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }));
    let stream, rec, ctx, raf = 0, prazo;
    try {
      stream = await Promise.race([abrir, new Promise((_, no) => {
        prazo = setTimeout(() => no(new Error('O microfone demorou para abrir.')), 60000);
        sessao.parar = () => no(new DOMException('Gravação cancelada.', 'AbortError'));
      })]);
      if (captura !== sessao || !vale()) throw new DOMException('Gravação cancelada.', 'AbortError');
      const tipos = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const mime = tipos.find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
      rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const partes = [];
      let resolver, tempo = 0, terminou = false;
      const fim = new Promise((ok) => { resolver = ok; });
      const solta = () => {
        cancelAnimationFrame(raf);
        if (ctx) { ctx.close().catch(() => {}); ctx = null; }
        paraFaixas(stream); libera();
      };
      const terminar = () => {
        if (terminou) return;
        terminou = true;
        clearTimeout(tempo);
        rec.ondataavailable = rec.onstop = rec.onerror = null;
        solta();
        resolver(new Blob(partes, { type: rec.mimeType || 'audio/webm' }));
      };
      rec.ondataavailable = (e) => { if (e.data && e.data.size) partes.push(e.data); };
      rec.onstop = rec.onerror = terminar;
      const parar = () => {
        if (terminou || tempo) return fim;
        if (rec.state === 'inactive') terminar();
        else {
          tempo = setTimeout(terminar, 1500);
          try { rec.stop(); solta(); } catch (_) { terminar(); }
        }
        return fim;
      };
      rec.start(250);
      sessao.parar = parar;
      try {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        const an = ctx.createAnalyser(); an.fftSize = 256;
        ctx.createMediaStreamSource(stream).connect(an);
        const d = new Uint8Array(an.fftSize);
        const loop = () => {
          if (!vale()) { parar(); return; }
          an.getByteTimeDomainData(d); let m = 0; for (const v of d) m = Math.max(m, Math.abs(v - 128));
          aoNivel(Math.min(1, m / 70));
          if (!terminou && !tempo) raf = requestAnimationFrame(loop);
        };
        loop();
      } catch (_) {}
      return { parar, fim };
    } catch (e) {
      libera();
      if (stream) paraFaixas(stream); else abrir.then(paraFaixas, () => {});
      throw e;
    } finally { clearTimeout(prazo); }
  }
  // Enquanto o navegador pede permissão, a captura ainda pode chegar depois do fechamento.
  function soltaGravador(dono) {
    if (!captura || (dono && captura.dono !== dono)) return;
    const c = captura;
    captura = null;
    if (c.parar) c.parar();
  }
  addEventListener('pagehide', () => soltaGravador());
  M.vozGravadorOcupado = () => !!captura && captura.dono !== dit;
  const podeGravar = () => !!(window.isSecureContext && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);

  // ----- IA: separa a fala em itens -----
  function pedidoIA() {
    const dia = new Date().toLocaleDateString('pt-BR', { weekday: 'long' });
    return `Você recebe a transcrição de um áudio que a pessoa gravou no MyLoot (app de notas, tarefas e financeiro). Separe o que ela disse em itens. Hoje é ${M.today()} (${dia}).
Responda SÓ com JSON, sem nada em volta, neste formato:
{"itens":[{"tipo":"tarefa","titulo":"...","data":"AAAA-MM-DD ou vazio","hora":"HH:MM ou vazio"},{"tipo":"nota","titulo":"...","texto":"..."},{"tipo":"prompt","titulo":"...","texto":"..."},{"tipo":"link","titulo":"...","url":"..."},{"tipo":"entrada","titulo":"...","valor":123.45,"data":"AAAA-MM-DD","pago":true},{"tipo":"saida","titulo":"...","valor":50,"data":"AAAA-MM-DD","pago":false}]}
Regras: "tarefa" é algo a fazer (comece com verbo); datas faladas (amanhã, sexta, dia 20) viram data real; "entrada" (dinheiro que entra) e "saida" (conta, gasto) só quando houver valor em reais, e "pago" diz se já foi pago ou recebido; ideias e informações viram "nota" com o texto organizado em tópicos curtos. Não invente nada que não foi dito. Se tudo for uma coisa só, devolva um item só.`;
  }
  function lerJSON(txt) {
    const m = String(txt || '').match(/\{[\s\S]*\}/);
    if (!m) throw new Error('A IA não devolveu a lista. Tente de novo ou salve como nota.');
    const j = JSON.parse(m[0]);
    return (Array.isArray(j.itens) ? j.itens : []).filter((x) => x && x.tipo);
  }
  const EMO = { tarefa: '✅', nota: '📝', prompt: '✨', link: '🔗', entrada: '💵', saida: '💸' };
  const dinheiro = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  function descreve(x) {
    const extra = x.tipo === 'tarefa' ? [x.data && M.fmtDate ? M.fmtDate(x.data) : x.data, x.hora].filter(Boolean).join(' · ')
      : (x.tipo === 'entrada' || x.tipo === 'saida') ? dinheiro(x.valor) + (x.data ? ' · ' + x.data.split('-').reverse().slice(0, 2).join('/') : '') + (x.pago ? ' · pago' : '')
      : x.tipo === 'link' ? x.url : '';
    return `${EMO[x.tipo] || '📝'} <b>${esc(x.titulo || '')}</b>${extra ? ` <small>${esc(extra)}</small>` : ''}`;
  }
  // falhas (opcional): lista onde entra o motivo quando o áudio não pôde ser guardado no item
  async function criar(x, audio, falhas) {
    if (x.tipo === 'tarefa') {
      const t = M.addTask(String(x.titulo || '').slice(0, 200), /^\d{4}-\d{2}-\d{2}$/.test(x.data || '') ? x.data : '');
      if (t && /^\d{2}:\d{2}$/.test(x.hora || '')) t.hora = x.hora;
      return t;
    }
    if (x.tipo === 'entrada' || x.tipo === 'saida') {
      const fin = M.db.fin || (M.db.fin = []);
      const f = { id: M.uid(), tipo: x.tipo, desc: String(x.titulo || '').slice(0, 120), valor: Math.round((Number(x.valor) || 0) * 100) / 100, data: /^\d{4}-\d{2}-\d{2}$/.test(x.data || '') ? x.data : M.today(), pago: !!x.pago, pagoEm: x.pago ? M.today() : '', cat: '', client: '', forma: '', serie: '', parc: '', obs: '' };
      fin.push(f); M.save(); SFX.play('coin');
      return f;
    }
    const ty = ['nota', 'prompt', 'link'].includes(x.tipo) ? x.tipo : 'nota';
    const it = M.createItem({ type: ty, title: String(x.titulo || '').slice(0, 120) || 'Áudio ' + agora(), content: ty === 'link' ? String(x.url || '') : String(x.texto || ''), cat: '' });
    if (audio) { const r = await M.attachFiles(it, [audio]); if (falhas && r.falhas.length) falhas.push(motivo(r.falhas[0].erro)); }
    return it;
  }

  // ----- ditar dentro de um campo: botão 🎙️ ao lado de um campo de texto -----
  // M.micBtn('#idDoCampo') devolve o botão; o clique grava, o segundo clique para e o texto entra no campo.
  M.micBtn = (alvo, cls) => (podeGravar() && !M.remoto ? `<button type="button" class="mic-in ${cls || ''}" data-ditar="${alvo}" title="Falar em vez de digitar" aria-label="Ditar neste campo">${M.uiIc("voz", "🎙️")}</button>` : '');
  let dit = null; // { sel, raiz, rec, estado, t } ou, no M.ditar, { campo, avisa, raiz, rec, estado, t }
  const ditEstado = (d, estado, nivel) => { d.estado = estado; if (d.avisa) try { d.avisa(estado, nivel || 0); } catch (_) {} };
  const ditFim = (d) => {
    if (d.estado === 'parado') return;
    clearTimeout(d.t); clearTimeout(d.tAviso); soltaGravador(d);
    if (dit === d) dit = null;
    ditPinta(); ditEstado(d, 'parado');
  };
  const ditBtn = () => (dit && dit.sel && dit.raiz.isConnected ? dit.raiz.querySelector(`[data-ditar="${dit.sel}"]`) : null);
  const ditPinta = () => {
    document.querySelectorAll('.mic-in.on,.mic-in.wait').forEach((x) => { x.classList.remove('on', 'wait'); x.textContent = '🎙️'; x.style.removeProperty('--n'); });
    const b = ditBtn(); if (!b || !dit) return;
    if (dit.estado === 'gravando') { b.classList.add('on'); b.textContent = '⏹'; }
    else if (dit.estado === 'transcrevendo') { b.classList.add('wait'); b.textContent = '⏳'; }
  };
  async function ditParar(usar) {
    const d = dit; if (!d || d.estado !== 'gravando') return;
    clearTimeout(d.t); ditEstado(d, 'transcrevendo'); ditPinta();
    let blob = null; try { blob = await d.rec.parar(); } catch (_) {}
    if (!usar || !blob) { ditFim(d); return; }
    let fase = '', avisou = false;
    try {
      // só avisa do download se ele demorar (com o motor já guardado no navegador, passa direto)
      const txt = await M.transcrever(blob, (x) => {
        fase = x.tipo;
        if (x.tipo === 'baixando' && !avisou) { avisou = true; d.tAviso = setTimeout(() => { if (fase === 'baixando' && dit === d) M.toast('⬇️ Baixando o motor de voz (só na primeira vez, uns 80 MB)…'); }, 1500); }
      });
      if (d.solto) { ditFim(d); return; } // cancelado enquanto transcrevia
      const el = !d.raiz.isConnected ? null : d.campo || d.raiz.querySelector(d.sel);
      if (!txt) M.toast('🎙️ Não entendi o áudio. Tente falar mais perto do microfone.');
      else if (!el) { navigator.clipboard.writeText(txt).catch(() => {}); M.toast('🎙️ O campo fechou. O texto falado está copiado: é só colar.'); }
      else {
        const umaLinha = el.tagName === 'INPUT';
        const novo = umaLinha ? txt.replace(/\s+/g, ' ').trim().replace(/[.。]$/, '') : txt.trim();
        const sep = !el.value ? '' : /\s$/.test(el.value) ? '' : ' ';
        el.value = el.value + sep + novo;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.focus(); try { el.setSelectionRange(el.value.length, el.value.length); } catch (_) {}
        if (!umaLinha) el.scrollTop = el.scrollHeight;
        SFX.play('pop');
      }
    } catch (e) { if (!d.solto) M.toast('⚠️ ' + e.message); }
    ditFim(d);
  }
  document.addEventListener('click', async (e) => {
    const b = e.target.closest && e.target.closest('[data-ditar]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    if (M.vozVivo?.ativo?.()) return;
    if (dit) { if (dit.estado === 'gravando') ditParar(true); return; } // segundo clique (em qualquer microfone) para e transcreve
    ditComeca({ sel: b.dataset.ditar, raiz: b.closest('.modal') || document, rec: null, estado: 'pedindo', t: 0 });
  }, true);
  async function ditComeca(d) {
    dit = d;
    try {
      d.rec = await gravar((n) => {
        if (dit !== d) return;
        if (!d.raiz.isConnected) return ditParar(false); // a janela fechou no meio: joga fora
        if (d.avisa) { if (d.estado === 'gravando') ditEstado(d, 'gravando', n); return; }
        const x = ditBtn(); if (x) { if (!x.classList.contains('on')) ditPinta(); x.style.setProperty('--n', n.toFixed(2)); }
      }, () => dit === d && d.raiz.isConnected, d);
      if (dit !== d) { d.rec.parar(); return; }
      d.rec.fim.then(() => { if (dit === d && d.estado === 'gravando') ditParar(d.raiz.isConnected); });
      ditEstado(d, 'gravando'); ditPinta(); SFX.play('click');
      M.toast('🎙️ Gravando… clique no microfone de novo para parar.');
      d.t = setTimeout(() => { if (dit === d) ditParar(true); }, 180000); // 3 minutos no máximo
    } catch (er) {
      if (dit !== d) return; // já tinha sido cancelado
      ditFim(d);
      M.toast(/denied|permission|NotAllowed/i.test(er.name + er.message) ? '⚠️ Libere o microfone no cadeado da barra de endereço e tente de novo.' : er.name === 'NotFoundError' ? '⚠️ Não achei nenhum microfone neste computador.' : '⚠️ Não consegui usar o microfone: ' + er.message);
    }
  }
  // Ditado para quem desenha o próprio botão: M.ditar(campo, { aoEstado(estado, nivel) }) → { parar(usar), ativo }
  // estado: 'pedindo' (permissão) → 'gravando' (com nível de 0 a 1) → 'transcrevendo' → 'parado'
  M.ditarPode = () => podeGravar() && !M.remoto;
  M.ditar = (campo, opt) => {
    const avisa = opt && opt.aoEstado;
    const d = { campo, avisa, raiz: campo, rec: null, estado: 'parado', t: 0 };
    const nada = () => { ditEstado(d, 'parado'); return { parar: async () => {}, get ativo() { return false; } }; };
    if (!campo || !M.ditarPode()) { M.toast('⚠️ Aqui não dá para usar o microfone. Abra o MyLoot no Chrome ou no Edge deste computador.'); return nada(); }
    if (dit) { if (dit.estado === 'gravando') ditParar(true); else M.toast('🎙️ Espere terminar o ditado anterior.'); return nada(); } // um microfone por vez
    if (M.vozVivo?.ativo?.()) return nada();
    ditEstado(d, 'pedindo'); ditComeca(d);
    return {
      // parar(true) transcreve e põe no campo; parar(false) joga fora
      parar: async (usar) => {
        if (dit !== d) return;
        if (d.estado === 'pedindo') { ditFim(d); return; }
        if (d.estado === 'transcrevendo') { if (!usar) { d.solto = true; ditFim(d); } return; }
        await ditParar(usar !== false);
      },
      get ativo() { return dit === d; },
    };
  };
  M.ditarParar = (usar) => { if (dit && dit.estado === 'pedindo') ditFim(dit); else return ditParar(usar); };

  // ----- janela -----
  M.voz = () => {
    if (M.remoto) return vozCelular();
    document.body.classList.remove('menu');
    let rec = null, t0 = 0, relogio = 0, ultimo = null, ocupado = false;
    const m = M.modal(`<div class="modal-h"><h2>${M.uiIc("voz", "🎙️")} Criar por voz</h2><button class="icon-btn" id="x" title="Fechar (Esc)" aria-label="Fechar">${M.uiIc("fechar", "✕")}</button></div>
      <div class="modal-b voz">
        <div class="voz-topo">
          <button class="voz-mic" id="vMic" aria-label="Gravar"><span>${M.uiIc('voz', '🎙️', { size: 16 })}</span><i id="vNiv"></i></button>
<div class="voz-inf"><b id="vSt">${podeGravar() ? 'Toque no microfone e fale' : 'Este navegador não deixa gravar aqui'}</b>
            <small id="vSub">Fale como num áudio: “lembrar de ligar pro Rafael amanhã às 10”.</small></div>
        </div>
        <div class="row" style="align-items:center;gap:8px;flex-wrap:wrap"><label class="btn ghost sm" style="flex:none;cursor:pointer">${M.uiIc("anexo", "📎")} Usar um áudio pronto<input type="file" id="vArq" accept="audio/*,.ogg,.opus,.m4a,.mp3,.wav,.webm" hidden></label>
          ${M.hint('Serve áudio do WhatsApp, gravação do celular, mp3…')}</div>
        <div id="vRes" hidden>
          <textarea id="vTx" aria-label="Texto transcrito" placeholder="O que você falou aparece aqui. Dá para corrigir antes de salvar."></textarea>
          <label class="voz-chk"><input type="checkbox" id="vGuarda"> Guardar o áudio junto (no item)</label>
          <div class="row voz-acoes"><button class="btn" id="vIA">${M.uiIc("ia", "✨")} Organizar com IA</button><button class="btn ghost" id="vNota">${M.uiIc("arquivo", "📝")} Salvar como nota</button><button class="btn ghost" id="vTar">${M.uiIc("tasks", "✅")} Virar tarefa</button></div>
          <div id="vLista"></div>
        </div>
        <small style="color:var(--faint)">${M.uiIc('cadeado', '🔒', { size: 16 })} Fica tudo no seu computador ${M.hint('A transcrição roda aqui. Na primeira vez ele baixa o motor de voz (uns 80 MB) e depois funciona rápido.')}</small>
      </div>`, { small: true, onClose: () => { clearInterval(relogio); soltaGravador(m); } });
    $('#x', m).onclick = M.closeModal;
    const st = (t, sub) => { $('#vSt', m).textContent = t; if (sub !== undefined) $('#vSub', m).textContent = sub; };
    const mic = $('#vMic', m);

    async function processar(blob) {
      ultimo = blob; ocupado = true; mic.disabled = true;
      st('Transcrevendo…', 'Isso leva alguns segundos.');
      try {
        const txt = await M.transcrever(blob, (d) => {
          if (d.tipo === 'baixando') st(`Baixando o motor de voz… ${Math.round(d.fracao * 100)}%`, 'Só na primeira vez. Depois fica guardado no navegador.');
          else if (d.tipo === 'transcrevendo') st('Transcrevendo…' + (d.de > 1 ? ` (parte ${d.trecho} de ${d.de})` : ''), 'Isso leva alguns segundos.');
        });
        if (!M.modalOpen()) return;
        const tx = $('#vTx', m);
        tx.value = (tx.value.trim() ? tx.value.trim() + ' ' : '') + (txt || '');
        $('#vRes', m).hidden = false; $('#vLista', m).innerHTML = '';
        st(txt ? 'Pronto! Confira o texto' : 'Não entendi nada nesse áudio', txt ? 'Toque no microfone de novo para continuar falando.' : 'Tente falar mais perto do microfone.');
        SFX.play('pop');
      } catch (e) { st('⚠️ ' + e.message, 'Confira a internet (na primeira vez ele baixa o motor) e tente de novo.'); }
      finally { ocupado = false; mic.disabled = false; }
    }

    mic.onclick = async () => {
      if (ocupado || mic.disabled) return;
      if (rec) {
        clearInterval(relogio); mic.classList.remove('on'); $('#vNiv', m).style.transform = 'scale(0)';
        const r = rec; rec = null;
        return processar(await r.parar());
      }
      if (!podeGravar()) return st('Este navegador não deixa gravar aqui', 'Use “Usar um áudio pronto” ou abra o MyLoot no Chrome ou no Edge.');
      mic.disabled = true;
      try {
        rec = await gravar((n) => { const e = $('#vNiv', m); if (e) e.style.transform = `scale(${0.4 + n * 0.9})`; }, () => m.isConnected, m);
        if (!m.isConnected) { rec.parar(); return; }
        SFX.play('click'); mic.classList.add('on'); t0 = Date.now();
        st('Gravando 0:00 · toque para parar', 'Pode falar à vontade.');
        relogio = setInterval(() => {
          const s = (Date.now() - t0) / 1000; st('Gravando ' + fmt(s) + ' · toque para parar');
          if (s > 300) mic.click(); // 5 minutos no máximo por vez
        }, 500);
      } catch (e) { rec = null; st('⚠️ Não consegui usar o microfone', /denied|permission|NotAllowed/i.test(e.name + e.message) ? 'Libere o microfone no cadeado da barra de endereço e tente de novo.' : e.message); }
      finally { mic.disabled = false; }
    };
    $('#vArq', m).onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f && !ocupado) processar(f); };

    const texto = () => { const t = $('#vTx', m).value.trim(); if (!t) M.falta($('#vTx', m), '✍️ Fale ou escreva algo primeiro'); return t; };
    const audio = () => ($('#vGuarda', m).checked && ultimo ? arquivo(ultimo) : null);
    const fim = (msg) => { M.toast(msg); M.render(); $('#vTx', m).value = ''; $('#vRes', m).hidden = true; $('#vLista', m).innerHTML = ''; st('Toque no microfone e fale', 'Pode mandar o próximo.'); };
    // o texto sempre fica na nota; "áudio guardado" só aparece quando o anexo entrou de verdade
    $('#vNota', m).onclick = async () => {
      const t = texto(); if (!t) return;
      const au = audio(), f = [];
      await criar({ tipo: 'nota', titulo: titulo(t), texto: t }, au, f);
      fim(f.length ? '⚠️ Nota salva com o texto, mas o áudio não foi guardado: ' + f[0] : au ? '📝 Nota salva com o áudio guardado' : '📝 Nota salva');
    };
    $('#vTar', m).onclick = async () => { const t = texto(); if (!t) return; await criar({ tipo: 'tarefa', titulo: t }); fim('✅ Tarefa criada'); };
    $('#vIA', m).onclick = async () => {
      const t = texto(); if (!t) return;
      const b = $('#vIA', m); b.disabled = true; b.innerHTML = M.uiIc('ia', '✨') + ' Organizando…';
      const box = $('#vLista', m);
      try {
        const r = await M.api('/api/ai', { method: 'POST', body: JSON.stringify({ acao: 'livre', pedido: pedidoIA(), texto: t, via: M.db.settings.aiUltima || undefined }) });
        const L = lerJSON(r.texto);
        if (!L.length) throw new Error('A IA não achou nada para criar. Salve como nota.');
        box.innerHTML = `<div class="voz-lista">${L.map((x, i) => `<label><input type="checkbox" data-i="${i}" checked><span>${descreve(x)}</span></label>`).join('')}</div>
          <div class="row" style="justify-content:flex-end"><button class="btn" id="vCriar" style="flex:none">Criar ${L.length > 1 ? 'os ' + L.length : ''} ✔</button></div>`;
        $('#vCriar', m).onclick = async () => {
          const sel = [...box.querySelectorAll('input[data-i]')].filter((c) => c.checked).map((c) => L[+c.dataset.i]);
          if (!sel.length) return;
          let au = audio(); const f = [];
          for (const x of sel) { await criar(x, ['nota', 'prompt'].includes(x.tipo) ? au : null, f); if (['nota', 'prompt'].includes(x.tipo)) au = null; }
          if (au) f.push('só nota e prompt guardam o áudio'); // pediu para guardar, mas nenhum item escolhido recebe anexo
          FX.burst && FX.burst(null, null, 30, 6);
          fim(`🎙️ ${sel.length} ${sel.length > 1 ? 'itens criados' : 'item criado'}` + (f.length ? '. ⚠️ O áudio não foi guardado: ' + f[0] : ''));
        };
      } catch (e) { box.innerHTML = `<p style="margin:0;color:var(--red)">⚠️ ${esc(e.message)}</p>`; }
      finally { b.disabled = false; b.innerHTML = M.uiIc('ia', '✨') + ' Organizar com IA'; }
    };
  };

  // ----- celular: grava ou escolhe o áudio e manda para o PC transcrever -----
  function vozCelular() {
    document.body.classList.remove('menu');
    let rec = null, pend = null, url = ''; // pend: gravação que ainda não chegou ao PC; fica aqui para tentar de novo ou baixar
    const m = M.modal(`<div class="modal-h"><h2>${M.uiIc("voz", "🎙️")} Criar por voz</h2><button class="icon-btn" id="x" title="Fechar" aria-label="Fechar">${M.uiIc("fechar", "✕")}</button></div>
      <div class="modal-b voz">
        <div class="voz-topo">
          ${podeGravar() ? `<button class="voz-mic" id="vMic" aria-label="Gravar"><span>${M.uiIc('voz', '🎙️', { size: 16 })}</span><i id="vNiv"></i></button>` : `<label class="voz-mic" aria-label="Gravar"><span>${M.uiIc('voz', '🎙️', { size: 16 })}</span><input type="file" id="vCap" accept="audio/*" capture hidden></label>`}
          <div class="voz-inf"><b id="vSt">${podeGravar() ? 'Toque no microfone e fale' : 'Toque no microfone para gravar'}</b>
            <small>O áudio vai para o seu PC, que transcreve e cria a nota. O texto aparece quando o MyLoot estiver aberto lá.</small></div>
        </div>
        <label class="btn ghost sm" style="cursor:pointer">📎 Escolher um áudio (WhatsApp, gravador…)<input type="file" id="vArq" accept="audio/*,.ogg,.opus,.m4a,.mp3" hidden></label>
        <div class="voz-erro" id="vFalha" role="alert" hidden><span id="vFalhaTx"></span><span class="ve-b"><button type="button" class="btn sm" id="vDeNovo">🔁 Tentar enviar de novo</button><a class="btn sm ghost" id="vBaixa">⬇ Baixar áudio</a></span></div>
      </div>`, { small: true, onClose: () => { soltaGravador(m); if (url) URL.revokeObjectURL(url); } });
    $('#x', m).onclick = M.closeModal;
    const enviar = async (blob) => {
      const f = blob instanceof File ? blob : arquivo(blob);
      $('#vFalha', m).hidden = true; $('#vSt', m).textContent = 'Enviando para o PC…';
      try {
        // o item só entra na Biblioteca depois que o áudio chegou: sem o anexo não há o que transcrever
        const it = M.newItem({ type: 'nota', title: '🎙️ Áudio de ' + agora(), content: '', cat: '', voz: 'pendente' });
        const r = await M.attachFiles(it, [f]);
        if (!r.ok.length) {
          pend = f; if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(f);
          if (!m.isConnected) return;
          $('#vSt', m).textContent = '⚠️ O áudio não chegou ao PC';
          $('#vFalhaTx', m).textContent = 'Não deu para enviar (' + motivo(r.falhas[0] && r.falhas[0].erro) + '). A gravação continua aqui: tente de novo ou baixe o áudio para não perder.';
          const a = $('#vBaixa', m); a.href = url; a.download = f.name;
          $('#vFalha', m).hidden = false; SFX.play('error');
          return;
        }
        pend = null;
        M.db.items.push(it); M.award('item'); M.save();
        if (m.isConnected) M.closeModal();
        M.render();
        M.toast('🎙️ Áudio guardado. O PC transcreve e o texto aparece no item.');
      } catch (e) { if (m.isConnected) $('#vSt', m).textContent = '⚠️ ' + e.message; }
    };
    $('#vDeNovo', m).onclick = () => { if (pend) enviar(pend); };
    const arq = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) enviar(f); };
    $('#vArq', m).onchange = arq;
    if ($('#vCap', m)) $('#vCap', m).onchange = arq;
    const mic = $('#vMic', m);
    if (mic) mic.onclick = async () => {
      if (rec) { mic.classList.remove('on'); const r = rec; rec = null; return enviar(await r.parar()); }
      mic.disabled = true;
      try {
        rec = await gravar((n) => { const e = $('#vNiv', m); if (e) e.style.transform = `scale(${0.4 + n * 0.9})`; }, () => m.isConnected, m);
        if (!m.isConnected) { rec.parar(); return; }
        mic.classList.add('on'); $('#vSt', m).textContent = 'Gravando… toque para parar';
      } catch (e) { rec = null; $('#vSt', m).textContent = '⚠️ ' + e.message; }
      finally { mic.disabled = false; }
    };
  }

  // ----- PC: transcreve os áudios que chegaram do celular -----
  const ERRO = 'Não consegui transcrever: ';
  const ehAudio = (a) => /^audio\//.test(a.mime || '') || /\.(ogg|opus|oga|m4a|mp3|wav|webm|aac)$/i.test(a.name || '');
  // o áudio do item: o último anexo de áudio (ou o último anexo, como sempre foi)
  M.vozAudio = (it) => { const L = it.attachments || []; return [...L].reverse().find(ehAudio) || L[L.length - 1] || null; };
  // aplica a mesma mudança no item e nas outras versões dele (a salva, com a ficha em edição, e o rascunho guardado),
  // para o "Descartar alterações" ou um rascunho antigo não desfazerem o resultado da transcrição
  const emTodas = (it, fn) => {
    fn(it);
    for (const k of ['_salvo', 'rascunho']) if (it[k] && M.rasc.confere(it, it[k])) { try { const o = JSON.parse(it[k]); fn(o); it[k] = M.rasc.foto(o); } catch (_) {} }
  };
  const emCurso = new Set(); // itens sendo transcritos agora (a fila e o "Tentar de novo" não pegam o mesmo)
  // transcreve o áudio guardado no item; devolve '' se deu certo ou o motivo do erro
  async function transcreveItem(it) {
    emCurso.add(it.id);
    try {
      const a = M.vozAudio(it); if (!a) throw new Error('o áudio não está mais no item');
      const blob = await fetch('/anexos/' + encodeURIComponent(a.file)).then((r) => { if (!r.ok) throw new Error('áudio não encontrado'); return r.blob(); });
      const txt = await M.transcrever(blob), t = txt || '(não deu para entender o áudio)';
      emTodas(it, (o) => {
        o.content = String(o.content || '').trim() ? o.content.trim() + '\n\n' + t : t; // se já havia texto, a transcrição entra embaixo
        if (/^🎙️ Áudio de /.test(o.title || '') && txt) o.title = titulo(txt);
        if (String(o.desc || '').startsWith(ERRO)) o.desc = '';
        o.voz = 'ok';
      });
      it.updated = Date.now(); M.save();
      return '';
    } catch (e) {
      const msg = e.message || 'erro';
      emTodas(it, (o) => { o.voz = 'erro'; if (!String(o.desc || '').trim() || o.desc.startsWith(ERRO)) o.desc = ERRO + msg; });
      M.save();
      return msg;
    } finally { emCurso.delete(it.id); }
  }
  let naFila = false;
  M.vozFila = async () => {
    if (M.remoto || naFila || !M.db) return;
    const L = M.db.items.filter((i) => i.voz === 'pendente' && (i.attachments || []).length && !emCurso.has(i.id));
    if (!L.length) return;
    naFila = true;
    try {
      for (const it of L) {
        M.toast('🎙️ Transcrevendo o áudio que veio do celular…');
        if (await transcreveItem(it)) M.toast('⚠️ Não consegui transcrever um áudio do celular. Abra o item “' + it.title + '” para tentar de novo ou baixar o áudio.');
        else M.toast('🎙️ Áudio do celular virou nota: ' + it.title);
        if (!M.modalOpen()) M.render();
      }
    } finally { naFila = false; }
  };

  // ----- item com a transcrição em erro: tentar de novo e baixar o áudio (aparece na ficha do item) -----
  M.vozErroHTML = (it) => {
    const a = it.voz === 'erro' && M.vozAudio(it); if (!a) return '';
    return `<div class="voz-erro" role="alert"><span>⚠️ A transcrição deste áudio não deu certo. O áudio continua guardado aqui.</span><span class="ve-b"><button type="button" class="btn sm" id="vzDeNovo">🔁 Tentar transcrever de novo</button><a class="btn sm ghost" id="vzBaixa" href="/anexos/${encodeURIComponent(a.file)}" download="${esc(a.name)}">⬇ Baixar áudio</a></span></div>`;
  };
  // devolve true se a transcrição saiu (no celular: se o pedido voltou para a fila do PC)
  M.vozDeNovo = async (it) => {
    if (!M.vozAudio(it)) { M.toast('⚠️ O áudio não está mais neste item.'); return false; }
    if (M.remoto) { // o celular não transcreve: devolve o item para a fila do PC
      emTodas(it, (o) => { o.voz = 'pendente'; if (String(o.desc || '').startsWith(ERRO)) o.desc = ''; });
      it.updated = Date.now(); M.save();
      M.toast('🔁 Pedido enviado. O PC transcreve quando o MyLoot estiver aberto lá.');
      return true;
    }
    if (emCurso.has(it.id)) { M.toast('🎙️ Este áudio já está sendo transcrito…'); return false; }
    M.toast('🎙️ Transcrevendo de novo…');
    const erro = await transcreveItem(it);
    if (erro) { SFX.play('error'); M.toast('⚠️ ' + ERRO + erro); } else { SFX.play('pop'); M.toast('🎙️ Transcrição pronta: ' + it.title); }
    return !erro;
  };
  M.aoSincronizar = () => { M.vozFila(); };
})();
