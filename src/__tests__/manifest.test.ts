import { describe, it, expect } from 'vitest';
import { GameCore, createNewGame } from '../core/GameCore';
import type { StatusEffect } from '../core/types';
import { manifest, ENEMY_ART } from '../assets/manifest';
import { ENEMIES } from '../data/enemies';
import { BIOMES } from '../data/biomes';
import { sceneryGrid, LAYERS, FW, S } from '../game/sceneryArt';
import { PALETTE } from '../ui/pixelIcons';

describe('Manifesto de assets', () => {
  it('todo spriteId dos inimigos existe no manifesto', () => {
    for (const enemy of Object.values(ENEMIES)) {
      expect(manifest.characters[enemy.spriteId], enemy.spriteId).toBeDefined();
    }
  });

  it('arte dos inimigos: todo id existe e o PNG está em public/', () => {
    const pngs = new Set(Object.keys(import.meta.glob('../../public/assets/enemies/*.png')));
    expect(ENEMY_ART.length).toBeGreaterThanOrEqual(40);
    for (const id of ENEMY_ART) {
      expect(pngs.has(`../../public/assets/enemies/${id}.png`), id).toBe(true);
      const def = manifest.characters[`enemy.${id}`];
      expect(def, id).toBeDefined();
      // com animação a arte estática fica de reserva (sem image)
      if (def.image) expect(pngs.has(`../../public/${def.image}`), def.image).toBe(true);
    }
  });

  it('monstros animados: spritesheet existe em public/ e tem andar + ataque', () => {
    const pngs = new Set(Object.keys(import.meta.glob('../../public/assets/monsters/*.png')));
    for (const [id, def] of Object.entries(manifest.characters)) {
      if (def.source.kind !== 'spritesheet' || !def.source.file.startsWith('assets/monsters/')) continue;
      expect(pngs.has(`../../public/${def.source.file}`), id).toBe(true);
      expect(def.animations.walk?.frames.length, id).toBe(4);
      expect(def.animations.attack?.hitFrame, id).toBeDefined();
    }
  });

  it('herói existe no manifesto', () => {
    expect(manifest.characters['hero.knight']).toBeDefined();
  });

  it('fundo de cada bioma existe no manifesto', () => {
    for (const biome of BIOMES) {
      expect(manifest.backgrounds[biome.backgroundId], biome.backgroundId).toBeDefined();
      expect(manifest.backgrounds[biome.backgroundId].layers.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('todo bioma tem cenário pixel art (camadas + chão) só com cores da paleta', () => {
    const ok = new Set(['.', 'L', 'm', 'M', 'T', 'N', 'E', ...Object.keys(PALETTE)]);
    for (const biome of BIOMES) {
      for (let i = 0; i <= LAYERS; i++) {
        const g = sceneryGrid(biome.backgroundId, i, 60);
        expect(g, `${biome.id}[${i}]`).not.toBeNull();
        expect(g!.rows.length).toBe(60 / S);
        for (const row of g!.rows) {
          expect(row.length).toBe(FW);
          expect(row.filter((ch) => !ok.has(ch)), `${biome.id}[${i}] chars fora da paleta`).toEqual([]);
        }
        expect(g!.rows.some((r) => r.some((c) => c !== '.')), `${biome.id}[${i}] vazio`).toBe(true);
      }
    }
  });

  it('todo chefão tem ataques especiais', () => {
    for (const biome of BIOMES) {
      expect(ENEMIES[biome.bossId].specials?.length, biome.bossId).toBeGreaterThanOrEqual(2);
    }
  });

  it('todo personagem do manifesto tem as animações padrão', () => {
    for (const [id, def] of Object.entries(manifest.characters)) {
      for (const anim of ['idle', 'walk', 'attack', 'hit', 'death']) {
        expect(def.animations[anim], `${id}.${anim}`).toBeDefined();
      }
    }
  });

  it('VFX usados pela cena existem no manifesto', () => {
    for (const id of ['vfx.crit', 'vfx.hit', 'vfx.poison', 'vfx.bleed', 'vfx.explode', 'vfx.shield', 'vfx.stun', 'vfx.chest', 'vfx.levelup', 'vfx.death', 'vfx.aoe']) {
      expect(manifest.vfx[id], id).toBeDefined();
    }
  });
});

describe('GameCore — simulação', () => {
  it('simulação é determinística: mesma seed → mesmo resultado', () => {
    const run = () => {
      const core = new GameCore(createNewGame('sim-teste'));
      let kills = 0;
      let gold = 0;
      for (let i = 0; i < 60 * 60 * 5; i++) { // 5 minutos simulados a 60fps
        const events = core.tick(1 / 60);
        for (const ev of events) {
          if (ev.type === 'unit.died' && ev.isEnemy) kills++;
          if (ev.type === 'gold.gained') gold += ev.amount;
        }
      }
      return { kills, gold, stage: core.state.progress.stage, hp: Math.round(core.state.hero.hp) };
    };
    const a = run();
    const b = run();
    expect(a).toEqual(b);
  });

  it('herói progide: mata inimigos, ganha ouro e avança de fase', () => {
    const core = new GameCore(createNewGame('progressao'));
    let sawWave = false;
    let sawStageComplete = false;
    for (let i = 0; i < 60 * 60 * 10; i++) { // 10 minutos simulados
      const events = core.tick(1 / 60);
      for (const ev of events) {
        if (ev.type === 'wave.cleared') sawWave = true;
        if (ev.type === 'stage.completed') sawStageComplete = true;
      }
    }
    expect(core.state.meta.totalKills).toBeGreaterThan(5);
    expect(core.state.economy.gold).toBeGreaterThan(0);
    expect(sawWave).toBe(true);
    expect(sawStageComplete).toBe(true);
    expect(core.state.progress.stage).toBeGreaterThan(1);
  });

  it('morte do herói reseta a fase atual sem perder ouro', () => {
    const core = new GameCore(createNewGame('morte-teste'));
    core.state.economy.gold = 500;
    let died = false;
    let respawned = false;
    for (let i = 0; i < 60 * 60 * 5; i++) {
      // mantém o herói com 1hp durante o combate (fora do combate a regen
      // curaria antes de qualquer inimigo chegar — não é o que queremos testar)
      if (core.world.phase === 'fighting') core.state.hero.hp = 1;
      const events = core.tick(1 / 60);
      for (const ev of events) {
        if (ev.type === 'hero.died') { died = true; respawned = false; }
        if (died && !respawned && ev.type === 'stage.started') respawned = true;
      }
      if (died && respawned) break;
    }
    expect(died).toBe(true);
    expect(core.state.economy.gold).toBeGreaterThanOrEqual(500); // não perdeu ouro (pode ter ganhado antes de morrer)
    expect(core.state.progress.stage).toBe(1); // voltou pro início da fase atual
    expect(core.state.hero.hp).toBeGreaterThan(0); // renasceu vivo
  });

  it('baú raro é garantido no fim da fase', () => {
    const core = new GameCore(createNewGame('bau-raro'));
    let rareChests = 0;
    for (let i = 0; i < 60 * 60 * 15; i++) {
      const events = core.tick(1 / 60);
      for (const ev of events) {
        if (ev.type === 'chest.dropped' && ev.kind === 'rare') rareChests++;
      }
      if (rareChests >= 2) break;
    }
    expect(rareChests).toBeGreaterThanOrEqual(2);
    const rares = core.state.closedChests.filter((c) => c.kind === 'rare');
    expect(rares.length).toBe(rareChests);
  });

  it('mapa: viaja só para fases alcançadas; chefão da fase 15 usa especiais', () => {
    const core = new GameCore(createNewGame('chefao'));
    expect(core.travelToStage(15)).toBe(false); // ainda não alcançada
    core.state.progress.highestStage = 15;
    expect(core.travelToStage(15)).toBe(true);
    expect(core.getStageDef().isBoss).toBe(true);
    const specials = new Set<string>();
    for (let i = 0; i < 60 * 60 * 10 && specials.size < 2; i++) {
      core.state.hero.hp = core.getStats().maxHp; // herói imortal: só queremos ver o chefão agir
      for (const ev of core.tick(1 / 60)) if (ev.type === 'boss.special') specials.add(ev.name);
      if (core.world.wave < core.world.totalWaves - 1) core.world.enemies.forEach((e) => { e.hp = 0; });
    }
    expect(specials.size).toBeGreaterThanOrEqual(2);
  });

  it('herói não acerta inimigo fora do alcance corpo a corpo', () => {
    const core = new GameCore(createNewGame('alcance'));
    let i = 0;
    while (core.world.phase !== 'fighting' && i++ < 60 * 120) core.tick(1 / 60);
    expect(core.world.phase).toBe('fighting');
    let hits = 0;
    const startX = core.world.heroX;
    for (let k = 0; k < 60 * 3; k++) {
      for (const e of core.world.enemies) e.x = core.world.heroX + 400; // sempre longe
      for (const ev of core.tick(1 / 60)) {
        if (ev.type === 'damage.dealt' && ev.target.startsWith('enemy:') && ev.kind !== 'dot') hits++;
      }
    }
    expect(hits).toBe(0);
    expect(core.world.heroX).toBeGreaterThan(startX); // avançou em direção ao alvo
  });

  it('efeitos do herói não passam para a próxima fase', () => {
    const core = new GameCore(createNewGame('efeitos-fase'));
    const statuses = (): { type: string }[] => core['heroStatuses'];
    let completed = false;
    for (let i = 0; i < 60 * 60 * 10 && !completed; i++) {
      core.state.hero.hp = core.getStats().maxHp; // não morre
      if (!statuses().length) core['heroStatuses'] = [{ type: 'poison', power: 1, duration: 99, remaining: 99, tick: 1, timer: 0 }];
      completed = core.tick(1 / 60).some((e) => e.type === 'stage.completed');
    }
    expect(completed).toBe(true);
    expect(statuses()).toEqual([]);
  });

  it('reaplicar veneno não renova a duração; um mais forte substitui', () => {
    const core = new GameCore(createNewGame('veneno'));
    const list: StatusEffect[] = [];
    const apply = (power: number): void => core['applyStatus'](list, { type: 'poison', power, duration: 4, remaining: 4, tick: 1, timer: 0 }, 'hero', []);
    apply(5);
    list[0].remaining = 1;           // passaram 3s
    apply(5);                         // mesmo veneno de novo
    expect(list).toHaveLength(1);
    expect(list[0].remaining).toBe(1); // não renovou
    apply(8);                         // mais forte
    expect(list[0]).toMatchObject({ power: 8, remaining: 4 });
  });

  it('serialize/construct preserva progresso', () => {
    const core = new GameCore(createNewGame('serialize'));
    for (let i = 0; i < 60 * 30; i++) core.tick(1 / 60);
    const saved = JSON.parse(JSON.stringify(core.serialize()));
    const core2 = new GameCore(saved);
    expect(core2.state.progress.stage).toBe(core.state.progress.stage);
    expect(core2.state.economy.gold).toBe(core.state.economy.gold);
    expect(core2.state.hero.level).toBe(core.state.hero.level);
  });
});