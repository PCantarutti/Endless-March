// ─────────────────────────────────────────────────────────────────────────────
// CharacterView: máquina de estados de ANIMAÇÃO na camada de renderização.
// Escuta eventos do core (andar, atacou, tomou dano, morreu) e toca a
// animação certa, com prioridades: death > hit > attack > walk > idle.
//
// A LÓGICA de combate fica no core (ticks); esta view só SE ADAPTA ao tempo
// do ataque (timeScale pela velocidade de ataque), nunca o contrário.
//
// Com placeholder: animações são procidurais (lunge, flash, tombo).
// Com spritesheet real: usa as frames/fps do manifesto; o "hit" sincroniza
// com o hitFrame quando definido.
// ─────────────────────────────────────────────────────────────────────────────

import Phaser from 'phaser';
import { manifest, resolveAnim, type AnimName } from '../../assets/manifest';

export type ViewState = 'idle' | 'walk' | 'attack' | 'hit' | 'death';

const PRIORITY: Record<ViewState, number> = {
  death: 100, hit: 30, attack: 20, walk: 10, idle: 0,
};

interface CharacterOpts {
  facing?: 1 | -1;       // 1 = olha pra direita (herói), -1 = esquerda
  scale?: number;
  /** dano só pisca em vermelho (sem estado 'hit'): usado pelos inimigos */
  hitTintOnly?: boolean;
}

export class CharacterView {
  readonly sprite: Phaser.GameObjects.Sprite;
  /** true quando há spritesheet com animações '<id>:<anim>' registradas */
  private animated: boolean;
  /** velocidade do jogo (1x/2x/4x): as animações reais acompanham */
  animSpeed = 1;
  /** multiplicador só da animação de andar (velocidade de movimento) */
  walkScale = 1;
  private animTs = 1;
  private hpBg: Phaser.GameObjects.Rectangle;
  private hpFill: Phaser.GameObjects.Rectangle;
  private barW0: number;
  private nameTag?: Phaser.GameObjects.Text;

  private state: ViewState = 'idle';
  private stateTime = 0;
  private lockTime = 0;         // tempo mínimo no estado atual (segundos)
  private facing: 1 | -1;
  private baseY: number;
  private worldX = 0;
  private lunge = 0;            // deslocamento horizontal do "golpe pra frente"
  private deathFall = 0;
  private hitFlash = 0;
  private bob = 0;
  /** px abaixo da posição normal (invocação: sobe do chão até 0) */
  private rise = 0;
  private groundY: number;
  private spriteW: number;
  private spriteH: number;
  private scaleVal: number;
  /** escala da textura na tela (scaleVal / res do manifesto) */
  private texScale = 1;
  /** arte desenhada olhando p/ o lado errado (manifesto flipX) */
  private artFlip = false;
  private scene: Phaser.Scene;
  private destroyed = false;
  private impactFired = false;
  private hitTintOnly: boolean;
  private attackCount = 0;
  private hitTimer?: Phaser.Time.TimerEvent;
  private snapCache = new Map<string, { x: number; y: number }>();

  /** Ponto do corpo em fração da altura (0 = pé, 1 = topo), em coords de mundo.
   *  fx: fração da largura para a FRENTE (lado para onde olha). */
  bodyPoint(fy: number, fx = 0): { x: number; y: number } {
    return {
      x: this.sprite.x + this.facing * this.spriteW * this.scaleVal * fx,
      y: this.baseY - this.spriteH * this.scaleVal * fy,
    };
  }

