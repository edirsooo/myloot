"""Gera as capturas do MyLoot com dados fictícios e sem conexões externas.

Dependências: Node.js, Pillow, Playwright e Chrome ou Chromium do Playwright.
Uso: python _ferramentas/prints_site.py [pasta-de-saída] [--share]
--share grava share.jpg ao lado de telas/ (ou dentro da pasta de saída personalizada).
MYLOOT_TESTE_LEVE é o caminho opcional para o teste_leve.js de uma cópia de trabalho.
"""
import argparse
import asyncio
from contextlib import contextmanager
from datetime import datetime, timedelta
import getpass
from io import BytesIO
import json
import os
from pathlib import Path
import re
import shutil
import socket
import subprocess
import tempfile
import time
from urllib.parse import urlsplit
from urllib.request import urlopen

from PIL import Image, ImageDraw, ImageFont, ImageOps
from playwright.async_api import async_playwright, Error as PlaywrightError

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / 'docs' / 'site'
VERSAO = json.loads((ROOT / 'versao.json').read_text(encoding='utf-8'))['versao']
FONT = SITE / 'fonts' / 'JetBrainsMono-Bold.ttf'
TITLE = 'Campanha Café Aurora'
CHAT = 'Roteiro de lançamento'
PRESETS = ('loot', 'lagoa', 'mata', 'ametista', 'pitanga', 'brasa', 'ouro', 'grafite')
STYLES = {
    'inicio': ('voxel', 'dark', 'loot'),
    'voxel-claro': ('voxel', 'light', 'ametista'),
    'voxel-escuro': ('voxel', 'dark', 'mata'),
    'moderno-claro': ('modern', 'light', 'lagoa'),
    'moderno-escuro': ('modern', 'dark', 'loot'),
    'temas': ('modern', 'dark', 'loot'),
}
SESSION = {'id': 'conversa-demo', 'title': CHAT, 'projectId': 'estudio',
           'state': 'active', 'cwd': '/estudio/aurora', 'revision': 1}
JOB = {'id': 'video-demo', 'titulo': TITLE, 'revisao': 2,
       'direcao': 'Apresentação de 20 segundos. Use bastante respiro no texto e cortes no ritmo da trilha.'}
PESSOAL = re.compile('|'.join(
    [r'[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}', r'\b[A-Z]:[\\/]']
    + [r'(?<!\w)' + re.escape(x) + r'(?!\w)' for x in
       {getpass.getuser(), socket.gethostname(), os.environ.get('USERNAME', ''),
        os.environ.get('COMPUTERNAME', '')} if len(x) > 2]), re.I)


def fonte(tamanho):
    return ImageFont.truetype(str(FONT), tamanho) if FONT.is_file() else ImageFont.load_default(size=tamanho)


