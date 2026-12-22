// Vigia do Windows: um PowerShell só, aberto enquanto há conversa. Cada programa de IA entra num grupo do sistema (job) e tudo o que ele
// abrir já nasce dentro do mesmo grupo. Encerrar é na hora, sem listar os processos do PC; se o MyLoot cair, o próprio Windows fecha o grupo.
'use strict';
const path = require('path');
const cp = require('child_process');

const PS = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const OCIOSO = 5 * 60000; // sem programa aberto por esse tempo, o PowerShell sai e devolve a memória
const CALMA = 350; // quanto os ajudantes têm para sair sozinhos depois do programa
const INSISTE = 5000;
const LIGAR = 8000; // quanto a mensagem espera o vigia ligar antes de seguir sem ele
const DESCANSO = 10 * 60000; // não ligou neste PC (PowerShell que não deixa compilar, por exemplo): não tenta de novo a cada mensagem

// C# 5: é o que o PowerShell que vem com o Windows compila
const CODIGO = String.raw`
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

public static class VigiaMyLoot {
  [StructLayout(LayoutKind.Sequential)]
  struct Limites {
    public long TempoProcesso, TempoGrupo; public uint Opcoes; public UIntPtr Minimo, Maximo; public uint Ativos; public UIntPtr Afinidade; public uint Prioridade, Escala;
    public ulong E1, E2, E3, E4, E5, E6; public UIntPtr M1, M2, M3, M4;
  }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct Ficha {
    public uint Tamanho, Uso, Pid; public UIntPtr Pilha; public uint Modulo, Linhas, Pai; public int Base; public uint Opcoes;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string Nome;
  }
  [StructLayout(LayoutKind.Sequential)]
  struct Area { public int X1, Y1, X2, Y2; }
  delegate bool CadaJanela(IntPtr janela, IntPtr nada);

  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr seguranca, string nome);
  [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr grupo, int tipo, ref Limites dados, int tamanho);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool QueryInformationJobObject(IntPtr grupo, int tipo, IntPtr dados, int tamanho, IntPtr usado);
  [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr grupo, IntPtr processo);
  [DllImport("kernel32.dll")] static extern bool IsProcessInJob(IntPtr processo, IntPtr grupo, out bool dentro);
  [DllImport("kernel32.dll")] static extern bool TerminateJobObject(IntPtr grupo, uint codigo);
  [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr processo, uint codigo);
  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint acesso, bool herda, uint pid);
  [DllImport("kernel32.dll")] static extern bool GetProcessTimes(IntPtr processo, out long nasceu, out long saiu, out long nucleo, out long usuario);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr alca);
  [DllImport("kernel32.dll")] static extern IntPtr CreateToolhelp32Snapshot(uint tipo, uint pid);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32FirstW(IntPtr foto, ref Ficha ficha);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32NextW(IntPtr foto, ref Ficha ficha);
  [DllImport("user32.dll")] static extern bool EnumWindows(CadaJanela cada, IntPtr nada);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr janela);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr janela, out Area area);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr janela, out uint pid);

  const uint CONTROLE = 0x1101, CONSULTA = 0x1000, MATA_AO_FECHAR = 0x2000;

  static long Nascimento(IntPtr processo) { long n, s, k, u; return GetProcessTimes(processo, out n, out s, out k, out u) ? n : 0; }
  static long NascimentoDe(uint pid) {
    IntPtr p = OpenProcess(CONSULTA, false, pid);
    if (p == IntPtr.Zero) return 0;
    try { return Nascimento(p); } finally { CloseHandle(p); }
  }
  // pid de cada processo e o do pai dele, direto do núcleo do sistema (alguns milésimos)
  static Dictionary<uint, uint> Pais() {
    Dictionary<uint, uint> r = new Dictionary<uint, uint>();
    IntPtr foto = CreateToolhelp32Snapshot(2, 0);
    if (foto == new IntPtr(-1)) throw new InvalidOperationException();
    try {
      Ficha f = new Ficha(); f.Tamanho = (uint)Marshal.SizeOf(f);
      for (bool tem = Process32FirstW(foto, ref f); tem; tem = Process32NextW(foto, ref f)) if (f.Pid != 0) r[f.Pid] = f.Pai;
    } finally { CloseHandle(foto); }
    return r;
  }
  // programas com janela aberta na tela
  static HashSet<uint> ComJanela() {
    HashSet<uint> r = new HashSet<uint>();
    EnumWindows(delegate(IntPtr j, IntPtr nada) {
      Area a; uint pid;
      if (IsWindowVisible(j) && GetWindowRect(j, out a) && a.X2 > a.X1 && a.Y2 > a.Y1 && GetWindowThreadProcessId(j, out pid) != 0) r.Add(pid);
      return true;
    }, IntPtr.Zero);
    return r;
  }

  class Grupo {
    // a alça aberta impede o Windows de dar o mesmo número a outro programa enquanto o grupo existe
    readonly Dictionary<uint, long> donos = new Dictionary<uint, long>();
    readonly List<IntPtr> alcas = new List<IntPtr>(), jobs = new List<IntPtr>();

    static bool Regra(IntPtr job, uint opcoes) { Limites l = new Limites(); l.Opcoes = opcoes; return SetInformationJobObject(job, 9, ref l, Marshal.SizeOf(l)); }
    public bool Entrar(uint pid, IntPtr processo, long nasceu) {
      IntPtr job = CreateJobObject(IntPtr.Zero, null);
      if (job != IntPtr.Zero && Regra(job, MATA_AO_FECHAR) && AssignProcessToJobObject(job, processo)) { jobs.Add(job); alcas.Add(processo); donos[pid] = nasceu; return true; }
      if (job != IntPtr.Zero) CloseHandle(job);
      CloseHandle(processo);
      return false;
    }
    HashSet<uint> Dentro() {
      HashSet<uint> r = new HashSet<uint>();
      foreach (IntPtr job in jobs) for (int cabem = 512; ; cabem *= 4) {
        int tamanho = 8 + cabem * IntPtr.Size; IntPtr m = Marshal.AllocHGlobal(tamanho);
        try {
          if (QueryInformationJobObject(job, 3, m, tamanho, IntPtr.Zero)) {
            for (int i = 0, n = Marshal.ReadInt32(m, 4); i < n; i++) r.Add((uint)Marshal.ReadIntPtr(m, 8 + i * IntPtr.Size).ToInt64());
            break;
          }
          if (Marshal.GetLastWin32Error() != 234 || cabem > 1000000) throw new InvalidOperationException();
        } finally { Marshal.FreeHGlobal(m); }
      }
      return r;
    }
    // traz para o grupo quem é filho de alguém dele mas nasceu fora: antes de o grupo existir, ou por um caminho que não herda o grupo.
    // Só com pai e hora de nascimento conferidos. "fora": é nosso e o Windows não deixa mexer (outro usuário, administrador)
    public HashSet<uint> Juntar(out Dictionary<uint, uint> pais, out HashSet<uint> fora) {
      for (;;) {
        pais = Pais(); fora = new HashSet<uint>();
        HashSet<uint> dentro = Dentro(); bool achou = false;
        foreach (KeyValuePair<uint, uint> x in pais) {
          long pai;
          if (dentro.Contains(x.Key) || donos.ContainsKey(x.Key)) continue;
          if (!donos.TryGetValue(x.Value, out pai)) { if (!dentro.Contains(x.Value) || (pai = NascimentoDe(x.Value)) == 0) continue; }
          IntPtr p = OpenProcess(CONTROLE, false, x.Key);
          if (p == IntPtr.Zero) {
            if (Marshal.GetLastWin32Error() != 5) continue;
            long n = NascimentoDe(x.Key);
            if (n == 0 || n >= pai) fora.Add(x.Key);
            continue;
          }
          long nasceu = Nascimento(p);
          if (nasceu < pai) CloseHandle(p);
          else if (Entrar(x.Key, p, nasceu)) achou = true;
          else fora.Add(x.Key);
        }
        if (!achou) return dentro;
      }
    }
    // encerra o que sobrou e devolve quem ainda não saiu. Programa com janela fica, com o que ele abriu: é o arquivo ou o site que a pessoa pediu
    public List<uint> Encerrar(int calma, int prazo) {
      Stopwatch t = Stopwatch.StartNew(); Dictionary<uint, uint> pais; HashSet<uint> fora;
      Juntar(out pais, out fora);
      while (t.ElapsedMilliseconds < calma && Dentro().Count > 0) Thread.Sleep(10);
      for (;;) {
        HashSet<uint> dentro = Juntar(out pais, out fora), ficam = new HashSet<uint>(), janelas = dentro.Count + fora.Count > 0 ? ComJanela() : ficam;
        foreach (uint pid in dentro) {
          uint x = pid;
          for (int i = 0; i < 64 && dentro.Contains(x); i++) { if (janelas.Contains(x)) { ficam.Add(pid); break; } if (!pais.TryGetValue(x, out x)) break; }
        }
        List<uint> sobra = new List<uint>();
        foreach (uint pid in fora) if (!janelas.Contains(pid)) sobra.Add(pid);
        foreach (uint pid in dentro) if (!ficam.Contains(pid)) sobra.Add(pid);
        if (sobra.Count == 0) { Soltar(ficam.Count > 0); return sobra; }
        if (t.ElapsedMilliseconds > prazo) return sobra;
        if (ficam.Count == 0) foreach (IntPtr job in jobs) TerminateJobObject(job, 1);
        else foreach (uint pid in sobra) {
          IntPtr p = OpenProcess(CONTROLE, false, pid);
          if (p == IntPtr.Zero) continue;
          foreach (IntPtr job in jobs) { bool nosso; if (IsProcessInJob(p, job, out nosso) && nosso) { TerminateProcess(p, 1); break; } }
          CloseHandle(p);
        }
        Thread.Sleep(20);
      }
    }
    void Soltar(bool ficaAlguem) {
      foreach (IntPtr job in jobs) { if (ficaAlguem) Regra(job, 0); CloseHandle(job); }
      foreach (IntPtr p in alcas) CloseHandle(p);
      jobs.Clear(); alcas.Clear(); donos.Clear();
    }
  }

  static readonly Dictionary<string, Grupo> grupos = new Dictionary<string, Grupo>();
  // só o programa que o MyLoot acabou de abrir: número certo e nascido entre o antes e o depois da abertura. "1": guardado com tudo o que abriu.
  // "2": guardado, mas alguém nasceu depois dele e já está sem pai; pode ter saído dele antes de o grupo existir, e daqui não dá para saber
  static string Guardar(string id, uint pid, long antes, long depois) {
    IntPtr p = OpenProcess(CONTROLE, false, pid);
    if (p == IntPtr.Zero) return "x";
    long nasceu = Nascimento(p); Grupo g = new Grupo();
    if (nasceu < antes || nasceu > depois) { CloseHandle(p); return "x"; }
    if (!g.Entrar(pid, p, nasceu)) return "x";
    lock (grupos) grupos[id] = g;
    Dictionary<uint, uint> pais; HashSet<uint> fora, dentro = g.Juntar(out pais, out fora);
    foreach (KeyValuePair<uint, uint> x in pais) {
      if (x.Key == pid || dentro.Contains(x.Key)) continue;
      long n = NascimentoDe(x.Key);
      if (n >= nasceu && (!pais.ContainsKey(x.Value) || NascimentoDe(x.Value) > n)) return "2";
    }
    return "1";
  }
  static string Encerrar(string id, int calma, int prazo) {
    Grupo g;
    lock (grupos) if (!grupos.TryGetValue(id, out g)) return "x";
    lock (g) {
      List<uint> sobra = g.Encerrar(calma, prazo);
      if (sobra.Count == 0) lock (grupos) grupos.Remove(id);
      return string.Join(",", sobra);
    }
  }
  static void Responder(string pedido, Func<string> fazer) {
    string r;
    try { r = fazer(); } catch (Exception) { r = "x"; }
    Console.Out.WriteLine(pedido + " " + r);
  }
  // "+ id pid antes depois" guarda; "- id calma prazo" encerra. Sem mais entrada (o MyLoot saiu), termina
  public static void Rodar() {
    Console.Out.WriteLine("pronto");
    for (string linha; (linha = Console.In.ReadLine()) != null; ) {
      string[] p = linha.Split(' ');
      if (p[0] == "+") Responder("+ " + p[1], delegate { return Guardar(p[1], uint.Parse(p[2]), long.Parse(p[3]), long.Parse(p[4])); });
      else ThreadPool.QueueUserWorkItem(delegate { Responder("- " + p[1], delegate { return Encerrar(p[1], int.Parse(p[2]), int.Parse(p[3])); }); });
    }
  }
}`;
const SCRIPT = "$ErrorActionPreference = 'Stop'\nAdd-Type -IgnoreWarnings -TypeDefinition @'" + CODIGO + "\n'@\n[VigiaMyLoot]::Rodar()";