  /** Como bodyPoint, mas grudado no pixel opaco mais próximo do frame atual:
   *  VFX de status (fogo, gelo...) fica na arte, não no ar entre asa e espada. */
  bodyPointOnPixels(fy: number, fx = 0): { x: number; y: number } {
    const p = this.bodyPoint(fy, fx);
    const f = this.sprite.frame;
    const alpha = alphaOf(this.scene, this.sprite.texture.key);
    if (!alpha) return p;
    const s = this.texScale, flip = this.sprite.flipX;
    const ck = `${f.name}|${fy}|${fx}|${flip ? 1 : 0}`;
    let loc = this.snapCache.get(ck);
    if (!loc) {
      // mundo → coords locais do frame (origem 0.5,1); ponto calculado no baseY
      let lx = Math.round((p.x - this.sprite.x) / s + f.width / 2);
      const ly = Math.round((p.y - this.baseY) / s + f.height);
      if (flip) lx = f.width - 1 - lx;
      loc = nearestOpaque(alpha, f, lx, ly) ?? { x: lx, y: ly };
      this.snapCache.set(ck, loc);
    }
    const lx = flip ? f.width - 1 - loc.x : loc.x;
    return {
      x: this.sprite.x + (lx - f.width / 2) * s,
      y: this.sprite.y + (loc.y - f.height) * s,
    };
  }

  /** Altura do corpo na tela (px, já com escala). */
  bodyHeight(): number {
    return this.spriteH * this.scaleVal;
  }

  /** Invocação: o sprite nasce enterrado e sobe até a posição, cortado na linha
   *  do chão (máscara), com brilho roxo que some; barra de vida/nome só no fim. */
  emerge(delayMs: number, riseMs: number): void {
    this.rise = this.sprite.displayHeight + 4;
    const g = this.scene.make.graphics({}, false);
    g.fillStyle(0xffffff).fillRect(-1e5, -1e5, 2e5, this.groundY + 1e5 + 1); // tudo acima do chão
    this.sprite.setMask(g.createGeometryMask());
    this.sprite.setTint(0xc9a2ff);
    this.sprite.y += this.rise; // já no 1º frame (antes do próximo update)
    const bars = [this.hpBg, this.hpFill, this.nameTag].filter(Boolean) as Phaser.GameObjects.Components.Alpha[];
    for (const b of bars) b.setAlpha(0);
    this.scene.tweens.add({
      targets: this, rise: 0, delay: delayMs, duration: riseMs, ease: 'Cubic.easeOut',
      onComplete: () => {
        if (!this.destroyed) this.sprite.clearMask(true);
        g.destroy();
        if (this.destroyed) return;
        this.sprite.clearTint();
        this.scene.tweens.add({ targets: bars, alpha: 1, duration: 200 });
      },
    });
  }

  bodyWidth(): number {
    return this.spriteW * this.scaleVal;
  }

  constructor(
    scene: Phaser.Scene,
    readonly spriteId: string,
    x: number,
    groundY: number,
    opts: CharacterOpts = {},
  ) {
    this.scene = scene;
    this.groundY = groundY;
    this.facing = opts.facing ?? 1;
    this.hitTintOnly = opts.hitTintOnly ?? false;

    const def = manifest.characters[spriteId];
    const tex = scene.textures.exists(spriteId) ? spriteId : 'vfx.dot';
    this.sprite = scene.add.sprite(x, groundY, tex).setOrigin(0.5, 1);
    const src = def?.source;
    this.animated = src?.kind === 'spritesheet' && scene.anims.exists(`${spriteId}:idle`);
    if (this.animated && def) {
      // spritesheet: o frame tem margem p/ golpes; o tamanho do CORPO vem da hitbox
      this.spriteW = def.body?.w ?? def.hitbox.w;
      this.spriteH = def.body?.h ?? def.hitbox.h;
      this.sprite.play(`${spriteId}:idle`);
    } else {
      // tamanho real da textura (o sprite pixel gerado pode diferir da caixa do manifesto)
      this.spriteW = def?.body?.w ?? (this.sprite.width || (src && src.kind === 'placeholder' ? src.w : 24));
      this.spriteH = def?.body?.h ?? (this.sprite.height || (src && src.kind === 'placeholder' ? src.h : 24));
    }
    const s = opts.scale ?? def?.scale ?? 1;
    this.scaleVal = s;
    // textura com res px por unidade de arte (spritesheets reconstruídas): desenha menor
    this.texScale = s / (this.animated ? def?.res ?? 1 : 1);
    this.sprite.setScale(this.texScale);
    this.artFlip = !!def?.flipX;
    this.baseY = groundY - (def?.anchor ? (1 - def.anchor.y) * this.spriteH * s : 0) + (def?.offsetY ?? 0);
    this.sprite.y = this.baseY;
    this.sprite.setDepth(10);

    // barra de HP (barW0 guarda a largura TOTAL — nunca reler a largura atual)
    const barW = Math.max(26, this.spriteW * s);
    this.barW0 = barW;
    this.hpBg = scene.add.rectangle(x, this.baseY - this.spriteH * s - 8, barW, 4, 0x000000, 0.6).setDepth(11);
    this.hpFill = scene.add.rectangle(x - barW / 2, this.baseY - this.spriteH * s - 8, barW, 4, 0x44dd66).setOrigin(0, 0.5).setDepth(12);

  }

