import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GameCore, createNewGame } from '../core/GameCore';
import { ROGUE } from '../config/rogue';
import { SKILLS } from '../rogue/content';
import { RogueSession } from '../rogue/session';
import { newRun, genMap, reachable, loseNode, maxHp, nodeById, dustFor, dustTotal, applyPick, interest, gear, completeNode, nextAct, difficultyOf, levelUpOptions, relicOptions, gemKinds, priceOf, loadMeta, saveMeta, type RunState, type Pick } from '../rogue/run';
import { lockedNow, buyUnlock, completeChallenge } from '../rogue/meta';
import { RELICS } from '../rogue/content';
import { genItem, genGem, itemStats, activeSetEffects, setCounts } from '../rogue/items';
import { Rng } from '../core/rng';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); }, clear: () => store.clear(), key: () => null, length: 0,
  };
});

describe('roguelike: mapa', () => {
  it('é determinístico pela seed e todo nó leva ao chefe', () => {
    expect(genMap('abc')).toEqual(genMap('abc'));
    for (const seed of ['a', 'b', 'c', 'd', 'e']) {
      const nodes = genMap(seed);
      const byId = new Map(nodes.map((n) => [n.id, n]));
      for (const n of nodes) {
        if (n.kind === 'boss') continue;
        expect(n.next.length).toBeGreaterThan(0);
        for (const id of n.next) expect(byId.get(id)!.layer).toBe(n.layer + 1);
      }
      // todo nó (fora da 1ª camada) tem quem chegue nele
      for (const n of nodes) if (n.layer > 0) expect(nodes.some((m) => m.next.includes(n.id))).toBe(true);
      expect(nodes.filter((n) => n.layer === ROGUE.map.layers - 1).every((n) => n.kind === 'rest')).toBe(true);
    }
  });
});

describe('roguelike: corações', () => {
  it('derrota comum segue com pouca vida; chefe só recomeça; 3ª derrota acaba', () => {
    const run = newRun('h');
    const first = reachable(run)[0];
    expect(loseNode(run, first)).toBe('next');
    expect(run.hearts).toBe(2);
    expect(run.at).toBe(first.id);
    expect(run.hp).toBe(Math.round(maxHp(run) * ROGUE.lowHpAfterLoss));
    const boss = nodeById(run, 'boss')!;
    expect(loseNode(run, boss)).toBe('retry');
    expect(run.hp).toBe(maxHp(run));
    expect(loseNode(run, boss)).toBe('dead');
    expect(run.over).toBe('lost');
    expect(dustFor(run)).toBeGreaterThanOrEqual(0);
  });
});

