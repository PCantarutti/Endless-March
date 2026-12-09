import { describe, it, expect } from 'vitest';
import { GameCore, createNewGame } from '../core/GameCore';
import { SaveManager, type StorageLike } from '../save/save';
import { migrateSave, MIN_SAVE_VERSION, SAVE_VERSION } from '../save/migrate';
import { validateSave } from '../save/schema';
import { simulateOffline } from '../core/offline';
import { saveFileName, summarizeSave } from '../save/io';
import type { SaveData } from '../save/schema';

/** localStorage fake pra rodar em node puro. */
function memStorage(): StorageLike & { dump(): Record<string, string> } {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => { map.set(k, v); },
    removeItem: (k) => { map.delete(k); },
    dump: () => Object.fromEntries(map),
  };
}

function playedCore(seed = 'save-test'): GameCore {
  const core = new GameCore(createNewGame(seed));
  // deixa o jogo rodar um pouco pra ter progressão real
  for (let i = 0; i < 600; i++) core.tick(1 / 30);
  return core;
}

describe('SaveManager', () => {
  it('roundtrip: salvar → carregar devolve o mesmo estado', () => {
    const core = playedCore('roundtrip');
    const storage = memStorage();
    const sm = new SaveManager(storage);
    sm.save(core);
    const loaded = sm.load();
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.data.state).toEqual(core.serialize());
    expect(loaded.data.version).toBe(SAVE_VERSION);
  });

  it('save corrompido: vira órfão th_save_corrupt e não some', () => {
    const storage = memStorage();
    storage.setItem('EM_save', '{isso não é json{{{');
    const sm = new SaveManager(storage);
    const res = sm.load();
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.reason).toBe('corrupt');
    expect(storage.getItem('EM_save_corrupt')).toBe('{isso não é json{{{');
  });

  it('save com campo inválido é rejeitado pela validação', () => {
    const core = playedCore('invalido');
    const storage = memStorage();
    const raw = SaveManager.serialize(core) as unknown as Record<string, unknown>;
    (raw.state as Record<string, unknown>).hero = { level: 'não-número' };
    storage.setItem('EM_save', JSON.stringify(raw));
    const res = new SaveManager(storage).load();
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toMatch(/inválido/);
    expect(storage.getItem('EM_save_corrupt')).not.toBeNull();
  });

  it('backup rotativo: guarda os 3 saves anteriores', () => {
    const storage = memStorage();
    const sm = new SaveManager(storage);
    const saves: string[] = [];
    for (let i = 0; i < 4; i++) {
      const core = playedCore(`rot-${i}`);
      sm.save(core);
      saves.push(storage.getItem('EM_save')!);
    }
    expect(storage.getItem('EM_save_b1')).toBe(saves[2]);
    expect(storage.getItem('EM_save_b2')).toBe(saves[1]);
    expect(storage.getItem('EM_save_b3')).toBe(saves[0]);
    expect(storage.getItem('EM_save')).toBe(saves[3]);
  });

  it('load vazio devolve reason empty (primeira vez)', () => {
    const res = new SaveManager(memStorage()).load();
    expect(res).toEqual({ ok: false, reason: 'empty' });
  });

  it('clear apaga o atual mas mantém backups', () => {
    const storage = memStorage();
    const sm = new SaveManager(storage);
    sm.save(playedCore('a'));
    sm.save(playedCore('b'));
    expect(storage.getItem('EM_save_b1')).not.toBeNull();
    sm.clear();
    expect(storage.getItem('EM_save')).toBeNull();
    expect(storage.getItem('EM_save_b1')).not.toBeNull();
  });
});

describe('Migração e validação', () => {
  it('save de versão antiga (antes dos sets) é recusado e o jogo recomeça', () => {
    const core = playedCore('antigo');
    const raw = SaveManager.serialize(core) as unknown as Record<string, unknown>;
    const res = migrateSave({ ...raw, version: MIN_SAVE_VERSION - 1 });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.outdated).toBe(true);

    const storage = memStorage();
    const old = JSON.stringify({ ...raw, version: 3 });
    storage.setItem('EM_save', old);
    storage.setItem('EM_save_b1', old);
    const sm = new SaveManager(storage);
    const load = sm.load();
    expect(load.ok).toBe(false);
    if (load.ok) return;
    expect(load.reason).toBe('outdated');
    expect(storage.getItem('EM_save')).toBeNull();
    expect(storage.getItem('EM_save_b1')).toBeNull();
    expect(storage.getItem('EM_save_old')).toBe(old);
    // próximo save grava o jogo novo normalmente
    sm.save(new GameCore(createNewGame('novo')));
    expect(sm.load().ok).toBe(true);
  });

  it('save com o prefixo antigo (th_) é aposentado: vai para EM_save_old e as chaves th_ somem', () => {
    const storage = memStorage();
    const old = JSON.stringify({ version: 4, savedAt: 1, state: {} });
    storage.setItem('th_save', old);
    storage.setItem('th_save_b1', old);
    storage.setItem('th_ui_inv_sort', 'ilvl');
    const load = new SaveManager(storage).load();
    expect(load.ok).toBe(false);
    if (load.ok) return;
    expect(load.reason).toBe('outdated');
    expect(storage.getItem('EM_save_old')).toBe(old);
    for (const k of ['th_save', 'th_save_b1', 'th_ui_inv_sort']) expect(storage.getItem(k)).toBeNull();
  });

  it('save de versão futura é recusado', () => {
    const core = playedCore('futuro');
    const raw = SaveManager.serialize(core) as unknown as Record<string, unknown>;
    const res = migrateSave({ ...raw, version: SAVE_VERSION + 1 });
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.error).toMatch(/versão/);
  });

  it('validateSave rejeita raridade inventada', () => {
    const core = playedCore('raridade-fake');
    const raw = SaveManager.serialize(core) as unknown as Record<string, unknown>;
    const state = raw.state as Record<string, unknown>;
    state.inventory = { capacity: 1, items: [{
      id: 'x', base: 'sword_iron', slot: 'weapon', ilvl: 1,
      rarity: 'mitico', mainStat: { stat: 'damage', value: 1 }, affixes: [], locked: false,
    }] };
    expect(() => validateSave({ version: 1, savedAt: Date.now(), state })).toThrow();
  });

  it('nome do arquivo de save tem data/hora', () => {
    expect(saveFileName()).toMatch(/^endless-march-save-\d{8}-\d{6}\.json$/);
  });

  it('summarizeSave extrai fase/nível/data', () => {
    const core = playedCore('summary');
    const data = SaveManager.serialize(core);
    const s = summarizeSave(data);
    expect(s.stage).toBe(core.state.progress.stage);
    expect(s.level).toBe(core.state.hero.level);
    expect(s.savedAt).toBeTruthy();
  });
});

