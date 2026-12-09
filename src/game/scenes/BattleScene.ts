// ─────────────────────────────────────────────────────────────────────────────
// BattleScene: única cena do jogo. Espelha o GameState do core:
// lê posição/vida/fases, toca animações via CharacterView, dispara VFX e
// números de dano. NUNCA altera o estado do jogo (só lê eventos/estado).
// ─────────────────────────────────────────────────────────────────────────────

import Phaser from 'phaser';
import type { GameCore } from '../../core/GameCore';
import type { CoreEvent, DamageKind } from '../../core/events';
import type { BossSpecial } from '../../core/types';
import { enemyById, type EnemyDef } from '../../data/enemies';
import { CharacterView } from '../views/CharacterView';
import { ParallaxView } from '../views/ParallaxView';
import { Vfx } from '../views/Vfx';
import { projectileArt } from '../vfxArt';
import { StatusAuras } from '../views/StatusAuras';
import { StageTransition, fmtTime } from '../views/StageTransition';
import { stageBiomeName, stageLabel } from '../../core/stageGen';
import { floatText } from '../views/FloatingText';
import { preloadManifest, createPlaceholders } from '../AssetLoader';
import { eliteScale, manifest } from '../../assets/manifest';
import { gameRef } from '../gameRef';
import { playSfx } from '../../ui/audio';
import { BALANCE } from '../../config/balance';
import { telemetry } from '../telemetry';

const GROUND_Y = 300;

/** Golpes especiais de chefão. O ataque NORMAL também manda abilityId
 *  ('stun', 'chill', 'poison'…); só estes viram especial na tela. Antes
 *  qualquer abilityId de chefão contava como especial: o ataque de longe do
 *  Lich ('stun') não soltava projétil e o golpe do Titã ('chill') não tinha faísca.
 *  Record força listar todo BossSpecial novo aqui. */
const BOSS_SPECIAL: Record<BossSpecial, true> = {
  slam: true, quake: true, summon: true, drain: true, plague: true, inferno: true,
  frostNova: true, enrage: true, iceRain: true, meteor: true, acidRain: true, lightning: true,
};

export class BattleScene extends Phaser.Scene {
  private core!: GameCore;
  private heroView!: CharacterView;
  private enemyViews = new Map<number, CharacterView>();
  private enemyLastX = new Map<number, number>();
  /** uid → definição do inimigo (tipo de ataque p/ VFX de projétil/aoe) */
  private enemyDefs = new Map<number, EnemyDef>();
  private parallax!: ParallaxView;
  private vfx!: Vfx;
  private auras!: StatusAuras;
  private transition!: StageTransition;
  /** deslocamento extra do fundo enquanto o herói "corre" entre fases */
  private dashScroll = 0;
  /** fim de fase: herói sai correndo pela direita (só na tela; o core não anda) */
  private exiting = false;
  /** deslocamento do sprite do herói: >0 saindo pela direita, <0 entrando pela esquerda */
  private heroRun = 0;
  private heroRunV = 0;
  /** fim da tela de morte (scene time, ms): o letreiro da fase espera ela sumir */
  private deathUntil = 0;
  /** efeitos já MOSTRADOS por alvo ('hero', 'e12'): a aura só nasce quando o
   *  status.applied passa pela tela (no impacto do golpe, não antes) */
  private revealed = new Map<string, Set<string>>();
  private currentBiome = '';
  private camX = 0;
  private lastHeroX = 0;
  /** herói morreu e a view será recriada no próximo stage.started.
   *  (Não dá pra confiar em isDestroyed() no momento do respawn: a animação
   *  de morte é um tween que pode completar DEPOIS do respawn em 2x/4x.) */
  private heroPendingRespawn = false;
  /** hitstop: congela o frame por alguns ms no impacto (sensação de peso) */
  private hitstop = 0;
  private lastHitstopAt = 0;

  constructor() {
    super('battle');
  }

  init(data?: { core?: GameCore }): void {
    this.core = data?.core ?? gameRef.core!;
  }

  preload(): void {
    preloadManifest(this);
  }

  create(): void {
    createPlaceholders(this);
    // largura real do corpo na tela (escala/ajustes do sprite): lacaio invocado nasce atrás dele
    const fallback = this.core.bodyWidth;
    this.core.bodyWidth = (e) => this.enemyViews.get(e.uid)?.bodyWidth() ?? fallback(e);
    // mesma conta da CharacterView: spritesheet → corpo/hitbox; arte estática → largura da textura
    this.core.typeWidth = (typeId) => {
      const id = enemyById(typeId).spriteId;
      const ch = manifest.characters[id];
      const anim = ch?.source.kind === 'spritesheet';
      const w = ch?.body?.w ?? (anim ? ch.hitbox.w : this.textures.getFrame(id)?.width ?? enemyById(typeId).size.w);
      return w * (ch?.scale ?? 1);
    };
    this.vfx = new Vfx(this);
    this.auras = new StatusAuras(this, this.vfx);
    this.transition = new StageTransition(this, this.scale.width, this.scale.height);
    this.buildParallax(this.core.getStageDef().biomeId);

    this.heroView = new CharacterView(this, 'hero.knight', 0, GROUND_Y, { facing: 1, hitTintOnly: true });
    this.cameras.main.setBounds(-1000, -400, 100000, 1000); // lab: herói no x=0 com câmera centrada

    this.events.on('shutdown', () => { this.vfx.destroy(); this.transition.destroy(); });
  }

