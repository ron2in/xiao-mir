import {
  DIALOGUES
} from './data.js';
import {
  loadState,
  saveState,
  applyOfflineProgress,
  ensureDailyReset,
  DAILY_PASSIVE_MORA_CAP,
  getResolvedWeather,
  getDecorKarmaReduction,
  clamp
} from './state.js';
import { SoundEngine } from './audio.js';
import { SceneRenderer } from './renderer.js';
import { MinigameController } from './minigames.js';
import { GameUI } from './ui.js';

// Генерация PNG apple-touch-icon кодом (без внешних картинок) для идеальной иконки на iPhone
function generateAppleTouchIcon() {
  try {
    const c = document.createElement('canvas');
    c.width = 180;
    c.height = 180;
    const ctx = c.getContext('2d');
    const bg = ctx.createRadialGradient(90, 70, 12, 90, 90, 110);
    bg.addColorStop(0, '#143336');
    bg.addColorStop(1, '#071113');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 180, 180);

    ctx.strokeStyle = 'rgba(245, 158, 11, 0.5)';
    ctx.lineWidth = 3;
    ctx.strokeRect(10, 10, 160, 160);

    // Силуэт головы Сяо
    ctx.fillStyle = '#0d2b2e';
    ctx.beginPath();
    ctx.arc(90, 92, 42, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fdece2';
    ctx.beginPath();
    ctx.ellipse(90, 98, 28, 26, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#12383b';
    ctx.beginPath();
    ctx.arc(90, 84, 30, Math.PI, 0);
    ctx.fill();

    // Ромб на лбу и золотые глаза
    ctx.fillStyle = '#9333EA';
    ctx.beginPath();
    ctx.moveTo(90, 74);
    ctx.lineTo(95, 81);
    ctx.lineTo(90, 88);
    ctx.lineTo(85, 81);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(78, 100, 5, 0, Math.PI * 2);
    ctx.arc(102, 100, 5, 0, Math.PI * 2);
    ctx.fill();

    const link = document.getElementById('apple-touch-icon');
    if (link) link.href = c.toDataURL('image/png');
  } catch {
    // Безвредный откат к SVG-иконке
  }
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('Service Worker не зарегистрирован:', err);
    });
  }
}

function initApp() {
  generateAppleTouchIcon();
  registerServiceWorker();

  let state = loadState();
  const offlineSummary = applyOfflineProgress(state);

  const sound = new SoundEngine();
  sound.setConfig(state.settings.sound, state.settings.ambient, getResolvedWeather(state));

  // Первый жест пользователя активирует Web Audio (требование iOS Safari и Chrome)
  const unlockAudio = () => {
    sound.init();
    sound.syncAmbient();
    window.removeEventListener('pointerdown', unlockAudio);
  };
  window.addEventListener('pointerdown', unlockAudio, { passive: true });

  const canvas = document.getElementById('scene-canvas');
  const renderer = new SceneRenderer(canvas, () => state);

  let ui = null;
  const minigames = new MinigameController({
    modal: document.getElementById('minigame-modal'),
    titleEl: document.getElementById('minigame-title'),
    bodyEl: document.getElementById('minigame-body'),
    closeBtn: document.getElementById('btn-minigame-close'),
    sound,
    getState: () => state,
    onBeforeStart: () => ui.canStartMinigame(),
    onComplete: (result) => ui.handleMinigameComplete(result)
  });

  ui = new GameUI({
    getState: () => state,
    setState: (next) => { state = next; },
    renderer,
    sound,
    minigames
  });

  // Прямые касания и поглаживания по Canvas
  let pointerDown = false;
  let lastPetMove = 0;

  canvas.addEventListener('pointerdown', (ev) => {
    pointerDown = true;
    const hit = renderer.hitTest(ev.clientX, ev.clientY);
    ui.handleCanvasInteraction(hit);
  });

  canvas.addEventListener('pointermove', (ev) => {
    if (!pointerDown) return;
    const now = Date.now();
    if (now - lastPetMove < 1400) return;
    const rect = canvas.getBoundingClientRect();
    const px = ev.clientX - rect.left;
    const py = ev.clientY - rect.top;
    const hb = renderer.xiao.headBox;
    if (px >= hb.x && px <= hb.x + hb.w && py >= hb.y && py <= hb.y + hb.h) {
      lastPetMove = now;
      ui.performPet();
    }
  });

  window.addEventListener('pointerup', () => {
    pointerDown = false;
  });

  // Инициализация интерфейса
  ui.updateAll();
  ui.openWelcomeIfNeeded();

  if (state.initialized && offlineSummary) {
    ui.showToast(`Прошло ${offlineSummary.hours} ч. Сяо всё это время ждал тебя.`);
  }

  // Главный цикл отрисовки (60fps)
  let lastFrame = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    renderer.update(dt);
    renderer.render();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // Реалтайм-баланс и пассивная Мора (каждые 5 секунд)
  let tickCount = 0;
  setInterval(() => {
    if (!state.initialized) return;
    tickCount++;
    ensureDailyReset(state);

    const karmaFactor = 1 - getDecorKarmaReduction(state);
    state.stats.karma = clamp(state.stats.karma + 0.025 * karmaFactor, 0, 100);
    // Сытость снижается ~4.5%/час, Энергия восстанавливается ~9%/час
    state.stats.fullness = clamp(state.stats.fullness - 0.00625, 0, 100);
    state.stats.energy = clamp(state.stats.energy + 0.0125, 0, 100);
    if (state.stats.karma > 70) {
      state.stats.calm = clamp(state.stats.calm - 0.05, 0, 100);
    }

    // +1 Моры каждые 15 секунд рядом с Сяо (~4 Моры/мин, до дневного потолка 80)
    if (tickCount % 3 === 0 && (state.dailyPassiveMora || 0) < DAILY_PASSIVE_MORA_CAP) {
      state.mora += 1;
      state.dailyPassiveMora = (state.dailyPassiveMora || 0) + 1;
    }

    // Редкие автономные реплики в покое (~каждые 25-30 секунд, если облачко скрыто)
    if (tickCount % 6 === 0 && Math.random() < 0.45 && document.getElementById('speech-bubble').classList.contains('hidden')) {
      const pool = state.stats.karma > 70 ? DIALOGUES.idle_karma : DIALOGUES.idle;
      ui.say(pool[Math.floor(Math.random() * pool.length)]);
    }

    saveState(state);
    ui.updateHUD();
  }, 5000);

  // Сохранение при уходе со страницы / сворачивании PWA
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      saveState(state);
    }
  });
}

document.addEventListener('DOMContentLoaded', initApp);
