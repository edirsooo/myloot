// Voz ao vivo: conversa por voz com a IA. Ouve, percebe o silêncio, transcreve no próprio navegador (M.transcrever),
// manda o texto para a tela dona (aoFalar), lê a resposta com a voz do sistema e volta a ouvir.
// M.vozVivo({ titulo, aoFalar(texto, sinal), aoInterromper(), aoFechar(motivo), precisaDecisao(), conversaAtiva() }) → { fechar(), estado, ativo, fim }
// Carregar depois de voz.js.
(function () {
  const cfg = {
    silencioMs: 1200,      // silêncio que encerra a fala
    minimoMs: 300,         // menos voz que isto é ruído
    limiteMs: 60000,       // uma fala só
    calibraMs: 500,
    antesMs: 700,          // áudio guardado de antes do começo da fala
    ecoMs: 300,            // espera depois da fala da IA antes de voltar a ouvir
    ocultoMs: 5 * 60000,
    esperaVozMs: 1500,
    falhasMax: 3,
    esperaMicMs: 60000,
    esperaMotorMs: 5 * 60000,
    esperaRespostaMs: 15 * 60000,
  };
  // A espera perde seus ouvintes e seu timer ao terminar ou ser interrompida.
  function aguardar(sinal, ms, trabalho, aoExpirar) {
    return new Promise((ok, no) => {
      if (sinal.aborted) return ok(CORTE);
      const corta = () => termina(ok, CORTE);
      const tempo = setTimeout(() => aoExpirar ? termina(no, new Error(aoExpirar)) : termina(ok), ms);
      function termina(fn, valor) {
        clearTimeout(tempo);
        sinal.removeEventListener('abort', corta);
        fn(valor);
      }
      sinal.addEventListener('abort', corta, { once: true });
      if (trabalho) Promise.resolve().then(() => sinal.aborted ? CORTE : trabalho())
        .then((r) => termina(ok, r), (e) => termina(no, e));
    });
  }
  const pausa = (t, ms) => aguardar(t.signal, ms);

  // ----- detector de fala por nível: recebe o volume (rms) de cada pedaço de áudio -----
  // devolve 'inicio', 'fim', 'curto' (ruído rápido), 'continuo' (ventilador, motor), 'limite' ou ''
  function detector(c = cfg) {
    let ruido = 0.004, cal = [], calMs = 0, calibrado = false;
    let falando = false, alto = 0, voz = 0, quieto = 0, total = 0, janela = [], janMs = 0, soma = 0, nv = 0;
    const zera = () => { falando = false; alto = voz = quieto = total = janMs = soma = nv = 0; janela = []; };
    return {
      zera,
      recalibra() { zera(); calibrado = false; cal = []; calMs = 0; },
      get falando() { return falando; },
      get ruido() { return ruido; },
      get vozMs() { return voz; },
      get media() { return nv ? soma / nv : 0; },
      get ligaEm() { return Math.max(0.01, ruido * 3); },
      bloco(rms, ms) {
        if (!calibrado) {
          if (rms <= 0.00001) return ''; // microfone ainda abrindo: silêncio digital não diz nada sobre o ambiente
          cal.push(rms); calMs += ms;
          if (calMs < c.calibraMs) return '';
          cal.sort((a, b) => a - b);
          ruido = Math.min(0.02, Math.max(0.0015, cal[Math.floor(cal.length * 0.2)])); // se a pessoa já fala, o teto evita ficar surdo
          calibrado = true; cal = [];
          return '';
        }
        const liga = Math.max(0.01, ruido * 3), desliga = Math.max(0.007, ruido * 1.9);
        if (!falando) {
          if (rms >= liga) {
            alto += ms; voz += ms; soma += rms; nv++;
            if (alto >= 80) { falando = true; total = alto; quieto = 0; return 'inicio'; }
          } else {
            alto = voz = soma = nv = 0;
            ruido += (rms - ruido) * (rms < ruido ? 0.3 : 0.02); // acompanha o ambiente
            ruido = Math.max(0.0015, ruido);
          }
          return '';
        }
        total += ms;
        if (rms >= desliga) { quieto = 0; voz += ms; soma += rms; nv++; } else quieto += ms;
        janela.push(rms); janMs += ms;
        while (janMs > 2500) { janela.shift(); janMs -= ms; }
        if (janMs > 2400 && quieto === 0) { // fala de gente oscila; som parado por 2,5 s é barulho do ambiente
          const mi = Math.min(...janela), ma = Math.max(...janela);
          if (ma < mi * 1.8) { ruido = Math.min(0.25, ma); zera(); return 'continuo'; }
        }
        if (quieto >= c.silencioMs) { const ok = voz >= c.minimoMs; falando = false; return ok ? 'fim' : 'curto'; }
        if (total >= c.limiteMs) { falando = false; return 'limite'; }
        return '';
      },
    };
  }

  // ----- o que o motor inventa quando só ouviu silêncio ou ruído -----
  const plano = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const INVENTA = /\b(legendas? (feitas? )?(pela|por|da) comunidade( (da )?amara( org)?)?|amara org|legendas? (por |de )?adriana zanotto|transcricao e legendas|obrigad[oa]s? por (assistir|ter assistido)|inscreva se no (meu |nosso )?canal|ative o sininho|subtitles by|thanks for watching|thank you for watching)\b/g;
  const SOLTAS = new Set(['obrigado', 'obrigada', 'tchau', 'tchau tchau', 'e ai', 'e', 'a', 'o', 'uh', 'hum', 'hmm', 'ah', 'oh', 'you', 'bye', 'amem', 'musica', 'aplausos', 'risos', 'silencio']);
  // ms: quanto tempo de voz de verdade havia na gravação
  function alucinou(texto, ms) {
    const limpo = String(texto || '').replace(/[\[(*♪][^\])*♪]*[\])*♪]?/g, ' '); // [Música], (risos), *aplausos*, ♪
    const p = plano(limpo);
    if (!p) return true;
    const resto = p.replace(INVENTA, ' ').trim(); // a frase inventada pode vir no meio de um pedido de verdade: só vale sozinha
    if (resto !== p && resto.split(/\s+/).filter(Boolean).length <= 3) return true;
    if (SOLTAS.has(p) && ms < 450) return true;
    const L = p.split(' ');
    if (L.length >= 8 && new Set(L).size <= 2) return true; // "não não não não…"
    if (L.length > 10 && ms > 0 && L.length / (ms / 1000) > 9) return true; // ninguém fala tão rápido
    return false;
  }

  // ----- texto da IA pronto para ser falado -----
  const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}‍️⃣]/gu;
  function limpar(txt) {
    const COD = ' Deixei o código na conversa. ';
    let t = String(txt || '').replace(/\r\n?/g, '\n');
    t = t.replace(/(^|\n)[ \t]*(```+|~~~+)[\s\S]*?(\n[ \t]*\2[ \t]*(?=\n|$)|$)/g, '\n' + COD + '\n');
    t = t.replace(/```[\s\S]*?```/g, COD);
    t = t.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]+)\]\((?:[^()]|\([^()]*\))*\)/g, '$1').replace(/\[\^[^\]]+\]/g, '');
    t = t.replace(/<(https?:\/\/[^>\s]+)>/g, '$1');
    t = t.replace(/\bhttps?:\/\/(?:www\.)?([^\s/<>()"'`?#]+)[^\s<>"'`]*/gi, (_, h) => 'link de ' + h.replace(/[.,;:!?]+$/, ''));
    const base = (c) => c.split(/[\\/]/).pop(); // caminho de arquivo: só o nome
    t = t.replace(/(?:\b[A-Za-z]:|\.{1,2})(?:[\\/][^\s\\/:*?"<>|`]+){2,}/g, base).replace(/(?<=^|\s)(?:\/[^\s\\/:*?"<>|`]+){2,}/gm, base).replace(/\b[\w.-]+(?:[\\/][\w.-]+)+\.[a-z]\w{0,5}\b/gi, base);
    t = t.replace(/`([^`\n]+)`/g, '$1').replace(/<\/?[a-z][^>\n]*>/gi, ' ');
    t = t.split('\n').map((l) => {
      let s = l.trim();
      if (/^\|?[\s:|-]*-{2,}[\s:|-]*\|?$/.test(s) || /^([*_-]\s*){3,}$/.test(s)) return ''; // linha de tabela ou divisória
      if (/^\|.*\|$/.test(s)) s = s.slice(1, -1).split('|').map((x) => x.trim()).filter(Boolean).join(', ');
      return s.replace(/^(>\s*)+/, '').replace(/^#{1,6}\s+/, '').replace(/^[-*+•]\s+(\[[ xX]\]\s*)?/, '').trim();
    }).join('\n');
    t = t.replace(/(\*\*\*|\*\*|\*)(?=\S)([^*\n]*?\S)\1/g, '$2').replace(/(^|[\s(])(__|_)(?=\S)([^_\n]*?\S)\2(?=[\s).,;:!?]|$)/g, '$1$3').replace(/~~([^~\n]+)~~/g, '$1');
    t = t.replace(EMOJI, '').replace(/\s*(→|➜|⇒|=>|->)\s*/g, ', ').replace(/[*#`|~]+/g, ' ').replace(/[«»“”"]/g, '');
    t = t.split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim()).filter((l) => /[\p{L}\p{N}]/u.test(l))
      .map((l) => (/[.!?…:;,]$/.test(l) ? l : l + '.')).join('\n');
    return t.replace(/(Deixei o código na conversa\.\s*){2,}/g, 'Deixei o código na conversa.\n').trim();
  }
  // o Chrome corta falas longas: uma frase por vez, com no máximo ~170 letras
  function frases(txt, max = 170) {
    const R = [];
    const corta = (s) => {
      while (s.length > max) {
        const p = s.slice(0, max);
        let i = Math.max(p.lastIndexOf(', '), p.lastIndexOf('; '), p.lastIndexOf(': '));
        if (i < max * 0.4) i = p.lastIndexOf(' ');
        if (i < 1) i = max - 1;
        R.push(s.slice(0, i + 1).trim()); s = s.slice(i + 1).trim();
      }
      if (s) R.push(s);
    };
    for (const linha of String(txt || '').split('\n')) {
      let L;
      try { L = [...new Intl.Segmenter('pt-BR', { granularity: 'sentence' }).segment(linha)].map((x) => x.segment); }
      catch (_) { L = linha.split(/(?<=[.!?…])\s+/); }
      L.map((s) => s.trim()).filter(Boolean).forEach(corta);
    }
    return R;
  }

  // ----- voz do sistema -----
  const fala = () => window.speechSynthesis || null;
  function escolheVoz(L) {
    const pt = (v) => /^pt([-_]|$)/i.test(v.lang || ''), br = (v) => /^pt[-_]?br/i.test(v.lang || '');
    const P = (L || []).filter(pt);
    return P.find((v) => br(v) && v.localService) || P.find((v) => v.localService) || P.find(br) || P[0] || null;
  }
  async function acharVoz(t) {
    const s = fala(); if (!s || !window.SpeechSynthesisUtterance) return null;
    for (const t0 = Date.now(); ;) { // a lista do sistema chega um pouco depois
      let L = []; try { L = s.getVoices(); } catch (_) {}
      const v = escolheVoz(L);
      if (v || Date.now() - t0 > cfg.esperaVozMs) return v;
      if (await pausa(t, 100) === CORTE) return null;
    }
  }
  const calar = () => { try { if (fala()) fala().cancel(); } catch (_) {} };

  // ----- wav mono de 16 bits, para o M.transcrever -----
  function wav(blocos, taxa) {
    const n0 = blocos.reduce((s, b) => s + b.length, 0), n = Math.max(n0, Math.ceil(taxa * 0.7)); // o motor recusa áudio menor que meio segundo
    const v = new DataView(new ArrayBuffer(44 + n * 2)), txt = (p, s) => { for (let i = 0; i < s.length; i++) v.setUint8(p + i, s.charCodeAt(i)); };
    txt(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); txt(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, taxa, true); v.setUint32(28, taxa * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); txt(36, 'data'); v.setUint32(40, n * 2, true);
    let p = 44;
    for (const b of blocos) for (let i = 0; i < b.length; i++, p += 2) v.setInt16(p, Math.max(-1, Math.min(1, b[i])) * 32767, true);
    return new Blob([v.buffer], { type: 'audio/wav' });
  }

  // ----- microfone: fica aberto durante a conversa; fora da vez da pessoa a faixa é desligada (só chega silêncio) -----
  const COLETOR = "class C extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(1024);this.n=0}process(e){const c=e[0]&&e[0][0];if(c)for(let i=0;i<c.length;i++){this.b[this.n++]=c[i];if(this.n===1024){this.port.postMessage(this.b.slice());this.n=0}}return true}}registerProcessor('ml-coletor',C)";
  async function abrirMic(aoBloco, aoPerder, t) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    const faixa = stream.getAudioTracks()[0];
    let ctx = null, no = null, vivo = true, urlModulo = null;
    const fechar = () => {
      if (!vivo) return;
      vivo = false;
      t.signal.removeEventListener('abort', fechar);
      if (urlModulo) { URL.revokeObjectURL(urlModulo); urlModulo = null; }
      if (faixa) { faixa.enabled = false; faixa.onended = null; }
      stream.getTracks().forEach((t) => t.stop());
      if (no) { if (no.port) no.port.onmessage = null; no.onaudioprocess = null; try { no.disconnect(); } catch (_) {} no = null; }
      if (ctx) { ctx.close().catch(() => {}); ctx = null; }
    };
    if (t.signal.aborted) { fechar(); return null; }
    t.signal.addEventListener('abort', fechar, { once: true });
    const perder = () => { if (vivo) { fechar(); aoPerder(); } };
    if (faixa) { faixa.enabled = false; faixa.onended = perder; }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const ent = ctx.createMediaStreamSource(stream), mudo = ctx.createGain(); mudo.gain.value = 0;
      const taxa = ctx.sampleRate;
      if (ctx.audioWorklet) {
        urlModulo = URL.createObjectURL(new Blob([COLETOR], { type: 'text/javascript' }));
        try {
          const r = await aguardar(t.signal, 1500, () => ctx.audioWorklet.addModule(urlModulo), 'Coletor demorou para abrir.');
          if (r === CORTE) return null;
          no = new AudioWorkletNode(ctx, 'ml-coletor', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
          no.port.onmessage = (e) => { if (vivo) aoBloco(e.data, taxa); };
        } catch (_) { no = null; }
        finally { if (urlModulo) { URL.revokeObjectURL(urlModulo); urlModulo = null; } }
      }
      if (!vivo) return null;
      if (!no) { no = ctx.createScriptProcessor(1024, 1, 1); no.onaudioprocess = (e) => { if (vivo) aoBloco(new Float32Array(e.inputBuffer.getChannelData(0)), taxa); }; }
      ent.connect(no); no.connect(mudo); mudo.connect(ctx.destination);
      if (ctx.state === 'suspended') await aguardar(t.signal, 1500, () => ctx.resume().catch(() => {}));
      if (!vivo) return null;
      if (faixa && faixa.readyState === 'ended') { perder(); return null; }
      t.signal.removeEventListener('abort', fechar);
      return { fechar, liga: (on) => { if (faixa) faixa.enabled = on; }, acorda: () => { if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); } };
    } catch (e) { fechar(); throw e; }
  }
  function motivoMic(e) {
    const n = (e && e.name) || '';
    if (/NotAllowed|Permission|Security/i.test(n)) return 'O microfone está bloqueado. Libere no cadeado da barra de endereço e toque em Tentar de novo.';
    if (/NotFound|DevicesNotFound|Overconstrained/i.test(n)) return 'Não achei nenhum microfone. Conecte um e toque em Tentar de novo.';
    if (/NotReadable|TrackStart|Abort/i.test(n)) return 'Outro programa está usando o microfone. Feche-o e toque em Tentar de novo.';
    return 'Não consegui usar o microfone' + (e && e.message ? ': ' + String(e.message).slice(0, 120) : '.');
  }

  // motivo para não ter voz ao vivo aqui ('' = pode)
  function semVoz() {
    if (M.remoto) return 'A conversa por voz funciona no MyLoot aberto no computador.';
    if (!window.isSecureContext) return 'A conversa por voz precisa de um endereço seguro. Abra o MyLoot pelo atalho deste computador.';
    if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && (window.AudioContext || window.webkitAudioContext)) || !M.transcrever) return 'Este navegador não deixa usar o microfone aqui. Abra o MyLoot no Chrome ou no Edge.';
    return '';
  }

  const ROTULO = {
    aviso: 'Antes de começar', preparando: 'Preparando…', ouvindo: 'Ouvindo', entendendo: 'Entendendo…', pensando: 'Pensando…',
    falando: 'Falando', decisao: 'A IA precisa de você', mudo: 'Microfone desligado', erro: 'Não deu para continuar',
  };
  const CORTE = Symbol('corte');
  let atual = null;

  M.vozVivo = (opts) => {
    opts = opts || {};
    const naoPode = semVoz();
    if (naoPode) { M.toast('⚠️ ' + naoPode); return null; }
    if (atual) { atual.focar(); return atual.api; }
    if (M.vozGravadorOcupado?.()) { M.toast('🎙️ Termine a gravação atual para iniciar a conversa por voz.'); return null; }

    const abridor = document.activeElement, pagina = M.ui && M.ui.page;
    let vivo = true, estado = '', mudo = false, voz = null, mic = null, solta = null, falhas = 0, oculto = 0, ocultoDesde = 0, ultimoNivel = 0;
    let turno = null;      // { corte: Promise, cortar() } da fala em andamento
    let pendente = null;   // resposta da IA ainda não terminada (de uma vez interrompida)
    let antes = [], antesN = 0, gravado = [], taxaMic = 48000;
    const det = detector();
    const fimP = new Promise((ok) => { solta = ok; });

    const el = document.createElement('div');
    el.className = 'vv'; el.dataset.estado = '';
    el.innerHTML = `<section class="vv-cx" role="dialog" aria-modal="true" aria-labelledby="vvTit" tabindex="-1">
      <header class="vv-h"><div><h2 id="vvTit">Conversa por voz</h2><small class="vv-sub" hidden></small></div>
        <button type="button" class="icon-btn vv-x" title="Encerrar (Esc)" aria-label="Encerrar conversa por voz">${M.uiIc('fechar', '✕')}</button></header>
      <div class="vv-corpo">
        <div class="vv-orbe" aria-hidden="true"><i class="vv-anel"></i><span class="vv-ic">${M.uiIc('voz', '🎙️', { size: 34 })}</span><span class="vv-pontos"><b></b><b></b><b></b></span><span class="vv-ondas"><b></b><b></b><b></b><b></b><b></b></span></div>
        <div class="vv-st" role="status" aria-live="polite" aria-atomic="true"><b class="vv-rot"></b><span class="vv-dica"></span></div>
        <div class="vv-barra" role="progressbar" aria-label="Baixando o motor de voz" aria-valuemin="0" aria-valuemax="100" hidden><i></i></div>
        <div class="vv-falas" hidden><p class="vv-eu" hidden><small>Você</small><span></span></p><p class="vv-ia" hidden><small>IA</small><span></span></p></div>
        <p class="vv-aviso" hidden></p>
      </div>
      <footer class="vv-f">
        <button type="button" class="btn vv-ir" hidden></button>
        <button type="button" class="btn ghost vv-mudo" aria-pressed="false">${M.uiIc('voz', '🎙️', { size: 18 })}<span>Mudo</span></button>
        <button type="button" class="btn ghost vv-int">${M.uiIc('pause', '⏸', { size: 18 })}<span>Interromper</span></button>
        <button type="button" class="btn danger vv-fim">${M.uiIc('fechar', '✕', { size: 18 })}<span>Encerrar</span></button>
      </footer>
      <small class="vv-priv">${M.uiIc('cadeado', '🔒', { size: 16 })} <span>O áudio não sai do seu computador.</span></small>
    </section>`;
    const q = (s) => el.querySelector(s);
    const cx = q('.vv-cx'), bIr = q('.vv-ir'), bMudo = q('.vv-mudo'), bInt = q('.vv-int'), bFim = q('.vv-fim');
    if (opts.titulo) { q('.vv-sub').textContent = opts.titulo; q('.vv-sub').hidden = false; }

    // ----- tela -----
    const PARAVEL = { entendendo: 1, pensando: 1, falando: 1 };
    function pinta(novo, dica) {
      if (!vivo) return;
      estado = novo;
      el.dataset.estado = novo;
      const compacto = novo === 'decisao';
      if (compacto !== el.classList.contains('compacto')) {
        el.classList.toggle('compacto', compacto);
        cx.setAttribute('aria-modal', String(!compacto));
        if (compacto) { if (el.contains(document.activeElement)) document.activeElement.blur(); } // libera a tela para a pessoa decidir
        else focar();
      }
      const r = q('.vv-rot'), d = q('.vv-dica');
      if (r.textContent !== ROTULO[novo]) r.textContent = ROTULO[novo];
      if (d.textContent !== (dica || '')) d.textContent = dica || '';
      const comeco = novo === 'aviso' || novo === 'preparando' || novo === 'erro';
      bMudo.hidden = comeco || compacto; bInt.hidden = comeco || compacto;
      const tinhaFoco = document.activeElement === bInt;
      bInt.disabled = !PARAVEL[novo];
      if (tinhaFoco && bInt.disabled) bFim.focus({ preventScroll: true }); // botão desligado perde o foco: segura dentro do painel
      const temIr = novo === 'aviso' || novo === 'erro';
      if (!temIr && document.activeElement === bIr) bFim.focus({ preventScroll: true });
      bIr.hidden = !temIr;
      if (temIr) bIr.textContent = novo === 'aviso' ? 'Começar' : 'Tentar de novo';
      if (novo !== 'preparando') q('.vv-barra').hidden = true;
      if (novo !== 'ouvindo') nivel(0);
    }
    const aviso = (t) => { const p = q('.vv-aviso'); if (p.textContent !== (t || '')) p.textContent = t || ''; p.hidden = !t; };
    function mostra(quem, t) {
      const p = q(quem === 'eu' ? '.vv-eu' : '.vv-ia');
      p.querySelector('span').textContent = t || ''; p.hidden = !t;
      const f = q('.vv-falas'); f.hidden = q('.vv-eu').hidden && q('.vv-ia').hidden;
      f.scrollTop = 0;
    }
    function nivel(n) { el.style.setProperty('--n', n.toFixed(2)); }
    const focaveis = () => [...cx.querySelectorAll('button')].filter((b) => !b.disabled && !b.hidden && b.offsetParent !== null);
    function focar() { if (!vivo || el.classList.contains('compacto')) return; if (!cx.contains(document.activeElement)) (bIr.hidden ? cx : bIr).focus({ preventScroll: true }); }

    // ----- vez de ouvir -----
    let semEcoAte = 0, rearme = 0;
    const ouvindo = () => vivo && estado === 'ouvindo' && !mudo && !!mic && performance.now() >= semEcoAte;
    function micLiga(on) { if (mic) mic.liga(!!on); }
    function limpaAudio() { antes = []; antesN = 0; gravado = []; det.zera(); }
    function ouvir(dica) {
      if (!vivo) return;
      limpaAudio();
      if (mudo) { micLiga(false); pinta('mudo', dica || 'Toque em “Ligar microfone” para falar.'); return; }
      clearTimeout(rearme);
      const eco = semEcoAte - performance.now();
      micLiga(eco <= 0);
      if (eco > 0) rearme = setTimeout(() => {
        if (vivo && estado === 'ouvindo' && !mudo) micLiga(true);
      }, eco);
      pinta('ouvindo', dica || 'Pode falar. Eu percebo quando você terminar.');
    }
    function aoBloco(pcm, taxa) {
      if (!ouvindo()) return;
      taxaMic = taxa;
      let s = 0; for (let i = 0; i < pcm.length; i++) s += pcm[i] * pcm[i];
      const rms = Math.sqrt(s / pcm.length), ms = pcm.length / taxa * 1000, antesFalando = det.falando;
      const agora = performance.now();
      if (agora - ultimoNivel > 60) { ultimoNivel = agora; nivel(Math.min(1, rms / Math.max(0.06, det.ligaEm * 2.5))); }
      if (antesFalando) gravado.push(pcm);
      else { antes.push(pcm); antesN += pcm.length; while (antesN - antes[0].length > taxa * cfg.antesMs / 1000) antesN -= antes.shift().length; }
      const r = det.bloco(rms, ms);
      if (r === 'inicio') { gravado = antes; antes = []; antesN = 0; aviso(''); pinta('ouvindo', 'Estou ouvindo você…'); }
      else if (r === 'curto' || r === 'continuo') { limpaAudio(); pinta('ouvindo', r === 'continuo' ? 'Tem um barulho constante aí. Pode falar por cima dele.' : 'Pode falar. Eu percebo quando você terminar.'); }
      else if (r === 'fim' || r === 'limite') {
        const ms0 = det.vozMs;
        if (r === 'fim') { // do silêncio final fica só um pedaço
          let sobra = (cfg.silencioMs - 300) / 1000 * taxa;
          while (gravado.length > 1 && sobra >= gravado[gravado.length - 1].length) sobra -= gravado.pop().length;
        }
        const blob = wav(gravado, taxa);
        limpaAudio();
        umaVez(blob, ms0, r === 'limite');
      }
    }

    // ----- uma volta da conversa: entender, perguntar à IA, ler a resposta -----
    const novoTurno = () => (turno = new AbortController());
    const naConversa = () => {
      try { return !opts.conversaAtiva || opts.conversaAtiva(); } catch (_) { return false; }
    };
    const parou = (t, r) => !vivo || t.signal.aborted || turno !== t || r === CORTE || !naConversa();
    const decidir = () => { try { return !!(opts.precisaDecisao && opts.precisaDecisao()); } catch (_) { return false; } };

    async function umaVez(blob, ms, cortouNoLimite) {
      const t = novoTurno();
      micLiga(false);
      mostra('ia', '');
      pinta('entendendo', cortouNoLimite ? 'Passou de 1 minuto: estou usando o que ouvi até aqui.' : 'Passando a sua fala para texto.');
      let txt;
      try {
        txt = await aguardar(t.signal, cfg.esperaMotorMs, () => M.transcrever(blob, (d) => { if (!parou(t)) progresso(d); }), 'O motor de voz demorou para responder.');
      }
      catch (e) {
        if (parou(t)) return;
        if (++falhas >= cfg.falhasMax) return erro('Não consegui entender o áudio ' + falhas + ' vezes seguidas. ' + curto(e));
        aviso('Não consegui passar a fala para texto. ' + curto(e));
        return ouvir('Pode repetir?');
      }
      if (parou(t, txt)) return;
      falhas = 0;
      txt = String(txt || '').replace(/\s+/g, ' ').trim();
      if (alucinou(txt, ms)) { aviso(''); return ouvir('Não entendi. Pode repetir?'); }
      mostra('eu', txt); aviso('');
      pinta('pensando', 'Esperando a resposta da IA.');
      // Uma resposta interrompida ainda pode estar terminando na tela dona.
      if (pendente) {
        try { await aguardar(t.signal, 8000, () => pendente, 'A resposta anterior ainda está em andamento.'); }
        catch (e) { if (!parou(t)) erro(e.message); return; }
        if (parou(t)) return;
      }
      let resp = '', falhou = null, pronto = false, falaDecisao = null;
      const p = Promise.resolve().then(() => !parou(t) && opts.aoFalar ? opts.aoFalar(txt, t.signal) : '');
      const meu = p.then((r) => { resp = r; }, (e) => { falhou = e || new Error('erro'); })
        .then(() => { pronto = true; if (pendente === meu) pendente = null; });
      pendente = meu;
      let limite = Date.now() + cfg.esperaRespostaMs;
      while (!parou(t)) {
        if (decidir()) {
          if (!falaDecisao) {
            soltarMic();
            falaDecisao = new AbortController();
            pinta('decisao', 'Decida na tela para a conversa continuar.');
            dizer(t, 'A IA precisa da sua decisão na tela.', falaDecisao.signal);
          }
        } else {
          if (falaDecisao) {
            falaDecisao.abort(); falaDecisao = null;
            limite = Date.now() + cfg.esperaRespostaMs;
            pinta('pensando', 'Esperando a resposta da IA.');
          }
          if (pronto) break;
          if (Date.now() >= limite) return erro('A IA demorou para responder. Veja a conversa na tela.');
        }
        await pausa(t, 200);
      }
      if (parou(t)) return;
      if (falhou) {
        const m = curto(falhou) || 'Tente de novo.';
        aviso('A IA não respondeu. ' + m);
        pinta('falando', 'Esc ou Interromper para voltar a falar.');
        await dizer(t, 'Não deu certo. ' + limpar(m));
        if (!parou(t)) await volta(t);
        return;
      }
      const limpo = limpar(resp);
      if (!limpo) { aviso('A IA terminou sem texto para ler. Veja na conversa.'); return volta(t); }
      mostra('ia', limpo);
      if (!voz) { // sem voz em português: mostra o texto e segue ouvindo
        aviso('Este computador não tem voz em português. A resposta está escrita aqui e na conversa.');
        q('.vv-ia').setAttribute('aria-live', 'polite');
        return volta(t, 'Leia a resposta e fale quando quiser.');
      }
      pinta('falando', 'Esc ou Interromper para voltar a falar.');
      const leu = await dizer(t, limpo);
      if (parou(t)) return;
      if (!leu) aviso('A voz do sistema falhou. A resposta está escrita aqui e na conversa.');
      await volta(t);
    }
    async function volta(t, dica) {
      await pausa(t, cfg.ecoMs);
      if (parou(t)) return;
      if (!mudo && !mic && !await pegarMic(t)) return;
      if (!parou(t)) ouvir(dica);
    }
    const curto = (e) => { const m = String((e && e.message) || e || '').replace(/\s+/g, ' ').trim(); return m.length > 160 ? m.slice(0, 157) + '…' : m; };

    // Um cancelamento limpa a frase que realmente pertence a este turno.
    async function dizer(t, texto, sinalAviso = t.signal) {
      const s = fala(); if (!voz || !s) return false;
      const sinal = sinalAviso === t.signal ? t.signal : AbortSignal.any([t.signal, sinalAviso]);
      await aguardar(sinal, 60);
      for (const f of frases(texto)) {
        if (parou(t) || sinal.aborted) return false;
        const fim = await new Promise((res) => {
          const u = new SpeechSynthesisUtterance(f);
          u.voice = voz; u.lang = voz.lang || 'pt-BR'; u.rate = 1.05;
          const corta = () => termina('cortou', true);
          const tempo = setTimeout(() => termina('erro', true), 6000 + f.length * 160);
          function termina(resultado, cancela) {
            clearTimeout(tempo);
            sinal.removeEventListener('abort', corta);
            u.onend = u.onerror = null;
            if (M.vozVivo._u === u) {
              M.vozVivo._u = null;
              if (cancela) calar();
            }
            res(resultado);
          }
          u.onend = () => termina('ok');
          u.onerror = () => termina('erro', true);
          sinal.addEventListener('abort', corta, { once: true });
          M.vozVivo._u = u;
          try { if (s.paused) s.resume(); s.speak(u); } catch (_) { termina('erro', true); }
        });
        if (fim !== 'ok') return false;
      }
      return true;
    }

    function interromper() {
      if (!vivo || !PARAVEL[estado]) return;
      const era = estado, t = turno;
      turno = null; if (t) t.abort();
      if (era === 'falando') semEcoAte = performance.now() + cfg.ecoMs;
      aviso('');
      if (era === 'pensando' && opts.aoInterromper) { try { Promise.resolve(opts.aoInterromper()).catch(() => {}); } catch (_) {} }
      ouvir(era === 'falando' ? 'Pode falar.' : 'Interrompido. Pode falar.');
    }
    function mudar() {
      mudo = !mudo;
      bMudo.setAttribute('aria-pressed', String(mudo));
      bMudo.classList.toggle('on', mudo);
      bMudo.querySelector('span:last-child').textContent = mudo ? 'Ligar microfone' : 'Mudo';
      if (estado === 'ouvindo' || estado === 'mudo') {
        if (!mudo && !mic) retomar();
        else ouvir();
      }
    }
    // erro que só a pessoa resolve: solta o microfone e espera o "Tentar de novo"
    function erro(m) {
      const t = turno; turno = null; if (t) t.abort();
      soltarMic();
      limpaAudio(); aviso('');
      pinta('erro', m); focar();
    }

    // ----- começo -----
    let baixado = 0;
    function progresso(d) {
      if (!vivo || !d || d.tipo !== 'baixando') return;
      if (d.total && d.total < 5e6) return; // ainda nos arquivos pequenos: a conta pularia de 100% para 0%
      const pc = (baixado = Math.max(baixado, Math.round((d.fracao || 0) * 100))), b = q('.vv-barra');
      if (estado !== 'preparando' && estado !== 'entendendo') return;
      b.hidden = false; b.setAttribute('aria-valuenow', pc); b.firstElementChild.style.width = pc + '%';
      const dz = 'Baixando o motor de voz… ' + Math.floor(pc / 10) * 10 + '%'; // de 10 em 10 para o leitor de tela não repetir demais
      if (q('.vv-dica').textContent !== dz) q('.vv-dica').textContent = dz;
    }
    async function comecar(baixar) {
      const t = novoTurno();
      aviso(''); falhas = 0; baixado = 0;
      pinta('preparando', baixar ? 'Baixando o motor de voz (só na primeira vez)…' : 'Abrindo o microfone…');
      if (baixar && M.vozPreparar) {
        try { const r = await aguardar(t.signal, cfg.esperaMotorMs, () => M.vozPreparar((d) => { if (!parou(t)) progresso(d); }), 'O motor de voz demorou para baixar.'); if (parou(t, r)) return; }
        catch (e) { if (parou(t)) return; precisaBaixar = true; return erro('Não consegui baixar o motor de voz. Confira a internet e tente de novo. ' + curto(e)); }
        precisaBaixar = false;
        pinta('preparando', 'Abrindo o microfone…');
      } else if (M.vozPreparar) Promise.resolve(M.vozPreparar()).catch(() => {}); // já baixado: carrega enquanto a pessoa fala
      if (!await pegarMic(t) || parou(t)) return;
      voz = await acharVoz(t);
      if (parou(t)) return;
      if (!voz) aviso('Este computador não tem voz em português: a resposta aparece escrita.');
      else if (!voz.localService) aviso('A voz deste navegador é online: o texto da resposta passa pelo serviço dele. O seu áudio, não.');
      det.recalibra();
      ouvir();
    }
    function soltarMic() { clearTimeout(rearme); if (mic) { mic.fechar(); mic = null; } }
    async function pegarMic(t) {
      try {
        const m = await aguardar(t.signal, cfg.esperaMicMs, () => abrirMic(aoBloco, () => {
          if (vivo && naConversa()) erro('O microfone foi desconectado. Ligue de novo e toque em Tentar de novo.');
        }, t), 'O microfone demorou para abrir.');
        if (parou(t, m)) { if (m && m !== CORTE) m.fechar(); return false; }
        if (!m) return false;
        mic = m; det.recalibra();
        return true;
      } catch (e) { if (!parou(t)) erro(motivoMic(e)); return false; }
    }
    async function retomar() {
      const t = novoTurno();
      pinta('preparando', 'Abrindo o microfone…');
      if (await pegarMic(t) && !parou(t)) ouvir();
    }
    let precisaBaixar = false;
    bIr.onclick = () => { if (estado === 'aviso') comecar(true); else if (estado === 'erro') comecar(precisaBaixar); };
    bMudo.onclick = mudar; bInt.onclick = interromper;
    bFim.onclick = () => fechar('pessoa'); q('.vv-x').onclick = () => fechar('pessoa');

    // ----- teclado, foco, troca de tela e janela escondida -----
    const compacto = () => el.classList.contains('compacto');
    const tecla = (e) => {
      if (compacto() && !el.contains(e.target)) return; // a pessoa está decidindo na tela: o teclado é dela
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (e.repeat) return; if (PARAVEL[estado]) interromper(); else fechar('pessoa'); return; }
      if (e.key === 'Tab' && !compacto()) {
        const L = focaveis(), i = L.indexOf(document.activeElement);
        if (!L.length) { e.preventDefault(); cx.focus(); }
        else if (e.shiftKey ? i <= 0 : i < 0 || i === L.length - 1) { e.preventDefault(); L[e.shiftKey ? L.length - 1 : 0].focus(); }
      }
      e.stopPropagation(); // atalhos de uma letra do app não valem aqui dentro
    };
    const foco = (e) => { if (!compacto() && !el.contains(e.target)) focar(); };
    const some = () => {
      clearTimeout(oculto);
      if (document.hidden) { ocultoDesde = Date.now(); oculto = setTimeout(() => fechar('oculto'), cfg.ocultoMs); }
      else { if (ocultoDesde && Date.now() - ocultoDesde >= cfg.ocultoMs) return fechar('oculto'); ocultoDesde = 0; if (mic) mic.acorda(); }
    };
    const sai = () => fechar('tela');
    const vigia = setInterval(() => { if (!el.isConnected || (M.ui && M.ui.page !== pagina) || !naConversa()) fechar('tela'); }, 200);
    addEventListener('keydown', tecla, true);
    document.addEventListener('focusin', foco, true);
    document.addEventListener('visibilitychange', some);
    addEventListener('pagehide', sai);

    function fechar(motivo) {
      if (!vivo) return;
      vivo = false; atual = null;
      clearInterval(vigia); clearTimeout(oculto);
      removeEventListener('keydown', tecla, true); removeEventListener('pagehide', sai);
      document.removeEventListener('focusin', foco, true); document.removeEventListener('visibilitychange', some);
      soltarMic();
      limpaAudio();
      const t = turno; turno = null; if (t) t.abort();
      el.remove();
      if (abridor && abridor.isConnected && abridor.focus) abridor.focus({ preventScroll: true });
      solta(CORTE);
      if (opts.aoFechar) { try { Promise.resolve(opts.aoFechar(motivo || 'tela')).catch(() => {}); } catch (_) {} }
      if (motivo === 'oculto') M.toast('🎙️ Conversa por voz encerrada: a janela ficou escondida por 5 minutos.');
    }

    const api = { fechar: () => fechar('tela'), get estado() { return vivo ? estado : 'fechado'; }, get ativo() { return vivo; }, fim: fimP.then(() => {}) };
    atual = { api, focar };
    if (M.ditarParar) M.ditarParar(true);
    if (document.hidden) some();
    document.body.classList.remove('menu');
    document.body.appendChild(el);
    pinta('preparando', 'Conferindo o motor de voz…'); focar();
    (async () => {
      const t = novoTurno();
      const pronto = M.vozMotorPronto ? await aguardar(t.signal, 2000, () => M.vozMotorPronto()).catch(() => false) : true;
      if (!vivo) return;
      if (pronto) return comecar(false);
      precisaBaixar = true;
      pinta('aviso', 'Na primeira vez o MyLoot baixa o motor de voz (uns 80 MB). Depois ele fica guardado. O áudio da sua fala é entendido aqui mesmo e não sai do computador.');
      focar(); bIr.focus({ preventScroll: true });
    })();
    return api;
  };
  M.vozVivo.ativo = () => !!atual;
  M.vozVivo.fechar = () => { if (atual) atual.api.fechar(); };
  M.vozVivo.motivo = semVoz;                  // '' = pode usar; senão, o porquê
  M.vozVivo.pode = () => !semVoz();
  Object.assign(M.vozVivo, { cfg, limpar, frases, alucinou, detector, escolheVoz });
})();
