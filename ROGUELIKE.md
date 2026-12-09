# Modo Roguelike — Plano de design

> Rascunho para discussão. Nada implementado. Modo totalmente separado do modo idle:
> save, balanceamento e progressão próprios. O herói anda e ataca sozinho, mas **as
> habilidades são usadas na mão**: o jogador gerencia cooldowns, energia e combos durante
> a luta, e monta a build entre as lutas.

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
| Loja | 3 ofertas (habilidade, relíquia, item) + reroll que encarece |
| Forja | Melhora 1 item, encaixa gema, ou funde 2 itens iguais |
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

- Até **4 espaços** na barra (5 com relíquia). Habilidades disparam sozinhas no cooldown,
  como hoje, mas **na ordem da barra**.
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
  custo igual ou menor, ou esperar demais, zera.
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
  (Veneno), Ônix (Crítico)… Uma gema adiciona a tag no item, contando para sinergias.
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

O **pó** é a moeda permanente do modo. A run termina (vitória ou 3ª morte) e o jogador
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
  Selo 2 começa com 2 ❤; Selo 3 loja 25% mais cara; Selo 4 chefes com 2 especiais…
- **Run diária**: mesma seed para todo mundo no dia (o RNG determinístico já permite),
  com pontuação local.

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
5. **Longo prazo:** loja de pó, novos personagens e classes, compêndio, selos, run diária.

## 12. Decisões

Tomadas:

- **Derrota:** próximo nó com vida baixa e sem recompensa; no chefe, só recomeçar.
- **Combate:** automático, com **habilidades manuais** (energia, cooldown e Corrente).
- **Moeda permanente:** pó.
- **Personagens:** vários por classe; por enquanto só o Cavaleiro.

Em aberto:

- O pó do roguelike é o **mesmo** pó do modo idle (as duas economias se misturam) ou um
  pó **separado** só deste modo?
- Vida ao seguir depois de uma derrota: 25% da máxima está bom, ou outro valor?
- Recomeçar o chefe com vida cheia (sugestão) ou com a vida que tinha ao entrar?
