"""Playwright E2E para Financeiro: 3 visões, Cartões, teclado/foco, Voxel e Moderno, claro e escuro, 360px e 1366px."""
import os
import socket
import subprocess
import tempfile
import time
from pathlib import Path
from urllib.request import urlopen

from playwright.sync_api import sync_playwright

REPO = Path(__file__).resolve().parents[2]
LEVE = os.environ.get("MYLOOT_TESTE_LEVE", str(REPO / "_ferramentas" / "teste_leve.js"))
PRINTS = Path(os.environ.get("MYLOOT_FIN_PRINTS", Path(tempfile.gettempdir()) / "myloot-fin-telas"))


def main():
    PRINTS.mkdir(parents=True, exist_ok=True)
    rodada = Path(tempfile.mkdtemp(prefix="myloot-fin-ui-"))
    app = subprocess.check_output(["node", LEVE, "app", str(REPO)], text=True).strip()
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        porta = s.getsockname()[1]
    url = f"http://127.0.0.1:{porta}"
    env = dict(os.environ, MYLOOT_DATA=str(rodada / "dados"), MYLOOT_PORT=str(porta), MYLOOT_SEM_AVISO="1")
    with (rodada / "servidor.log").open("w") as log:
        srv = subprocess.Popen(["node", str(Path(app) / "server.js")], cwd=app, env=env, stdout=log, stderr=log)
        try:
            for _ in range(80):
                try:
                    with urlopen(url, timeout=1):
                        break
                except OSError:
                    time.sleep(0.1)

            with sync_playwright() as pw:
                chrome = pw.chromium.launch_persistent_context(
                    rodada / "chrome", channel="chrome", reduced_motion="reduce", has_touch=True
                )
                page = chrome.new_page()
                page.set_default_timeout(12000)
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.goto(url, wait_until="domcontentloaded", timeout=45000)
                page.wait_for_selector("#nav [data-p]")
                page.wait_for_function("window.M?.db?.settings")

                # Popula dados de teste (JAN/FEV 2027, cliente, retirada, cartão)
                page.evaluate("""() => {
                  M.db.settings.tourOff = true;
                  M.db.settings.aiSetupDone = true;
                  M.checarAtualizacao = async () => {};
                  M.closeModal();
                  document.querySelector('.pet-ola-pular')?.click();
                  document.querySelector('.tour-pular')?.click();
                  M.today = () => '2027-01-15';
                  M.db.clients = [{ id: 'cli1', nome: 'Padaria Alfa', status: 'ativo', whats: '11999999999' }];
                  M.db.cartoes = [{ id: 'card1', nome: 'Nubank', fechamento: 25, vencimento: 5, escopo: 'pessoal' }];
                  M.db.fin = [
                    { id: 'pj-atras', escopo: 'empresa', tipo: 'entrada', desc: 'Site antigo', valor: 800, data: '2026-12-20', pago: false, client: 'cli1' },
                    { id: 'pj-1', escopo: 'empresa', tipo: 'entrada', desc: 'Mensalidade Alfa', valor: 1000, data: '2027-01-10', client: 'cli1', baixas: [{ id: 'b1', data: '2027-01-10', centavos: 40000 }], pago: false },
                    { id: 'ret-1', escopo: 'empresa', destino: 'pessoal', natureza: 'pro-labore', tipo: 'saida', desc: 'Pró-labore', valor: 500, data: '2027-01-05', baixas: [{ id: 'br1', data: '2027-01-05', centavos: 50000 }], pago: true, pagoEm: '2027-01-05' },
                    { id: 'pf-cred', escopo: 'pessoal', tipo: 'saida', desc: 'Crédito DEZ', valor: 200, data: '2027-01-10', baixas: [{ id: 'bp1', data: '2027-01-05', centavos: 15000 }], pago: false },
                    { id: 'pf-ass', escopo: 'pessoal', tipo: 'saida', desc: 'Assinatura', valor: 50, data: '2027-01-15', pago: false },
                    { id: 'pf-card-compra', escopo: 'pessoal', tipo: 'saida', desc: 'Streaming', valor: 50, data: '2026-12-28', cat: 'Ferramentas e assinaturas', cartaoId: 'card1', faturaMes: '2027-02', pago: false },
                  ];
                  M.go('fin');
                }""")
                page.wait_for_selector("#finVisao")

                for w, h in [(1366, 768), (360, 740)]:
                    page.set_viewport_size({"width": w, "height": h})
                    for visual in ("voxel", "modern"):
                        for theme in ("dark", "light"):
                            page.evaluate("""([visualStyle, theme]) => {
                              Object.assign(M.db.settings, { visualStyle, theme, themeAuto: false });
                              M.applySettings();
                              const t = document.querySelector('#toasts');
                              if (t) t.innerHTML = '';
                              M.go('fin');
                            }""", [visual, theme])
                            for v_tab in ("empresa", "pessoal", "geral"):
                                page.locator(f'#finVisao [data-visao="{v_tab}"]').click()
                                page.wait_for_selector(f'#finVisao [data-visao="{v_tab}"].on')
                                overflow = page.evaluate("""() => {
                                  const v = document.querySelector('#view');
                                  return Math.max(document.body.scrollWidth, document.documentElement.scrollWidth) > innerWidth + 1 || v.scrollWidth > v.clientWidth + 1;
                                }""")
                                assert not overflow, f"Overflow horizontal em {v_tab} ({w}x{h} {visual} {theme})"

                                # Garante que controles do topo e < > do mês fiquem alinhados sem quebras estranhas
                                topo_ok = page.evaluate("""() => {
                                  const btns = [...document.querySelectorAll('.fin-topo button:not([hidden]), .fin-topo a:not([hidden])')];
                                  const multi = btns.some(el => {
                                    const r = el.getBoundingClientRect();
                                    return r.height > 54;
                                  });
                                  const fp = document.querySelector('#fp:not([hidden])');
                                  const fn = document.querySelector('#fn:not([hidden])');
                                  const mesmoTopo = !fp || !fn || Math.abs(fp.getBoundingClientRect().top - fn.getBoundingClientRect().top) <= 4;
                                  return !multi && mesmoTopo;
                                }""")
                                assert topo_ok, f"Quebra ou desalinhamento no topo em {v_tab} ({w}x{h} {visual} {theme})"

                                if v_tab == "pessoal":
                                    txt = page.locator(".fin-resumo").inner_text()
                                    assert "Falta pagar" in txt and "100,00" in txt, f"JAN pessoal incorreto: {txt}"
                                    # Checa fevereiro zerado (Faturas de fev tem R$ 50, então checa março zerado)
                                    page.locator("#fn").click()
                                    page.locator("#fn").click()
                                    txt_mar = page.locator(".fin-resumo").inner_text()
                                    assert "Mês fechando no azul" in txt_mar, f"Mês zerado não mostrou azul: {txt_mar}"
                                    page.locator("#fp").click()
                                    page.locator("#fp").click()

                                # Verifica textos de status nas linhas e ausência de aninhamento interativo
                                bad_nested = page.evaluate("""() => [...document.querySelectorAll('.fin-row')].some(r => {
                                  const btns = r.querySelectorAll('button, input, a');
                                  return [...btns].some(el => el.closest('[role="button"]') && el.closest('[role="button"]') !== el);
                                })""")
                                assert not bad_nested, "Botão/checkbox aninhado dentro de role=button"
                                empty_st = page.evaluate("() => [...document.querySelectorAll('.fin-row .fin-st')].some(s => !s.textContent.trim())")
                                assert not empty_st, "Linha sem texto de situação"

                                if theme == "dark" and w in (360, 1366):
                                    page.screenshot(path=PRINTS / f"fin_{v_tab}_{w}_{visual}.png")
                                    if w == 360 and v_tab == "pessoal":
                                        alvo = page.locator("#fFiltrosBtn") if visual == "modern" else page.locator(".fin-filtros-wrap")
                                        alvo.scroll_into_view_if_needed()
                                        page.screenshot(path=PRINTS / f"fin_lista_{w}_{visual}.png")
                                        page.evaluate("document.querySelector('#view').scrollTop = 0")

                # Testa foco por teclado no Voxel: alerta [data-atras], checkbox da linha, .fin-abrir e #fpg no modal
                page.evaluate("""() => {
                  Object.assign(M.db.settings, { visualStyle: 'voxel', theme: 'dark' });
                  M.applySettings();
                  M.finVisao('empresa');
                  M.go('fin');
                }""")
                page.set_viewport_size({"width": 1366, "height": 768})
                ver_btn = page.locator('.fin-alerta [data-atras]')
                assert ver_btn.is_visible()
                assert ver_btn.evaluate("el => { el.focus(); return document.activeElement === el; }"), "Botão ver atrasados não recebe foco"

                # Tab dentro do modal finEditar no Voxel alcança #fpg
                page.locator('.fin-abrir').first.click()
                page.wait_for_selector("#overlay.on .modal #fpg")
                fpg_reachable = False
                for _ in range(30):
                    page.keyboard.press("Tab")
                    if page.evaluate("() => document.activeElement?.id === 'fpg'"):
                        fpg_reachable = True
                        break
                assert fpg_reachable, "Switch #fpg ficou fora da ordem do Tab no Voxel!"
                page.keyboard.press("Escape")
                page.wait_for_function("() => !document.querySelector('#overlay.on')")

                # Testa modal de Cartões e captura print
                page.locator("#fCartoesBtn").click()
                page.wait_for_selector("#overlay.on .modal #fcNome")
                page.screenshot(path=PRINTS / "fin_cartoes_voxel.png")
                page.evaluate("M.closeModal()")

                # Testa atalho na ficha do cliente abre Empresa já filtrada
                page.evaluate("M.openClient('cli1')")
                page.wait_for_selector("#cFinTodos")
                page.locator("#cFinTodos").click()
                page.wait_for_selector('#finVisao [data-visao="empresa"].on')
                assert page.evaluate("() => document.querySelector('.fin-filtro')?.textContent.includes('Padaria Alfa')")

                # Regressões de UI (Achados 1, 6, 7):
                # Achado 1: editar fatura e lançar baixa parcial de R$ 30 não duplica fatura nem limpa faturaMes
                page.evaluate("""() => {
                  M.finVisao('pessoal');
                  const c = M.db.fin.find(x => x.id === 'pf-card-compra');
                  c.valor = 100;
                  M.go('fin');
                }""")
                page.locator("#fn").click()
                page.wait_for_selector('[data-card-fatura]')
                page.locator('[data-card-fatura]').first.click()
                page.wait_for_selector("#fBxVal")
                page.locator("#fBxVal").fill("30,00")
                page.locator("#fBxAdd").click()
                page.locator("#fok").click()
                page.wait_for_function("() => !document.querySelector('#overlay.on')")
                fat_check = page.evaluate("""() => {
                  const fs = M.db.fin.filter(x => !x._lixo && x.faturaCartaoId === 'card1' && x.faturaMes === '2027-02');
                  return { qtd: fs.length, faturaMes: fs[0]?.faturaMes, valor: fs[0]?.valor, real: M.finRealizado(fs[0]), falta: M.finFalta(fs[0]) };
                }""")
                assert fat_check == {"qtd": 1, "faturaMes": "2027-02", "valor": 100, "real": 30, "falta": 70}, f"Fatura duplicada/incorreta: {fat_check}"

                # Achado 3: duas faturas do mesmo cartão+mês vindas de aparelhos diferentes consolidam em uma só
                page.evaluate("""() => {
                  M.db.cartoes.push({ id: 'card-dup', nome: 'Inter', fechamento: 25, vencimento: 5, escopo: 'pessoal' });
                  M.db.fin.push(
                    { id: 'dcomp1', escopo: 'pessoal', tipo: 'saida', desc: 'Compra A', valor: 40, data: '2027-01-10', cartaoId: 'card-dup', faturaMes: '2027-02', pago: false },
                    { id: 'dcomp2', escopo: 'pessoal', tipo: 'saida', desc: 'Compra B', valor: 60, data: '2027-01-11', cartaoId: 'card-dup', faturaMes: '2027-02', pago: false },
                    { id: 'dinv1', escopo: 'pessoal', tipo: 'saida', desc: 'Fatura Inter', valor: 40, data: '2027-02-05', faturaCartaoId: 'card-dup', faturaMes: '2027-02', autoFatura: true, pago: false },
                    { id: 'dinv2', escopo: 'pessoal', tipo: 'saida', desc: 'Fatura Inter', valor: 60, data: '2027-02-05', faturaCartaoId: 'card-dup', faturaMes: '2027-02', autoFatura: true, pago: false }
                  );
                  M.go('fin');
                }""")
                dup_invs = page.evaluate("""() => {
                  const fs = M.db.fin.filter(x => !x._lixo && x.faturaCartaoId === 'card-dup' && x.faturaMes === '2027-02');
                  return { qtd: fs.length, valor: fs[0]?.valor };
                }""")
                assert dup_invs == {"qtd": 1, "valor": 100}, f"Faturas não consolidaram: {dup_invs}"

                # Achado 6: estornar quitação legada funciona no primeiro clique
                page.locator('[data-limpa="1"]').click()
                page.evaluate("""() => {
                  M.db.fin.push({ id: 'leg-rev', escopo: 'empresa', tipo: 'entrada', desc: 'Legado Estorno', valor: 100, data: '2027-01-10', pago: true, pagoEm: '2027-01-10' });
                  M.finVisao('empresa');
                  M.go('fin');
                }""")
                page.locator("#fp").click()
                page.locator('[data-fin-abrir="leg-rev"]').click()
                page.wait_for_selector('[data-bx-del]')
                page.locator('[data-bx-del]').first.click()
                page.locator("#fok").click()
                page.wait_for_function("() => !document.querySelector('#overlay.on')")
                leg_rev = page.evaluate("() => { const x = M.db.fin.find(f => f.id === 'leg-rev'); return { pago: x.pago, real: M.finRealizado(x) }; }")
                assert leg_rev == {"pago": False, "real": 0}, f"Estorno legado falhou: {leg_rev}"

                # Achado 7: editar compra cujo cartão foi para lixeira preserva cartaoId e faturaMes
                page.evaluate("""() => {
                  M.db.trash.push({ kind: 'cartao', id: 'card-lixo', at: '2027-01-01', data: { id: 'card-lixo', nome: 'Antigo', fechamento: 10, vencimento: 20, escopo: 'pessoal' } });
                  M.db.fin.push({ id: 'comp-lixo', escopo: 'pessoal', tipo: 'saida', desc: 'Compra Lixo', valor: 80, data: '2027-01-05', cartaoId: 'card-lixo', faturaMes: '2027-01', pago: false });
                  M.finVisao('pessoal');
                  M.go('fin');
                }""")
                page.locator('[data-fin-abrir="comp-lixo"]').click()
                page.wait_for_selector("#fCard")
                page.locator("#fok").click()
                page.wait_for_function("() => !document.querySelector('#overlay.on')")
                comp_lixo = page.evaluate("() => { const x = M.db.fin.find(f => f.id === 'comp-lixo'); return { cartaoId: x.cartaoId, faturaMes: x.faturaMes }; }")
                assert comp_lixo == {"cartaoId": "card-lixo", "faturaMes": "2027-01"}, f"Cartão da lixeira perdido: {comp_lixo}"

                assert not errors, f"Erros JS na página: {errors}"
                chrome.close()
        finally:
            srv.terminate()
            srv.wait()
    print("OK: tela_financeiro.py passou em todas as verificacoes!")


if __name__ == "__main__":
    main()
