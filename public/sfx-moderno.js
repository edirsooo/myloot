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

  function nota(c, f1, t0, d, type, vol, f2) {
    const t = c.currentTime + t0;
    const atk = Math.min(0.006, d * 0.2);
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f1, t);
    if (f2 && f2 > 0) o.frequency.exponentialRampToValueAtTime(f2, t + d);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);

    o.connect(g);
    g.connect(master || c.destination);
    o.start(t);
    o.stop(t + d + 0.015);
  }

  const N = {
    c4: 262, d4: 294, e4: 330, g4: 392, a4: 440,
    c5: 523, d5: 587, e5: 659, f5: 698, fs5: 740, g5: 784, a5: 880, b5: 988, c6: 1047,
  };

  // Especificação por evento: [cooldownMs, fn(ctx)]
  const SOUNDS = {
    // Micro-interações: 35–70 ms, seno/triângulo, ganho 0.018–0.030
    click: [60, (c) => nota(c, 840, 0, 0.042, 'sine', 0.020, 660)],
    pop: [65, (c) => nota(c, 460, 0, 0.055, 'triangle', 0.024, 690)],
    open: [75, (c) => nota(c, 440, 0, 0.065, 'sine', 0.022, 587)],

    // Confirmações: 1–2 notas, 80–170 ms, ganho até 0.04
    check: [85, (c) => nota(c, N.e5, 0, 0.095, 'triangle', 0.028, N.a5)],
    copy: [90, (c) => { nota(c, N.f5, 0, 0.055, 'sine', 0.024); nota(c, 932, 0.055, 0.085, 'sine', 0.024); }],
    star: [90, (c) => { nota(c, N.g5, 0, 0.065, 'triangle', 0.026); nota(c, N.c6, 0.065, 0.095, 'triangle', 0.028); }],
    undo: [95, (c) => { nota(c, N.d5, 0, 0.060, 'sine', 0.024); nota(c, N.a4, 0.060, 0.095, 'sine', 0.024); }],
    done: [110, (c) => { nota(c, N.c5, 0, 0.065, 'triangle', 0.030); nota(c, N.e5, 0.065, 0.100, 'triangle', 0.032); }],

    // Alertas e descarte: 1–2 notas descendentes, 100–160 ms, ganho até 0.03, sem ruído áspero
    error: [140, (c) => { nota(c, N.e4, 0, 0.070, 'triangle', 0.026); nota(c, N.c4, 0.070, 0.085, 'triangle', 0.024); }],
    trash: [120, (c) => { nota(c, 311, 0, 0.060, 'sine', 0.024); nota(c, 220, 0.055, 0.095, 'sine', 0.022); }],
    drop: [90, (c) => nota(c, 280, 0, 0.110, 'sine', 0.024, 196)],

    // Recompensas: até 3 notas suaves, total até 320 ms
    coin: [100, (c) => { nota(c, N.e5, 0, 0.065, 'sine', 0.026); nota(c, N.a5, 0.060, 0.130, 'sine', 0.028); }],
    goal: [180, (c) => { nota(c, N.c5, 0, 0.080, 'triangle', 0.028); nota(c, N.e5, 0.075, 0.080, 'triangle', 0.028); nota(c, N.g5, 0.150, 0.150, 'triangle', 0.030); }],
    ach: [180, (c) => { nota(c, N.d5, 0, 0.080, 'triangle', 0.028); nota(c, N.fs5, 0.080, 0.080, 'triangle', 0.028); nota(c, N.a5, 0.160, 0.155, 'triangle', 0.032); }],
    level: [220, (c) => { nota(c, N.c5, 0, 0.085, 'triangle', 0.028); nota(c, N.e5, 0.085, 0.085, 'triangle', 0.030); nota(c, N.c6, 0.170, 0.150, 'sine', 0.034); }],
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
