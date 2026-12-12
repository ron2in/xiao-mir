import { getResolvedTime, getResolvedWeather } from './state.js';

const TIME_PALETTES = {
  morning: {
    skyTop: '#163547',
    skyMid: '#3d6b7c',
    skyBot: '#f0b882',
    ambientOverlay: 'rgba(255, 224, 178, 0.08)',
    starsAlpha: 0.1,
    celestial: 'sun_low',
    celestialColor: '#fde68a',
    mountainFar: '#1e3845',
    mountainNear: '#122730'
  },
  day: {
    skyTop: '#134e6f',
    skyMid: '#2a7f9e',
    skyBot: '#8bd3dd',
    ambientOverlay: 'rgba(255, 255, 255, 0.03)',
    starsAlpha: 0,
    celestial: 'sun_high',
    celestialColor: '#fffbeb',
    mountainFar: '#1f4e5f',
    mountainNear: '#133540'
  },
  sunset: {
    skyTop: '#1d1936',
    skyMid: '#7c2d4a',
    skyBot: '#f59e0b',
    ambientOverlay: 'rgba(245, 130, 50, 0.11)',
    starsAlpha: 0.35,
    celestial: 'sun_set',
    celestialColor: '#fb923c',
    mountainFar: '#2c1f35',
    mountainNear: '#1a1524'
  },
  night: {
    skyTop: '#040c11',
    skyMid: '#0a1f29',
    skyBot: '#13323b',
    ambientOverlay: 'rgba(6, 18, 26, 0.24)',
    starsAlpha: 0.9,
    celestial: 'moon',
    celestialColor: '#fef9c3',
    mountainFar: '#0b1d24',
    mountainNear: '#061116'
  }
};

export class SceneRenderer {
  constructor(canvas, getState) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.getState = getState;
    this.width = 400;
    this.height = 280;
    this.dpr = 1;
    this.time = 0;

    // Положение и FSM Сяо
    this.xiao = {
      x: 0.5, // нормированная позиция 0.16..0.84
      targetX: 0.5,
      facing: 1,
      visualFacing: 1,
      state: 'idle', // idle, walk, look_window, sit, meditate, anemo_dash, react_happy, react_grumpy, react_blush, eat, lantern_hold
      stateTimer: 4,
      emotion: 'neutral', // neutral, frown, blush, calm, happy_closed, tired
      emotionTimer: 0,
      blinkTimer: 2.8,
      isBlinking: false,
      eatIcon: null,
      vortexTimer: 0,
      headBox: { x: 0, y: 0, w: 0, h: 0 },
      bodyBox: { x: 0, y: 0, w: 0, h: 0 }
    };

    // Частицы
    this.weatherParticles = [];
    this.anemoMotes = [];
    this.skyLanterns = [];
    this.burstParticles = [];
    this.launchedLanterns = [];
    this.stars = Array.from({ length: 42 }, () => ({
      x: Math.random(),
      y: Math.random() * 0.65,
      r: 0.6 + Math.random() * 1.4,
      phase: Math.random() * Math.PI * 2
    }));

