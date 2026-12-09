# Modo Roguelike — Plano de design

> Rascunho para discussão. Nada implementado. Modo totalmente separado do modo idle:
> save, balanceamento e progressão próprios. O herói anda e ataca sozinho, mas **as
> habilidades são usadas na mão**: o jogador gerencia cooldowns, energia e combos durante
> a luta, e monta a build entre as lutas.

## 0. Status

**Fase 1 (MVP) implementada.** Menu → Modos → **Roguelike**.

- Regras da run (mapa, corações, nível, escolhas, pó): `src/rogue/run.ts`
- Luta (energia, Corrente, cooldowns, habilidades manuais) e fluxo entre nós: `src/rogue/session.ts`
- Telas (HUD, barra de habilidades, mapa, escolhas, início e fim): `src/rogue/ui.ts`; entrada: `src/rogue/boot.ts`
- Conteúdo: 8 habilidades e 10 relíquias em `src/rogue/content.ts`
- **Balanceamento todo em `src/config/rogue.ts`** (o do idle não é tocado)
- O combate reaproveita o `GameCore` por ganchos opcionais (`CoreHooks`); sem eles o idle é o mesmo de antes
- Saves: run em `EM_run` (recarregar no meio de uma luta recomeça a luta), pó e estatísticas em `EM_rogue`
- **Fase 2 (sinergia) implementada:**
  - Reações de status (Derreter, Hemorragia, Esmagar, Colapso) em `session.ts`, valores em `ROGUE.reaction`
  - Relíquias em 3 famílias (**+ soma**, **× multiplica**, **! regra**), 17 no total, 5 espaços; disparam da
    esquerda pra direita golpe a golpe; arrastar na faixa do topo muda a ordem; espaços cheios = escolher qual sai
  - Nova habilidade Escudada (Escudo, atordoa: combina com Esmagar); afinidade do Cavaleiro: Escudo também cura 3%
- **Fase 3 (economia) implementada:**
  - Ouro da run por abate e vitória + **juros** (+1 a cada 5 guardados, máx. +5); zera no fim
  - Nós novos no mapa: **Loja** (sempre uma na camada 4), **Forja** e **Evento**
  - Loja: habilidade, relíquia, gema e melhoria com preço, poção de cura e troca de ofertas que encarece
  - **Gemas** encaixadas nas habilidades (1 por habilidade): Rubi/Safira/Esmeralda/Granada põem status e somam
    tag; Ônix +40%; Topázio custa 1 a menos (muda a Corrente)
  - Forja: melhorar habilidade ou lapidar uma gema; 6 eventos de texto com escolhas arriscadas
- **Completado depois da fase 3 (itens que tinham ficado de fora):**
  - **Equipamento** (`src/rogue/items.ts`): cai nas lutas (60%) e elites (sempre), 10 espaços do idle, bases,
    conjuntos e sprites do idle com valores próprios do modo; bolsa de 10; painel de equipamento (E ou botão)
  - **Conjuntos com bônus de mecânica** (2/4/6 peças) para os conjuntos dos biomas da run
  - **Gemas nos itens**: caem de lutas, elites, loja e eventos; vão pra bolsa de gemas e encaixam de graça a
    qualquer momento; cada gema sorteia um substatus por tipo de item (ataque na arma, defesa na armadura,
    utilidade nas joias) e soma a tag dela pras sinergias
  - **Forja**: melhorar item (+25%, até +3), abrir encaixe (até 2) ou fundir 2 iguais (raridade seguinte)
  - **Loja com 5 ofertas** (habilidade, relíquia, item, gema, melhoria) e venda de relíquias (metade do preço)
  - **Santuário**: ouro por coração ou coração por relíquia rara/lendária
  - Relíquias com **raridade**, as que **crescem na run** (Troféu do Caçador, Ampulheta), **Coração de Pedra**,
    **Elmo do Foco**, **Estandarte**, **Bainha Extra** (5º espaço de habilidade)
  - **Golpe forte (10%+ da vida) quebra a Corrente**
  - Habilidades **Curinga** (custo "?"), **Raio** (Relâmpago, 3 alvos) e **Crítico** (Golpe Preciso)
  - **Pausa tática** (Espaço) e **velocidade 0,5×**; **pular o nível** dá ouro; fim de run com **dano máximo**
    e **causa da morte**
