// ─────────────────────────────────────────────────────────────────────────────
// Bootstrap: carrega o save (ou começa do zero), roda a simulação offline no
// Web Worker se a aba ficou fechada muito tempo, cria o jogo Phaser, o HUD,
// os modais e o autosave (10s, eventos importantes, unload e visibilidade).
// ─────────────────────────────────────────────────────────────────────────────

import './ui/style.css';
import { GameCore, createNewGame } from './core/GameCore';
import { createGame } from './game/Game';
import { Hud } from './ui/hud';
import { InventoryModal } from './ui/inventoryModal';
import { SettingsModal } from './ui/settingsModal';
import { StageMapModal } from './ui/stageMapModal';
import { PrestigeModal } from './ui/prestigeModal';
import { togglePip } from './ui/pictureInPicture';
import { setMuted, applyVolumes, attachAudioUnlock, attachAudioVisibility, tone, noise, arp, tick, hum } from './ui/audio';
import { ChestStage } from './ui/chestStage';
import { mountTooltips } from './ui/tooltip';
import { mountLoopButton } from './ui/loopButton';
import { openCollection } from './ui/collectionModal';
import { showMainMenu, savedMode, setScreen, backToMenu, type GameMode } from './ui/mainMenu';
import { telemetry } from './game/telemetry';
import { showWelcomeModal } from './ui/offlineModal';
import { SaveManager } from './save/save';
import { runOfflineSim } from './save/offlineClient';
import type { OfflineSummary } from './core/offline';
import type { SaveData } from './save/schema';

// ── início: save carregado uma vez; tela salva decide menu ou jogo ─────────
const saveManager = new SaveManager();
const load = saveManager.load();
mountTooltips(); // balão pixel único pra todo [data-tip]/[title] do jogo
attachAudioUnlock();
attachAudioVisibility();

const startMode = savedMode();
if (startMode) void boot(startMode, false);
else showMenu();

/** Menu inicial: um core só de leitura (não roda tick) para mostrar progresso
 *  e alimentar as Opções. Só as OPÇÕES são gravadas daqui: gravar o save
 *  mexeria no savedAt e apagaria o progresso offline. */
function showMenu(): void {
  setScreen('menu');
  const core = new GameCore(load.ok ? structuredClone(load.data.state) : undefined);
  core.state.settings = saveManager.loadSettings() ?? core.state.settings;
  setMuted(core.state.settings.muted);
  applyVolumes(core.state.settings.volumes);
  const persist = (): void => saveManager.saveSettings(core.state.settings);
  const settingsOnly = {
    save: persist,
    lastSavedAt: () => saveManager.lastSavedAt(),
  } as unknown as SaveManager;
  const settings = new SettingsModal(core, settingsOnly, {
    onImport: (data: SaveData) => {
      core.replaceState(data.state);
      core.state.settings = saveManager.loadSettings() ?? core.state.settings;
      saveManager.save(core);
      location.reload();
    },
    onReset: () => {
      saveManager.save(core); // backup antes de apagar
      saveManager.clear();
      location.reload();
    },
  });
  const ac = new AbortController();
  window.addEventListener('beforeunload', persist, { signal: ac.signal });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') settings.close(); }, { signal: ac.signal });
  showMainMenu(core, (mode) => {
    persist();
    ac.abort();
    settings.close();
    setScreen(mode.id);
    void boot(mode, true);
  }, () => settings.toggle(), () => openCollection(core));
}