def arte(titulo, subtitulo, cores, tamanho):
    """Cartaz de demonstração feito localmente, usado nos anexos e no quadro do vídeo."""
    w, h = tamanho
    bg, claro, acento = cores
    im = Image.new('RGB', tamanho, bg)
    d = ImageDraw.Draw(im)
    d.ellipse((w * .57, -h * .43, w * 1.15, h * .4), fill=acento)
    d.ellipse((w * .72, h * .58, w * 1.13, h * 1.32), outline=acento, width=max(2, w // 160))
    d.rounded_rectangle((w * .08, h * .19, w * .22, h * .205), radius=5, fill=acento)
    d.text((w * .08, h * .37), titulo, font=fonte(w // 15), fill=claro)
    d.text((w * .082, h * .67), subtitulo, font=fonte(w // 39), fill=claro)
    return im


def rodada():
    # A pasta de dados e a de perfis precisam nascer vazias em cada rodada.
    base = Path(tempfile.gettempdir()) / 'myloot-prints-site'
    base.mkdir(exist_ok=True)
    return Path(tempfile.mkdtemp(prefix='rodada-', dir=base))


def copiar_app(copia):
    helper = os.environ.get('MYLOOT_TESTE_LEVE')
    if helper:
        resultado = subprocess.check_output(
            ['node', str(Path(helper).resolve()), 'app', str(ROOT)], encoding='utf-8'
        ).strip()
        origem = Path(resultado)
    else:
        origem = ROOT
    copia.mkdir()
    for arquivo in origem.glob('*.js'):
        shutil.copy2(arquivo, copia / arquivo.name)
    for nome in ('public', 'chat', 'video', 'mobile'):
        shutil.copytree(origem / nome, copia / nome,
                        ignore=shutil.ignore_patterns('*.mp3', '*.mp4'))
    for nome in ('versao.json', 'MyLoot.ico'):
        shutil.copy2(origem / nome, copia / nome)
    # Os exemplos do pacote ficam de fora. Os anexos abaixo são criados do zero.


def porta_livre():
    for porta in range(7150, 7200):
        with socket.socket() as s:
            try:
                s.bind(('127.0.0.1', porta))
                return porta
            except OSError:
                continue
    raise RuntimeError('Nenhuma porta livre entre 7150 e 7199.')


@contextmanager
def servidor(base):
    app, data, perfis = (base / nome for nome in ('app', 'dados', 'perfis-vazios'))
    copiar_app(app)
    perfis.mkdir()
    porta = porta_livre()
    url = f'http://127.0.0.1:{porta}'
    env = {**os.environ, 'MYLOOT_DATA': str(data), 'MYLOOT_PORT': str(porta),
           'MYLOOT_CODEX_PROFILES_DIR': str(perfis), 'MYLOOT_SEM_AVISO': '1',
           'SEM_NAVEGADOR': '1'}
    log = base / 'servidor.log'
    with log.open('wb') as saida:
        processo = subprocess.Popen(['node', str(app / 'server.js')], cwd=app, env=env,
                                    stdout=saida, stderr=subprocess.STDOUT)
        try:
            for _ in range(100):
                if processo.poll() is not None:
                    break
                try:
                    with urlopen(url + '/api/ping', timeout=.3) as r:
                        if json.load(r).get('app') == 'myloot' and (data / 'db.json').is_file():
                            break
                except OSError:
                    pass
                time.sleep(.1)
            else:
                raise RuntimeError('O servidor de demonstração não respondeu.')
            if processo.poll() is not None:
                raise RuntimeError(f'O servidor de demonstração encerrou. Consulte {log}.')
            preparar_db(data)
            yield url
        finally:
            if processo.poll() is None:
                processo.terminate()
                processo.wait(timeout=10)


def preparar_db(data):
    arq = data / 'db.json'
    db = json.loads(arq.read_text(encoding='utf-8'))
    agora = datetime.now().astimezone()
    ms = int(agora.timestamp() * 1000)

    def dia(n):
        return (agora + timedelta(days=n)).date().isoformat()

    db['settings'].update(nome='Estúdio Aurora', aiSetupDone=True, versaoVista=VERSAO,
                          themeAuto=False, theme='dark', visualStyle='voxel',
                          corClaro=PRESETS[1], corEscuro=PRESETS[0], tourOff=True,
                          sounds=False, confetti=False)
    db['categories'] = [
        {'id': k, 'name': n, 'icon': em, 'color': cor}
        for k, n, em, cor in [('estudio', 'Estúdio', '🎬', '#b79bfa'),
                              ('estudos', 'Estudos', '📚', '#43ca9a'),
                              ('clientes', 'Clientes', '🤝', '#fba05f')]
    ]
    registros = [
        ('brief', 'nota', 'Briefing · Café Aurora', 'estudio', 'Campanha de lançamento com foco no ritual do café.', ['campanha', 'briefing']),
        ('roteiro', 'instrucao', 'Roteiro · Da torra à xícara', 'estudio', 'Abra com o som da moagem. Mostre a água e feche com a xícara.', ['vídeo', 'campanha']),
        ('paleta', 'estudo', 'Direção visual · Aurora', 'estudio', 'Tons quentes, luz da manhã e composição simples.', ['design', 'campanha']),
        ('guia', 'estudo', 'Guia · Captação de áudio', 'estudos', 'Teste o ambiente e grave 10 segundos de silêncio.', ['áudio', 'vídeo']),
        ('prompt', 'prompt', 'Ideias para a próxima campanha', 'estudio', 'Liste cinco ideias de conteúdo para uma cafeteria fictícia.', ['prompt', 'campanha']),
        ('reuniao', 'nota', 'Notas da reunião com a Casa Lume', 'clientes', 'Próxima conversa: aprovar referências e formato da entrega.', ['briefing', 'projeto']),
        ('ref', 'nota', 'Referências de tipografia', 'estudos', 'Compare hierarquia, espaçamento e leitura no celular.', ['design', 'estudo']),
        ('check', 'comando', 'Checklist de entrega', 'estudio', 'Conferir contraste, volume e versão final.', ['projeto', 'vídeo']),
    ]
    artes = [
        ('brief', 'CAFÉ AURORA', 'BRIEFING DE CAMPANHA', ('#402220', '#fff0d8', '#d4774b'), 'png'),
        ('paleta', 'DIREÇÃO VISUAL', 'CORES DA MANHÃ', ('#242548', '#f2edff', '#a39afb'), 'png'),
        ('guia', 'CAPTAÇÃO DE ÁUDIO', 'GUIA DE ESTÚDIO', ('#183535', '#e1ffd9', '#68cdb0'), 'pdf'),
    ]
    anexos = {}
    for chave, titulo, subtitulo, cores, ext in artes:
        nome = f'{chave}-demo.{ext}'
        arquivo = data / 'anexos' / nome
        im = arte(titulo, subtitulo, cores, (560, 320))
        im.save(arquivo, 'PDF' if ext == 'pdf' else 'PNG')
        anexos[chave] = [{'id': nome, 'name': nome, 'file': nome, 'size': arquivo.stat().st_size}]
    db['items'] = [
        {'id': k, 'type': tipo, 'title': t, 'cat': cat, 'desc': desc, 'tags': tags,
         'content': f'{desc}\n\nReferência: [[Direção visual · Aurora]].\n\nEntregar uma prévia para aprovação.',
         'checklist': [{'id': 'rev', 't': 'Revisar a primeira versão', 'done': i % 2 == 0}],
         'attachments': anexos.get(k, []), 'client': 'c2' if cat == 'estudio' else '',
         'fav': i in (0, 2), 'created': ms - i * 60000, 'updated': ms - i * 60000}
        for i, (k, tipo, t, cat, desc, tags) in enumerate(registros)
    ]
    db['tasks'] = [
        {'id': f't{i}', 'text': t, 'date': dia(n), 'hora': hora, 'prio': p, 'done': done,
         'created': ms, 'doneAt': ms if done else 0}
        for i, (t, n, hora, p, done) in enumerate([
            ('Revisar roteiro do Café Aurora', 0, '10:00', 'alta', False),
            ('Enviar proposta para a Casa Lume', 0, '14:00', 'media', False),
            ('Separar referências de iluminação', 1, '09:30', 'baixa', False),
            ('Montar o calendário de dezembro', 3, '11:00', 'media', False),
            ('Subir a primeira prévia da campanha', -1, '', 'media', True),
            ('Organizar a pasta de materiais', -2, '', 'baixa', True),
        ])
    ]
    db['clients'] = [
        {'id': f'c{i}', 'nome': n, 'empresa': e, 'status': s, 'notas': 'Projeto de demonstração.',
         'created': ms, 'updated': ms}
        for i, (n, e, s) in enumerate([
            ('Nina Vale', 'Casa Lume', 'prospect'), ('Caio Luz', 'Pomar Norte', 'prospect'),
            ('Lia Lago', 'Café Aurora', 'ativo'), ('Ravi Serra', 'Oficina Ipê', 'ativo'),
            ('Eva Sol', 'Editora Nuvem', 'pausado'), ('Theo Mar', 'Estúdio Pinhal', 'encerrado'),
        ])
    ]
    db['opps'] = [
        {'id': f'o{i}', 'client': f'c{c}', 'titulo': t, 'estagio': e, 'valor': v,
         'previsao': dia(4 + i), 'created': ms, 'updated': ms}
        for i, (c, t, e, v) in enumerate([
            (1, 'Ensaio da nova coleção', 'lead', 1800), (0, 'Identidade de verão', 'proposta', 3800),
            (2, 'Série da torra à xícara', 'negoc', 5200), (3, 'Fotos do catálogo', 'ganho', 2800),
            (5, 'Capa da edição especial', 'perdido', 950),
        ])
    ]
    db['fin'] = [
        {'id': f'f{i}', 'desc': t, 'tipo': tipo, 'valor': valor, 'pago': n <= 0,
         'data': dia(n), 'pagoEm': dia(n) if n <= 0 else '', 'created': ms}
        for i, (t, tipo, valor, n) in enumerate([
            ('Café Aurora · entrada', 'entrada', 2600, -4), ('Casa Lume · sinal', 'entrada', 1250, 0),
            ('Oficina Ipê · entrega', 'entrada', 2800, 3), ('Assinatura de edição', 'saida', 90, -2),
            ('Aluguel de equipamento', 'saida', 480, 2), ('Transporte do ensaio', 'saida', 160, -1),
            *[(n, tp, v + k * p, -30 * k) for k in range(1, 6) for n, tp, v, p in
              (('Projetos do mês', 'entrada', 3900, -320), ('Custos do mês', 'saida', 640, 45))],
        ])
    ]
    db['habits'] = [
        {'id': f'h{i}', 'em': em, 'nome': n, 'freq': 'dia', 'vezes': 1,
         'alvo': total, 'un': un, 'criado': dia(-15), 'log': {dia(-k): 1 for k in range(1, 8)}}
        for i, (em, n, total, un) in enumerate([
            ('💧', 'Beber água', 8, 'copos'), ('📚', 'Ler 20 minutos', 1, 'vez'),
            ('✍️', 'Escrever ideias', 1, 'vez'),
        ])
    ]
    db['goals'] = [{'id': 'g1', 'em': '🎬', 'nome': 'Publicar 30 vídeos', 'alvo': 30,
                    'atual': 18, 'un': 'vídeos', 'prazo': dia(30), 'criado': dia(-20), 'hist': []}]
    db['game'].update(xp=265, streak={'last': dia(0), 'count': 6},
                      log={dia(-i): {'xp': x, 'by': {}} for i, x in enumerate((20, 35, 15, 40, 25, 50, 30))})
    arq.write_text(json.dumps(db, ensure_ascii=False), encoding='utf-8')


def simulador(url):
    agora = int(time.time() * 1000)
    projeto = {'id': 'estudio', 'name': 'Estúdio Aurora', 'cwd': '/estudio/aurora'}
    modelo = {'id': 'modelo-demo', 'label': 'Modelo padrão', 'efforts': ['medium']}
    modo = {'id': 'read-only', 'label': 'Somente leitura'}
    opcoes = {'models': [modelo], 'modes': [modo], 'efforts': [], 'defaultModelId': modelo['id'],
              'defaultModeId': modo['id'], 'inherited': {'label': '', 'efforts': []}}
    providers = [
        {'id': k, 'label': n, 'status': 'ready', 'profiles': [
            {'id': k + '-demo', 'provider': k, 'label': 'Perfil de demonstração', 'status': 'ready'}
        ]}
        for k, n in [('claude', 'Claude Code'), ('codex', 'Codex'), ('antigravity', 'Antigravity')]
    ]
    participante = {'id': 'agente-demo', 'provider': 'codex', 'profileId': 'codex-demo',
                    'label': 'Codex', 'cwd': projeto['cwd'], 'workspaceProjectId': projeto['id'],
                    'modeId': modo['id'], 'modelId': modelo['id'], 'options': opcoes}
    s = {**SESSION, 'updatedAt': agora, 'participants': [participante]}
    eventos = [
        ('message.user', {'participantIds': [participante['id']],
                          'text': 'Monte um roteiro de 20 segundos para apresentar o Café Aurora. Quero mostrar o preparo e fechar com um convite.'}),
        ('message.final', {'messageId': 'm2', 'text': (
            '### Da torra à xícara\n\n'
            '1. **0–4 s · Abertura** — close nos grãos e som da moagem. Texto: “Toda manhã começa com um ritual.”\n'
            '2. **4–14 s · Preparo** — água, filtro e vapor em três cortes curtos. Deixe a trilha baixa para ouvir o café cair.\n'
            '3. **14–20 s · Convite** — xícara na luz da janela. Texto: “Renove seu ritual. Conheça o Café Aurora.”')}),
    ]
    historico = [{'seq': i, 'ts': agora, 'type': t, 'data': d, 'participantId': participante['id']}
                 for i, (t, d) in enumerate(eventos, 1)]
    video = {'job': JOB, 'estado': {'estado': 'running', 'rev': 2, 'progresso': .62},
             'entregas': [1], 'ultimo': {'url': '/print-frame.png', 'rev': 2, 't': 8.4},
             'pedidos': [{'id': 'p1', 'rev': 1, 'status': 'feito', 'revAplicada': 2, 't': 8.4,
                          'texto': 'Aumentar o contraste do lettering e segurar o quadro por mais meio segundo.'}],
             'anexos': [], 'contexto': {'roteiroTexto': 'Grãos → preparo → convite.'}}
    celular = {
        'token': 'token-demo', 'conta': 'Conta de demonstração', 'origem': 'https://estudio.exemplo.invalid',
        'porta': 7188, 'ligado': True, 'noAr': True, 'comando': 'tailscale serve 7188',
        'comandoDesligar': 'tailscale serve reset',
        'aparelhos': [{'id': 'telefone-demo', 'apelido': 'Celular do estúdio', 'conectado': True,
                       'expiraEm': agora + 86400000, 'itens': {'chat': {'conversa-demo': 'ver'}, 'video': {}}}],
        'pedidos': [{'id': 'pedido-demo', 'apelido': 'Celular do estúdio', 'titulo': CHAT, 'pode': True,
                     'texto': 'Sugira uma abertura mais curta para o vídeo.', 'marca': 'demo',
                     'criadoEm': agora, 'expiraEm': agora + 600000,
                     'acessos': [{'nome': 'Codex', 'ia': 'Codex', 'modo': 'Somente leitura',
                                  'pasta': '/estudio/aurora', 'confia': True}]}],
    }
    pareando = False
    quadro = BytesIO()
    arte('CAFÉ AURORA', 'UM NOVO RITUAL PARA A SUA MANHÃ',
         ('#3b2927', '#ffedd4', '#d0804d'), (640, 360)).save(quadro, 'PNG')

    respostas = {
        '/api/chat/bootstrap': {'token': 'chat-demo'},
        '/api/chat/providers': {'platform': 'win32', 'providers': providers},
        '/api/chat/projects': {'items': [projeto]},
        '/api/chat/sessions': {'items': [s, {**s, 'id': 'briefing-demo', 'title': 'Briefing de apresentação'}]},
        '/api/chat/sessions/conversa-demo': {'session': s},
        '/api/chat/sessions/conversa-demo/history': {'items': historico, 'lastEventId': len(historico)},
        '/api/video/jobs': {'jobs': [JOB]},
        '/api/video/jobs/video-demo': video,
        '/api/video/skills': {'skills': []},
        '/api/atualizacao': {'nova': False},
        '/api/versao': {'versao': VERSAO},
        '/api/musicas': {'faixas': ['game-loop.mp3', 'bossa-em-16-bit.mp3', 'save-room-loop.mp3']},
        '/api/ai/status': {},
        '/api/int/status': {'notion': False, 'trello': False},
        '/api/saida-nuvem': {'usava': False, 'visto': True},
    }
    sse = (
        'event: job.estado\ndata: ' + json.dumps(video, ensure_ascii=False) + '\n\n'
        'event: job.quadro\ndata: ' + json.dumps(video['ultimo']) + '\n\n'
    )
    api_local = {'/api/ping', '/api/db', '/api/rev', '/api/focus', '/api/focus/start',
                 '/api/focus/stop', '/api/musicas', '/api/backups', '/api/backup/completo',
                 '/api/miniatura', '/api/recuperado'}

    async def rota(route):
        nonlocal pareando
        endereco = urlsplit(route.request.url)
        p, metodo = endereco.path, route.request.method
        if f'{endereco.scheme}://{endereco.netloc}' != url:
            await route.abort()
        elif p == '/print-frame.png':
            await route.fulfill(content_type='image/png', body=quadro.getvalue())
        elif p in ('/api/chat/sessions/conversa-demo/events', '/api/video/jobs/video-demo/stream'):
            await route.fulfill(content_type='text/event-stream', body=sse if '/video/' in p else ': demo\n\n')
        elif p in ('/api/celular', '/api/celular/parear'):
            if p.endswith('/parear'):
                pareando = True
            estado = {**celular, 'pareamento': {'restam': 5, 'expiraEm': agora + 300000} if pareando else None}
            if p.endswith('/parear'):
                estado['codigo'] = '48163752'
            await route.fulfill(json=estado)
        elif metodo == 'GET' and p.startswith('/api/chat/providers/') and p.endswith('/options'):
            await route.fulfill(json=opcoes)
        elif metodo == 'GET' and p in respostas:
            await route.fulfill(json=respostas[p])
        elif p.startswith('/api/') and p not in api_local:
            await route.fulfill(status=403, json={'erro': 'Rota bloqueada na demonstração.'})
        else:
            await route.continue_()

    return rota


async def capturar(url, saida):
    async with async_playwright() as p:
        try:
            nav = await p.chromium.launch(channel='chrome')
        except PlaywrightError:
            nav = await p.chromium.launch()
        try:
            ctx = await nav.new_context(viewport={'width': 1600, 'height': 900},
                                        color_scheme='dark', reduced_motion='reduce', service_workers='block')
            await ctx.route('**/*', simulador(url))
            await ctx.add_init_script(r'''(() => {
                const realFetch = window.fetch.bind(window);
                window.fetch = async (url, init) => {
                    const resposta = await realFetch(url, init);
                    if (typeof url !== 'string' || !url.startsWith('/api/chat/sessions/conversa-demo/events?')) return resposta;
                    // O histórico já veio na sua rota. Mantém a conexão simulada aberta após o comentário do SSE.
                    const corpo = new ReadableStream({
                        start(controle) {
                            controle.enqueue(new TextEncoder().encode(': demo\n\n'));
                            init.signal.addEventListener('abort', () => controle.close(), {once: true});
                        },
                    });
                    return new Response(corpo, {headers: resposta.headers});
                };
            })();''')
            pg = await ctx.new_page()
            erros_js = []
            pg.on('pageerror', lambda erro: erros_js.append(str(erro)))
            await pg.goto(url, wait_until='domcontentloaded')
            await pg.wait_for_function("window.M?.inicioPronto === true")
            await pg.add_style_tag(content='.pet-ola, #pet { display: none !important; }')

            async def foto(nome, trecho='', teste=None, manter_modal=False):
                await pg.evaluate(f"""async () => {{
                    if (!{str(manter_modal).lower()}) M.closeModal();
                    document.querySelectorAll('.toast').forEach(e => e.remove());
                    window.scrollTo(0, 0);
                    {trecho}
                }}""")
                if teste:
                    await pg.locator(teste).first.wait_for(state='visible')
                await pg.evaluate("""async () => {
                    await document.fonts.ready;
                    await Promise.all([...document.querySelectorAll('#view img')]
                      .filter(img => img.getBoundingClientRect().top < innerHeight && img.offsetWidth)
                      .map(img => img.decode().catch(() => {})));
                }""")
                await pg.wait_for_timeout(280)
                texto = await pg.evaluate("""() => [
                    document.body.innerText,
                    ...[...document.querySelectorAll('input, textarea, [title]')]
                        .filter(e => e.getClientRects().length > 0)
                        .map(e => [e.value, e.title].join(' ')),
                ].join(' ')""")
                if PESSOAL.search(texto):
                    raise RuntimeError(f'{nome}: possível dado pessoal. Captura bloqueada.')
                buffer = await pg.screenshot(animations='disabled')
                with Image.open(BytesIO(buffer)) as im:
                    im.convert('RGB').save(saida / f'{nome}.webp', quality=86, method=5)
                print(f'OK {nome}', flush=True)

            async def cfg(nome):
                await pg.evaluate("M.go('cfg')")
                await pg.locator('#cfgMenu').get_by_role('button', name=nome, exact=True).click()

            for nome, (visual, modo, cor) in STYLES.items():
                await pg.evaluate("""([visualStyle, theme, cor]) => {
                    const corClaro = theme === 'light' ? cor : 'lagoa';
                    const corEscuro = theme === 'dark' ? cor : 'loot';
                    Object.assign(M.db.settings, { visualStyle, theme, themeAuto: false, corClaro, corEscuro });
                    M.applySettings();
                }""", [visual, modo, cor])
                if nome == 'temas':
                    await cfg('Aparência')
                    await foto(nome, 'M.db.settings.fontScale = 0.9; M.applySettings();', '#temaGrade .tema-cartao')
                    await pg.evaluate("M.db.settings.fontScale = 1; M.applySettings();")
                else:
                    await foto(nome, "M.go('home');", '#view .panel')
            await pg.evaluate("""() => {
                Object.assign(M.db.settings, { visualStyle: 'modern', theme: 'dark', corEscuro: 'loot' });
                M.applySettings();
            }""")
            await foto('biblioteca', "M.ui.cat = ''; M.ui.q = ''; M.db.settings.view = 'grid'; M.go('lib');", '#view .aprev')
            await foto('busca', "M.openSearch(); const i = document.activeElement; i.value = 'brief'; i.dispatchEvent(new Event('input', {bubbles: true}));", '#overlay input')
            await foto('ficha', "M.go('lib'); M.openItem('brief');", '#overlay .modal-h')
            for nome, tela in [('tarefas', 'tasks'), ('calendario', 'cal'), ('rotina', 'rot'),
                               ('financeiro', 'fin'), ('conquistas', 'ach')]:
                await foto(nome, f"M.go('{tela}');")
            for nome, modo in [('funil', 'funil'), ('oportunidades', 'opps')]:
                await foto(nome, f"""M.db.settings.fontScale = {'0.9' if modo == 'opps' else '1'};
                    M.applySettings(); M.go('clients'); document.querySelector('#cliV [data-v="{modo}"]').click();""", '#view .board')
            await pg.evaluate("M.db.settings.fontScale = 1; M.applySettings();")
            await foto('foco', "M.go('home'); M.focusToggle();")
            await pg.evaluate("M.go('ia')")
            await pg.locator('.ia-abre').filter(has_text=CHAT).click()
            await foto('ia', '', '.ia-msg:not(.ia-sua)')
            await pg.get_by_role('button', name='Retomar sessão e backup do chat').click()
            await pg.get_by_role('button', name='Contas e ferramentas', exact=True).click()
            await foto('contas', teste='.ia-perfil', manter_modal=True)
            await pg.evaluate('M.closeModal()')
            await pg.get_by_role('tab', name='Edição de vídeo').click()
            await pg.locator('.vd-bar select[data-v=jobs]').select_option(JOB['id'])
            quadro = '.vd-preview img:not([hidden])'
            await pg.locator(quadro).wait_for(state='visible')
            await foto('video', """document.querySelector('.vd-col details').open = true;
                M.db.settings.fontScale = 0.9; M.applySettings();""", quadro)
            await pg.evaluate("M.db.settings.fontScale = 1; M.applySettings();")
            await cfg('Acesso pelo celular')
            await pg.get_by_role('button', name='Parear aparelho').click()
            await foto('celular', '', '.cel-qr svg')
            await cfg('Diversão')
            await foto('mascote', '')
            await foto('musica', "M.go('home'); document.querySelector('#musBtn').click();")
            await foto('desfazer', """M.go('tasks');
                const t = [...document.querySelectorAll('#view [data-id]')].find(x => x.textContent.includes('Revisar roteiro do Café Aurora'));
                t?.querySelector('[data-a=check], .chk, input[type=checkbox]')?.click();""", '.toast')
            await foto('historico', "M.hist.abrir();", '#overlay .modal-h')
            await foto('lixeira', """for (const it of M.db.items.filter(x => ['ref', 'check'].includes(x.id))) M.paraLixeira('item', it);
                M.save(); M.go('trash');""", '#view')
            await cfg('Dados e backup')
            await foto('backup', '', '#cBakInfo')
            await cfg('Versão')
            await foto('versao', '', '#verChk')
            if erros_js:
                raise RuntimeError('Erros do navegador: ' + '\n'.join(erros_js))
        finally:
            await nav.close()


def compartilhar(saida, caminho):
    im = Image.new('RGB', (1200, 630), '#0c1224')
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((32, 32, 1168, 598), radius=28, fill='#151f35', outline='#303d59', width=2)
    d.text((64, 84), 'MYLOOT', fill='#ff9e44', font=fonte(72))
    d.text((68, 187), 'Seu inventário pessoal', fill='#ffffff', font=fonte(25))
    d.text((68, 233), 'Grátis · Código aberto', fill='#d7deef', font=fonte(17))
    for nome, tamanho, pos in [
        ('biblioteca', (560, 315), (578, 58)),
        ('ia', (440, 248), (701, 319)),
        ('voxel-claro', (482, 271), (63, 295)),
    ]:
        with Image.open(saida / f'{nome}.webp') as tela:
            im.paste(ImageOps.fit(tela.convert('RGB'), tamanho), pos)
    im.save(caminho, quality=91, optimize=True)
    print(f'OK {caminho}')


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('saida', type=Path, nargs='?', help='Pasta das capturas (padrão: docs/site/telas)')
    args.add_argument('--share', action='store_true', help='Gera também a imagem de compartilhamento')
    opcoes = args.parse_args()
    saida = (opcoes.saida or SITE / 'telas').resolve()
    saida.mkdir(parents=True, exist_ok=True)
    base = rodada()
    with servidor(base) as url:
        asyncio.run(capturar(url, saida))
    if opcoes.share:
        compartilhar(saida, (saida.parent if saida.name == 'telas' else saida) / 'share.jpg')


if __name__ == '__main__':
    main()
