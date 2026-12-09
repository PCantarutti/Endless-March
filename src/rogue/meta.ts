// ─────────────────────────────────────────────────────────────────────────────
// Progressão entre runs do Roguelike (fase 5): o pó compra CONTEÚDO e OPÇÕES,
// nunca dano/vida. Aqui ficam: o conteúdo que começa bloqueado, os desafios que
// liberam coisas, a loja de pó (opções de início, cosméticos), as classes e os
// 8 selos de dificuldade. O estado mora em EM_rogue (RogueMeta, em run.ts).
// ─────────────────────────────────────────────────────────────────────────────

import { type RogueMeta, loadMeta, saveMeta } from './run';
import { SKILLS, RELICS } from './content';
import { GEM_KINDS } from './items';

/** Conteúdo que começa bloqueado: preço em pó (ou só por desafio, `challenge`). */
export interface LockedDef { id: string; kind: 'skill' | 'relic' | 'gem'; price: number; challenge?: string }

export const LOCKED: LockedDef[] = [
  { id: 'lightning', kind: 'skill', price: 30 },
  { id: 'precise_strike', kind: 'skill', price: 30 },
  { id: 'blood_strike', kind: 'skill', price: 25 },
  { id: 'wild_strike', kind: 'skill', price: 45 },
  { id: 'prism', kind: 'relic', price: 35 },
  { id: 'hourglass', kind: 'relic', price: 50 },
  { id: 'stone_heart', kind: 'relic', price: 60 },
  { id: 'red_toxin', kind: 'relic', price: 35 },
  { id: 'war_banner', kind: 'relic', price: 30 },
  { id: 'combo_crown', kind: 'relic', price: 0, challenge: 'chain4' },
  { id: 'extra_sheath', kind: 'relic', price: 0, challenge: 'evolve' },
  // relíquias de evolução
  { id: 'eternal_ember', kind: 'relic', price: 0, challenge: 'melt20' },
  { id: 'giant_glove', kind: 'relic', price: 40 },
  { id: 'blood_chalice', kind: 'relic', price: 0, challenge: 'hemorrhage10k' },
  { id: 'polar_heart', kind: 'relic', price: 40 },
  { id: 'onyx', kind: 'gem', price: 25 },
  { id: 'topaz', kind: 'gem', price: 25 },
];

/** Ids bloqueados agora (pra montar a run). */
export function lockedNow(m: RogueMeta = loadMeta()): string[] {
  return LOCKED.filter((l) => !m.unlocked.includes(l.id)).map((l) => l.id);
}

export function lockedName(l: LockedDef): string {
  return l.kind === 'skill' ? SKILLS[l.id]?.name : l.kind === 'relic' ? RELICS[l.id]?.name : GEM_KINDS[l.id]?.name;
}

/** Desafios: cumprir libera algo (classe, relíquia, selo...). */
export interface ChallengeDef { id: string; name: string; desc: string; reward: string; unlocks?: string }

export const CHALLENGES: ChallengeDef[] = [
  { id: 'act1', name: 'Primeiro passo', desc: 'Vença o ato 1 com o Cavaleiro.', reward: 'Libera a classe Piromante (em breve).', unlocks: 'class:pyro' },
  { id: 'chain4', name: 'Corrente perfeita', desc: 'Complete a Corrente ×4 (custos 1-2-3-4).', reward: 'Libera o amuleto Coroa do Combo.', unlocks: 'combo_crown' },
  { id: 'melt20', name: 'Degelo', desc: 'Faça 20 Derreter numa run.', reward: 'Libera o amuleto Brasa Eterna.', unlocks: 'eternal_ember' },
  { id: 'hemorrhage10k', name: 'Sangria', desc: 'Cause 10.000 de dano com Hemorragia numa run.', reward: 'Libera o amuleto Cálice de Sangue.', unlocks: 'blood_chalice' },
  { id: 'evolve', name: 'Metamorfose', desc: 'Evolua uma habilidade.', reward: 'Libera o amuleto Bainha Extra.', unlocks: 'extra_sheath' },
  { id: 'win', name: 'Conquistador', desc: 'Vença os 3 atos.', reward: 'Libera a classe Ladina (em breve).', unlocks: 'class:rogue' },
  { id: 'endless2', name: 'Sem limite', desc: 'Chegue ao sem fim 2.', reward: 'Libera a classe Berserker (em breve).', unlocks: 'class:berserker' },
];

/** Classes. Só o Cavaleiro tem arte: as outras ficam "em breve" (liberar por desafio já conta). */
export interface ClassDef { id: string; name: string; start: string; affinity: string; playable: boolean; unlock: string }

export const CLASSES: ClassDef[] = [
  { id: 'knight', name: 'Cavaleiro', start: 'Bloqueio e Golpe Poderoso', affinity: 'Escudo: toda habilidade de Escudo também cura 3%', playable: true, unlock: '' },
  { id: 'pyro', name: 'Piromante', start: 'Bola de Fogo', affinity: 'Fogo: Queimadura dura +50%', playable: false, unlock: 'act1' },
  { id: 'rogue', name: 'Ladina', start: 'Facada Venenosa', affinity: 'Veneno: cada acúmulo dá +2% de crítico', playable: false, unlock: 'win' },
  { id: 'berserker', name: 'Berserker', start: 'Fúria', affinity: 'Sangue: ganha dano por vida perdida', playable: false, unlock: 'endless2' },
];

