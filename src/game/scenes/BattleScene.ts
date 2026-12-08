// ─────────────────────────────────────────────────────────────────────────────
// BattleScene: única cena do jogo. Espelha o GameState do core:
// lê posição/vida/fases, toca animações via CharacterView, dispara VFX e
// números de dano. NUNCA altera o estado do jogo (só lê eventos/estado).
// ─────────────────────────────────────────────────────────────────────────────

import Phaser from 'phaser';
import type { GameCore } from '../../core/GameCore';
import type { CoreEvent, DamageKind } from '../../core/events';
import { enemyById, type EnemyDef } from '../../data/enemies';
import { CharacterView } from '../views/CharacterView';
import { ParallaxView } from '../views/ParallaxView';
import { Vfx } from '../views/Vfx';
import { floatText } from '../views/FloatingText';
import { preloadManifest, createPlaceholders } from '../AssetLoader';
import { gameRef } from '../gameRef';
import { playSfx } from '../../ui/audio';
import { telemetry } from '../telemetry';

const GROUND_Y = 300;

export class BattleScene extends Phaser.Scene {
  private core!: GameCore;
  private heroView!: CharacterView;
  private enemyViews = new Map<number, CharacterView>();
  private enemyLastX = new Map<number, number>();
  /** uid → definição do inimigo (tipo de ataque p/ VFX de projétil/aoe) */
  private enemyDefs = new Map<number, EnemyDef>();
  private parallax!: ParallaxView;
  private vfx!: Vfx;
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
    this.vfx = new Vfx(this);
    this.buildParallax(this.core.getStageDef().biomeId);

    this.heroView = new CharacterView(this, 'hero.knight', 0, GROUND_Y, { facing: 1, hitTintOnly: true });
    this.cameras.main.setBounds(-200, -400, 100000, 1000);

    this.events.on('shutdown', () => this.vfx.destroy());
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
    const events = this.core.tick(dt * speed);
    this.handleEvents(events);

    // 2. espelha o estado nas views
    const world = this.core.world;
    const heroMoved = Math.abs(world.heroX - this.lastHeroX) > 0.01;
    this.lastHeroX = world.heroX;
    this.heroView.setWorldX(world.heroX);
    this.heroView.animSpeed = speed;
    this.heroView.update(dt * speed);
    this.heroView.setHp(this.core.state.hero.hp, this.core.getStats().maxHp);

