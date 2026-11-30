"""Gera as capturas do MyLoot com dados fictícios e sem conexões externas.

Dependências: Node.js, Pillow, Playwright e Chrome ou Chromium do Playwright.
FFmpeg é opcional para capturar o player; sem ele, usa a prévia local.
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
RELEASE = json.loads((ROOT / 'versao.json').read_text(encoding='utf-8'))
VERSAO = RELEASE['versao']
FONT = SITE / 'fonts' / 'JetBrainsMono-Bold.ttf'
TITLE = 'Campanha Café Aurora'
CHAT = 'Roteiro de lançamento'
PASTA_VIDEO = '/estudio/projetos/cafe-aurora'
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
JOB = {
    'id': 'video-demo', 'titulo': TITLE, 'revisao': 2, 'chatSessionId': 'edicao-demo',
    'pastaTrabalho': PASTA_VIDEO, 'pastaVideo': PASTA_VIDEO,
    'pastaDoUsuario': True, 'pastaEstudio': '/estudio/materiais',
    'direcao': 'Monte um vídeo de 20 segundos com as cenas do preparo. Use o som da moagem na abertura.',
    'entregasLocais': {r: f'{PASTA_VIDEO}/entregas/aurora-v{r}.mp4' for r in (1, 2)},
}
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
    d.rounded_rectangle((w * .15, h * .19, w * .29, h * .205), radius=5, fill=acento)
    d.text((w * .15, h * .37), titulo, font=fonte(w // 15), fill=claro)
    d.text((w * .152, h * .67), subtitulo, font=fonte(w // 39), fill=claro)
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
        if ext == 'pdf':
            miniaturas = data / 'miniaturas'
            miniaturas.mkdir(exist_ok=True)
            im.save(miniaturas / (nome + '.jpg'), quality=91)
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


def catalogos():
    def modelos(nomes, niveis, rapido=False, ultracode=False):
        return [
            {'id': nome.lower().replace(' ', '-'), 'label': nome, 'efforts': niveis,
             'defaultEffort': 'medium', 'speeds': ['default', 'fast'] if rapido else ['default'],
             'ultracode': ultracode, 'inherited': i == 0}
            for i, nome in enumerate(nomes)
        ]

    def opcoes(lista, modos, padrao, status='ready'):
        return {'models': lista, 'modes': modos, 'status': status,
                'defaultModelId': lista[0]['id'] if lista else None, 'defaultModeId': padrao,
                'inherited': lista[0] if lista else {'efforts': [], 'defaultEffort': None,
                                                    'speeds': ['default'], 'ultracode': False}}

    return {
        'claude': opcoes(
            modelos(('Opus 5.5', 'Sonnet 5.5', 'Fable 5.2', 'Haiku 5.5'),
                    ['low', 'medium', 'high', 'xhigh', 'max'], ultracode=True),
            [{'id': 'auto', 'label': 'Automático'}], 'auto'),
        'codex': opcoes(
            modelos(('GPT-6.2-Sol', 'GPT-6.2-Astra'),
                    ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'], rapido=True),
            [{'id': 'read-only', 'label': 'Somente leitura'},
             {'id': 'workspace-write', 'label': 'Editar na pasta',
              'hint': 'Pede permissão para sair da pasta.'},
             {'id': 'danger-full-access', 'label': 'Acesso total sem perguntar', 'wide': True}],
            'workspace-write'),
        'antigravity': opcoes([], [], None, 'sessionRequired'),
    }


def quadro_aurora():
    """Cria a arte fictícia usada no anexo e no vídeo."""
    im = Image.new('RGB', (960, 540), '#442c24')
    d = ImageDraw.Draw(im)
    d.ellipse((580, -135, 1090, 395), fill='#603b2a')
    d.ellipse((646, 124, 987, 465), outline='#995f42', width=2)
    d.ellipse((663, 147, 955, 439), fill='#ad6140')
    d.ellipse((692, 176, 925, 409), fill='#c98258')
    d.ellipse((890, 269, 935, 324), outline='#f0bd83', width=12)
    d.ellipse((712, 204, 900, 392), fill='#f0bd83')
    d.ellipse((725, 217, 887, 379), fill='#4c2920')
    d.ellipse((740, 234, 872, 366), outline='#af7144', width=3)
    d.arc((758, 250, 853, 347), 200, 351, fill='#e0ae76', width=6)
    d.arc((782, 271, 838, 330), 32, 240, fill='#e0ae76', width=5)
    d.rounded_rectangle((70, 165, 122, 172), radius=3, fill='#e5a66f')
    d.text((69, 205), 'CAFÉ AURORA', font=fonte(75), fill='#fff2dc')
    d.text((75, 318), 'Um novo ritual para a sua manhã', font=fonte(23), fill='#f0cda9')
    quadro = BytesIO()
    im.save(quadro, 'PNG')
    return quadro.getvalue()


def clipe_demo(quadro, destino, ffmpeg):
    # Vinte segundos da própria arte, em um MP4 leve que o player abre normalmente.
    subprocess.run(
        [ffmpeg, '-y', '-hide_banner', '-loglevel', 'error', '-loop', '1', '-f', 'image2pipe',
         '-framerate', '12', '-i', 'pipe:0', '-t', '20', '-vf', 'scale=640:360',
         '-c:v', 'libx264', '-threads', '1', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p',
         '-movflags', '+faststart', str(destino)],
        input=quadro, check=True, timeout=20,
    )
    return destino.read_bytes()


def simulador(url, base, ffmpeg):
    instante = datetime.now().astimezone()
    agora = int(instante.timestamp() * 1000)
    projeto = {'id': 'estudio', 'name': 'Estúdio Aurora', 'cwd': SESSION['cwd']}
    catalogo = catalogos()
    nomes = {'claude': 'Claude Code', 'codex': 'Codex', 'antigravity': 'Antigravity'}
    providers = [
        {'id': k, 'label': n, 'status': 'ready', 'profiles': [
            {'id': k + '-demo', 'provider': k, 'label': 'Perfil de demonstração', 'status': 'ready'}
        ]}
        for k, n in nomes.items()
    ]

    def participante(ia, cwd, model_id=None):
        o = catalogo[ia]
        return {'id': ia + '-aurora', 'provider': ia, 'profileId': ia + '-demo',
                'label': nomes[ia], 'cwd': cwd, 'workspaceProjectId': projeto['id'],
                'modeId': o['defaultModeId'], 'modelId': model_id or o['defaultModelId'],
                'effort': 'medium', 'speed': None, 'ultracode': False, 'extraDirs': [],
                'started': True, 'inactive': False, 'options': o}

    codex = participante('codex', projeto['cwd'])
    claude = participante('claude', projeto['cwd'], 'sonnet-5.5')
    editor = participante('claude', PASTA_VIDEO, 'sonnet-5.5')
    sessao = {**SESSION, 'updatedAt': agora, 'participants': [codex, claude]}
    edicao = {**SESSION, 'id': JOB['chatSessionId'], 'title': 'Vídeo · ' + TITLE,
              'cwd': PASTA_VIDEO, 'updatedAt': agora, 'participants': [editor]}
    quadro = quadro_aurora()
    clipe = clipe_demo(quadro, base / 'aurora-demo.mp4', ffmpeg) if ffmpeg else None
    anexo = {'id': 'ad2dfb39-0464-42ac-89ea-f15b9c96607d', 'name': 'cartaz-aurora.png',
             'size': len(quadro), 'type': 'image/png'}

    def mensagem(mid, texto, ids, **dados):
        return ('message.user', None, {'messageId': mid, 'text': texto, 'participantIds': ids, **dados})

    def resposta(mid, parte, texto):
        return ('message.final', parte['id'], {'messageId': mid, 'text': texto})

    def historico(eventos):
        return [{'seq': i, 'ts': agora, 'type': tipo, 'data': dados,
                 **({'participantId': autor} if autor else {})}
                for i, (tipo, autor, dados) in enumerate(eventos, 1)]

    comum = 'Vamos lançar o Café Aurora com a arte em anexo.'
    roteiro = 'Monte um roteiro de 20 segundos focado no preparo do café.'
    lettering = 'Revise o lettering da arte para o vídeo funcionar sem áudio.'
    partes = [{'participantId': p['id'], 'text': f'{comum}\n{texto}'}
              for p, texto in [(codex, roteiro), (claude, lettering)]]
    conversa = historico([
        mensagem('pedido-roteiro', f'{comum}\n@Codex {roteiro}\n@Claude Code {lettering}',
                 [codex['id'], claude['id']], parts=partes, attachments=[anexo]),
        resposta('roteiro', codex, (
            '**0–4 s · Abertura.** Close nos grãos e som da moagem.\n\n'
            '**4–14 s · Preparo.** Alterne o fio de água, o vapor e o café caindo no filtro.\n\n'
            '**14–20 s · Fecho.** Xícara na luz da janela. Entra a assinatura Café Aurora.')),
        resposta('lettering', claude, (
            'Usaria **“Seu café começa aqui”** na abertura e deixaria **“Um novo ritual para a sua manhã”** '
            'só no quadro final. O creme da arte já tem bom contraste no fundo marrom. '
            'Deixe a assinatura na tela por uns três segundos para dar tempo de ler.')),
    ])
    pedido = {'id': 'ped-0123456789abcdef01234567', 'rev': 1, 'status': 'feito', 'revAplicada': 2,
              't': 16.5, 'texto': 'Aumente o contraste da assinatura e segure o último quadro por mais meio segundo.'}
    conversa_video = historico([
        mensagem('video-v1', 'Edição de vídeo no MyLoot. Revisão 1.', [editor['id']]),
        resposta('plano-video', editor, (
            '**Plano de edição**\n\n'
            'Abro com o som da moagem, corto para a água e o vapor e fecho com a xícara. '
            'Na assinatura, uso o creme da referência e mantenho o fundo marrom.')),
        mensagem('video-v2', f"Edição de vídeo no MyLoot. Revisão 2.\n\nPedido {pedido['id']}, "
                 f"relativo à revisão 1: {pedido['texto']}", [editor['id']]),
        resposta('ajuste-video', editor, (
            'Ajustei o contraste da assinatura e estendi a pausa no final. '
            'A versão 2 ficou com **20 segundos**, com a v1 guardada para comparar.')),
    ])
    rota_video = '/api/video/jobs/' + JOB['id']
    arquivos = [
        {'nome': nome, 'caminho': f'{PASTA_VIDEO}/{nome}', 'relativo': nome, 'tipo': 'video',
         'tamanho': tamanho, 'data': instante.isoformat(), 'marcado': True, 'externo': False}
        for nome, tamanho in [('moagem.mp4', 3200000), ('preparo.mp4', 5900000), ('xicara.mp4', 4100000)]
    ]
    job = {**JOB, 'atualizadoEm': instante.isoformat(), 'arquivosSelecionados': arquivos}
    video = {'job': job,
             'estado': {'estado': 'done', 'rev': 2, 'saida': True, 'progresso': 1},
             'entregas': [1, 2], 'ultimo': {'url': rota_video + '/quadro?rev=2&v=1', 'rev': 2, 'seq': 1, 't': 16.5},
             'pedidos': [pedido], 'pastaExiste': True,
             'anexos': [], 'contexto': {'roteiroTexto': 'Grãos, preparo e assinatura Café Aurora.'}}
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
    respostas = {
        '/api/chat/bootstrap': {'token': 'chat-demo'},
        '/api/chat/providers': {'platform': 'win32', 'providers': providers},
        '/api/chat/projects': {'items': [projeto]},
        '/api/chat/sessions': {'items': [sessao, {**sessao, 'id': 'briefing-demo', 'title': 'Briefing de apresentação'}]},
        '/api/video/jobs': {'jobs': [video['job']]},
        rota_video: video,
        '/api/video/skills': {'skills': []},
        '/api/atualizacao': {'nova': False},
        '/api/versao': {'versao': VERSAO, 'novidades': RELEASE['novidades']},
        '/api/musicas': {'faixas': ['game-loop.mp3', 'bossa-em-16-bit.mp3', 'save-room-loop.mp3']},
        '/api/ai/status': {'claude': {'ok': True}, 'codex': {'ok': True}},
        '/api/int/status': {'notion': False, 'trello': False},
        '/api/saida-nuvem': {'usava': False, 'visto': True},
    }
    for s, eventos in [(sessao, conversa), (edicao, conversa_video)]:
        rota_sessao = '/api/chat/sessions/' + s['id']
        respostas[rota_sessao] = {'session': s}
        respostas[rota_sessao + '/history'] = {'items': eventos, 'lastEventId': len(eventos)}
    opcoes_por_perfil = {
        f'/api/chat/providers/{k}/profiles/{k}-demo/options': o for k, o in catalogo.items()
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
        elif metodo == 'GET' and p in (rota_video + '/quadro', '/api/chat/attachments/' + anexo['id']):
            await route.fulfill(content_type='image/png', body=quadro)
        elif metodo == 'GET' and p == rota_video + '/saida' and clipe:
            headers = {'Accept-Ranges': 'bytes'}
            pedido = re.fullmatch(r'bytes=(\d+)-(\d*)', route.request.headers.get('range', ''))
            if pedido:
                inicio = int(pedido[1])
                fim = min(int(pedido[2] or len(clipe) - 1), len(clipe) - 1)
                if inicio > fim:
                    await route.fulfill(status=416, headers={'Content-Range': f'bytes */{len(clipe)}'})
                    return
                headers['Content-Range'] = f'bytes {inicio}-{fim}/{len(clipe)}'
                await route.fulfill(status=206, content_type='video/mp4', headers=headers,
                                    body=clipe[inicio:fim + 1])
            else:
                await route.fulfill(content_type='video/mp4', headers=headers, body=clipe)
        elif p == rota_video + '/stream':
            await route.fulfill(content_type='text/event-stream', body=sse)
        elif p == '/api/chat/sessions/conversa-demo/events':
            await route.fulfill(content_type='text/event-stream', body=': demo\n\n')
        elif p in ('/api/celular', '/api/celular/parear'):
            if p.endswith('/parear'):
                pareando = True
            estado = {**celular, 'pareamento': {'restam': 5, 'expiraEm': agora + 300000} if pareando else None}
            if p.endswith('/parear'):
                estado['codigo'] = '48163752'
            await route.fulfill(json=estado)
        elif metodo == 'GET' and p in opcoes_por_perfil:
            await route.fulfill(json=opcoes_por_perfil[p])
        elif metodo == 'GET' and p in respostas:
            await route.fulfill(json=respostas[p])
        elif p.startswith('/api/') and p not in api_local:
            await route.fulfill(status=403, json={'erro': 'Rota bloqueada na demonstração.'})
        else:
            await route.continue_()

    return rota


async def capturar(url, saida, base):
    async with async_playwright() as p:
        try:
            nav = await p.chromium.launch(channel='chrome')
        except PlaywrightError:
            nav = await p.chromium.launch()
        try:
            ctx = await nav.new_context(viewport={'width': 1600, 'height': 900},
                                        color_scheme='dark', reduced_motion='reduce', service_workers='block')
            ffmpeg = shutil.which('ffmpeg')
            await ctx.route('**/*', simulador(url, base, ffmpeg))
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
            await pg.add_style_tag(content='.pet-ola, #pet, .mc-float, .fx-voxel-label { display: none !important; }')

            async def foto(nome, trecho='', teste=None, manter_modal=False, mostrar_toast=False):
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
                if not mostrar_toast:
                    await pg.evaluate("document.querySelectorAll('.toast').forEach(e => e.remove())")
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
            await pg.locator('#selBt').click()
            for id_item in ('brief', 'roteiro'):
                await pg.locator(f'#libres [data-id="{id_item}"]').click()
            await foto('biblioteca_sel', teste='#selBar')
            await pg.locator('#selBt').click()
            await pg.locator('#libres [data-id="roteiro"]').click(button='right')
            await foto('enviar', teste='#ctx:not([hidden])')
            await pg.keyboard.press('Escape')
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
            await pg.locator('.ia-msg:not(.ia-sua)').nth(1).wait_for(state='visible')
            await pg.locator('.ia-an-mini img').wait_for(state='visible')
            await pg.locator('.cx-pilula').filter(has_text='GPT-6.2-Sol').wait_for(state='visible')
            await pg.locator('.cx-campo').fill('Agora junte o roteiro e o lettering numa versão para gravar.')
            await foto('ia')
            await pg.locator('.cx-pilula').click()
            await pg.get_by_role('slider', name='Esforço').and_(pg.locator('[aria-valuetext="Médio"]')).wait_for()
            await pg.get_by_role('radiogroup', name='Velocidade').wait_for()
            await foto('ia-menu', teste='.cx-permissao')
            await pg.keyboard.press('Escape')
            await pg.get_by_role('button', name='Retomar sessão e backup do chat').click()
            await pg.get_by_role('button', name='Contas e ferramentas', exact=True).click()
            await foto('contas', teste='.ia-perfil', manter_modal=True)
            await pg.evaluate('M.closeModal()')
            await pg.get_by_role('tab', name='Edição de vídeo').click()
            await pg.locator('.vd-lado .ia-abre').filter(has_text=TITLE).click()
            await pg.locator('.vd-log .ia-msg:not(.ia-sua)').nth(1).wait_for(state='visible')
            if ffmpeg:
                player = pg.locator('.vd-preview video:not([hidden])')
                await player.wait_for()
                await pg.wait_for_function("document.querySelector('.vd-preview video')?.readyState >= 4")
                await player.evaluate("(v) => { v.currentTime = 16.5; }")
                await pg.wait_for_function("""() => {
                    const v = document.querySelector('.vd-preview video');
                    return v?.readyState >= 4 && !v.seeking && v.currentTime === 16.5;
                }""")
            else:
                await pg.get_by_role('button', name='Voltar à prévia').click()
                await pg.locator('.vd-preview img:not([hidden])').wait_for()
            await pg.locator('.vd-aviso').wait_for(state='hidden')
            await pg.locator('.vd-compor .cx-pilula').filter(has_text='Sonnet 5.5').wait_for()
            await foto('video', teste='.vd-cartao.bom')
            await cfg('Acesso pelo celular')
            await pg.get_by_role('button', name='Parear aparelho').click()
            await foto('celular', '', '.cel-qr svg')
            await cfg('Diversão')
            await foto('mascote', '')
            await foto('musica', "M.go('home'); document.querySelector('#musBtn').click();")
            await foto('desfazer', """M.go('tasks');
                const t = [...document.querySelectorAll('#view [data-id]')].find(x => x.textContent.includes('Revisar roteiro do Café Aurora'));
                t?.querySelector('[data-a=check], .chk, input[type=checkbox]')?.click();""", '.toast', mostrar_toast=True)
            await foto('historico', "M.hist.abrir();", '#overlay .modal-h')
            await foto('lixeira', """for (const it of M.db.items.filter(x => ['ref', 'check'].includes(x.id))) M.paraLixeira('item', it);
                M.save(); M.go('trash');""", '#view', mostrar_toast=True)
            await foto('cliente', "M.go('clients'); M.openClient('c2');", '#overlay .modal-h')
            await foto('ferramentas_minhas', '''M.db.tools = M.FERRAMENTAS.slice(0, 4)
                .map((f, i) => ({ ...f, id: 'tool-demo-' + i, de: 'rec' })); M.go('tools');''', '.card.tool')
            await pg.get_by_role('tab', name='Recomendadas').click()
            await foto('ferramentas_rec', teste='.card.tool[data-i]')
            await cfg('IA (Claude, Codex e Gemini)')
            await pg.get_by_text('● encontrado', exact=True).first.wait_for()
            await foto('ia_cfg', teste='#iaRedo')
            await cfg('Google Drive')
            await pg.locator('#cPath').fill('/estudio/exportacoes')
            await foto('drive', teste='#cSync')
            await cfg('Dados e backup')
            await foto('backup', '', '#cBakInfo')
            await cfg('Versão')
            await foto('versao', '', '#verChk')
            await foto('novidades', "M.db.settings.versaoVista = '3.1.0'; await M.mostrarNovidades();",
                       '#overlay .nov')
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
        asyncio.run(capturar(url, saida, base))
    if opcoes.share:
        compartilhar(saida, (saida.parent if saida.name == 'telas' else saida) / 'share.jpg')


if __name__ == '__main__':
    main()
