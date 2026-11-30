# -*- coding: utf-8 -*-
"""Tela do celular de ponta a ponta no Chrome: servidor real, proxy TLS no papel do Tailscale e IA de mentira."""
import json
import os
import re
import sys
import urllib.request
from playwright.sync_api import sync_playwright

CTRL, ORIGEM, SPKI, TLS_PORT, HOST, CHAT_ID, PENDENTE_ID, VIDEO_ID, PRINTS_DIR = sys.argv[1:10]
SO = os.environ.get('MYLOOT_TESTE_SO')  # roda só um passo depois de parear (comparação com outra versão)
CORES = [(v, t) for v in ('voxel', 'modern') for t in ('light', 'dark')]


def ctrl(path, data=None):
    req = urllib.request.Request(CTRL + path, data=json.dumps(data or {}).encode(), method='POST', headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.loads(resp.read().decode('utf-8'))


def shot(page, name):
    os.makedirs(PRINTS_DIR, exist_ok=True)
    page.screenshot(path=os.path.join(PRINTS_DIR, name + '.png'))


def confere(page, label):
    """Sem rolagem lateral, alvos de 44 px e contraste de texto de pelo menos 4,5."""
    res = page.evaluate(r"""() => {
      const vw = innerWidth, baixos = [], fora = [], fracos = [];
      const vis = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
      for (const el of document.querySelectorAll('button, input:not([type=checkbox]):not([type=radio]), select, textarea, summary, [role=tab], label.ml-op, label.ml-part-chk')) {
        if (!vis(el)) continue;
        const r = el.getBoundingClientRect(), n = (el.id || el.textContent || el.tagName).trim().slice(0, 30);
        if (r.height < 43.5 || r.width < 43.5) baixos.push(n + ':' + r.width.toFixed(1) + 'x' + r.height.toFixed(1));
        if (r.right > vw + 1 || r.left < -1) fora.push(n + ':' + r.left.toFixed(1) + '..' + r.right.toFixed(1));
      }
      const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const rgba = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
      const lum = (c) => { const f = c.slice(0, 3).map((v) => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
      const sobre = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3]));
      const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (tw.nextNode()) {
        const el = tw.currentNode.parentElement, txt = tw.currentNode.textContent.trim();
        if (!txt || !vis(el) || el.closest('script, :disabled, [inert], [hidden]')) continue;
        let fundo = [255, 255, 255], op = 1, pula = false; const L = [];
        for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e), c = rgba(s.backgroundColor); op *= +s.opacity; L.push(c); if (c[3] === 1) break; if (s.backgroundImage !== 'none' && e !== document.body && e !== document.documentElement) { pula = true; break; } }
        if (pula) continue;
        for (const c of L.reverse()) fundo = sobre(c, fundo);
        const cor = rgba(getComputedStyle(el).color); cor[3] *= op;
        const a = lum(sobre(cor, fundo)), b = lum(fundo), k = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
        if (k < 4.5) fracos.push(txt.slice(0, 24) + ' ' + k.toFixed(2));
      }
      return { vw, sw: document.documentElement.scrollWidth, baixos, fora, fracos: [...new Set(fracos)] };
    }""")
    assert res['sw'] <= res['vw'], f"{label}: rolagem lateral {res['sw']} > {res['vw']}"
    for k in ('baixos', 'fora', 'fracos'):
        assert not res[k], f"{label}: {k}: {res[k]}"


def aparencia(page, visual, tema):
    page.locator('#btnAparencia').click()
    dlg = page.get_by_role('dialog')
    for nome in ('Voxel' if visual == 'voxel' else 'Moderno', 'Claro' if tema == 'light' else 'Escuro', 'Fechar'):
        dlg.get_by_role('button', name=nome, exact=True).click()
    dlg.wait_for(state='hidden')
    assert page.evaluate('() => [document.documentElement.dataset.visual, document.documentElement.dataset.theme]') == [visual, tema]


def todas_as_cores(page, label):
    for v, t in CORES:
        aparencia(page, v, t)
        page.wait_for_timeout(300)  # transição de cor
        confere(page, f'{label}-{v}-{t}')


def passo(nome):
    print('PASSO ' + nome, flush=True)


def parear(page, nome, recarrega=False):
    page.locator('#pairCodigo').wait_for(state='visible')
    codigo = ctrl('/pc/parear')['codigo']
    page.locator('#pairCodigo').fill(codigo[:4] + ' ' + codigo[4:])
    page.locator('#pairApelido').fill(nome)
    page.locator('#btnParear').click()
    page.get_by_text('Aguardando confirmação no computador').wait_for()
    if recarrega:  # o iPhone recarrega a página sozinho: a espera continua
        page.reload()
        page.get_by_text('Aguardando confirmação no computador').wait_for()
        confere(page, 'aguardando')
    ctrl('/pc/confirmar')
    page.locator('#tabChat').wait_for(state='visible')


def permite(tipo, id, nivel):
    ctrl('/pc/permissao', {'tipo': tipo, 'id': id, 'nivel': nivel})


def abre(page, titulo):
    if page.locator('.ml-voltar:visible').count():
        page.locator('.ml-voltar:visible').click()
    item = page.locator('.ml-item:visible').filter(has_text=titulo).first
    try:
        item.wait_for(timeout=1500)
    except Exception:
        page.locator('.ml-sidebar:visible').get_by_role('button', name='Atualizar').click()
    item.click()


def mensagens(id=None):
    return ctrl('/pc/mensagens', {'id': id or CHAT_ID})['textos']


def ta(page):
    return page.locator('.ml-compor textarea')


def ped(page):
    return page.locator('.ml-pedidos-box')


def recebe(page, texto, prazo=15000):
    """Resposta da IA na conversa (não o pedido, que tem o mesmo texto)."""
    page.locator('.ml-fio > :not(.sua)').filter(has_text=texto).last.wait_for(timeout=prazo)


def parada(page):
    page.locator('.ml-detail-tit small:visible').filter(has_text='Acompanhar e mandar pedidos').wait_for(timeout=60000)


def envia(page, texto, confirma=True):
    ta(page).fill(texto)
    page.locator('#btnEnviarChat').click()
    if confirma:
        ctrl('/pc/pedido-confirmar')


def rede(modo):
    ctrl('/proxy/drop' if modo else '/proxy/restore', {'modo': modo})


def online(page, prazo=20000):
    page.locator('#offlineBar').wait_for(state='hidden', timeout=prazo)


# ---------- passos (cada um começa com o aparelho pareado) ----------
def p_chat(page, rotulo):
    permite('chat', CHAT_ID, 'ver')
    abre(page, 'Conversa Principal')
    page.get_by_text('pode só acompanhar esta conversa').wait_for()
    confere(page, 'chat-ver')
    # a permissão mudou com a conversa aberta: a tela acompanha sem recarregar
    permite('chat', CHAT_ID, 'pedir')
    page.locator('#btnEnviarChat').wait_for(state='visible')

    passo('pergunta feita no computador')
    ctrl('/pc/chat-msg', {'id': CHAT_ID, 'text': 'pergunta'})
    page.locator('.ml-apr').get_by_text('Aguardando resposta no computador').wait_for()
    assert page.locator('.ml-apr button').count() == 0
    page.locator('.ml-detail-tit small:visible').filter(has_text='Aguardando uma decisão').wait_for()
    ctrl('/pc/decide', {'id': CHAT_ID, 'answers': {'Qual cor você prefere?': 'Azul'}})
    page.locator('.ml-apr').get_by_text('Respondido').wait_for()
    parada(page)

    passo('pedido, confirmação e texto sem HTML')
    envia(page, 'longo', confirma=False)
    ped(page).get_by_text('Aguardando confirmação no computador').wait_for()
    assert ta(page).input_value() == ''
    ctrl('/pc/pedido-confirmar')
    recebe(page, 'Resposta de exemplo')
    ctrl('/pc/chat-msg', {'id': CHAT_ID, 'text': 'eco <img src=x onerror="window.__xss=1"><script>window.__xss=1</script> [clique](javascript:alert(1)) fim-html'})
    recebe(page, 'fim-html')
    assert page.evaluate('() => [window.__xss || null, document.querySelectorAll(".ml-feed img, .ml-feed script, .ml-feed a").length]') == [None, 0]
    parada(page)

    passo('responder pergunta')
    envia(page, 'pergunta')
    c = page.locator('.ml-apr').last
    c.get_by_role('button', name='Responder', exact=True).wait_for()
    confere(page, 'pergunta')
    c.get_by_role('button', name='Responder', exact=True).click()
    c.get_by_text('Escolha ou escreva uma resposta.').wait_for()
    c.locator('label.ml-op').filter(has_text='Azul').click()
    shot(page, f'{rotulo}-02-pergunta')
    c.get_by_role('button', name='Responder', exact=True).click()
    recebe(page, 'Escolhido: Azul')
    parada(page)

    passo('negar ferramenta')
    envia(page, 'ferramenta')
    c = page.locator('.ml-apr').last
    c.get_by_text('Confirme no computador').wait_for()
    assert c.get_by_role('button', name=re.compile('Permitir')).count() == 0
    shot(page, f'{rotulo}-03-negar')
    todas_as_cores(page, 'negar')
    aparencia(page, 'voxel', 'dark')
    c.get_by_role('button', name='Negar', exact=True).click()
    recebe(page, 'Tudo bem, não fiz nada.')
    parada(page)

    passo('cancelar o próprio pedido em andamento')
    envia(page, 'demora')
    page.locator('.ml-detail-tit small:visible').filter(has_text='Respondendo…').wait_for()
    ped(page).get_by_role('button', name='Cancelar pedido').click()
    ped(page).get_by_text('Cancelado').first.wait_for()
    recebe(page, 'Resposta cancelada.')

    passo('cancelar antes de confirmar')
    permite('chat', PENDENTE_ID, 'pedir')
    abre(page, 'Conversa Pendente')
    envia(page, 'Pedido esperando o computador', confirma=False)
    ped(page).get_by_text('Aguardando confirmação no computador').wait_for()
    ped(page).get_by_role('button', name='Cancelar pedido').click()
    ped(page).get_by_text('Cancelado').wait_for()
    abre(page, 'Conversa Principal')
    recebe(page, 'Resposta de exemplo')


def p_rascunho(page, rotulo):
    permite('chat', CHAT_ID, 'pedir')
    abre(page, 'Conversa Principal')
    ta(page).fill('eco rascunho guardado')
    rede('503')
    page.locator('#offlineBar').wait_for()
    assert page.locator('#btnEnviarChat').is_disabled()
    assert ta(page).input_value() == 'eco rascunho guardado'
    confere(page, 'sem-conexao')
    shot(page, f'{rotulo}-04-sem-conexao')
    rede('corta')
    page.wait_for_timeout(2500)
    assert page.locator('#offlineBar').is_visible()
    rede('')
    online(page)  # volta sozinha
    page.reload()  # o iPhone descarta a página: o texto continua
    abre(page, 'Conversa Principal')
    ta(page).wait_for()
    assert ta(page).input_value() == 'eco rascunho guardado'

    passo('reenvio com o mesmo código')
    ids = []

    def olha(route):
        ids.append(route.request.post_data_json['clientMessageId'])
        route.abort() if len(ids) == 1 else route.continue_()

    page.route('**/api/mobile/chat/*/messages', olha)
    page.locator('#btnEnviarChat').click()
    page.get_by_text('Ele não vai repetido').wait_for()
    online(page)
    page.get_by_role('button', name='Enviar de novo').click()
    ctrl('/pc/pedido-confirmar')
    recebe(page, 'rascunho guardado')
    page.unroute('**/api/mobile/chat/*/messages')
    assert len(ids) == 2 and ids[0] == ids[1], ids
    parada(page)

    passo('resposta do envio se perde')
    antes = len(mensagens())
    ta(page).fill('eco resposta perdida')
    rede('engole')
    page.locator('#btnEnviarChat').click()
    page.locator('#offlineBar').wait_for()
    assert ta(page).input_value() == 'eco resposta perdida'
    rede('')
    online(page)
    page.wait_for_function('() => document.querySelector(".ml-compor textarea").value === ""')  # o computador já tinha: o rascunho sai
    ctrl('/pc/pedido-confirmar')
    recebe(page, 'resposta perdida')
    parada(page)
    assert mensagens()[antes:] == ['eco resposta perdida'], mensagens()[antes:]

    passo('texto digitado durante o envio não se perde')
    parado = []
    page.route('**/api/mobile/chat/*/messages', lambda r: parado.append(r))
    ta(page).fill('eco primeiro')
    page.locator('#btnEnviarChat').click()
    ta(page).fill('eco segundo, escrito depois')
    page.wait_for_timeout(200)
    parado[0].continue_()
    ctrl('/pc/pedido-confirmar')
    recebe(page, 'primeiro')
    parada(page)
    assert ta(page).input_value() == 'eco segundo, escrito depois'
    page.unroute('**/api/mobile/chat/*/messages')

    passo('muitos pedidos (429)')
    page.route('**/api/mobile/chat/*/messages', lambda r: r.fulfill(status=429, content_type='application/json', body='{"erro":{"code":"too_many","message":"Muitos pedidos seguidos. Espere um pouco."}}'))
    page.locator('#btnEnviarChat').click()
    page.locator('.ml-compor').get_by_text('Muitos pedidos seguidos').wait_for()
    assert ta(page).input_value() == 'eco segundo, escrito depois' and page.locator('#offlineBar').is_hidden()
    page.unroute('**/api/mobile/chat/*/messages')

    passo('troca de aba mantém rascunho e posição')
    page.evaluate('() => { document.querySelector(".ml-feed").scrollTop = 10; }')
    page.locator('#tabVideo').click()
    page.locator('#tabChat').click()
    assert page.evaluate('() => document.querySelector(".ml-feed").scrollTop') == 10
    assert ta(page).input_value() == 'eco segundo, escrito depois'
    ta(page).fill('')


def p_paginas(page, rotulo):
    """Páginas curtas e vazias, com "proximo", até o começo da conversa; e o que chega entre as duas leituras não some."""
    permite('chat', CHAT_ID, 'pedir')
    for i in range(1, 31):
        ctrl('/pc/chat-msg', {'id': CHAT_ID, 'text': f'eco marca-{i:02d}.'})
    abre(page, 'Conversa Principal')
    page.wait_for_function('() => [...document.querySelectorAll(".ml-msg.dela")].some((e) => e.textContent.includes("marca-30."))', timeout=60000)
    page.locator('.ml-voltar:visible').click()
    n = [0]
    vazias = set()

    def curta(route):
        n[0] += 1
        u = re.sub(r'limit=\d+', 'limit=7', route.request.url)
        cur = re.search(r'before=([^&]+)', u)
        if n[0] % 3 == 1 and cur and cur[1] not in vazias:  # o computador pode devolver página vazia com "proximo"
            vazias.add(cur[1])
            return route.fulfill(status=200, content_type='application/json', body=json.dumps({'itens': [], 'proximo': cur[1], 'ultimoEvento': 0}))
        if n[0] == 2:
            ctrl('/pc/chat-msg', {'id': CHAT_ID, 'text': 'eco entre-leituras'})
            page.wait_for_timeout(2000)
        route.continue_(url=u)

    page.route('**/history?*', curta)
    abre(page, 'Conversa Principal')
    page.wait_for_function('() => [...document.querySelectorAll(".ml-feed .ml-msg")].filter((e) => /entre-leituras/.test(e.textContent)).length === 2')
    mais = page.get_by_role('button', name='Carregar mensagens anteriores')
    for _ in range(60):
        if not mais.is_visible():
            break
        antes = page.locator('.ml-feed .ml-msg').count()
        mais.click()
        page.wait_for_function('(a) => document.querySelectorAll(".ml-feed .ml-msg").length > a || document.querySelector(".ml-mais").hidden', arg=antes)
    page.unroute('**/history?*')
    assert vazias and not mais.is_visible()
    marcas = re.findall(r'marca-\d\d\.', page.locator('.ml-feed').inner_text())
    assert marcas[::2] == marcas[1::2] == [f'marca-{i:02d}.' for i in range(1, 31)] or sorted(marcas) == sorted([f'marca-{i:02d}.' for i in range(1, 31)] * 2), marcas
    meus = [m.strip() for m in page.locator('.ml-feed .ml-msg.sua').all_inner_texts()]
    assert meus == [m.strip() for m in mensagens()], 'ordem diferente da do computador'


def p_vivo(page, rotulo):
    permite('chat', CHAT_ID, 'pedir')
    abre(page, 'Conversa Principal')
    page.locator('#btnEnviarChat').wait_for()
    page.wait_for_timeout(500)
    assert ctrl('/proxy/pendura')['n'] >= 1
    ctrl('/pc/chat-msg', {'id': CHAT_ID, 'text': 'eco depois do silencio'})
    recebe(page, 'depois do silencio', 60000)


def p_video(page, rotulo):
    permite('video', VIDEO_ID, 'pedir')
    page.locator('#tabVideo').click()
    abre(page, 'Edição Piloto')
    page.wait_for_function('() => { const i = document.querySelector(".ml-vd-preview img"); return i && !i.hidden && i.complete && i.naturalWidth > 0; }')
    confere(page, 'video')
    shot(page, f'{rotulo}-05-video')
    txt = page.locator('.ml-vd-card textarea')
    ini = page.get_by_label('Início')
    assert ini.input_value() == '3,5'
    txt.fill('Ajustar brilho na abertura')
    ini.fill('')
    page.locator('#btnEnviarVideo').click()
    page.get_by_text('Escreva o instante').wait_for()  # vazio não vira zero
    ini.fill('1:02,5')
    with page.expect_request('**/video/*/requests') as rq:
        page.locator('#btnEnviarVideo').click()
    assert rq.value.post_data_json['t'] == 62.5 and 'confirmaRevisao' not in rq.value.post_data_json
    card = page.locator('.ml-vd-card').last
    card.get_by_text('Aguardando confirmação no computador').wait_for()
    card.get_by_text('Para começar, mudar ou cancelar uma correção, use o computador.').wait_for()
    assert card.get_by_role('button', name='Cancelar pedido').count() == 0 and txt.input_value() == ''

    passo('vídeo mudou de revisão')
    txt.fill('Outro ajuste na revisão 1')
    ctrl('/video/rev2')
    page.wait_for_timeout(300)
    with page.expect_request('**/video/*/requests') as r1:
        page.locator('#btnEnviarVideo').click()
    page.get_by_text('já está na revisão 2').wait_for()
    confere(page, 'conflito')
    with page.expect_request('**/video/*/requests') as r2:
        page.get_by_role('button', name='Sim, enviar para a revisão 1').click()
    a, b = r1.value.post_data_json, r2.value.post_data_json
    assert a['id'] == b['id'] and b['confirmaRevisao'] is True and b['rev'] == 1
    page.get_by_text('Pedido recebido no computador').last.wait_for()

    passo('revisão não existe mais')
    page.wait_for_function('() => /revisão 2/.test(document.querySelector("#ws-video h3").textContent)', timeout=20000)  # sem nada escrito, acompanha o quadro
    txt.fill('Terceiro ajuste')
    page.route('**/video/*/requests', lambda r: r.fulfill(status=409, content_type='application/json', body='{"erro":{"code":"revision_gone","message":"x"}}'))
    page.locator('#btnEnviarVideo').click()
    page.get_by_text('não existe mais no computador').wait_for()
    page.unroute('**/video/*/requests')
    assert txt.input_value() == 'Terceiro ajuste'
    page.locator('#btnEnviarVideo').click()
    page.wait_for_function('() => document.querySelector(".ml-vd-card textarea").value === ""')
    todas_as_cores(page, 'video')
    aparencia(page, 'voxel', 'dark')
    page.locator('#tabChat').click()


def p_telas(page, rotulo):
    permite('chat', CHAT_ID, 'pedir')
    abre(page, 'Conversa Principal')
    page.locator('#btnEnviarChat').wait_for()
    for larg, alt in ((360, 780), (390, 844)):
        page.set_viewport_size({'width': larg, 'height': alt})
        todas_as_cores(page, f'chat-{larg}')
        shot(page, f'{rotulo}-06-chat-{larg}-moderno')
        page.locator('.ml-voltar:visible').click()
        todas_as_cores(page, f'lista-{larg}')
        shot(page, f'{rotulo}-06-lista-{larg}-moderno')
        abre(page, 'Conversa Principal')
    passo('teclado aberto: o campo continua à vista')
    page.set_viewport_size({'width': 360, 'height': 400})
    page.wait_for_timeout(200)
    caixa, feed = ta(page).bounding_box(), page.locator('.ml-feed').bounding_box()
    shot(page, f'{rotulo}-07-teclado')
    assert caixa['y'] + caixa['height'] <= 401 and feed['height'] >= 60, (caixa, feed)
    confere(page, 'teclado')
    page.set_viewport_size({'width': 360, 'height': 780})
    aparencia(page, 'voxel', 'light')
    shot(page, f'{rotulo}-07-chat-360-voxel')


def p_desktop(browser, ctx, rotulo, extra):
    c = browser.new_context(viewport={'width': 1440, 'height': 900}, storage_state=ctx.storage_state(), **extra)
    p = c.new_page()
    p.goto(ORIGEM + '/')
    p.locator('.ml-item').filter(has_text='Conversa Principal').first.click()
    p.locator('#btnEnviarChat').wait_for()
    todas_as_cores(p, 'chat-1440')
    assert p.locator('#ws-chat .ml-sidebar').is_visible() and p.locator('.ml-feed').is_visible()
    shot(p, f'{rotulo}-08-computador-chat')
    p.locator('#tabVideo').click()
    p.locator('.ml-item:visible').filter(has_text='Edição Piloto').first.click()
    p.locator('.ml-vd-preview img').wait_for()
    todas_as_cores(p, 'video-1440')
    aparencia(p, 'voxel', 'light')
    shot(p, f'{rotulo}-09-computador-video')
    # teclado: Esc fecha a janela e devolve o foco
    p.locator('#btnAparencia').focus()
    p.keyboard.press('Enter')
    p.get_by_role('dialog').wait_for()
    p.keyboard.press('Escape')
    assert p.evaluate('() => document.activeElement.id') == 'btnAparencia'
    c.close()


def p_fim(page, rotulo):
    passo('o MyLoot reabre (senha CSRF nova)')
    abre(page, 'Conversa Principal')
    ta(page).wait_for()
    parada(page)
    ctrl('/server/restart')
    ta(page).fill('eco depois do reinicio')
    page.wait_for_function('() => !document.querySelector("#btnEnviarChat").disabled', timeout=30000)
    page.locator('#btnEnviarChat').click()
    ctrl('/pc/pedido-confirmar')
    recebe(page, 'depois do reinicio')

    passo('abrir sem conexão')
    page.route('**/api/mobile/**', lambda r: r.abort())
    page.reload()
    page.get_by_role('heading', name='Sem conexão com o computador').wait_for()
    assert page.locator('#pairCodigo').count() == 0
    confere(page, 'abrir-sem-conexao')
    shot(page, f'{rotulo}-10-abrir-sem-conexao')
    page.unroute('**/api/mobile/**')
    page.locator('#tabChat').wait_for(timeout=20000)  # entra sozinha

    passo('retirar a conversa com ela aberta')
    abre(page, 'Conversa Principal')
    ta(page).fill('segredo no rascunho')
    permite('chat', CHAT_ID, None)
    page.get_by_text('não está mais disponível').first.wait_for()
    page.wait_for_function('() => ![...document.querySelectorAll(".ml-item")].some((e) => /Principal/.test(e.textContent))')

    passo('revogar')
    ctrl('/pc/revogar')
    page.locator('#pairCodigo').wait_for(timeout=25000)
    assert page.evaluate('() => sessionStorage.getItem("ml.mobile.rascunhos")') is None

    passo('parear de novo e desconectar em dois toques')
    parear(page, 'Celular Logout')
    page.locator('#btnAparencia').click()
    page.get_by_role('button', name='Desconectar este aparelho').click()
    page.wait_for_timeout(300)
    assert page.locator('#pairCodigo').count() == 0
    page.get_by_role('button', name='Toque de novo para desconectar').click()
    page.locator('#pairCodigo').wait_for()


def roda(browser, rotulo, extra):
    ctx = browser.new_context(viewport={'width': 360, 'height': 780}, has_touch=True, is_mobile=True, **extra)
    page = ctx.new_page()
    page.set_default_timeout(15000)
    erros = []
    page.on('pageerror', lambda e: erros.append(str(e)))
    page.on('console', lambda m: erros.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    try:
        page.goto(ORIGEM + '/')
        page.locator('#pairCodigo').wait_for()
        if SO:
            parear(page, 'Aparelho ' + rotulo)
            passo(SO)
            globals()['p_' + SO](page, rotulo)
            return print('CHROME_OK')
        passo('parear')
        todas_as_cores(page, 'parear')
        aparencia(page, 'voxel', 'dark')
        shot(page, f'{rotulo}-01-parear')
        page.locator('#pairCodigo').fill('00000000')
        page.locator('#pairApelido').fill('Celular')
        page.locator('#btnParear').click()
        page.locator('.ml-alerta[role=alert]:visible').wait_for()
        parear(page, 'Aparelho ' + rotulo, recarrega=True)
        for nome, fn in (('chat', p_chat), ('rascunho', p_rascunho), ('páginas', p_paginas), ('ao vivo parado', p_vivo), ('vídeo', p_video), ('telas', p_telas)):
            passo(nome)
            fn(page, rotulo)
        passo('computador 1440')
        p_desktop(browser, ctx, rotulo, extra)
        p_fim(page, rotulo)
        assert not erros, f'Erros na página: {erros}'
        ctx.close()
        print(rotulo.upper() + '_OK', flush=True)
    except Exception:
        shot(page, f'{rotulo}-FALHA')
        print('ERROS DA PÁGINA:', erros, flush=True)
        raise


with sync_playwright() as pw:
    nav = pw.chromium.launch(channel='chrome', headless=True, args=[f'--ignore-certificate-errors-spki-list={SPKI}', f'--host-resolver-rules=MAP {HOST}:443 127.0.0.1:{TLS_PORT}, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
    try:
        roda(nav, 'chrome', {'service_workers': 'block'})
    finally:
        nav.close()
    # O WebKit não deixa apontar o nome do computador para o proxy do teste: esta tela ainda precisa ser vista num iPhone.
    print('WEBKIT_NAO_TESTADO')