- **Fase 4 (profundidade) implementada:**
  - **3 atos** (biomas: floresta/caverna → deserto/gelo → vulcão/pântano), força +10 fases por ato; vencer o
    chefe sem perder coração devolve 1; depois do ato 3: encerrar (vitória) ou **modo sem fim** (recorde salvo)
  - **Elites com modificador**: escudo, regenera ou explode ao morrer
  - **Baús com a animação do idle** (`src/rogue/chestPlayer.ts`): luta às vezes baú comum (item), elite baú
    raro com **escolha mista** (item, relíquia, gema — a relíquia automática da elite saiu), chefe baú lendário
    com 3 itens à escolha; **trinca** (as 3 faixas iguais, 25%) = 4 itens e o escolhido ganha edição rara
  - **Evoluções**: habilidade no nível máximo + relíquia certa → o próximo baú de elite/chefe evolui
    (Tornado Ígneo, Martelo Sísmico, Ceifa, Zero Absoluto) + as 4 relíquias delas
  - **Edições raras** em itens e habilidades: Brilhante, Amaldiçoado, Espelhado
- **Fase 5 (longo prazo) implementada** (`src/rogue/meta.ts`, tela inicial com abas):
  - **Loja de pó**: libera conteúdo bloqueado (habilidades, relíquias, gemas — 17 itens, alguns só por desafio),
    opções de início (troca grátis na loja, relíquia comum inicial, gema inicial; ligáveis) e cosméticos
    (cor da Corrente, visual dos baús)
  - **Personagens**: tela de escolha pronta; só o **Cavaleiro** é jogável, Piromante/Ladina/Berserker aparecem
    "em breve" (liberados por desafio, sem arte ainda)
  - **Desafios** (7) que liberam relíquias e classes; **Compêndio** com "???" para habilidades, evoluções,
    relíquias, gemas e reações
  - **8 selos** acumulativos (vencer com o selo N libera o N+1; +10% de pó por selo)
  - **Sem run diária**: decisão — a semente muda a cada run
- **Relíquias agora se chamam amuletos** (decisão): usam os sprites de amuleto do jogo (tipo pela família,
  cor pela raridade, `src/rogue/amulets.ts`) e ficam numa **barra própria de 5** no painel de equipamento,
  ordem arrastável, separada do slot de amuleto de equipamento. No código seguem `relics`/`RELICS`.
- **Cenário interativo (em andamento):** a loja virou uma cena em pixel art acima da janela de combate
  (`src/rogue/art/shopScene.ts`; prévia em dev: `shopArt()`), com os sprites do que foi sorteado nos
  pedestais (equipamento e amuleto: sprites do jogo; habilidade/gema/melhoria: placeholders).
  **A loja já é interativa** (`src/rogue/art/shopStage.ts`, sem modal): sobe de trás da janela de combate,
  o vendedor vem do escuro (pequeno e escuro → tamanho e tom normais), lamparinas com fogo cintilando, olhos
  piscando; clique no pedestal compra, hover mostra o item; ao sair a loja desce. Dev: botão EVENTOS → Loja.
  Sem botões soltos: placa TROCAR (poste esquerdo), placa em seta PROSSEGUIR (direito), poção fixa no 1º
  pedestal + 4 ofertas (sempre um equipamento + 3 sorteadas entre habilidade, amuleto, gema e melhoria),
  vender = arrastar item da bolsa ou amuleto até o vendedor (40% do preço de loja; amuleto: metade).
  Próximos: os outros eventos (escolhas, baús, descanso, forja, santuário) no mesmo formato.
- Testes: `src/__tests__/rogue.test.ts` (mapa, corações, Corrente e 8 runs jogadas por um robô simples, que
  vence ~metade)

## 1. Resumo em uma frase

