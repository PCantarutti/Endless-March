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
import { StatusAuras } from '../views/StatusAuras';
import { StageTransition, fmtTime } from '../views/StageTransition';
import { stageBiomeName, stageLabel } from '../../core/stageGen';
import { floatText } from '../views/FloatingText';
import { preloadManifest, createPlaceholders } from '../AssetLoader';
import { gameRef } from '../gameRef';
import { playSfx } from '../../ui/audio';
import { BALANCE } from '../../config/balance';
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
    // mini-chefe: 30% maior e com nome; chefão já é grande no manifesto
    const view = new CharacterView(this, def.spriteId, enemy.x, GROUND_Y,
      { facing: -1, hitTintOnly: true, scale: enemy.isElite ? 1.3 : undefined });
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
    if (gameRef.paused) return; // abertura de baú com suspense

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
    switch (kind) {
      case 'slam':
        // martelada: clarão no peito, cratera de onda, pedras e poeira subindo
        this.vfx.impact(chest.x, chest.y, 'crit', 2.5);
        this.vfx.impact(hx, GROUND_Y - 10, 'stone', 3);
        this.vfx.fx('wave', 'stone', hx, GROUND_Y - 6, { scale: 4.5, fps: 12 });
        this.vfx.fx('rubble', 'stone', hx - 18, GROUND_Y - 30, { fps: 9, scale: 2.5 });
        this.vfx.fx('rubble', 'stone', hx + 22, GROUND_Y - 26, { fps: 10, scale: 2, delay: 60 });
        cam.shake(220, 0.01);
        return 0;
      case 'quake':
        for (let i = 0; i < 4; i++) {
          const x = boss.sprite.x + (hx - boss.sprite.x) * (i / 3);
          // o chão racha do chefão até o herói: ondas e pedras em sequência
          this.vfx.fx('wave', 'stone', x, GROUND_Y - 6, { scale: 3 + i * 0.5, fps: 12, delay: i * 110 });
          this.vfx.fx('rubble', 'stone', x, GROUND_Y - 28, { fps: 10, scale: 2.2, delay: i * 110 });
        }
        cam.shake(600, 0.008);
        return 330;
      case 'summon':
        this.vfx.fx('rune', 'void', boss.sprite.x, GROUND_Y + 2, { scale: 3, fps: 8, repeat: 3, originY: 0.75 });
        this.vfx.fx('rune', 'void', boss.sprite.x + 90, GROUND_Y + 2, { scale: 2, fps: 8, repeat: 3, originY: 0.75, delay: 150 });
        this.vfx.play('vfx.levelup', boss.sprite.x, GROUND_Y - 20);
        return 0;
      case 'drain': {
        this.vfx.impact(chest.x, chest.y, 'blood', 1.5);
        const to = boss.bodyPoint(0.55);
        for (let i = 0; i < 4; i++) {
          this.time.delayedCall(i * 90, () => this.vfx.projectile(chest.x, chest.y - 6 + i * 4, to.x, to.y, 'bleed'));
        }
        return 0;
      }
      case 'plague':
        this.vfx.fx('cloud', 'poison', head.x, head.y, { scale: 2.5, fps: 4, repeat: 3 });
        this.vfx.impact(chest.x, chest.y, 'poison', 1.5);
        return 150;
      case 'inferno':
      case 'iceRain':
      case 'acidRain': {
        const [art, el] = kind === 'inferno' ? ['fire', 'fire'] : kind === 'iceRain' ? ['ice', 'ice'] : ['orb', 'poison'];
        if (kind === 'acidRain') this.vfx.fx('cloud', 'poison', hx, head.y - 40, { scale: 3, fps: 4, repeat: 4 });
        for (let i = 0; i < 6; i++) {
          const tx = hx + ((i * 37) % 70) - 35;
          this.vfx.fall(art, el, tx, chest.y + ((i * 13) % 30) - 10,
            { delay: i * 90, height: kind === 'acidRain' ? 110 : 230, duration: kind === 'acidRain' ? 200 : 300 });
        }
        return 300;
      }
      case 'frostNova':
        this.vfx.fx('wave', 'ice', hx, GROUND_Y - 6, { scale: 3.5, fps: 14 });
        this.vfx.burstOut('ice', 'ice', chest.x, chest.y, 8, 90);
        this.vfx.impact(chest.x, chest.y, 'ice', 2);
        cam.shake(150, 0.005);
        return 0;
      case 'meteor':
        this.vfx.fall('fire', 'fire', chest.x, GROUND_Y - 20, {
          scale: 2.5, height: 360, duration: 420,
          onHit: () => {
            this.vfx.blast(hx, GROUND_Y - 30);
            this.vfx.fx('wave', 'aoe', hx, GROUND_Y - 6, { scale: 3.5, fps: 14 });
            this.vfx.fx('rubble', 'stone', hx, GROUND_Y - 22, { fps: 10, scale: 2 });
            cam.shake(260, 0.012);
          },
        });
        return 420;
      case 'lightning':
        this.vfx.fx('bolt', 'storm', hx, GROUND_Y, { scale: 4.5, fps: 16, repeat: 2, originY: 1 });
        this.vfx.impact(chest.x, chest.y, 'storm', 2);
        cam.flash(120, 200, 230, 255);
        cam.shake(160, 0.006);
        return 0;
      case 'enrage':
        this.enrageFx(boss);
        return 0;
      default:
        this.vfx.impact(chest.x, chest.y, 'crit', 1.5);
        return 0;
    }
  }

  /** Fúria: chamas vermelhas sobem em volta do chefão + anel. */
  private enrageFx(boss: CharacterView): void {
    for (const [fy, fx] of [[0.1, -0.5], [0.4, 0.5], [0.7, -0.4], [0.9, 0.3]] as const) {
      const p = boss.bodyPoint(fy, fx);
      this.vfx.fx('burn', 'rage', p.x, p.y, { scale: 1.2, fps: 12, repeat: 2 });
    }
    this.vfx.ring(boss.sprite.x, GROUND_Y - boss.bodyHeight() / 2, 0xe43b44, 14);
    this.cameras.main.shake(120, 0.004);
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
          break;
        }
        case 'combat.started': {
          if (ev.actor === 'hero') {
            this.heroView.play('attack', {
              timeScale: this.core.getStats().attackSpeed,
              onImpact: () => {
                this.vfx.slash(this.heroView.sprite.x + 34, GROUND_Y - 34);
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
              const special = def?.boss && ev.abilityId ? ev.abilityId : null;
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
                    this.vfx.projectile(from.x, from.y, to.x, to.y, def.attack, hit.flush);
                    return;
                  }
                  const p = this.heroView.bodyPoint(0.55, 0.2);
                  this.vfx.impact(p.x, p.y);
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
            floatText(this, view.sprite.x, GROUND_Y - view.bodyHeight() - 30, ev.name, 'crit', true);
            // o VFX do golpe sai no quadro de impacto (playSpecial); a Fúria
            // automática não tem golpe, então aparece já
            if (ev.name === 'Fúria') this.enrageFx(view);
            playSfx('sfx.boss');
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
            const card = (): void => this.transition.showCard(stageBiomeName(stage),
              stageLabel(stage) + (this.core.getStageDef().isBoss ? ' · CHEFÃO' : ''), this.core.bestTime(stage));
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