/** Joga uma run inteira sozinho: 1º caminho, 1ª escolha, habilidades em Corrente. */
function autoplay(seed: string, pickIndex = 0): RunState {
  vi.useFakeTimers();
  const core = new GameCore(createNewGame(`rogue-${seed}`));
  const run = newRun(seed);
  const s = new RogueSession(core, run);
  let pending = null as (() => void) | null;
  s.ui = {
    refresh: () => {}, toast: () => {}, showEnd: () => {},
    showMap: () => {
      pending = () => {
        // veste o melhor item da bolsa em cada espaço vazio ou pior
        const RANK = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
        for (const it of [...run.bag]) {
          const cur = run.equipment[it.slot];
          if (!cur || RANK.indexOf(it.rarity) > RANK.indexOf(cur.rarity)) s.equip(it.uid);
        }
        for (const g of [...run.gemBag]) {
          const it = Object.values(run.equipment).find((x) => x && x.gems.some((y) => !y));
          // sem encaixe livre: a gema só ocuparia espaço na bolsa
          if (it) s.socket(g.uid, it.uid); else s.discardItem(g.uid);
        }
        s.choose(reachable(run)[pickIndex % reachable(run).length].id);
      };
    },
    showLoot: (_i: unknown, _g: unknown, done: () => void) => { pending = done; },
    playChest: (_t: unknown, _i: unknown, done: () => void) => { pending = done; },
    showEvolution: (_a: unknown, _b: unknown, done: () => void) => { pending = done; },
    showActChoice: (_e: () => void, end: () => void) => { pending = end; },
    showForge: (done: () => void) => { pending = () => { const it = Object.values(run.equipment)[0]; if (it) s.forgeUpgrade(it.uid); done(); }; },
    // loja: compra o que der (na ordem) e sai; evento: 1ª opção
    showShop: () => {
      pending = () => {
        // poção (1º pedestal) quando a vida está baixa
        if (!s.shop!.potion && run.hp < maxHp(run) * 0.6 && run.gold >= s.potionPrice()) { s.buyPotion(); return; }
        const i = s.shop!.offers.findIndex((o) => !o.sold && o.price <= run.gold && !(o.pick?.kind === 'relic' && run.relics.length >= ROGUE.relicSlots) && !(o.item && run.bag.length >= ROGUE.items.bagSize));
        if (i >= 0) s.buy(i); else s.leaveShop();
      };
    },
    // evento: 1ª opção se der pra pagar (a tela desativa as outras)
    showEvent: (e: { options: { cost?: number }[] }, cb: (i: number) => void) => {
      pending = () => cb((e.options[0].cost ?? 0) <= run.gold ? 0 : e.options.length - 1);
    },
    showPicks: (_t: string, picks: Pick[], cb: (p: Pick) => void) => { pending = () => cb(picks[pickIndex % picks.length]); },
  };
  s.ui.showMap();
  const dt = 1 / 30;
  for (let t = 0; t < 30 * 60 * 150 && !run.over; t++) {
    if (pending) { const f = pending; pending = null; f(); }
    const ev = core.tick(dt);
    s.tick(dt, ev);
    // IA: o mesmo automático do botão de dev (autoplay.ts)
    s.auto = true;
    vi.advanceTimersByTime(dt * 1000);
  }
  vi.useRealTimers();
  return run;
}

describe('roguelike: luta', () => {
  it('a Corrente sobe com custo +1 e recomeça fora da ordem', () => {
    const core = new GameCore(createNewGame('chain'));
    const run = newRun('chain');
    const s = new RogueSession(core, run);
    s.ui = { refresh: () => {}, toast: () => {}, showEnd: () => {}, showShop: () => {}, showEvent: () => {}, showMap: () => {}, showPicks: () => {}, showLoot: () => {}, showForge: () => {}, playChest: (_t: unknown, _i: unknown, done: () => void) => done(), showEvolution: (_a: unknown, _b: unknown, done: () => void) => done(), showActChoice: (_e: () => void, end: () => void) => end() };
    s.choose(reachable(run)[0].id);
    s.energy = 6;
    core.castSkill = () => true; // sem depender de ter inimigo ao alcance
    expect(SKILLS[run.skills[0].id].cost).toBe(1);
    expect(SKILLS[run.skills[1].id].cost).toBe(2);
    s.cast(0); expect(s.chain.len).toBe(1);
    s.cast(1); expect(s.chain.len).toBe(2); expect(s.chainMult()).toBe(1.5);
    s.cooldowns = {};
    s.cast(0); expect(s.chain.len).toBe(1);
  });

  it('runs automáticas terminam (vitória ou 3 derrotas) com o ato equilibrado', () => {
    const results = Array.from({ length: 16 }, (_, i) => autoplay(`s${i + 1}`, i));
    for (const r of results) expect(r.over).not.toBeNull();
    const wins = results.filter((r) => r.over === 'won').length;
    // faixa larga: o robô é simples; fora disso o ato ficou trivial ou impossível
    expect(wins).toBeGreaterThanOrEqual(3);
    expect(wins).toBeLessThanOrEqual(12);
    console.log(`vitórias ${wins}/16`, results.map((r) => `${r.over === 'won' ? 'V' : 'D'}a${r.act}nv${r.level}❤${r.hearts}`).join(' '));
  }, 60_000);
});