  private spawnEnemyView(enemy: { uid: number; typeId: string; x: number; isBoss: boolean; isElite: boolean }): void {
    const def = enemyById(enemy.typeId);
    // mini-chefe: 30% maior que a escala do manifesto (1.3 fixo encolhia os monstros de escala 2) e com nome
    const view = new CharacterView(this, def.spriteId, enemy.x, GROUND_Y,
      { facing: -1, hitTintOnly: true, scale: enemy.isElite ? eliteScale(def.spriteId) : undefined });
    if (enemy.isBoss || enemy.isElite) view.setNameTag(def.name);
    this.enemyViews.set(enemy.uid, view);
    this.enemyDefs.set(enemy.uid, def);
  }

  private buildParallax(biomeId: string): void {
    if (biomeId === this.currentBiome) return;
    this.currentBiome = biomeId;
    this.parallax?.destroy();
    this.parallax = new ParallaxView(this, biomeId, this.scale.width, this.scale.height, GROUND_Y);
  }

  update(_time: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.1);
    const speed = this.core.state.settings.speed;

    // hitstop: pausa curta no impacto (só real, nunca altera a simulação)
    if (this.hitstop > 0) {
      this.hitstop -= dt;
      return;
    }

    telemetry.enterStage(this.core.state.progress.stage);
    telemetry.tick(dt * speed);

    // 1. avança a simulação (velocidade 1x/2x/4x)
    //    tela de morte ainda visível: segura a simulação no último instante do
    //    respawn (em 2x/4x a pausa do core acabava antes da tela)
    const w0 = this.core.world;
    const holdRespawn = w0.phase === 'respawning' && w0.phaseTimer <= dt * speed && this.time.now < this.deathUntil;
    const events = holdRespawn ? [] : this.core.tick(dt * speed);
    this.handleEvents(events);

    // 2. espelha o estado nas views
    const world = this.core.world;
    const heroMoved = Math.abs(world.heroX - this.lastHeroX) > 0.01;
    this.lastHeroX = world.heroX;
    if (this.exiting) {
      this.heroRunV += 1900 * dt * speed; // acelera até sumir da tela
      this.heroRun = Math.min(this.heroRun + this.heroRunV * dt * speed, this.scale.width);
    } else if (this.heroRun < 0) {
      this.heroRun *= Math.exp(-4 * dt * speed); // chega pela esquerda freando
      if (this.heroRun > -0.5) this.heroRun = 0;
    }
    this.heroView.setWorldX(world.heroX + this.heroRun);
    this.heroView.animSpeed = speed;
    // pernas aceleram com a velocidade de movimento, mas menos que o deslocamento
    // (raiz: +300% de movimento = 4x mais rápido, passos só 2x)
    this.heroView.walkScale = Math.sqrt(this.core.getStats().moveSpeed / BALANCE.hero.walkAnimSpeed);
    this.heroView.update(dt * speed);
    this.heroView.setHp(this.core.state.hero.hp, this.core.getStats().maxHp);

    // estado do herói
    if (this.core.state.hero.hp <= 0 || world.phase === 'respawning') {
      // morte já tratada no evento unit.died
    } else if (world.phase === 'fighting') {
      // na luta o herói também anda até o próximo inimigo fora do alcance
      if (heroMoved) this.heroView.play('walk'); else this.heroView.stopWalking();
    } else if (world.phase === 'walking') {
      // campo de treino: fase 'walking' com o herói parado → idle
      if (heroMoved) this.heroView.play('walk'); else this.heroView.stopWalking();
    } else if (this.exiting || this.heroRun < -1) {
      // correndo entre fases: passo acelerado
      this.heroView.play('walk');
      this.heroView.animSpeed = speed * 2.5;
    } else {
      this.heroView.play('idle');
    }

