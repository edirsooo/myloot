// Gerador puro de arquivo .ics (RFC 5545) para tarefas e compromissos do MyLoot.
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;
const DIAS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const enc = new TextEncoder();
const p2 = (n) => String(n).padStart(2, '0');
const data = (d) => String(d.getUTCFullYear()).padStart(4, '0') + p2(d.getUTCMonth() + 1) + p2(d.getUTCDate());
const horaUTC = (d) => p2(d.getUTCHours()) + p2(d.getUTCMinutes()) + p2(d.getUTCSeconds());
const utc = (d) => data(d) + 'T' + horaUTC(d) + 'Z';

export function escICS(s) {
  return String(s ?? '')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

export function dobrarLinha(line) {
  if (enc.encode(line).length <= 75) return line;
  const partes = [];
  let atual = '', bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (bytes + n > 75) {
      partes.push(atual);
      atual = ' ';
      bytes = 1;
    }
    atual += ch;
    bytes += n;
  }
  return [...partes, atual].join('\r\n');
}

function parseDia(s) {
  const m = YMD.exec(String(s || ''));
  if (!m) return null;
  const dia = new Date(0);
  dia.setUTCFullYear(+m[1], +m[2] - 1, +m[3]);
  return data(dia) === m.slice(1).join('') && +m[1] > 0 ? dia : null;
}

const somarDias = (d, n) => new Date(+d + n * 86400000);
const diaDoMes = (d, n) => {
  const fim = new Date(d);
  fim.setUTCMonth(d.getUTCMonth() + 1, 0);
  return d.getUTCDate() === Math.min(n, fim.getUTCDate());
};

function repeticao(t, dia) {
  // Cada ocorrência concluída é um registro histórico. Só a pendente na ponta da série repete.
  if (t.done || t.ev || t.repProx) return null;
  if (t.rep === 'dia') return { regra: 'FREQ=DAILY', aceita: () => true };
  if (t.rep === 'semana') return { regra: 'FREQ=WEEKLY', aceita: () => true };
  if (t.rep === 'mes') {
    const n = Number(t.repDia) || dia.getUTCDate();
    if (!Number.isInteger(n) || n < 1 || n > 31) return null;
    // Último dia entre as datas candidatas. Em mês curto o MyLoot usa o último dia existente.
    const dias = n > 28 ? [28, 29, 30, 31].filter((d) => d <= n) : [n];
    const pos = dias.length > 1 ? ';BYSETPOS=-1' : '';
    return { regra: 'FREQ=MONTHLY;BYMONTHDAY=' + dias.join(',') + pos, aceita: (d) => diaDoMes(d, n) };
  }
  const escolhidos = Array.isArray(t.repDias) ? t.repDias : [];
  const dias = t.rep === 'uteis' ? [1, 2, 3, 4, 5] : t.rep === 'dias'
    ? [...new Set(escolhidos.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort()
    : [];
  if (t.rep === 'dias' && !dias.length) return { regra: 'FREQ=WEEKLY', aceita: () => true };
  return dias.length ? { regra: 'FREQ=WEEKLY;BYDAY=' + dias.map((n) => DIAS[n]).join(','), aceita: (d) => dias.includes(d.getUTCDay()) } : null;
}

function instanteLocal(dia, min, offsetMin) {
  if (Number.isFinite(offsetMin)) return new Date(+dia + (min + offsetMin) * 60000);
  const d = new Date(0);
  d.setFullYear(dia.getUTCFullYear(), dia.getUTCMonth(), dia.getUTCDate());
  d.setHours(Math.floor(min / 60), min % 60, 0, 0);
  return d;
}

function horario(t, dia, recorrente, offsetMin) {
  if (!HM.test(t.hora || '')) {
    return ['DTSTART;VALUE=DATE:' + data(dia), 'DTEND;VALUE=DATE:' + data(somarDias(dia, 1))];
  }
  const minutos = (hm) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3));
  const inicio = minutos(t.hora);
  const fimInformado = t.ev && HM.test(t.timeEnd || '') ? minutos(t.timeEnd) : 0;
  const duracao = fimInformado > inicio ? fimInformado - inicio : t.ev ? 60 : 30;
  if (recorrente) {
    // O lembrete do MyLoot guarda hora civil, sem fuso. Hora flutuante conserva o dia da regra
    // e a hora de parede mesmo se o calendário mudar de fuso ou entrar em horário de verão.
    const a = new Date(+dia + inicio * 60000);
    const b = new Date(+a + duracao * 60000);
    return ['DTSTART:' + data(a) + 'T' + horaUTC(a), 'DTEND:' + data(b) + 'T' + horaUTC(b)];
  }
  const a = instanteLocal(dia, inicio, offsetMin);
  const fim = fimInformado > inicio ? instanteLocal(dia, fimInformado, offsetMin) : null;
  const b = fim > a ? fim : new Date(+a + (t.ev ? 60 : 30) * 60000);
  return ['DTSTART:' + utc(a), 'DTEND:' + utc(b)];
}

export function gerarICS(tasks, opt = {}) {
  const agora = opt.agora ? new Date(opt.agora) : new Date();
  const dtstamp = utc(agora);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MyLoot//Agenda//PT-BR', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:MyLoot'];
  const evento = (t, dia, regra, extra = false) => {
    const id = escICS(t.id || 'sem-id');
    lines.push('BEGIN:VEVENT', 'UID:myloot-' + id + (extra ? '@recorrencia.myloot.local' : '@myloot.local'),
      'DTSTAMP:' + dtstamp, ...horario(t, dia, !!regra, opt.offsetMin));
    if (regra) lines.push('RRULE:' + regra);
    lines.push('SUMMARY:' + escICS(t.text || 'Sem título'), 'STATUS:CONFIRMED',
      'CATEGORIES:' + (t.ev ? 'Compromisso' : 'Tarefa'), 'END:VEVENT');
  };
  for (const t of tasks || []) {
    if (!t || (t.done && opt.incluirFeitas === false)) continue;
    const dia = parseDia(t.date);
    if (!dia) continue;
    const rep = repeticao(t, dia);
    if (!rep || rep.aceita(dia)) evento(t, dia, rep?.regra);
    else {
      // A ocorrência escolhida pelo usuário fica intacta. A série começa no primeiro dia válido.
      evento(t, dia);
      let prox = somarDias(dia, 1);
      // Tarefa mensal só volta no mês seguinte, mesmo se foi lançada antes do dia padrão.
      if (t.rep === 'mes') prox.setUTCMonth(dia.getUTCMonth() + 1, 1);
      while (!rep.aceita(prox)) prox = somarDias(prox, 1);
      evento(t, prox, rep.regra, true);
    }
  }
  lines.push('END:VCALENDAR');
  return lines.map(dobrarLinha).join('\r\n') + '\r\n';
}