  /** Toca a animação da spritesheet (com fallback do manifesto: attack2→attack…). */
  private playAnim(name: ViewState, restart: boolean): { frames: number; fps: number; hitFrame?: number } | null {
    const def = manifest.characters[this.spriteId];
    // quem tem attack2 alterna os dois golpes a cada ataque
    let anim = name as AnimName;
    if (name === 'attack' && def?.animations.attack2) anim = (this.attackCount++ % 2) ? 'attack2' : 'attack';
    const r = resolveAnim(def, anim);
    if (!r?.frame) return null;
    const key = `${this.spriteId}:${r.anim}`;
    if (!this.scene.anims.exists(key)) return null;
    this.sprite.play(key, !restart);
    this.sprite.anims.timeScale = this.animSpeed * this.animTs;
    return { frames: r.frame.frames.length, fps: r.frame.fps, hitFrame: r.frame.hitFrame };
  }

  /** Parou de andar (ex.: inimigo chegou no herói): walk → idle, sem esperar outro estado. */
  stopWalking(): void {
    if (this.state !== 'walk') return;
    this.state = 'idle';
    this.stateTime = 0;
    this.lockTime = 0;
    if (this.animated) this.playAnim('idle', false);
  }

  setNameTag(name: string): void {
    if (this.nameTag) this.nameTag.destroy();
    this.nameTag = this.scene.add.text(this.sprite.x, this.baseY - this.spriteH * 1.6 - 14, name, {
      fontFamily: '"Press Start 2P", monospace', fontSize: '8px', color: '#ffd23f', stroke: '#000', strokeThickness: 2,
    }).setOrigin(0.5, 1).setDepth(12);
  }

  setWorldX(x: number): void {
    this.worldX = x;
  }

