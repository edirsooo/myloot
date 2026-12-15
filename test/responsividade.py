"""Chrome + servidor real em cópia leve. Execute com python test/responsividade.py."""
import json
import os
from pathlib import Path
import socket
import subprocess
import tempfile
import time
from urllib.request import urlopen

from playwright.sync_api import sync_playwright

REPO = Path(__file__).resolve().parents[1]
LEVE = os.environ.get("MYLOOT_TESTE_LEVE", str(REPO / "_ferramentas/teste_leve.js"))
PASTA = Path(os.environ.get("MYLOOT_PRINTS", tempfile.gettempdir() + "/myloot-telas"))
TAMANHOS = [(1280, 720), (1280, 800), (1366, 768), (1440, 900), (1536, 864),
            (1920, 1080), (2560, 1440), (1024, 768), (900, 600), (768, 1024),
            (1024, 1366), (390, 844), (360, 740), (844, 390)]
CASOS = [(w, h, 1) for w, h in TAMANHOS] + [(1366, 768, z) for z in (1.25, 1.5, 2)]
ETAPA = os.environ.get("MYLOOT_ETAPA", "depois")


def medir(page, w, h, zoom, visual, tema):
    nome = f"{w}x{h}" + (f"_zoom{int(zoom*100)}" if zoom != 1 else "")
    assert abs(page.evaluate("innerWidth") - w / zoom) <= 1
    page.evaluate("""([visualStyle,theme]) => {
      Object.assign(M.db.settings, {visualStyle, theme, themeAuto:false});
      M.applySettings(); M.go('home'); document.body.classList.remove('menu');
    }""", [visual, tema])
    for seletor in ('#menuBtn', '#bnav [data-b="mais"]'):
        botao = page.locator(seletor)
        if botao.is_visible():
            botao.click()
            break
    ultimo = page.locator('#nav [data-p]').last
    lado = page.locator('#side')
    lado.evaluate("e => { e.scrollTop=0; e.querySelector('nav').scrollTop=0 }")
    if tema == "dark":
        page.screenshot(path=PASTA / f"{ETAPA}_menu_{nome}_{visual}.png")
    page.locator('#nav [data-p]').first.hover()
    erros = []
    for _ in range(12):
        if ultimo.evaluate("""e => { const r=e.getBoundingClientRect();
          return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)); }"""):
            break
        page.mouse.wheel(0, max(120, round(h / zoom / 2)))
        page.wait_for_timeout(100)
    else:
        erros.append("último item fora do alcance da roda")
    page.locator('#nav [data-p]').nth(-2).focus()
    page.keyboard.press("Tab")
    if not ultimo.evaluate("e => e===document.activeElement && getComputedStyle(e).outlineStyle!='none'"):
        erros.append("foco do último item")
    destino = ultimo.get_attribute('data-p')
    if w <= 844:
        ultimo.tap()
    else:
        ultimo.click()
    assert page.evaluate("M.ui.page") == destino
    abas = page.locator('#nav [data-p]').evaluate_all("els=>els.map(e=>e.dataset.p)")
    for aba in abas + ["backup"]:
        if aba == "backup":
            page.evaluate("M.go('cfg')")
            if page.locator('#cfgSeletor').is_visible():
                page.locator('#cfgSeletor').select_option(label="Dados e backup")
            else:
                page.locator('#cfgMenu button').filter(has_text='Dados e backup').click()
            assert "Dados e backup" in page.locator('.cfg-topo').inner_text()
        else:
            page.evaluate("p => M.go(p)", aba)
        if page.evaluate("""() => {
            const v = document.querySelector('#view');
            return Math.max(document.body.scrollWidth, document.documentElement.scrollWidth)>innerWidth+1 ||
                   v.scrollWidth > v.clientWidth+1;
        }"""):
            erros.append("rolagem horizontal em " + aba)
    page.evaluate("document.querySelector('#btnNew').click()")
    modal = page.locator('#overlay .modal').last
    modal.wait_for()
    if tema == "dark" and w in (360, 844, 1366):
        page.screenshot(path=PASTA / f"{ETAPA}_novo_{nome}_{visual}.png")
    if not modal.evaluate("""e => { const r=e.getBoundingClientRect(), o=e.closest('#overlay');
      return r.left>=-1 && r.right<=innerWidth+1 &&
        (r.bottom<=innerHeight+1 || (o.scrollHeight>o.clientHeight && /auto|scroll/.test(getComputedStyle(o).overflowY))); }"""):
        erros.append("dimensões do modal")
    modal.locator('button:visible').last.click(trial=True)
    page.evaluate("M.closeModal()")
    page.evaluate("() => { M.vozMotorPronto=async()=>false; M.vozVivo({abrirConversa:()=>{}}); }")
    page.locator('.vv-cfg').click()
    page.locator('.vv-menu button:enabled').last.wait_for()
    if tema == "dark" and w in (360, 844, 1366):
        page.screenshot(path=PASTA / f"{ETAPA}_voz_{nome}_{visual}.png")
    if not page.locator('.vv').evaluate("e=>e.getBoundingClientRect().top >= -1"):
        erros.append("controle de voz fora da janela")
    page.locator('.vv-menu button:enabled').last.click(trial=True)
    page.locator('.vv-fim').click()
    return {"tamanho": nome, "visual": visual, "tema": tema, "abas": abas, "erros": erros}