    // inimigos
    const alive = new Set(world.enemies.map((e) => e.uid));
    // inimigos parados no mesmo ponto (fila corpo a corpo) ficam empilhados:
    // só na tela, cada um da fila recua um pouco atrás do anterior
    const queueOffset = new Map<number, number>();
    const byDist = [...world.enemies].sort((a, b) => Math.abs(a.x - world.heroX) - Math.abs(b.x - world.heroX));
    let prevX = Infinity;
    let stack = 0;
    for (const e of byDist) {
      stack = Math.abs(e.x - prevX) < 12 ? stack + 1 : 0;
      prevX = e.x;
      queueOffset.set(e.uid, stack * 22 * Math.sign(e.x - world.heroX || 1));
    }
    // o core andou sem a cena (aba oculta: loop de background em main.ts) e os
    // eventos se perderam: views/fundo se reconciliam com o estado do mundo
    this.buildParallax(this.core.getStageDef().biomeId);
    if (this.exiting && world.phase !== 'stage_pause') { this.exiting = false; this.heroRun = 0; }
    for (const e of world.enemies) if (!this.enemyViews.has(e.uid)) this.spawnEnemyView(e);
    for (const [uid, view] of this.enemyViews) {
      if (!alive.has(uid) && !view.isDead()) {
        view.destroy();
        this.enemyViews.delete(uid);
        this.enemyLastX.delete(uid);
        this.enemyDefs.delete(uid);
        continue;
      }
      const enemy = world.enemies.find((e) => e.uid === uid);
      if (enemy) {
        // anda enquanto o core move o inimigo; parado (luta/fila) → idle
        const lastX = this.enemyLastX.get(uid);
        if (lastX !== undefined && !view.isDead()) {
          if (Math.abs(enemy.x - lastX) > 0.01) view.play('walk');
          else view.stopWalking();
        }
        this.enemyLastX.set(uid, enemy.x);
        view.setWorldX(enemy.x + (queueOffset.get(uid) ?? 0));
        view.update(dt * speed);
        view.setHp(enemy.hp, enemy.maxHp);
      } else {
        view.update(dt * speed);
        if (view.isDead()) {
          this.enemyViews.delete(uid);
          this.enemyLastX.delete(uid);
        }
      }
    }

    // status persistentes: VFX presos no corpo enquanto o efeito durar
    const aliveKeys = new Set<string>(['hero']);
    this.auras.sync('hero', this.heroPendingRespawn ? undefined : this.heroView,
      this.shownEffects('hero', this.core.heroEffects().map((s) => s.type)));
    for (const e of world.enemies) {
      const key = `e${e.uid}`;
      aliveKeys.add(key);
      this.auras.sync(key, this.enemyViews.get(e.uid), this.shownEffects(key, e.effects.map((s) => s.type)));
    }
    this.auras.prune(aliveKeys);

