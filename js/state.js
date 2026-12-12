import {
  AFFECTION_LEVELS,
  LOCATIONS,
  ITEMS,
  ACHIEVEMENTS
} from './data.js';

const SAVE_KEY = 'xiao_companion_save_v1';

export const MINIGAME_ENERGY_COST = 18;
export const DAILY_AFFECTION_SOFT_CAP = 12;
export const DAILY_AFFECTION_HARD_CAP = 16;
export const DAILY_PASSIVE_MORA_CAP = 80;

export function clamp(val, min = 0, max = 100) {
  return Math.max(min, Math.min(max, val));
}

export function round2(val) {
  return Math.round(val * 100) / 100;
}

export function getTodayKey() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function createDefaultState() {
  return {
    version: 2,
    initialized: false,
    playerName: 'Путешественник',
    mora: 120,
    stats: {
      affection: 5,
      calm: 75,
      karma: 18,
      fullness: 75,
      energy: 90
    },
    location: 'wangshu_room',
    unlockedLocations: ['wangshu_room', 'wangshu_balcony'],
    inventory: {
      almond_tofu: 1
    },
    ownedPermanent: [],
    equippedDecor: [],
    equippedAccessories: [],
    diary: ['intro_wanshu'],
    achievements: [],
    letterRead: false,
    counters: {
      karmaCleansed: 0,
      teaseStreak: 0,
      lastTeaseAt: 0
    },
    dailyDate: getTodayKey(),
    dailyAffectionGained: 0,
    dailyActionCounts: {},
    dailyFreeDishes: 0,
    dailyPassiveMora: 0,
    actionCooldowns: {},
    settings: {
      sound: true,
      ambient: true,
      timeMode: 'auto',
      weatherMode: 'auto'
    },
    autoWeather: {
      value: 'clear',
      updatedAt: Date.now()
    },
    daily: {
      streak: 0,
      lastClaimDate: ''
    },
    lastSeen: Date.now()
  };
}

export function ensureDailyReset(state) {
  const today = getTodayKey();
  if (state.dailyDate !== today) {
    state.dailyDate = today;
    state.dailyAffectionGained = 0;
    state.dailyActionCounts = {};
    state.dailyFreeDishes = 0;
    state.dailyPassiveMora = 0;
  }
  return state;
}

export function getAffectionTier(affection) {
  let current = AFFECTION_LEVELS[0];
  for (const lvl of AFFECTION_LEVELS) {
    if (affection >= lvl.min) current = lvl;
  }
  return current;
}

export function getAffectionLevelMultiplier(affection) {
  if (affection < 20) return 1.0;
  if (affection < 50) return 0.75;
  if (affection < 80) return 0.55;
  return 0.4;
}

export function applyAffectionGain(state, baseDelta, actionId = null) {
  ensureDailyReset(state);

  if (!baseDelta || baseDelta <= 0 || state.stats.affection >= 100) {
    return { gain: 0, limitReached: state.dailyAffectionGained >= DAILY_AFFECTION_HARD_CAP, repeatExhausted: false, slowed: false };
  }

  let repeatMult = 1.0;
  let repeatExhausted = false;
  if (actionId) {
    const prevCount = state.dailyActionCounts[actionId] || 0;
    const nextUse = prevCount + 1;
    state.dailyActionCounts[actionId] = nextUse;
    if (nextUse <= 2) {
      repeatMult = 1.0;
    } else if (nextUse <= 4) {
      repeatMult = 0.4;
    } else {
      repeatMult = 0;
      repeatExhausted = true;
    }
  }

  if (repeatExhausted) {
    return { gain: 0, limitReached: state.dailyAffectionGained >= DAILY_AFFECTION_HARD_CAP, repeatExhausted: true, slowed: false };
  }

  if (state.dailyAffectionGained >= DAILY_AFFECTION_HARD_CAP) {
    return { gain: 0, limitReached: true, repeatExhausted: false, slowed: false };
  }

  const levelMult = getAffectionLevelMultiplier(state.stats.affection);
  const dailyMult = state.dailyAffectionGained >= DAILY_AFFECTION_SOFT_CAP ? 0.5 : 1.0;
  const slowed = dailyMult < 1.0;

  let gain = baseDelta * levelMult * repeatMult * dailyMult;
  const remaining = Math.max(0, DAILY_AFFECTION_HARD_CAP - state.dailyAffectionGained);
  gain = Math.min(gain, remaining);
  gain = round2(gain);

  if (gain > 0) {
    state.stats.affection = clamp(round2(state.stats.affection + gain));
    state.dailyAffectionGained = round2(state.dailyAffectionGained + gain);
  }

  return {
    gain,
    limitReached: state.dailyAffectionGained >= DAILY_AFFECTION_HARD_CAP,
    repeatExhausted: false,
    slowed
  };
}