def main():
    PASTA.mkdir(parents=True, exist_ok=True)
    rodada = Path(tempfile.mkdtemp(prefix="myloot-telas-"))
    origem = os.environ.get("MYLOOT_TESTE_APP", str(REPO))
    app = subprocess.check_output(["node", LEVE, "app", origem], text=True).strip()
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        porta = s.getsockname()[1]
    url = f"http://127.0.0.1:{porta}"
    env = dict(os.environ, MYLOOT_DATA=str(rodada / "dados"), MYLOOT_PORT=str(porta),
               MYLOOT_SEM_AVISO="1", MYLOOT_CODEX_PROFILES_DIR=str(rodada / "perfis"))
    resultados = []
    with (rodada / "servidor.log").open("w") as log:
        servidor = subprocess.Popen(["node", str(Path(app) / "server.js")], cwd=app,
                                    env=env, stdout=log, stderr=log)
        try:
            for _ in range(100):
                try:
                    with urlopen(url, timeout=1):
                        break
                except OSError:
                    time.sleep(.1)
            with sync_playwright() as pw:
                chrome = pw.chromium.launch_persistent_context(
                    rodada / "chrome", channel="chrome", reduced_motion="reduce", has_touch=True)
                ajustes = chrome.new_page()
                ajustes.goto("chrome://settings/appearance")
                page = chrome.new_page()
                page.set_default_timeout(12000)
                page.route("**/api/ai/status", lambda rota: rota.fulfill(json={"temOpenai": False}))
                page.goto(url, wait_until="domcontentloaded", timeout=45000)
                page.wait_for_selector('#nav [data-p]')
                page.wait_for_function("window.M?.db?.settings?.versaoVista")
                page.evaluate("""() => { M.db.settings.tourOff=true; M.db.settings.aiSetupDone=true;
                  M.checarAtualizacao=async()=>{}; M.closeModal();
                  document.querySelector('.pet-ola-pular')?.click();
                  document.querySelector('.tour-pular')?.click(); }""")
                for w, h, z in CASOS:
                    page.set_viewport_size({"width": w, "height": h})
                    ajustes.evaluate("z => chrome.settingsPrivate.setDefaultZoom(z)", z)
                    page.wait_for_function("z => Math.abs(devicePixelRatio-z)<0.01", arg=z)
                    for v in ("voxel", "modern"):
                        for t in ("dark", "light"):
                            try:
                                registro = medir(page, w, h, z, v, t)
                            except Exception as erro:
                                registro = dict(tamanho=[w,h,z], visual=v, tema=t, erros=[str(erro)])
                                page.evaluate("() => { M.vozVivo.fechar(); M.closeModal(); }")
                            resultados.append(registro)
                            print(w,h,z,v,t, registro["erros"], flush=True)
                chrome.close()
        finally:
            servidor.terminate()
            servidor.wait()
    (PASTA / (ETAPA + "_matriz.json")).write_text(json.dumps(resultados, ensure_ascii=False, indent=2), encoding="utf-8")
    assert len(resultados) == 4 * len(CASOS) and not any(r["erros"] for r in resultados)


if __name__ == "__main__":
    main()
