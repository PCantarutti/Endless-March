// Etapa 6 (polish): receitas de áudio cobrem o manifesto, telemetria
// acumula por fase e deriva DPS/ouro-hora, e o vfx.aoe existe no manifesto.
import { describe, it, expect } from 'vitest';
import { RECIPES } from '../ui/audio';
import { audioManifest } from '../assets/audioManifest';
import { telemetry } from '../game/telemetry';
import { manifest } from '../assets/manifest';

describe('áudio procedural', () => {
  it('todo id do audioManifest tem receita em RECIPES', () => {
    for (const id of Object.keys(audioManifest)) {
      expect(RECIPES[id], id).toBeDefined();
      expect(RECIPES[id].length).toBeGreaterThan(0);
    }
  });

  it('notas têm frequência e duração positivas', () => {
    for (const [id, notes] of Object.entries(RECIPES)) {
      for (const n of notes) {
        expect(n.f0, id).toBeGreaterThan(0);
        expect(n.dur, id).toBeGreaterThan(0);
        if (n.f1 !== undefined) expect(n.f1, id).toBeGreaterThan(0);
      }
    }
  });
});

describe('telemetria por fase', () => {
  it('acumula kills/dano/ouro/baús e deriva DPS e ouro/hora', () => {
    telemetry.reset();
    telemetry.enterStage(7);
    telemetry.tick(10); // 10s de jogo
    telemetry.onEvent({ type: 'unit.died', target: 'e:1', isEnemy: true });
    telemetry.onEvent({ type: 'unit.died', target: 'e:2', isEnemy: true });
    telemetry.onEvent({ type: 'unit.died', target: 'hero', isEnemy: false });
    telemetry.onEvent({ type: 'damage.dealt', source: 'hero', target: 'e:1', amount: 100, kind: 'hit' });
    telemetry.onEvent({ type: 'damage.dealt', source: 'hero', target: 'e:2', amount: 50, kind: 'crit' });
    telemetry.onEvent({ type: 'damage.dealt', source: 'e:1', target: 'hero', amount: 30, kind: 'hit' });
    telemetry.onEvent({ type: 'gold.gained', amount: 25 });
    telemetry.onEvent({ type: 'chest.dropped', kind: 'common', stage: 7 });

    const rows = telemetry.rows();
    expect(rows).toHaveLength(1);
    const r = rows[0];
    expect(r.fase).toBe(7);
    expect(r.kills).toBe(2);
    expect(r.mortes).toBe(1);
    expect(r.dps).toBe(15); // 150 de dano em 10s
    expect(r['dano recebido']).toBe(30);
    expect(r['ouro/h']).toBe(9000); // 25 em 10s → 9000/h
    expect(r.baús).toBe(1);
    telemetry.reset();
  });

  it('troca de bucket ao entrar em outra fase', () => {
    telemetry.reset();
    telemetry.enterStage(3);
    telemetry.tick(5);
    telemetry.onEvent({ type: 'gold.gained', amount: 10 });
    telemetry.enterStage(4);
    telemetry.onEvent({ type: 'gold.gained', amount: 20 });
    const rows = telemetry.rows();
    expect(rows).toHaveLength(2);
    expect(rows[0].fase).toBe(3);
    expect(Number(rows[0]['ouro/h'])).toBe(7200); // 10 em 5s
    expect(Number(rows[1]['ouro/h'])).toBe(0); // fase 4 sem tempo acumulado
    telemetry.reset();
  });
});

describe('manifesto de VFX', () => {
  it('vfx.aoe existe (anel de aoe da Etapa 6)', () => {
    expect(manifest.vfx['vfx.aoe']).toBeDefined();
    expect(manifest.vfx['vfx.aoe'].kind).toBe('particles');
  });
});