// ─────────────────────────────────────────────────────────────────────────────
// Telemetria (Etapa 6): estatísticas POR FASE para balanceamento — tempo,
// kills, mortes, dano dado/recebido, ouro, baús. Instrumento de ajuste:
// não persiste no save e não afeta a simulação. Em DEV sai em
// `window.telemetry.dump()` (console.table com DPS e ouro/hora derivados).
// ─────────────────────────────────────────────────────────────────────────────

import type { CoreEvent } from '../core/events';

export interface StageTelemetry {
  stage: number;
  /** segundos de jogo (dt já multiplicado pela velocidade do jogo) */
  time: number;
  kills: number;
  deaths: number;
  dmgDealt: number;
  dmgTaken: number;
  gold: number;
  chests: number;
}

class Telemetry {
  private stages = new Map<number, StageTelemetry>();
  private cur = 0;

  /** Chamado todo frame: troca de bucket quando a fase muda. */
  enterStage(stage: number): void {
    if (stage === this.cur) return;
    this.cur = stage;
    let t = this.stages.get(stage);
    if (!t) {
      t = { stage, time: 0, kills: 0, deaths: 0, dmgDealt: 0, dmgTaken: 0, gold: 0, chests: 0 };
      this.stages.set(stage, t);
    }
  }

  tick(dt: number): void {
    const t = this.stages.get(this.cur);
    if (t) t.time += dt;
  }

  onEvent(ev: CoreEvent): void {
    const t = this.stages.get(this.cur);
    if (!t) return;
    switch (ev.type) {
      case 'unit.died':
        if (ev.isEnemy) t.kills++;
        else t.deaths++;
        break;
      case 'damage.dealt':
        if (ev.source === 'hero') t.dmgDealt += ev.amount;
        else if (ev.target === 'hero') t.dmgTaken += ev.amount;
        break;
      case 'gold.gained':
        t.gold += ev.amount;
        break;
      case 'chest.dropped':
        t.chests++;
        break;
      default:
        break;
    }
  }

  reset(): void {
    this.stages.clear();
    this.cur = 0;
  }

  /** Linhas prontas p/ tabela, com métricas derivadas de balanceamento. */
  rows(): Array<Record<string, number | string>> {
    return [...this.stages.values()]
      .filter((t) => t.time > 0 || t.kills > 0 || t.deaths > 0 || t.gold > 0 || t.chests > 0 || t.dmgDealt > 0 || t.dmgTaken > 0)
      .sort((a, b) => a.stage - b.stage)
      .map((t) => ({
        fase: t.stage,
        'tempo(s)': Math.round(t.time),
        kills: t.kills,
        mortes: t.deaths,
        'dps': t.time > 0 ? Math.round(t.dmgDealt / t.time) : 0,
        'dano recebido': Math.round(t.dmgTaken),
        'ouro/h': t.time > 0 ? Math.round((t.gold / t.time) * 3600) : 0,
        baús: t.chests,
      }));
  }

  /** Dev console: imprime a tabela e devolve as linhas. */
  dump(): Array<Record<string, number | string>> {
    const rows = this.rows();
    console.table(rows);
    return rows;
  }
}

export const telemetry = new Telemetry();