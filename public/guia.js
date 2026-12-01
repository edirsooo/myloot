// Guia em etapas (conectar Notion, Trello…) e o aviso do MyLoot antes de o navegador pedir o microfone.
(function () {
  const { esc } = M;
  const le = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (_) { return null; } };
  const poe = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };

  // ----- etapas: uma por vez, com lista para ir marcando. Os campos de todas as etapas ficam na página: só aparecem na vez delas -----
  // M.guiaHTML(id, { icone, emoji, titulo, sub, dica, etapas: [{ t, html, itens: [..], fim }] })   itens: textos já em HTML seguro
  M.guiaHTML = (id, g) => {
    const n = g.etapas.length;
    return `<section class="guia" id="guia-${id}" data-guia="${id}" aria-label="${esc(g.titulo)}">
      <header class="guia-h"><span class="guia-ic" aria-hidden="true">${M.uiIc(g.icone, g.emoji, { size: 30 })}</span><div><h2>${esc(g.titulo)}</h2><p>${esc(g.sub)} ${M.hint(g.dica)}</p></div></header>
      <div class="guia-prog" role="progressbar" aria-label="Progresso" aria-valuemin="0" aria-valuemax="${n}" aria-valuenow="0"><i></i><span></span></div>
      <ol class="guia-etapas">${g.etapas.map((e, i) => `<li data-e="${i}"><button type="button" class="guia-t" aria-expanded="false"><span class="guia-n" aria-hidden="true">${i + 1}</span><b>${esc(e.t)}</b></button>
        <div class="guia-corpo" hidden>${e.html || ''}<ul class="guia-lista">${(e.itens || []).map((t, k) => `<li><label><input type="checkbox" data-k="${k}"><span class="guia-cx" aria-hidden="true"></span><span>${t}</span></label></li>`).join('')}</ul>${e.depois || ''}
          <div class="guia-b">${i ? '<button type="button" class="btn ghost" data-volta>Voltar</button>' : ''}${e.fim || `<button type="button" class="btn" data-segue>Próxima etapa</button>`}</div></div></li>`).join('')}</ol>
    </section>`;
  };
  // valida(i): devolve false (e avisa) se a etapa ainda não pode ser concluída
  M.guiaBind = (id, valida) => {
    const el = document.querySelector('#guia-' + id); if (!el) return null;
    const chave = 'ml.guia.' + id, L = [...el.querySelectorAll('.guia-etapas>li')], est = Object.assign({ e: 0, m: {} }, le(chave));
    const caixas = (li) => [...li.querySelectorAll('.guia-lista input')];
    est.e = Math.max(0, Math.min(L.length - 1, est.e | 0));
    const pinta = () => {
      L.forEach((li, i) => {
        const on = i === est.e; li.classList.toggle('on', on); li.classList.toggle('feita', i < est.e);
        li.querySelector('.guia-corpo').hidden = !on; li.querySelector('.guia-t').setAttribute('aria-expanded', String(on));
        li.querySelector('.guia-t').disabled = i > est.e;
        li.querySelector('.guia-n').textContent = i < est.e ? '✔' : i + 1;
        caixas(li).forEach((c, k) => { c.checked = i < est.e || !!(est.m[i] || [])[k]; });
        li.classList.toggle('pronta', caixas(li).every((c) => c.checked));
      });
      const p = el.querySelector('.guia-prog'); p.setAttribute('aria-valuenow', est.e);
      const li = L[est.e], cs = caixas(li), parte = cs.length ? cs.filter((c) => c.checked).length / (cs.length + 1) : 0;
      p.querySelector('i').style.width = ((est.e + parte) / L.length) * 100 + '%';
      p.querySelector('span').textContent = `Etapa ${est.e + 1} de ${L.length}`;
      poe(chave, est);
    };
    const vai = (i, foca) => { est.e = Math.max(0, Math.min(L.length - 1, i)); pinta(); if (foca !== false) { const t = L[est.e].querySelector('.guia-t'); t.focus({ preventScroll: true }); L[est.e].scrollIntoView({ block: 'nearest' }); } };
    const segue = () => { if (valida && valida(est.e) === false) return; SFX.play('coin'); vai(est.e + 1); };
    el.addEventListener('change', (ev) => { const c = ev.target.closest('.guia-lista input'); if (!c) return; const i = +c.closest('[data-e]').dataset.e; (est.m[i] || (est.m[i] = []))[+c.dataset.k] = c.checked; SFX.play(c.checked ? 'pop' : 'click'); pinta(); });
    el.addEventListener('click', (ev) => {
      if (ev.target.closest('[data-segue]')) return segue();
      if (ev.target.closest('[data-volta]')) return vai(est.e - 1);
      const t = ev.target.closest('.guia-t'); if (t && !t.disabled) vai(+t.closest('[data-e]').dataset.e);
      const m = ev.target.closest('[data-marca]'); if (m) { const c = caixas(L[est.e])[+m.dataset.marca]; if (c && !c.checked) { c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); } }
    });
    pinta();
    return { vai, fim: () => { try { localStorage.removeItem(chave); } catch (_) {} if (window.FX) FX.burst(null, null, 50, 8); } };
  };

  // ----- microfone: o MyLoot explica antes, e só então o navegador pergunta -----
  // devolve true quando já pode gravar. O pedido do navegador não dá para redesenhar: o aviso aponta onde clicar.
  const estadoMic = async () => { try { return (await navigator.permissions.query({ name: 'microphone' })).state; } catch (_) { return 'granted'; } };
  let aberto = null;
  M.micPermissao = async () => {
    if (aberto) return aberto;
    const st = await estadoMic();
    if (st === 'granted') return true;
    aberto = pergunta(st).finally(() => { aberto = null; });
    return aberto;
  };
  function pergunta(st) {
    return new Promise((ok) => {
      const antes = document.activeElement, el = document.createElement('div');
      el.className = 'mic-ok';
      el.innerHTML = `<section role="dialog" aria-modal="true" aria-labelledby="micT" aria-describedby="micD" tabindex="-1"><canvas width="168" height="168" aria-hidden="true"></canvas><h2 id="micT"></h2><p id="micD"></p><ol hidden><li>Clique no ícone à esquerda do endereço (ou nos ⋯ da janela)</li><li>Em <b>Microfone</b>, escolha <b>Permitir</b></li><li>Volte aqui e tente de novo</li></ol><div class="mic-b"><button type="button" class="btn ghost" data-nao>Agora não</button><button type="button" class="btn" data-sim></button></div><small>${M.uiIc('cadeado', '🔒', { size: 14 })} Você pode desligar quando quiser.</small></section><div class="mic-seta" aria-hidden="true" hidden><b>↖</b> Clique em <b>Permitir</b> na janelinha do navegador</div>`;
      const q = (s) => el.querySelector(s), sim = q('[data-sim]');
      try { if (M.pet && M.pet.figura) M.pet.figura(q('canvas'), 'aceno', 1.2); else q('canvas').remove(); } catch (_) { q('canvas').remove(); }
      const fecha = (v) => { document.removeEventListener('keydown', tecla, true); el.remove(); if (antes && antes.isConnected && antes.focus) antes.focus({ preventScroll: true }); ok(v); };
      const tela = (e) => {
        const bloq = e === 'denied';
        q('#micT').textContent = bloq ? 'O microfone está bloqueado' : 'Posso te ouvir?';
        q('#micD').textContent = bloq ? 'Leva dez segundos para liberar:' : 'O MyLoot precisa do microfone para entender a sua voz. Ele só escuta quando você manda.';
        q('ol').hidden = !bloq; sim.textContent = bloq ? 'Tentar de novo' : 'Liberar microfone'; sim.disabled = false; q('.mic-seta').hidden = true;
      };
      sim.onclick = async () => {
        sim.disabled = true; sim.textContent = 'Esperando você permitir…'; q('.mic-seta').hidden = (await estadoMic()) !== 'prompt';
        try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach((t) => t.stop()); if (el.isConnected) { SFX.play('coin'); fecha(true); } }
        catch (e) { if (!el.isConnected) return; if (/NotAllowed|Security/i.test(e.name)) tela('denied'); else fecha(true); /* sem microfone ou em uso: quem pediu mostra o motivo */ }
      };
      q('[data-nao]').onclick = () => fecha(false);
      const tecla = (e) => {
        e.stopPropagation();
        if (e.key === 'Escape') { e.preventDefault(); fecha(false); }
        if (e.key === 'Tab') { const B = [q('[data-nao]'), sim].filter((b) => !b.disabled), i = B.indexOf(document.activeElement); e.preventDefault(); B[(i + (e.shiftKey ? B.length - 1 : 1)) % B.length].focus(); }
      };
      document.addEventListener('keydown', tecla, true);
      document.body.appendChild(el); tela(st); sim.focus({ preventScroll: true });
    });
  }
})();