  /** Toca um estado de animação respeitando prioridades. */
  play(next: ViewState, opts: { onImpact?: () => void; timeScale?: number } = {}): void {
    if (this.destroyed) return;
    if (this.state === 'death' && next !== 'death') return;

    const prio = PRIORITY[next];
    const curPrio = PRIORITY[this.state];
    if (prio < curPrio && this.stateTime < this.lockTime) return;
    if (next === 'idle' && this.state === 'walk') return; // walk→idle só por chamada explícita de tempo

    // inimigo tomando dano: não troca/reinicia animação, só fica avermelhado um instante
    if (next === 'hit' && this.hitTintOnly) {
      this.sprite.setTint(0xff5050);
      this.hitTimer?.remove();
      this.hitTimer = this.scene.time.delayedCall(140, () => { if (!this.destroyed) this.sprite.clearTint(); });
      return;
    }

    // spritesheet: levar dano no meio do golpe só pisca (não corta o balanço da espada),
    // e dano repetido não reinicia o recuo (veneno/vários inimigos travariam o pose)
    if (this.animated && next === 'hit' && this.stateTime < this.lockTime
        && (this.state === 'attack' || this.state === 'hit')) {
      this.sprite.setTintFill(0xffffff);
      this.scene.time.delayedCall(60, () => { if (!this.destroyed) this.sprite.clearTint(); });
      return;
    }

    this.state = next;
    this.stateTime = 0;
    this.impactFired = false;

    const def = manifest.characters[this.spriteId];
    const resolved = resolveAnim(def as never, next as AnimName);
    const anim = resolved?.frame;
    const ts = Math.max(0.25, opts.timeScale ?? 1); // ataque mais rápido = anim mais rápida

    if (this.animated) {
      this.playAnimated(next, ts, opts.onImpact);
      return;
    }

    switch (next) {
      case 'attack': {
        const dur = 0.28 / ts;
        this.lockTime = dur;
        const impactAt = anim?.hitFrame != null && anim.frames.length > 1
          ? (anim.hitFrame / anim.fps) / ts
          : dur * 0.45;
        this.scene.tweens.add({
          targets: this,
          lunge: this.facing * 14,
          duration: impactAt * 1000,
          yoyo: true,
          ease: 'Quad.easeOut',
          onComplete: () => { this.lunge = 0; },
        });
        this.scene.time.delayedCall(impactAt * 1000, () => {
          if (!this.impactFired && !this.destroyed) {
            this.impactFired = true;
            opts.onImpact?.();
          }
        });
        break;
      }
      case 'hit': {
        this.lockTime = 0.22;
        this.hitFlash = 1;
        this.sprite.setTintFill(0xff5555);
        this.scene.time.delayedCall(110, () => {
          if (!this.destroyed) this.sprite.clearTint();
        });
        break;
      }
      case 'death': {
        // a morte também escala com a velocidade do jogo: em 4x o respawn
        // chega em ~0.4s reais — se a animação demorasse 0.95s, o tween
        // pendente destruiria a view já recriada (herói invisível).
        this.lockTime = 9999;
        this.hpBg.setVisible(false);
        this.hpFill.setVisible(false);
        this.nameTag?.setVisible(false);
        this.scene.tweens.add({
          targets: this,
          deathFall: 90 * this.facing,
          duration: 500 / ts,
          ease: 'Quad.easeIn',
        });
        this.scene.tweens.add({
          targets: this.sprite,
          alpha: 0,
          duration: 700 / ts,
          delay: 250 / ts,
          onComplete: () => this.destroy(),
        });
        break;
      }
      default:
        this.lockTime = 0;
    }
  }

  /** Mesma máquina de estados, mas com os frames desenhados (sem tweens de pose). */
  private playAnimated(next: ViewState, ts: number, onImpact?: () => void): void {
    this.animTs = next === 'attack' ? ts : next === 'walk' ? this.walkScale : 1;
    const speed = this.animSpeed * this.animTs;
    const a = this.playAnim(next, next !== 'idle' && next !== 'walk');
    const dur = a ? a.frames / a.fps / speed : 0.3;   // segundos REAIS (timers/tweens)
    // a trava (lockTime) é comparada com stateTime, que anda em tempo de JOGO
    // (dt já multiplicado pela velocidade): não dividir por animSpeed de novo
    const lockGame = a ? a.frames / a.fps / this.animTs : 0.3;
    switch (next) {
      case 'attack': {
        this.lockTime = lockGame;
        const impactAt = a?.hitFrame != null ? a.hitFrame / a.fps / speed : dur * 0.5;
        this.scene.time.delayedCall(impactAt * 1000, () => {
          if (!this.impactFired && !this.destroyed) { this.impactFired = true; onImpact?.(); }
        });
        break;
      }
      case 'hit': {
        this.lockTime = lockGame;
        this.sprite.setTintFill(0xffffff);
        this.scene.time.delayedCall(70, () => { if (!this.destroyed) this.sprite.clearTint(); });
        break;
      }
      case 'death': {
        this.lockTime = 9999;
        this.hpBg.setVisible(false);
        this.hpFill.setVisible(false);
        this.nameTag?.setVisible(false);
        // mesma regra do placeholder: tudo escala com a velocidade (ver nota no case 'death' abaixo)
        this.scene.tweens.add({
          targets: this.sprite, alpha: 0, duration: 450 / speed, delay: dur * 1000 + 250 / speed,
          onComplete: () => this.destroy(),
        });
        break;
      }
      default:
        this.lockTime = 0;
    }
  }

  setHp(cur: number, max: number): void {
    if (this.destroyed) return;
    const ratio = Math.max(0, Math.min(1, cur / max));
    this.hpFill.width = this.barW0 * ratio;
    this.hpFill.fillColor = ratio > 0.5 ? 0x44dd66 : ratio > 0.25 ? 0xddcc44 : 0xdd4444;
  }

