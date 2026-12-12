export const MINIGAMES_LIST = [
  {
    id: 'karma_purge',
    title: 'Очищение от кармы',
    icon: '⚔️',
    desc: 'Рассекай сгустки кармы Анемо-рывками. Не задевай кристальных бабочек!',
    rewardHint: 'Мора и −Карма'
  },
  {
    id: 'cooking',
    title: 'Готовка в Ли Юэ',
    icon: '🍳',
    desc: 'Останови бегунок в золотой зоне, чтобы приготовить «Сладкий сон» или тофу.',
    rewardHint: 'Блюдо и Мора'
  },
  {
    id: 'flute',
    title: 'Мелодия флейты',
    icon: '🎋',
    desc: 'Запомни и повтори пентатонику из 3–6 нот на бамбуковой флейте.',
    rewardHint: 'Мора и +Спокойствие'
  },
  {
    id: 'lanterns',
    title: 'Небесные фонари',
    icon: '🏮',
    desc: 'Запускай в небо золотые фонарики и собирай Анемо-кристаллы за 30 секунд.',
    rewardHint: 'Много Моры'
  }
];

export class MinigameController {
  constructor({ modal, titleEl, bodyEl, closeBtn, sound, getState, onBeforeStart, onComplete }) {
    this.modal = modal;
    this.titleEl = titleEl;
    this.bodyEl = bodyEl;
    this.closeBtn = closeBtn;
    this.sound = sound;
    this.getState = getState;
    this.onBeforeStart = onBeforeStart;
    this.onComplete = onComplete;

    this.rafId = null;
    this.timers = [];
    this.active = false;

    this.closeBtn.addEventListener('click', () => this.close());
  }

