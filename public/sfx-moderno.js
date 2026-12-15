// Banco de sons Moderno (Web Audio, sem arquivos externos).
// Discreto, curto, com ganho mestre, limite de rajada e sem fila quando o áudio está bloqueado.
(function () {
  let ctx = null;
  let master = null;
  let liberado = false;
  let listenersLigados = false;
  const ultimoPorEvento = Object.create(null);

  const agoraMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
  const AC = () => (typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null);

  function garanteCtx() {
    if (!ctx) {
      const Ctor = AC();
      if (!Ctor) return null;
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = S.master;
      master.connect(ctx.destination);
    }
    if (master) master.gain.value = S.master;
    return ctx;
  }

  function desbloquear() {
    liberado = true;
    try {
      const c = garanteCtx();
      if (c && c.state === 'suspended' && typeof c.resume === 'function') {
        const p = c.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    } catch (_) {}
  }

  function ligarDesbloqueio() {
    if (listenersLigados || typeof document === 'undefined') return;
    listenersLigados = true;
    ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => {
      document.addEventListener(ev, desbloquear, { capture: true, passive: true });
    });
  }
  ligarDesbloqueio();

  // Só agenda áudio quando o contexto já está rodando (evita fila acumulada sob autoplay bloqueado).
  function contextoPronto() {
    if (!S.on) return null;
    if (!liberado) {
      const ua = typeof navigator !== 'undefined' && navigator.userActivation;
      if (ua && (ua.hasBeenActive || ua.isActive)) liberado = true;
    }
    if (!liberado) return null;
    const c = garanteCtx();
    if (!c) return null;
    if (c.state === 'suspended') {
      try {
        const ua = typeof navigator !== 'undefined' && navigator.userActivation;
        if ((!ua || ua.isActive) && typeof c.resume === 'function') {
          const p = c.resume();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }
      } catch (_) {}
      if (c.state !== 'running') return null;
    }
    if (c.state !== 'running') return null;
    return c;
  }

  // Pulso tátil curto (estilo iOS Taptic / tecla mecânica macia): clique seco e abafado, sem sweep de joguinho.
  function tap(c, freq, dur, vol, bw) {
    const t = c.currentTime;
    const len = Math.max(32, Math.floor(c.sampleRate * Math.min(0.012, dur)));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = c.createBufferSource();
    src.buffer = buf;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(freq * 1.8, t);
    bp.Q.setValueAtTime(bw || 2.2, t);
    const ng = c.createGain();
    ng.gain.setValueAtTime(vol * 0.45, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(0.012, dur));
    src.connect(bp).connect(ng).connect(master || c.destination);
    src.start(t);

    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(80, freq * 0.72), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master || c.destination);
    o.start(t);
    o.stop(t + dur + 0.01);
  }

  function vidro(c, f, t0, d, vol) {
    const t = c.currentTime + t0;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(master || c.destination);
    o.start(t);
    o.stop(t + d + 0.01);
  }

  const noop = () => {};

  // Paleta acústica iOS / minimalista: [cooldownMs, fn(ctx)]
  const SOUNDS = {
    // Micro-toques secos e silenciosos (12–28 ms)
    click: [55, (c) => tap(c, 520, 0.014, 0.026, 2.4)],
    pop: [60, (c) => tap(c, 640, 0.016, 0.024, 2.8)],
    open: [75, (c) => { tap(c, 360, 0.020, 0.020, 1.6); vidro(c, 480, 0.004, 0.036, 0.012); }],

    // Confirmações táteis limpas (seno puro, zero arpejo arcade)
    check: [85, (c) => { tap(c, 580, 0.014, 0.020, 2.5); vidro(c, 880, 0.012, 0.055, 0.022); }],
    copy: [85, (c) => { tap(c, 780, 0.010, 0.020, 2.6); vidro(c, 1175, 0.038, 0.048, 0.018); }],
    star: [90, (c) => vidro(c, 988, 0, 0.068, 0.022)],
    undo: [95, (c) => { tap(c, 340, 0.018, 0.018, 1.8); vidro(c, 392, 0.006, 0.045, 0.016); }],
    done: [110, (c) => { vidro(c, 587, 0, 0.055, 0.022); vidro(c, 880, 0.048, 0.115, 0.024); }],

    // Alertas calmos e descarte abafado
    error: [140, (c) => { vidro(c, 210, 0, 0.038, 0.022); vidro(c, 185, 0.070, 0.050, 0.022); }],
    trash: [120, (c) => tap(c, 195, 0.036, 0.028, 1.2)],
    drop: [90, (c) => tap(c, 260, 0.022, 0.022, 1.5)],

    // Pagamento / entrada confirmada (tom limpo estilo carteira iOS)
    coin: [100, (c) => { vidro(c, 659, 0, 0.055, 0.022); vidro(c, 988, 0.048, 0.115, 0.024); }],

    // Eventos de jogo (meta/conquista/nível) silenciados no modo Moderno
    goal: [180, noop],
    ach: [180, noop],
    level: [220, noop],
  };

  const S = {
    on: true,
    master: 1,
    play(nome) {
      try {
        if (!S.on || typeof nome !== 'string') return false;
        const entry = SOUNDS[nome];
        if (!entry) return false;
        const t = agoraMs();
        const [cooldown, fn] = entry;
        if (ultimoPorEvento[nome] != null && (t - ultimoPorEvento[nome]) < cooldown) return false;
        const c = contextoPronto();
        if (!c) return false;
        ultimoPorEvento[nome] = t;
        fn(c);
        return true;
      } catch (_) {
        return false;
      }
    },
    desbloquear,
    eventos: () => Object.keys(SOUNDS),
    resetRajada: () => { for (const k of Object.keys(ultimoPorEvento)) delete ultimoPorEvento[k]; },
  };

  window.SFX_MODERNO = S;
})();
