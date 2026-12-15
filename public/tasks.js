// Tarefas, compromissos e calendário mensal.
(function () {
  const { esc, $, $$ } = M;
  M.pages = M.pages || {};
  const ehMod = () => document.documentElement.dataset.visual === 'modern';

  const PRIO_DICA = 'Alta: urgente, aparece primeiro e em vermelho. Média: o normal. Baixa: pode esperar. Dá para mudar depois clicando na etiqueta da tarefa.';
  const TIPO_DICA = 'Tarefa: algo para fazer e marcar como feito. Compromisso: tem dia e hora para acontecer (reunião, consulta, aula). Quando o horário passa, ele sai das pendentes sem virar atrasado e continua no calendário.';
  const FIM_DICA = 'Opcional. Tem que ser depois do início. Sem fim, o MyLoot considera 1 hora de duração.';
  const TIPOS = [['t', `${M.uiIc('tasks', '✅', { size: 16 })} Tarefa`], ['e', `${M.uiIc('cal', '📅', { size: 16 })} Compromisso`]];
  const tipoHTML = (id) => `<div class="seg tipo-seg" id="${id}">${TIPOS.map(([k, n]) => `<button type="button" data-k="${k}">${n}</button>`).join('')}</div>`;

  // data e hora escritas em qualquer parte da frase: "Ligar para o contador amanhã às 9h", "reunião sexta 14:30",
  // "pagar aluguel dia 10", "entregar 20/11". O que foi entendido sai do título.
  const DSEM = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 };
  M.parseTask = (raw) => {
    let text = ' ' + String(raw || '').trim() + ' ', date = '', hora = '';
    const tira = (m) => { text = text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length); };
    const hoje = M.today(), [hy, hm, hd] = hoje.split('-').map(Number);
    let m;
    // dia: depois de amanhã, amanhã, hoje, dia da semana, 20/11, "dia 10"
    if ((m = /\s(depois de amanh[ãa]|amanh[ãa]|hoje)(?=[\s,.!?])/i.exec(text))) {
      const w = M.norm(m[1]); date = w === 'hoje' ? hoje : w === 'amanha' ? M.addDays(hoje, 1) : M.addDays(hoje, 2); tira(m);
    } else if ((m = /\s(?:(?:na|nesta|nessa|pr[óo]xima)\s+)?(segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado|domingo)(?:-feira)?(?=[\s,.!?])/i.exec(text))) {
      const alvo = DSEM[M.norm(m[1])], hojeD = new Date(hy, hm - 1, hd).getDay();
      date = M.addDays(hoje, ((alvo - hojeD + 7) % 7) || 7); tira(m);
    } else if ((m = /\s(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?=[\s,.!?])/.exec(text))) {
      const d = +m[1], mes = +m[2]; let y = m[3] ? +m[3] : hy; if (y < 100) y += 2000;
      if (d >= 1 && d <= 31 && mes >= 1 && mes <= 12) {
        let ds = `${y}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        if (!m[3] && ds < hoje) ds = `${y + 1}-${ds.slice(5)}`;
        date = ds; tira(m);
      }
    } else if ((m = /\s(?:no\s+)?dia\s+(\d{1,2})(?=[\s,.!?])/i.exec(text))) {
      const d = +m[1];
      if (d >= 1 && d <= 31) {
        let y = hy, mes = hm; if (d < hd) { mes++; if (mes > 12) { mes = 1; y++; } }
        const fim = new Date(y, mes, 0).getDate();
        date = `${y}-${String(mes).padStart(2, '0')}-${String(Math.min(d, fim)).padStart(2, '0')}`; tira(m);
      }
    }
    // hora: 9h, 9h30, 14:30, "às 9", "7 horas"
    if ((m = /\s(?:(?:[àáa]s?|ao)\s+)?(\d{1,2})(?:(?:h|:)(\d{2})|h(?:oras?|rs?)?|\s+horas?)(?=[\s,.!?])/i.exec(text)) || (m = /\s(?:[àáa]s)\s+(\d{1,2})(?=[\s,.!?])/i.exec(text))) {
      const h = +m[1], mi = m[2] ? +m[2] : 0;
      if (h <= 23 && mi <= 59) { hora = `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`; tira(m); }
    }
    text = text.replace(/\s+/g, ' ').replace(/\s+([,.!?])/g, '$1').replace(/[\s,]+(às|as|de|no|na|para|pra)\s*$/i, '').trim();
    if (!text) text = String(raw || '').trim(); // a frase era só a data ("amanhã"): fica como título
    return { text, date, hora };
  };

  M.addTask = (raw, date, prio) => {
    const p = M.parseTask(raw);
    if (!p.text) return null;
    const t = { id: M.uid(), text: p.text, date: p.date || date || '', prio: prio || 'media', done: false, created: Date.now() };
    if (p.hora) { t.hora = p.hora; if (!t.date) t.date = M.today(); } // lembrete precisa de um dia
    M.db.tasks.push(t); M.save(); SFX.play('pop');
    return t;
  };

  // ----- compromissos -----
  // Compromisso é uma tarefa com ev: true, hora (início) e timeEnd (fim, opcional). Ele não se conclui:
  // quando o horário passa, sai das pendentes sem virar "Atrasada" e continua no dia do calendário.
  const p2 = (n) => String(n).padStart(2, '0');
  const agoraHM = () => { const d = new Date(); return p2(d.getHours()) + ':' + p2(d.getMinutes()); };
  // sem fim marcado, o compromisso vale por 1 hora (no máximo até o fim do dia)
  const dt = (t) => M.diaOrd(t.date), ht = (t) => M.hhmm(t.hora) || String(t.hora || ''); // dia e hora para comparar (aceitam "2026-11-01T10:00" e "9:00")
  const fimDe = (t) => { if (M.hhmm(t.timeEnd)) return M.hhmm(t.timeEnd); if (!M.hhmm(t.hora)) return '23:59'; const [h, m] = M.hhmm(t.hora).split(':').map(Number); return h >= 23 ? '23:59' : p2(h + 1) + ':' + p2(m); };
  M.evPassou = (t) => { if (!t.ev || !t.date) return false; const hoje = M.today(); return dt(t) < hoje || (dt(t) === hoje && fimDe(t) <= agoraHM()); };
  // o que ainda conta como "a fazer": não concluída e que não é compromisso já passado (as outras telas contam por aqui)
  M.tarefaPendente = (t) => !t.done && !M.evPassou(t);
  M.faixaHora = (t) => (t.hora || '') + (t.ev && t.hora && t.timeEnd ? '–' + t.timeEnd : '');
  // confere os campos de um compromisso; devolve true se pode gravar
  const evValido = (elData, temData, elIni, elFim) => {
    if (!temData) { M.falta(elData, '📅 Escolha o dia do compromisso'); return false; }
    if (!elIni.value) { M.falta(elIni, '🕘 Diga a que horas começa'); return false; }
    if (elFim.value && elFim.value <= elIni.value) { M.falta(elFim, '🏁 O fim precisa ser depois do início'); return false; }
    return true;
  };
  const evAviso = (t) => (M.evPassou(t) ? '📅 Compromisso guardado no calendário (esse horário já passou)' : '📅 Compromisso marcado');

  // ----- tarefas que repetem: ao concluir (ou pular), a tarefa vai para a próxima data -----
  M.REP = [['', 'Não repete'], ['dia', 'Todo dia'], ['uteis', 'Dias úteis (seg a sex)'], ['dias', 'Dias que eu escolher'], ['semana', 'Toda semana'], ['mes', 'Todo mês']];
  const REP_CURTO = { dia: 'todo dia', uteis: 'dias úteis', semana: 'toda semana', mes: 'todo mês' };
  const DOW = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const dowDe = (k) => new Date((M.dia(k) || M.today()) + 'T12:00:00').getDay();
  const diaDe = (k) => +M.dia(k).slice(8, 10) || 0; // dia do mês de uma data "aaaa-mm-dd"
  const dm = (k) => k.slice(8, 10) + '/' + k.slice(5, 7); // data curta, para os selos da linha
  const diasTx = (t, sep) => (t.repDias || []).slice().sort().map((i) => DOW[i]).join(sep);
  // próximo dia (depois de "base", ou o próprio se "inclusive") que cai num dos dias da semana escolhidos
  const proxDia = (base, dias, inclusive) => {
    if (!dias || !dias.length) return M.addDays(base, 7);
    let n = inclusive ? base : M.addDays(base, 1);
    for (let k = 0; k < 7 && !dias.includes(dowDe(n)); k++) n = M.addDays(n, 1);
    return n;
  };
  const diaMes = (t) => t.repDia || diaDe(t.date);
  M.repNome = (t) => t.rep === 'dias' ? 'Toda ' + diasTx(t, ', ') : t.rep === 'mes' && diaMes(t) ? 'Todo mês, no dia ' + diaMes(t) : ((M.REP.find((r) => r[0] === t.rep) || [])[1] || '');
  const diasHTML = (id, sel, hidden) => `<div class="tn-data rep-dias" id="${id}" ${hidden ? 'hidden' : ''} title="Em quais dias da semana a tarefa volta">${DOW.map((n, i) => `<button type="button" class="chip-b ${sel.includes(i) ? 'on' : ''}" data-i="${i}">${n}</button>`).join('')}</div>`;
  const ligaDias = (box, sel) => { box.onclick = (e) => { const b = e.target.closest('[data-i]'); if (!b) return; const i = +b.dataset.i; const k = sel.indexOf(i); if (k >= 0) sel.splice(k, 1); else sel.push(i); b.classList.toggle('on', sel.includes(i)); SFX.play('click'); }; };
  // "noDia" é o dia do mês em que a repetição mensal nasceu (repDia): depois de um mês curto, ela volta para ele.
  // Sem ele (tarefa antiga), vale o dia da própria data, como antes.
  M.proximaData = (d, rep, dias, noDia) => {
    const base = M.dia(d) || M.today();
    if (rep === 'dias') return proxDia(base, dias);
    if (rep === 'dia') return M.addDays(base, 1);
    if (rep === 'semana') return M.addDays(base, 7);
    if (rep === 'uteis') { let n = M.addDays(base, 1); while ([0, 6].includes(new Date(n + 'T12:00:00').getDay())) n = M.addDays(n, 1); return n; }
    if (rep === 'mes') { const [y, m, dd] = base.split('-').map(Number); const fim = new Date(y, m + 1, 0).getDate(); return M.ymd(new Date(y, m, Math.min(noDia || dd, fim))); }
    return '';
  };
  const proxDe = (t) => M.proximaData(t.date, t.rep, t.repDias, t.repDia);
  // para onde a tarefa vai ao pular: a próxima data da repetição que ainda não passou
  const proxPulo = (t) => { const hoje = M.today(); let d = proxDe(t); for (let k = 0; k < 4000 && d && d < hoje; k++) d = M.proximaData(d, t.rep, t.repDias, t.repDia); return d; };
  // repetição mensal guarda o dia em que nasceu. "manter" = a pessoa não mexeu na data: o dia guardado fica como está
  const fixaRepDia = (t, manter) => { if (t.rep === 'mes' && t.date) { if (!manter || !t.repDia) t.repDia = diaDe(t.date); } else delete t.repDia; };

  // Duas abas que concluírem a mesma ocorrência precisam criar a mesma sucessora.
  const idDaProxima = (id) => {
    let hash = 0xcbf29ce484222325n;
    for (const c of String(id)) hash = BigInt.asUintN(64, (hash ^ BigInt(c.codePointAt(0))) * 0x100000001b3n);
    return 'rep-' + hash.toString(36);
  };
  function alternaTarefa(t, ev) {
    if (t.ev) return; // compromisso não se conclui
    t.done = !t.done;
    t.doneAt = t.done ? Date.now() : null;
    // Depois de criada, a próxima fica independente: outra aba já pode ter feito alterações nela.
    // Se reabrir e concluir de novo, repFeita impede gerar uma segunda ocorrência.
    const jaP = M.pontuada('tasks', t.id);
    if (t.done && t.rep && !t.repFeita && typeof jaP === 'string' &&
        (M.db.tasks.some((x) => x.id === jaP) || M.db.trash.some((x) => x.kind === 'task' && x.data?.id === jaP))) {
      t.repFeita = true;
      t.repProx = jaP;
    }
    if (t.done && t.rep && !t.repFeita) {
      t.repFeita = true;
      if (t.rep === 'mes' && !t.repDia && t.date) t.repDia = diaDe(t.date); // tarefa antiga: passa a guardar o dia a partir de agora
      // concluída atrasada: a próxima vai para a primeira data da repetição a partir de hoje (antes nascia já atrasada)
      const nova = Object.assign({}, t, { id: idDaProxima(t.id), done: false, doneAt: null, xpd: !!t.trazido, repFeita: false, date: proxPulo(t), created: Date.now() });
      delete nova.repProx;
      delete nova.versaoDe;
      delete nova.aguardando;
      t.repProx = nova.id;
      if (!M.db.tasks.some((x) => x.id === nova.id)) M.db.tasks.push(nova);
      setTimeout(() => M.toast('🔁 Próxima: ' + M.fmtDate(nova.date)), 900);
    }
    if (t.done) {
      const at = ev ? { x: ev.clientX, y: ev.clientY } : null;
      if (!t.xpd && !jaP) { t.xpd = true; M.award('task', at); } else { SFX.play('done'); M.save(); }
      FX.burst(at ? at.x : null, at ? at.y : null, 30, 6);
      M.toast('✅ Tarefa concluída', () => { t.done = false; t.doneAt = null; M.save(); SFX.play('undo'); M.render(); });
    } else { SFX.play('click'); M.save(); }
    M.render();
  }
  const concluindo = new Set();
  M.toggleTask = async (t, ev) => {
    if (!t) return;
    const { id } = t;
    if (concluindo.has(id)) return;
    if (!t.rep || t.done || t.ev) return alternaTarefa(t, ev);
    concluindo.add(id);
    try {
      // Uma aba parada pode ainda mostrar a ocorrência anterior como pendente.
      try { await M.sincronizar(); } catch (_) {}
      const atual = M.db.tasks.find((x) => x.id === id);
      if (atual && !atual.done) alternaTarefa(atual, ev);
      else M.render();
    } finally { concluindo.delete(id); }
  };

  // pular esta vez: a tarefa vai para a próxima data da repetição que ainda não passou, sem contar como concluída e sem XP
  M.pularTask = (t) => {
    if (!t || !t.rep || t.done || t.ev) return;
    if (t.rep === 'mes' && !t.repDia && t.date) t.repDia = diaDe(t.date);
    const d = proxPulo(t); if (!d) return;
    t.date = d; M.save(); SFX.play('click');
    M.toast('⏭ Pulada desta vez. Volta em ' + M.fmtDate(d));
    M.render();
  };
  // o botão de pular, aguardando e sessão de IA funcionam em qualquer tela que mostre a linha da tarefa (Início, Tarefas, ficha do cliente)
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.task [data-a="pular"], .task [data-a="wait"], .task [data-a="ia"]'); if (!b) return;
    e.stopPropagation(); e.preventDefault();
    const t = M.db.tasks.find((x) => x.id === b.closest('.task').dataset.id); if (!t) return;
    const a = b.dataset.a;
    if (a === 'pular') M.pularTask(t);
    else if (a === 'wait') {
      if (t.aguardando) delete t.aguardando; else t.aguardando = true;
      M.save(); SFX.play('click'); M.render();
    } else if (a === 'ia') {
      if (typeof M.iaAbrirSessao === 'function') M.iaAbrirSessao(t.iaSessao);
      else M.toast('🤖 Abra a aba IA quando disponível');
      return;
    }
    if (M.cliAberto && M.modalOpen() && M.openClient) M.openClient(M.cliAberto); // dentro da ficha do cliente, redesenha a ficha
  }, true);

  // lista da tarefa (quando a tela não está filtrando por ela)
  const lsTag = (t) => { if (!t.lista) return ''; const l = M.opc('taskLists').find((x) => x.id === t.lista); return l && M.ui.tLista !== l.id ? `<span class="tag tl" style="--c:${esc(l.color)}" title="Lista">${esc(l.em)} ${esc(l.name)}</span>` : ''; };
  function taskHTML(t) {
    const foi = M.evPassou(t), late = !t.done && !t.ev && t.date && dt(t) < M.today();
    const cli = t.client && M.client ? M.client(t.client) : null;
    const prox = t.rep && !t.done && !t.ev ? proxDe(t) : '';
    const hora = !t.hora ? '' : t.ev ? `<span class="tdate tfaixa" title="Horário do compromisso${foi ? ' (já passou)' : ''}">${M.uiIc('historico', '🕘', { size: 15 })} ${esc(M.faixaHora(t))}</span>` : `<span class="tdate" title="Lembrete">${M.uiIc('historico', '⏰', { size: 15 })} ${esc(t.hora)}</span>`;
    const rep = t.rep && !t.ev ? `<span class="tdate trep" title="Repete: ${esc(M.repNome(t))}.${prox ? ' Quando você concluir, a próxima nasce em ' + M.fmtDate(prox) + '.' : ''}">${M.uiIc('repetir', '🔁', { size: 15 })} ${esc(t.rep === 'dias' ? diasTx(t, ' ') : t.rep === 'mes' && diaMes(t) ? 'todo dia ' + diaMes(t) : REP_CURTO[t.rep] || '')}${prox ? ' · próxima ' + dm(prox) : ''}</span>` : '';
    const wait = t.aguardando && !t.ev ? `<button type="button" class="tag twait" data-a="wait" title="Aguardando retorno. Clique para tirar.">${M.uiIc('relogio', '⏳', { size: 13 })} aguardando</button>` : '';
    const ia = t.iaSessao ? `<button type="button" class="tag tia" data-a="ia" title="Abrir sessão de IA vinculada">${M.uiIc('ia', '🤖', { size: 13 })} ${esc(t.iaTitulo || 'Sessão de IA')}</button>` : '';
    const data = t.date ? `<span class="tdate" data-a="date" style="${late ? 'color:var(--red)' : ''};cursor:pointer" title="Mudar data">${M.uiIc("cal", "📅")} ${esc(M.fmtDate(t.date))}</span>` : `<span class="tdate" data-a="date" style="cursor:pointer;opacity:.6" title="Definir data">${M.uiIc('cal', '📅', { size: 15 })} —</span>`;
    const prio = t.ev ? '' : M.prioHTML(t);
    const pular = prox ? `<button type="button" class="tpula" data-a="pular" title="A tarefa vai para ${M.fmtDate(proxPulo(t))}, sem contar como concluída e sem dar XP" aria-label="Pular esta vez">${M.uiIc('proxima', '⏭', { size: 15 })} Pular esta vez</button>` : '';
    const feita = t.done ? 'Reabrir a tarefa' : 'Marcar como feita';
    const marca = t.ev ? `<span class="tev" data-a="date" title="Compromisso${foi ? ' (já passou)' : ''}. Clique para editar." aria-label="Compromisso">${M.uiIc('cal', '📅', { size: 16 })}</span>` : `<input type="checkbox" ${t.done ? 'checked' : ''} title="${feita}" aria-label="${feita}">`;
    return `<div class="task ${t.done ? 'done' : ''} ${t.ev ? 'ev' : ''} ${foi ? 'passou' : ''}" data-id="${esc(t.id)}">${marca}<div class="tcorpo"><span class="tx">${esc(t.text)}</span><span class="tmeta">${hora}${rep}${wait}${ia}${lsTag(t)}${cli ? `<span class="tag" title="Cliente">${M.uiIc("cliente", "👤")} ${esc(cli.nome)}</span>` : ''}${data}${prio}${pular}</span></div><button class="xbtn" data-a="rm" title="Mandar para a lixeira" aria-label="Mandar para a lixeira">${M.uiIc("trash", "🗑️")}</button></div>`;
  }

  M.taskHTML = taskHTML;
  // concluídas: a tela mostra as 12 mais recentes e "Mostrar mais" traz as seguintes, de 30 em 30
  const FEITAS_1 = 12, FEITAS_MAIS = 30;
  const feitasOrd = () => M.db.tasks.filter((t) => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
  M.pages.tasks = () => {
    const v = $('#view'), today = M.today(), u = M.ui;
    const LS = M.opc('taskLists'), lsDe = (t) => (t.lista && LS.find((x) => x.id === t.lista)) || null;
    if (u.tLista && u.tLista !== '_sem' && !LS.some((x) => x.id === u.tLista)) u.tLista = '';
    const naLista = (t) => (!u.tLista || (u.tLista === '_sem' ? !lsDe(t) : t.lista === u.tLista)) && (!u.tAguardando || !!t.aguardando);
    const abertas = M.db.tasks.filter(M.tarefaPendente), open = abertas.filter(naLista), nWait = abertas.filter((t) => !!t.aguardando).length;
    const porLista = u.tAgrupa === 'lista' && LS.length;
    const srt = (a, b) => (dt(a) || '9').localeCompare(dt(b) || '9') || M.prioOrdem(a.prio) - M.prioOrdem(b.prio) || (ht(a) || '99').localeCompare(ht(b) || '99');
    const mod = ehMod();
    const G = porLista ? LS.map((l) => [`ls" style="--hc:${esc(l.color)}`, `${mod ? '' : esc(l.em) + ' '}${esc(l.name)}`, open.filter((t) => t.lista === l.id).sort(srt)]).concat([['none', `${M.uiIc('baixar', '📥', { size: 16 })} Sem lista`, open.filter((t) => !lsDe(t)).sort(srt)]]) : [
      ['late', `${M.uiIc('alerta', '🔥', { size: 16 })} Atrasadas`, open.filter((t) => dt(t) && dt(t) < today).sort(srt)],
      ['today', `${M.uiIc('hoje', '🌞', { size: 16 })} Hoje`, open.filter((t) => dt(t) === today).sort(srt)],
      ['next', `${M.uiIc('cal', '🗓️', { size: 16 })} Próximas`, open.filter((t) => dt(t) > today).sort(srt)],
      ['none', `${M.uiIc('baixar', '📥', { size: 16 })} Sem data`, open.filter((t) => !t.date).sort(srt)],
    ];
    const feitas = u.tAguardando ? [] : feitasOrd().filter(naLista), nF = Math.max(FEITAS_1, u.tasksFeitas || 0), done = feitas.slice(0, nF), resto = feitas.length - done.length;
    v.innerHTML = `
      <div class="tnova">
        <div class="tn-t">${tipoHTML('tTipo')}${M.hint(TIPO_DICA + ' Para criar: 1) escreva (ou fale no microfone). 2) Se quiser, escolha data, hora, prioridade e repetição. 3) Aperte Enter ou clique em Adicionar. Dica: “Pagar conta amanhã” já entra com a data de amanhã.')}</div>
        <div class="tn-l1">
          <input type="text" id="tIn" aria-label="Título da tarefa ou do compromisso" placeholder="Ex. Pagar conta amanhã" autocomplete="off">${M.micBtn('#tIn')}
          <button class="btn" id="tAdd">${M.uiIc("novo", "＋")} Adicionar</button>
        </div>
        ${mod ? `<button type="button" id="tDetalhes" aria-controls="tOpcoes" aria-expanded="false">${M.uiIc('ajustes')} <span>Data, hora e opções</span>${M.uiIc('descer')}</button>` : ''}
        <div class="tn-l2" id="tOpcoes">
          <div class="tn-op"><span class="lbl">${M.uiIc("cal", "📅")} Quando <span id="tQdo">${M.hint('Opcional. Clique em Hoje, em Amanhã ou no calendário para escolher outro dia.')}</span></span>
            <span class="tn-data" id="tDias"><button type="button" class="chip-b" data-d="0">Hoje</button><button type="button" class="chip-b" data-d="1">Amanhã</button><input type="date" id="tDt" title="Escolher outro dia"></span></div>
          <div class="tn-op" id="tOpHr"><span class="lbl">${M.uiIc("relogio", "⏰")} Hora ${M.hint('Opcional. No horário marcado o computador mostra um aviso, mesmo com a aba fechada. Sem data, vale para hoje.')}</span><input type="time" id="tHr" title="Escolher o horário do lembrete"></div>
          <div class="tn-op" id="tOpIni" hidden><span class="lbl">${M.uiIc('historico', '🕘', { size: 15 })} Início ${M.hint('A que horas o compromisso começa. Nesse horário o computador mostra um aviso, mesmo com a aba fechada.')}</span><input type="time" id="tIni" title="Hora em que começa"></div>
          <div class="tn-op" id="tOpFim" hidden><span class="lbl">${M.uiIc('relogio', '🏁', { size: 15 })} Fim ${M.hint(FIM_DICA)}</span><input type="time" id="tFim" title="Hora em que termina (opcional)"></div>
          <div class="tn-op" id="tOpPr"><span class="lbl">${M.uiIc('filtro', '🚦', { size: 15 })} Prioridade ${M.hint(PRIO_DICA)}</span><select id="tPr">${M.opc('taskPrios').map((p) => `<option value="${esc(p.id)}" ${p.id === M.prio('media').id ? 'selected' : ''}>${mod ? '' : esc(p.em) + ' '}${esc(p.name)}</option>`).join('')}</select>${M.opcBtn('taskPrios')}</div>
          ${LS.length ? `<div class="tn-op" id="tOpLs"><span class="lbl">${M.uiIc("pasta", "🗂️")} Lista</span><select id="tLsN"><option value="">${mod ? 'Sem lista' : '📥 Sem lista'}</option>${LS.map((l) => `<option value="${esc(l.id)}" ${u.tLista === l.id ? 'selected' : ''}>${mod ? '' : esc(l.em) + ' '}${esc(l.name)}</option>`).join('')}</select></div>` : ''}
          <div class="tn-op" id="tOpRp"><span class="lbl">${M.uiIc("repetir", "🔁")} Repetir ${M.hint('Para o que volta sempre (ex.: postar todo dia, pagar o aluguel todo mês). Quando você conclui, a próxima já nasce na data certa. Se não der para fazer num dia, use “Pular esta vez” na linha da tarefa. Todo mês: volta sempre no mesmo dia; em mês mais curto, cai no último dia.')}</span><select id="tRp">${M.REP.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></div>
        </div>
        ${diasHTML('tRpD', [], true)}
      </div>
      <div class="tl-barra"><div class="hotbar" id="tLs" data-lab="Lista"><div class="slot ${!u.tLista && !u.tAguardando ? 'on' : ''}" data-l="">${M.uiIc('lista', '🗂️', { size: 15 })} Todas <span class="n">${abertas.length}</span></div>${LS.map((l) => `<div class="slot ${u.tLista === l.id ? 'on' : ''}" data-l="${esc(l.id)}" style="--c:${esc(l.color)}">${mod ? '' : esc(l.em) + ' '}${esc(l.name)} <span class="n">${abertas.filter((t) => t.lista === l.id).length}</span></div>`).join('')}${LS.length ? `<div class="slot ${u.tLista === '_sem' ? 'on' : ''}" data-l="_sem">${M.uiIc('baixar', '📥', { size: 15 })} Sem lista <span class="n">${abertas.filter((t) => !lsDe(t)).length}</span></div>` : ''}<div class="slot ${u.tAguardando ? 'on' : ''}" data-wait="1" tabindex="0" role="button" aria-pressed="${!!u.tAguardando}" title="Mostrar só tarefas marcadas como aguardando retorno">${M.uiIc('relogio', '⏳', { size: 15 })} Aguardando <span class="n">${nWait}</span></div><div class="slot col-mais" data-lnova="1" title="Criar uma lista (projeto ou área)">${M.uiIc('novo', '＋', { size: 14 })} Lista</div></div>
        ${LS.length ? `<div class="task-group-tools"><div class="seg" id="tAg" title="Como agrupar as tarefas"><button data-g="data" class="${porLista ? '' : 'on'}">${M.uiIc("cal", "📅")} Por data</button><button data-g="lista" class="${porLista ? 'on' : ''}">${M.uiIc("lista", "🗂️")} Por lista</button></div>${M.opcBtn('taskLists')}</div>` : ''}</div>
      ${!open.length ? `<div class="empty" style="padding:26px 20px"><div class="big">${u.tAguardando ? M.uiIc('relogio', '⏳', { size: 28 }) : M.uiIc('check', '🎉', { size: 28 })}</div><h3>${u.tAguardando ? 'Nenhuma tarefa aguardando retorno' : 'Nenhuma tarefa pendente'}</h3></div>` : ''}
      <div class="tcols">${G.map(([k, n, L]) => L.length ? `<div class="tgroup ${k}"><h4>${n} <span class="cnt">${L.length}</span>${k === 'late' && L.length > 1 ? '<button type="button" class="btn ghost sm tg-hoje" data-todas-hoje title="Muda a data de todas as atrasadas para hoje, de uma vez (dá para desfazer)">→ Todas para hoje</button>' : ''}</h4>${L.map(taskHTML).join('')}</div>` : '').join('')}
      ${feitas.length ? `<div class="tgroup feitas"><h4>${M.uiIc('tasks', '✅', { size: 15 })} Concluídas <span class="cnt">${feitas.length}</span></h4>${done.map(taskHTML).join('')}
        ${feitas.length > FEITAS_1 ? `<div class="tmais"><small>Mostrando ${done.length} de ${feitas.length}</small>${resto > 0 ? `<button type="button" class="btn ghost sm" id="tMais" title="Traz as ${Math.min(FEITAS_MAIS, resto)} concluídas seguintes">${M.uiIc('descer', '⬇', { size: 14 })} Mostrar mais</button>` : ''}${nF > FEITAS_1 ? `<button type="button" class="btn ghost sm" id="tMenos" title="Volta a mostrar só as ${FEITAS_1} mais recentes">${M.uiIc('subir', '⬆', { size: 14 })} Mostrar menos</button>` : ''}</div>` : ''}</div>` : ''}</div>`;
    const ehEv = () => u.novoTipo === 'e';
    const pintaTipo = () => {
      const e = ehEv();
      const detalhes = $('#tDetalhes');
      if (detalhes) {
        detalhes.hidden = e;
        detalhes.setAttribute('aria-expanded', String(e || !!u.tOpcoes));
      }
      $$('#tTipo button').forEach((b) => b.classList.toggle('on', (b.dataset.k === 'e') === e));
      $('#tIn').placeholder = e ? 'Ex. Reunião com a Ana' : 'Ex. Pagar conta amanhã';
      $('#tOpHr').hidden = $('#tOpPr').hidden = $('#tOpRp').hidden = $('#tQdo').hidden = e;
      $('#tOpIni').hidden = $('#tOpFim').hidden = !e;
      $('#tRpD').hidden = e || $('#tRp').value !== 'dias';
    };
    const add = () => {
      const i = $('#tIn'), ev = ehEv(), hora = ev ? $('#tIni').value : $('#tHr').value, rep = ev ? '' : $('#tRp').value;
      if (rep === 'dias' && !novosDias.length) return M.falta($('#tRpD'), '🗓️ Escolha pelo menos um dia da semana');
      const p = M.parseTask(i.value);
      if (!p.text) return M.falta(i, ev ? '✍️ Escreva o compromisso primeiro (ou fale no 🎙️)' : '✍️ Escreva a tarefa primeiro (ou fale no 🎙️)');
      if (ev && !evValido($('#tDt'), p.date || $('#tDt').value, $('#tIni'), $('#tFim'))) return;
      const t = M.addTask(i.value, $('#tDt').value, ev ? 'media' : $('#tPr').value);
      if (hora) t.hora = hora;
      if (ev) { t.ev = true; if ($('#tFim').value) t.timeEnd = $('#tFim').value; }
      if (rep) t.rep = rep;
      if ($('#tLsN') && $('#tLsN').value) t.lista = $('#tLsN').value;
      if (rep === 'dias') { t.repDias = novosDias.slice(); if (!t.date) t.date = proxDia(M.today(), t.repDias, true); }
      if ((hora || rep) && !t.date) t.date = M.today(); // lembrete e repetição precisam de um dia
      fixaRepDia(t);
      M.save(); M.toast(ev ? evAviso(t) : '✅ Tarefa criada'); M.render(); $('#tIn').focus();
    };
    const novosDias = [new Date().getDay()];
    $$('#tRpD .chip-b').forEach((b) => b.classList.toggle('on', novosDias.includes(+b.dataset.i)));
    ligaDias($('#tRpD'), novosDias);
    $('#tRp').onchange = () => { $('#tRpD').hidden = $('#tRp').value !== 'dias'; };
    // no celular o teclado não abre sozinho (cobria a tela inteira ao entrar em Tarefas): só com mouse o campo já vem pronto
    const comMouse = matchMedia('(hover: hover) and (pointer: fine)').matches;
    $('#tTipo').onclick = (e) => { const b = e.target.closest('[data-k]'); if (!b) return; u.novoTipo = b.dataset.k; SFX.play('click'); pintaTipo(); if (comMouse) $('#tIn').focus(); };
    pintaTipo();
    const detalhes = $('#tDetalhes');
    if (detalhes) {
      detalhes.onclick = () => {
        u.tOpcoes = !u.tOpcoes;
        detalhes.setAttribute('aria-expanded', String(u.tOpcoes));
      };
      const resumo = () => {
        const campo = (id) => $(id)?.selectedOptions[0]?.textContent;
        const data = $('#tDt').value, hora = $('#tHr').value;
        const extras = [data && M.fmtDate(data), hora, $('#tPr').value !== M.prio('media').id && campo('#tPr'),
          $('#tLsN')?.value && campo('#tLsN'), $('#tRp').value && campo('#tRp')];
        detalhes.querySelector('span:not(.mc-icon,.mc-voxel)').textContent = extras.filter(Boolean).join(' · ') || 'Data, hora e opções';
      };
      $('#tOpcoes').addEventListener('change', resumo);
      resumo();
    }
    $('#tAdd').onclick = add;
    $('#tIn').onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) add(); };
    // o botão fica apagado enquanto o campo está vazio: deixa claro que primeiro se escreve
    const pintaBtn = () => $('#tAdd').classList.toggle('apagado', !$('#tIn').value.trim());
    $('#tIn').oninput = pintaBtn; pintaBtn();
    const pintaDias = () => { const d = $('#tDt').value; $$('#tDias .chip-b').forEach((b) => b.classList.toggle('on', d === M.addDays(M.today(), +b.dataset.d))); };
    $('#tDias').onclick = (e) => { const b = e.target.closest('.chip-b'); if (!b) return; const d = M.addDays(M.today(), +b.dataset.d); $('#tDt').value = $('#tDt').value === d ? '' : d; SFX.play('click'); $('#tDt').dispatchEvent(new Event('change', { bubbles: true })); };
    $('#tDt').onchange = pintaDias;
    if ($('#tMais')) $('#tMais').onclick = () => { u.tasksFeitas = nF + FEITAS_MAIS; SFX.play('click'); M.render(); };
    if ($('#tMenos')) $('#tMenos').onclick = () => { u.tasksFeitas = 0; SFX.play('click'); M.render(); };
    if (comMouse) $('#tIn').focus();
    $('#tLs').onclick = (e) => { const x = e.target.closest('[data-l],[data-lnova],[data-wait]'); if (!x) return; if (x.dataset.lnova) return M.opcEditar('taskLists', null, { criou: (l) => { u.tLista = l.id; } }); if (x.dataset.wait) { u.tAguardando = !u.tAguardando; SFX.play('click'); M.render(); return; } u.tLista = x.dataset.l; if (!u.tLista) u.tAguardando = false; SFX.play('click'); M.render(); };
    const listas = $('#tLs');
    for (const opcao of listas.querySelectorAll('.slot')) {
      opcao.tabIndex = 0;
      opcao.setAttribute('role', 'button');
      if (opcao.hasAttribute('data-lnova')) opcao.setAttribute('aria-label', 'Criar lista');
      else opcao.setAttribute('aria-pressed', String(opcao.classList.contains('on')));
    }
    listas.onkeydown = (evento) => {
      if (evento.key !== 'Enter' && evento.key !== ' ') return;
      const opcao = evento.target.closest('.slot');
      if (!opcao) return;
      evento.preventDefault();
      const indice = [...listas.children].indexOf(opcao);
      opcao.click();
      if (!M.modalOpen()) $('#tLs')?.children[indice]?.focus();
    };
    if ($('#tAg')) $('#tAg').onclick = (e) => { const b = e.target.closest('[data-g]'); if (!b) return; u.tAgrupa = b.dataset.g; SFX.play('click'); M.render(); };
    v.onclick = (e) => {
      if (e.target.closest('[data-todas-hoje]')) { // remarcar as atrasadas numa gravação só (um Desfazer volta todas)
        const hoje = M.today(), L = M.db.tasks.filter((t) => M.tarefaPendente(t) && t.date && dt(t) < hoje);
        L.forEach((t) => { t.date = hoje; fixaRepDia(t); });
        M.save(); SFX.play('click'); M.render(); M.toast(`📅 ${L.length} tarefa${L.length > 1 ? 's' : ''} para hoje`);
        return;
      }
      const row = e.target.closest('.task'); if (!row) return;
      const t = M.db.tasks.find((x) => x.id === row.dataset.id); if (!t) return;
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (e.target.type === 'checkbox') M.toggleTask(t, e);
      else if (a === 'rm') M.trashTask(t);
      else if (a === 'prio') { t.prio = M.proxPrio(t.prio); M.save(); SFX.play('click'); M.render(); }
      else if (a === 'date') editTask(t);
      else if (e.target.classList.contains('tx')) editTask(t);
    };
  };

  // vai para a tela de Tarefas e abre a janela de edição daquela tarefa (a busca global usa). Devolve false se ela não existe mais.
  M.abrirTarefa = (id) => {
    const t = M.db.tasks.find((x) => x.id === id);
    if (!t) { M.toast('🤷 Essa tarefa não existe mais. Veja se ela está na Lixeira.'); return false; }
    // concluída antiga: abre a lista de concluídas até ela aparecer
    if (t.done) { const i = feitasOrd().findIndex((x) => x.id === id); if (i >= Math.max(FEITAS_1, M.ui.tasksFeitas || 0)) M.ui.tasksFeitas = FEITAS_1 + Math.ceil((i + 1 - FEITAS_1) / FEITAS_MAIS) * FEITAS_MAIS; }
    M.go('tasks');
    const row = $$('#view .task').find((r) => r.dataset.id === id);
    if (row) { row.classList.add('achada'); row.scrollIntoView({ block: 'center' }); }
    editTask(t);
    return true;
  };

  function editTask(t, depois) {
    if (!t) return;
    const C = M.db.clients || [];
    const temIaLista = typeof M.iaSessoesListar === 'function';
    const iaOriginal = t.iaSessao || '', esperaOriginal = !!t.aguardando;
    let ev = !!t.ev, iaKeep = iaOriginal;
    const m = M.modal(`<div class="modal-h"><h2 id="eTit">Editar tarefa</h2><button class="icon-btn" id="x" title="Fechar" aria-label="Fechar">${M.uiIc("fechar", "✕")}</button></div><div class="modal-b">
      ${t.done ? '' : `<div class="tn-t">${tipoHTML('eTipo')}${M.hint(TIPO_DICA)}</div>`}
      <div class="com-mic"><input type="text" id="et" value="${esc(t.text)}">${M.micBtn('#et')}</div>
      <div class="row"><div class="fld"><label>Data</label><input type="date" id="ed" value="${M.dia(t.date)}">${M.cru(t.date, M.dia(t.date))}</div><div class="fld"><label id="ehT">Lembrete ${M.hint('No horário, aparece um aviso no computador (mesmo com a aba fechada). Precisa ter data.')}</label><label id="ehE" hidden>Início ${M.hint('A que horas começa. Nesse horário aparece um aviso no computador, mesmo com a aba fechada.')}</label><input type="time" id="eh" value="${M.hhmm(t.hora)}">${M.cru(t.hora, M.hhmm(t.hora))}</div><div class="fld" id="eFF" hidden><label>Fim ${M.hint(FIM_DICA)}</label><input type="time" id="ef" value="${M.hhmm(t.timeEnd)}">${M.cru(t.timeEnd, M.hhmm(t.timeEnd))}</div></div>
      <div class="row" id="eRowR"><div class="fld"><label>Repetir ${M.hint('Quando você conclui, a próxima já nasce na data certa.')}</label><select id="er">${M.REP.map(([k, n]) => `<option value="${k}" ${k === (t.rep || '') ? 'selected' : ''}>${n}</option>`).join('')}</select></div><div class="fld"><label>Prioridade ${M.hint(PRIO_DICA)}</label><select id="ep">${M.opc('taskPrios').map((p) => `<option value="${esc(p.id)}" ${p.id === M.prio(t.prio).id ? 'selected' : ''}>${esc(p.em)} ${esc(p.name)}</option>`).join('')}</select></div></div>
      ${diasHTML('erD', t.repDias || [], t.rep !== 'dias')}
      <div class="rep-nota" id="eNota" hidden></div>
      ${t.rep && !t.done && !t.ev ? `<div class="rep-acoes" id="eRepB"><button type="button" class="btn ghost sm" id="epu" title="A tarefa vai para a próxima data, sem contar como concluída e sem dar XP">${M.uiIc('proxima', '⏭', { size: 15 })} Pular esta vez</button><button type="button" class="btn ghost sm" id="eer" title="Salva e encerra a repetição: a tarefa continua na lista, mas não volta mais depois de concluída">⏹ Encerrar repetição</button></div>` : ''}
      <div class="cfg-row" id="eWaitRow" style="border:0;padding:0"><span class="l" style="font-size:13px">⏳ Aguardando retorno / resposta</span>${M.sw('eWait', esperaOriginal, 'Aguardando retorno / resposta')}</div>
      ${M.opc('taskLists').length ? `<div class="fld"><label>${M.uiIc("pasta", "🗂️")} Lista</label><select id="els"><option value="">📥 Sem lista</option>${M.opc('taskLists').map((l) => `<option value="${esc(l.id)}" ${l.id === t.lista ? 'selected' : ''}>${esc(l.em)} ${esc(l.name)}</option>`).join('')}</select></div>` : ''}
      ${C.length ? `<div class="fld"><label>Cliente</label><select id="ec"><option value="">— nenhum —</option>${C.map((c) => `<option value="${c.id}" ${c.id === t.client ? 'selected' : ''}>${esc(c.nome || 'Sem nome')}</option>`).join('')}</select></div>` : ''}
      ${temIaLista ? `<div class="fld" id="eIaRow"><label for="eIaSessao">🤖 Sessão de IA vinculada</label><select id="eIaSessao"><option value="">— nenhuma —</option>${t.iaSessao ? `<option value="${esc(t.iaSessao)}" selected>🤖 ${esc(t.iaTitulo || t.iaSessao)}</option>` : ''}</select></div>`
        : (t.iaSessao ? `<div class="fld" id="eIaRow"><label>🤖 Sessão de IA vinculada</label><div class="row" style="align-items:center;gap:8px"><span class="tag tia" id="eIaLabel">🤖 ${esc(t.iaTitulo || t.iaSessao)}</span><button type="button" class="btn ghost sm" id="eIaSolta" style="flex:none" title="Remover vínculo com a sessão de IA">✕ Desvincular</button></div></div>` : '')}
      <div class="row" style="justify-content:space-between"><button class="btn danger" id="dl" style="flex:none">${M.uiIc("trash", "🗑️")} Lixeira</button><button class="btn" id="ok" style="flex:none">${M.uiIc("check", "✔")} Salvar</button></div></div>`, { small: true });
    $('#x', m).onclick = () => { M.closeModal(); if (depois) depois(); };
    $('#et', m).focus();
    const eDias = (t.repDias || []).slice();
    if (!eDias.length) eDias.push(t.date ? dowDe(t.date) : new Date().getDay());
    $$('#erD .chip-b', m).forEach((b) => b.classList.toggle('on', eDias.includes(+b.dataset.i)));
    ligaDias($('#erD', m), eDias);
    const iaMapa = new Map();
    if (temIaLista && $('#eIaSessao', m)) {
      Promise.resolve().then(() => M.iaSessoesListar()).then((L) => {
        const sel = $('#eIaSessao', m); if (!sel || !sel.isConnected) return;
        const atual = sel.value;
        const arr = Array.isArray(L) ? L : [];
        arr.forEach((s) => {
          const id = s && (s.id || s.sid); if (!id) return;
          iaMapa.set(id, s.title || s.titulo || s.name || id);
        });
        const opts = ['<option value="">— nenhuma —</option>'];
        arr.forEach((s) => {
          const id = s && (s.id || s.sid); if (!id) return;
          const nm = iaMapa.get(id);
          opts.push(`<option value="${esc(id)}" ${id === atual ? 'selected' : ''}>🤖 ${esc(nm)}</option>`);
        });
        if (atual && !arr.some((s) => (s && (s.id || s.sid)) === atual)) {
          opts.push(`<option value="${esc(atual)}" selected>🤖 ${esc((atual === iaOriginal && t.iaTitulo) || atual)}</option>`);
        }
        sel.innerHTML = opts.join('');
      }).catch(() => {});
    }
    // o que está na janela agora, para saber se a pessoa mudou algo
    const foto = () => [ev, $('#et', m).value, $('#ed', m).value, $('#eh', m).value, $('#ef', m).value, $('#er', m).value, $('#ep', m).value, $('#eWait', m) ? $('#eWait', m).checked : false, $('#eIaSessao', m) ? $('#eIaSessao', m).value : iaKeep, $('#ec', m) ? $('#ec', m).value : '', $('#els', m) ? $('#els', m).value : '', eDias.slice().sort()].join('|');
    // trocar o tipo ou os dias da semana também conta como mudança para o aviso de "não salvou" (ui.js só vê campos de digitar)
    const tocou = () => $('#et', m).dispatchEvent(new Event('change', { bubbles: true }));
    if ($('#eIaSolta', m)) $('#eIaSolta', m).onclick = () => { iaKeep = ''; $('#eIaRow', m).hidden = true; SFX.play('click'); tocou(); };
    // dia em que a repetição mensal volta: o guardado, se a data não mudou; senão o dia da data escolhida
    const diaRep = () => { const d = $('#ed', m).value; return (t.rep === 'mes' && d === M.dia(t.date) && t.repDia) || diaDe(d) || new Date().getDate(); };
    const pinta = () => {
      const rep = ev ? '' : $('#er', m).value, n = $('#eNota', m);
      $('#eTit', m).textContent = ev ? 'Editar compromisso' : 'Editar tarefa';
      $$('#eTipo button', m).forEach((b) => b.classList.toggle('on', (b.dataset.k === 'e') === ev));
      $('#ehT', m).hidden = ev; $('#ehE', m).hidden = $('#eFF', m).hidden = !ev; $('#eRowR', m).hidden = ev;
      if ($('#eWaitRow', m)) $('#eWaitRow', m).hidden = ev;
      $('#erD', m).hidden = rep !== 'dias';
      if ($('#eRepB', m)) $('#eRepB', m).hidden = ev;
      n.textContent = ev && t.rep ? '🔁 Compromisso não repete: ao salvar, a repetição desta tarefa acaba.' : rep === 'mes' ? `🔁 Volta todo dia ${diaRep()}. Em mês mais curto, cai no último dia.` : '';
      n.hidden = !n.textContent;
    };
    if ($('#eTipo', m)) $('#eTipo', m).onclick = (e) => { const b = e.target.closest('[data-k]'); if (!b) return; ev = b.dataset.k === 'e'; SFX.play('click'); pinta(); tocou(); };
    $('#erD', m).addEventListener('click', tocou);
    $('#er', m).onchange = pinta; $('#ed', m).onchange = pinta;
    pinta();
    const antes = foto();
    // fimRep = true: salva e encerra a repetição (a tarefa fica)
    const ok = (fimRep) => {
      const data = M.mantem($('#ed', m), t.date), rep = ev || fimRep ? '' : $('#er', m).value;
      if (rep === 'dias' && !eDias.length) return M.falta($('#erD', m), '🗓️ Escolha pelo menos um dia da semana');
      if (ev && !evValido($('#ed', m), data, $('#eh', m), $('#ef', m))) return;
      const manter = t.rep === 'mes' && rep === 'mes' && data === t.date;
      t.text = $('#et', m).value.trim() || t.text; t.date = data; t.hora = M.mantem($('#eh', m), t.hora); t.rep = rep;
      const fimEv = M.mantem($('#ef', m), t.timeEnd);
      if (ev) { t.ev = true; delete t.aguardando; if (fimEv) t.timeEnd = fimEv; else delete t.timeEnd; }
      else {
        delete t.ev; delete t.timeEnd; t.prio = $('#ep', m).value;
        const espera = $('#eWait', m).checked;
        if (espera !== esperaOriginal) { if (espera) t.aguardando = true; else delete t.aguardando; }
      }
      if (t.rep === 'dias') { t.repDias = eDias.slice(); if (!t.date) t.date = proxDia(M.today(), t.repDias, true); } else delete t.repDias;
      if (t.rep && !t.date) t.date = M.today();
      fixaRepDia(t, manter);
      if ($('#ec', m)) t.client = $('#ec', m).value;
      if ($('#els', m)) { if ($('#els', m).value) t.lista = $('#els', m).value; else delete t.lista; }
      const sid = $('#eIaSessao', m)?.value ?? iaKeep;
      if (sid !== iaOriginal) {
        if (sid) { t.iaSessao = sid; t.iaTitulo = iaMapa.get(sid) || sid; }
        else { delete t.iaSessao; delete t.iaTitulo; }
      }
      M.save();
      if (fimRep) M.toast('⏹ Repetição encerrada. A tarefa continua na lista.');
      M.closeModal(); M.render(); if (depois) depois();
    };
    $('#ok', m).onclick = () => ok(); $('#et', m).onkeydown = (e) => { if (e.key === 'Enter') ok(); };
    if ($('#eer', m)) $('#eer', m).onclick = () => ok(true);
    // pular mexe na data: se há mudança sem salvar na janela, pede para salvar antes (para não perder o que foi digitado)
    if ($('#epu', m)) $('#epu', m).onclick = () => { if (foto() !== antes) return M.falta($('#ok', m), '✍️ Salve primeiro o que você mudou, depois pule'); M.closeModal(); M.pularTask(t); if (depois) depois(); };
    $('#dl', m).onclick = () => { M.closeModal(); M.trashTask(t); if (depois) depois(); };
  }
  M.editTask = editTask;

  // ----- calendário -----
  // resumo da rotina no dia (quantos hábitos foram cumpridos)
  const rotDia = (k, today) => {
    if (!M.rotinaDia || k > today) return '';
    const r = M.rotinaDia(k); if (!r.total) return '';
    const nv = r.feitos === 0 ? 0 : Math.max(1, Math.round((r.feitos / r.total) * 4));
    return `<span class="rot-chip n${nv}" title="Rotina: ${r.feitos} de ${r.total} hábito${r.total > 1 ? 's' : ''} cumprido${r.feitos === 1 ? '' : 's'}">${M.uiIc('rot', '🎯', { size: 15 })} ${r.feitos}/${r.total}</span>`;
  };
  // tarefa ou compromisso dentro do dia. Compromisso mostra 📅 e a faixa de horário; o que já passou fica mais apagado, mas continua ali
  const chipHTML = (t) => {
    const foi = M.evPassou(t);
    const dica = (t.ev ? '📅 ' + M.faixaHora(t) + (foi ? ' (já passou)' : '') + ' · ' : t.hora ? '⏰ ' + t.hora + ' · ' : '') + t.text;
    return `<div class="chip ${t.ev ? 'ev' : 'pr'} ${t.done ? 'done' : ''} ${foi ? 'passou' : ''}" ${t.ev ? '' : `style="--pc:${esc(M.prio(t.prio).color)}"`} draggable="true" data-t="${esc(t.id)}" title="${esc(dica)}">${t.ev ? `<span class="ch-e">${M.uiIc('cal', '📅', { size: 15 })} </span><span class="ch-h">${esc(t.hora || '')}${t.hora && t.timeEnd ? `<span class="ch-fim">–${esc(t.timeEnd)}</span>` : ''}</span> ` : ''}${esc(t.text)}</div>`;
  };
  const agendaChipHTML = (t) => {
    const foi = M.evPassou(t);
    const hTxt = t.ev ? `📅 ${M.faixaHora(t)}` : M.hhmm(t.hora) ? `⏰ ${t.hora}` : '';
    const dica = (t.ev ? '📅 ' + M.faixaHora(t) + (foi ? ' (já passou)' : '') + ' · ' : M.hhmm(t.hora) ? '⏰ ' + t.hora + ' · ' : '') + t.text;
    return `<div class="chip ${t.ev ? 'ev' : 'pr'} ${t.done ? 'done' : ''} ${foi ? 'passou' : ''}" ${t.ev ? '' : `style="--pc:${esc(M.prio(t.prio).color)}"`} data-t="${esc(t.id)}" tabindex="0" role="button" title="${esc(dica)}">${hTxt ? `<span class="ch-h">${esc(hTxt)}</span>` : ''}<span>${esc(t.text)}</span>${t.aguardando && !t.ev ? '<span class="tag twait">⏳ aguardando</span>' : ''}</div>`;
  };
  M.pages.cal = () => {
    const u = M.ui; if (!u.calMonth) { const n = new Date(); u.calMonth = [n.getFullYear(), n.getMonth()]; }
    u.calModo = u.calModo === 'agenda' ? 'agenda' : 'mes';
    u.calDias = [7, 14, 30].includes(u.calDias) ? u.calDias : 14;
    const [Y, Mo] = u.calMonth, first = new Date(Y, Mo, 1), start = new Date(Y, Mo, 1 - first.getDay());
    const title = first.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    const dataCompleta = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' });
    const days = [];
    for (let i = 0; i < 42; i++) { const d = new Date(start); d.setDate(start.getDate() + i); days.push(d); }
    const today = M.today();
    const v = $('#view');
    // o que aparece nos dias: a pessoa liga e desliga (settings.calVer, cada aparelho do seu jeito)
    const cv = Object.assign({ tarefas: true, comp: true, feitas: true, contas: true, habitos: true, itens: true }, M.db.settings.calVer || {});
    const CV = [['tarefas', `${M.uiIc('tasks', '✅', { size: 16 })} Tarefas`], ['comp', `${M.uiIc('cal', '📅', { size: 16 })} Compromissos`], ['feitas', `${M.uiIc('check', '✔', { size: 16 })} Concluídas`], ['contas', `${M.uiIc('fin', '💰', { size: 16 })} Contas`], ['habitos', `${M.uiIc('rot', '🎯', { size: 16 })} Hábitos`], ['itens', `${M.uiIc('lib', '📦', { size: 16 })} Itens com data`]];
    const contasValidas = M.valem('fin');
    const diaItens = (k) => {
      const ts = M.db.tasks.filter((t) => dt(t) === k && (t.ev ? cv.comp : cv.tarefas) && (cv.feitas || !t.done)).sort((a, b) => (ht(a) || '99').localeCompare(ht(b) || '99'));
      const its = cv.itens ? M.db.items.filter((i) => M.dia(i.date) === k) : [];
      const fs = cv.contas ? (M.db.fin || []).filter((f) => FIN_CALC.emAberto(f) && f.data === k && contasValidas.has(f.id)) : [];
      const rot = cv.habitos ? rotDia(k, today) : '';
      return { ts, its, fs, rot };
    };
    const finChip = (f) => { const falta = FIN_CALC.faltaCentavos(f) / 100; return `<div class="chip fin ${esc(f.tipo)}" data-f="${esc(f.id)}" tabindex="0" role="button" title="${f.tipo === 'saida' ? 'A pagar' : 'A receber'}: ${esc(f.desc || 'lançamento')} · ${M.reais ? M.reais(falta) : falta}">${M.uiIc(f.tipo === 'saida' ? 'saida' : 'fin', f.tipo === 'saida' ? '🔻' : '💰', { size: 14 })} ${esc(f.desc || (f.tipo === 'saida' ? 'Conta' : 'Receber'))}${u.calModo === 'agenda' && M.reais ? ` <small style="color:var(--dim)">· ${esc(M.reais(falta))}</small>` : ''}</div>`; };
    const itChip = (i) => `<div class="chip it" style="--c:${M.type(i.type).color}" data-i="${i.id}" tabindex="0" role="button" title="${esc(i.title)}">${ehMod() ? M.uiIc(({ '📚': 'livro', '✨': 'ia', '🔗': 'link' })[M.type(i.type).em] || 'arquivo', M.type(i.type).em, { size: 13 }) : M.type(i.type).em} ${esc(i.title || 'Sem título')}</div>`;
    const agendaHTML = () => {
      const blocos = [];
      let extras = 0;
      for (let i = 0; i < u.calDias; i++) {
        const k = M.addDays(today, i), { ts, its, fs, rot } = diaItens(k);
        const tem = ts.length + its.length + fs.length > 0 || !!rot;
        if (i > 0 && !tem) continue;
        if (i > 0 && tem) extras++;
        const dt = new Date(k + 'T12:00:00');
        const sem = dt.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' });
        const cab = i === 0 ? `Hoje · ${sem}` : i === 1 ? `Amanhã · ${sem}` : sem;
        const vazio = !ts.length && !its.length && !fs.length;
        blocos.push(`<div class="cal-dia-ag ${k === today ? 'today' : ''}" data-d="${k}"><div class="cal-dia-h"><b>${esc(cab)}</b>${rot}<button type="button" class="btn ghost sm cal-dia-add" data-add-dia="${k}" title="Adicionar em ${M.fmtDate(k)}" aria-label="Adicionar em ${M.fmtDate(k)}">＋</button></div><div class="cal-dia-its">${ts.map(agendaChipHTML).join('')}${fs.map(finChip).join('')}${its.map(itChip).join('')}${vazio ? '<div class="cal-ag-vazio">Nada marcado para hoje.</div>' : ''}</div></div>`);
      }
      if (!extras) blocos.push(`<div class="cal-ag-vazio" style="padding:4px 2px">Nenhum outro item nos próximos ${u.calDias} dias.</div>`);
      return `<div class="cal-agenda">${blocos.join('')}</div>`;
    };
    const mesHTML = () => `<div class="cal-scroll" tabindex="0" role="region" aria-label="Grade mensal do calendário"><div class="cal">${['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'].map((d) => `<div class="dow">${d}</div>`).join('')}${days.map((d) => {
      const k = M.ymd(d), { ts, its, fs, rot } = diaItens(k);
      return `<div class="day ${d.getMonth() !== Mo ? 'out' : ''} ${k === today ? 'today' : ''} ${d.getDay() % 6 === 0 ? 'we' : ''}" data-d="${k}" ${k === today ? 'aria-current="date"' : ''}><time class="dn" datetime="${k}" aria-label="${esc(dataCompleta.format(d))}">${d.getDate()}</time>${rot}${ts.map(chipHTML).join('')}${fs.map(finChip).join('')}${its.map(itChip).join('')}</div>`;
    }).join('')}</div></div>`;
    const topoEsq = u.calModo === 'agenda'
      ? `<h3>Agenda · próximos ${u.calDias} dias</h3><div class="seg" id="calJanela" role="group" aria-label="Período da agenda" title="Janela da agenda">${[7, 14, 30].map((d) => `<button type="button" data-d="${d}" aria-pressed="${u.calDias === d}" class="${u.calDias === d ? 'on' : ''}">${d} dias</button>`).join('')}</div>`
      : `<button class="icon-btn" id="cp" aria-label="Mês anterior">${M.uiIc("voltar", "‹")}</button><h3>${title}</h3><button class="icon-btn" id="cn" aria-label="Próximo mês">${M.uiIc("avancar", "›")}</button><button class="btn ghost sm" id="ct">Hoje</button>`;
    v.innerHTML = `<div class="cal-h">${topoEsq}<div class="cal-h-dir">${M.hint('Clique em um dia para adicionar uma tarefa ou um compromisso (com hora de início e fim). Arraste para outro dia para remarcar. O compromisso que já passou continua no dia, mais apagado.')}<div class="seg" id="calModo" role="group" aria-label="Modo do calendário" title="Modo do calendário"><button type="button" data-m="mes" aria-pressed="${u.calModo === 'mes'}" class="${u.calModo === 'mes' ? 'on' : ''}">${M.uiIc('cal', '🗓️', { size: 16 })} Mês</button><button type="button" data-m="agenda" aria-pressed="${u.calModo === 'agenda'}" class="${u.calModo === 'agenda' ? 'on' : ''}">${M.uiIc('lista', '📋', { size: 16 })} Agenda</button></div><button type="button" class="btn ghost sm" id="calIcs" aria-label="Exportar calendário em .ics" title="Baixar tarefas e compromissos com data em arquivo .ics para Google Calendar, Apple ou Outlook">${M.uiIc('baixar', '📅', { size: 16 })} <span>Exportar<span class="cal-ext"> .ics</span></span></button></div></div>
      <div class="cal-ver" id="calVer" role="group" aria-label="O que mostrar no calendário"><span class="lbl">Mostrar:</span>${CV.map(([k, n]) => `<button type="button" class="chip-b ${cv[k] ? 'on' : ''}" data-cv="${k}" aria-pressed="${!!cv[k]}">${n}</button>`).join('')}</div>
      ${u.calModo === 'agenda' ? agendaHTML() : mesHTML()}`;
    const go = (n) => { const d = new Date(Y, Mo + n, 1); u.calMonth = [d.getFullYear(), d.getMonth()]; M.render(); };
    if ($('#cp')) $('#cp').onclick = () => go(-1);
    if ($('#cn')) $('#cn').onclick = () => go(1);
    if ($('#ct')) $('#ct').onclick = () => { u.calMonth = null; M.render(); };
    $('#calModo').onclick = (e) => { const b = e.target.closest('[data-m]'); if (!b) return; u.calModo = b.dataset.m; SFX.play('click'); M.render(); };
    if ($('#calJanela')) $('#calJanela').onclick = (e) => { const b = e.target.closest('[data-d]'); if (!b) return; u.calDias = +b.dataset.d; SFX.play('click'); M.render(); };
    $('#calIcs').onclick = async () => {
      try {
        const { gerarICS } = await import('/ics.mjs');
        const lista = (M.db.tasks || []).filter((t) => /^\d{4}-\d{2}-\d{2}$/.test(t.date || '') && (cv.feitas || !t.done));
        if (!lista.length) return M.toast('📅 Nenhuma tarefa ou compromisso com data para exportar');
        const ics = gerarICS(lista, { incluirFeitas: cv.feitas });
        if (!ics.includes('BEGIN:VEVENT')) return M.toast('📅 Nenhuma tarefa ou compromisso com data válida para exportar');
        const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `myloot-agenda-${M.today()}.ics`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 1500);
        SFX.play('done');
        M.toast('📅 Agenda exportada (.ics)');
      } catch (err) {
        SFX.play('error');
        M.toast('⚠️ Não foi possível exportar o .ics: ' + err.message);
      }
    };
    $('#calVer').onclick = (e) => { const b = e.target.closest('[data-cv]'); if (!b) return; M.db.settings.calVer = Object.assign({}, cv, { [b.dataset.cv]: !cv[b.dataset.cv] }); M.save(); SFX.play('click'); M.render(); };
    let drag = null;
    v.onclick = (e) => {
      const addDia = e.target.closest('[data-add-dia]');
      if (addDia) return quickAdd(addDia.dataset.addDia);
      const chip = e.target.closest('.chip');
      if (chip && chip.dataset.i) return M.openItem(chip.dataset.i);
      if (chip && chip.dataset.f) { const f = (M.db.fin || []).find((x) => x.id === chip.dataset.f); if (f && M.finEditar) return M.finEditar(f); }
      if (chip && chip.dataset.t) { const t = M.db.tasks.find((x) => x.id === chip.dataset.t); return editTask(t); }
      const day = e.target.closest('.day'); if (day) quickAdd(day.dataset.d);
    };
    if (u.calModo === 'agenda') v.querySelectorAll('.cal-dia-its [role=button]').forEach((chip) => {
      chip.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); chip.click(); } };
    });
    v.ondragstart = (e) => { const c = e.target.closest('[data-t]'); if (c) { drag = c.dataset.t; e.dataTransfer.setData('text/x-myloot', drag); } };
    v.ondragover = (e) => { const d = e.target.closest('.day'); if (d && drag) { e.preventDefault(); $$('.day.over').forEach((x) => x.classList.remove('over')); d.classList.add('over'); } };
    v.ondrop = (e) => {
      const d = e.target.closest('.day'); if (!d || !drag) return;
      e.preventDefault(); e.stopPropagation();
      const t = M.db.tasks.find((x) => x.id === drag); drag = null;
      // remarcar uma repetição mensal muda também o dia em que ela volta
      if (t && dt(t) !== d.dataset.d) { t.date = d.dataset.d; fixaRepDia(t); M.save(); SFX.play('drop'); M.toast((t.ev ? '📅 Compromisso remarcado para ' : '📅 Remarcada para ') + M.fmtDate(t.date)); }
      M.render();
    };
    v.ondragend = () => { drag = null; };
  };

  // janela do dia no calendário: cria tarefa ou compromisso naquela data
  function quickAdd(date) {
    const u = M.ui;
    const m = M.modal(`<div class="modal-h"><h2 id="qTit">Nova tarefa · ${M.fmtDate(date)}</h2><button class="icon-btn" id="x" title="Fechar" aria-label="Fechar">${M.uiIc("fechar", "✕")}</button></div><div class="modal-b">
      <div class="tn-t">${tipoHTML('qTipo')}${M.hint(TIPO_DICA)}</div>
      <div class="com-mic"><input type="text" id="qt" placeholder="O que precisa ser feito?">${M.micBtn('#qt')}</div>
      <div class="row" id="qRowT"><div class="fld"><label>Prioridade ${M.hint(PRIO_DICA)}</label><select id="qp">${M.opc('taskPrios').map((p) => `<option value="${esc(p.id)}" ${p.id === M.prio('media').id ? 'selected' : ''}>${esc(p.em)} ${esc(p.name)}</option>`).join('')}</select></div><div class="fld"><label>Hora ${M.hint('Opcional. No horário marcado o computador mostra um aviso.')}</label><input type="time" id="qh"></div></div>
      <div class="row" id="qRowE" hidden><div class="fld"><label>Início ${M.hint('A que horas começa. Nesse horário o computador mostra um aviso.')}</label><input type="time" id="qi"></div><div class="fld"><label>Fim ${M.hint(FIM_DICA)}</label><input type="time" id="qf"></div></div>
      <div class="row" style="justify-content:flex-end"><button class="btn" id="qa" style="flex:none">${M.uiIc("novo", "＋")} Adicionar</button></div></div>`, { small: true });
    $('#x', m).onclick = M.closeModal;
    const ehEv = () => u.novoTipo === 'e';
    const pinta = () => {
      const e = ehEv();
      $$('#qTipo button', m).forEach((b) => b.classList.toggle('on', (b.dataset.k === 'e') === e));
      $('#qTit', m).textContent = (e ? 'Novo compromisso · ' : 'Nova tarefa · ') + M.fmtDate(date);
      $('#qt', m).placeholder = e ? 'Qual é o compromisso? (ex.: Reunião com a Ana)' : 'O que precisa ser feito?';
      $('#qRowT', m).hidden = e; $('#qRowE', m).hidden = !e;
    };
    $('#qTipo', m).onclick = (e) => { const b = e.target.closest('[data-k]'); if (!b) return; u.novoTipo = b.dataset.k; SFX.play('click'); pinta(); $('#qt', m).focus(); };
    pinta(); $('#qt', m).focus();
    const ok = () => {
      const ev = ehEv(), q = $('#qt', m);
      if (!M.parseTask(q.value).text) return M.falta(q, ev ? '✍️ Escreva o compromisso primeiro' : '✍️ Escreva a tarefa primeiro');
      if (ev && !evValido(q, date, $('#qi', m), $('#qf', m))) return;
      const t = M.addTask(q.value, date, ev ? 'media' : $('#qp', m).value);
      if (ev) { t.ev = true; t.hora = $('#qi', m).value; if ($('#qf', m).value) t.timeEnd = $('#qf', m).value; }
      else if ($('#qh', m).value) t.hora = $('#qh', m).value;
      M.save(); M.toast(ev ? evAviso(t) : '✅ Tarefa criada');
      M.closeModal(); M.render();
    };
    $('#qa', m).onclick = ok; $('#qt', m).onkeydown = (e) => { if (e.key === 'Enter') ok(); };
  }
})();