export function getActionCooldownRemaining(state, actionId) {
  const until = (state.actionCooldowns && state.actionCooldowns[actionId]) || 0;
  const diffMs = until - Date.now();
  return diffMs > 0 ? Math.ceil(diffMs / 1000) : 0;
}

export function setActionCooldown(state, actionId, seconds) {
  if (!state.actionCooldowns || typeof state.actionCooldowns !== 'object') {
    state.actionCooldowns = {};
  }
  if (seconds > 0) {
    state.actionCooldowns[actionId] = Date.now() + seconds * 1000;
  }
}

export function getResolvedTime(state) {
  if (state.settings.timeMode !== 'auto') return state.settings.timeMode;
  const h = new Date().getHours();
  if (h >= 6 && h < 11) return 'morning';
  if (h >= 11 && h < 17) return 'day';
  if (h >= 17 && h < 21) return 'sunset';
  return 'night';
}

export function getResolvedWeather(state) {
  if (state.settings.weatherMode !== 'auto') return state.settings.weatherMode;
  const now = Date.now();
  if (!state.autoWeather || now - state.autoWeather.updatedAt > 20 * 60 * 1000) {
    const pool = ['clear', 'clear', 'wind', 'rain', 'snow'];
    const picked = pool[Math.floor(Math.random() * pool.length)];
    state.autoWeather = { value: picked, updatedAt: now };
  }
  return state.autoWeather.value;
}

export function getDecorKarmaReduction(state) {
  const count = state.equippedDecor.length;
  return Math.min(0.5, count * 0.1);
}

export function loadState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw);
    return mergeWithDefaults(parsed);
  } catch (err) {
    console.warn('Не удалось загрузить сохранение, создано новое:', err);
    return createDefaultState();
  }
}

export function mergeWithDefaults(parsed) {
  const base = createDefaultState();
  const state = {
    ...base,
    ...parsed,
    stats: { ...base.stats, ...(parsed.stats || {}) },
    inventory: { ...base.inventory, ...(parsed.inventory || {}) },
    counters: { ...base.counters, ...(parsed.counters || {}) },
    settings: { ...base.settings, ...(parsed.settings || {}) },
    autoWeather: { ...base.autoWeather, ...(parsed.autoWeather || {}) },
    daily: { ...base.daily, ...(parsed.daily || {}) },
    dailyActionCounts: { ...(parsed.dailyActionCounts && typeof parsed.dailyActionCounts === 'object' ? parsed.dailyActionCounts : {}) },
    actionCooldowns: { ...(parsed.actionCooldowns && typeof parsed.actionCooldowns === 'object' ? parsed.actionCooldowns : {}) }
  };

  for (const key of Object.keys(state.stats)) {
    state.stats[key] = clamp(Number(state.stats[key]) || 0);
  }
  state.mora = Math.max(0, Number(state.mora) || 0);
  state.dailyAffectionGained = Math.max(0, Number(state.dailyAffectionGained) || 0);
  state.dailyFreeDishes = Math.max(0, Number(state.dailyFreeDishes) || 0);
  state.dailyPassiveMora = Math.max(0, Number(state.dailyPassiveMora) || 0);
  if (typeof state.dailyDate !== 'string' || !state.dailyDate) {
    state.dailyDate = getTodayKey();
  }

  if (!Array.isArray(state.unlockedLocations)) state.unlockedLocations = [...base.unlockedLocations];
  if (!Array.isArray(state.ownedPermanent)) state.ownedPermanent = [];
  if (!Array.isArray(state.equippedDecor)) state.equippedDecor = [];
  if (!Array.isArray(state.equippedAccessories)) state.equippedAccessories = [];
  if (!Array.isArray(state.diary)) state.diary = ['intro_wanshu'];
  if (!Array.isArray(state.achievements)) state.achievements = [];

  ensureDailyReset(state);
  return state;
}

export function saveState(state) {
  try {
    state.lastSeen = Date.now();
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn('Ошибка сохранения:', err);
  }
}