let atual = null, proximo = 0, semVigiaAte = 0;
function ligar() {
  if (atual) { atual.descansar(); return atual; }
  if (Date.now() < semVigiaAte) return null;
  const naoLigou = () => { semVigiaAte = Date.now() + DESCANSO; return null; };
  let ch;
  try { ch = cp.spawn(PS, ['-NoProfile', '-NonInteractive', '-InputFormat', 'None', '-Command', SCRIPT], { cwd: path.dirname(PS), windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }); } catch (_) { return naoLigou(); }
  if (!ch.pid) { ch.on('error', () => {}); return naoLigou(); }
  const v = { ch, vivo: true, pronto: false, esperas: new Map(), dentro: new Set(), ocioso: null };
  v.ligado = new Promise((ok) => { v.ligou = ok; });
  // parou por qualquer motivo: quem esperava fica sem resposta e o próximo programa liga outro
  const parou = () => { if (v.vivo && !v.pronto) naoLigou(); v.vivo = false; v.ligou(); if (atual === v) atual = null; clearTimeout(v.ocioso); for (const ok of v.esperas.values()) ok('x'); v.esperas.clear(); };
  ch.on('error', parou); ch.on('close', parou);
  ch.stdin.on('error', () => {});
  let resto = '';
  ch.stdout.setEncoding('latin1').on('data', (c) => {
    const L = (resto + c).split(/\r?\n/);
    resto = L.pop();
    for (const l of L) {
      if (l === 'pronto') { v.pronto = true; v.ligou(); }
      const [, pedido, r] = /^([+-] \d+) (.*)$/.exec(l) || [], ok = v.esperas.get(pedido);
      if (ok) { v.esperas.delete(pedido); ok(r); }
    }
  });
  v.pedir = (pedido, resto) => new Promise((ok) => { if (!v.vivo) return ok('x'); v.esperas.set(pedido, ok); ch.stdin.write(pedido + ' ' + resto + '\n'); });
  v.descansar = () => {
    clearTimeout(v.ocioso);
    if (v.dentro.size || !v.vivo) return;
    v.ocioso = setTimeout(() => { if (atual === v) atual = null; ch.stdin.end(); }, OCIOSO);
    v.ocioso.unref();
  };
  v.largar = (id) => { if (v.dentro.delete(id)) v.descansar(); };
  v.descansar();
  // o vigia nunca segura o MyLoot aberto; quando o MyLoot sai, ele sai junto
  ch.unref(); ch.stdin.unref(); ch.stdout.unref();
  return (atual = v);
}

