// ─────────────────────────────────────────────────────────────────────────────
// Abertura de baús: cores/nomes de raridade da animação, pó por repetido e
// todos os knobs dos efeitos (partículas, shake, flash, pilha). Timings das
// animações de cada baú entram aqui nas etapas seguintes.
// Sem DOM: o core lê DUST_BY_RARITY.
// ─────────────────────────────────────────────────────────────────────────────

/** Índice = RARITY_ORDER (0 comum … 4 lendário). */
export const CHEST_RARITY = [
  { name: 'COMUM', color: '#b8bcc8' },
  { name: 'INCOMUM', color: '#5ee06a' },
  { name: 'RARO', color: '#4aa8ff' },
  { name: 'ÉPICO', color: '#c060ff' },
  { name: 'LENDÁRIO', color: '#ffb020' },
] as const;

/** Pó ganho por item REPETIDO (mesma base + raridade já obtida). */
export const DUST_BY_RARITY = [1, 3, 10, 30, 100] as const;

export const CHEST_FX = {
  /** delta time máximo por frame (s) */
  maxDt: 0.05,
  /** clique durante a animação acelera esta vez */
  speedUp: 5,
  /** no primeiro tanto (s) de cada animação o clique não acelera (clique sem querer) */
  speedUpDelay: 0.5,
  /** decaimento do flash de tela (alpha por segundo) */
  flashDecay: 2.6,
  /** decaimento do shake (fração restante por segundo, exponencial) */
  shakeDecay: 0.004,
  /** velocidade de transição do overlay escuro (por segundo) */
  dimSpeed: 2.5,
  /** largura lógica do palco: o pixel do overlay = largura da janela de combate / isto (inteiro, 2..4 px) */
  stageWidth: 320,
  /** altura lógica do palco (do topo das animações até o fim dos textos embaixo do chão) */
  stageHeight: 180,
  /** onde fica o chão dentro do palco (o resto, embaixo, é dos textos) */
  stageFloor: 132,
  /** Tela pequena (ou modo compacto): sem pilha com física; botão-baú dentro da
   *  janela de combate e as animações dentro dela (classe body.small-ui no CSS). */
  smallScreen: '(max-width: 780px), (max-height: 560px)',
  /** pilha de baús em cima e dos lados da janela de combate (física matter-js) */
  pile: {
    /** gravidade do matter (1 ≈ 1000 px lógicos/s²) */
    gravity: 0.6,
    /** caixa de colisão do baú (px lógicos; o sprite é 32x26) */
    w: 30,
    h: 25,
    restitution: 0.25,
    friction: 0.7,
    /** giro inicial aleatório ao cair (rad por passo) */
    spin: 0.3,
    /** velocidade de impacto (px por passo) que levanta poeira e faz baque */
    thudSpeed: 3,
    /** quique depois de pousar (a 1ª queda usa restitution) */
    settledBounce: 0,
    /** passos (16ms) quase parado até dormir; o padrão do matter é 60 */
    sleepFrames: 20,
    /** acordado há mais que isto (s) e mais lento que settleSpeed → dorme (corta a cadeia) */
    settleTime: 0.8, settleSpeed: 1.2,
    /** baú aberto: acorda os vizinhos até esta distância (× largura do baú) acima/ao lado */
    wakeRadius: 1.6,
    /** pulinho do baú clicado (px por passo) */
    hop: 3,
    /** durante uma abertura, baús em cima da janela ficam com este brilho (0..1) */
    focusDim: 0.35,
    /** tempo da transição do escurecimento (s) */
    focusFade: 0.25,
    /** teto absoluto de baús com física (desempenho); o resto vira "+N" */
    maxBodies: 300,
    /** automático: fração da área livre (HUD → base da janela, fora a janela)
     *  que os baús ocupam empilhados tortos */
    packing: 0.7,
    /** a pilha para de crescer quando um baú parado encosta a isto do HUD (px lógicos) */
    ceilingGap: 4,
  },
  /** cores dos 3 tiers de baú: b corpo, d sombra, m metal, l tampa, k fechadura, i interior */
  tiers: {
    common: { b: '#8b5a2b', d: '#5a3519', m: '#8c94a4', l: '#a86c34', k: '#d8d8e0', i: '#2a170a' },
    rare: { b: '#2f5fb8', d: '#1c3a78', m: '#d8dce8', l: '#4a7ad8', k: '#ffe070', i: '#0c1630' },
    legendary: { b: '#c8901c', d: '#7a4a10', m: '#fff0a0', l: '#e8b030', k: '#ff3050', i: '#3a1a04' },
  },
  confetti: ['#ff5070', '#ffd050', '#50d0ff', '#80ff90', '#c080ff', '#ffffff'],
} as const;

