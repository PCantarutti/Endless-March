# Endless March — regras do projeto

## Som

- **Todo som de combate tem pitch randomization.** Cada toque sorteia uma leve variação de tom (±`PITCH_VAR`, ~1 semitom) e de volume (±`PITCH_VOL`), para o mesmo golpe repetido não soar idêntico. Vale para golpes, acertos, disparos, mortes, especiais, esquiva, status e qualquer som novo de combate.
- Como cumprir: som de combate é uma receita em `RECIPES` (`src/ui/audio.ts`) tocada por `playSfx(id)`, sem entrada em `SFX_CHANNEL` (omitido = canal combate = variação automática).
- Não tocar som de combate com `tone()`, `noise()`, `arp()`, `hum()` ou `tick()` diretamente: essas funções não variam (são da tela de baús).
- Exceção: avisos musicais (`sfx.chest`, `sfx.levelup`) ficam em `SFX_CHANNEL: 'notify'` e não variam, porque desafinariam.
- `src/__tests__/specialSfx.test.ts` falha se a regra for quebrada.
- Os sons são sintetizados pelo próprio jogo (sem arquivos de áudio) e graves/pesados; nada de bips "fofos" em golpe.