    this.initParticles();
    this.resize();
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(this.canvas.parentElement || this.canvas);
  }

  initParticles() {
    this.anemoMotes = Array.from({ length: 14 }, () => ({
      angle: Math.random() * Math.PI * 2,
      radius: 26 + Math.random() * 34,
      speed: (0.4 + Math.random() * 0.7) * (Math.random() < 0.5 ? 1 : -1),
      yOffset: (Math.random() - 0.5) * 65,
      size: 1.5 + Math.random() * 2.2
    }));

    this.weatherParticles = Array.from({ length: 65 }, () => ({
      x: Math.random(),
      y: Math.random(),
      speed: 0.35 + Math.random() * 0.65,
      size: 1 + Math.random() * 2.5,
      sway: Math.random() * Math.PI * 2
    }));

    this.skyLanterns = Array.from({ length: 20 }, () => ({
      x: Math.random(),
      y: Math.random(),
      speed: 0.02 + Math.random() * 0.035,
      scale: 0.45 + Math.random() * 0.85,
      sway: Math.random() * Math.PI * 2
    }));
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.width = rect.width;
    this.height = rect.height;
    this.canvas.width = Math.round(rect.width * this.dpr);
    this.canvas.height = Math.round(rect.height * this.dpr);
  }

  triggerAction(type, opts = {}) {
    const x = this.xiao;
    if (type === 'call_name') {
      x.state = 'anemo_dash';
      x.stateTimer = 1.4;
      x.vortexTimer = 1.4;
      x.emotion = 'calm';
      x.emotionTimer = 3.2;
      this.spawnBurst(x.x * this.width, this.getFloorY() - 48, '#2DD4BF', 22);
    } else if (type === 'meditate' || type === 'soothe_karma') {
      x.state = 'meditate';
      x.stateTimer = 3.6;
      x.vortexTimer = 1.2;
      x.emotion = 'happy_closed';
      x.emotionTimer = 3.6;
      this.spawnBurst(x.x * this.width, this.getFloorY() - 45, '#5EEAD4', 16);
    } else if (type === 'happy' || type === 'sit_silence') {
      x.state = 'react_happy';
      x.stateTimer = 2.6;
      x.emotion = 'happy_closed';
      x.emotionTimer = 3.0;
      this.spawnBurst(x.x * this.width, this.getFloorY() - 62, '#2DD4BF', 12);
    } else if (type === 'blush') {
      x.state = 'react_blush';
      x.stateTimer = 2.8;
      x.emotion = 'blush';
      x.emotionTimer = 3.4;
      this.spawnBurst(x.x * this.width, this.getFloorY() - 72, '#F9A8D4', 10);
    } else if (type === 'grumpy') {
      x.state = 'react_grumpy';
      x.stateTimer = 2.4;
      x.emotion = 'frown';
      x.emotionTimer = 3.0;
    } else if (type === 'eat') {
      x.state = 'eat';
      x.stateTimer = 2.8;
      x.eatIcon = opts.icon || '🍮';
      x.emotion = opts.happy ? 'happy_closed' : 'calm';
      x.emotionTimer = 3.0;
      this.spawnBurst(x.x * this.width, this.getFloorY() - 54, '#FBBF24', 12);
    } else if (type === 'lantern') {
      x.state = 'lantern_hold';
      x.stateTimer = 3.2;
      x.emotion = 'calm';
      x.emotionTimer = 3.4;
      this.launchedLanterns.push({
        x: x.x * this.width + 18 * x.facing,
        y: this.getFloorY() - 68,
        vy: -26,
        life: 6.5,
        sway: Math.random() * 5
      });
    } else if (type === 'calm') {
      x.emotion = 'calm';
      x.emotionTimer = 2.8;
    }
  }

  spawnBurst(cx, cy, color, count = 14) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
      const speed = 28 + Math.random() * 68;
      this.burstParticles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 15,
        life: 0.7 + Math.random() * 0.5,
        maxLife: 1.2,
        size: 2 + Math.random() * 3,
        color
      });
    }
  }

  hitTest(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;

    const hb = this.xiao.headBox;
    if (px >= hb.x && px <= hb.x + hb.w && py >= hb.y && py <= hb.y + hb.h) {
      return { zone: 'head', px, py };
    }
    const bb = this.xiao.bodyBox;
    if (px >= bb.x && px <= bb.x + bb.w && py >= bb.y && py <= bb.y + bb.h) {
      return { zone: 'body', px, py };
    }

    // Тап по пустому месту — Сяо идёт туда
    const normX = Math.max(0.16, Math.min(0.84, px / this.width));
    this.xiao.targetX = normX;
    this.xiao.state = 'walk';
    this.xiao.stateTimer = 3.5;
    this.xiao.facing = normX >= this.xiao.x ? 1 : -1;
    this.spawnBurst(px, Math.max(this.getFloorY() - 6, py), 'rgba(45,212,191,0.7)', 6);
    return { zone: 'ground', px, py };
  }

  getFloorY() {
    return this.height * 0.81;
  }

  update(dt) {
    const state = this.getState();
    this.time += dt;
    const x = this.xiao;

    // Моргание
    x.blinkTimer -= dt;
    if (x.blinkTimer <= 0) {
      if (x.isBlinking) {
        x.isBlinking = false;
        x.blinkTimer = 2.4 + Math.random() * 3.2;
      } else {
        x.isBlinking = true;
        x.blinkTimer = 0.13;
      }
    }

    if (x.vortexTimer > 0) x.vortexTimer = Math.max(0, x.vortexTimer - dt);
    x.visualFacing += (x.facing - x.visualFacing) * Math.min(1, dt * 12);
    if (x.emotionTimer > 0) {
      x.emotionTimer -= dt;
      if (x.emotionTimer <= 0) x.emotion = 'neutral';
    }

    // Движение к цели
    if (x.state === 'walk') {
      const diff = x.targetX - x.x;
      if (Math.abs(diff) < 0.012) {
        x.x = x.targetX;
        x.state = 'idle';
        x.stateTimer = 3 + Math.random() * 4;
      } else {
        x.facing = diff > 0 ? 1 : -1;
        x.x += Math.sign(diff) * Math.min(Math.abs(diff), 0.16 * dt);
      }
    } else {
      x.stateTimer -= dt;
      if (x.stateTimer <= 0) {
        this.pickNextAutonomousState(state);
      }
    }

    // Частицы взрывов
    for (let i = this.burstParticles.length - 1; i >= 0; i--) {
      const p = this.burstParticles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.95;
      p.vy *= 0.95;
      p.life -= dt;
      if (p.life <= 0) this.burstParticles.splice(i, 1);
    }

    // Запущенные фонарики
    for (let i = this.launchedLanterns.length - 1; i >= 0; i--) {
      const l = this.launchedLanterns[i];
      l.y += l.vy * dt;
      l.x += Math.sin(this.time * 2 + l.sway) * 10 * dt;
      l.life -= dt;
      if (l.life <= 0) this.launchedLanterns.splice(i, 1);
    }

    // Погодные частицы
    const weather = getResolvedWeather(state);
    for (const p of this.weatherParticles) {
      if (weather === 'rain') {
        p.y += dt * (1.2 + p.speed * 0.9);
        p.x -= dt * 0.16;
      } else if (weather === 'snow') {
        p.y += dt * (0.09 + p.speed * 0.08);
        p.x += Math.sin(this.time * 1.4 + p.sway) * dt * 0.03;
      } else if (weather === 'wind') {
        p.x += dt * (0.14 + p.speed * 0.12);
        p.y += Math.sin(this.time * 2 + p.sway) * dt * 0.04;
      } else {
        p.y -= dt * (0.02 + p.speed * 0.02);
        p.x += Math.sin(this.time + p.sway) * dt * 0.015;
      }
      if (p.y > 1.05) p.y = -0.05;
      if (p.y < -0.05) p.y = 1.02;
      if (p.x > 1.05) p.x = -0.05;
      if (p.x < -0.05) p.x = 1.05;
    }

    // Фонарики праздника
    if (state.location === 'lantern_rite') {
      for (const l of this.skyLanterns) {
        l.y -= l.speed * dt;
        l.x += Math.sin(this.time * 0.8 + l.sway) * 0.008 * dt;
        if (l.y < -0.1) {
          l.y = 1.05;
          l.x = Math.random();
        }
      }
    }
  }

  pickNextAutonomousState(state) {
    const x = this.xiao;
    const roll = Math.random();
    if (roll < 0.36) {
      x.state = 'walk';
      x.targetX = 0.22 + Math.random() * 0.56;
      x.stateTimer = 4.5;
    } else if (roll < 0.58) {
      x.state = 'look_window';
      x.facing = x.x > 0.5 ? -1 : 1;
      x.stateTimer = 4.0 + Math.random() * 2.5;
    } else if (roll < 0.78 || state.stats.energy < 35) {
      x.state = 'sit';
      x.stateTimer = 5.0 + Math.random() * 3.0;
    } else {
      x.state = 'idle';
      x.stateTimer = 3.5 + Math.random() * 3.5;
    }
  }

  render() {
    const state = this.getState();
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    const timeMode = getResolvedTime(state);
    const weather = getResolvedWeather(state);
    const palette = TIME_PALETTES[timeMode] || TIME_PALETTES.night;

    // 1. Фон и многослойная локация
    this.drawLocation(state, palette, timeMode, weather);

    // 2. Погодные частицы (если не закрытая комната — хотя в комнате видны в окне, а лёгкие пылинки/ветер мягко видны по краям)
    if (state.location !== 'wangshu_room') {
      this.drawWeather(weather, palette);
    } else if (weather === 'clear' || weather === 'wind') {
      this.drawIndoorMotes();
    }

    // 3. Запущенные вручную небесные фонарики
    for (const l of this.launchedLanterns) {
      this.drawSkyLantern(l.x, l.y, 1.0, Math.min(1, l.life));
    }

    // 4. Сяо и его аксессуары/эффекты
    this.drawXiao(state);

    // 5. Частицы вспышек поверх
    for (const p of this.burstParticles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawSkyBackdrop(x, y, w, h, palette) {
    const ctx = this.ctx;
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    grad.addColorStop(0, palette.skyTop);
    grad.addColorStop(0.55, palette.skyMid);
    grad.addColorStop(1, palette.skyBot);
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);

    // Звёзды
    if (palette.starsAlpha > 0) {
      for (const s of this.stars) {
        const twinkle = 0.55 + 0.45 * Math.sin(this.time * 2.2 + s.phase);
        ctx.fillStyle = `rgba(255, 252, 235, ${palette.starsAlpha * twinkle})`;
        ctx.beginPath();
        ctx.arc(x + s.x * w, y + s.y * h, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Солнце или Луна
    const cx = x + w * (palette.celestial === 'sun_high' ? 0.72 : 0.78);
    const cy = y + h * (palette.celestial === 'sun_high' ? 0.22 : palette.celestial === 'moon' ? 0.24 : 0.36);
    ctx.save();
    ctx.fillStyle = palette.celestialColor;
    ctx.shadowColor = palette.celestialColor;
    ctx.shadowBlur = 24;
    ctx.beginPath();
    ctx.arc(cx, cy, palette.celestial === 'moon' ? 16 : 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawMountainRange(baseY, amp, color, seed = 0) {
    const ctx = this.ctx;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, this.height);
    for (let px = 0; px <= this.width + 20; px += 20) {
      const t = px / this.width;
      const peak = Math.sin(t * 7 + seed) * amp + Math.cos(t * 13 + seed * 2) * (amp * 0.45);
      ctx.lineTo(px, baseY - Math.abs(peak));
    }
    ctx.lineTo(this.width, this.height);
    ctx.closePath();
    ctx.fill();
  }

  drawSkyLantern(cx, cy, scale = 1, alpha = 0.95) {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
    glow.addColorStop(0, 'rgba(253, 224, 71, 0.75)');
    glow.addColorStop(0.5, 'rgba(245, 158, 11, 0.26)');
    glow.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#F59E0B';
    ctx.strokeStyle = '#FEF3C7';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-7, -9);
    ctx.lineTo(7, -9);
    ctx.lineTo(5, 8);
    ctx.lineTo(-5, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(0, 5, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawHangingLantern(x, y, swaySeed = 0) {
    const ctx = this.ctx;
    const angle = Math.sin(this.time * 1.6 + swaySeed) * 0.08;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // Нить
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 12);
    ctx.stroke();

    // Ореол
    const g = ctx.createRadialGradient(0, 22, 2, 0, 22, 26);
    g.addColorStop(0, 'rgba(251, 191, 36, 0.5)');
    g.addColorStop(1, 'rgba(220, 38, 38, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 22, 26, 0, Math.PI * 2);
    ctx.fill();

    // Корпус фонаря
    ctx.fillStyle = '#DC2626';
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, 22, 9, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Внутренний огонёк
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.ellipse(0, 22, 4, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Кисточка
    ctx.strokeStyle = '#F59E0B';
    ctx.beginPath();
    ctx.moveTo(0, 33);
    ctx.lineTo(0, 41);
    ctx.stroke();
    ctx.restore();
  }

  drawLocation(state, palette, timeMode, weather) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const floorY = this.getFloorY();

    if (state.location === 'wangshu_room') {
      // Тёплая деревянная комната в постоялом дворе «Ваншу»
      const wallGrad = ctx.createLinearGradient(0, 0, 0, floorY);
      wallGrad.addColorStop(0, timeMode === 'day' ? '#251e19' : '#161312');
      wallGrad.addColorStop(1, timeMode === 'day' ? '#332820' : '#1e1916');
      ctx.fillStyle = wallGrad;
      ctx.fillRect(0, 0, w, floorY);

      // Панели стен
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.14)';
      ctx.lineWidth = 1.5;
      for (let rx = w * 0.14; rx < w; rx += w * 0.24) {
        ctx.beginPath();
        ctx.moveTo(rx, 0);
        ctx.lineTo(rx, floorY);
        ctx.stroke();
      }

      // Круглое окно Ли Юэ (живое небо + погода снаружи!)
      const winX = w * 0.5;
      const winY = h * 0.37;
      const winR = Math.min(w * 0.18, h * 0.23);

      ctx.save();
      ctx.beginPath();
      ctx.arc(winX, winY, winR, 0, Math.PI * 2);
      ctx.clip();
      this.drawSkyBackdrop(winX - winR, winY - winR, winR * 2, winR * 2, palette);
      if (weather === 'snow' || weather === 'rain') {
        this.drawWindowWeather(winX - winR, winY - winR, winR * 2, winR * 2, weather);
      }
      ctx.restore();

      // Решётка и рама окна
      ctx.strokeStyle = '#78350F';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(winX, winY, winR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(217, 119, 6, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(winX - winR, winY);
      ctx.lineTo(winX + winR, winY);
      ctx.moveTo(winX, winY - winR);
      ctx.lineTo(winX, winY + winR);
      ctx.stroke();

      // Подоконник
      ctx.fillStyle = '#452719';
      ctx.fillRect(winX - winR - 14, winY + winR - 3, winR * 2 + 28, 9);

      // Пол с досками
      const floorGrad = ctx.createLinearGradient(0, floorY, 0, h);
      floorGrad.addColorStop(0, '#2c1e16');
      floorGrad.addColorStop(1, '#150d0a');
      ctx.fillStyle = floorGrad;
      ctx.fillRect(0, floorY, w, h - floorY);

      ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= 8; i++) {
        const bx = (w / 8) * i;
        ctx.beginPath();
        ctx.moveTo(bx, floorY);
        ctx.lineTo(bx + (bx - w / 2) * 0.35, h);
        ctx.stroke();
      }

      // Верхняя балка
      ctx.fillStyle = '#1b120e';
      ctx.fillRect(0, 0, w, 14);

      // Низкий столик справа
      const tblX = w * 0.77;
      const tblY = floorY - 14;
      ctx.fillStyle = '#4a2c1c';
      ctx.fillRect(tblX - 28, tblY, 56, 7);
      ctx.fillRect(tblX - 22, tblY + 7, 6, 12);
      ctx.fillRect(tblX + 16, tblY + 7, 6, 12);

      // Отрисовка купленного и включённого декора
      this.drawRoomDecor(state, w, h, floorY, winX, winY, winR, tblX, tblY);
      return;
    }

    // Внешние локации — общее живое небо
    this.drawSkyBackdrop(0, 0, w, h, palette);

    if (state.location === 'wangshu_balcony') {
      this.drawMountainRange(floorY - 40, 44, palette.mountainFar, 1.2);
      this.drawMountainRange(floorY - 14, 24, palette.mountainNear, 3.1);

      // Вода болота Дихуа и камыши
      ctx.fillStyle = 'rgba(20, 184, 166, 0.14)';
      ctx.fillRect(0, floorY - 18, w, 24);
      ctx.strokeStyle = '#134e4a';
      ctx.lineWidth = 1.6;
      for (let rx = 18; rx < w; rx += 22) {
        const sway = Math.sin(this.time * 1.5 + rx) * 4;
        ctx.beginPath();
        ctx.moveTo(rx, floorY);
        ctx.quadraticCurveTo(rx + sway, floorY - 18, rx + sway * 1.5, floorY - 30);
        ctx.stroke();
      }

      // Деревянный настил и перила
      ctx.fillStyle = '#291a12';
      ctx.fillRect(0, floorY, w, h - floorY);
      ctx.fillStyle = '#4a2e1e';
      ctx.fillRect(0, floorY - 34, w, 6);
      for (let px = 20; px < w; px += 52) {
        ctx.fillRect(px, floorY - 34, 6, 34);
      }

      this.drawHangingLantern(w * 0.14, 0, 0.3);
      this.drawHangingLantern(w * 0.86, 0, 1.7);
    } else if (state.location === 'liyue_harbor') {
      this.drawMountainRange(floorY - 46, 36, palette.mountainFar, 0.7);
      // Бухта
      ctx.fillStyle = 'rgba(14, 116, 144, 0.28)';
      ctx.fillRect(0, floorY - 24, w, 26);

      // Крыши Ли Юэ с изогнутыми краями
      const drawRoof = (rx, ry, rw) => {
        ctx.fillStyle = '#111d24';
        ctx.beginPath();
        ctx.moveTo(rx - rw * 0.58, ry + 18);
        ctx.quadraticCurveTo(rx, ry - 12, rx + rw * 0.58, ry + 18);
        ctx.lineTo(rx + rw * 0.44, ry + 38);
        ctx.lineTo(rx - rw * 0.44, ry + 38);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Тёплые окна
        ctx.fillStyle = 'rgba(251, 191, 36, 0.75)';
        ctx.fillRect(rx - 14, ry + 22, 10, 10);
        ctx.fillRect(rx + 4, ry + 22, 10, 10);
      };
      drawRoof(w * 0.2, floorY - 58, 105);
      drawRoof(w * 0.8, floorY - 64, 115);

      // Каменная терраса
      ctx.fillStyle = '#1b2429';
      ctx.fillRect(0, floorY, w, h - floorY);
      ctx.fillStyle = '#334147';
      ctx.fillRect(0, floorY - 4, w, 5);

      this.drawHangingLantern(w * 0.12, 0, 0.1);
      this.drawHangingLantern(w * 0.32, 0, 1.2);
      this.drawHangingLantern(w * 0.68, 0, 2.4);
      this.drawHangingLantern(w * 0.88, 0, 3.1);
    } else if (state.location === 'luhua_lake') {
      this.drawMountainRange(floorY - 38, 48, palette.mountainFar, 2.4);

      // Зеркальное озеро
      const lakeGrad = ctx.createLinearGradient(0, floorY - 32, 0, h);
      lakeGrad.addColorStop(0, '#0f3d47');
      lakeGrad.addColorStop(1, '#082026');
      ctx.fillStyle = lakeGrad;
      ctx.fillRect(0, floorY - 32, w, h - floorY + 32);

      // Лёгкая водная рябь
      ctx.strokeStyle = 'rgba(167, 243, 208, 0.18)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 6; i++) {
        const ry = floorY - 20 + i * 10;
        const shift = Math.sin(this.time + i) * 14;
        ctx.beginPath();
        ctx.moveTo(w * 0.2 + shift, ry);
        ctx.lineTo(w * 0.45 + shift, ry);
        ctx.stroke();
      }

      // Каменный островок под ногами
      ctx.fillStyle = '#182b2e';
      ctx.beginPath();
      ctx.ellipse(w * 0.5, floorY + 12, w * 0.45, 24, 0, 0, Math.PI * 2);
      ctx.fill();

      // Белые цветы Цинсинь по бокам
      const drawQingxin = (fx, fy) => {
        ctx.fillStyle = '#15803d';
        ctx.fillRect(fx - 1, fy, 2, 10);
        ctx.fillStyle = '#F8FAFC';
        for (let a = 0; a < 5; a++) {
          const ang = (Math.PI * 2 * a) / 5;
          ctx.beginPath();
          ctx.arc(fx + Math.cos(ang) * 4, fy + Math.sin(ang) * 4, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#FDE047';
        ctx.beginPath();
        ctx.arc(fx, fy, 2, 0, Math.PI * 2);
        ctx.fill();
      };
      drawQingxin(w * 0.16, floorY - 4);
      drawQingxin(w * 0.23, floorY + 2);
      drawQingxin(w * 0.81, floorY - 3);
      drawQingxin(w * 0.87, floorY + 3);
    } else if (state.location === 'jueyun_karst') {
      // Парящие скалы и золотые облака
      const drawFloatRock = (rx, ry, rw, rh) => {
        ctx.fillStyle = '#1e2c33';
        ctx.beginPath();
        ctx.moveTo(rx - rw / 2, ry);
        ctx.lineTo(rx + rw / 2, ry);
        ctx.lineTo(rx + rw * 0.2, ry + rh);
        ctx.lineTo(rx - rw * 0.15, ry + rh * 0.85);
        ctx.closePath();
        ctx.fill();
        // Светящийся узор Адептов
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(rx - rw * 0.25, ry + 8);
        ctx.lineTo(rx + rw * 0.25, ry + 8);
        ctx.stroke();
      };

      const bob1 = Math.sin(this.time * 0.9) * 5;
      const bob2 = Math.cos(this.time * 0.7) * 6;
      drawFloatRock(w * 0.18, h * 0.34 + bob1, 56, 68);
      drawFloatRock(w * 0.82, h * 0.28 + bob2, 64, 78);

      // Море облаков
      ctx.fillStyle = timeMode === 'sunset' ? 'rgba(251, 191, 36, 0.24)' : 'rgba(204, 251, 241, 0.18)';
      for (let cx = 0; cx <= w + 40; cx += 48) {
        ctx.beginPath();
        ctx.arc(cx + Math.sin(this.time * 0.4 + cx) * 6, floorY - 8, 34, 0, Math.PI * 2);
        ctx.fill();
      }

      // Каменная площадка вершины
      ctx.fillStyle = '#19262b';
      ctx.fillRect(0, floorY, w, h - floorY);
      ctx.fillStyle = '#33484f';
      ctx.fillRect(0, floorY - 3, w, 4);
    } else if (state.location === 'lantern_rite') {
      this.drawMountainRange(floorY - 26, 36, '#0a161c', 1.8);
      // Летящие небесные фонарики
      for (const l of this.skyLanterns) {
        this.drawSkyLantern(l.x * w, l.y * floorY, l.scale, 0.85);
      }
      // Набережная праздника
      ctx.fillStyle = '#151c22';
      ctx.fillRect(0, floorY, w, h - floorY);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.45)';
      ctx.fillRect(0, floorY - 3, w, 3);
    }

    // Общий оттенок времени суток
    ctx.fillStyle = palette.ambientOverlay;
    ctx.fillRect(0, 0, w, h);
  }

  drawRoomDecor(state, w, h, floorY, winX, winY, winR, tblX, tblY) {
    const ctx = this.ctx;
    const eq = state.equippedDecor || [];

    if (eq.includes('decor_lanterns')) {
      this.drawHangingLantern(w * 0.16, 12, 0.2);
      this.drawHangingLantern(w * 0.84, 12, 1.8);
      this.drawHangingLantern(w * 0.5, 12, 1.0);
    }

    if (eq.includes('decor_screen')) {
      const sx = w * 0.06;
      const sy = floorY - 88;
      ctx.fillStyle = '#1f2924';
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 3; i++) {
        ctx.fillRect(sx + i * 20, sy, 18, 88);
        ctx.strokeRect(sx + i * 20, sy, 18, 88);
      }
      // Бамбуковые стебли на ширме
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.45)';
      ctx.beginPath();
      ctx.moveTo(sx + 10, sy + 78);
      ctx.lineTo(sx + 12, sy + 18);
      ctx.moveTo(sx + 30, sy + 78);
      ctx.lineTo(sx + 28, sy + 24);
      ctx.stroke();
    }

    if (eq.includes('decor_tea_set')) {
      // Чайник и чашки на столике
      ctx.fillStyle = '#99F6E4';
      ctx.beginPath();
      ctx.arc(tblX - 6, tblY - 6, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#CCFBF1';
      ctx.fillRect(tblX + 8, tblY - 5, 6, 5);
      ctx.fillRect(tblX + 17, tblY - 5, 6, 5);

      // Лёгкий пар
      const steam = (this.time * 18) % 16;
      ctx.strokeStyle = `rgba(236, 253, 245, ${0.4 - steam / 42})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(tblX - 6, tblY - 14 - steam);
      ctx.quadraticCurveTo(tblX - 2, tblY - 20 - steam, tblX - 7, tblY - 25 - steam);
      ctx.stroke();
    }

    if (eq.includes('decor_crystal')) {
      const cx = w * 0.89;
      const cy = floorY - 46 + Math.sin(this.time * 2.4) * 3;
      const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 28);
      glow.addColorStop(0, 'rgba(45, 212, 191, 0.6)');
      glow.addColorStop(1, 'rgba(45, 212, 191, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, 28, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#5EEAD4';
      ctx.strokeStyle = '#CCFBF1';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 11);
      ctx.lineTo(cx + 7, cy);
      ctx.lineTo(cx, cy + 11);
      ctx.lineTo(cx - 7, cy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Подставка
      ctx.fillStyle = '#452719';
      ctx.fillRect(cx - 9, floorY - 24, 18, 24);
    }

    if (eq.includes('decor_cat')) {
      // Спящий котик на подоконнике
      const catX = winX + winR * 0.48;
      const catY = winY + winR - 5;
      const breath = Math.sin(this.time * 2.2) * 0.8;

      ctx.save();
      // Тело котика
      ctx.fillStyle = '#E5E7EB';
      ctx.beginPath();
      ctx.ellipse(catX, catY - 4, 12, 7 + breath * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      // Голова и ушки
      ctx.beginPath();
      ctx.arc(catX - 9, catY - 7, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(catX - 14, catY - 11);
      ctx.lineTo(catX - 11, catY - 16);
      ctx.lineTo(catX - 8, catY - 12);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(catX - 8, catY - 12);
      ctx.lineTo(catX - 5, catY - 16);
      ctx.lineTo(catX - 3, catY - 11);
      ctx.fill();
      // Тёмное пятнышко и хвост
      ctx.fillStyle = '#374151';
      ctx.beginPath();
      ctx.arc(catX + 2, catY - 6, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#E5E7EB';
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(catX + 10, catY - 3);
      ctx.quadraticCurveTo(catX + 18, catY - 7 + Math.sin(this.time * 3) * 2, catX + 15, catY - 12);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawWindowWeather(wx, wy, ww, wh, weather) {
    const ctx = this.ctx;
    ctx.save();
    for (let i = 0; i < 20; i++) {
      const p = this.weatherParticles[i];
      const px = wx + p.x * ww;
      const py = wy + p.y * wh;
      if (weather === 'rain') {
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px - 3, py + 9);
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
        ctx.beginPath();
        ctx.arc(px, py, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  drawIndoorMotes() {
    const ctx = this.ctx;
    ctx.save();
    for (let i = 0; i < 16; i++) {
      const p = this.weatherParticles[i];
      ctx.fillStyle = 'rgba(253, 230, 138, 0.25)';
      ctx.beginPath();
      ctx.arc(p.x * this.width, p.y * this.height, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawWeather(weather, palette) {
    const ctx = this.ctx;
    ctx.save();
    for (const p of this.weatherParticles) {
      const px = p.x * this.width;
      const py = p.y * this.height;
      if (weather === 'rain') {
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.45)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px - 4, py + 12);
        ctx.stroke();
      } else if (weather === 'snow') {
        ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
        ctx.beginPath();
        ctx.arc(px, py, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (weather === 'wind') {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(this.time * 2 + p.sway);
        ctx.fillStyle = 'rgba(94, 234, 212, 0.55)';
        ctx.beginPath();
        ctx.ellipse(0, 0, 4, 1.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (palette.starsAlpha > 0.2) {
        // Светлячки
        const pulse = 0.35 + 0.65 * Math.abs(Math.sin(this.time * 2 + p.sway));
        ctx.fillStyle = `rgba(94, 234, 212, ${0.45 * pulse})`;
        ctx.beginPath();
        ctx.arc(px, py, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  drawXiao(state) {
    const ctx = this.ctx;
    const xiao = this.xiao;
    const cx = xiao.x * this.width;
    const floorY = this.getFloorY();

    const isSitting = xiao.state === 'sit' || xiao.state === 'meditate';
    const isMeditating = xiao.state === 'meditate';
    const isWalking = xiao.state === 'walk';
    const highKarma = state.stats.karma > 70;
    const breath = Math.sin(this.time * 2.5) * 1.5;
    const walkBob = isWalking ? Math.abs(Math.sin(this.time * 9)) * 2.2 : 0;
    const sitDrop = isSitting ? 14 : 0;
    const baseY = floorY + sitDrop - walkBob;

    // 1. Тень на полу
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.beginPath();
    ctx.ellipse(cx, floorY + 3, isSitting ? 27 : 22, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 2. Вихрь Анемо при вызове или медитации
    if (xiao.vortexTimer > 0) {
      ctx.save();
      const alpha = Math.min(1, xiao.vortexTimer);
      ctx.strokeStyle = `rgba(45, 212, 191, ${alpha * 0.7})`;
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 3; i++) {
        const r = 24 + i * 11 + (1.4 - xiao.vortexTimer) * 18;
        ctx.beginPath();
        ctx.ellipse(cx, floorY - 18 - i * 16, r, r * 0.32, Math.sin(this.time * 8 + i) * 0.15, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Орбитальные частицы Анемо или тёмные миазмы кармы (>70%)
    for (const m of this.anemoMotes) {
      const ang = m.angle + this.time * m.speed;
      const mx = cx + Math.cos(ang) * m.radius;
      const my = baseY - 44 + m.yOffset + Math.sin(ang * 2) * 5;
      ctx.save();
      if (highKarma) {
        ctx.fillStyle = 'rgba(168, 85, 247, 0.72)';
        ctx.shadowColor = '#7E22CE';
      } else {
        ctx.fillStyle = 'rgba(45, 212, 191, 0.65)';
        ctx.shadowColor = '#2DD4BF';
      }
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(mx, my, m.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(cx, baseY);

    // Плавный поворот по направлению взгляда/движения
    ctx.save();
    const rawScaleX = xiao.visualFacing;
    const scaleX = Math.abs(rawScaleX) < 0.14 ? (rawScaleX >= 0 ? 0.14 : -0.14) : rawScaleX;
    ctx.scale(scaleX, 1);

    // Ноги / Сапоги или скрещённая поза сидя
    if (!isSitting) {
      const stride = isWalking ? Math.sin(this.time * 9) * 0.28 : 0;
      const drawLeg = (hipX, angle) => {
        ctx.save();
        ctx.translate(hipX, -24);
        ctx.rotate(angle);
        // Штанина с плавным скруглением
        ctx.fillStyle = '#18181b';
        ctx.beginPath();
        ctx.roundRect(-4.2, 0, 8.4, 18, 4);
        ctx.fill();
        // Сапог Ли Юэ с золотой отделкой
        ctx.fillStyle = '#0f2526';
        ctx.beginPath();
        ctx.roundRect(-4.8, 14, 10.5, 9.5, [3, 4, 4, 3]);
        ctx.fill();
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.roundRect(-4.8, 13.5, 9.6, 2.2, 1);
        ctx.fill();
        ctx.restore();
      };
      drawLeg(-7, stride);
      drawLeg(7, -stride);
    } else {
      // Аккуратно скрещённые ноги (поза лотоса / сидя)
      ctx.fillStyle = '#141418';
      ctx.beginPath();
      ctx.roundRect(-22, -19, 20, 9, 4.5);
      ctx.roundRect(2, -19, 20, 9, 4.5);
      ctx.fill();

      // Скрещённые голени и золотые отвороты сапог
      ctx.fillStyle = '#1c1c22';
      ctx.beginPath();
      ctx.ellipse(-9, -13, 13, 5.2, 0.22, 0, Math.PI * 2);
      ctx.ellipse(9, -13, 13, 5.2, -0.22, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0f2526';
      ctx.beginPath();
      ctx.roundRect(-19, -14, 9, 6, 3);
      ctx.roundRect(10, -14, 9, 6, 3);
      ctx.fill();
      ctx.fillStyle = '#F59E0B';
      ctx.fillRect(-13, -13, 2.2, 5);
      ctx.fillRect(10.8, -13, 2.2, 5);
    }

    // Ленты пояса позади
    const ribbonSway = Math.sin(this.time * 2.5) * 4;
    ctx.fillStyle = '#312e81';
    ctx.beginPath();
    ctx.moveTo(-12, -32 + breath);
    ctx.lineTo(-22 + ribbonSway, -6);
    ctx.lineTo(-12 + ribbonSway * 0.5, -5);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#0f766e';
    ctx.beginPath();
    ctx.moveTo(12, -32 + breath);
    ctx.lineTo(20 + ribbonSway, -8);
    ctx.lineTo(11 + ribbonSway * 0.5, -6);
    ctx.closePath();
    ctx.fill();

    // Торс (тёмный жилет Ли Юэ, золотая отделка, нефритовый орнамент)
    ctx.fillStyle = '#112224';
    ctx.beginPath();
    ctx.moveTo(-15, -50 + breath);
    ctx.lineTo(15, -50 + breath);
    ctx.lineTo(13, -22 + breath * 0.4);
    ctx.lineTo(-13, -22 + breath * 0.4);
    ctx.closePath();
    ctx.fill();

    // Белый асимметричный шёлк и фиолетово-золотой пояс
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(-14, -50 + breath);
    ctx.lineTo(-2, -38 + breath);
    ctx.lineTo(-14, -27 + breath * 0.5);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#4c1d95';
    ctx.fillRect(-13, -29 + breath * 0.4, 26, 6);
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(-5, -30 + breath * 0.4, 10, 7);
    ctx.fillStyle = '#2DD4BF';
    ctx.beginPath();
    ctx.arc(0, -26.5 + breath * 0.4, 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Высокий воротник и тёмный наплечник с золотой окантовкой
    ctx.fillStyle = '#0c1f21';
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-12, -50 + breath);
    ctx.lineTo(-10, -56 + breath);
    ctx.lineTo(10, -56 + breath);
    ctx.lineTo(12, -50 + breath);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Наплечник на левом плече
    ctx.fillStyle = '#0f282b';
    ctx.beginPath();
    ctx.moveTo(-18, -48 + breath);
    ctx.quadraticCurveTo(-15, -54 + breath, -7, -50 + breath);
    ctx.lineTo(-13, -44 + breath);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Золотые детали у шеи и нефритовый кулон на груди
    ctx.strokeStyle = '#FBBF24';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(-5.5, -49 + breath, 1.4, 0, Math.PI * 2);
    ctx.arc(5.5, -49 + breath, 1.4, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#2DD4BF';
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, -44 + breath, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Руки
    const eqAcc = state.equippedAccessories || [];
    const hasHandLantern = eqAcc.includes('acc_lantern');
    const armWave = isWalking ? Math.sin(this.time * 9) * 0.24 : 0;

    if (isMeditating) {
      // Во время медитации руки спокойно лежат на коленях
      ctx.save();
      ctx.translate(-15, -48 + breath);
      ctx.rotate(-0.34);
      ctx.fillStyle = '#f1f5f9';
      ctx.beginPath();
      ctx.roundRect(-4.5, 0, 8.5, 19, 4);
      ctx.fill();
      ctx.fillStyle = '#134e4a';
      ctx.beginPath();
      ctx.roundRect(-4, 17, 7.5, 9, 3.5);
      ctx.fill();
      ctx.restore();

      ctx.save();
      ctx.translate(15, -48 + breath);
      ctx.rotate(0.34);
      ctx.fillStyle = '#fde6d8';
      ctx.beginPath();
      ctx.roundRect(-3.5, 0, 7, 13, 3);
      ctx.fill();
      // Каноничная бирюзовая татуировка на правой руке
      ctx.strokeStyle = '#14B8A6';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(-1, 3);
      ctx.quadraticCurveTo(2.5, 6, -1.5, 9.5);
      ctx.moveTo(-2, 5.5);
      ctx.lineTo(1.5, 4.5);
      ctx.stroke();
      ctx.fillStyle = '#113033';
      ctx.beginPath();
      ctx.roundRect(-4, 11, 8, 15, 3.5);
      ctx.fill();
      ctx.restore();
    } else {
      // Левая рука (белый рукав Яксы + перчатка)
      ctx.save();
      ctx.translate(-15, -48 + breath);
      ctx.rotate(armWave + (xiao.state === 'react_happy' ? 0.15 : 0.08));
      ctx.fillStyle = '#f1f5f9';
      ctx.beginPath();
      ctx.roundRect(-5, 0, 9, 17, 4);
      ctx.fill();
      ctx.fillStyle = '#134e4a';
      ctx.beginPath();
      ctx.roundRect(-4, 14, 7, 8, 3);
      ctx.fill();
      ctx.restore();

      // Правая рука (открытое предплечье с татуировкой + тёмно-бирюзовый наруч + фонарик)
      ctx.save();
      ctx.translate(15, -48 + breath);
      const rightRot = hasHandLantern || xiao.state === 'lantern_hold' ? -0.45 : -armWave - 0.08;
      ctx.rotate(rightRot);
      ctx.fillStyle = '#fde6d8';
      ctx.beginPath();
      ctx.roundRect(-3, 0, 7, 11, 3);
      ctx.fill();

      // Каноничная бирюзовая татуировка на правой руке
      ctx.strokeStyle = '#14B8A6';
      ctx.lineWidth = 1.25;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-0.5, 2);
      ctx.quadraticCurveTo(3, 5, -1, 8);
      ctx.moveTo(-1.5, 4.2);
      ctx.lineTo(2, 3.5);
      ctx.stroke();

      ctx.fillStyle = '#113033';
      ctx.beginPath();
      ctx.roundRect(-4, 9, 8, 13, 3);
      ctx.fill();

      if (hasHandLantern) {
        // Золотой фонарик в руке
        ctx.save();
        ctx.translate(1, 21);
        ctx.rotate(-rightRot);
        ctx.strokeStyle = '#F59E0B';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, 7);
        ctx.stroke();
        const lg = ctx.createRadialGradient(0, 14, 1, 0, 14, 18);
        lg.addColorStop(0, 'rgba(253, 224, 71, 0.75)');
        lg.addColorStop(1, 'rgba(245, 158, 11, 0)');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.arc(0, 14, 18, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#F59E0B';
        ctx.strokeStyle = '#FEF3C7';
        ctx.beginPath();
        ctx.roundRect(-5, 7, 10, 12, 3);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    // Голова и волосы
    const headY = -74 + breath * 1.1;
    ctx.save();
    ctx.translate(0, headY);

    // Задние многослойные пряди волос (тёмно-бирюзовые шипы)
    ctx.fillStyle = '#0d2b2e';
    ctx.beginPath();
    ctx.moveTo(-26, -6);
    ctx.lineTo(-35, 10);
    ctx.lineTo(-24, 15);
    ctx.lineTo(-27, 25);
    ctx.lineTo(-11, 21);
    ctx.lineTo(0, 24);
    ctx.lineTo(11, 21);
    ctx.lineTo(27, 25);
    ctx.lineTo(24, 15);
    ctx.lineTo(35, 10);
    ctx.lineTo(26, -6);
    ctx.arc(0, -4, 26, 0, Math.PI, true);
    ctx.closePath();
    ctx.fill();

    // Лицо
    ctx.fillStyle = '#fdece2';
    ctx.beginPath();
    ctx.ellipse(0, 2, 22, 20, 0, 0, Math.PI * 2);
    ctx.fill();

    // Определение текущей эмоции
    let expr = xiao.emotion;
    if (expr === 'neutral') {
      if (highKarma || state.stats.energy < 22) expr = 'tired';
      else if (xiao.state === 'look_window') expr = 'calm';
    }

    // Румянец
    if (expr === 'blush' || expr === 'happy_closed') {
      ctx.fillStyle = expr === 'blush' ? 'rgba(244, 114, 182, 0.48)' : 'rgba(251, 146, 60, 0.25)';
      ctx.beginPath();
      ctx.ellipse(-12, 7.5, 4.5, 2.4, 0, 0, Math.PI * 2);
      ctx.ellipse(12, 7.5, 4.5, 2.4, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Каноничные вытянутые золотые глаза с красной подводкой
    const drawEye = (ex) => {
      const side = ex < 0 ? -1 : 1;
      if (xiao.isBlinking || expr === 'happy_closed') {
        ctx.strokeStyle = '#1e1b18';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        if (expr === 'happy_closed') {
          ctx.arc(ex, 4.2, 4.8, Math.PI * 1.12, Math.PI * 1.88);
        } else {
          ctx.moveTo(ex - 5, 3.2);
          ctx.lineTo(ex + 5, 3.2);
        }
        ctx.stroke();

        // Красная подводка даже при закрытом глазе
        ctx.strokeStyle = '#DC2626';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(ex + side * 4.2, 3.2);
        ctx.lineTo(ex + side * 7.2, 2.2);
        ctx.stroke();
        return;
      }

      const eyeH = expr === 'tired' ? 3.2 : 4.3;

      // Вытянутая миндалевидная форма белка
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(ex - 5.8, 3.2);
      ctx.quadraticCurveTo(ex, 3.2 - eyeH * 1.25, ex + 5.8, 2.7);
      ctx.quadraticCurveTo(ex, 3.2 + eyeH * 1.15, ex - 5.8, 3.2);
      ctx.closePath();
      ctx.fillStyle = '#fffbeb';
      ctx.fill();
      ctx.clip();

      // Радужка с градиентом от янтарного к золотому
      const irisGrad = ctx.createLinearGradient(ex, -1, ex, 7.5);
      irisGrad.addColorStop(0, '#D97706');
      irisGrad.addColorStop(0.55, '#F59E0B');
      irisGrad.addColorStop(1, '#FDE047');
      ctx.fillStyle = irisGrad;
      ctx.beginPath();
      ctx.ellipse(ex, 3.3, 4.0, expr === 'tired' ? 3.0 : 3.9, 0, 0, Math.PI * 2);
      ctx.fill();

      // Выразительный зрачок
      ctx.fillStyle = '#1c1917';
      ctx.beginPath();
      ctx.ellipse(ex, 3.3, 1.5, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Блик
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex - 1.4, 1.7, 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Красная подводка во внешнем уголке глаза
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex + side * 3.8, 2.4);
      ctx.lineTo(ex + side * 7.4, 1.1);
      ctx.stroke();

      // Аккуратный тёмный контур верхнего века
      ctx.strokeStyle = '#0f292b';
      ctx.lineWidth = 1.9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - side * 5.2, 3.1);
      ctx.quadraticCurveTo(ex, -1.6 + (expr === 'tired' ? 1.1 : 0), ex + side * 6.4, 1.8);
      ctx.stroke();
    };
    drawEye(-8.5);
    drawEye(8.5);

    // Брови
    ctx.strokeStyle = '#0f2e30';
    ctx.lineWidth = 1.7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (expr === 'frown' || expr === 'tired') {
      ctx.moveTo(-13, -5.2);
      ctx.lineTo(-5, -2.5);
      ctx.moveTo(13, -5.2);
      ctx.lineTo(5, -2.5);
    } else if (expr === 'blush' || expr === 'happy_closed') {
      ctx.moveTo(-13, -3.5);
      ctx.lineTo(-5, -5);
      ctx.moveTo(13, -3.5);
      ctx.lineTo(5, -5);
    } else {
      ctx.moveTo(-13, -4);
      ctx.lineTo(-5, -3.5);
      ctx.moveTo(13, -4);
      ctx.lineTo(5, -3.5);
    }
    ctx.stroke();

    // Рот
    ctx.strokeStyle = '#78350F';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    if (expr === 'happy_closed' || expr === 'calm') {
      ctx.arc(0, 11.5, 3, 0.15 * Math.PI, 0.85 * Math.PI);
    } else if (expr === 'frown') {
      ctx.arc(0, 14.5, 3, 1.15 * Math.PI, 1.85 * Math.PI);
    } else {
      ctx.moveTo(-2.8, 13);
      ctx.lineTo(2.8, 13);
    }
    ctx.stroke();

    // Чёлка с острыми многослойными кончиками
    ctx.fillStyle = '#12383b';
    ctx.beginPath();
    ctx.moveTo(-24, 3);
    ctx.quadraticCurveTo(-23, -24, 0, -24);
    ctx.quadraticCurveTo(23, -24, 24, 3);
    ctx.lineTo(19, 8);
    ctx.lineTo(16, -5);
    ctx.lineTo(12, 4);
    ctx.lineTo(6, -7);
    ctx.lineTo(0, 1);
    ctx.lineTo(-6, -7);
    ctx.lineTo(-12, 4);
    ctx.lineTo(-16, -5);
    ctx.lineTo(-19, 8);
    ctx.closePath();
    ctx.fill();

    // Плавные изогнутые бирюзовые пряди (градиент #0d2b2e -> #2DD4BF)
    const strandGrad = ctx.createLinearGradient(0, -18, 0, 11);
    strandGrad.addColorStop(0, '#0d2b2e');
    strandGrad.addColorStop(0.55, '#14B8A6');
    strandGrad.addColorStop(1, '#2DD4BF');
    ctx.fillStyle = strandGrad;

    // Левая боковая прядь
    ctx.beginPath();
    ctx.moveTo(-16, -15);
    ctx.bezierCurveTo(-22, -6, -23, 3, -19, 12);
    ctx.bezierCurveTo(-17, 4, -15, -4, -12, -13);
    ctx.closePath();
    ctx.fill();

    // Правая боковая прядь
    ctx.beginPath();
    ctx.moveTo(16, -15);
    ctx.bezierCurveTo(22, -6, 23, 3, 19, 12);
    ctx.bezierCurveTo(17, 4, 15, -4, 12, -13);
    ctx.closePath();
    ctx.fill();

    // Центральный акцентный локон
    ctx.beginPath();
    ctx.moveTo(-5, -18);
    ctx.bezierCurveTo(-8, -11, -9, -5, -10, 1);
    ctx.bezierCurveTo(-6, -4, -4, -10, -2, -17);
    ctx.closePath();
    ctx.fill();

    // Фиолетовый ромб на лбу
    ctx.fillStyle = '#9333EA';
    ctx.strokeStyle = '#E9D5FF';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(3.2, -9.5);
    ctx.lineTo(0, -5);
    ctx.lineTo(-3.2, -9.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Аксессуар: Венок из цветов Цинсинь
    if (eqAcc.includes('acc_wreath')) {
      const flowers = [-13, -4.5, 4.5, 13];
      for (let i = 0; i < flowers.length; i++) {
        const fx = flowers[i];
        const fy = -21 + Math.abs(fx) * 0.14;
        ctx.fillStyle = '#16a34a';
        ctx.beginPath();
        ctx.ellipse(fx - 3, fy + 1, 3, 1.6, -0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath();
        ctx.arc(fx, fy, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.arc(fx, fy, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Аксессуар: Детализированная Маска Яксы на боку головы
    if (eqAcc.includes('acc_mask')) {
      ctx.save();
      ctx.translate(18, -16);
      ctx.rotate(0.42);

      // Изогнутые рожки
      ctx.fillStyle = '#0c2326';
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-6, -6);
      ctx.quadraticCurveTo(-11, -13, -6, -16);
      ctx.quadraticCurveTo(-5, -11, -2.5, -8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(6, -6);
      ctx.quadraticCurveTo(11, -13, 6, -16);
      ctx.quadraticCurveTo(5, -11, 2.5, -8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Основа маски
      ctx.fillStyle = '#0f2e32';
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(-8.5, -6);
      ctx.lineTo(0, -9);
      ctx.lineTo(8.5, -6);
      ctx.lineTo(7.5, 5);
      ctx.lineTo(0, 10.5);
      ctx.lineTo(-7.5, 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Резные брови
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-6, -4);
      ctx.lineTo(-1, -1.5);
      ctx.moveTo(6, -4);
      ctx.lineTo(1, -1.5);
      ctx.stroke();

      // Прищуренные светящиеся бирюзовые глаза маски
      ctx.save();
      ctx.fillStyle = '#2DD4BF';
      ctx.shadowColor = '#2DD4BF';
      ctx.shadowBlur = 5;
      ctx.beginPath();
      ctx.moveTo(-6.2, -2);
      ctx.lineTo(-1.8, -0.3);
      ctx.lineTo(-5.5, 0.8);
      ctx.closePath();
      ctx.moveTo(6.2, -2);
      ctx.lineTo(1.8, -0.3);
      ctx.lineTo(5.5, 0.8);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Аккуратные клыки
      ctx.fillStyle = '#F8FAFC';
      ctx.beginPath();
      ctx.moveTo(-4.2, 4.2);
      ctx.lineTo(-3.0, 7.2);
      ctx.lineTo(-1.8, 4.5);
      ctx.moveTo(1.8, 4.5);
      ctx.lineTo(3.0, 7.2);
      ctx.lineTo(4.2, 4.2);
      ctx.fill();

      ctx.restore();
    }

    ctx.restore(); // конец головы
    ctx.restore(); // конец scaleX поворота

    // Если ест — рисуем угощение рядом (не зеркалится!)
    if (xiao.state === 'eat' && xiao.eatIcon) {
      ctx.font = '20px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(xiao.eatIcon, 24 * xiao.facing, -46 + Math.sin(this.time * 8) * 3);
    }

    ctx.restore(); // конец Сяо

    // Обновляем хитбоксы для прямых кликов/поглаживаний
    xiao.headBox = {
      x: cx - 30,
      y: baseY + headY - 28,
      w: 60,
      h: 54
    };
    xiao.bodyBox = {
      x: cx - 26,
      y: baseY - 54,
      w: 52,
      h: 56
    };
  }
}
