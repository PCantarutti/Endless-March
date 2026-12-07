// ─────────────────────────────────────────────────────────────────────────────
// RNG determinística (sfc32) com seed de string ou número.
// Zero dependência de DOM. fork() cria sub-streams estáveis:
// o mesmo salt sempre gera a mesma sequência, independentemente de
// quantos outros rolls aconteceram antes.
// ─────────────────────────────────────────────────────────────────────────────

function hashStringToUint32(str: string): number {
  // xfnv1a
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** splitmix32: usado só pra "espalhar" a semente nos 4 estados iniciais. */
function splitmix(seed: number): number {
  seed = (seed + 0x9e3779b9) | 0;
  let t = seed ^ (seed >>> 16);
  t = Math.imul(t, 0x21f0aaad);
  t = t ^ (t >>> 15);
  t = Math.imul(t, 0x735a2d97);
  return (t ^ (t >>> 15)) >>> 0;
}

export class Rng {
  private a: number;
  private b: number;
  private c: number;
  private d: number;

  constructor(seed: number | string) {
    const base = typeof seed === 'number' ? seed >>> 0 : hashStringToUint32(seed);
    this.a = splitmix(base);
    this.b = splitmix(this.a ^ 0x9e3779b9);
    this.c = splitmix(this.b ^ 0x85ebca6b);
    this.d = splitmix(this.c ^ 0xc2b2ae35);
    // aquecimento: descarta alguns valores iniciais
    for (let i = 0; i < 12; i++) this.next();
  }

  /** sfc32 step. Retorna [0,1). */
  next(): number {
    this.a = (this.a + 1) | 0;
    this.b = (this.b + 0x6d2b79f5) | 0;
    this.c = (this.c + 0x1f123bb5) | 0;
    this.d = (this.d + 0x3b3191d7) | 0;
    let t = (this.a + this.d) | 0;
    this.d = (this.d + 1) | 0;
    t = (t + this.b) | 0;
    this.a = (t >>> 0) === 0 ? this.a + 1 : this.a;
    return (((t >>> 0) ^ this.b) >>> 0) / 4294967296;
  }

  /** Inteiro em [min, max], inclusivo. */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  /** Float em [min, max). */
  float(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** true com probabilidade p. */
  chance(p: number): boolean {
    return this.next() < p;
  }

  /** Elemento aleatório de um array (array não vazio). */
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }

  /**
   * Escolhe um item por peso. weights[i] é o peso do índice i.
   * Determinístico: mesmo rng + mesmos pesos → mesmo resultado.
   */
  weighted<T>(items: readonly T[], weights: readonly number[]): T {
    let total = 0;
    for (const w of weights) total += w;
    let roll = this.next() * total;
    for (let i = 0; i < items.length; i++) {
      roll -= weights[i];
      if (roll < 0) return items[i];
    }
    return items[items.length - 1];
  }

  /** Embaralha (Fisher-Yates) uma cópia do array, de forma determinística. */
  shuffle<T>(arr: readonly T[]): T[] {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  /**
   * Sub-stream estável: fork('loot') sempre gera a mesma sequência,
   * mesmo que o estado global do rng tenha progredido de outra forma.
   */
  fork(salt: string): Rng {
    return new Rng(`${this.a.toString(36)}:${this.b.toString(36)}:${salt}`);
  }

  /** Estado atual (pra serializar no save). */
  snapshot(): [number, number, number, number] {
    return [this.a, this.b, this.c, this.d];
  }

  static restore(seed: number | string, snap: [number, number, number, number]): Rng {
    const rng = new Rng(seed);
    [rng.a, rng.b, rng.c, rng.d] = snap;
    return rng;
  }
}