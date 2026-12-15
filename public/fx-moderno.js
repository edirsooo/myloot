// Carregar antes de fx.js. O mesmo canvas é entregue a um efeito por vez.
(() => {
  const html = document.documentElement;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const canvas = document.getElementById('fx');
  const ctx = canvas.getContext('2d');
  const modern = () => html.dataset.visual === 'modern';
  let particles = [];
  let frameId = 0;
  let label;
  let labelTimer;

  function clear() {
    cancelAnimationFrame(frameId);
    frameId = 0;
    particles = [];
    ctx.clearRect(0, 0, innerWidth, innerHeight);
  }

  function clearLabel() {
    clearTimeout(labelTimer);
    label?.remove();
    label = null;
  }

  function draw(now) {
    frameId = 0;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    const colors = getComputedStyle(html);
    particles = particles.filter((p) => now - p.start < 420);
    for (const p of particles) {
      const t = Math.max(0, (now - p.start) / 420);
      const travel = 1 - (1 - t) ** 2;
      ctx.fillStyle = colors.getPropertyValue(p.color).trim() || colors.getPropertyValue('--ink-muted').trim();
      ctx.globalAlpha = 1 - t;
      ctx.beginPath();
      ctx.arc(p.x + p.dx * travel, p.y + p.dy * travel + 20 * t * t, p.size, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (particles.length) frameId = requestAnimationFrame(draw);
  }

  function burst(x = innerWidth / 2, y = innerHeight * .35) {
    if (motion.matches || document.hidden || modern()) return;
    const start = performance.now();
    particles = Array.from({ length: 14 }, (_, index) => {
      const angle = (index + Math.random()) * 2 * Math.PI / 14;
      const radius = 18 + Math.random() * 42;
      return {
        start, x: x ?? innerWidth / 2, y: y ?? innerHeight * .35,
        dx: Math.cos(angle) * radius, dy: Math.sin(angle) * radius,
        size: 1.5 + Math.random() * 1.25,
        color: index % 3 ? '--action' : '--second',
      };
    });
    if (!frameId) frameId = requestAnimationFrame(draw);
  }

  function float(text, x, y) {
    if (document.hidden || modern()) return;
    clearLabel();
    label = document.createElement('div');
    label.className = 'mc-float';
    label.textContent = text;
    document.body.appendChild(label);
    const half = label.offsetWidth / 2 + 8;
    label.style.left = Math.max(half, Math.min(innerWidth - half, x)) + 'px';
    label.style.top = Math.max(12, Math.min(innerHeight - label.offsetHeight - 12, y)) + 'px';
    labelTimer = setTimeout(clearLabel, motion.matches ? 1000 : 420);
  }

  function reset() {
    clear();
    clearLabel();
  }

  for (const event of ['resize', 'myloot:appearance']) {
    (event === 'resize' ? window : document).addEventListener(event, () => { if (modern()) reset(); });
  }
  document.addEventListener('visibilitychange', () => { if (modern() && document.hidden) reset(); });
  motion.addEventListener('change', () => { if (modern()) reset(); });
  window.FXModerno = { modern, burst, float, reset };
})();