describe('Progresso offline', () => {
  it('simula 1h e gera resumo com kills/ouro', () => {
    const core = playedCore('offline');
    const { summary, state } = simulateOffline(core.serialize(), 3600);
    expect(summary.seconds).toBeCloseTo(3600, -2);
    expect(summary.kills).toBeGreaterThan(0);
    expect(state.progress.stage).toBeGreaterThanOrEqual(core.state.progress.stage);
  });

  it('é determinística: mesma entrada → mesmo estado final', () => {
    const core = playedCore('offline-det');
    const a = simulateOffline(core.serialize(), 1800);
    const b = simulateOffline(core.serialize(), 1800);
    expect(a.state).toEqual(b.state);
    expect(a.summary).toEqual(b.summary);
  });

  it('respeita o teto de passos (não trava em valores absurdos)', () => {
    const core = playedCore('offline-cap');
    const t0 = Date.now();
    const { summary } = simulateOffline(core.serialize(), 10 * 3600 * 1000); // 10 MIL horas
    expect(summary.seconds).toBeLessThanOrEqual(400_000 * 0.25 + 1);
    expect(Date.now() - t0).toBeLessThan(30_000);
  });
});
describe('opções nunca invalidam o save', () => {
  it('campo de settings faltando ou inválido volta pro padrão e o progresso fica', async () => {
    const { createNewGame } = await import('../core/GameCore');
    const { migrateSave, SAVE_VERSION } = await import('../save/migrate');
    const state = createNewGame('opts') as unknown as Record<string, any>;
    state.hero.level = 42;
    delete state.settings.compact; // o caso real: compact = undefined
    state.settings.speed = 3; // valor fora da lista
    const res = migrateSave({ version: SAVE_VERSION, savedAt: Date.now(), state });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.data.state.hero.level).toBe(42);
    expect(res.data.state.settings.compact).toBe(false);
    expect(res.data.state.settings.speed).toBe(1);
  });
});

describe('opções separadas do save (EM_settings)', () => {
  it('save grava as opções à parte; o save e o export não as levam; o load as aplica', () => {
    const storage = memStorage();
    const sm = new SaveManager(storage);
    const core = new GameCore(createNewGame('opts-sep'));
    core.state.settings.compact = true;
    core.state.settings.volumes = { chests: 0.3 };
    sm.save(core);
    expect(JSON.parse(storage.getItem('EM_save')!).state.settings).toBeUndefined();
    expect(SaveManager.serialize(core).state).not.toHaveProperty('settings');
    expect(JSON.parse(storage.getItem('EM_settings')!).compact).toBe(true);
    const load = sm.load();
    if (!load.ok) throw new Error('não carregou');
    expect(load.data.state.settings.compact).toBe(true);
    expect(load.data.state.settings.volumes.chests).toBe(0.3);
  });

  it('save antigo (opções dentro, sem EM_settings) aproveita as opções dele', () => {
    const storage = memStorage();
    const state = createNewGame('legado');
    state.settings.muted = true;
    storage.setItem('EM_save', JSON.stringify({ version: SAVE_VERSION, savedAt: Date.now(), state }));
    const load = new SaveManager(storage).load();
    if (!load.ok) throw new Error('não carregou');
    expect(load.data.state.settings.muted).toBe(true);
  });

  it('save corrompido não leva as opções junto', () => {
    const storage = memStorage();
    storage.setItem('EM_settings', JSON.stringify({ ...createNewGame('x').settings, flashIntensity: 0.2 }));
    storage.setItem('EM_save', '{quebrado');
    const sm = new SaveManager(storage);
    expect(sm.load().ok).toBe(false);
    expect(sm.loadSettings()?.flashIntensity).toBe(0.2);
  });
});

describe('capacidade do inventário', () => {
  it('valor inflado volta pra regra (iniciais + 4 por expansão), sem perder itens', () => {
    const state = createNewGame('cap');
    state.inventory.capacity = 99999;
    state.upgrades.inventorySlots = 2;
    expect(new GameCore(state).state.inventory.capacity).toBe(24 + 2 * 4);
  });
});