Uma run de ~30–40 min atravessando 3 atos com mapa ramificado, montando uma build de
habilidades + relíquias + itens que se combinam, com **3 corações**: perder uma luta custa
um coração; perder o terceiro encerra a run e você volta ao início **sem nada** da run.
Entre runs fica só o **pó** (moeda permanente) e o que ele desbloqueou.

## 2. O que pegar de cada referência

| Jogo | Mecânica | Como entra aqui |
| --- | --- | --- |
| Vampire Survivors | Subir de nível → escolher 1 de 3 melhorias | Nível da run sobe com XP; cada nível oferece 3 cartas (habilidade nova, nível de habilidade, atributo) |
| Vampire Survivors | Evoluções: arma no máximo + passivo certo + baú | Habilidade nível 5 + relíquia certa → o próximo baú de chefe/elite evolui a habilidade (usa a animação de trinca) |
| Vampire Survivors | Receitas escondidas, coleção com "???" | Compêndio de evoluções e relíquias com espaços vazios até descobrir |
| Balatro | Jokers: passivas que somam e **multiplicam**, e a ordem importa | Relíquias em 5 espaços, disparam da esquerda para a direita; umas somam, outras multiplicam |
| Balatro | Loja com reroll que encarece, juros sobre o ouro guardado | Loja entre nós do mapa; +1 ouro por 5 guardados (máx. +5) ao fim de cada luta |
| Balatro | Edições raras por cima da carta (holo, poli) | Itens e habilidades podem vir **Brilhantes / Amaldiçoados / Espelhados** |
| Balatro | Estacas (dificuldade que sobe ao vencer) | **Selos**: vencer libera o selo seguinte, cada um com uma regra mais dura |
| Vampire Crawlers | A ordem em que se jogam as cartas gera combo (cada carta 1 custo acima da anterior aumenta o multiplicador) | **Corrente**: a ordem da barra de habilidades importa; disparar em sequência crescente de custo/tag sobe um multiplicador de combo |
| Vampire Crawlers | Personagem como gatilho para um tipo de carta | Classe tem uma **afinidade** (ex.: Fogo): toda habilidade dessa tag dá um efeito extra |
| Vampire Crawlers | Gemas encaixadas nas cartas | Gemas encaixadas em habilidades ou itens, mudando o efeito |

## 3. Estrutura da run

- **3 atos**, cada um com um bioma do jogo atual e um chefe no fim (os chefes e golpes
  especiais que já existem). Depois do ato 3, **modo sem fim** opcional para pontuação.
- **Mapa por ato** (estilo Slay the Spire / Vampire Crawlers): ~12 nós em camadas, com
  caminhos que se cruzam. O jogador vê o mapa todo e escolhe a rota.

| Nó | O que acontece |
| --- | --- |
| Luta | Uma fase curta (2–3 ondas). Dá XP, ouro e às vezes um baú |
| Elite | Inimigo com **modificador** (escudo, regenera, explode ao morrer). Garante baú raro |
| Loja | 5 ofertas (habilidade, relíquia, item, gema, melhoria) + reroll que encarece + venda de relíquias |
| Forja | Melhora 1 item, abre um encaixe de gema, ou funde 2 itens iguais |
| Evento | Escolha arriscada em texto ("Beba a poção estranha?") |
| Descanso | Cura total **ou** melhora uma habilidade |
| Santuário | Troca algo por um coração, ou um coração por algo forte |
| Chefe | Fim do ato. Baú lendário garantido (chance de evolução) |

## 4. Corações e morte

- Começa com **3 ❤**. Perder uma luta comum, elite ou evento: −1 ❤, **sem recompensa**, e
  o herói segue para o **próximo nó com a vida baixa** (sugestão: 25% da vida máxima).
  O mapa vira uma decisão de risco: ir para um Descanso/Loja para se recuperar ou arriscar
  outra luta.
- **Chefe é exceção:** perder para o chefe custa −1 ❤ e a única opção é **recomeçar a
  luta do chefe** (não há como passar por ele). Sugestão: recomeça com a vida cheia, para
  não virar uma espiral de derrotas; o custo é o coração.