describe('roguelike: sinergias', () => {
  const setup = () => {
    const core = new GameCore(createNewGame('syn'));
    const run = newRun('syn');
    const s = new RogueSession(core, run);
    s.ui = { refresh: () => {}, toast: () => {}, showEnd: () => {}, showShop: () => {}, showEvent: () => {}, showMap: () => {}, showPicks: () => {}, showLoot: () => {}, showForge: () => {}, playChest: (_t: unknown, _i: unknown, done: () => void) => done(), showEvolution: (_a: unknown, _b: unknown, done: () => void) => done(), showActChoice: (_e: () => void, end: () => void) => end() };
    const enemy = (uid: number, x = 100) => ({ uid, typeId: 'slime_green', x, hp: 1000, maxHp: 1000, damage: 1, attackTimer: 9, attackInterval: 9, ranged: false, isBoss: false, isElite: false, effects: [] as any[], specialTimer: 99 }) as any;
    return { core, run, s, enemy };
  };
  const fx = (type: string, power = 10) => ({ type, power, duration: 5, remaining: 5, tick: 1, timer: 0 });

  it('relíquias disparam na ordem: soma antes do multiplicador rende mais', () => {
    const { run, s, enemy } = setup();
    const e = enemy(1);
    e.hp = 100; // < 30%: Sangue Frio (×1,6) vale
    run.relics = ['whetstone', 'cold_blood'];
    const somaPrimeiro = s.heroHit(e, 100, 'hit', undefined, []);
    run.relics = ['cold_blood', 'whetstone'];
    const multPrimeiro = s.heroHit(e, 100, 'hit', undefined, []);
    expect(somaPrimeiro).toBeCloseTo((100 + 6) * 1.6);
    expect(multPrimeiro).toBeCloseTo(100 * 1.6 + 6);
    expect(somaPrimeiro).toBeGreaterThan(multPrimeiro);
  });

  it('Derreter: queimadura + lentidão explode em área e consome os dois', () => {
    const { core, s, enemy } = setup();
    const a = enemy(1, 100), b = enemy(2, 150), far = enemy(3, 400);
    core.world.enemies = [a, b, far];
    a.effects.push(fx('burn'));
    const ev: any[] = [];
    core.addEnemyStatus(a, 'chill', 40, 3, 99, ev);
    expect(a.effects.some((x: any) => x.type === 'burn' || x.type === 'chill')).toBe(false);
    expect(ev.some((x) => x.type === 'reaction' && x.name === 'DERRETER')).toBe(true);
    expect(a.hp).toBeLessThan(1000);
    expect(b.hp).toBeLessThan(1000);
    expect(far.hp).toBe(1000);
    void s;
  });

  it('Hemorragia dobra veneno e sangramento; Toxina Rubra faz só com veneno', () => {
    const { run, s, enemy } = setup();
    const e = enemy(1);
    e.effects.push(fx('poison'));
    expect(s.dotMult(e, 'poison')).toBe(1);
    e.effects.push(fx('bleed'));
    expect(s.dotMult(e, 'poison')).toBe(ROGUE.reaction.hemorrhage);
    const f = enemy(2);
    f.effects.push(fx('poison'));
    run.relics = ['red_toxin'];
    expect(s.dotMult(f, 'poison')).toBe(ROGUE.reaction.hemorrhage);
  });

  it('Esmagar dobra o crítico em atordoado; Colapso com 3 efeitos', () => {
    const { s, enemy } = setup();
    const e = enemy(1);
    e.effects.push(fx('stun'));
    const ev: any[] = [];
    expect(s.heroHit(e, 100, 'crit', undefined, ev)).toBe(100 * ROGUE.reaction.crush);
    expect(ev.some((x) => x.name === 'ESMAGAR')).toBe(true);
    e.effects.push(fx('poison'), fx('chill'));
    expect(s.heroHit(e, 100, 'hit', undefined, [])).toBeCloseTo(100 * ROGUE.reaction.collapse);
  });

  it('espaços de relíquia cheios: a nova entra no lugar da descartada', () => {
    const { run } = setup();
    run.relics = ['whetstone', 'war_hammer', 'prism', 'fangs', 'mail'];
    applyPick(run, { kind: 'relic', id: 'gloves' });
    expect(run.relics).not.toContain('gloves');
    applyPick(run, { kind: 'discard', id: 'prism', take: 'gloves' });
    expect(run.relics).toEqual(['whetstone', 'war_hammer', 'gloves', 'fangs', 'mail']);
  });
});

