// ─────────────────────────────────────────────────────────────────────────────
// Dev: usa as habilidades sozinho, de forma "inteligente" (o ataque básico já é
// automático). Prioridades, a cada tick:
//  1. vida baixa e há cura pronta → cura (mesmo quebrando a Corrente)
//  2. alguma habilidade continua a Corrente (custo exatamente +1) → usa;
//     senão, com 2+ inimigos perto, golpe em área
//  3. sem Corrente: começa a sequência crescente mais longa que a energia paga
//     (1→2→3→4), só quando der pra pagar a sequência inteira
//  4. energia quase cheia → começa pela base da melhor sequência (não desperdiça regen)
// ─────────────────────────────────────────────────────────────────────────────

import { SKILLS } from './content';
import type { RogueSession } from './session';

const LOW_HP = 0.4;

export function autoCast(s: RogueSession): void {
  if (s.frozen() || s.core.world.phase !== 'fighting') return;
  const slots = s.run.skills.map((_, i) => ({ i, st: s.slot(i)! })).filter((x) => x.st);
  const ready = slots.filter((x) => x.st.ready);
  if (!ready.length) return;

  // 1. cura
  const hp = s.core.state.hero.hp / s.core.getStats().maxHp;
  if (hp < LOW_HP) {
    const heal = ready.find((x) => SKILLS[x.st.id].kind === 'heal');
    if (heal && s.cast(heal.i, true)) return;
  }

  // 2. continua a Corrente
  const next = ready.find((x) => x.st.next);
  if (next && s.cast(next.i, true)) return;

  // 2b. vários inimigos perto: golpe em área/vários alvos (se não quebra uma Corrente boa)
  const near = s.core.world.enemies.filter((e) => e.hp > 0 && Math.abs(e.x - s.core.world.heroX) <= 90).length;
  if (near >= 2 && s.chain.len < 2) {
    const area = ready.filter((x) => ['aoe', 'multi'].includes(SKILLS[x.st.id].kind)).sort((a, b) => b.st.cost - a.st.cost)[0];
    if (area && s.cast(area.i, true)) return;
  }

  // 3. começa a melhor sequência que a energia paga inteira
  const byCost = new Map<number, number>();
  for (const x of slots) {
    if (x.st.cd > 0.5 || x.st.wild) continue; // só o que fica pronto logo
    if (!byCost.has(x.st.cost)) byCost.set(x.st.cost, x.i);
  }
  let best: { start: number; len: number; cost: number } | null = null;
  for (const start of byCost.keys()) {
    let len = 0, cost = 0;
    for (let c = start; byCost.has(c); c++) { len++; cost += c; }
    if (!best || len > best.len || (len === best.len && cost < best.cost)) best = { start, len, cost };
  }
  // conta a energia que regenera enquanto a sequência anda (~1 s entre golpes)
  if (best && best.len > 1 && s.energy + (best.len - 1) >= best.cost) {
    const first = ready.find((x) => x.i === byCost.get(best!.start));
    if (first && s.cast(first.i, true)) return;
  }

  // 4. energia quase cheia: não deixa a regeneração ir pro lixo — começa pela
  //    base da melhor sequência (abre Corrente), senão a mais barata pronta
  if (s.energy >= s.energyMax() - 1) {
    const base = best ? ready.find((x) => x.i === byCost.get(best!.start)) : undefined;
    const cheap = [...ready].sort((a, b) => a.st.cost - b.st.cost)[0];
    const pick = base ?? cheap;
    if (pick) s.cast(pick.i, true);
  }
}