- **0 ❤ = fim da run.** Tela de resumo (dano máximo, evoluções, relíquias, causa da
  morte) e volta ao início.
- Corações extras são raros: Santuário, uma relíquia ("Coração de Pedra": +1 ❤ máximo,
  −20% vida), vencer chefe sem perder coração devolve 1.
- **Tensão de risco:** algumas relíquias ficam mais fortes com menos corações
  ("Último Suspiro: com 1 ❤, +100% dano"), o que cria builds que vivem no limite.

## 5. Sistemas de build

### 5.1 Habilidades (o "deck")

- Até **4 espaços** na barra (5 com relíquia). As habilidades são usadas na mão (decisão da
  seção 12; ver 5.2).
- Cada habilidade tem **tags**: Físico, Fogo, Gelo, Veneno, Sangue, Raio, Escudo, Crítico.
- Nível 1–5 (escolhido no level up ou no Descanso).
- **Evolução:** nível 5 + relíquia específica → o próximo baú de elite/chefe evolui.
  Exemplos:

| Habilidade | + Relíquia | = Evolução |
| --- | --- | --- |
| Redemoinho | Brasa Eterna | **Tornado Ígneo** — redemoinho que deixa chão em chamas |
| Golpe Poderoso | Luva do Gigante | **Martelo Sísmico** — atordoa todos e o próximo golpe é crítico garantido |
| Execução | Cálice de Sangue | **Ceifa** — executa abaixo de 20% de vida e cura 10% |
| Lâmina de Gelo | Coração Polar | **Zero Absoluto** — congela; golpes em congelado estilhaçam (dano em área) |

### 5.2 Uso manual, energia e Corrente (combo de ordem)

O ataque básico é automático. **As habilidades são acionadas pelo jogador**: teclas
1–4 (5 com relíquia), clique ou toque nos botões da barra.

- **Energia:** barra que regenera sozinha (sugestão: 1 por segundo, máximo 6) e sobe um
  pouco a cada ataque básico que acerta. Cada habilidade custa de 1 a 4 de energia **e**
  tem seu próprio cooldown curto.
- **Corrente** (regra de Vampire Crawlers adaptada a tempo real): usar uma habilidade que
  custa **exatamente 1 a mais** que a anterior, dentro de 3 s, sobe a Corrente. Usar uma de
  custo igual ou menor, esperar demais, ou **levar um golpe de 10%+ da vida**, zera.
- A Corrente multiplica **tudo** da habilidade: dano, cura, escudo, energia ganha.
  ×1 → ×1,5 → ×2 → ×3 → ×4 (sequência 1-2-3-4 completa).
- O jogador gerencia três coisas ao mesmo tempo: guardar energia para a sequência
  inteira, esperar os cooldowns certos e não deixar a Corrente cair. Usar tudo assim que
  fica pronto funciona, mas rende bem menos.
- **Curinga:** algumas habilidades têm custo "?" e contam como o número que a Corrente
  precisa (raras e caras na loja).