  /** Atualização por frame: posiciona e anima o placeholder. */
  update(dt: number): void {
    if (this.destroyed) return;
    this.stateTime += dt;

    // walk: bob vertical; idle: respiração sutil
    if (this.state === 'walk') {
      this.bob += dt * 14;
    } else if (this.state === 'idle') {
      this.bob += dt * 3;
    }

    // A posição lógica do core é a "frente" do personagem: recua meia largura
    // (para trás de onde olha). Assim a distância de combate vira espaço entre
    // as bordas, não entre os centros — sprites grandes não se sobrepõem.
    const back = -this.facing * (this.spriteW * this.scaleVal) / 2;
    const px = this.worldX + back + this.lunge;
    const py = this.animated ? this.baseY : this.baseY - Math.abs(Math.sin(this.bob)) * (this.state === 'walk' ? 3 : 0.8);
    if (this.state === 'walk') this.animTs = this.walkScale;
    if (this.animated) this.sprite.anims.timeScale = this.animSpeed * this.animTs;

    this.sprite.x = px;
    this.sprite.y = py + this.rise;
    this.sprite.setRotation(this.deathFall * (Math.PI / 180) * (this.state === 'death' ? 1 : 0));
    if (this.state === 'death') {
      this.sprite.x = px;
      this.sprite.y = py + Math.abs(this.deathFall) * 0.2;
    }
    this.sprite.setFlipX((this.facing < 0) !== this.artFlip);

    // hit flash decair
    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt * 6);
    }

    // barra de HP segue (altura já com scale do sprite)
    const half = this.hpBg.width / 2;
    this.hpBg.x = px;
    this.hpBg.y = this.baseY - this.spriteH * this.scaleVal - 10;
    this.hpFill.x = px - half;
    this.hpFill.y = this.hpBg.y;
    if (this.nameTag) {
      this.nameTag.x = px;
      this.nameTag.y = this.hpBg.y - 6;
    }
  }

  isDead(): boolean {
    return this.state === 'death';
  }

  isDestroyed(): boolean {
    return this.destroyed;
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.sprite.destroy();
    this.hpBg.destroy();
    this.hpFill.destroy();
    this.nameTag?.destroy();
  }
}
// ── alpha das texturas (para grudar VFX nos pixels da arte) ──────────────────

interface AlphaMap { w: number; data: Uint8ClampedArray }
const alphaMaps = new Map<string, AlphaMap | null>();

/** Lê o alpha da textura inteira uma vez (canvas) e guarda. */
function alphaOf(scene: Phaser.Scene, key: string): AlphaMap | null {
  if (alphaMaps.has(key)) return alphaMaps.get(key)!;
  let map: AlphaMap | null = null;
  const img = scene.textures.get(key).getSourceImage() as CanvasImageSource & { width: number; height: number };
  if (img && img.width && img.height) {
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      ctx.drawImage(img, 0, 0);
      const rgba = ctx.getImageData(0, 0, c.width, c.height).data;
      const data = new Uint8ClampedArray(c.width * c.height);
      for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4 + 3];
      map = { w: c.width, data };
    }
  }
  alphaMaps.set(key, map);
  return map;
}

/** Pixel opaco mais próximo de (lx, ly) dentro do frame, em coords do frame.
 *  ponytail: busca em anéis quadrados O(r²); resultado fica em cache por frame. */
function nearestOpaque(a: AlphaMap, f: Phaser.Textures.Frame, lx: number, ly: number): { x: number; y: number } | null {
  const W = f.width, H = f.height;
  const op = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && a.data[(f.cutY + y) * a.w + f.cutX + x] > 160;
  const maxR = Math.max(W, H);
  for (let r = 0; r <= maxR; r++) {
    let best: { x: number; y: number } | null = null, bd = Infinity;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (!op(lx + dx, ly + dy)) continue;
        const d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = { x: lx + dx, y: ly + dy }; }
      }
    }
    if (best) return best;
  }
  return null;
}