describe('roguelike: economia', () => {
  const setup = () => {
    const core = new GameCore(createNewGame('eco'));
    const run = newRun('eco');
    const s = new RogueSession(core, run);
    s.ui = { refresh: () => {}, toast: () => {}, showEnd: () => {}, showMap: () => {}, showPicks: () => {}, showShop: () => {}, showEvent: () => {}, showLoot: () => {}, showForge: () => {}, playChest: (_t: unknown, _i: unknown, done: () => void) => done(), showEvolution: (_a: unknown, _b: unknown, done: () => void) => done(), showActChoice: (_e: () => void, end: () => void) => end() };
    return { core, run, s };
  };

  it('juros: +1 a cada 5 guardados, no máximo 5', () => {
    const { run } = setup();
    run.gold = 4; expect(interest(run)).toBe(0);
    run.gold = 14; expect(interest(run)).toBe(2);
    run.gold = 99; expect(interest(run)).toBe(ROGUE.gold.interestMax);
  });

  it('todo mapa tem loja na camada fixa', () => {
    for (const seed of ['a', 'b', 'c']) expect(genMap(seed).some((n) => n.kind === 'shop' && n.layer === ROGUE.shopLayer)).toBe(true);
  });

  it('loja: compra desconta o ouro, aplica e não vende duas vezes', () => {
    const { run, s } = setup();
    run.gold = 100;
    s.shop = { offers: [{ pick: { kind: 'relic', id: 'whetstone' }, price: 20 }], reroll: 2, potion: false };
    s.buy(0);
    expect(run.gold).toBe(80);
    expect(run.relics).toContain('whetstone');
    s.buy(0);
    expect(run.gold).toBe(80);
    s.reroll();
    expect(run.gold).toBe(78);
    expect(s.shop!.reroll).toBe(3);
  });

  it('gemas nos itens: o substatus segue o tipo do item; equipamento entra nos atributos', () => {
    const { core, run, s } = setup();
    const rng = new Rng('gear');
    const sword = { ...genItem(rng, 'forest', 'legendary'), slot: 'weapon' as const, base: 'espada' };
    const helm = { ...genItem(rng, 'forest', 'legendary'), slot: 'helm' as const, base: 'elmo' };
    run.bag.push(sword, helm);
    const before = core.getStats().damage;
    s.equip(sword.uid);
    s.equip(helm.uid);
    expect(run.equipment.weapon?.uid).toBe(sword.uid);
    const gem = genGem(rng, 'ruby');
    run.gemBag.push(gem);
    s.socket(gem.uid, sword.uid);
    expect(run.equipment.weapon!.gems[0]?.uid).toBe(gem.uid);
    expect(itemStats(run.equipment.weapon!)).toContainEqual(gem.rolls.weapon);
    expect(['burnChance', 'damagePct']).toContain(gem.rolls.weapon.stat);
    expect(['hpPct', 'armor']).toContain(gem.rolls.armor.stat);
    if (gear(run).damagePct) expect(core.getStats().damage).toBeGreaterThan(before);
  });

  it('conjuntos: bônus liga com 2/4/6 peças do mesmo conjunto', () => {
    const { run } = setup();
    const rng = new Rng('set');
    const slots = ['weapon', 'helm', 'chest', 'gloves'] as const;
    for (const slot of slots) run.equipment[slot] = { ...genItem(rng, 'cave', 'rare'), slot, set: 'ferro' };
    const fx = activeSetEffects(run.equipment);
    expect(fx.some((f) => f.k === 'stat' && f.stat === 'armor')).toBe(true);
    expect(fx.some((f) => f.k === 'thorns')).toBe(true);
    expect(fx.some((f) => f.k === 'chainGuard')).toBe(false);
  });

  it('Forja funde 2 itens iguais na raridade seguinte', () => {
    const { run, s } = setup();
    const rng = new Rng('fuse');
    const a = { ...genItem(rng, 'forest', 'rare'), slot: 'boots' as const, base: 'botas' };
    const b = { ...genItem(rng, 'forest', 'rare'), slot: 'boots' as const, base: 'botas' };
    run.bag.push(a, b);
    expect(s.fusePairs().length).toBe(1);
    expect(s.forgeFuse(a.uid, b.uid)).toBe(true);
    expect(run.bag.length).toBe(1);
    expect(run.bag[0].rarity).toBe('epic');
  });

  it('Coração de Pedra dá +1 coração; vender relíquia devolve metade', () => {
    const { run, s } = setup();
    applyPick(run, { kind: 'relic', id: 'stone_heart' });
    expect(run.maxHearts).toBe(ROGUE.hearts + 1);
    expect(run.hearts).toBe(ROGUE.hearts + 1);
    const gold = run.gold;
    s.sellRelic('stone_heart');
    expect(run.gold).toBe(gold + Math.floor(ROGUE.shop.relic.legendary / 2));
    expect(run.maxHearts).toBe(ROGUE.hearts);
  });

  it('golpe forte quebra a Corrente; Elmo do Foco protege', () => {
    const { core, run, s } = setup();
    s.choose(reachable(run)[0].id);
    s.chain = { len: 2, cost: 2, since: 0 };
    (core.hooks as any).onHeroDamaged(core.getStats().maxHp * 0.2, 'hit', []);
    expect(s.chain.len).toBe(0);
    run.relics = ['focus_helm'];
    s.chain = { len: 2, cost: 2, since: 0 };
    (core.hooks as any).onHeroDamaged(core.getStats().maxHp * 0.2, 'hit', []);
    expect(s.chain.len).toBe(2);
  });

  it('Curinga custa o que a Corrente pede; pular o nível dá ouro', () => {
    const { run, s } = setup();
    run.skills.push({ id: 'wild_strike', lvl: 1 });
    s.choose(reachable(run)[0].id);
    expect(s.slot(2)!.cost).toBe(1);
    s.chain = { len: 2, cost: 2, since: 0 };
    expect(s.slot(2)!.cost).toBe(3);
    const gold = run.gold;
    applyPick(run, { kind: 'skipGold' });
    expect(run.gold).toBe(gold + ROGUE.levelSkipGold);
  });
});

