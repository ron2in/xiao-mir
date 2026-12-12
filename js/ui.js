import {
  ACTIONS,
  LOCATIONS,
  ITEMS,
  TIMES,
  WEATHERS,
  DIARY_ENTRIES,
  ACHIEVEMENTS,
  DIALOGUES,
  SECRET_LETTER
} from './data.js';
import {
  clamp,
  MINIGAME_ENERGY_COST,
  DAILY_AFFECTION_SOFT_CAP,
  DAILY_AFFECTION_HARD_CAP,
  ensureDailyReset,
  applyAffectionGain,
  getActionCooldownRemaining,
  setActionCooldown,
  getAffectionTier,
  getResolvedTime,
  getResolvedWeather,
  saveState,
  exportStateBase64,
  importStateBase64,
  resetState,
  syncLocationUnlocks,
  unlockDiary,
  grantAchievement,
  evaluatePassiveAchievements,
  canClaimDaily,
  claimDailyBonus,
  formatDialogue
} from './state.js';
import { MINIGAMES_LIST } from './minigames.js';

const TIME_LABELS = {
  morning: 'Утро',
  day: 'День',
  sunset: 'Закат',
  night: 'Ночь'
};

const WEATHER_LABELS = {
  clear: 'ясно',
  rain: 'дождь',
  snow: 'снегопад',
  wind: 'ветрено'
};

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export class GameUI {
  constructor({ getState, setState, renderer, sound, minigames }) {
    this.getState = getState;
    this.setState = setState;
    this.renderer = renderer;
    this.sound = sound;
    this.minigames = minigames;

    this.activeTab = 'actions';
    this.shopTab = 'food';
    this.menuTab = 'settings';
    this.speechTimer = null;
    this.toastTimer = null;
    this.actionCooldowns = {};

    this.els = {
      mora: document.getElementById('hud-mora'),
      bondLabel: document.getElementById('hud-bond-label'),
      location: document.getElementById('hud-location'),
      env: document.getElementById('hud-env'),
      dailyBtn: document.getElementById('btn-daily'),
      soundQuickBtn: document.getElementById('btn-sound-quick'),
      menuBtn: document.getElementById('btn-menu'),
      speechBubble: document.getElementById('speech-bubble'),
      speechText: document.getElementById('speech-text'),
      floatLayer: document.getElementById('float-layer'),
      tabContent: document.getElementById('tab-content'),
      navBtns: [...document.querySelectorAll('.nav-btn')],
      welcomeModal: document.getElementById('welcome-modal'),
      welcomeInput: document.getElementById('welcome-name-input'),
      welcomeStartBtn: document.getElementById('btn-welcome-start'),
      menuModal: document.getElementById('menu-modal'),
      menuCloseBtn: document.getElementById('btn-menu-close'),
      menuSubtabs: [...document.querySelectorAll('#menu-subtabs .subtab')],
      menuBody: document.getElementById('menu-body'),
      letterModal: document.getElementById('letter-modal'),
      letterBody: document.getElementById('letter-body'),
      letterCloseBtn: document.getElementById('btn-letter-close'),
      dailyStatusBar: document.getElementById('daily-status-bar'),
      toast: document.getElementById('toast')
    };

    this.bindEvents();
    this.startCooldownTicker();
  }

  startCooldownTicker() {
    setInterval(() => {
      if (this.activeTab !== 'actions') return;
      const s = this.getState();
      const btns = this.els.tabContent.querySelectorAll('[data-action]');
      let needRerender = false;
      btns.forEach((btn) => {
        const id = btn.dataset.action;
        const rem = getActionCooldownRemaining(s, id);
        const wasOnCd = btn.classList.contains('on-cooldown');
        const badge = btn.querySelector('.cd-badge');
        if (rem > 0) {
          btn.classList.add('on-cooldown');
          if (badge) {
            badge.textContent = `${rem}с`;
          } else {
            needRerender = true;
          }
        } else if (wasOnCd) {
          needRerender = true;
        }
      });
      if (needRerender) this.renderActiveTab();
    }, 1000);
  }

  bindEvents() {
    this.els.navBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound.playClick();
        this.activeTab = btn.dataset.tab;
        this.els.navBtns.forEach((b) => b.classList.toggle('active', b === btn));
        this.renderActiveTab();
      });
    });

    this.els.soundQuickBtn.addEventListener('click', () => {
      const s = this.getState();
      s.settings.sound = !s.settings.sound;
      this.sound.setConfig(s.settings.sound, s.settings.ambient, getResolvedWeather(s));
      if (s.settings.sound) this.sound.playClick();
      saveState(s);
      this.updateHUD();
      if (!this.els.menuModal.classList.contains('hidden') && this.menuTab === 'settings') {
        this.renderMenuBody();
      }
    });

    this.els.dailyBtn.addEventListener('click', () => {
      const s = this.getState();
      const res = claimDailyBonus(s);
      if (res) {
        this.sound.playSuccess();
        this.spawnFloat(`+${res.reward} ✦ (День ${res.streak})`, '#FDE68A');
        this.say(`С возвращением, ${s.playerName}. Вот ${res.reward} Моры за день ${res.streak}.`, false);
        this.updateAll();
      }
    });

    this.els.menuBtn.addEventListener('click', () => {
      this.sound.playClick();
      this.els.menuModal.classList.remove('hidden');
      this.renderMenuBody();
    });

    this.els.menuCloseBtn.addEventListener('click', () => {
      this.sound.playClick();
      this.els.menuModal.classList.add('hidden');
    });

    this.els.menuSubtabs.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound.playClick();
        this.menuTab = btn.dataset.menutab;
        this.els.menuSubtabs.forEach((b) => b.classList.toggle('active', b === btn));
        this.renderMenuBody();
      });
    });

    this.els.welcomeStartBtn.addEventListener('click', () => {
      const s = this.getState();
      const name = this.els.welcomeInput.value.trim() || 'Путешественник';
      s.playerName = name.slice(0, 20);
      s.initialized = true;
      saveState(s);
      this.sound.playAnemoDash();
      this.els.welcomeModal.classList.add('hidden');
      this.renderer.triggerAction('call_name');
      this.say(`…${s.playerName}. Запомню. Если понадобится моя помощь — зови.`);
      this.updateAll();
    });

    this.els.letterCloseBtn.addEventListener('click', () => {
      const s = this.getState();
      s.letterRead = true;
      saveState(s);
      this.sound.playChime(4);
      this.els.letterModal.classList.add('hidden');
      this.updateAll();
    });
  }

  openWelcomeIfNeeded() {
    const s = this.getState();
    if (!s.initialized) {
      this.els.welcomeInput.value = s.playerName || 'Путешественник';
      this.els.welcomeModal.classList.remove('hidden');
    }
  }

  openSecretLetter() {
    const s = this.getState();
    this.els.letterBody.textContent = formatDialogue(SECRET_LETTER, s);
    this.els.letterModal.classList.remove('hidden');
  }

  say(rawText, format = true) {
    const s = this.getState();
    const text = format ? formatDialogue(rawText, s) : rawText;
    this.els.speechText.textContent = text;
    this.els.speechBubble.classList.remove('hidden');
    // Перезапуск анимации
    this.els.speechBubble.style.animation = 'none';
    void this.els.speechBubble.offsetWidth;
    this.els.speechBubble.style.animation = '';

    clearTimeout(this.speechTimer);
    this.speechTimer = setTimeout(() => {
      this.els.speechBubble.classList.add('hidden');
    }, 5200);
  }

  showToast(msg) {
    this.els.toast.textContent = msg;
    this.els.toast.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.els.toast.classList.add('hidden');
    }, 3000);
  }

  spawnFloat(text, color = '#5EEAD4', px = null, py = null) {
    const el = document.createElement('div');
    el.className = 'float-badge';
    el.textContent = text;
    el.style.color = color;
    const xPct = px !== null ? px : 35 + Math.random() * 30;
    const yPct = py !== null ? py : 42 + Math.random() * 14;
    el.style.left = `${xPct}%`;
    el.style.top = `${yPct}%`;
    this.els.floatLayer.appendChild(el);
    setTimeout(() => el.remove(), 1400);
  }

  applyStatChanges(changes, options = {}) {
    const s = this.getState();
    ensureDailyReset(s);
    const prevAff = s.stats.affection;

    const affRes = applyAffectionGain(s, changes.affection || 0, options.actionId || null);

    if (changes.calm) s.stats.calm = clamp(Math.round((s.stats.calm + changes.calm) * 10) / 10);
    if (changes.karma) s.stats.karma = clamp(Math.round((s.stats.karma + changes.karma) * 10) / 10);
    if (changes.fullness) s.stats.fullness = clamp(Math.round((s.stats.fullness + changes.fullness) * 10) / 10);
    if (changes.energy) s.stats.energy = clamp(Math.round((s.stats.energy + changes.energy) * 10) / 10);
    if (changes.mora) s.mora = Math.max(0, s.mora + changes.mora);

    const unlockedLocs = syncLocationUnlocks(s);
    const unlockedAchs = evaluatePassiveAchievements(s);
    saveState(s);

    for (const loc of unlockedLocs) {
      this.showToast(`Открыта локация: ${loc.name}!`);
    }
    for (const ach of unlockedAchs) {
      this.showToast(`Достижение: ${ach.title} (+${ach.reward} Моры)`);
    }

    if (prevAff < 100 && s.stats.affection >= 100 && !s.letterRead) {
      setTimeout(() => this.openSecretLetter(), 700);
    }

    return affRes;
  }

  handleCanvasInteraction(hit) {
    if (hit.zone === 'head') {
      this.performPet();
    } else if (hit.zone === 'body') {
      this.sound.playError();
      this.renderer.triggerAction('grumpy');
      this.say(pick(DIALOGUES.poke_body));
    } else {
      this.sound.playClick();
    }
  }

  performPet() {
    const s = this.getState();
    const rem = getActionCooldownRemaining(s, 'pet');
    if (rem > 0) {
      this.sound.playClick();
      this.say(`Не так часто, {name}. Дай мне передохнуть (${rem}с).`);
      return;
    }

    const petAction = ACTIONS.find((a) => a.id === 'pet');
    setActionCooldown(s, 'pet', petAction ? petAction.cooldownSec : 20);

    if (s.stats.affection < 20) {
      this.sound.playError();
      this.renderer.triggerAction('grumpy');
      this.say(pick(DIALOGUES.pet_low));
      this.applyStatChanges({ calm: -2 });
    } else if (s.stats.affection < 60) {
      this.sound.playChime(2);
      this.renderer.triggerAction('blush');
      const affRes = this.applyStatChanges({ affection: 1.0, calm: 5 }, { actionId: 'pet' });
      this.say(affRes.repeatExhausted
        ? pick(DIALOGUES.repeat_exhausted)
        : (affRes.limitReached && affRes.gain === 0 && s.stats.affection < 100)
          ? pick(DIALOGUES.daily_limit_reached)
          : pick(DIALOGUES.pet_mid));
      if (affRes.gain > 0) this.spawnFloat(`+${affRes.gain}% Связи`, '#5EEAD4');
    } else {
      this.sound.playHeart();
      this.renderer.triggerAction('happy');
      const affRes = this.applyStatChanges({ affection: 1.5, calm: 8, karma: -2 }, { actionId: 'pet' });
      this.say(affRes.repeatExhausted
        ? pick(DIALOGUES.repeat_exhausted)
        : (affRes.limitReached && affRes.gain === 0 && s.stats.affection < 100)
          ? pick(DIALOGUES.daily_limit_reached)
          : pick(DIALOGUES.pet_high));
      if (affRes.gain > 0) this.spawnFloat(`+${affRes.gain}% Связи`, '#5EEAD4');
    }
    this.updateAll();
  }

  handleAction(actionId) {
    const s = this.getState();
    const action = ACTIONS.find((a) => a.id === actionId);
    if (!action) return;

    // Заблокировано по Привязанности -> каноничный сдержанный отказ
    if (s.stats.affection < action.reqBond) {
      this.sound.playError();
      this.renderer.triggerAction('grumpy');
      this.say(pick(DIALOGUES.locked_refusal));
      return;
    }

    if (actionId === 'pet') {
      this.performPet();
      return;
    }

    const rem = getActionCooldownRemaining(s, actionId);
    if (rem > 0) {
      this.sound.playClick();
      this.showToast(`Подожди ещё ${rem}с перед этим действием`);
      return;
    }

    setActionCooldown(s, actionId, action.cooldownSec || 20);
    const now = Date.now();
    let defaultLine = '';
    let affRes = { gain: 0, limitReached: false, repeatExhausted: false };

    if (actionId === 'call_name') {
      this.sound.playAnemoDash();
      this.renderer.triggerAction('call_name');
      defaultLine = pick(DIALOGUES.call_name);
      affRes = this.applyStatChanges({ calm: 4, affection: action.baseAffection }, { actionId });
    } else if (actionId === 'sit_silence') {
      this.sound.playChime(0);
      this.renderer.triggerAction('sit_silence');
      defaultLine = pick(DIALOGUES.sit_silence);
      affRes = this.applyStatChanges({ calm: 10, energy: 4, affection: action.baseAffection, karma: -3 }, { actionId });
      this.spawnFloat('+10% Спокойствия', '#38BDF8');
    } else if (actionId === 'talk') {
      this.sound.playChime(2);
      this.renderer.triggerAction('calm');
      const roll = Math.random();
      if (s.stats.karma > 70 && roll < 0.55) {
        defaultLine = pick(DIALOGUES.talk_karma_high);
      } else if (roll < 0.28) {
        defaultLine = DIALOGUES.talk_location[s.location];
      } else if (roll < 0.48) {
        defaultLine = DIALOGUES.talk_weather[getResolvedWeather(s)];
      } else if (s.stats.affection >= 75) {
        defaultLine = pick(DIALOGUES.talk_high);
      } else if (s.stats.affection >= 25) {
        defaultLine = pick(DIALOGUES.talk_mid);
      } else {
        defaultLine = pick(DIALOGUES.talk_low);
      }
      affRes = this.applyStatChanges({ calm: 5, affection: action.baseAffection }, { actionId });
    } else if (actionId === 'soothe_karma') {
      this.sound.playFluteNote(2, 0.7);
      this.renderer.triggerAction('soothe_karma');
      defaultLine = pick(DIALOGUES.soothe_karma);
      s.counters.karmaCleansed = (s.counters.karmaCleansed || 0) + 1;
      affRes = this.applyStatChanges({ karma: -14, calm: 8, energy: -4, affection: action.baseAffection }, { actionId });
      this.spawnFloat('−14% Кармы', '#C084FC');
    } else if (actionId === 'tease') {
      if (now - (s.counters.lastTeaseAt || 0) < 45000) {
        s.counters.teaseStreak = (s.counters.teaseStreak || 0) + 1;
      } else {
        s.counters.teaseStreak = 1;
      }
      s.counters.lastTeaseAt = now;

      if (s.counters.teaseStreak >= 4) {
        this.sound.playError();
        this.renderer.triggerAction('grumpy');
        defaultLine = pick(DIALOGUES.tease_spam);
        affRes = this.applyStatChanges({ calm: -4 });
      } else {
        this.sound.playChime(3);
        this.renderer.triggerAction(s.stats.affection >= 45 ? 'blush' : 'grumpy');
        defaultLine = pick(DIALOGUES.tease);
        affRes = this.applyStatChanges({ affection: action.baseAffection }, { actionId });
      }
    } else if (actionId === 'hold_hand') {
      this.sound.playHeart();
      this.renderer.triggerAction('blush');
      defaultLine = pick(DIALOGUES.hold_hand);
      affRes = this.applyStatChanges({ affection: action.baseAffection, calm: 9, karma: -4 }, { actionId });
    } else if (actionId === 'hug') {
      this.sound.playHeart();
      this.renderer.triggerAction('blush');
      defaultLine = pick(DIALOGUES.hug);
      affRes = this.applyStatChanges({ affection: action.baseAffection, calm: 12, karma: -6 }, { actionId });
    } else if (actionId === 'not_alone') {
      this.sound.playSuccess();
      this.renderer.triggerAction('happy');
      defaultLine = pick(DIALOGUES.not_alone);
      affRes = this.applyStatChanges({ affection: action.baseAffection, calm: 16, karma: -10 }, { actionId });
      this.spawnFloat('−10% Кармы', '#C084FC');
    } else if (actionId === 'release_lantern') {
      this.sound.playSuccess();
      this.renderer.triggerAction('lantern');
      defaultLine = pick(DIALOGUES.release_lantern);
      affRes = this.applyStatChanges({ affection: action.baseAffection, calm: 15, karma: -8 }, { actionId });
      this.spawnFloat('🏮 В небо!', '#FDE68A');
    }

    if (affRes.repeatExhausted) {
      this.say(pick(DIALOGUES.repeat_exhausted));
    } else if (affRes.limitReached && affRes.gain === 0 && s.stats.affection < 100) {
      this.say(pick(DIALOGUES.daily_limit_reached));
    } else {
      this.say(defaultLine);
      if (affRes.gain > 0) {
        this.spawnFloat(`+${affRes.gain}% Связи`, '#5EEAD4');
      }
    }

    this.updateAll();
  }

  useBagItem(itemId) {
    const s = this.getState();
    const item = ITEMS[itemId];
    if (!item || !(s.inventory[itemId] > 0)) return;

    if (item.tab === 'food' && s.stats.fullness >= 90) {
      this.sound.playError();
      this.renderer.triggerAction('calm');
      this.say(pick(DIALOGUES.not_hungry));
      return;
    }

    s.inventory[itemId]--;
    if (s.inventory[itemId] <= 0) delete s.inventory[itemId];

    if (item.tab === 'food') {
      const isFav = itemId === 'almond_tofu' || itemId === 'sweet_dream';
      this.sound.playSuccess();
      this.renderer.triggerAction('eat', { icon: item.icon, happy: isFav });
      const pool = DIALOGUES.feed[itemId] || DIALOGUES.feed.default;
      this.say(pick(pool));

      if (itemId === 'almond_tofu') {
        unlockDiary(s, 'first_tofu');
        const a = grantAchievement(s, 'first_tofu');
        if (a) this.showToast(`Достижение: ${a.title} (+${a.reward} Моры)`);
      } else if (itemId === 'sweet_dream') {
        const a = grantAchievement(s, 'sweet_dreamer');
        if (a) this.showToast(`Достижение: ${a.title} (+${a.reward} Моры)`);
      } else if (itemId === 'snowball') {
        unlockDiary(s, 'snow_memory');
        const a = grantAchievement(s, 'snow_dinner');
        if (a) this.showToast(`Достижение: ${a.title} (+${a.reward} Моры)`);
      }

      const affRes = this.applyStatChanges(item.effects);
      this.spawnFloat(affRes.gain > 0 ? `${item.icon} +${affRes.gain}% Связи` : `${item.icon} Принято`, '#FDE68A');
    } else if (item.tab === 'gift') {
      this.sound.playHeart();
      if (itemId === 'sky_lantern') {
        this.renderer.triggerAction('lantern');
      } else {
        this.renderer.triggerAction('blush');
      }
      this.say(DIALOGUES.gift[itemId] || 'Спасибо. Я сохраню это.');
      if (item.diaryId) unlockDiary(s, item.diaryId);
      const affRes = this.applyStatChanges(item.effects);
      this.spawnFloat(affRes.gain > 0 ? `${item.icon} +${affRes.gain}% Связи` : `${item.icon} Подарок принят`, '#5EEAD4');
    }

    this.updateAll();
  }

  buyItem(itemId) {
    const s = this.getState();
    const item = ITEMS[itemId];
    if (!item) return;

    if (item.snowOnly && getResolvedWeather(s) !== 'snow') {
      this.sound.playError();
      this.showToast('Комочек снега можно взять только во время снегопада!');
      return;
    }

    if (item.tab === 'style') {
      if (s.ownedPermanent.includes(itemId)) {
        this.togglePermanent(itemId);
        return;
      }
      if (s.mora < item.price) {
        this.sound.playError();
        this.showToast('Недостаточно Моры!');
        return;
      }
      s.mora -= item.price;
      s.ownedPermanent.push(itemId);
      if (item.subtype === 'decor') s.equippedDecor.push(itemId);
      else s.equippedAccessories.push(itemId);

      this.sound.playSuccess();
      this.showToast(`Приобретено: ${item.name}`);
      if (item.subtype === 'decor' && s.location !== 'wangshu_room') {
        this.say('Этот декор украсит нашу комнату в «Ваншу».');
      } else {
        this.say('Хм… выглядит гармонично.');
      }
      this.applyStatChanges({});
      this.updateAll();
      return;
    }

    // Ограничение: бесплатный снежок берётся по 1, если нет в сумке, чтобы не набивать 999
    if (itemId === 'snowball' && (s.inventory.snowball || 0) >= 3) {
      this.showToast('В сумке уже достаточно снега — угости Сяо!');
      return;
    }

    if (s.mora < item.price) {
      this.sound.playError();
      this.showToast('Недостаточно Моры! Сыграй в мини-игры.');
      return;
    }

    s.mora -= item.price;
    s.inventory[itemId] = (s.inventory[itemId] || 0) + 1;
    this.sound.playChime(4);
    saveState(s);
    this.showToast(`${item.icon} ${item.name} добавлено в сумку`);
    this.updateAll();
  }

  togglePermanent(itemId) {
    const s = this.getState();
    const item = ITEMS[itemId];
    if (!item) return;
    const list = item.subtype === 'decor' ? s.equippedDecor : s.equippedAccessories;
    const idx = list.indexOf(itemId);
    if (idx >= 0) list.splice(idx, 1);
    else list.push(itemId);
    this.sound.playClick();
    saveState(s);
    this.updateAll();
  }

  selectOrUnlockLocation(locId) {
    const s = this.getState();
    const loc = LOCATIONS.find((l) => l.id === locId);
    if (!loc) return;

    if (s.unlockedLocations.includes(locId)) {
      s.location = locId;
      this.sound.playAnemoDash();
      this.renderer.triggerAction('call_name');
      this.say(DIALOGUES.talk_location[locId] || 'Я рядом.');
      saveState(s);
      this.updateAll();
      return;
    }

    if (s.stats.affection < loc.unlockBond) {
      this.sound.playError();
      this.showToast(`Нужно достичь ${loc.unlockBond}% Привязанности.`);
      return;
    }

    if (s.mora < loc.unlockMora) {
      this.sound.playError();
      this.showToast(`Недостаточно Моры! Нужно ${loc.unlockMora} ✦.`);
      return;
    }

    s.mora -= loc.unlockMora;
    s.unlockedLocations.push(locId);
    s.location = locId;
    this.sound.playSuccess();
    this.renderer.triggerAction('call_name');
    this.say(DIALOGUES.talk_location[locId] || 'Путь открыт.');
    this.applyStatChanges({});
    this.updateAll();
  }

  canStartMinigame() {
    const s = this.getState();
    ensureDailyReset(s);
    if (s.stats.energy < MINIGAME_ENERGY_COST) {
      this.sound.playError();
      this.showToast(`Сяо нужно отдохнуть (требуется ⚡ ${MINIGAME_ENERGY_COST} Энергии).`);
      return false;
    }
    s.stats.energy = clamp(Math.round((s.stats.energy - MINIGAME_ENERGY_COST) * 10) / 10);
    saveState(s);
    this.updateAll();
    return true;
  }

  handleMinigameComplete(result) {
    const s = this.getState();
    ensureDailyReset(s);
    const changes = {
      mora: result.mora || 0,
      calm: result.calmDelta || 0,
      karma: result.karmaDelta || 0,
      affection: result.affectionDelta || 0
    };

    if (result.karmaCleansed) {
      s.counters.karmaCleansed = (s.counters.karmaCleansed || 0) + 1;
    }
    if (result.usedFreeDish) {
      s.dailyFreeDishes = (s.dailyFreeDishes || 0) + 1;
    }
    if (result.rewardItem) {
      s.inventory[result.rewardItem] = (s.inventory[result.rewardItem] || 0) + 1;
    }
    if (result.perfectCook) {
      const a = grantAchievement(s, 'master_chef');
      if (a) this.showToast(`Достижение: ${a.title} (+${a.reward} Моры)`);
    }
    if (result.perfectFlute) {
      unlockDiary(s, 'flute_song');
      const a = grantAchievement(s, 'flute_virtuoso');
      if (a) this.showToast(`Достижение: ${a.title} (+${a.reward} Моры)`);
    }
    if ((result.lanternScore || 0) >= 12) {
      const a = grantAchievement(s, 'lantern_keeper');
      if (a) this.showToast(`Достижение: ${a.title} (+${a.reward} Моры)`);
    }

    this.applyStatChanges(changes);
    this.updateAll();
  }

  updateHUD() {
    const s = this.getState();
    ensureDailyReset(s);
    this.els.mora.textContent = String(Math.floor(s.mora));
    this.els.bondLabel.textContent = getAffectionTier(s.stats.affection).name;

    const loc = LOCATIONS.find((l) => l.id === s.location) || LOCATIONS[0];
    this.els.location.textContent = loc.name;
    const tLabel = TIME_LABELS[getResolvedTime(s)] || 'Ночь';
    const wLabel = WEATHER_LABELS[getResolvedWeather(s)] || 'ясно';
    this.els.env.textContent = `${tLabel}, ${wLabel}`;

    this.els.dailyBtn.classList.toggle('hidden', !canClaimDaily(s));
    this.els.soundQuickBtn.textContent = s.settings.sound ? '🔊' : '🔇';

    const map = [
      ['affection', s.stats.affection, false],
      ['calm', s.stats.calm, s.stats.calm < 25],
      ['karma', s.stats.karma, s.stats.karma > 70],
      ['fullness', s.stats.fullness, s.stats.fullness < 25],
      ['energy', s.stats.energy, s.stats.energy < MINIGAME_ENERGY_COST]
    ];

    for (const [key, val, warn] of map) {
      const rounded = Math.round(val);
      const valEl = document.getElementById(`val-${key}`);
      const barEl = document.getElementById(`bar-${key}`);
      const itemEl = document.querySelector(`.stat-item[data-stat="${key}"]`);
      if (valEl) valEl.textContent = `${rounded}%`;
      if (barEl) barEl.style.width = `${clamp(rounded)}%`;
      if (itemEl) itemEl.classList.toggle('warning', Boolean(warn));
    }

    const bar = this.els.dailyStatusBar;
    if (bar) {
      if (s.stats.affection >= 100 || s.dailyAffectionGained < DAILY_AFFECTION_SOFT_CAP) {
        bar.classList.add('hidden');
        bar.classList.remove('capped');
      } else if (s.dailyAffectionGained >= DAILY_AFFECTION_HARD_CAP) {
        bar.classList.remove('hidden');
        bar.classList.add('capped');
        bar.textContent = `🌙 Сяо на сегодня насытился общением (+${s.dailyAffectionGained.toFixed(1)} / ${DAILY_AFFECTION_HARD_CAP}% за день)`;
      } else {
        bar.classList.remove('hidden', 'capped');
        bar.textContent = `✨ Порог близости на сегодня: +${s.dailyAffectionGained.toFixed(1)} / ${DAILY_AFFECTION_HARD_CAP}% (рост ×0.5)`;
      }
    }
  }

  renderActiveTab() {
    const s = this.getState();
    ensureDailyReset(s);
    const container = this.els.tabContent;

    if (this.activeTab === 'actions') {
      const baseActions = ACTIONS.filter((a) => a.group === 'base');
      const bondActions = ACTIONS.filter((a) => a.group === 'bond');
      const renderActionBtn = (a, isBondGroup) => {
        const locked = isBondGroup && s.stats.affection < a.reqBond;
        const rem = locked ? 0 : getActionCooldownRemaining(s, a.id);
        const onCd = rem > 0;
        const subText = locked ? `От ${a.reqBond}% связи` : (isBondGroup ? 'Доступно' : a.sub);
        return `
          <button type="button" class="card-btn ${locked ? 'locked' : ''} ${onCd ? 'on-cooldown' : ''}" data-action="${a.id}">
            <span class="card-icon">${locked ? '🔒' : a.icon}</span>
            <span class="card-text">
              <span class="card-title">${a.title}${onCd ? `<span class="cd-badge">${rem}с</span>` : ''}</span>
              <span class="card-sub">${subText}</span>
            </span>
          </button>
        `;
      };

      container.innerHTML = `
        <div class="section-heading">
          <span>Общение и забота</span>
          <span class="section-hint">Сегодня: ${s.dailyAffectionGained.toFixed(1)}/${DAILY_AFFECTION_HARD_CAP}%</span>
        </div>
        <div class="action-grid">
          ${baseActions.map((a) => renderActionBtn(a, false)).join('')}
        </div>
        <div class="section-heading">
          <span>Близость и доверие</span>
          <span class="section-hint">Открываются с привязанностью</span>
        </div>
        <div class="action-grid">
          ${bondActions.map((a) => renderActionBtn(a, true)).join('')}
        </div>
      `;
      container.querySelectorAll('[data-action]').forEach((btn) => {
        btn.addEventListener('click', () => this.handleAction(btn.dataset.action));
      });
    } else if (this.activeTab === 'bag') {
      const entries = Object.entries(s.inventory).filter(([, count]) => count > 0);
      if (entries.length === 0) {
        container.innerHTML = `
          <div class="empty-state">
            Сумка пока пуста.<br><br>
            Загляни в <strong>Магазин</strong> за угощениями и подарками или приготовь блюдо в мини-игре <strong>«Готовка в Ли Юэ»</strong>!
          </div>
        `;
        return;
      }
      container.innerHTML = `
        <div class="section-heading">
          <span>Еда и подарки в сумке</span>
          <span class="section-hint">Выбери, чтобы вручить Сяо</span>
        </div>
        <div class="list-stack">
          ${entries.map(([id, count]) => {
            const item = ITEMS[id];
            if (!item) return '';
            const btnLabel = item.tab === 'food' ? 'Угостить' : 'Подарить';
            return `
              <div class="item-row">
                <div class="item-left">
                  <span class="card-icon">${item.icon}</span>
                  <div class="card-text">
                    <span class="card-title">${item.name} ×${count}</span>
                    <div class="item-desc">${item.desc}</div>
                  </div>
                </div>
                <button type="button" class="pill-btn gold" data-use="${id}">${btnLabel}</button>
              </div>
            `;
          }).join('')}
        </div>
      `;
      container.querySelectorAll('[data-use]').forEach((btn) => {
        btn.addEventListener('click', () => this.useBagItem(btn.dataset.use));
      });
    } else if (this.activeTab === 'locations') {
      container.innerHTML = `
        <div class="section-heading">
          <span>Места Ли Юэ</span>
          <span class="section-hint">${s.unlockedLocations.length} / ${LOCATIONS.length}</span>
        </div>
        <div class="list-stack">
          ${LOCATIONS.map((loc) => {
            const unlocked = s.unlockedLocations.includes(loc.id);
            const isCurrent = s.location === loc.id;
            return `
              <div class="item-row ${isCurrent ? 'active-loc' : ''}">
                <div class="item-left">
                  <span class="card-icon">${unlocked ? loc.icon : '🔒'}</span>
                  <div class="card-text">
                    <span class="card-title">${loc.name}</span>
                    <div class="item-desc">${loc.desc}</div>
                  </div>
                </div>
                <div class="item-action">
                  ${isCurrent
                    ? `<span class="pill-btn muted">Здесь</span>`
                    : unlocked
                      ? `<button type="button" class="pill-btn" data-loc="${loc.id}">Перейти</button>`
                      : s.stats.affection < loc.unlockBond
                        ? `<button type="button" class="pill-btn muted" data-loc="${loc.id}">🔒 Связь ${loc.unlockBond}%</button>`
                        : `<button type="button" class="pill-btn gold" data-loc="${loc.id}">${loc.unlockMora} ✦</button>`
                  }
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
      container.querySelectorAll('[data-loc]').forEach((btn) => {
        btn.addEventListener('click', () => this.selectOrUnlockLocation(btn.dataset.loc));
      });
    } else if (this.activeTab === 'games') {
      const hasEnergy = s.stats.energy >= MINIGAME_ENERGY_COST;
      container.innerHTML = `
        <div class="section-heading">
          <span>Занятия и тренировки</span>
          <span class="section-hint">${hasEnergy ? `Стоимость: ⚡ ${MINIGAME_ENERGY_COST}` : 'Сяо нужно отдохнуть (⚡ < 18)'}</span>
        </div>
        <div class="list-stack">
          ${MINIGAMES_LIST.map((g) => `
            <div class="item-row">
              <div class="item-left">
                <span class="card-icon">${g.icon}</span>
                <div class="card-text">
                  <span class="card-title">${g.title}</span>
                  <div class="item-desc">${hasEnergy ? g.desc : 'Сяо устал — отдохни или покорми его для восстановления ⚡ Энергии.'}</div>
                </div>
              </div>
              <button type="button" class="pill-btn" data-game="${g.id}" ${hasEnergy ? '' : 'disabled'}>Играть (⚡ -${MINIGAME_ENERGY_COST})</button>
            </div>
          `).join('')}
        </div>
      `;
      container.querySelectorAll('[data-game]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.sound.playClick();
          this.minigames.open(btn.dataset.game);
        });
      });
    } else if (this.activeTab === 'shop') {
      const weather = getResolvedWeather(s);
      const list = Object.values(ITEMS).filter((it) => it.tab === this.shopTab);

      container.innerHTML = `
        <div class="subtabs">
          <button type="button" class="subtab ${this.shopTab === 'food' ? 'active' : ''}" data-shoptab="food">Еда Ли Юэ</button>
          <button type="button" class="subtab ${this.shopTab === 'gift' ? 'active' : ''}" data-shoptab="gift">Подарки</button>
          <button type="button" class="subtab ${this.shopTab === 'style' ? 'active' : ''}" data-shoptab="style">Уют и стиль</button>
        </div>
        <div class="list-stack">
          ${list.map((it) => {
            if (it.tab === 'style') {
              const owned = s.ownedPermanent.includes(it.id);
              const active = s.equippedDecor.includes(it.id) || s.equippedAccessories.includes(it.id);
              const btnText = !owned
                ? `${it.price} ✦`
                : active
                  ? (it.subtype === 'decor' ? 'В комнате ✓' : 'Надето ✓')
                  : (it.subtype === 'decor' ? 'Поставить' : 'Надеть');
              return `
                <div class="item-row">
                  <div class="item-left">
                    <span class="card-icon">${it.icon}</span>
                    <div class="card-text">
                      <span class="card-title">${it.name}</span>
                      <div class="item-desc">${it.desc}</div>
                    </div>
                  </div>
                  <button type="button" class="pill-btn ${owned ? (active ? '' : 'muted') : 'gold'}" data-buy="${it.id}">${btnText}</button>
                </div>
              `;
            }

            const snowBlocked = it.snowOnly && weather !== 'snow';
            const inBag = s.inventory[it.id] || 0;
            return `
              <div class="item-row">
                <div class="item-left">
                  <span class="card-icon">${it.icon}</span>
                  <div class="card-text">
                    <span class="card-title">${it.name} ${inBag > 0 ? `<small style="color:var(--anemo)">(в сумке: ${inBag})</small>` : ''}</span>
                    <div class="item-desc">${it.desc}</div>
                  </div>
                </div>
                <button type="button" class="pill-btn gold" data-buy="${it.id}" ${snowBlocked ? 'disabled' : ''}>
                  ${snowBlocked ? 'Нужен снег' : (it.price === 0 ? 'Бесплатно' : `${it.price} ✦`)}
                </button>
              </div>
            `;
          }).join('')}
        </div>
      `;

      container.querySelectorAll('[data-shoptab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.sound.playClick();
          this.shopTab = btn.dataset.shoptab;
          this.renderActiveTab();
        });
      });

      container.querySelectorAll('[data-buy]').forEach((btn) => {
        btn.addEventListener('click', () => this.buyItem(btn.dataset.buy));
      });
    }
  }

  renderMenuBody() {
    const s = this.getState();
    const body = this.els.menuBody;

    if (this.menuTab === 'settings') {
      body.innerHTML = `
        <div class="setting-block">
          <label class="field-label" for="set-name">Имя спутника</label>
          <div class="btn-row">
            <input type="text" id="set-name" class="text-input" style="flex:1;" maxlength="20" value="${escapeHtml(s.playerName)}">
            <button type="button" class="pill-btn" id="btn-save-name">Сохранить</button>
          </div>
        </div>

        <div class="setting-block">
          <div class="setting-row">
            <span>Звуковые эффекты</span>
            <button type="button" class="pill-btn ${s.settings.sound ? '' : 'muted'}" id="btn-toggle-sound">${s.settings.sound ? 'Вкл' : 'Выкл'}</button>
          </div>
          <div class="setting-row">
            <span>Мягкий эмбиент (ветер/дождь)</span>
            <button type="button" class="pill-btn ${s.settings.ambient ? '' : 'muted'}" id="btn-toggle-ambient">${s.settings.ambient ? 'Вкл' : 'Выкл'}</button>
          </div>
          <div class="setting-row">
            <span>Время суток</span>
            <select id="set-time" class="select-input" style="width:auto;">
              ${TIMES.map((t) => `<option value="${t.id}" ${s.settings.timeMode === t.id ? 'selected' : ''}>${t.label}</option>`).join('')}
            </select>
          </div>
          <div class="setting-row">
            <span>Погода</span>
            <select id="set-weather" class="select-input" style="width:auto;">
              ${WEATHERS.map((w) => `<option value="${w.id}" ${s.settings.weatherMode === w.id ? 'selected' : ''}>${w.label}</option>`).join('')}
            </select>
          </div>
        </div>

        <div class="setting-block">
          <label class="field-label">Резервная копия сохранения (Base64)</label>
          <div class="btn-row" style="margin-bottom:8px;">
            <button type="button" class="pill-btn gold" id="btn-export">Экспорт сохранения</button>
            <button type="button" class="pill-btn" id="btn-import">Импорт сохранения</button>
            <button type="button" class="danger-btn" id="btn-reset">Сброс прогресса</button>
          </div>
          <textarea id="save-code-box" class="text-input" rows="2" placeholder="Здесь появится код экспорта или вставьте код для импорта…" style="font-size:11px; resize:vertical;"></textarea>
        </div>
      `;

      body.querySelector('#btn-save-name').addEventListener('click', () => {
        const val = body.querySelector('#set-name').value.trim() || 'Путешественник';
        s.playerName = val.slice(0, 20);
        saveState(s);
        this.sound.playChime(2);
        this.showToast(`Имя обновлено: ${s.playerName}`);
      });

      body.querySelector('#btn-toggle-sound').addEventListener('click', () => {
        s.settings.sound = !s.settings.sound;
        this.sound.setConfig(s.settings.sound, s.settings.ambient, getResolvedWeather(s));
        if (s.settings.sound) this.sound.playClick();
        saveState(s);
        this.updateHUD();
        this.renderMenuBody();
      });

      body.querySelector('#btn-toggle-ambient').addEventListener('click', () => {
        s.settings.ambient = !s.settings.ambient;
        this.sound.setConfig(s.settings.sound, s.settings.ambient, getResolvedWeather(s));
        this.sound.playClick();
        saveState(s);
        this.renderMenuBody();
      });

      body.querySelector('#set-time').addEventListener('change', (e) => {
        s.settings.timeMode = e.target.value;
        this.sound.playClick();
        saveState(s);
        this.updateHUD();
      });

      body.querySelector('#set-weather').addEventListener('change', (e) => {
        s.settings.weatherMode = e.target.value;
        this.sound.setConfig(s.settings.sound, s.settings.ambient, getResolvedWeather(s));
        this.sound.playClick();
        saveState(s);
        this.updateAll();
      });

      const codeBox = body.querySelector('#save-code-box');
      body.querySelector('#btn-export').addEventListener('click', async () => {
        const code = exportStateBase64(s);
        codeBox.value = code;
        try {
          await navigator.clipboard.writeText(code);
          this.showToast('Код сохранения скопирован в буфер обмена!');
        } catch {
          codeBox.select();
          this.showToast('Код создан в поле ниже — скопируй его вручную.');
        }
        this.sound.playSuccess();
      });

      body.querySelector('#btn-import').addEventListener('click', () => {
        const code = codeBox.value.trim();
        if (!code) {
          this.showToast('Вставь Base64-код сохранения в поле ниже.');
          return;
        }
        try {
          const loaded = importStateBase64(code);
          loaded.initialized = true;
          this.setState(loaded);
          saveState(loaded);
          this.sound.setConfig(loaded.settings.sound, loaded.settings.ambient, getResolvedWeather(loaded));
          this.sound.playSuccess();
          this.showToast('Сохранение успешно загружено!');
          this.updateAll();
          this.renderMenuBody();
        } catch (err) {
          this.sound.playError();
          this.showToast('Ошибка: некорректный код сохранения.');
        }
      });

      let confirmReset = false;
      const resetBtn = body.querySelector('#btn-reset');
      resetBtn.addEventListener('click', () => {
        if (!confirmReset) {
          confirmReset = true;
          resetBtn.textContent = 'Нажми ещё раз для сброса!';
          setTimeout(() => {
            confirmReset = false;
            if (resetBtn.isConnected) resetBtn.textContent = 'Сброс прогресса';
          }, 4000);
          return;
        }
        const fresh = resetState();
        this.setState(fresh);
        this.sound.playError();
        this.els.menuModal.classList.add('hidden');
        this.openWelcomeIfNeeded();
        this.updateAll();
      });
    } else if (this.menuTab === 'diary') {
      const hasLetter = s.stats.affection >= 100 || s.diary.includes('final_letter');
      body.innerHTML = `
        ${hasLetter ? `
          <div class="setting-block" style="text-align:center;">
            <button type="button" class="primary-btn full-width" id="btn-open-letter">📜 Открыть письмо Сяо (100% Связи)</button>
          </div>
        ` : ''}
        ${DIARY_ENTRIES.map((entry) => {
          const unlocked = s.diary.includes(entry.id);
          return `
            <div class="diary-card ${unlocked ? '' : 'locked'}">
              <div class="diary-title">${unlocked ? '📖 ' + entry.title : '🔒 Скрытое воспоминание'}</div>
              <div class="diary-text">${unlocked ? escapeHtml(formatDialogue(entry.text, s)) : 'Продолжай заботиться о Сяо и дарить ему подарки, чтобы открыть эту запись.'}</div>
            </div>
          `;
        }).join('')}
      `;
      const letterBtn = body.querySelector('#btn-open-letter');
      if (letterBtn) {
        letterBtn.addEventListener('click', () => {
          this.els.menuModal.classList.add('hidden');
          this.openSecretLetter();
        });
      }
    } else if (this.menuTab === 'achievements') {
      body.innerHTML = `
        <div class="section-heading" style="margin-top:0;">
          <span>Достижения</span>
          <span class="section-hint">${s.achievements.length} / ${ACHIEVEMENTS.length}</span>
        </div>
        <div class="list-stack">
          ${ACHIEVEMENTS.map((a) => {
            const unlocked = s.achievements.includes(a.id);
            return `
              <div class="item-row" style="opacity:${unlocked ? 1 : 0.6};">
                <div class="item-left">
                  <span class="card-icon">${unlocked ? a.icon : '🔒'}</span>
                  <div class="card-text">
                    <span class="card-title">${a.title}</span>
                    <div class="item-desc">${a.desc}</div>
                  </div>
                </div>
                <span class="pill-btn ${unlocked ? '' : 'muted'}">${unlocked ? '✓' : `+${a.reward} ✦`}</span>
              </div>
            `;
          }).join('')}
        </div>
      `;
    }
  }

  updateAll() {
    this.updateHUD();
    this.renderActiveTab();
  }
}