- Relíquias mexem na Corrente ("a Corrente não cai ao receber golpe", "começa em ×1,5
  contra chefes", "1 de energia volta a cada Corrente completa").
- Acessibilidade: opção de **pausa tática** (Espaço) e de velocidade 0,5× para quem
  quiser planejar com calma.

### 5.3 Relíquias (os "jokers")

- **5 espaços**, disparam da esquerda para a direita. Arrastar para reordenar.
- Três famílias, para o jogador sentir a conta (como em Balatro):
  - **+ Soma:** "+8 dano por habilidade de Fogo na barra"
  - **× Multiplica:** "×1,5 dano contra inimigos com 2+ status"
  - **Regra:** "Veneno também conta como Sangue", "Críticos aplicam Queimadura"
- Raridades comum / rara / lendária. Vender uma relíquia devolve metade do preço.
- Algumas **escalam durante a run** ("+1% dano a cada elite morto"), o que premia
  escolher cedo.

### 5.4 Reações de status (usa os status que já existem)

| Combinação | Reação |
| --- | --- |
| Queimadura + Lentidão (gelo) | **Derreter**: estoura em dano em área e limpa os dois |
| Veneno + Sangramento | **Hemorragia**: o dano dos dois dobra |
| Atordoado + Crítico | **Esmagar**: crítico em atordoado ×2 |
| 3 status diferentes | **Colapso**: o inimigo recebe +30% de todo dano |

As reações são o principal motor de sinergia: o jogador passa a procurar habilidades e
relíquias de tags complementares.

### 5.5 Itens, conjuntos e gemas

- Equipamento cai na run e **some no fim dela**. Reaproveita bases, raridades e conjuntos
  do jogo atual, mas os bônus de conjunto viram **efeitos de mecânica**, não só números
  (ex.: 4 peças Glacial: "golpes em inimigos lentos ricocheteiam").
- **Gemas** encaixam em itens com encaixe: Rubi (Fogo), Safira (Gelo), Esmeralda
  (Veneno), Granada (Sangue), Ônix (Crítico), Topázio (Raio). Uma gema adiciona a tag no item, contando
  para sinergias, e dá um **substatus sorteado coerente com o tipo do item** (ataque na arma, defesa na
  armadura, utilidade nas joias). Gemas ficam numa bolsa e encaixam de graça a qualquer momento; a Forja
  abre encaixes novos.
- **Edições** raras por cima: Brilhante (+50% do atributo principal), Amaldiçoado (muito
  forte, com desvantagem), Espelhado (conta 2× para conjunto).

### 5.6 Baús na run

- Usa a animação atual de baú. Em vez de itens aleatórios, o baú de elite/chefe oferece
  **escolha** (1 de 3) ou **evolução**, se houver uma pronta.
- A **trinca** vira o grande momento: trinca no baú de chefe = a escolha vem com uma
  edição rara garantida.

## 6. Economia da run

- **Ouro da run**: ganho nas lutas, gasto na loja, forja e reroll. Zera no fim da run.
- **Juros** (Balatro): ao fim de cada luta, +1 ouro para cada 5 guardados, máximo +5.
  Cria o dilema "gasto agora ou guardo?".
- Reroll da loja: 2 → 3 → 4… (volta a 2 em cada loja nova).
- **Pulo de nível**: no level up, pular a escolha dá ouro (para builds que já estão
  fechadas).

## 7. Personagens por classe

Cada classe terá **vários personagens próprios** (visual e kit inicial diferentes), cada um
com uma habilidade inicial, atributos iniciais e uma **afinidade** (gatilho). Por
enquanto **só existe o Cavaleiro**, que é a classe do MVP.

| Classe | Personagem | Inicial | Afinidade |
| --- | --- | --- | --- |
| **Cavaleiro** (agora) | o cavaleiro atual | Golpe Poderoso (custo 2) + Bloqueio (custo 1) | Escudo: toda habilidade de Escudo também cura 3% |
| Piromante (futuro) | — | Bola de Fogo | Fogo: Queimadura dura +50% |
| Ladina (futuro) | — | Facada Venenosa | Veneno: cada acúmulo dá +2% de crítico |
| Berserker (futuro) | — | Fúria | Sangue: perde vida ao atacar, ganha dano por vida perdida |

Variações futuras do Cavaleiro (outros personagens da mesma classe) podem trocar a
habilidade inicial e a afinidade, por exemplo um Cavaleiro de Gelo com afinidade em
Lentidão. Novos personagens são comprados com pó ou desbloqueados por conquistas.

## 8. Progressão entre runs: o pó

O **pó** é a moeda permanente do modo, **separado do pó do modo idle**: as duas economias
não se misturam (salvo em `EM_rogue`, nunca no save do idle). A run termina (vitória ou 3ª morte) e o jogador
recebe pó proporcional ao quanto avançou: andares vencidos, elites, chefes, Corrente
máxima, evoluções descobertas. Tudo o mais da run se perde.

O pó compra **conteúdo e opções**, para que a run continue começando do zero em poder:

- novos personagens e classes;
- habilidades, relíquias e gemas que passam a poder aparecer nas runs;
- opções de início: 1 reroll extra, escolher a relíquia inicial entre 3 comuns, começar
  com 1 gema;
- cosméticos (visual dos baús, cor da Corrente).

Além do pó:

- **Desbloqueios por desafio:** "Vença o ato 1 com o Cavaleiro" → libera a Piromante;
  "Faça uma Hemorragia de 10k" → libera a relíquia Cálice de Sangue no conjunto sorteável.
- **Compêndio** com "???" para habilidades, evoluções, relíquias e reações.
- **Selos** (dificuldade): vencer libera o próximo. Ex.: Selo 1 inimigos +25% vida;
  Selo 2 começa com 2 ❤; Selo 3 loja 25% mais cara; Selo 4 chefes usam especiais com o dobro da
  frequência; Selo 5 elites com 2 modificadores; Selo 6 −25% de ouro; Selo 7 vencer não cura;
  Selo 8 inimigos +25% de dano.
- ~~Run diária~~: descartada (decisão: a semente muda a cada run).

> Regra de balanceamento: o pó **nunca** compra dano, vida ou atributo bruto. Se
> precisar de um empurrão para quem está travado, vender opções (reroll, escolha
> inicial), não números.

## 9. Encaixe na arquitetura atual

- **Separado do idle:** `RunState` próprio, salvo em `EM_run` (run em andamento) e
  `EM_rogue` (desbloqueios, selos, compêndio). O save do idle não muda.
- **Core:** um `RogueCore` novo que **reaproveita** `combat.ts`, `rng.ts`, `stageGen.ts`,
  status e especiais de chefe, com tabelas próprias em `src/config/rogue.ts` (vida/dano
  por andar, preços, chances). Nada do `balance.ts` do idle é tocado.
- **Conteúdo novo** em `src/data/rogue/`: habilidades, relíquias, evoluções, eventos,
  modificadores de elite.
- **Habilidades manuais:** comando `useAbility(slot)` no `RogueCore` (entra na fila de
  comandos como os outros), validando energia e cooldown; teclas 1–5 e botões na tela.
  O core continua puro: a Corrente e a energia são estado da luta, testáveis por seed.
- **UI nova:** tela de mapa do ato, barra de habilidades com custo/cooldown/Corrente,
  barra de energia, escolha 1 de 3, loja, faixa de relíquias com números "+ / ×"
  animados, tela de fim de run com o pó ganho.
- **Testes:** seed fixa → a mesma run gera o mesmo mapa e as mesmas ofertas; simulação
  automática de N runs para medir taxa de vitória por classe/selo.

## 10. Balanceamento (metas)

- Run completa: 30–40 min (lutas de 30–60 s, ~12 nós por ato).
- Primeira vitória do jogador médio: por volta da 5ª–10ª run.
- Taxa de vitória alvo no Selo 0 com build "boa": ~40%; com build sem sinergia: ~10%.
- Toda build forte precisa de pelo menos **uma reação ou evolução**; só números não
  devem bastar para o ato 3.
- Simulador headless (como o offline worker) para rodar milhares de runs e ajustar.

## 11. Fases de implementação

1. **MVP jogável:** `RogueCore`, Cavaleiro, 1 ato com mapa simples, 3 corações com a
   regra de derrota (próximo nó com vida baixa / chefe só recomeça), habilidades manuais
   com energia e Corrente, level up 1 de 3, 8 habilidades, 10 relíquias, tela de fim de
   run com pó.
2. **Sinergia:** tags, reações de status, relíquias × e ordem das relíquias.
3. **Economia:** loja, juros, forja, gemas, eventos.
4. **Profundidade:** 3 atos, elites com modificadores, evoluções pelo baú, edições raras.
5. **Longo prazo:** loja de pó, novos personagens e classes, compêndio, selos.

## 12. Decisões

Tomadas:

- **Derrota:** próximo nó com vida baixa e sem recompensa; no chefe, só recomeçar.
- **Combate:** automático, com **habilidades manuais** (energia, cooldown e Corrente).
- **Moeda permanente:** pó, **separado** do pó do idle.
- **Personagens:** vários por classe; por enquanto só o Cavaleiro.

- **Gemas** (fase 3, revisto): nos itens, bolsa + encaixe livre; substatus por tipo de item.
- **Corrente:** golpe forte quebra; a relíquia Elmo do Foco protege.
- **Loja:** 5 ofertas.
- **Fase 5:** personagens = sistema pronto, só o Cavaleiro jogável (outras classes "em breve" até ter
  arte); ~1/3 do conteúdo começa bloqueado; 8 selos com o Selo 4 = especiais 2× mais frequentes;
  sem run diária (semente muda a cada run).
- **Fase 4:** baú da elite = escolha mista; edições em itens e habilidades; sem fim entra agora; drop da luta
  vira baú comum com animação.

Em aberto:

- Vida ao seguir depois de uma derrota: 25% da máxima está bom, ou outro valor?
- Recomeçar o chefe com vida cheia (sugestão) ou com a vida que tinha ao entrar?

## 13. Guia: eventos como cenário interativo (modelo = LOJA, aprovada)

Todo evento do roguelike (escolhas, baús, descanso, forja, eventos de texto, santuário, fim de
ato...) deve seguir o mesmo padrão da loja. **Nada de modal nem botão solto**: tudo é parte do cenário.

### Fluxo de trabalho com o Pedro
1. Ele manda uma referência (imagem gerada por IA). Faço **só a pixel art** primeiro, exporto em PNG
   ampliado e mostro pra ele **validar o visual** antes de ligar interação.
2. Depois de aprovado: animações + interação, sempre com um **botão de dev** (EVENTOS → nome do evento,
   igual ao BAÚS do idle) que **reinicia a entrada** mesmo se o evento já estiver na tela.
3. Ajustes finos de arte vêm em rodadas curtas (posição, tamanho, espaçamento, cor) — exportar e conferir.
4. Se a referência ou o pedido entrar em conflito com regra/decisão anterior, **perguntar antes**.

### Estrutura de arquivos (copiar o da loja)
| Peça | Loja | Papel |
| --- | --- | --- |
| Arte da cena | `src/rogue/art/shopScene.ts` | desenha por código em resolução nativa (320×150), pixel 1:1 |
| Palco | `src/rogue/art/shopStage.ts` | posiciona acima da janela de combate, anima entrada/saída, hotspots, hover, cliques, arrastar |
| Oferta → sprite | `pedestalOf` em `src/rogue/art/scenePreview.ts` | converte o dado do jogo no que a cena desenha |
| Ligação | `RogueUi.showShop()` + host do `ShopStage` em `src/rogue/ui.ts` | chama a sessão (comprar, trocar, sair) |
| Exportar PNG | `src/__tests__/sceneExport.test.ts` | `SHOP_PNG=... SHOP_WALK=0.05,0.35,0.65,1 SHOP_SCALE=4 npx vitest run src/__tests__/sceneExport.test.ts` |

### Arte (regras que funcionaram)
- **Camadas**: fundo sem contorno (rocha/parede **bem escura**) → elementos de fundo (prateleiras) →
  personagem → objetos com **contorno automático de 1px** (`Layer.outline()`) → aura → placeholders →
  brilhos/olhos/faíscas por cima. Luz de lamparina **esquenta os objetos** próximos (mistura de cor), não
  só o fundo.
- Texturas com pouco ruído (grão de 2px, veio esparso na madeira) — chiado demais polui.
- Paleta fixa no topo do arquivo; contorno `#1a1220` (o mesmo dos ícones).
- **Sprites do jogo** (itens, amuletos) quando existem, desenhados com `drawItem` em **24 px**; o que não
  tem sprite ganha **placeholder** no mesmo estilo (pergaminho, gema, poção).
- **Aura atrás de cada oferta** na cor da raridade (`RARITY_AURA`), pulsando, anel externo pontilhado;
  épico/lendário maior e com faíscas.
- Texto em fonte de pixel própria (5x7 para títulos de placa, 3x5 para placas pequenas e preços),
  **centralizado contando ícone + texto** como um bloco.

### Mapa na janela de combate
- O mapa não é modal: ocupa o **retângulo da janela de combate** (`src/rogue/mapWindow.ts`), rola por
  dentro e começa centrado nos caminhos possíveis. Entra/sai com a **transição da troca de fase** do idle
  (linhas de velocidade + faixa com o nome do ato; o mapa aparece atrás da faixa).
- Durante um evento (loja, descanso) o mapa fica na janela, só pra olhar; depois volta a ser escolhível.
  Ao escolher uma luta, a transição revela a luta. O botão de mapa do HUD na luta pausa e mostra o mapa.
- Descanso ligado: **fogueira = curar** (a cura voa até a barra de vida, que pisca), **pergaminhos nos
  tocos = melhorar** a habilidade (voa até a barra). Toda coisa clicável tem **dica rica**.

### Fundo da página por evento
- Cada evento troca o fundo da página inteira (`src/rogue/backdrop.ts`, `showBackdrop(tipo)` /
  `hideBackdrop()`), com fade junto da entrada/saída da cena: **céu estrelado** em degradê suave no
  descanso, **caverna** (rochas, estalactites, cristais roxos pulsando, poeira subindo) na loja.
- Cenas ao ar livre não têm céu próprio: são **recortadas pela silhueta** (montanhas, árvores) e
  o resto fica transparente, mostrando o fundo da página; laterais descem e cantos arredondam.

### Animações (padrão)
- **Entrada**: a cena **sobe de trás da janela de combate** (wrapper com `overflow:hidden` cuja borda de
  baixo é o topo da janela; canvas em `translateY` 100% → 0, ~0,6 s, ease-out). **Saída**: desce (~0,45 s).
- **Personagem do evento** entra **do escuro**: começa pequeno, mais alto (longe) e quase preto, com os
  olhos brilhando; cresce, desce e clareia até o tom normal (~1,9 s), com passos. Corpo **inteiro**
  desenhado até o chão (escondido pelo balcão no lugar final) pra não aparecer corte de longe.
- Vida no cenário: fogo cintilando nas lamparinas, olhos com pulso e piscada dupla, faíscas.
- Interação só libera quando o personagem chega (~60% da caminhada).

### Interação (sem botões)
- Ações viram **objetos do cenário**: placa de madeira em seta "PROSSEGUIR" (sair) no poste direito,
  placa "TROCAR" com preço no poste esquerdo, pedestais clicáveis.
- **Hover**: borda dourada / texto da placa em dourado / item flutua + dica (`data-tip`) com nome, tipo,
  descrição e preço.
- **Arrastar** pra interagir com o personagem (vender = soltar item/amuleto no vendedor; ele acende e
  ganha aura dourada enquanto espera).
- Ouro e equipamento **não** aparecem na cena: ficam no HUD. O equipamento (E ou botão do HUD) é um
  painel **no estilo do inventário do idle** (boneco com retrato, bolsa em grade, detalhe) preso no
  **espaço livre à esquerda** da janela de combate, sem escurecer — dá pra arrastar dele até a cena.
  Tamanho acompanha o espaço livre; herói animado (idle) no retrato; tem os atalhos do idle (Shift+clique
  veste/tira, Ctrl+clique e Ctrl+A marcam vários, Alt+clique trava, borda onde o item arrastado encaixa,
  arrastar o vestido pra bolsa tira, arrastar na bolsa reordena, seta de "melhor que o vestido").
- **Gemas ocupam espaço na bolsa** (dividem os 10 espaços com os itens) e encrustam arrastando a gema até
  o item. **Dica rica** (`src/rogue/itemTooltip.ts`, `data-rtip`) em todo item/gema/oferta: atributos,
  gemas encrustadas e o que dão, edição, comparação com o vestido, conjunto, preço/venda.
- Saída sempre com a animação de descida e então o fluxo normal (`leaveNode` / volta pro mapa).