describe('roguelike: fase 4', () => {
  const setup = () => {
    const core = new GameCore(createNewGame('p4'));
    const run = newRun('p4');
    const s = new RogueSession(core, run);
    s.ui = { refresh: () => {}, toast: () => {}, showEnd: () => {}, showMap: () => {}, showPicks: () => {}, showShop: () => {}, showEvent: () => {}, showLoot: () => {}, showForge: () => {}, playChest: (_t: unknown, _i: unknown, done: () => void) => done(), showEvolution: (_a: unknown, _b: unknown, done: () => void) => done(), showActChoice: (_e: () => void, end: () => void) => end() };
    return { core, run, s };
  };

  it('3 atos: mapa e bioma novos, força sobe; vencer o chefe sem perder coração devolve 1', () => {
    const { run } = setup();
    const boss = nodeById(run, 'boss')!;
    const d1 = difficultyOf(run, boss);
    run.hearts = 2;
    completeNode(run, boss, 100);
    expect(run.hearts).toBe(3);
    nextAct(run);
    expect(run.act).toBe(2);
    expect(run.at).toBeNull();
    expect(ROGUE.actBiomes[1]).toContain(run.biomes[1]);
    expect(difficultyOf(run, nodeById(run, 'boss')!)).toBe(d1 + ROGUE.actStep);
    run.hearts = 2;
    loseNode(run, nodeById(run, 'boss')!);
    completeNode(run, nodeById(run, 'boss')!, 100);
    expect(run.hearts).toBe(1); // perdeu coração no chefe: sem devolução
  });

  it('elite nasce com modificador (escudo / regenera / explode)', () => {
    const { core, s } = setup();
    const ev: any[] = [];
    const e = { uid: 7, typeId: 'slime_green', x: 50, hp: 1000, maxHp: 1000, damage: 1, attackTimer: 9, attackInterval: 9, ranged: false, isBoss: false, isElite: true, effects: [] as any[], specialTimer: 99 } as any;
    core.world.enemies = [e];
    (core.hooks as any).onEnemySpawn(e, ev);
    expect(ev.some((x) => x.type === 'reaction' && ['ESCUDO', 'REGENERA', 'EXPLOSIVO'].includes(x.name))).toBe(true);
    void s;
  });

  it('edições: item Brilhante +50% no principal; Espelhado conta 2 peças', () => {
    const rng = new Rng('ed');
    const it = genItem(rng, 'cave', 'rare');
    const base = itemStats(it)[0].value;
    expect(itemStats({ ...it, edition: 'shiny' })[0].value).toBeCloseTo(base * 1.5);
    const eq = { helm: { ...it, slot: 'helm' as const, set: 'ferro', edition: 'mirror' as const } };
    expect(setCounts(eq).get('ferro')).toBe(2);
  });

  it('evolução: nível máximo + relíquia → o baú da elite evolui a habilidade', () => {
    const { run, s } = setup();
    const strike = run.skills.find((x) => x.id === 'power_strike')!;
    strike.lvl = ROGUE.skillLevel.max;
    run.relics = ['giant_glove'];
    const elite = { id: 'e', layer: 3, x: 0.5, kind: 'elite' as const, next: [] };
    (s as any).node = elite;
    (s as any).rollChests(elite);
    expect(run.pendingChests[0].evolve).toEqual({ from: 'power_strike', to: 'seismic_hammer' });
    (s as any).openChest(run.pendingChests.shift(), () => {});
    expect(run.skills.some((x) => x.id === 'seismic_hammer')).toBe(true);
  });

  it('baú do chefe com trinca: 4 faixas iguais e o item escolhido ganha edição', () => {
    const { run, s } = setup();
    let picks: any[] = [];
    let choose: (p: any) => void = () => {};
    s.ui.showPicks = (_t, p, cb) => { picks = p; choose = cb; };
    const rng = new Rng('t');
    const items = [0, 1, 2, 3].map(() => genItem(rng, 'forest', 'epic'));
    (s as any).openChest({ tier: 'legendary', items, trinca: true }, () => {});
    expect(picks.length).toBe(4);
    choose(picks[0]);
    expect(run.bag.find((x) => x.uid === items[0].uid)?.edition).toBeTruthy();
  });
});

