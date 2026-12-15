// Ícones monocromáticos 20x20 (traço 1.75, currentColor) para o estilo Moderno do MyLoot.
// Desenhos geométricos originais em grade 20x20 (sem dependências externas).
(function () {
  const ICONS = {
    // ----- Navegação (13 telas) -----
    marca: '<path d="M2 7.4 9.2 3a1.6 1.6 0 0 1 1.6 0L18 7.4l-7.2 4.4a1.6 1.6 0 0 1-1.6 0L2 7.4Z" fill="currentColor" stroke="none"/><path d="m3.1 10.9 6.2 3.7a1.4 1.4 0 0 0 1.4 0l6.2-3.7M3.1 14.2l6.2 3.6a1.4 1.4 0 0 0 1.4 0l6.2-3.6"/>',
    retorno: '<path d="M16 5v5.5a2 2 0 0 1-2 2H4m4-4-4 4 4 4"/>',
    captura: '<path d="M14.8 10.4v4.3a2 2 0 0 1-2 2H5.3a2 2 0 0 1-2-2V7.2a2 2 0 0 1 2-2h4.3"/><path d="m8 12 1-3 6-6a1.4 1.4 0 0 1 2 2l-6 6-3 1Z"/>',
    centro: '<circle cx="10" cy="10" r="6"/><path d="M10 2v3m0 10v3M2 10h3m10 0h3"/><circle cx="10" cy="10" r="1" fill="currentColor"/>',
    carteira: '<path d="M16.5 7V5.5H5a2 2 0 0 1-.4-4L14 1v4.5M3 5v10a2 2 0 0 0 2 2h11.5v-3.5"/><path d="M17.5 9H13a2 2 0 0 0 0 4h4.5z"/>',
    conversa: '<path d="M4 4h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H8l-4 3v-3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z"/>',
    email: '<rect x="3" y="5" width="14" height="10" rx="2"/><path d="m4 6 6 5 6-5"/>',
    camera: '<rect x="3" y="3" width="14" height="14" rx="4"/><circle cx="10" cy="10" r="3"/><path d="M14 6h.01"/>',
    cadeado: '<rect x="4.5" y="8" width="11" height="8.5" rx="2"/><path d="M7 8V6a3 3 0 0 1 6 0v2M10 11.5v2"/>',
    home: '<path d="M2.75 9.5L10 3.25l7.25 6.25"/><path d="M4.75 8.5v8.25h10.5V8.5"/><path d="M8.25 16.75v-4.25h3.5v4.25"/>',
    lib: '<path d="M3 6.75h14v9.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 16.25v-9.5z"/><path d="M2.25 4.25a1 1 0 0 1 1-1h13.5a1 1 0 0 1 1 1v2.5H2.25v-2.5z"/><path d="M8 10.75h4"/>',
    tasks: '<rect x="3" y="3" width="14" height="14" rx="3"/><path d="M6.75 10.25l2.25 2.25 4.5-4.75"/>',
    rot: '<circle cx="10" cy="10" r="7"/><circle cx="10" cy="10" r="3.5"/><circle cx="10" cy="10" r="0.9" fill="currentColor" stroke="none"/>',
    cal: '<rect x="3" y="4.5" width="14" height="12.5" rx="2"/><path d="M3 8.5h14M7 2.75v3M13 2.75v3M7 12h2M11 12h2"/>',
    clients: '<circle cx="7.5" cy="7" r="2.75"/><path d="M2.5 16.5c0-2.5 2.25-4 5-4s5 1.5 5 4"/><path d="M13.5 4.75a2.5 2.5 0 0 1 0 4.5M14.5 12.75c1.8.4 3 1.6 3 3.75"/>',
    fin: '<circle cx="10" cy="10" r="7.25"/><path d="M10 5v10M12.25 7.5c0-.9-1-1.5-2.25-1.5s-2.25.6-2.25 1.5c0 1.15 1.15 1.6 2.25 1.9 1.1.3 2.25.75 2.25 1.95 0 .95-1 1.65-2.25 1.65s-2.25-.7-2.25-1.65"/>',
    trello: '<rect x="2.75" y="3.5" width="14.5" height="13" rx="2"/><rect x="5.25" y="6" width="3.5" height="7.5" rx="0.75"/><rect x="11.25" y="6" width="3.5" height="4.75" rx="0.75"/>',
    notion: '<rect x="3.5" y="2.75" width="13" height="14.5" rx="2"/><path d="M6.75 6.5h6.5M6.75 10h6.5M6.75 13.5h3.75"/>',
    tools: '<path d="M13.2 4.3a4 4 0 0 0-5.1 5.1l-4.5 4.5a1.4 1.4 0 0 0 2 2l4.5-4.5a4 4 0 0 0 5.1-5.1l-2.3 2.3-2-2 2.3-2.3z"/>',
    ach: '<path d="M6 3.5h8v4.75a4 4 0 0 1-8 0V3.5z"/><path d="M6 5H3.5v1.5A2.5 2.5 0 0 0 6 9M14 5h2.5v1.5A2.5 2.5 0 0 1 14 9M10 12.25v4M6.5 16.5h7"/>',
    trash: '<path d="M3.5 5.5h13M8 5.5V4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5M5.5 5.5l.75 10.5a1.5 1.5 0 0 0 1.5 1.4h4.5a1.5 1.5 0 0 0 1.5-1.4l.75-10.5M8.5 9v5M11.5 9v5"/>',
    cfg: '<circle cx="10" cy="10" r="2.5"/><path d="M8.8 3h2.4l.4 1.6a5.4 5.4 0 0 1 1.4.6l1.4-.9 1.7 1.7-.9 1.4c.25.44.45.91.6 1.4l1.6.4v2.4l-1.6.4a5.4 5.4 0 0 1-.6 1.4l.9 1.4-1.7 1.7-1.4-.9a5.4 5.4 0 0 1-1.4.6L11.2 17H8.8l-.4-1.6a5.4 5.4 0 0 1-1.4-.6l-1.4.9-1.7-1.7.9-1.4a5.4 5.4 0 0 1-.6-1.4L2.6 11.2V8.8l1.6-.4c.15-.49.35-.96.6-1.4l-.9-1.4 1.7-1.7 1.4.9c.44-.25.91-.45 1.4-.6L8.8 3z"/>',

    // ----- Barra lateral, HUD e navegação -----
    novo: '<path d="M10 4v12M4 10h12"/>',
    voz: '<rect x="7.5" y="2.75" width="5" height="8.5" rx="2.5"/><path d="M4.75 9.5a5.25 5.25 0 0 0 10.5 0M10 14.75v2.75M7.25 17.5h5.5"/>',
    buscar: '<circle cx="9" cy="9" r="5.5"/><path d="M13.2 13.2l3.8 3.8"/>',
    historico: '<path d="M3.5 9.5a6.5 6.5 0 1 1 1.75 4.75M3.5 5.25v4.25h4.25M10 6.5v3.75l2.5 1.5"/>',
    bug: '<path d="M7.5 6.5a2.5 2.5 0 0 1 5 0"/><rect x="6" y="6.5" width="8" height="9.5" rx="4"/><path d="M6 10.5h8M10 10.5V16M3.5 8l2.5 1.25M16.5 8l-2.5 1.25M3 12h3M14 12h3M3.75 15.5l2.5-1.25M16.25 15.5l-2.5-1.25"/>',
    menu: '<path d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13"/>',
    voltar: '<path d="M15.5 10H4.5M9.5 5l-5 5 5 5"/>',
    avancar: '<path d="M4.5 10h11M10.5 5l5 5-5 5"/>',
    tutorial: '<circle cx="10" cy="10" r="7.25"/><path d="M8 7.75a2 2 0 1 1 2.75 1.85c-.55.25-.75.55-.75 1.15v.5M10 14.25h.01"/>',
    foco: '<circle cx="10" cy="11" r="6.25"/><path d="M10 11l2.25-2.25M8 2.5h4M10 2.5v2.25M14.75 6l1.25-1.25"/>',
    streak: '<path d="M10.5 2.75c.5 2.75-2 4.25-2 6.5 0 1.1.9 2 2 2s2-.9 2-2c1.75 1.25 2.75 3.1 2.75 4.75a5.25 5.25 0 1 1-10.5 0c0-2.75 2-4.75 3.5-6.25.75-.75 1.75-2.25 2.25-5z"/>',
    atualizacao: '<rect x="3.5" y="8" width="13" height="8.5" rx="1.5"/><path d="M2.75 5.5h14.5V8H2.75zM10 5.5v11M10 5.5c-1.5 0-3-1.25-3-2.25a1.5 1.5 0 0 1 3 0c0-1 1.5-2 3-.75s-.5 3-3 3z"/>',

    // ----- Música -----
    play: '<path d="M6.5 4.5l9 5.5-9 5.5z"/>',
    pause: '<path d="M7 4.75v10.5M13 4.75v10.5"/>',
    anterior: '<path d="M5.5 5v10M15 5.25L8 10l7 4.75z"/>',
    proxima: '<path d="M14.5 5v10M5 5.25L12 10l-7 4.75z"/>',
    repetir: '<path d="M14 3.5l2.5 2.5-2.5 2.5M4 9.5V8a2 2 0 0 1 2-2h10.5M6 16.5L3.5 14 6 11.5M16 10.5V12a2 2 0 0 1-2 2H3.5"/>',
    'repetir-uma': '<path d="M14 2.75l2.25 2.25-2.25 2.25M3.75 9V7a2 2 0 0 1 2-2h10.5M6 17.25L3.75 15 6 12.75M16.25 11v2a2 2 0 0 1-2 2H3.75M10.25 8v4M9.25 8.8l1-.8"/>',
    volume: '<path d="M3.5 8h3l4-3.5v11L6.5 12h-3zM13.25 7.5a3.5 3.5 0 0 1 0 5M15.5 5.25a6.75 6.75 0 0 1 0 9.5"/>',
    'volume-baixo': '<path d="M4.5 8h3l4-3.5v11L7.5 12h-3zM14.25 7.5a3.5 3.5 0 0 1 0 5"/>',
    mudo: '<path d="M3.5 8h3l4-3.5v11L6.5 12h-3zM13.5 8l3.5 4M17 8l-3.5 4"/>',
    musica: '<path d="M8 14.5V5.25l8-1.5v9.25"/><circle cx="6" cy="14.5" r="2"/><circle cx="14" cy="13" r="2"/>',

    // ----- Ações de interface e cartões -----
    estrela: '<path d="M10 2.75l2.25 4.55 5 .73-3.62 3.53.85 4.99L10 14.2l-4.48 2.35.85-4.99-3.62-3.53 5-.73z"/>',
    'estrela-cheia': '<path fill="currentColor" d="M10 2.75l2.25 4.55 5 .73-3.62 3.53.85 4.99L10 14.2l-4.48 2.35.85-4.99-3.62-3.53 5-.73z"/>',
    mais: '<circle cx="4.5" cy="10" r="1.25" fill="currentColor" stroke="none"/><circle cx="10" cy="10" r="1.25" fill="currentColor" stroke="none"/><circle cx="15.5" cy="10" r="1.25" fill="currentColor" stroke="none"/>',
    editar: '<path d="M12.75 3.75l3.5 3.5L7 16.5H3.5V13l9.25-9.25zM10.75 5.75l3.5 3.5"/>',
    apagar: '<path d="M3.5 5.5h13M8 5.5V4a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5M5.5 5.5l.75 10.5a1.5 1.5 0 0 0 1.5 1.4h4.5a1.5 1.5 0 0 0 1.5-1.4l.75-10.5M8.5 9v5M11.5 9v5"/>',
    copiar: '<rect x="7" y="7" width="9.5" height="9.5" rx="1.75"/><path d="M4.5 13H4a1.5 1.5 0 0 1-1.5-1.5V4A1.5 1.5 0 0 1 4 2.5h7.5A1.5 1.5 0 0 1 13 4v.5"/>',
    expandir: '<path d="M12.5 3.5h4v4M16.5 3.5l-5 5M7.5 16.5h-4v-4M3.5 16.5l5-5"/>',
    recolher: '<path d="M16.5 3.5l-4.5 4.5M12 4.5V8h3.5M3.5 16.5L8 12M8 15.5V12H4.5"/>',
    minimizar: '<path d="M4.5 10h11"/>',
    anexo: '<path d="M16.25 9.25l-6.6 6.6a3.75 3.75 0 0 1-5.3-5.3l6.85-6.85a2.5 2.5 0 0 1 3.54 3.54L7.9 14.1a1.25 1.25 0 0 1-1.77-1.77l6.1-6.1"/>',
    pasta: '<path d="M2.75 5.5a1.5 1.5 0 0 1 1.5-1.5h3.5l1.75 2h6.25a1.5 1.5 0 0 1 1.5 1.5v7.5a1.5 1.5 0 0 1-1.5 1.5h-11.5a1.5 1.5 0 0 1-1.5-1.5V5.5z"/>',
    'pasta-aberta': '<path d="M2.75 15V5.5a1.5 1.5 0 0 1 1.5-1.5h3.5l1.75 2h5.25a1.5 1.5 0 0 1 1.5 1.5V9M2.75 15l1.6-5.5a1 1 0 0 1 .96-.75h11.3a1 1 0 0 1 .96 1.28L16 15.25a1 1 0 0 1-.96.75H3.75a1 1 0 0 1-1-1z"/>',
    'pasta-nova': '<path d="M2.75 5.5a1.5 1.5 0 0 1 1.5-1.5h3.5l1.75 2h6.25a1.5 1.5 0 0 1 1.5 1.5v7.5a1.5 1.5 0 0 1-1.5 1.5h-11.5a1.5 1.5 0 0 1-1.5-1.5V5.5zM10 9.5v4M8 11.5h4"/>',
    baixar: '<path d="M10 3.25v9.25M6.25 9l3.75 3.75L13.75 9M3.5 14.25v1.5a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5v-1.5"/>',
    enviar: '<path d="M10 12.75V3.5M6.25 7L10 3.25 13.75 7M3.5 14.25v1.5a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5v-1.5"/>',
    arquivar: '<rect x="2.75" y="3.5" width="14.5" height="3.5" rx="1"/><path d="M4 7v8a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 16 15V7M8.25 10.5h3.5"/>',
    filtro: '<path d="M3 4.5h14l-5.25 6.25v4.5l-3.5 1.5v-6L3 4.5z"/>',
    ajustes: '<path d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13M7 3.75v3.5M13 8.25v3.5M8.5 12.75v3.5"/>',
    fechar: '<path d="M5 5l10 10M15 5L5 15"/>',
    check: '<path d="M4.25 10.5l3.75 3.75 7.75-8"/>',
    desfazer: '<path d="M7.5 5.5L4 9l3.5 3.5M4.25 9h7.5a4.25 4.25 0 0 1 0 8.5H9"/>',
    subir: '<path d="M10 15.5V4.5M5.5 9L10 4.5 14.5 9"/>',
    descer: '<path d="M10 4.5v11M5.5 11L10 15.5 14.5 11"/>',
    topo: '<path d="M4.5 5h11M10 16V8M6 12l4-4 4 4"/>',
    ver: '<path d="M2.25 10s2.9-5 7.75-5 7.75 5 7.75 5-2.9 5-7.75 5-7.75-5-7.75-5z"/><circle cx="10" cy="10" r="2.25"/>',
    esconder: '<path d="M2.25 10s2.9-5 7.75-5 7.75 5 7.75 5-2.9 5-7.75 5-7.75-5-7.75-5z"/><path d="M4 16L16 4"/>',
    link: '<path d="M8.5 11.5l3-3M7 13.75l-1.25 1.25a2.65 2.65 0 0 1-3.75-3.75L4.5 8.75a2.65 2.65 0 0 1 3.75 0M13 6.25l1.25-1.25a2.65 2.65 0 0 1 3.75 3.75L15.5 11.25a2.65 2.65 0 0 1-3.75 0"/>',
    abrir: '<path d="M11.5 3.5h5v5M16.5 3.5L9.5 10.5M14.5 11.5v3.5a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 15V7A1.5 1.5 0 0 1 5 5.5h3.5"/>',
    ler: '<path d="M10 5.5c-1.75-1.5-4.5-1.5-6.75-.75v10.5c2.25-.75 5-.75 6.75.75 1.75-1.5 4.5-1.5 6.75-.75V4.75c-2.25-.75-5-.75-6.75.75zM10 5.5v10.5"/>',
    limpar: '<circle cx="10" cy="10" r="7.25"/><path d="M7.5 7.5l5 5M12.5 7.5l-5 5"/>',
    vassoura: '<path d="M15.5 3.5L9.75 9.25M7.25 7.75l5 5M7.25 7.75L3 13.5l3.5 3.5 5.75-4.25M5.25 15.25l1.5-1.75"/>',
    duplicar: '<rect x="6.5" y="6.5" width="10.5" height="10.5" rx="1.75"/><path d="M4.5 12.5A1.5 1.5 0 0 1 3 11V4.5A1.5 1.5 0 0 1 4.5 3H11a1.5 1.5 0 0 1 1.5 1.5M11.75 9.75v4M9.75 11.75h4"/>',
    etiqueta: '<path d="M3.5 3.5h5.25l7.75 7.75a1.5 1.5 0 0 1 0 2.12l-3.13 3.13a1.5 1.5 0 0 1-2.12 0L3.5 8.75V3.5z"/><circle cx="7" cy="7" r="1" fill="currentColor" stroke="none"/>',
    selecionar: '<rect x="3" y="3" width="14" height="14" rx="2.75"/><path d="M6.75 10l2.25 2.25 4.25-4.5"/>',
    fixar: '<path d="M7.5 3.5h5l-.75 4.5 2.25 2v1.5H6V10l2.25-2-.75-4.5zM10 11.5v5.5"/>',
    alerta: '<path d="M10 3.25L2.75 16.25h14.5L10 3.25zM10 8.25v3.5M10 14h.01"/>',
    info: '<circle cx="10" cy="10" r="7.25"/><path d="M10 9.25v4.5M10 6.5h.01"/>',

    // ----- Vistas, arquivos e sistema -----
    grade: '<rect x="3.25" y="3.25" width="5.5" height="5.5" rx="1"/><rect x="11.25" y="3.25" width="5.5" height="5.5" rx="1"/><rect x="3.25" y="11.25" width="5.5" height="5.5" rx="1"/><rect x="11.25" y="11.25" width="5.5" height="5.5" rx="1"/>',
    lista: '<path d="M7.5 5.5h9M7.5 10h9M7.5 14.5h9"/><circle cx="4" cy="5.5" r="0.9" fill="currentColor" stroke="none"/><circle cx="4" cy="10" r="0.9" fill="currentColor" stroke="none"/><circle cx="4" cy="14.5" r="0.9" fill="currentColor" stroke="none"/>',
    tabela: '<rect x="3" y="3.75" width="14" height="12.5" rx="1.75"/><path d="M3 8h14M8.5 8v8.25"/>',
    quadro: '<rect x="3" y="3.75" width="14" height="12.5" rx="1.75"/><path d="M7.75 3.75v12.5M12.25 3.75v12.5"/>',
    mapa: '<circle cx="5" cy="6" r="2"/><circle cx="15" cy="5" r="2"/><circle cx="14.5" cy="14.5" r="2"/><circle cx="5.5" cy="14.5" r="2"/><path d="M6.9 5.7l6.1-.5M6.4 7.5l6.6 5.5M5.2 8l.2 4.5M14.7 7l-.1 5.5"/>',
    previa: '<rect x="3" y="3.75" width="14" height="12.5" rx="2"/><circle cx="7" cy="7.5" r="1.25"/><path d="M3.5 14.5l3.75-3.75 2.75 2.75 2.25-2.25 4.25 3.75"/>',
    ordenar: '<path d="M6.5 4.5v11M3.75 7.25L6.5 4.5l2.75 2.75M13.5 15.5v-11M10.75 12.75L13.5 15.5l2.75-2.75"/>',
    arquivo: '<path d="M5 3h6.5l4 4v10a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 17V4.5A1.5 1.5 0 0 1 5 3zM11.5 3v4h4"/>',
    pdf: '<path d="M5 3h6.5l4 4v10a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 17V4.5A1.5 1.5 0 0 1 5 3zM11.5 3v4h4M6.75 11.5h6.5M6.75 14.25h4.5"/>',
    video: '<rect x="2.75" y="4.75" width="10.5" height="10.5" rx="1.75"/><path d="M13.25 8.5l4-2.25v7.5l-4-2.25z"/>',
    audio: '<path d="M3.5 12.5v-2.25a6.5 6.5 0 0 1 13 0v2.25"/><rect x="3" y="11.5" width="3" height="5" rx="1"/><rect x="14" y="11.5" width="3" height="5" rx="1"/>',
    compactado: '<path d="M5 3h6.5l4 4v10a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 17V4.5A1.5 1.5 0 0 1 5 3zM11.5 3v4h4M8.5 7v1.5M8.5 10.5V12M8.5 14v1.5"/>',
    planilha: '<rect x="3" y="3.75" width="14" height="12.5" rx="1.75"/><path d="M3 8h14M3 12h14M8.5 3.75v12.5"/>',
    aparencia: '<path d="M10 2.75a7.25 7.25 0 1 0 0 14.5 1.5 1.5 0 0 0 1.4-2 1.25 1.25 0 0 1 1.2-1.75h1.15a3.5 3.5 0 0 0 3.5-3.5c0-4-3.25-7.25-7.25-7.25z"/><circle cx="7" cy="7.75" r="0.9" fill="currentColor" stroke="none"/><circle cx="10.25" cy="6.25" r="0.9" fill="currentColor" stroke="none"/><circle cx="13.25" cy="8.25" r="0.9" fill="currentColor" stroke="none"/><circle cx="6.75" cy="11.5" r="0.9" fill="currentColor" stroke="none"/>',
    diversao: '<path d="M10 3l1.35 3.65L15 8l-3.65 1.35L10 13l-1.35-3.65L5 8l3.65-1.35L10 3zM15.5 12.5l.65 1.6 1.6.65-1.6.65-.65 1.6-.65-1.6-1.6-.65 1.6-.65.65-1.6z"/>',
    personalizar: '<rect x="3.25" y="3.25" width="5.5" height="5.5" rx="1.25"/><rect x="11.25" y="11.25" width="5.5" height="5.5" rx="1.25"/><path d="M11.5 6h5M14 3.5v5M3.5 14h5"/>',
    drive: '<path d="M6.25 15.5h8.25a3.25 3.25 0 0 0 .45-6.47 4.75 4.75 0 0 0-9.15-1.18A3.5 3.5 0 0 0 6.25 15.5z"/>',
    backup: '<ellipse cx="10" cy="5.5" rx="6" ry="2.25"/><path d="M4 5.5v9c0 1.24 2.69 2.25 6 2.25s6-1.01 6-2.25v-9M4 10c0 1.24 2.69 2.25 6 2.25s6-1.01 6-2.25"/>',
    ia: '<rect x="5" y="5" width="10" height="10" rx="2"/><path d="M8 8.5h4v3H8zM7.5 2.75V5M12.5 2.75V5M7.5 15v2.25M12.5 15v2.25M2.75 7.5H5M2.75 12.5H5M15 7.5h2.25M15 12.5h2.25"/>',
    celular: '<rect x="5.5" y="2.5" width="9" height="15" rx="2"/><path d="M9 14.5h2"/>',
    conexoes: '<path d="M8 6.5V3.5M12 6.5V3.5M5.5 6.5h9v3a4.5 4.5 0 0 1-9 0v-3zM10 14v3"/>',
    servidor: '<rect x="3" y="3.5" width="14" height="9.75" rx="1.75"/><path d="M7 16.5h6M10 13.25v3.25"/>',
    desligar: '<path d="M10 3.25v6M6.1 5.65a6.25 6.25 0 1 0 7.8 0"/>',
    tema: '<circle cx="10" cy="10" r="7"/><path d="M10 3v14a7 7 0 0 0 0-14z" fill="currentColor" stroke="none"/>',
    calculadora: '<rect x="4.25" y="2.75" width="11.5" height="14.5" rx="2"/><path d="M7 5.75h6M7 9.75h.01M10 9.75h.01M13 9.75h.01M7 12.5h.01M10 12.5h.01M13 12.5h.01M7 15.25h.01M10 15.25h.01M13 15.25h.01"/>',
    cliente: '<circle cx="10" cy="6.75" r="3"/><path d="M4.25 16.75c0-2.75 2.5-4.5 5.75-4.5s5.75 1.75 5.75 4.5"/>',
    'seta-esq': '<path d="M12.25 5L7.25 10l5 5"/>',
    'seta-dir': '<path d="M7.75 5l5 5-5 5"/>',
    'seta-cima': '<path d="M5 12.25L10 7.25l5 5"/>',
    'seta-baixo': '<path d="M5 7.75L10 12.75l5-5"/>',
    hoje: '<circle cx="10" cy="10" r="3.25"/><path d="M10 2.75v1.5M10 15.75v1.5M2.75 10h1.5M15.75 10h1.5M4.87 4.87l1.06 1.06M14.07 14.07l1.06 1.06M4.87 15.13l1.06-1.06M14.07 5.93l1.06-1.06"/>',
    entrada: '<path d="M13.5 6.5l-7 7M12.5 13.5h-6v-6"/>',
    saida: '<path d="M6.5 13.5l7-7M7.5 6.5h6v6"/>',
    empresa: '<rect x="3.5" y="3.25" width="8.5" height="13.5" rx="1.25"/><path d="M12 8.25h4.5v8.5H12M6.25 6.5h1.25M8.75 6.5H10M6.25 9.75h1.25M8.75 9.75H10M6.5 16.75v-3.25h2.5v3.25"/>',
    globo: '<circle cx="10" cy="10" r="7.25"/><ellipse cx="10" cy="10" rx="3.25" ry="7.25"/><path d="M2.75 10h14.5"/>',
    cartao: '<rect x="2.5" y="4.5" width="15" height="11" rx="2"/><path d="M2.5 8.25h15M5.5 12.25h3"/>',
  };

  // Apelidos convenientes para evitar duplicação e manter compatibilidade com M.ic / chamadas comuns
  const ALIASES = {
    'musica-play': 'play',
    'musica-pause': 'pause',
    'musica-anterior': 'anterior',
    'musica-proxima': 'proxima',
    'musica-repetir': 'repetir',
    'musica-volume': 'volume',
    lixo: 'trash',
    lixeira: 'trash',
    olho: 'ver',
    clipe: 'anexo',
    livro: 'ler',
    data: 'cal',
    relogio: 'historico',
    atualizar: 'repetir',
  };

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function Icone(nome, opts) {
    if (typeof nome !== 'string') return '';
    const raw = nome.trim().toLowerCase();
    const key = Object.prototype.hasOwnProperty.call(ICONS, raw)
      ? raw
      : (Object.prototype.hasOwnProperty.call(ALIASES, raw) ? ALIASES[raw] : '');
    if (!key) return '';

    const o = typeof opts === 'number' ? { size: opts } : (opts && typeof opts === 'object' ? opts : {});
    const sizeRaw = Number(o.size ?? o.t ?? o.tamanho);
    const size = Number.isFinite(sizeRaw) && sizeRaw > 0 ? sizeRaw : 20;
    const strokeRaw = Number(o.stroke ?? o.traco);
    const stroke = Number.isFinite(strokeRaw) && strokeRaw > 0 ? strokeRaw : 1.75;
    const fill = typeof o.fill === 'string' && o.fill ? esc(o.fill) : 'none';
    const extraCls = typeof (o.cls || o.class || o.className) === 'string' ? (o.cls || o.class || o.className).trim() : '';
    const cls = extraCls ? `ic ic-${key} ${esc(extraCls)}` : `ic ic-${key}`;
    const aria = typeof o.ariaLabel === 'string' && o.ariaLabel.trim()
      ? `role="img" aria-label="${esc(o.ariaLabel.trim())}"`
      : 'aria-hidden="true"';

    return `<svg class="${cls}" viewBox="0 0 20 20" width="${size}" height="${size}" fill="${fill}" stroke="currentColor" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" ${aria} focusable="false">${ICONS[key]}</svg>`;
  }

  Icone.nomes = () => Object.keys(ICONS);
  Icone.apelidos = () => Object.assign({}, ALIASES);
  window.Icone = Icone;
})();
