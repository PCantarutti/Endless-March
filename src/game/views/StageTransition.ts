// ─────────────────────────────────────────────────────────────────────────────
// Transição de fase: linhas de velocidade na tela (o herói "corre" até a
// próxima fase) e o letreiro de início — nome do mapa no meio, embaixo a fase
// e o tempo recorde; e a tela de "VOCÊ MORREU". Tudo preso à tela (scrollFactor 0); só visual.
// ─────────────────────────────────────────────────────────────────────────────

import Phaser from 'phaser';

const FONT = '"Press Start 2P", monospace';
const MAX_LINES = 46;

interface Streak { x: number; y: number; len: number; v: number; w: number; a: number }

/** 42.3 → "0:42" ; 125 → "2:05" */
export function fmtTime(s: number): string {
  const t = Math.floor(s);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

export class StageTransition {
  /** intensidade atual 0..1 (a cena usa p/ acelerar o fundo e o passo do herói) */
  dash = 0;
  private target = 0;
  private lines: Streak[] = [];
  private g: Phaser.GameObjects.Graphics;
  private card?: Phaser.GameObjects.Container;
  private death?: Phaser.GameObjects.Container;

  constructor(private scene: Phaser.Scene, private w: number, private h: number) {
    this.g = scene.add.graphics().setScrollFactor(0).setDepth(900);
  }

  /** liga/desliga o "correndo" (a intensidade sobe/desce suave) */
  run(on: boolean): void {
    this.target = on ? 1 : 0;
  }

  update(dt: number): void {
    this.dash += (this.target - this.dash) * Math.min(1, dt * (this.target > this.dash ? 5 : 2.5));
    if (this.dash < 0.01 && this.lines.length === 0) { this.g.clear(); return; }

    const want = Math.round(this.dash * MAX_LINES);
    while (this.lines.length < want) this.lines.push(this.streak(true));
    for (const l of this.lines) l.x -= l.v * dt * (0.4 + this.dash);
    // saiu da tela: renasce na direita (se ainda falta linha) ou some
    this.lines = this.lines.map((l) => (l.x + l.len < 0 && this.lines.length <= want ? this.streak(false) : l))
      .filter((l) => l.x + l.len >= 0);

    this.g.clear();
    for (const l of this.lines) {
      this.g.fillStyle(0xffffff, l.a * this.dash);
      // retângulo inteiro (pixel art): sem linha antialiasada
      this.g.fillRect(Math.round(l.x), Math.round(l.y), Math.round(l.len), l.w);
    }
  }

  private streak(anywhere: boolean): Streak {
    const r = Phaser.Math.Between;
    return {
      x: anywhere ? r(0, this.w) : this.w + r(0, 120),
      // mais linhas perto do chão e do céu; menos no meio (onde está o herói/letreiro)
      y: Math.random() < 0.5 ? r(20, this.h * 0.35) : r(this.h * 0.62, this.h - 10),
      len: r(30, 140),
      v: r(900, 1800),
      w: Math.random() < 0.25 ? 2 : 1,
      a: 0.25 + Math.random() * 0.45,
    };
  }

  /** Letreiro de início de fase: entra pela direita, segura, sai pela esquerda. */
  showCard(title: string, stage: string, best: number | undefined): void {
    this.card?.destroy();
    const { scene, w, h } = this;
    const y = Math.round(h * 0.42);
    const band = scene.add.rectangle(0, 0, w, 64, 0x0d0b14, 0.82).setOrigin(0, 0.5);
    const top = scene.add.rectangle(0, -32, w, 2, 0xe8b04a).setOrigin(0, 0.5);
    const bot = scene.add.rectangle(0, 32, w, 2, 0xe8b04a).setOrigin(0, 0.5);
    const name = scene.add.text(w / 2, -9, title.toUpperCase(), {
      fontFamily: FONT, fontSize: '22px', color: '#ffe9a8', stroke: '#000000', strokeThickness: 4,
    }).setOrigin(0.5);
    const sub = scene.add.text(w / 2, 18, `FASE ${stage}   ·   RECORDE ${best === undefined ? '--:--' : fmtTime(best)}`, {
      fontFamily: FONT, fontSize: '9px', color: '#c9bfe0', stroke: '#000000', strokeThickness: 3,
    }).setOrigin(0.5);
    const card = scene.add.container(w, y, [band, top, bot, name, sub]).setScrollFactor(0).setDepth(950);
    this.card = card;
    // nome chega um pouco depois da faixa (sensação de velocidade)
    name.x += 120;
    scene.tweens.add({ targets: name, x: w / 2, duration: 420, ease: 'Cubic.easeOut' });
    scene.tweens.chain({
      targets: card,
      tweens: [
        { x: 0, duration: 260, ease: 'Cubic.easeOut' },
        { x: -w, duration: 240, ease: 'Cubic.easeIn', delay: 1500 },
      ],
      onComplete: () => { card.destroy(); if (this.card === card) this.card = undefined; },
    });
  }

  /** Tela de "VOCÊ MORREU": escurece, título vermelho cai na tela, some sozinha.
   *  Devolve quanto dura (ms, tempo real) p/ a cena segurar o letreiro da fase. */
  showDeath(stage: string, deaths: number): number {
    this.death?.destroy();
    const { scene, w, h } = this;
    const HOLD = 2000, FADE = 350;
    const shade = scene.add.rectangle(0, 0, w, h, 0x1a0508, 0.68).setOrigin(0);
    // faixas de sangue em cima/embaixo (cinema)
    const barT = scene.add.rectangle(0, 0, w, 34, 0x000000).setOrigin(0);
    const barB = scene.add.rectangle(0, h, w, 34, 0x000000).setOrigin(0, 1);
    const title = scene.add.text(w / 2, h * 0.42, 'VOCÊ MORREU', {
      fontFamily: FONT, fontSize: '30px', color: '#e43b44', stroke: '#000000', strokeThickness: 6,
    }).setOrigin(0.5);
    const sub = scene.add.text(w / 2, h * 0.42 + 34, `FASE ${stage}   ·   MORTE Nº ${deaths}`, {
      fontFamily: FONT, fontSize: '9px', color: '#c9bfe0', stroke: '#000000', strokeThickness: 3,
    }).setOrigin(0.5);
    const hint = scene.add.text(w / 2, h - 17, 'recomeçando a fase...', {
      fontFamily: FONT, fontSize: '8px', color: '#9a8fb0',
    }).setOrigin(0.5);
    const c = scene.add.container(0, 0, [shade, barT, barB, title, sub, hint]).setScrollFactor(0).setDepth(980);
    this.death = c;

    c.alpha = 0;
    scene.tweens.add({ targets: c, alpha: 1, duration: 250 });
    // título cai grande e assenta; barras de cinema entram
    title.setScale(2.4).setAlpha(0);
    scene.tweens.add({ targets: title, scale: 1, alpha: 1, duration: 420, ease: 'Back.easeOut', delay: 120 });
    sub.setAlpha(0);
    scene.tweens.add({ targets: sub, alpha: 1, duration: 300, delay: 520 });
    barT.y = -34; barB.y = h + 34;
    scene.tweens.add({ targets: barT, y: 0, duration: 300, ease: 'Cubic.easeOut' });
    scene.tweens.add({ targets: barB, y: h, duration: 300, ease: 'Cubic.easeOut' });
    scene.tweens.add({ targets: hint, alpha: 0.2, duration: 400, yoyo: true, repeat: -1, delay: 700 });
    scene.time.delayedCall(140, () => scene.cameras.main.shake(260, 0.008));
    scene.tweens.add({
      targets: c, alpha: 0, duration: FADE, delay: HOLD,
      onComplete: () => { c.destroy(); if (this.death === c) this.death = undefined; },
    });
    return HOLD + FADE;
  }

  destroy(): void {
    this.death?.destroy();
    this.card?.destroy();
    this.g.destroy();
  }
}