// o build não aceita top-level await: o boot inteiro vive numa função async
/** Entra no jogo. `fresh`: veio do menu agora (aplica o modo); senão é reload. */
async function boot(mode: GameMode, fresh: boolean): Promise<void> {
// Roguelike: modo à parte (core, save e balanceamento próprios); nada do idle carrega
if (mode.id === 'rogue') {
  const { bootRogue } = await import('./rogue/boot');
  await bootRogue(saveManager.loadSettings(), backToMenu);
  return;
}
// ── boot: save + progresso offline ──────────────────────────────────────────
let corruptMsg: string | null = null;
let resetMsg: string | null = null;
let offlineSummary: OfflineSummary | null = null;
let core: GameCore;
const opts = saveManager.loadSettings(); // podem ter mudado no menu

const elapsedSec = load.ok ? (Date.now() - load.data.savedAt) / 1000 : 0;
const capHours = (opts ?? (load.ok ? load.data.state.settings : null))?.offlineCapHours ?? 12;

if (load.ok) {
  if (elapsedSec > 90) {
    // a aba ficou fechada/pausada muito tempo: simula offline no Worker
    const res = await runOfflineSim(load.data, Math.min(elapsedSec, capHours * 3600));
    offlineSummary = res.summary;
    core = new GameCore(res.state);
  } else {
    core = new GameCore(load.data.state);
  }
} else {
  if (load.reason === 'corrupt') corruptMsg = load.error ?? 'o save estava corrompido';
  if (load.reason === 'outdated') resetMsg = 'O jogo ganhou um sistema novo de itens e sets, e saves antigos não são compatíveis.';
  core = new GameCore();
}
// as opções do jogador ficam (jogo novo, save antigo ou corrompido)
core.state.settings = opts ?? core.state.settings;
if (fresh) mode.enter(core);

// ── views ────────────────────────────────────────────────────────────────────
const inv = new InventoryModal(core);
const settings = new SettingsModal(core, saveManager, {
  onImport: (data: SaveData) => {
    // as opções não viajam no arquivo: ficam as deste navegador
    const opts = core.state.settings;
    core.replaceState(data.state);
    core.state.settings = opts;
    saveManager.save(core);
  },
  onReset: () => {
    saveManager.save(core); // preserva como backup antes de apagar
    saveManager.clear();
    // reset zera o progresso, não as opções
    const opts = core.state.settings;
    core.replaceState(createNewGame());
    core.state.settings = opts;
    saveManager.save(core);
  },
});
const hudRoot = document.getElementById('hud-root')!;
const map = new StageMapModal(core);
const prestige = new PrestigeModal(core);
const hud = new Hud(
  hudRoot, core,
  () => inv.toggle(), () => settings.toggle(), () => map.toggle(),
  () => prestige.toggle(),
  () => void togglePip(),
  backToMenu,
);

// modo compacto "taskbar" (janela estreita): a opção vem do save
document.body.classList.toggle('compact', core.state.settings.compact);

// som: mudo vem do save; contexto WebAudio só nasce na 1ª interação (autoplay)
setMuted(core.state.settings.muted);
applyVolumes(core.state.settings.volumes);

// fonte pixel precisa estar carregada antes do Phaser desenhar texto no canvas
await Promise.all([
  document.fonts.load('10px "Press Start 2P"'),
  document.fonts.load('20px "VT323"'),
]).catch(() => undefined);
createGame('game-container', core);
// baús empilhados no teto da janela de combate + palco das aberturas
const chestStage = new ChestStage(core, (msg) => hud.toast(msg, 'info'), hud);
if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).chestStage = chestStage;
// loop de fase (farm): botão dentro da janela de combate
mountLoopButton(core);

if (corruptMsg || offlineSummary || resetMsg) {
  showWelcomeModal({ corruptMsg, resetMsg, offline: offlineSummary, title: resetMsg ? 'Novo começo!' : undefined });
}

// ── autosave ─────────────────────────────────────────────────────────────────
let lastSaveAt = 0;
let lastAliveAt = Date.now(); // último core.tick (foreground ou background)
const doSave = (): void => {
  lastSaveAt = Date.now();
  saveManager.save(core);
};
setInterval(doSave, 10_000);
window.addEventListener('beforeunload', () => saveManager.save(core));

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    saveManager.save(core);
    return;
  }
  // voltou a ficar visível: o loop de background mantém o jogo andando; só
  // simula o intervalo se nada rodou por muito tempo (PC dormiu, aba congelada)
  const elapsed = (Date.now() - lastAliveAt) / 1000;
  if (elapsed <= 120) return;
  void (async () => {
    const res = await runOfflineSim(
      { version: 1, savedAt: Date.now() - elapsed * 1000, state: core.serialize() },
      Math.min(elapsed, capHours * 3600),
    );
    // opções mexidas enquanto a simulação rodava (alguns segundos) não se perdem
    res.state.automation = { ...core.state.automation };
    core.replaceState(res.state);
    showWelcomeModal({ offline: res.summary, title: 'Enquanto você esteve fora' });
    doSave();
  })();
});

// refresh do HUD a cada ~250ms (barra de XP, ouro...)
setInterval(() => hud.refresh(), 250);