/** Timings (s) das animações de um baú. autoClose: segundos depois do fim
 *  até fechar sozinho (idle sem ninguém olhando não trava). */
export const CHEST_TIMING = {
  /** lado do ícone do item em 1x (px lógicos; o sprite nativo é 64) */
  itemSize: 16,
  common: {
    drop: 50, land: 0.18, squashEnd: 0.3, pop: 0.42, rise: 40, info: 0.78, end: 1.05, autoClose: 1.6,
  },
  rare: {
    drop: 60, land: 0.25, dimFrom: 0.3, dimTo: 2.1, dim: 0.6,
    shakes: [0.6, 1.1, 1.6], shakeDur: 0.28,
    /** chance das tremidas 1 e 2 soltarem a faísca da raridade real (Épico+) */
    hintChance: 0.6,
    burst: 2.1, riseEnd: 2.55, vibrateFrom: 2.6, reveal: 3.0, info: 3.1, end: 3.5, autoClose: 4,
  },
  legendary: {
    dim: 0.78, land: 0.7, rumbleEnd: 2.0,
    /** intervalo dos ticks do tremor: de tickFrom cai até tickTo */
    tickFrom: 0.26, tickTo: 0.06,
    explode: 2.0, reelsOut: 0.45, spin: 2.3,
    /** roleta: px/s, altura da célula, distância das colunas ao centro */
    reelSpeed: 420, cell: 22, reelGap: 80, reelW: 26,
    stops: [{ at: 3.2, dur: 0.6 }, { at: 4.0, dur: 0.6 }, { at: 4.9, dur: 1.35 }],
    tickHz: [1100, 1280, 1460],
    stopHz: [392, 523, 659],
    heartbeat: 0.33,
    /** pista: a faixa que vai dar Lendário treme a partir desta fração da frenagem */
    hintFrom: 0.55,
    /** pesos dos itens de enfeite da roleta (só visuais) */
    fillerWeights: [34, 30, 20, 11, 5],
    /** se a faixa 3 não der Lendário, mostra um logo depois da célula de pouso */
    nearMiss: false,
    /** final = última parada + isto; fim = final + endPad (inédito: + specialExtra) */
    finalPad: 0.45, endPad: 0.9, specialExtra: 1.3, secondWave: 0.9,
    autoClose: 6,
    /** quase-trinca (faixas 1 e 2 iguais, Épico+): batida da faixa 3 acelera pra isto */
    pairHeartbeat: 0.25,
    /** TRINCA — tempos relativos a J (parada da faixa 3) */
    trinca: {
      pulses: [0.2, 0.35, 0.5],
      /** as 3 faixas deslizam pra abrir espaço pra 4ª */
      slideAt: 0.8, slideDur: 0.35,
      /** a 4ª faixa (bônus) sai do baú, gira, freia e para */
      emerge: 0.9, emergeDur: 0.45, spin: 1.2, speed: 520, brake: 2.0, brakeDur: 1.5,
      /** final = J + isto (sem trinca: J + finalPad) */
      finalPad: 3.95,
      /** x das 4 colunas em relação ao centro do palco */
      xs: [-105, -35, 35, 105],
      bonusTickHz: 1640, bonusStopHz: 784,
    },
  },
  /** "abrir sozinho" (aba visível): toca a animação sem travar o idle */
  auto: {
    /** espera depois do último baú/abertura antes de abrir (junta os que caem em sequência) */
    delay: 1.5,
    /** fecha sozinha este tempo depois do fim (máx.) */
    autoClose: 1.2,
    /** inventário cheio: espera isto antes de tentar de novo */
    retry: 10,
  },
  /** vários lendários de uma vez: MESA (2..mesaMax) e MÁQUINA (acima) */
  legendMass: {
    mesaMax: 5,
    reelSpeed: 420, stopDur: 0.3, dim: 0.78, autoClose: 6,
    mesa: {
      /** tremor junto até a explosão; as casas começam a girar e param por coluna */
      boom: 1.8, spin: 2.1, col1: 3.0, col2: 3.7, col3: 4.55,
      /** a 3ª casa de uma linha com dupla freia devagar */
      pairDur: 0.9,
    },
    machine: {
      /** 1ª alavancada; faixas mais rápidas; intervalo entre baús cai de gapStart a gapStart-gapDrop */
      enter: 1.1, reelSpeed: 600, gapStart: 0.15, gapDrop: 0.1,
      dim: 0.45, sumDim: 0.6,
      /** grade de itens (espaço do protótipo): linha de baixo em gridBase, cresce
       *  pra cima até gridTop/abaixo do HUD, com rolagem como na esteira */
      gridBase: 82, gridTop: 6,
    },
  },
  /** itens voando até a mochila ao fechar */
  fly: { time: 0.45, stagger: 0.055, max: 12 },
  /** abertura em massa: até levaMax → LEVA; acima → uma ESTEIRA só, com todos os baús */
  mass: {
    levaMax: 8,
    /** notas da escala pelo índice do combo */
    notes: [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760],
    /** segurar o clique por isto pula a esteira pro resumo */
    holdSkip: 0.5,
    /** cliques manuais em baús com menos disto entre eles viram uma LEVA (s) */
    pickWindow: 0.35,
  },
  leva: {
    spacing: 36, dropGap: 0.07, fall: 0.18, drop: 60, openDelay: 0.45,
    commonGap: 0.15, rareShake: 0.24, rareGap: 0.18, bigPause: 0.35,
    rise: 30, dimRare: 0.4, sumPad: 0.15, endPad: 0.6, autoClose: 4,
  },
  esteira: {
    spacing: 36, startOffset: 6, enter: 0.7,
    /** intervalo = ivStart - ivDrop·p² (p = índice/(n-1)): acelera até o fim */
    ivStart: 0.15, ivDrop: 0.12, rareMin: 0.13, afterBigMin: 0.2, rareShake: 0.12,
    bigLock: 0.35, bigPop: 0.3, flyTime: 0.35, tailGap: 0.06,
    /** os mínimos de raro/depois de épico e a trava do épico encolhem até (1-relax) no fim */
    relax: 0.7,
    /** esteira com mais de rampAt baús: no baú rampAt já está a rampSpeed da velocidade
     *  máxima (1/(ivStart-ivDrop)); depois sobe linear até o máximo no último baú.
     *  Até rampAt baús a rampa é a normal (ivStart - ivDrop·p²). */
    rampAt: 100, rampSpeed: 0.7,
    gridCols: 10, gridCell: 14, gridItem: 12,
    /** grade: linha de baixo fica a isto acima do teto da janela e cresce pra cima até gridTop */
    gridBase: 72, gridTop: 6,
    /** px rolados por "clique" da roda do mouse */
    wheelStep: 14,
    comboEvery: 10, dim: 0.2, sumDim: 0.55, sumPad: 0.6, endPad: 2.2,
    reorder: 0.45, countStep: 0.035, autoClose: 5,
  },
} as const;

export type ChestTier = keyof typeof CHEST_FX.tiers;