    // estado do herói
    if (this.core.state.hero.hp <= 0) {
      // morte já tratada no evento unit.died
    } else if (world.phase === 'fighting') {
      // na luta o herói também anda até o próximo inimigo fora do alcance
      this.heroView.play(heroMoved ? 'walk' : 'idle');
    } else if (world.phase === 'walking') {
      this.heroView.play('walk');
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
    for (const [uid, view] of this.enemyViews) {
      if (!alive.has(uid) && !view.isDead()) {
        // morreu fora do fluxo de evento (segurança)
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

    // câmera: herói a 1/3 da tela
    const targetCam = world.heroX - this.scale.width * 0.35;
    this.camX += (targetCam - this.camX) * Math.min(1, dt * 6);
    this.cameras.main.scrollX = this.camX;
    this.parallax.update(this.camX);
  }

  /** Hitstop curto em impacto direto (não em DoT/cura) com throttle anti-stutter. */
  private maybeHitstop(kind: DamageKind): void {
    if (kind !== 'hit' && kind !== 'crit') return;
    const now = performance.now();
    if (now - this.lastHitstopAt < 150) return;
    this.lastHitstopAt = now;
    this.hitstop = kind === 'crit' ? 0.055 : 0.035;
  }

  private handleEvents(events: CoreEvent[]): void {
    for (const ev of events) {
      telemetry.onEvent(ev);
      switch (ev.type) {
        case 'enemy.spawned': {
          const def = enemyById(ev.enemy.typeId);
          // mini-chefe: 30% maior e com nome; chefão já é grande no manifesto
          const view = new CharacterView(this, def.spriteId, ev.enemy.x, GROUND_Y,
            { facing: -1, hitTintOnly: true, scale: ev.enemy.isElite ? 1.3 : undefined });
          if (ev.enemy.isBoss || ev.enemy.isElite) view.setNameTag(def.name);
          this.enemyViews.set(ev.enemy.uid, view);
          this.enemyDefs.set(ev.enemy.uid, def);
          break;
        }
        case 'combat.started': {
          if (ev.actor === 'hero') {
            this.heroView.play('attack', {
              timeScale: this.core.getStats().attackSpeed,
              onImpact: () => this.vfx.play('vfx.hit', this.heroView.sprite.x + 20, GROUND_Y - 24),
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
              view.play('attack', { onImpact: () => this.vfx.play('vfx.hit', this.heroView.sprite.x, GROUND_Y - 24) });
              // VFX por tipo de ataque do inimigo
              const def = ev.actorUid != null ? this.enemyDefs.get(ev.actorUid) : undefined;
              if (def?.ranged) {
                const colors: Record<string, number> = {
                  burn: 0xff7733, chill: 0x88bbff, poison: 0x7ed957, bleed: 0xcc3333,
                };
                this.vfx.projectile(view.sprite.x, GROUND_Y - 26, this.heroView.sprite.x, GROUND_Y - 24,
                  colors[def.attack] ?? 0xcccccc);
              } else if (def?.attack === 'aoe') {
                this.vfx.play('vfx.aoe', this.heroView.sprite.x, GROUND_Y - 20);
                this.vfx.ring(this.heroView.sprite.x, GROUND_Y - 20, 0xff9944);
                this.cameras.main.shake(90, 0.003);
              }
            }
          }
          break;
        }
        case 'damage.dealt': {
          if (ev.target === 'hero') {
            if (ev.kind === 'dodge') {
              floatText(this, this.heroView.sprite.x, GROUND_Y - 60, '0', 'dodge');
            } else if (ev.kind === 'heal') {
              floatText(this, this.heroView.sprite.x, GROUND_Y - 60, String(ev.amount), 'heal');
            } else {
              this.heroView.play('hit');
              floatText(this, this.heroView.sprite.x, GROUND_Y - 60, String(ev.amount), ev.kind);
              if (ev.kind === 'crit') {
                this.vfx.play('vfx.hit', this.heroView.sprite.x, GROUND_Y - 30);
                playSfx('sfx.crit');
                this.cameras.main.shake(70, 0.0035);
              } else if (ev.kind === 'hit') {
                playSfx('sfx.hit');
              }
              this.maybeHitstop(ev.kind);
            }
          } else {
            const uid = Number(ev.target.split(':')[1]);
            const view = this.enemyViews.get(uid);
            if (view && !view.isDead()) {
              if (ev.kind === 'dodge') {
                floatText(this, view.sprite.x, GROUND_Y - 50, '0', 'dodge');
              } else {
                view.play('hit');
                floatText(this, view.sprite.x, GROUND_Y - 50, String(ev.amount), ev.kind, ev.kind === 'crit');
                if (ev.kind === 'crit') {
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
            playSfx('sfx.heroDeath');
          } else {
            const uid = Number(ev.target.split(':')[1]);
            const view = this.enemyViews.get(uid);
            if (view) {
              view.play('death');
              this.vfx.play('vfx.death', view.sprite.x, GROUND_Y - 20);
              playSfx('sfx.death');
            }
            if (ev.explodes) {
              this.vfx.play('vfx.explode', this.heroView.sprite.x + 40, GROUND_Y - 20);
              this.vfx.ring(this.heroView.sprite.x + 40, GROUND_Y - 20, 0xff7733, 12);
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
          const v = map[ev.effect];
          if (v) {
            const x = ev.target === 'hero' ? this.heroView.sprite.x : this.heroView.sprite.x + 60;
            this.vfx.play(v, x, GROUND_Y - 30);
          }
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
        case 'boss.special': {
          const view = this.enemyViews.get(ev.uid);
          if (view && !view.isDead()) {
            floatText(this, view.sprite.x, GROUND_Y - 110, ev.name, 'crit', true);
            this.vfx.play('vfx.explode', this.heroView.sprite.x, GROUND_Y - 20);
            this.cameras.main.shake(180, 0.006);
            playSfx('sfx.boss');
          }
          break;
        }
        case 'stage.started': {
          this.buildParallax(this.core.getStageDef().biomeId);
          // limpa inimigos da fase anterior
          for (const view of this.enemyViews.values()) view.destroy();
          this.enemyViews.clear();
          this.enemyLastX.clear();
          this.enemyDefs.clear();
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