    // câmera: herói a 1/3 da tela (lab: no meio, livre do painel dev)
    const targetCam = world.heroX - this.scale.width * (this.core.inLab() ? 0.55 : 0.35);
    this.camX += (targetCam - this.camX) * Math.min(1, dt * 6);
    this.cameras.main.scrollX = this.camX;
    this.transition.update(dt);
    // saindo: o fundo fica parado e o herói atravessa a tela; chegando: o fundo corre
    if (!this.exiting) this.dashScroll += this.transition.dash * 700 * dt;
    this.parallax.update(this.camX + this.dashScroll);
  }

  /** Efeitos ativos que já foram mostrados (status.applied) — e esquece os que acabaram. */
  private shownEffects(key: string, active: string[]): string[] {
    const set = this.revealed.get(key);
    if (!set) return [];
    for (const t of set) if (!active.includes(t)) set.delete(t);
    return active.filter((t) => set.has(t));
  }

  /** VFX do golpe especial de chefão, no quadro de impacto do golpe.
   *  Devolve em quantos ms o dano deve aparecer (chuvas/meteoro caem antes). */
  private playSpecial(kind: string, boss: CharacterView): number {
    const hero = this.heroView;
    const hx = hero.sprite.x, chest = hero.bodyPoint(0.55), head = hero.bodyPoint(1.2);
    const cam = this.cameras.main;
    // golpes em ÁREA cobrem o campo todo: da borda esquerda (atrás do herói — lá
    // vão ficar os outros personagens do jogador) até o chefão
    const L = cam.scrollX + 6, R = cam.scrollX + this.scale.width - 6;
    const bx = boss.sprite.x, field = Math.max(bx, hx + 120);
    const G = GROUND_Y;
    playSfx(`sfx.sp.${kind}`); // som próprio de cada especial (receitas em ui/audio.ts)
    switch (kind) {
      case 'slam': {
        // martelada única: clarão, cratera, ondas de poeira para os dois lados, pedras voando
        cam.flash(70, 255, 240, 210);
        this.vfx.backdrop(0x2a1a0a, 0.35, 450);
        this.vfx.impact(chest.x, chest.y, 'crit', 3);
        this.vfx.impact(hx, G - 10, 'stone', 3.5);
        this.vfx.fx('wave', 'stone', hx, G - 6, { scale: 5.5, fps: 12 });
        this.vfx.sweep('wave', 'stone', hx, hx - 160, G, 380, 2.5);
        this.vfx.sweep('wave', 'stone', hx, hx + 160, G, 380, 2.5);
        for (let i = 0; i < 5; i++) this.vfx.fx('rubble', 'stone', hx + (i - 2) * 22, G - 24 - (i % 2) * 8, { fps: 10, scale: 2.2, delay: i * 40 });
        this.vfx.crack(hx - 90, hx + 90, G, 0xffa040, 120, 500);
        this.vfx.ring(hx, G - 10, 0xffe0a0, 14);
        cam.shake(260, 0.014);
        return 0;
      }
      case 'quake': {
        // o chão se abre do chefão até a borda de trás: rachadura com brilho de lava,
        // pedras explodindo pelo caminho, poeira caindo do alto e tremor longo
        this.vfx.backdrop(0x3a2410, 0.4, 1000);
        this.vfx.crack(bx, L, G, 0xff7a20, 420, 600);
        this.vfx.along('wave', 'stone', bx, L, G - 6, 70, 30, { scale: 3, fps: 12 });
        this.vfx.along('rubble', 'stone', bx, L, G - 26, 55, 25, { scale: 2.2, fps: 10 });
        this.time.delayedCall(120, () => this.vfx.motes(L, R, 40, 0xb89a6a, 30, false));
        cam.shake(750, 0.01);
        return 330;
      }
      case 'summon':
        // círculos saem embaixo de cada lacaio quando ele nasce (enemy.spawned); aqui o chefão canaliza
        this.vfx.backdrop(0x1c0a33, 0.4, 900);
        this.vfx.play('vfx.levelup', bx, G - 20);
        this.vfx.ring(bx, G - boss.bodyHeight() / 2, 0xb98cff, 16);
        this.vfx.motes(bx - boss.bodyWidth() / 2, bx + boss.bodyWidth() / 2, G, 0xb98cff, 14, true);
        return 0;
      case 'drain': {
        // a vida sai do herói em fios de sangue que fazem arco até o chefão, que pulsa vermelho
        this.vfx.backdrop(0x2a0008, 0.4, 900);
        this.vfx.impact(chest.x, chest.y, 'blood', 2);
        const to = boss.bodyPoint(0.55);
        for (let i = 0; i < 8; i++) {
          this.time.delayedCall(i * 70, () => this.vfx.projectile(chest.x, chest.y - 10 + (i % 4) * 6, to.x, to.y, 'bleed'));
        }
        this.time.delayedCall(560, () => {
          this.vfx.ring(bx, to.y, 0xe43b44, 12);
          this.vfx.motes(bx - 20, bx + 20, to.y + 20, 0xff4060, 12, true);
        });
        return 0;
      }
      case 'plague': {
        // golpe num personagem só: nuvem de praga na cabeça do alvo, bolhas subindo
        // do corpo dele e impacto de veneno (área é a Chuva Ácida)
        this.vfx.backdrop(0x0c2a0a, 0.3, 900);
        this.vfx.fx('cloud', 'poison', head.x, head.y, { scale: 3, fps: 4, repeat: 3 });
        const hw = hero.bodyWidth() / 2;
        this.vfx.motes(hx - hw, hx + hw, G - 4, 0x7ed957, 14, true);
        this.vfx.impact(chest.x, chest.y, 'poison', 1.8);
        return 150;
      }
      case 'inferno': {
        // céu em brasa, bolas de fogo pelo campo inteiro, chamas acendendo onde caem
        this.vfx.backdrop(0x3a0c00, 0.45, 1100);
        this.vfx.rain('fire', 'fire', L, field, G, 18, 650, {
          height: 300, duration: 300, scale: 1.3,
          onLand: (x) => this.vfx.fx('burn', 'fire', x, G - 10, { scale: 1.3, fps: 12, repeat: 2 }),
        });
        this.vfx.fall('fire', 'fire', hx, chest.y, { delay: 0, height: 280, duration: 300, scale: 1.6 });
        this.time.delayedCall(300, () => cam.shake(400, 0.006));
        return 300;
      }
      case 'iceRain':
        // céu gelado, estilhaços pelo campo todo, gelo estourando no chão
        this.vfx.backdrop(0x06203a, 0.45, 1100);
        this.vfx.rain('ice', 'ice', L, field, G, 18, 650, {
          height: 300, duration: 280, scale: 1.2,
          onLand: (x) => this.vfx.impact(x, G - 6, 'ice', 1.2),
        });
        this.vfx.fall('ice', 'ice', hx, chest.y, { delay: 0, height: 280, duration: 300, scale: 1.5 });
        this.vfx.motes(L, R, 30, 0xdcf0ff, 30, false);
        return 300;
      case 'acidRain':
        // nuvem ácida baixa atravessando a tela, gotas por toda parte, poças borbulhando
        this.vfx.backdrop(0x0e2410, 0.45, 1200);
        this.vfx.along('cloud', 'poison', L, field, head.y - 50, 70, 15, { scale: 3, fps: 4, repeat: 4 });
        this.vfx.rain('orb', 'poison', L, field, G, 22, 700, {
          height: 120, duration: 200,
          onLand: (x) => this.vfx.fx('poison', 'poison', x, G - 8, { fps: 8, repeat: 1 }),
        });
        this.vfx.fall('orb', 'poison', hx, chest.y, { delay: 0, height: 120, duration: 300 });
        return 300;
      case 'frostNova': {
        // explosão de gelo: clarão azul, anel gigante varrendo o chão do chefão até
        // a borda de trás, estilhaços em volta do herói e flocos caindo na tela toda
        cam.flash(110, 200, 235, 255);
        this.vfx.backdrop(0x0a2a4a, 0.45, 900);
        this.vfx.sweep('wave', 'ice', bx, L, G, 420, 4);
        this.vfx.along('chill', 'ice', bx, L, G - 18, 70, 25, { fps: 8, repeat: 1 });
        this.vfx.burstOut('ice', 'ice', chest.x, chest.y, 12, 120);
        this.vfx.impact(chest.x, chest.y, 'ice', 2.5);
        this.vfx.motes(L, R, 20, 0xffffff, 40, false);
        cam.shake(200, 0.007);
        return 0;
      }
      case 'meteor': {
        // céu escurece vermelho, chuva de meteoros menores pelo campo e o grande no herói:
        // clarão, explosão, ondas para os dois lados, rachadura e tremor forte
        this.vfx.backdrop(0x2a0600, 0.55, 1300);
        this.vfx.rain('fire', 'fire', L, field, G, 6, 300, {
          height: 360, duration: 380, scale: 1.6,
          onLand: (x) => { this.vfx.blast(x, G - 20); this.vfx.fx('rubble', 'stone', x, G - 20, { fps: 10, scale: 1.6 }); },
        });
        this.vfx.fall('fire', 'fire', chest.x, G - 20, {
          scale: 3.5, height: 380, duration: 420,
          onHit: () => {
            cam.flash(120, 255, 200, 120);
            this.vfx.blast(hx, G - 30);
            this.vfx.fx('wave', 'aoe', hx, G - 6, { scale: 5, fps: 14 });
            this.vfx.sweep('wave', 'aoe', hx, L, G, 360, 3);
            this.vfx.sweep('wave', 'aoe', hx, hx + 220, G, 360, 3);
            this.vfx.crack(hx - 120, hx + 120, G, 0xff5a10, 100, 700);
            for (let i = 0; i < 4; i++) this.vfx.fx('rubble', 'stone', hx + (i - 1.5) * 26, G - 24, { fps: 10, scale: 2.2, delay: i * 50 });
            cam.shake(380, 0.016);
          },
        });
        return 420;
      }
      case 'lightning': {
        // tempestade: tela escura, raios caindo pelo campo todo e o maior no herói
        this.vfx.backdrop(0x05051a, 0.6, 900);
        const n = 5;
        const top = cam.scrollY - 4; // raio nasce acima da borda de cima da tela
        for (let i = 0; i < n; i++) {
          const x = L + (field - L) * ((i + Math.random()) / n);
          this.time.delayedCall(60 + i * 90, () => {
            this.vfx.lightning(x, top, G, 0.8);
            this.vfx.impact(x, G - 6, 'storm', 1.5);
          });
        }
        this.vfx.lightning(hx, top, G, 1.3);
        this.vfx.impact(chest.x, chest.y, 'storm', 2.5);
        cam.flash(140, 210, 230, 255);
        this.time.delayedCall(250, () => cam.flash(80, 210, 230, 255));
        cam.shake(260, 0.008);
        return 0;
      }
      case 'enrage':
        this.enrageFx(boss);
        return 0;
      default:
        this.vfx.impact(chest.x, chest.y, 'crit', 1.5);
        return 0;
    }
  }

  /** Fúria: tela pulsa vermelha e a silhueta do chefão "explode" em ondas de aura
   *  vermelha (a aura que fica enquanto durar é do StatusAuras: buffDamage). */
  private enrageFx(boss: CharacterView): void {
    this.vfx.backdrop(0x3a0000, 0.4, 700);
    for (let i = 0; i < 3; i++) {
      this.time.delayedCall(i * 140, () => {
        if (boss.isDestroyed()) return;
        const src = boss.sprite;
        const s = this.add.sprite(src.x, src.y, src.texture.key, src.frame.name).setOrigin(0.5, 1)
          .setFlipX(src.flipX).setScale(src.scaleX).setTintFill(i % 2 ? 0xff9a3d : 0xff2a1a)
          .setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.8).setDepth(9);
        this.tweens.add({ targets: s, scale: src.scaleX * 1.45, alpha: 0, duration: 420, ease: 'Quad.easeOut', onComplete: () => s.destroy() });
      });
    }
    const cy = GROUND_Y - boss.bodyHeight() / 2;
    this.vfx.ring(boss.sprite.x, cy, 0xe43b44, 16);
    this.time.delayedCall(150, () => this.vfx.ring(boss.sprite.x, cy, 0xff9a3d, 12));
    this.vfx.motes(boss.sprite.x - boss.bodyWidth() / 2, boss.sprite.x + boss.bodyWidth() / 2, GROUND_Y, 0xff5a30, 20, true);
    this.cameras.main.shake(180, 0.006);
  }

  /** Hitstop curto em impacto direto (não em DoT/cura) com throttle anti-stutter. */
  private maybeHitstop(kind: DamageKind): void {
    if (kind !== 'hit' && kind !== 'crit') return;
    const now = performance.now();
    if (now - this.lastHitstopAt < 150) return;
    this.lastHitstopAt = now;
    this.hitstop = kind === 'crit' ? 0.055 : 0.035;
  }

  /** Golpe de inimigo no herói: o core aplica o dano no mesmo tick do
   *  combat.started, mas a TELA só mostra (número, flash, som, status) no quadro
   *  de impacto da animação — ou quando o projétil chega. */
  private deferHeroHits(events: CoreEvent[]): { list: CoreEvent[]; flush: () => void } {
    const list: CoreEvent[] = [];
    let done = false;
    const flush = (): void => {
      if (done) return;
      done = true;
      this.handleEvents(list, true);
    };
    // segurança: view morreu/sumiu antes do impacto → mostra mesmo assim
    this.time.delayedCall(1500, flush);
    void events;
    return { list, flush };
  }

  private handleEvents(events: CoreEvent[], replay = false): void {
    let defer: { list: CoreEvent[]; flush: () => void } | null = null;
    for (const ev of events) {
      if (!replay) telemetry.onEvent(ev);
      if (defer && ((ev.type === 'damage.dealt' && ev.target === 'hero' && ev.kind !== 'heal')
        || (ev.type === 'status.applied' && ev.target === 'hero'))) {
        defer.list.push(ev);
        continue;
      }
      if (ev.type === 'combat.started' || ev.type === 'unit.died') defer = null;
      switch (ev.type) {
        case 'enemy.spawned': {
          if (!this.enemyViews.has(ev.enemy.uid)) this.spawnEnemyView(ev.enemy);
          if (ev.enemy.summoned) {
            const v = this.enemyViews.get(ev.enemy.uid);
            // centro do corpo: a view recua meia largura atrás da posição lógica (olha p/ esquerda → +w/2)
            const w = v?.bodyWidth() ?? 32;
            const cx = ev.enemy.x + w / 2;
            const total = BALANCE.stages.summonHold * 1000; // lacaio fica parado esse tempo no core
            // arte 'rune': anel de 30px de largura centrado em y=18 do quadro de 32. Centro na
            // linha do chão, 1.2× o corpo (escala em meios: pixel não entorta), atrás do sprite
            this.vfx.summonCircle(cx, GROUND_Y + 1, Math.max(1, Math.round((w * 1.2) / 30 * 2) / 2), total, w);
            // o monstro sobe do chão depois do círculo abrir; poeira e um tremor leve quando sai
            v?.emerge(250, 700);
            this.time.delayedCall(250, () => this.vfx.fx('rubble', 'stone', cx, GROUND_Y - 8, { fps: 10, scale: Math.max(1.5, w / 30) }));
            this.time.delayedCall(900, () => this.cameras.main.shake(70, 0.002));
          }
          break;
        }
        case 'combat.started': {
          if (ev.actor === 'hero') {
            this.heroView.play('attack', {
              timeScale: this.core.getStats().attackSpeed,
              onImpact: () => {
                this.vfx.slash(this.heroView.sprite.x + 34, GROUND_Y - 34);
                playSfx('sfx.sword'); // cavaleiro ataca de espada
                this.vfx.impact(this.heroView.sprite.x + 44, GROUND_Y - 30);
              },
            });
            if (ev.abilityId) {
              const ab = ev.abilityId;
              const color = ab === 'whirlwind' ? 'vfx.crit' : 'vfx.hit';
              this.vfx.play(color, this.heroView.sprite.x, GROUND_Y - 30);
              if (ab === 'whirlwind') this.vfx.ring(this.heroView.sprite.x, GROUND_Y - 20, 0xffcc33);
            }
          } else {
            // inimigo: a view de QUEM atacou (pelo uid; antes era o 1º do mesmo tipo,
            // e dois golems reiniciavam o golpe um do outro no meio)
            const view = ev.actorUid != null ? this.enemyViews.get(ev.actorUid)
              : [...this.enemyViews.values()].find((v) => v.spriteId === ev.actorId && !v.isDead());
            if (view && !view.isDead()) {
              // dano/status deste golpe esperam o quadro de impacto (ver deferHeroHits)
              const hit = this.deferHeroHits(events);
              defer = hit;
              const def = ev.actorUid != null ? this.enemyDefs.get(ev.actorUid) : undefined;
              const special = def?.boss && ev.abilityId && ev.abilityId in BOSS_SPECIAL ? ev.abilityId : null;
              view.play('attack', {
                onImpact: () => {
                  if (this.heroView.isDestroyed()) { hit.flush(); return; }
                  if (special) {
                    const wait = this.playSpecial(special, view);
                    if (wait > 0) this.time.delayedCall(wait, hit.flush); else hit.flush();
                    return;
                  }
                  if (def?.ranged) {
                    // disparo no quadro do golpe, da altura da mão/peito DESTE
                    // monstro (altos atiram de cima), mirando o peito do herói
                    const from = view.bodyPoint(0.6, 0.3);
                    const to = this.heroView.bodyPoint(0.55, 0.2);
                    playSfx(`sfx.shot.${projectileArt(def.attack).element}`);
                    this.vfx.projectile(from.x, from.y, to.x, to.y, def.attack, hit.flush);
                    return;
                  }
                  const p = this.heroView.bodyPoint(0.55, 0.2);
                  this.vfx.impact(p.x, p.y);
                  if (def?.weapon === 'sword' || def?.weapon === 'dagger') playSfx(`sfx.${def.weapon}`); // arma do monstro (dados)
                  if (def?.attack === 'aoe') {
                    this.vfx.wave(this.heroView.sprite.x, GROUND_Y);
                    this.vfx.play('vfx.aoe', this.heroView.sprite.x, GROUND_Y - 20);
                    this.cameras.main.shake(90, 0.003);
                  }
                  hit.flush();
                },
              });
            }
          }
          break;
        }
        case 'damage.dealt': {
          if (ev.target === 'hero') {
            if (ev.kind === 'dodge') {
              floatText(this, this.heroView.sprite.x, GROUND_Y - 60, '0', 'dodge');
              playSfx('sfx.dodge');
            } else if (ev.kind === 'heal') {
              floatText(this, this.heroView.sprite.x, GROUND_Y - 60, String(ev.amount), 'heal');
            } else {
              this.heroView.play('hit');
              floatText(this, this.heroView.sprite.x, GROUND_Y - 60, String(ev.amount), ev.kind);
              if (ev.kind === 'crit') {
                this.vfx.impact(this.heroView.sprite.x, GROUND_Y - 34, 'crit', 1.5);
                playSfx('sfx.crit');
                this.cameras.main.shake(70, 0.0035);
              } else if (ev.kind === 'hit') {
                playSfx('sfx.hurt'); // herói apanhando tem som próprio
              }
              this.maybeHitstop(ev.kind);
            }
          } else {
            const uid = Number(ev.target.split(':')[1]);
            const view = this.enemyViews.get(uid);
            if (view && !view.isDead()) {
              if (ev.kind === 'dodge') {
                floatText(this, view.sprite.x, GROUND_Y - 50, '0', 'dodge');
                playSfx('sfx.dodge');
              } else {
                view.play('hit');
                floatText(this, view.sprite.x, GROUND_Y - 50, String(ev.amount), ev.kind, ev.kind === 'crit');
                if (ev.kind === 'crit') {
                  this.vfx.impact(view.sprite.x, GROUND_Y - 34, 'crit', 1.5);
                  this.vfx.play('vfx.crit', view.sprite.x, GROUND_Y - 30);
                  playSfx('sfx.crit');
                  this.cameras.main.shake(70, 0.0035);
                } else if (ev.kind === 'hit') {
                  playSfx('sfx.hit');
                }
                this.maybeHitstop(ev.kind);
              }
            }
          }
          break;
        }
        case 'unit.died': {
          if (!ev.isEnemy) {
            this.heroView.play('death', { timeScale: this.core.state.settings.speed });
            this.heroPendingRespawn = true;
            this.vfx.play('vfx.death', this.heroView.sprite.x, GROUND_Y - 24);
            if (!this.core.inLab()) {
              const stage = this.core.state.progress.stage;
              this.deathUntil = this.time.now + this.transition.showDeath(stageLabel(stage), this.core.state.meta.deaths);
            }
            playSfx('sfx.heroDeath');
          } else {
            const uid = Number(ev.target.split(':')[1]);
            const view = this.enemyViews.get(uid);
            const boom = view ? view.bodyPoint(0.45) : { x: this.heroView.sprite.x + 40, y: GROUND_Y - 20 };
            if (view) {
              view.play('death');
              this.vfx.play('vfx.death', view.sprite.x, GROUND_Y - 20);
              playSfx('sfx.death');
            }
            if (ev.explodes) {
              this.vfx.blast(boom.x, boom.y);
              this.vfx.play('vfx.explode', boom.x, boom.y);
              playSfx('sfx.explode');
              this.cameras.main.shake(120, 0.004);
            }
          }
          break;
        }
        case 'status.applied': {
          const map: Record<string, string> = {
            poison: 'vfx.poison', bleed: 'vfx.bleed', stun: 'vfx.stun', shield: 'vfx.shield',
            burn: 'vfx.explode', chill: 'vfx.shield', // fogo laranja / gelo azul
          };
          const key = ev.target === 'hero' ? 'hero' : `e${String(ev.target).split(':')[1]}`;
          const who = ev.target === 'hero' ? this.heroView
            : this.enemyViews.get(Number(String(ev.target).split(':')[1]));
          if (!who || who.isDestroyed()) break;
          // a partir daqui a aura persistente (StatusAuras) assume; aqui só o "estalo"
          if (!this.revealed.has(key)) this.revealed.set(key, new Set());
          this.revealed.get(key)!.add(ev.effect);
          const pop: Record<string, string> = { burn: 'fire', chill: 'ice', poison: 'poison', bleed: 'blood', stun: 'stun', shield: 'shield', buffDamage: 'rage' };
          const p = ev.effect === 'stun' ? who.bodyPoint(1.05) : who.bodyPoint(0.5);
          if (pop[ev.effect]) this.vfx.impact(p.x, p.y, pop[ev.effect], 1.2);
          else if (map[ev.effect]) this.vfx.play(map[ev.effect], p.x, p.y);
          // som do status pegando (buffDamage = Fúria, que já toca o próprio som)
          if (ev.effect !== 'buffDamage') playSfx(`sfx.st.${ev.effect}`);
          break;
        }
        case 'hero.leveledUp': {
          this.vfx.play('vfx.levelup', this.heroView.sprite.x, GROUND_Y - 30);
          floatText(this, this.heroView.sprite.x, GROUND_Y - 80, `NÍVEL ${ev.level}!`, 'heal');
          playSfx('sfx.levelup');
          break;
        }
        case 'chest.dropped': {
          this.vfx.play('vfx.chest', this.heroView.sprite.x + 30, GROUND_Y - 20);
          playSfx('sfx.chest');
          break;
        }
        case 'reaction': {
          const view = this.enemyViews.get(ev.uid);
          if (view && !view.isDead()) {
            floatText(this, view.sprite.x, GROUND_Y - view.bodyHeight() - 30, ev.name, 'crit', true);
            this.vfx.ring(view.sprite.x, GROUND_Y - 20, ev.color);
          }
          break;
        }
        case 'boss.special': {
          const view = this.enemyViews.get(ev.uid);
          if (view && !view.isDead()) {
            floatText(this, view.sprite.x, GROUND_Y - view.bodyHeight() - 30, ev.name, 'crit', true);
            // o VFX do golpe sai no quadro de impacto (playSpecial); a Fúria
            // automática não tem golpe, então aparece já
            // o som de cada especial toca junto do VFX (playSpecial); a Fúria toca aqui
            if (ev.name === 'Fúria') { this.enrageFx(view); playSfx('sfx.sp.enrage'); }
          }
          break;
        }
        case 'stage.completed': {
          if (ev.time !== undefined) {
            const hx = this.heroView.sprite.x, top = GROUND_Y - this.heroView.bodyHeight() - 34;
            floatText(this, hx, top, ev.record ? `RECORDE ${fmtTime(ev.time)}` : fmtTime(ev.time), ev.record ? 'crit' : 'hit', true);
          }
          // depois do baú aparecer, o herói sai correndo pela direita rumo à próxima fase
          this.time.delayedCall(600 / this.core.state.settings.speed, () => {
            if (this.core.world.phase !== 'stage_pause') return;
            this.exiting = true;
            this.heroRunV = 0;
            this.transition.run(true);
          });
          break;
        }
        case 'stage.started': {
          this.buildParallax(this.core.getStageDef().biomeId);
          // veio correndo da fase anterior: entra pela esquerda da tela
          this.heroRun = this.exiting ? -(this.scale.width * 0.35 + 80) : 0;
          this.exiting = false;
          if (!this.core.inLab()) {
            const stage = ev.stage;
            const custom = this.core.hooks?.card(); // modo Roguelike: letreiro próprio
            const card = (): void => (custom
              ? this.transition.showCard(custom.title, custom.sub, undefined)
              : this.transition.showCard(stageBiomeName(stage),
                stageLabel(stage) + (this.core.getStageDef().isBoss ? ' · CHEFÃO' : ''), this.core.bestTime(stage)));
            const wait = this.deathUntil - this.time.now;
            if (wait > 0) {
              // renasceu ainda com a tela de morte: o letreiro vem quando ela some
              this.time.delayedCall(wait, card);
            } else {
              card();
              // chega correndo e desacelera
              this.transition.run(true);
              this.time.delayedCall(650, () => this.transition.run(false));
            }
          } else {
            this.transition.run(false);
          }
          // limpa inimigos da fase anterior
          for (const view of this.enemyViews.values()) view.destroy();
          this.enemyViews.clear();
          this.enemyLastX.clear();
          this.enemyDefs.clear();
          this.revealed.clear();
          // renasceu? recria a view do herói (seja porque a morte já destruiu,
          // seja porque o tween de morte ainda está rodando — flag pendente)
          if (this.heroPendingRespawn || this.heroView.isDestroyed()) {
            if (!this.heroView.isDestroyed()) this.heroView.destroy();
            this.heroView = new CharacterView(this, 'hero.knight', this.core.world.heroX, GROUND_Y, { facing: 1, hitTintOnly: true });
            this.heroPendingRespawn = false;
          }
          this.heroView.setWorldX(this.core.world.heroX);
          this.camX = this.core.world.heroX - this.scale.width * 0.35;
          break;
        }
        default:
          break;
      }
    }
  }
}