// Voz ao vivo: conversa por voz com a IA. Ouve, percebe o silêncio, transcreve no próprio navegador (M.transcrever),
// manda o texto para a tela dona (aoFalar), lê a resposta com a voz do sistema e volta a ouvir.
// M.vozVivo({ titulo, aoFalar(texto, sinal, aoParte(textoAteAqui)), aoInterromper(), aoFechar(motivo, tinhaFoco), precisaDecisao(), conversaAtiva(), abrirConversa() }) → { fechar(), estado, ativo, fim }
// Carregar depois de voz.js.
(function () {
  const cfg = {
    silencioMs: 800,       // silêncio que encerra a fala
    minimoMs: 300,         // menos voz que isto é ruído
    limiteMs: 60000,       // uma fala só
    calibraMs: 500,
    antesMs: 700,          // áudio guardado de antes do começo da fala
    ecoMs: 300,            // espera depois da fala da IA antes de voltar a ouvir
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
    aviso: 'Primeira vez', preparando: 'Preparando…', ouvindo: 'Ouvindo', entendendo: 'Entendendo…', pensando: 'Pensando…',
    falando: 'Falando', decisao: 'Preciso de você', mudo: 'Microfone desligado', erro: 'Não deu certo',
  };
  const CORTE = Symbol('corte');
  let atual = null;

  // ----- como a fala é entendida: neste computador (padrão), pelo reconhecimento do navegador ou pela chave da OpenAI da pessoa -----
  const LSM = 'ml.voz.modo', LSP = 'ml.voz.pos';
  const guarda = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };
  const le = (k) => { try { return localStorage.getItem(k) || ''; } catch (_) { return ''; } };
  const Reconhece = () => window.SpeechRecognition || window.webkitSpeechRecognition;
  const modoSalvo = () => { const m = le(LSM); return m === 'nav' && Reconhece() ? 'nav' : m === 'openai' ? 'openai' : 'local'; };
  const PRIV = { local: 'O áudio não sai do seu computador.', nav: 'O áudio passa pelo serviço de voz do navegador.', openai: 'O áudio e a resposta passam pela OpenAI.' };
  async function vozAPI(rota, corpo, tipo, sinal) {
    const r = await fetch('/api/voz/' + rota, { method: 'POST', headers: { 'X-MyLoot': '1', 'Content-Type': tipo }, body: corpo, signal: sinal });
    if (!r.ok) { let m = ''; try { m = (await r.json()).erro; } catch (_) {} throw new Error(m || 'A OpenAI não respondeu.'); }
    return r;
  }

  // até onde o texto que está chegando já tem frases inteiras (nunca no meio de um bloco de código)
  function ateFrase(t, ini) {
    const resto = t.slice(ini); let fim = 0;
    for (const m of resto.matchAll(/[.!?…]+["”')\]]*(?=\s)|\n/g)) {
      const p = m.index + m[0].length;
      if (/\d\.$/.test(resto.slice(0, p))) continue; // "1." de lista
      if ((t.slice(0, ini + p).match(/```|~~~/g) || []).length % 2) continue;
      fim = p;
    }
    return ini + fim;
  }

  M.vozVivo = (opts) => {
    opts = opts || {};
    const naoPode = semVoz();
    if (naoPode) { M.toast('⚠️ ' + naoPode); return null; }
    if (atual) { atual.focar(); return atual.api; }
    if (M.vozGravadorOcupado?.()) { M.toast('🎙️ Termine a gravação atual para iniciar a conversa por voz.'); return null; }

    let vivo = true, estado = '', mudo = false, voz = null, mic = null, solta = null, falhas = 0, ultimoNivel = 0, modo = modoSalvo();
    let turno = null;      // corte da fala em andamento
    let pendente = null;   // resposta da IA ainda não terminada (de uma vez interrompida)
    let antes = [], antesN = 0, gravado = [], taxaMic = 48000;
    const det = detector();
    const fimP = new Promise((ok) => { solta = ok; });
    const ic = (n, e, s) => M.uiIc(n, e, { size: s || 18 });

    // ----- o controle: o mascote flutuante com os botões. Não trava a tela: dá para usar o MyLoot, navegar e trocar de janela -----
    const el = document.createElement('section');
    el.className = 'vv'; el.dataset.estado = ''; el.setAttribute('role', 'region'); el.setAttribute('aria-label', 'Conversa por voz');
    el.innerHTML = `<div class="vv-balao">
        <div class="vv-st" role="status" aria-live="polite" aria-atomic="true"><b class="vv-rot"></b><span class="vv-tempo" aria-hidden="true"></span><span class="vv-dica"></span></div>
        <div class="vv-barra" role="progressbar" aria-label="Baixando o motor de voz" aria-valuemin="0" aria-valuemax="100" hidden><i></i></div>
        <p class="vv-eu" hidden><small>Você</small><span></span></p><p class="vv-ia" hidden><small>IA</small><span></span></p>
        <p class="vv-aviso" hidden></p>
        <button type="button" class="btn sm vv-ir" hidden></button>
      </div>
      <div class="vv-menu" role="group" aria-label="Como entender a sua voz" hidden></div>
      <div class="vv-pe">
        <div class="vv-orbe" title="Arraste para mudar de lugar"><i class="vv-anel"></i><canvas class="vv-pet" width="168" height="168" aria-hidden="true"></canvas><span class="vv-ic" aria-hidden="true">${ic('voz', '🎙️', 34)}</span><span class="vv-pontos" aria-hidden="true"><b></b><b></b><b></b></span></div>
        <div class="vv-f">
          <button type="button" class="vv-b vv-mudo" aria-pressed="false" title="Desligar o microfone" aria-label="Desligar o microfone">${ic('voz', '🎙️')}</button>
          <button type="button" class="vv-b vv-int" title="Interromper" aria-label="Interromper">${ic('pause', '⏸')}</button>
          <button type="button" class="vv-b vv-ver" title="Abrir a conversa" aria-label="Abrir a conversa">${ic('conversa', '💬')}</button>
          <button type="button" class="vv-b vv-solta" title="Deixar por cima de tudo" aria-label="Deixar por cima de todas as janelas">${ic('abrir', '↗')}</button>
          <button type="button" class="vv-b vv-cfg" title="Como entender a voz" aria-label="Como entender a voz" aria-expanded="false">${ic('cfg', '⚙️')}</button>
          <button type="button" class="vv-b vv-fim" title="Encerrar" aria-label="Encerrar a conversa por voz">${ic('fechar', '✕')}</button>
        </div>
        <small class="vv-priv">${ic('cadeado', '🔒', 13)} <span></span></small>
      </div>`;
    const q = (s) => el.querySelector(s);
    const bIr = q('.vv-ir'), bMudo = q('.vv-mudo'), bInt = q('.vv-int'), bFim = q('.vv-fim'), bSolta = q('.vv-solta'), bCfg = q('.vv-cfg'), bVer = q('.vv-ver'), menu = q('.vv-menu');
    bVer.hidden = !opts.abrirConversa; bSolta.hidden = !window.documentPictureInPicture;

    // ----- o mascote -----
    const temPet = !!(M.pet && M.pet.ligado && M.pet.ligado());
    el.classList.toggle('sem-pet', !temPet);
    const POSE = { ouvindo: 'parado', entendendo: 'digita', pensando: 'pensa', falando: 'danca', decisao: 'aceno', mudo: 'dorme', erro: 'tonto', preparando: 'corre', aviso: 'aceno' };
    const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let pip = null, relogio = 0, desde = Date.now(), tique = 0;
    const janela = () => pip || window;
    function bate() {
      clearTimeout(relogio); if (!vivo) return;
      const w = janela(), escondido = !pip && document.hidden;
      if (temPet && !escondido) try { M.pet.figura(q('.vv-pet'), POSE[estado] || 'parado', calmo ? 1 : performance.now() / 1000); } catch (_) {}
      const s = Math.floor((Date.now() - desde) / 1000), txt = (estado === 'pensando' || estado === 'entendendo') && s > 1 ? s + ' s' : '';
      if (q('.vv-tempo').textContent !== txt) q('.vv-tempo').textContent = txt;
      relogio = w.setTimeout(bate, escondido || calmo ? 1000 : 90);
    }

    // ----- tela -----
    const PARAVEL = { entendendo: 1, pensando: 1, falando: 1 };
    function pinta(novo, dica) {
      if (!vivo) return;
      if (novo !== estado) desde = Date.now();
      estado = novo;
      el.dataset.estado = novo;
      const r = q('.vv-rot'), d = q('.vv-dica');
      if (r.textContent !== ROTULO[novo]) r.textContent = ROTULO[novo];
      if (d.textContent !== (dica || '')) d.textContent = dica || '';
      const comeco = novo === 'aviso' || novo === 'preparando' || novo === 'erro';
      bMudo.disabled = comeco || novo === 'decisao';
      bInt.disabled = !PARAVEL[novo];
      const ir = { aviso: 'Baixar e começar', erro: 'Tentar de novo', decisao: opts.abrirConversa ? 'Ver o pedido' : '' }[novo] || '';
      bIr.hidden = !ir; if (ir) bIr.textContent = ir;
      if (novo !== 'preparando') q('.vv-barra').hidden = true;
      if (novo !== 'ouvindo') nivel(0);
    }
    const aviso = (t) => { const p = q('.vv-aviso'); if (p.textContent !== (t || '')) p.textContent = t || ''; p.hidden = !t; };
    function mostra(quem, t) {
      const p = q(quem === 'eu' ? '.vv-eu' : '.vv-ia'), s = p.querySelector('span');
      s.textContent = t || ''; p.hidden = !t; p.scrollTop = p.scrollHeight;
    }
    function nivel(n) { el.style.setProperty('--n', n.toFixed(2)); }
    function focar() { if (vivo) (bIr.hidden ? bFim : bIr).focus({ preventScroll: true }); }
    const pintaPriv = () => { q('.vv-priv > span:last-child').textContent = PRIV[modo]; };

    // ----- escolha de como entender a voz -----
    async function pintaMenu() {
      let chave = false; try { chave = !!(await M.api('/api/ai/status')).temOpenai; } catch (_) {}
      if (!vivo) return;
      const L = [['local', '🔒', 'Neste computador', 'Grátis e privado'], ['nav', '⚡', 'Rápido, do navegador', Reconhece() ? 'Grátis. O áudio passa pelo serviço do navegador' : 'Este navegador não tem'], ['openai', '✨', 'Minha chave da OpenAI', chave ? 'Voz natural. Cobrado na sua conta da OpenAI' : 'Coloque a chave em Configurações → IA']];
      menu.replaceChildren(...L.map(([k, em, t, d]) => {
        const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-pressed', String(modo === k));
        b.disabled = (k === 'nav' && !Reconhece()) || (k === 'openai' && !chave);
        b.innerHTML = `<span aria-hidden="true">${em}</span><span><b>${t}</b><small>${d}</small></span>`;
        b.onclick = () => { abreMenu(false); troca(k); };
        return b;
      }));
    }
    function abreMenu(on) { menu.hidden = !on; bCfg.setAttribute('aria-expanded', String(on)); if (on) pintaMenu(); }
    function troca(k) {
      if (k === modo) return;
      pararNav(); modo = k; guarda(LSM, k); pintaPriv(); aviso('');
      if (k === 'local' || estado === 'aviso' || estado === 'erro') { const t = turno; turno = null; if (t) t.abort(); soltarMic(); iniciar(); }
      else if (estado === 'ouvindo') ouvir();
    }

    // ----- reconhecimento do navegador: escuta junto com o detector e entrega o texto no fim da fala -----
    let nav = null;
    function ligarNav() {
      pararNav(); if (modo !== 'nav' || !Reconhece()) return;
      const R = new (Reconhece())(), eu = { r: R, final: '', parcial: '', fim: null, vivo: true, erro: '' };
      let solto; eu.fim = new Promise((ok) => { solto = ok; });
      R.lang = 'pt-BR'; R.continuous = true; R.interimResults = true;
      R.onresult = (e) => {
        if (nav !== eu && !eu.esperando) return;
        eu.final = ''; eu.parcial = '';
        for (const x of e.results) { if (x.isFinal) eu.final += x[0].transcript + ' '; else eu.parcial += x[0].transcript; }
        mostra('eu', (eu.final + eu.parcial).trim());
        if (eu.esperando && eu.final && !eu.parcial) solto();
      };
      R.onerror = (e) => { eu.erro = e.error; if (/not-allowed|service-not-allowed|network|language/.test(e.error)) { modo = 'local'; guarda(LSM, 'local'); pintaPriv(); aviso('A voz rápida do navegador não está disponível agora. Voltei para o modo deste computador.'); if (M.vozPreparar) Promise.resolve(M.vozPreparar()).catch(() => {}); } };
      R.onend = () => { eu.vivo = false; solto(); if (nav === eu && vivo && estado === 'ouvindo' && !mudo && modo === 'nav') setTimeout(() => { if (nav === eu && vivo && estado === 'ouvindo' && !det.falando) ligarNav(); }, 250); };
      nav = eu; try { R.start(); } catch (_) { nav = null; }
    }
    function pararNav() { const n = nav; nav = null; if (n) try { n.r.abort(); } catch (_) {} }
    async function textoNav(t) {
      const n = nav; nav = null; if (!n) return '';
      n.esperando = true; try { n.r.stop(); } catch (_) {}
      await aguardar(t.signal, 1800, () => n.fim);
      try { n.r.abort(); } catch (_) {}
      return (n.final + ' ' + n.parcial).trim();
    }
    async function entender(blob, t) {
      if (modo === 'nav') {
        const txt = await textoNav(t);
        if (txt || parou(t)) return txt;
        if (!(M.vozMotorPronto && await M.vozMotorPronto().catch(() => false))) return '';
      } else if (modo === 'openai') return (await (await vozAPI('ouvir', blob, 'audio/wav', AbortSignal.any([t.signal, AbortSignal.timeout(30000)]))).json()).texto;
      return M.transcrever(blob, (d) => { if (!parou(t)) progresso(d); });
    }

    // ----- vez de ouvir -----
    let semEcoAte = 0, rearme = 0;
    const ouvindo = () => vivo && estado === 'ouvindo' && !mudo && !!mic && performance.now() >= semEcoAte;
    function micLiga(on) { if (mic) mic.liga(!!on); }
    function limpaAudio() { antes = []; antesN = 0; gravado = []; det.zera(); }
    function ouvir(dica) {
      if (!vivo) return;
      limpaAudio(); pararNav();
      if (mudo) { micLiga(false); pinta('mudo', dica || 'Ligue o microfone para falar.'); return; }
      clearTimeout(rearme);
      const eco = semEcoAte - performance.now();
      micLiga(eco <= 0);
      const liga = () => { if (vivo && estado === 'ouvindo' && !mudo) { micLiga(true); ligarNav(); } };
      pinta('ouvindo', dica || 'Pode falar.');
      if (eco > 0) rearme = setTimeout(liga, eco); else liga();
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
      if (r === 'inicio') { gravado = antes; antes = []; antesN = 0; aviso(''); mostra('ia', ''); pinta('ouvindo', 'Estou ouvindo você…'); }
      else if (r === 'curto' || r === 'continuo') { limpaAudio(); pinta('ouvindo', r === 'continuo' ? 'Tem um barulho aí. Pode falar por cima dele.' : 'Pode falar.'); }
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

    // ----- uma volta da conversa: entender, perguntar à IA, ler a resposta enquanto ela chega -----
    const novoTurno = () => (turno = new AbortController());
    const naConversa = () => {
      try { return !opts.conversaAtiva || opts.conversaAtiva(); } catch (_) { return false; }
    };
    const parou = (t, r) => !vivo || t.signal.aborted || turno !== t || r === CORTE || !naConversa();
    const decidir = () => { try { return !!(opts.precisaDecisao && opts.precisaDecisao()); } catch (_) { return false; } };
    let rodando = false;

    async function umaVez(blob, ms, cortouNoLimite) {
      const t = novoTurno(), comNav = modo === 'nav';
      micLiga(false);
      mostra('ia', '');
      pinta('entendendo', cortouNoLimite ? 'Passou de 1 minuto: usei o que ouvi até aqui.' : '');
      let txt;
      try { txt = await aguardar(t.signal, cfg.esperaMotorMs, () => entender(blob, t), 'O motor de voz demorou para responder.'); }
      catch (e) {
        if (parou(t)) return;
        if (++falhas >= cfg.falhasMax) return erro('Não consegui entender o áudio ' + falhas + ' vezes seguidas. ' + curto(e));
        aviso('Não consegui passar a fala para texto. ' + curto(e));
        return ouvir('Pode repetir?');
      }
      if (parou(t, txt)) return;
      falhas = 0;
      txt = String(txt || '').replace(/\s+/g, ' ').trim();
      if (!txt || (!comNav && alucinou(txt, ms))) { aviso(''); return ouvir('Não entendi. Pode repetir?'); }
      mostra('eu', txt); aviso('');
      pinta('pensando', '');
      // Uma resposta interrompida ainda pode estar terminando na tela dona.
      if (pendente) {
        try { await aguardar(t.signal, 8000, () => pendente, 'A resposta anterior ainda está em andamento.'); }
        catch (e) { if (!parou(t)) erro(e.message); return; }
        if (parou(t)) return;
      }
      let resp = '', falhou = null, pronto = false, falaDecisao = null, lido = 0, bruto = '';
      const locutor = criaLocutor(t);
      // o que já chegou inteiro vai para a fila da fala: a resposta começa a ser ouvida antes de terminar
      const parte = (tudo) => {
        if (parou(t) || pronto) return;
        bruto = String(tudo || ''); const fim = ateFrase(bruto, lido);
        if (fim > lido) { const f = limpar(bruto.slice(lido, fim)); lido = fim; if (f) locutor.poe(f); }
      };
      rodando = true;
      const p = Promise.resolve().then(() => !parou(t) && opts.aoFalar ? opts.aoFalar(txt, t.signal, parte) : '');
      const meu = p.then((r) => { resp = r; }, (e) => { falhou = e || new Error('erro'); })
        .then(() => { pronto = true; rodando = false; if (pendente === meu) pendente = null; });
      pendente = meu;
      let limite = Date.now() + cfg.esperaRespostaMs;
      while (!parou(t)) {
        if (decidir()) {
          if (!falaDecisao) {
            soltarMic();
            falaDecisao = new AbortController();
            pinta('decisao', 'A IA pediu uma permissão ou resposta.');
            dizer(t, 'Preciso da sua decisão na tela.', falaDecisao.signal);
          }
        } else {
          if (falaDecisao) {
            falaDecisao.abort(); falaDecisao = null;
            limite = Date.now() + cfg.esperaRespostaMs;
            pinta('pensando', '');
          }
          if (pronto) break;
          if (Date.now() >= limite) return erro('A IA demorou para responder. Veja a conversa na tela.');
        }
        await Promise.race([pausa(t, 200), meu]);
      }
      if (parou(t)) return;
      if (falhou) {
        const m = curto(falhou) || 'Tente de novo.';
        aviso('A IA não respondeu. ' + m);
        pinta('falando', '');
        await dizer(t, 'Não deu certo. ' + limpar(m));
        if (!parou(t)) await volta(t);
        return;
      }
      // o que faltou falar: o resto do que veio chegando ou, se nada chegou aos poucos, a resposta inteira
      const fim = String(resp || ''), resto = limpar(!lido ? fim : fim.startsWith(bruto.slice(0, lido)) ? fim.slice(lido) : bruto.slice(lido)), tudo = limpar(resp) || locutor.texto();
      if (!tudo && !resto) { aviso('A IA terminou sem texto para ler. Veja na conversa.'); return volta(t); }
      if (!voz && modo !== 'openai') { // sem voz em português: mostra o texto e segue ouvindo
        mostra('ia', tudo);
        aviso('Este computador não tem voz em português. A resposta está escrita aqui e na conversa.');
        q('.vv-ia').setAttribute('aria-live', 'polite');
        return volta(t, 'Leia a resposta e fale quando quiser.');
      }
      if (resto) locutor.poe(resto);
      const leu = await locutor.termina();
      if (parou(t)) return;
      if (!leu) aviso('A voz falhou. A resposta está escrita na conversa.');
      await volta(t);
    }
    // fila de frases: fala uma por vez, na ordem em que chegam; na OpenAI, já pede o áudio da próxima enquanto fala a atual
    function criaLocutor(t) {
      const fila = []; let acabou = false, acorda = null, dito = '', ok = true, soando = false;
      const feito = (async () => {
        for (;;) {
          if (parou(t)) return;
          if (!fila.length) {
            if (acabou) return;
            soando = false; if (!voz && modo !== 'openai') { /* só texto */ } else if (estado === 'falando') pinta('pensando', '');
            await aguardar(t.signal, 600000, () => new Promise((r) => { acorda = r; }));
            continue;
          }
          const f = fila.shift();
          if (estado === 'decisao') { dito += f.txt + ' '; mostra('ia', dito); continue; }
          if (!soando) { soando = true; pinta('falando', ''); }
          dito += f.txt + ' '; mostra('ia', dito);
          const r = f.som ? await tocar(t, f.som) : await umaFrase(t.signal, f.txt);
          if (parou(t)) return;
          if (!r && f.som && voz) { if (!await umaFrase(t.signal, f.txt)) ok = false; } else if (!r) ok = false;
        }
      })();
      return {
        texto: () => dito.trim(),
        poe(txt) {
          if (!voz && modo !== 'openai') { dito += txt + ' '; mostra('ia', dito); return; }
          for (const s of frases(txt, modo === 'openai' ? 600 : 170)) {
            const som = modo === 'openai' ? vozAPI('falar', JSON.stringify({ texto: s }), 'application/json', t.signal).then((r) => r.blob()).catch((e) => { if (!parou(t)) aviso(curto(e)); return null; }) : null;
            fila.push({ txt: s, som });
          }
          if (acorda) { const a = acorda; acorda = null; a(); }
        },
        async termina() { acabou = true; if (acorda) { const a = acorda; acorda = null; a(); } await feito; return ok; },
      };
    }
    let audio = null;
    async function tocar(t, som) {
      const b = await aguardar(t.signal, 30000, () => som); if (!b || b === CORTE || parou(t)) return false;
      const url = URL.createObjectURL(b), a = audio = new Audio(url);
      try { return await aguardar(t.signal, 120000, () => new Promise((ok) => { a.onended = () => ok(true); a.onerror = () => ok(false); a.play().catch(() => ok(false)); })) === true; }
      finally { a.pause(); a.onended = a.onerror = null; URL.revokeObjectURL(url); if (audio === a) audio = null; }
    }
    async function volta(t, dica) {
      await pausa(t, cfg.ecoMs);
      if (parou(t)) return;
      if (!mudo && !mic && !await pegarMic(t)) return;
      if (!parou(t)) ouvir(dica);
    }
    const curto = (e) => { const m = String((e && e.message) || e || '').replace(/\s+/g, ' ').trim(); return m.length > 160 ? m.slice(0, 157) + '…' : m; };

    function umaFrase(sinal, f) {
      const s = fala(); if (!voz || !s || sinal.aborted) return Promise.resolve(false);
      return new Promise((res) => {
        const u = new SpeechSynthesisUtterance(f);
        u.voice = voz; u.lang = voz.lang || 'pt-BR'; u.rate = 1.08;
        const corta = () => termina(false, true);
        const tempo = setTimeout(() => termina(false, true), 6000 + f.length * 160);
        function termina(resultado, cancela) {
          clearTimeout(tempo);
          sinal.removeEventListener('abort', corta);
          u.onend = u.onerror = null;
          if (M.vozVivo._u === u) { M.vozVivo._u = null; if (cancela) calar(); }
          res(resultado);
        }
        u.onend = () => termina(true);
        u.onerror = () => termina(false, true);
        sinal.addEventListener('abort', corta, { once: true });
        M.vozVivo._u = u;
        try { if (s.paused) s.resume(); s.speak(u); } catch (_) { termina(false, true); }
      });
    }
    // Um cancelamento limpa a frase que realmente pertence a este turno.
    async function dizer(t, texto, sinalAviso = t.signal) {
      if (!voz || !fala()) return false;
      const sinal = sinalAviso === t.signal ? t.signal : AbortSignal.any([t.signal, sinalAviso]);
      await aguardar(sinal, 60);
      for (const f of frases(texto)) { if (parou(t) || sinal.aborted || !await umaFrase(sinal, f)) return false; }
      return true;
    }

    function interromper() {
      if (!vivo || !PARAVEL[estado]) return;
      const era = estado, t = turno;
      turno = null; if (t) t.abort();
      if (era === 'falando') semEcoAte = performance.now() + cfg.ecoMs;
      aviso('');
      if (rodando && opts.aoInterromper) { rodando = false; try { Promise.resolve(opts.aoInterromper()).catch(() => {}); } catch (_) {} }
      ouvir('Pode falar.');
    }
    function mudar() {
      mudo = !mudo;
      bMudo.setAttribute('aria-pressed', String(mudo));
      const r = mudo ? 'Ligar o microfone' : 'Desligar o microfone'; bMudo.title = r; bMudo.setAttribute('aria-label', r);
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
      pinta('erro', m);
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
      pinta('preparando', baixar ? 'Baixando o motor de voz (só desta vez)…' : 'Abrindo o microfone…');
      if (baixar && M.vozPreparar) {
        try { const r = await aguardar(t.signal, cfg.esperaMotorMs, () => M.vozPreparar((d) => { if (!parou(t)) progresso(d); }), 'O motor de voz demorou para baixar.'); if (parou(t, r)) return; }
        catch (e) { if (parou(t)) return; precisaBaixar = true; return erro('Não consegui baixar o motor de voz. Confira a internet e tente de novo. ' + curto(e)); }
        precisaBaixar = false;
        pinta('preparando', 'Abrindo o microfone…');
      } else if (modo === 'local' && M.vozPreparar) Promise.resolve(M.vozPreparar()).catch(() => {}); // já baixado: carrega enquanto a pessoa fala
      if (!await pegarMic(t) || parou(t)) return;
      voz = await acharVoz(t);
      if (parou(t)) return;
      if (modo !== 'openai') {
        if (!voz) aviso('Este computador não tem voz em português: a resposta aparece escrita.');
        else if (!voz.localService) aviso('A voz deste navegador é online: o texto da resposta passa pelo serviço dele.');
      }
      det.recalibra();
      ouvir();
    }
    function soltarMic() { clearTimeout(rearme); pararNav(); if (mic) { mic.fechar(); mic = null; } }
    async function pegarMic(t) {
      if (M.micPermissao && !pip) {
        const pode = await M.micPermissao();
        if (parou(t)) return false;
        if (!pode) { erro('Para conversar por voz, libere o microfone.'); return false; }
      }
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
    async function iniciar() {
      const t = novoTurno(); precisaBaixar = false;
      pinta('preparando', 'Um instante…');
      const pronto = modo === 'local' && M.vozMotorPronto ? await aguardar(t.signal, 2000, () => M.vozMotorPronto()).catch(() => false) : true;
      if (!vivo || turno !== t) return;
      if (pronto) return comecar(false);
      precisaBaixar = true;
      pinta('aviso', 'Baixo o motor de voz uma vez só (uns 80 MB). Prefere sem baixar? Toque em ⚙️.');
    }
    bIr.onclick = () => { if (estado === 'aviso') comecar(true); else if (estado === 'erro') comecar(precisaBaixar); else if (estado === 'decisao') verConversa(); };
    bMudo.onclick = mudar; bInt.onclick = interromper;
    bFim.onclick = () => fechar('pessoa');
    const verConversa = () => { try { window.focus(); } catch (_) {} if (opts.abrirConversa) opts.abrirConversa(); };
    bVer.onclick = verConversa;
    bCfg.onclick = () => abreMenu(menu.hidden);

    // ----- flutuar por cima de tudo (janela pequena do navegador, sempre na frente) -----
    async function soltar() {
      if (pip) { pip.close(); return; }
      let w; try { w = await documentPictureInPicture.requestWindow({ width: 340, height: 330 }); } catch (_) { M.toast('⚠️ Este navegador não deixou abrir a janela flutuante.'); return; }
      if (!vivo) return w.close();
      pip = w; const d = w.document, h = document.documentElement;
      d.title = 'MyLoot'; d.documentElement.lang = 'pt-BR';
      for (const a of h.attributes) d.documentElement.setAttribute(a.name, a.value);
      d.body.className = document.body.className; d.body.style.cssText = document.body.style.cssText; d.body.classList.add('vv-fora');
      for (const n of document.querySelectorAll('link[rel="stylesheet"],style')) d.head.append(d.importNode(n, true));
      el.classList.add('solta'); d.body.append(el);
      bSolta.title = 'Voltar para o MyLoot'; bSolta.setAttribute('aria-label', 'Voltar para dentro do MyLoot');
      w.addEventListener('keydown', tecla, true);
      w.addEventListener('pagehide', () => { if (pip !== w) return; pip = null; if (!vivo) return; el.classList.remove('solta'); bSolta.title = 'Deixar por cima de tudo'; bSolta.setAttribute('aria-label', 'Deixar por cima de todas as janelas'); document.body.appendChild(el); coloca(); bate(); });
      bate();
    }
    bSolta.onclick = soltar;

    // ----- arrastar -----
    let pos = null; try { pos = JSON.parse(le(LSP) || 'null'); } catch (_) {}
    function coloca() {
      if (pip) return;
      if (!pos) { el.style.right = el.style.bottom = ''; return; }
      const r = el.getBoundingClientRect(); // guardado pela distância da direita e de baixo: o balão cresce para cima
      el.style.right = Math.max(8, Math.min(innerWidth - Math.min(r.width, innerWidth) - 8, pos.r)) + 'px';
      el.style.bottom = Math.max(8, Math.min(innerHeight - r.height - 8, pos.b)) + 'px';
    }
    const orbe = q('.vv-orbe');
    orbe.onpointerdown = (e) => {
      if (e.button !== 0 || pip) return; e.preventDefault();
      const r = el.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY, r0 = innerWidth - r.right, b0 = innerHeight - r.bottom;
      try { orbe.setPointerCapture(e.pointerId); } catch (_) {}
      orbe.onpointermove = (m) => { pos = { r: r0 - (m.clientX - x0), b: b0 - (m.clientY - y0) }; coloca(); };
      orbe.onpointerup = orbe.onpointercancel = () => { orbe.onpointermove = orbe.onpointerup = orbe.onpointercancel = null; if (pos) guarda(LSP, JSON.stringify(pos)); };
    };
    const tamanho = typeof ResizeObserver === 'function' ? new ResizeObserver(coloca) : null;
    tamanho?.observe(el);
    addEventListener('resize', coloca);

    // ----- teclado e janela escondida (a conversa continua: só acaba quando a pessoa encerra) -----
    const tecla = (e) => {
      if (!el.contains(e.target)) return; // fora do controle, o teclado é da tela
      if (e.key === 'Escape') { e.preventDefault(); if (!menu.hidden) abreMenu(false); else if (PARAVEL[estado]) interromper(); else if (!e.repeat) fechar('pessoa'); }
      e.stopPropagation(); // atalhos de uma letra do app não valem aqui dentro
    };
    const some = () => { if (!document.hidden && mic) mic.acorda(); };
    const sai = () => fechar('tela');
    addEventListener('keydown', tecla, true);
    document.addEventListener('visibilitychange', some);
    addEventListener('pagehide', sai);
    tique = setInterval(() => { if (!naConversa()) fechar('tela'); }, 500);

    function fechar(motivo) {
      if (!vivo) return;
      vivo = false; atual = null;
      clearTimeout(relogio); clearInterval(tique);
      removeEventListener('keydown', tecla, true); removeEventListener('pagehide', sai); removeEventListener('resize', coloca); tamanho?.disconnect();
      document.removeEventListener('visibilitychange', some);
      soltarMic();
      limpaAudio();
      const t = turno; turno = null; if (t) t.abort();
      const tinhaFoco = el.contains(el.ownerDocument.activeElement);
      el.remove();
      const w = pip; pip = null; if (w) try { w.close(); } catch (_) {}
      if (temPet && M.pet.naVoz) M.pet.naVoz(false);
      solta(CORTE);
      if (opts.aoFechar) { try { Promise.resolve(opts.aoFechar(motivo || 'tela', tinhaFoco)).catch(() => {}); } catch (_) {} }
    }

    const api = { fechar: () => fechar('tela'), get estado() { return vivo ? estado : 'fechado'; }, get ativo() { return vivo; }, fim: fimP.then(() => {}) };
    atual = { api, focar };
    if (M.ditarParar) M.ditarParar(true);
    document.body.classList.remove('menu');
    document.body.appendChild(el);
    if (temPet && M.pet.naVoz) M.pet.naVoz(true);
    pintaPriv(); coloca(); bate();
    iniciar().then(() => { if (vivo && estado === 'aviso') focar(); });
    return api;
  };
  M.vozVivo.ativo = () => !!atual;
  M.vozVivo.fechar = () => { if (atual) atual.api.fechar(); };
  M.vozVivo.motivo = semVoz;                  // '' = pode usar; senão, o porquê
  M.vozVivo.pode = () => !semVoz();
  Object.assign(M.vozVivo, { cfg, limpar, frases, alucinou, detector, escolheVoz, ateFrase });
})();