  clearTimers() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    for (const id of this.timers) {
      clearTimeout(id);
      clearInterval(id);
    }
    this.timers = [];
  }

  close() {
    this.active = false;
    this.clearTimers();
    this.bodyEl.innerHTML = '';
    this.modal.classList.add('hidden');
  }

  open(gameId) {
    if (this.onBeforeStart && !this.onBeforeStart(gameId)) return;
    this.clearTimers();
    this.active = true;
    this.modal.classList.remove('hidden');

    if (gameId === 'karma_purge') this.startKarmaPurge();
    else if (gameId === 'cooking') this.startCooking();
    else if (gameId === 'flute') this.startFlute();
    else if (gameId === 'lanterns') this.startLanterns();
  }

  renderResultScreen({ heading, summary, rewardText, retryId }) {
    this.clearTimers();
    const s = this.getState ? this.getState() : null;
    const canRetry = !s || s.stats.energy >= 18;
    this.bodyEl.innerHTML = `
      <div class="setting-block" style="text-align:center; padding:18px 14px;">
        <div class="ornament-top">✦ ◈ ✦</div>
        <h3 style="margin:8px 0 6px; color:#CCFBF1;">${heading}</h3>
        <p style="margin:0 0 10px; font-size:13px; color:var(--text-muted); line-height:1.45;">${summary}</p>
        <div style="padding:8px 12px; border-radius:10px; background:rgba(45,212,191,0.12); border:1px solid rgba(45,212,191,0.35); color:#FDE68A; font-size:13px; font-weight:700; margin-bottom:14px;">
          ${rewardText}
        </div>
        <div class="btn-row" style="justify-content:center;">
          <button type="button" class="pill-btn gold" id="mg-retry" ${canRetry ? '' : 'disabled'}>${canRetry ? 'Сыграть ещё (⚡ -18)' : 'Сяо устал (⚡ < 18)'}</button>
          <button type="button" class="primary-btn" id="mg-done">Вернуться к Сяо</button>
        </div>
      </div>
    `;
    this.bodyEl.querySelector('#mg-retry').addEventListener('click', () => {
      this.sound.playClick();
      this.open(retryId);
    });
    this.bodyEl.querySelector('#mg-done').addEventListener('click', () => {
      this.sound.playClick();
      this.close();
    });
  }

  setupHiDPICanvas(canvas) {
    const rect = canvas.getBoundingClientRect();
    const w = rect.width || 360;
    const h = rect.height || 270;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w, h };
  }

  // 1. Очищение от кармы
  startKarmaPurge() {
    this.titleEl.textContent = '⚔️ Очищение от кармы';
    this.bodyEl.innerHTML = `
      <div class="mg-hud">
        <span>Очищено: <strong id="mg-score">0</strong></span>
        <span>Время: <strong id="mg-time">25</strong>с</span>
      </div>
      <canvas class="mg-canvas" id="mg-canvas"></canvas>
      <div class="mg-status" id="mg-status">Тапай по фиолетовым сгусткам кармы. Бабочек не трогай!</div>
    `;

    const canvas = this.bodyEl.querySelector('#mg-canvas');
    const scoreEl = this.bodyEl.querySelector('#mg-score');
    const timeEl = this.bodyEl.querySelector('#mg-time');
    const statusEl = this.bodyEl.querySelector('#mg-status');
    const { ctx, w, h } = this.setupHiDPICanvas(canvas);

    let timeLeft = 25;
    let purged = 0;
    let mistakes = 0;
    let flashRed = 0;
    const xiaoPos = { x: w * 0.5, y: h * 0.5 };
    const trails = [];
    const bursts = [];
    const entities = [];

    const spawnEntity = () => {
      if (entities.length >= 9) return;
      const isButterfly = Math.random() < 0.3;
      entities.push({
        type: isButterfly ? 'fly' : 'miasma',
        x: 28 + Math.random() * (w - 56),
        y: 28 + Math.random() * (h - 56),
        vx: (Math.random() - 0.5) * (isButterfly ? 68 : 42),
        vy: (Math.random() - 0.5) * (isButterfly ? 68 : 42),
        r: isButterfly ? 15 : 19,
        life: isButterfly ? 4.8 : 4.2,
        phase: Math.random() * Math.PI * 2
      });
    };

    for (let i = 0; i < 5; i++) spawnEntity();

    const handleTap = (clientX, clientY) => {
      if (!this.active) return;
      const rect = canvas.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;

      for (let i = entities.length - 1; i >= 0; i--) {
        const e = entities[i];
        const dist = Math.hypot(px - e.x, py - e.y);
        if (dist <= e.r + 12) {
          if (e.type === 'miasma') {
            trails.push({ x1: xiaoPos.x, y1: xiaoPos.y, x2: e.x, y2: e.y, life: 0.35 });
            xiaoPos.x = e.x;
            xiaoPos.y = e.y;
            purged++;
            scoreEl.textContent = String(purged);
            this.sound.playAnemoDash();
            for (let k = 0; k < 10; k++) {
              const a = (Math.PI * 2 * k) / 10;
              bursts.push({ x: e.x, y: e.y, vx: Math.cos(a) * 65, vy: Math.sin(a) * 65, life: 0.45, color: '#2DD4BF' });
            }
            entities.splice(i, 1);
            spawnEntity();
          } else {
            mistakes++;
            flashRed = 0.35;
            this.sound.playError();
            statusEl.textContent = 'Осторожнее! Не задевай кристальных бабочек.';
            entities.splice(i, 1);
          }
          return;
        }
      }
    };

    canvas.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      handleTap(ev.clientX, ev.clientY);
    });

    const timerId = setInterval(() => {
      if (!this.active) return;
      timeLeft--;
      timeEl.textContent = String(Math.max(0, timeLeft));
      if (timeLeft <= 0) {
        const net = Math.max(0, purged - mistakes);
        const mora = Math.min(95, 35 + Math.round(net * 4));
        const karmaDrop = Math.min(34, 10 + purged * 2);
        const calmGain = Math.min(18, 5 + Math.floor(net / 2));
        this.sound.playSuccess();
        this.onComplete({
          gameId: 'karma_purge',
          mora,
          karmaDelta: -karmaDrop,
          calmDelta: calmGain,
          affectionDelta: net >= 8 ? 0.8 : 0.4,
          karmaCleansed: true
        });
        this.renderResultScreen({
          heading: 'Поле очищено от миазмов',
          summary: `Рассечено сгустков: ${purged}. Задето бабочек: ${mistakes}.`,
          rewardText: `+${mora} Моры • −${karmaDrop}% Кармы • +${calmGain}% Спокойствия`,
          retryId: 'karma_purge'
        });
      }
    }, 1000);
    this.timers.push(timerId);

    const spawnId = setInterval(() => {
      if (this.active) spawnEntity();
    }, 780);
    this.timers.push(spawnId);

    let last = performance.now();
    const loop = (now) => {
      if (!this.active) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      ctx.clearRect(0, 0, w, h);
      const bg = ctx.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, w * 0.7);
      bg.addColorStop(0, '#0f292e');
      bg.addColorStop(1, '#050c0f');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      if (flashRed > 0) {
        flashRed -= dt;
        ctx.fillStyle = `rgba(220, 38, 38, ${flashRed * 0.5})`;
        ctx.fillRect(0, 0, w, h);
      }

      // Обновляем и рисуем объекты
      for (let i = entities.length - 1; i >= 0; i--) {
        const e = entities[i];
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        e.life -= dt;
        if (e.x < 22 || e.x > w - 22) e.vx *= -1;
        if (e.y < 22 || e.y > h - 22) e.vy *= -1;
        if (e.life <= 0) {
          entities.splice(i, 1);
          continue;
        }

        if (e.type === 'miasma') {
          const pulse = e.r + Math.sin(now * 0.008 + e.phase) * 2.5;
          const g = ctx.createRadialGradient(e.x, e.y, 2, e.x, e.y, pulse + 8);
          g.addColorStop(0, '#581c87');
          g.addColorStop(0.65, '#9333ea');
          g.addColorStop(1, 'rgba(147,51,234,0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(e.x, e.y, pulse + 8, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#1e0b2e';
          ctx.beginPath();
          ctx.arc(e.x, e.y, pulse * 0.65, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Кристальная бабочка
          const wing = Math.sin(now * 0.018 + e.phase) * 5;
          ctx.save();
          ctx.translate(e.x, e.y);
          ctx.fillStyle = 'rgba(94, 234, 212, 0.85)';
          ctx.shadowColor = '#2DD4BF';
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.ellipse(-6, 0, 7, 5 + wing * 0.3, -0.4, 0, Math.PI * 2);
          ctx.ellipse(6, 0, 7, 5 + wing * 0.3, 0.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#FEF08A';
          ctx.beginPath();
          ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // Следы Анемо-рывка
      for (let i = trails.length - 1; i >= 0; i--) {
        const t = trails[i];
        t.life -= dt;
        if (t.life <= 0) {
          trails.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.strokeStyle = `rgba(45, 212, 191, ${t.life * 2.5})`;
        ctx.lineWidth = 4;
        ctx.shadowColor = '#2DD4BF';
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.moveTo(t.x1, t.y1);
        ctx.lineTo(t.x2, t.y2);
        ctx.stroke();
        ctx.restore();
      }

      // Точка положения Сяо (Анемо-искра)
      ctx.save();
      ctx.fillStyle = '#2DD4BF';
      ctx.shadowColor = '#2DD4BF';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(xiaoPos.x, xiaoPos.y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      for (let i = bursts.length - 1; i >= 0; i--) {
        const b = bursts[i];
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.life -= dt;
        if (b.life <= 0) {
          bursts.splice(i, 1);
          continue;
        }
        ctx.fillStyle = b.color;
        ctx.globalAlpha = b.life * 2;
        ctx.beginPath();
        ctx.arc(b.x, b.y, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  // 2. Готовка в Ли Юэ (механика Genshin Impact)
  startCooking() {
    this.titleEl.textContent = '🍳 Готовка в Ли Юэ';
    this.bodyEl.innerHTML = `
      <div class="mg-hud">
        <span>Этап: <strong id="cook-stage">1 / 3</strong></span>
        <span>Точность: <strong id="cook-hits">0</strong></span>
      </div>
      <canvas class="mg-canvas" id="mg-canvas" style="height:200px;"></canvas>
      <div class="mg-status" id="mg-status">Нажми «Остановить огонь», когда ложка окажется в золотой зоне!</div>
      <button type="button" class="primary-btn full-width" id="btn-cook-stop">🔥 Остановить в нужный момент</button>
    `;

    const canvas = this.bodyEl.querySelector('#mg-canvas');
    const stageEl = this.bodyEl.querySelector('#cook-stage');
    const hitsEl = this.bodyEl.querySelector('#cook-hits');
    const statusEl = this.bodyEl.querySelector('#mg-status');
    const stopBtn = this.bodyEl.querySelector('#btn-cook-stop');
    const { ctx, w, h } = this.setupHiDPICanvas(canvas);

    let stage = 1;
    let perfectHits = 0;
    let goodHits = 0;
    let cursor = 0.08;
    let dir = 1;
    let speed = 1.05;
    let paused = false;

    const sweetStart = 0.56;
    const sweetEnd = 0.78;
    const coreStart = 0.63;
    const coreEnd = 0.71;

    const triggerStop = () => {
      if (!this.active || paused) return;
      paused = true;

      if (cursor >= coreStart && cursor <= coreEnd) {
        perfectHits++;
        goodHits++;
        this.sound.playSuccess();
        statusEl.textContent = 'Идеально! Аромат миндаля раскрылся идеально.';
      } else if (cursor >= sweetStart && cursor <= sweetEnd) {
        goodHits++;
        this.sound.playChime(2);
        statusEl.textContent = 'Хорошо! Температура выбрана верно.';
      } else {
        this.sound.playError();
        statusEl.textContent = 'Чуть мимо… но блюдо ещё можно спасти!';
      }
      hitsEl.textContent = String(goodHits);

      const t = setTimeout(() => {
        if (!this.active) return;
        if (stage >= 3) {
          const s = this.getState ? this.getState() : null;
          const canGetFreeDish = !s || (s.dailyFreeDishes || 0) < 1;
          const isPerfect = perfectHits >= 2 || goodHits === 3;
          let rewardItem = null;
          let usedFreeDish = false;
          let mora = 35 + goodHits * 13;
          let heading = 'Блюдо готово';
          let rewardText = `+${mora} Моры`;

          if (isPerfect && canGetFreeDish) {
            rewardItem = 'sweet_dream';
            usedFreeDish = true;
            mora = 75;
            heading = 'Идеально! Получен «Сладкий сон»';
            rewardText = '✨ «Сладкий сон» в сумку • +75 Моры';
          } else if (isPerfect) {
            mora = 95;
            heading = 'Идеально! (Бонус Моры)';
            rewardText = `+95 Моры • Бесплатный «Сладкий сон» уже получен сегодня`;
          } else if (goodHits >= 1) {
            heading = goodHits === 2 ? 'Ароматный ужин почти удался!' : 'Хорошая попытка!';
            rewardText = `+${mora} Моры`;
          } else {
            heading = 'Немного подгорело…';
            rewardText = `+${mora} Моры за старания`;
          }

          this.onComplete({
            gameId: 'cooking',
            mora,
            rewardItem,
            usedFreeDish,
            perfectCook: isPerfect,
            affectionDelta: isPerfect ? 1.0 : (goodHits >= 1 ? 0.5 : 0)
          });

          this.renderResultScreen({
            heading,
            summary: `Идеальных попаданий: ${perfectHits} из 3, точных: ${goodHits} из 3.`,
            rewardText,
            retryId: 'cooking'
          });
        } else {
          stage++;
          speed += 0.28;
          cursor = Math.random() < 0.5 ? 0.08 : 0.92;
          dir = cursor < 0.5 ? 1 : -1;
          paused = false;
          stageEl.textContent = `${stage} / 3`;
          statusEl.textContent = 'Лови момент!';
        }
      }, 650);
      this.timers.push(t);
    };

    stopBtn.addEventListener('click', triggerStop);
    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      triggerStop();
    });

    let last = performance.now();
    const loop = (now) => {
      if (!this.active) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      if (!paused) {
        cursor += dir * speed * dt;
        if (cursor >= 0.96) {
          cursor = 0.96;
          dir = -1;
        } else if (cursor <= 0.04) {
          cursor = 0.04;
          dir = 1;
        }
      }

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#09181b';
      ctx.fillRect(0, 0, w, h);

      // Котелок по центру сверху
      ctx.font = '44px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('🍲', w / 2, 74 + Math.sin(now * 0.008) * 3);

      // Дуга / полоса готовки
      const barX = 28;
      const barW = w - 56;
      const barY = 128;
      const barH = 22;

      ctx.fillStyle = '#182b30';
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW, barH, 11);
      ctx.fill();

      // Золотая зона
      ctx.fillStyle = 'rgba(245, 158, 11, 0.45)';
      ctx.fillRect(barX + barW * sweetStart, barY, barW * (sweetEnd - sweetStart), barH);

      // Идеальная середина
      ctx.fillStyle = '#FBBF24';
      ctx.fillRect(barX + barW * coreStart, barY, barW * (coreEnd - coreStart), barH);

      // Бегунок-ложка
      const cx = barX + barW * cursor;
      ctx.fillStyle = '#ECFDF5';
      ctx.shadowColor = '#2DD4BF';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.roundRect(cx - 4, barY - 6, 8, barH + 12, 4);
      ctx.fill();
      ctx.shadowBlur = 0;

      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  // 3. Мелодия флейты (Simon Says пентатоника)
  startFlute() {
    this.titleEl.textContent = '🎋 Мелодия флейты';
    const noteNames = ['До', 'Ре', 'Соль', 'Ля', 'Си'];
    this.bodyEl.innerHTML = `
      <div class="mg-hud">
        <span>Мелодия: <strong id="flute-round">1 / 4</strong></span>
        <span>Ошибок: <strong id="flute-err">0</strong></span>
      </div>
      <div class="mg-status" id="mg-status">Слушай звучание флейты Сяо…</div>
      <div class="flute-keys" id="flute-keys">
        ${noteNames.map((n, i) => `
          <button type="button" class="flute-key" data-note="${i}">
            <span>🎋</span>
            <span>${n}</span>
          </button>
        `).join('')}
      </div>
    `;

    const roundEl = this.bodyEl.querySelector('#flute-round');
    const errEl = this.bodyEl.querySelector('#flute-err');
    const statusEl = this.bodyEl.querySelector('#mg-status');
    const keys = [...this.bodyEl.querySelectorAll('.flute-key')];

    const lengths = [3, 4, 5, 6];
    let roundIdx = 0;
    let sequence = [];
    let playerIdx = 0;
    let errors = 0;
    let isPlayingBack = true;

    const lightKey = (idx, ms = 360) => {
      const btn = keys[idx];
      if (!btn) return;
      btn.classList.add('lit');
      this.sound.playFluteNote(idx, 0.45);
      const t = setTimeout(() => btn.classList.remove('lit'), ms);
      this.timers.push(t);
    };

    const startRound = () => {
      if (!this.active) return;
      isPlayingBack = true;
      playerIdx = 0;
      roundEl.textContent = `${roundIdx + 1} / ${lengths.length}`;
      statusEl.textContent = 'Слушай мелодию…';

      const len = lengths[roundIdx];
      sequence = Array.from({ length: len }, () => Math.floor(Math.random() * 5));

      sequence.forEach((note, i) => {
        const t = setTimeout(() => {
          if (!this.active) return;
          lightKey(note, 340);
          if (i === sequence.length - 1) {
            const doneT = setTimeout(() => {
              if (!this.active) return;
              isPlayingBack = false;
              statusEl.textContent = 'Теперь повтори ноты!';
            }, 460);
            this.timers.push(doneT);
          }
        }, 520 + i * 540);
        this.timers.push(t);
      });
    };

    keys.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.active || isPlayingBack) return;
        const note = Number(btn.dataset.note);
        lightKey(note, 260);

        if (note === sequence[playerIdx]) {
          playerIdx++;
          if (playerIdx >= sequence.length) {
            isPlayingBack = true;
            if (roundIdx >= lengths.length - 1) {
              const mora = errors === 0 ? 85 : Math.max(35, 65 - errors * 10);
              const calmGain = errors === 0 ? 22 : 14;
              this.sound.playSuccess();
              this.onComplete({
                gameId: 'flute',
                mora,
                calmDelta: calmGain,
                karmaDelta: -10,
                affectionDelta: errors === 0 ? 1.0 : 0.5,
                perfectFlute: errors === 0
              });
              this.renderResultScreen({
                heading: errors === 0 ? 'Чистая мелодия Адепта!' : 'Мелодия завершена',
                summary: `Ты повторил(а) все 4 партии флейты. Ошибок: ${errors}.`,
                rewardText: `+${mora} Моры • +${calmGain}% Спокойствия • −10% Кармы`,
                retryId: 'flute'
              });
            } else {
              roundIdx++;
              statusEl.textContent = 'Верно! Переходим к следующей фразе…';
              const nextT = setTimeout(startRound, 700);
              this.timers.push(nextT);
            }
          }
        } else {
          errors++;
          errEl.textContent = String(errors);
          this.sound.playError();
          statusEl.textContent = 'Фальшивая нота! Послушай фразу ещё раз.';
          isPlayingBack = true;
          const retryT = setTimeout(startRound, 800);
          this.timers.push(retryT);
        }
      });
    });

    startRound();
  }

  // 4. Небесные фонари (30с аркада)
  startLanterns() {
    this.titleEl.textContent = '🏮 Небесные фонари';
    this.bodyEl.innerHTML = `
      <div class="mg-hud">
        <span>Счёт: <strong id="lan-score">0</strong></span>
        <span>Время: <strong id="lan-time">30</strong>с</span>
      </div>
      <canvas class="mg-canvas" id="mg-canvas"></canvas>
      <div class="mg-status">Нажимай на фонарики (+1) и Анемо-кристаллы (+3), отправляя их к звёздам!</div>
    `;

    const canvas = this.bodyEl.querySelector('#mg-canvas');
    const scoreEl = this.bodyEl.querySelector('#lan-score');
    const timeEl = this.bodyEl.querySelector('#lan-time');
    const { ctx, w, h } = this.setupHiDPICanvas(canvas);

    let timeLeft = 30;
    let score = 0;
    const objects = [];
    const rising = [];

    const spawn = () => {
      if (objects.length >= 10) return;
      const roll = Math.random();
      const type = roll < 0.24 ? 'crystal' : 'lantern';
      objects.push({
        type,
        x: 28 + Math.random() * (w - 56),
        y: h + 18,
        vy: -(34 + Math.random() * 34),
        vx: (Math.random() - 0.5) * 18,
        r: type === 'crystal' ? 16 : 20,
        sway: Math.random() * Math.PI * 2
      });
    };

    for (let i = 0; i < 4; i++) {
      spawn();
      objects[i].y = h * (0.4 + Math.random() * 0.5);
    }

    canvas.addEventListener('pointerdown', (ev) => {
      if (!this.active) return;
      ev.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const px = ev.clientX - rect.left;
      const py = ev.clientY - rect.top;

      for (let i = objects.length - 1; i >= 0; i--) {
        const o = objects[i];
        if (Math.hypot(px - o.x, py - o.y) <= o.r + 14) {
          const pts = o.type === 'crystal' ? 3 : 1;
          score += pts;
          scoreEl.textContent = String(score);
          this.sound.playChime(o.type === 'crystal' ? 4 : 2);
          rising.push({
            x: o.x,
            y: o.y,
            text: `+${pts}`,
            color: o.type === 'crystal' ? '#5EEAD4' : '#FDE047',
            life: 0.75
          });
          objects.splice(i, 1);
          spawn();
          return;
        }
      }
    });

    const spawnInt = setInterval(() => {
      if (this.active) spawn();
    }, 620);
    this.timers.push(spawnInt);

    const timerInt = setInterval(() => {
      if (!this.active) return;
      timeLeft--;
      timeEl.textContent = String(Math.max(0, timeLeft));
      if (timeLeft <= 0) {
        const mora = Math.min(95, 35 + Math.round(score * 2.5));
        const calmGain = Math.min(15, 4 + Math.floor(score / 3));
        this.sound.playSuccess();
        this.onComplete({
          gameId: 'lanterns',
          mora,
          calmDelta: calmGain,
          affectionDelta: score >= 12 ? 0.8 : 0.4,
          lanternScore: score
        });
        this.renderResultScreen({
          heading: 'Небо Ли Юэ сияет',
          summary: `Запущено огней и кристаллов на ${score} очков.`,
          rewardText: `+${mora} Моры • +${calmGain}% Спокойствия`,
          retryId: 'lanterns'
        });
      }
    }, 1000);
    this.timers.push(timerInt);

    let last = performance.now();
    const loop = (now) => {
      if (!this.active) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      ctx.clearRect(0, 0, w, h);
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#040c12');
      grad.addColorStop(1, '#102830');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      for (let i = objects.length - 1; i >= 0; i--) {
        const o = objects[i];
        o.y += o.vy * dt;
        o.x += Math.sin(now * 0.002 + o.sway) * 18 * dt + o.vx * dt;
        if (o.y < -30) {
          objects.splice(i, 1);
          continue;
        }

        if (o.type === 'lantern') {
          const g = ctx.createRadialGradient(o.x, o.y, 2, o.x, o.y, 24);
          g.addColorStop(0, 'rgba(253, 224, 71, 0.85)');
          g.addColorStop(1, 'rgba(245, 158, 11, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(o.x, o.y, 24, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#F59E0B';
          ctx.strokeStyle = '#FEF3C7';
          ctx.beginPath();
          ctx.roundRect(o.x - 9, o.y - 11, 18, 22, 4);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.save();
          ctx.translate(o.x, o.y);
          ctx.rotate(now * 0.002);
          ctx.fillStyle = '#2DD4BF';
          ctx.shadowColor = '#2DD4BF';
          ctx.shadowBlur = 14;
          ctx.beginPath();
          ctx.moveTo(0, -13);
          ctx.lineTo(9, 0);
          ctx.lineTo(0, 13);
          ctx.lineTo(-9, 0);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }

      for (let i = rising.length - 1; i >= 0; i--) {
        const r = rising[i];
        r.y -= 35 * dt;
        r.life -= dt;
        if (r.life <= 0) {
          rising.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = r.life;
        ctx.fillStyle = r.color;
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(r.text, r.x, r.y);
        ctx.restore();
      }

      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }
}