const filetime = (ms) => String((BigInt(ms) + 11644473600000n) * 10000n);
// Guarda o programa que acabou de abrir, entre "antes" e "depois" (em ms). vigiado: promessa que diz se o grupo valeu.
// escapou(): alguém pode ter saído de perto do programa antes de o grupo valer (ou não há grupo); quem chamou confere na lista de processos.
// limpar: encerra o que sobrou no grupo; devolve null quando não há vigia.
function vigiar(pid, antes, depois) {
  const v = ligar();
  if (!v) return { vigiado: Promise.resolve(false), escapou: () => true, largar() {}, limpar: async () => null };
  let escapou = true, fechado = false;
  const id = ++proximo;
  v.dentro.add(id); v.descansar();
  // o relógio do sistema marca o nascimento em passos de até 16 ms
  const vigiado = v.pedir('+ ' + id, [pid, filetime(antes - 20), filetime(depois + 2)].join(' ')).then((r) => {
    if (r === '1' || r === '2') { escapou = r === '2'; return true; }
    v.largar(id); return false;
  });
  const encerrar = (prazo) => v.pedir('- ' + id, CALMA + ' ' + prazo).then((r) => { if (r !== 'x' && !r) fechado = true; if (r === 'x' || !r) v.largar(id); return r; });
  return {
    vigiado, escapou: () => escapou,
    largar() { encerrar(INSISTE); }, // sem esperar: ninguém depende da resposta
    async limpar(prazo) {
      if (fechado) return { naoConfirmados: false, vivos: [] };
      let t;
      const r = await Promise.race([encerrar(Math.min(INSISTE, prazo)), new Promise((ok) => { t = setTimeout(ok, prazo, null); })]);
      clearTimeout(t);
      if (r === null) return { naoConfirmados: true, vivos: [] };
      if (r === 'x') { if (v.vivo) escapou = true; return null; }
      return { naoConfirmados: false, vivos: r.split(',').filter(Boolean).map(Number) };
    },
  };
}
// Liga o vigia antes de a IA abrir: assim o programa entra no grupo logo que nasce, sem tempo de soltar nada fora dele.
vigiar.preparar = async () => {
  const v = ligar();
  if (!v) return;
  let t;
  await Promise.race([v.ligado, new Promise((ok) => { t = setTimeout(ok, LIGAR); })]);
  clearTimeout(t);
};
module.exports = vigiar;