// teclas: 1/2/4 velocidade; I abre/fecha o inventário; M o mapa — o jogo continua rodando
window.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement)?.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  if (e.key === '1' || e.key === '2' || e.key === '4') {
    core.state.settings.speed = Number(e.key) as 1 | 2 | 4;
    hud.refresh();
  } else if (e.key === 'i' || e.key === 'I') {
    hud.clearBag();
    inv.toggle();
  } else if (e.key === 'm' || e.key === 'M') {
    map.toggle();
  } else if (e.key === 'Escape') {
    inv.close();
    settings.close();
    map.close();
    prestige.close();
  }
});

// PWA: registra o service worker só no build de produção (em dev o Vite
// serve tudo dinâmico; cache offline atrapalharia o hot reload)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const register = (): void => { navigator.serviceWorker.register('./sw.js').catch(() => undefined); };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register);
}

// expõe pro console em dev (debug/balanceamento)
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).core = core;
  // balanceamento: window.telemetry.dump() → console.table por fase
  (window as unknown as Record<string, unknown>).telemetry = telemetry;
  // laboratório de VFX: um inimigo de cada golpe na fase 900
  (window as unknown as Record<string, unknown>).vfxLab = () => core.enterDevLab();
  (window as unknown as Record<string, unknown>).exitVfxLab = () => core.exitDevLab();
  // baús: dropChests(5, 'rare') solta baús na pilha; chestSfx.* testa os sons
  (window as unknown as Record<string, unknown>).dropChests = (n = 1, kind: 'common' | 'rare' | 'legendary' = 'common') => {
    for (let i = 0; i < n; i++) (core as unknown as { dropChest(k: string, ev: unknown[]): void }).dropChest(kind, []);
  };
  (window as unknown as Record<string, unknown>).chestSfx = { tone, noise, arp, tick, hum };
  // trinca garantida no próximo baú lendário (testar a Etapa 6)
  (window as unknown as Record<string, unknown>).devTrinca = () => core.devTrincaChest();
}

// painel do campo de treino (botão LAB): spawn de qualquer inimigo + toggles
void import('./ui/devLabPanel').then((m) => m.mountDevLabPanel(core));

// eventos do core → HUD/modais: a cena consome no update(); aqui plugamos o
// wrapper no core.tick para os toasts e para o autosave por evento importante.
const originalTick = core.tick.bind(core);
core.tick = (dt: number) => {
  lastAliveAt = Date.now();
  const events = originalTick(dt);
  hud.onEvents(events);
  inv.onEvents(events);
  if (events.some((e) => e.type === 'state.dirty') && Date.now() - lastSaveAt > 3000) {
    doSave();
  }
  return events;
};

// ── jogo rodando em background ────────────────────────────────────────────────
// Aba oculta: o navegador pausa o requestAnimationFrame (Phaser para). Timers de
// Worker não sofrem o throttling pesado das abas ocultas, então um Worker mínimo
// dá o pulso e o core avança aqui, em passos fixos de 0.25s de jogo.
const BG_STEP = 0.25;
let bgLast = 0;
let bgAcc = 0;
const pulse = new Worker(URL.createObjectURL(
  new Blob(['setInterval(() => postMessage(0), 250)'], { type: 'text/javascript' }),
));
pulse.onmessage = () => {
  const now = Date.now();
  if (document.visibilityState !== 'hidden') { bgLast = 0; return; } // Phaser cuida
  if (!bgLast) bgLast = now;
  // ponytail: teto de 120s por pulso; acima disso o handler de visibilidade simula offline
  bgAcc = Math.min(bgAcc + (now - bgLast) / 1000, 120);
  bgLast = now;
  const speed = core.state.settings.speed;
  for (; bgAcc >= BG_STEP; bgAcc -= BG_STEP) core.tick(BG_STEP * speed);
  if (now - lastSaveAt > 10_000) doSave();
};

// Chrome não congela abas que seguram um Web Lock (Memory Saver/freeze)
void navigator.locks?.request('endless-march-alive', () => new Promise(() => undefined));

// tela não apaga enquanto o jogo está visível (o navegador solta ao ocultar)
const keepScreenOn = (): void => {
  if (document.visibilityState === 'visible') void navigator.wakeLock?.request('screen').catch(() => undefined);
};
keepScreenOn();
document.addEventListener('visibilitychange', keepScreenOn);
}