export function exportStateBase64(state) {
  const json = JSON.stringify(state);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function importStateBase64(code) {
  const clean = code.trim();
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const json = new TextDecoder().decode(bytes);
  const parsed = JSON.parse(json);
  if (!parsed || typeof parsed !== 'object' || !parsed.stats) {
    throw new Error('Неверный формат кода сохранения');
  }
  return mergeWithDefaults(parsed);
}

export function resetState() {
  localStorage.removeItem(SAVE_KEY);
  return createDefaultState();
}

export function applyOfflineProgress(state) {
  ensureDailyReset(state);
  const now = Date.now();
  const last = state.lastSeen || now;
  const elapsedMs = Math.max(0, now - last);
  const hours = Math.min(72, elapsedMs / (1000 * 60 * 60));

  if (hours < 0.05) {
    state.lastSeen = now;
    return null;
  }

  // Плавный баланс времени: Сытость -4.5%/ч, Энергия +9%/ч (восстанавливается на отдыхе), Карма мягко растёт
  const karmaFactor = 1 - getDecorKarmaReduction(state);
  const karmaGain = hours * 1.6 * karmaFactor;
  const fullnessLoss = hours * 4.5;
  const energyGain = hours * 9.0;
  const calmLoss = hours * (state.stats.karma > 70 ? 1.6 : 0.9);

  state.stats.karma = clamp(Math.round((state.stats.karma + karmaGain) * 10) / 10, 0, 95);
  state.stats.fullness = clamp(Math.round((state.stats.fullness - fullnessLoss) * 10) / 10, 12, 100);
  state.stats.energy = clamp(Math.round((state.stats.energy + energyGain) * 10) / 10, 0, 100);
  state.stats.calm = clamp(Math.round((state.stats.calm - calmLoss) * 10) / 10, 15, 100);

  // Привязанность не падает!
  state.lastSeen = now;
  saveState(state);

  if (hours >= 0.5) {
    return {
      hours: Math.round(hours * 10) / 10
    };
  }
  return null;
}

export function syncLocationUnlocks() {
  // Платные локации открываются игроком вручную за Привязанность + Мору
  return [];
}

export function unlockDiary(state, entryId) {
  if (!entryId) return false;
  if (!state.diary.includes(entryId)) {
    state.diary.push(entryId);
    return true;
  }
  return false;
}

export function grantAchievement(state, achId) {
  if (state.achievements.includes(achId)) return null;
  const ach = ACHIEVEMENTS.find((a) => a.id === achId);
  if (!ach) return null;
  state.achievements.push(achId);
  state.mora += ach.reward;
  return ach;
}

export function evaluatePassiveAchievements(state) {
  const unlocked = [];
  const decorCount = state.ownedPermanent.filter((id) => ITEMS[id]?.subtype === 'decor').length;
  const accCount = state.ownedPermanent.filter((id) => ITEMS[id]?.subtype === 'accessory').length;

  if (decorCount >= 3) {
    const a = grantAchievement(state, 'wangshu_cozy');
    if (a) unlocked.push(a);
  }
  if (accCount >= 3) {
    const a = grantAchievement(state, 'full_wardrobe');
    if (a) unlocked.push(a);
  }
  if (state.counters.karmaCleansed >= 5) {
    const a = grantAchievement(state, 'karma_tamer');
    if (a) unlocked.push(a);
  }
  if (state.unlockedLocations.length >= LOCATIONS.length) {
    const a = grantAchievement(state, 'traveler_li_yue');
    if (a) unlocked.push(a);
  }
  if (state.stats.affection >= 45) {
    unlockDiary(state, 'trust_moment');
    const a = grantAchievement(state, 'trust_earned');
    if (a) unlocked.push(a);
  }
  if (state.stats.affection >= 100) {
    unlockDiary(state, 'final_letter');
    const a = grantAchievement(state, 'unbreakable_bond');
    if (a) unlocked.push(a);
  }
  return unlocked;
}

export function canClaimDaily(state) {
  return state.daily.lastClaimDate !== getTodayKey();
}

export function claimDailyBonus(state) {
  const today = getTodayKey();
  if (state.daily.lastClaimDate === today) return null;

  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yKey = `${yesterdayDate.getFullYear()}-${String(yesterdayDate.getMonth() + 1).padStart(2, '0')}-${String(yesterdayDate.getDate()).padStart(2, '0')}`;

  if (state.daily.lastClaimDate === yKey) {
    state.daily.streak = Math.min(7, (state.daily.streak || 0) + 1);
  } else {
    state.daily.streak = 1;
  }
  state.daily.lastClaimDate = today;

  const rewards = [100, 130, 165, 205, 250, 300, 350];
  const reward = rewards[Math.min(rewards.length - 1, state.daily.streak - 1)];
  state.mora += reward;
  saveState(state);
  return { streak: state.daily.streak, reward };
}

export function formatDialogue(template, state) {
  return template.replace(/\{name\}/g, state.playerName || 'Путешественник');
}