/** Loja de pó: opções de início (ligáveis) e cosméticos. Nada de dano/vida. */
export interface DustItem { id: string; name: string; desc: string; price: number; kind: 'start' | 'chain' | 'chest'; value?: string }

export const DUST_SHOP: DustItem[] = [
  { id: 'opt_reroll', kind: 'start', name: 'Troca grátis', desc: 'A 1ª troca de ofertas de cada loja sai de graça.', price: 40 },
  { id: 'opt_relic', kind: 'start', name: 'Amuleto inicial', desc: 'Começa a run escolhendo 1 de 3 amuletos comuns.', price: 60 },
  { id: 'opt_gem', kind: 'start', name: 'Gema inicial', desc: 'Começa a run com uma gema na bolsa.', price: 40 },
  { id: 'chain_blue', kind: 'chain', value: '#5ab4ff', name: 'Corrente azul', desc: 'Cor da Corrente na barra.', price: 15 },
  { id: 'chain_red', kind: 'chain', value: '#ff5a5a', name: 'Corrente rubra', desc: 'Cor da Corrente na barra.', price: 15 },
  { id: 'chain_green', kind: 'chain', value: '#63c74d', name: 'Corrente esmeralda', desc: 'Cor da Corrente na barra.', price: 15 },
  { id: 'chest_emerald', kind: 'chest', value: '90', name: 'Baús esmeralda', desc: 'Visual dos baús da run.', price: 20 },
  { id: 'chest_sapphire', kind: 'chest', value: '190', name: 'Baús safira', desc: 'Visual dos baús da run.', price: 20 },
  { id: 'chest_amethyst', kind: 'chest', value: '260', name: 'Baús ametista', desc: 'Visual dos baús da run.', price: 20 },
];

/** Cor da Corrente em uso. */
export function chainColor(m: RogueMeta = loadMeta()): string {
  return DUST_SHOP.find((d) => d.id === m.chainColor)?.value ?? '#ffd23f';
}

/** Matiz (graus) do visual dos baús em uso. */
export function chestHue(m: RogueMeta = loadMeta()): number {
  return Number(DUST_SHOP.find((d) => d.id === m.chestTint)?.value ?? 0);
}

/**
 * Selos (dificuldade): vencer com o selo N libera o N+1. São acumulativos
 * (o selo 3 tem as regras dos selos 1, 2 e 3).
 */
export const SEALS: { n: number; name: string; desc: string }[] = [
  { n: 1, name: 'Selo 1', desc: 'Inimigos com +25% de vida.' },
  { n: 2, name: 'Selo 2', desc: 'Começa com 2 corações.' },
  { n: 3, name: 'Selo 3', desc: 'Loja 25% mais cara.' },
  { n: 4, name: 'Selo 4', desc: 'Chefes usam golpes especiais com o dobro da frequência.' },
  { n: 5, name: 'Selo 5', desc: 'Elites nascem com 2 modificadores.' },
  { n: 6, name: 'Selo 6', desc: '−25% de ouro.' },
  { n: 7, name: 'Selo 7', desc: 'Vencer uma luta não cura.' },
  { n: 8, name: 'Selo 8', desc: 'Inimigos com +25% de dano.' },
];

// ── Ações da meta (gravam na hora) ───────────────────────────────────────────

export function buyUnlock(id: string): boolean {
  const m = loadMeta();
  const l = LOCKED.find((x) => x.id === id);
  if (!l || l.challenge || m.unlocked.includes(id) || m.dust < l.price) return false;
  m.dust -= l.price;
  m.unlocked.push(id);
  saveMeta(m);
  return true;
}

export function buyDustItem(id: string): boolean {
  const m = loadMeta();
  const d = DUST_SHOP.find((x) => x.id === id);
  if (!d || m.owned.includes(id) || m.dust < d.price) return false;
  m.dust -= d.price;
  m.owned.push(id);
  if (d.kind === 'start') m.active.push(id);
  if (d.kind === 'chain') m.chainColor = id;
  if (d.kind === 'chest') m.chestTint = id;
  saveMeta(m);
  return true;
}

/** Liga/desliga uma opção de início comprada, ou escolhe um cosmético comprado. */
export function toggleDustItem(id: string): void {
  const m = loadMeta();
  const d = DUST_SHOP.find((x) => x.id === id);
  if (!d || (!m.owned.includes(id) && id !== 'gold' && id !== 'classic')) return;
  if (d.kind === 'start') m.active = m.active.includes(id) ? m.active.filter((x) => x !== id) : [...m.active, id];
  if (d.kind === 'chain') m.chainColor = m.chainColor === id ? 'gold' : id;
  if (d.kind === 'chest') m.chestTint = m.chestTint === id ? 'classic' : id;
  saveMeta(m);
}

/** Conclui um desafio (libera o que ele dá). Devolve o desafio se for a 1ª vez. */
export function completeChallenge(id: string): ChallengeDef | null {
  const m = loadMeta();
  if (m.done.includes(id)) return null;
  const c = CHALLENGES.find((x) => x.id === id);
  if (!c) return null;
  m.done.push(id);
  if (c.unlocks && !c.unlocks.startsWith('class:') && !m.unlocked.includes(c.unlocks)) m.unlocked.push(c.unlocks);
  saveMeta(m);
  return c;
}

/** Marca coisas como vistas no compêndio (em lote). */
export function markSeen(keys: string[]): void {
  if (!keys.length) return;
  const m = loadMeta();
  let changed = false;
  for (const k of keys) if (!m.seen.includes(k)) { m.seen.push(k); changed = true; }
  if (changed) saveMeta(m);
}