describe('roguelike: fase 5 (meta)', () => {
  it('conteúdo bloqueado não aparece nas escolhas, loja nem gemas', () => {
    const locked = lockedNow(loadMeta());
    expect(locked).toContain('lightning');
    const run = newRun('lock', { locked });
    for (let i = 0; i < 30; i++) {
      for (const p of levelUpOptions(run)) if (p.kind === 'skill') expect(locked).not.toContain(p.id);
      for (const p of relicOptions(run)) if (p.kind === 'relic') expect(locked).not.toContain(p.id);
    }
    expect(gemKinds(run)).not.toContain('onyx');
  });

  it('pó compra conteúdo; desafio libera relíquia', () => {
    const m = loadMeta();
    m.dust = 100;
    saveMeta(m);
    expect(buyUnlock('lightning')).toBe(true);
    expect(loadMeta().dust).toBe(70);
    expect(lockedNow()).not.toContain('lightning');
    expect(buyUnlock('combo_crown')).toBe(false); // só por desafio
    expect(completeChallenge('chain4')?.id).toBe('chain4');
    expect(lockedNow()).not.toContain('combo_crown');
    expect(completeChallenge('chain4')).toBeNull();
  });

  it('selos: 2 corações no selo 2, loja mais cara no 3, +pó por selo', () => {
    const run = newRun('seal', { seal: 3 });
    expect(run.hearts).toBe(2);
    expect(priceOf(run, 20)).toBe(25);
    run.stats.fights = 10;
    expect(dustTotal(run)).toBe(Math.round(dustFor(run) * 1.3));
  });

  it('opções de início: gema na bolsa e relíquia comum pra escolher', () => {
    const run = newRun('opt', { opts: ['opt_gem', 'opt_relic'] });
    expect(run.gemBag.length).toBe(1);
    expect(run.pendingRelic).toBe('start');
    for (const p of relicOptions(run, 'start')) if (p.kind === 'relic') expect(RELICS[p.id].rarity).toBe('common');
  });
});
