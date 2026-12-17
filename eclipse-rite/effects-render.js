const TAU = Math.PI * 2;
const FINISHER_SECONDS = 2.4;
const ACCENTS = { stone: '#ffc475', storm: '#74e5f9', ember: '#ff8357', moon: '#d0a3ff' };

const clamp = (n) => Math.min(1, Math.max(0, n));
const range = (t, start, end) => clamp((t - start) / (end - start));
export const finisherProgress = (seconds) => clamp(seconds / FINISHER_SECONDS);

function path(ctx, points, fill, outline) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  points.slice(1).forEach((point) => ctx.lineTo(...point));
  if (fill) {
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (outline) {
    ctx.strokeStyle = outline;
    ctx.stroke();
  }
}

function glow(ctx, x, y, radius, color, strength = 0.52) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, 'transparent');
  ctx.save();
  ctx.globalAlpha *= strength;
  ctx.fillStyle = gradient;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}

function ring(ctx, x, y, radius, flatness, color, thickness = 2) {
  ctx.strokeStyle = color;
  ctx.lineWidth = thickness;
  ctx.beginPath();
  ctx.ellipse(x, y, radius, radius * flatness, 0, 0, TAU);
  ctx.stroke();
}

function fragments(ctx, x, y, progress, count, distance, color, drop = 0) {
  ctx.save();
  ctx.globalAlpha *= 1 - progress;
  for (let i = 0; i < count; i++) {
    const angle = i * 2.399963;
    const length = distance * (0.28 + ((i * 17) % count) / count) * progress;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const endX = x + dx * length;
    const endY = y + dy * length + drop * progress ** 2;
    const tail = Math.max(2, (5 + i % 7) * (1 - progress));
    ctx.lineWidth = i % 4 ? 1.4 : 2.6;
    path(ctx, [[endX - dx * tail, endY - dy * tail], [endX, endY]], null, color);
    ctx.fillStyle = i % 3 ? color : '#fff3cb';
    ctx.fillRect(endX - 1, endY - 1, i % 5 ? 2 : 4, i % 5 ? 2 : 4);
  }
  ctx.restore();
}

function impact(ctx, x, y, life, color, blocked) {
  const radius = 11 + life * (blocked ? 47 : 64);
  ctx.globalAlpha = 1 - life;
  glow(ctx, x, y, 22 + life * 52, color, 0.72);
  ring(ctx, x, y, radius, 0.83, color, blocked ? 2 : 1.4);
  fragments(ctx, x, y, life, blocked ? 10 : 17, blocked ? 49 : 86, color, 25);
  if (life < 0.28 && !blocked) {
    const reach = 29 * Math.sin((1 - life / 0.28) * Math.PI / 2);
    const points = Array.from({ length: 12 }, (_, i) => {
      const angle = i * TAU / 12 - Math.PI / 12;
      const r = reach * (i % 2 ? 0.29 : 1);
      return [x + Math.cos(angle) * r, y + Math.sin(angle) * r];
    });
    path(ctx, points, '#fff2cc', color);
  }
}

function projectile(ctx, x, y, effect, color) {
  const direction = effect.direction || 1;
  const sphere = effect.fighterId === 'moon' ? 16 : 13;
  ctx.translate(x, y);
  ctx.scale(direction, 1);
  glow(ctx, 0, 0, 48, color, 0.75);
  const tail = ctx.createLinearGradient(-80, 0, 10, 0);
  tail.addColorStop(0, 'transparent');
  tail.addColorStop(1, color);
  path(ctx, [[-86, 3], [-35, -10], [3, -sphere], [sphere, 0], [1, sphere], [-41, 9]], tail);
  ring(ctx, -2, 0, sphere, 0.87, color, 2.5);
  glow(ctx, 0, 0, sphere, '#fff5d6', 0.95);
}

export function drawCombatEffects(ctx, effects, floor) {
  for (const effect of effects) {
    if (effect.type === 'finisher') continue;
    const { x } = effect;
    const y = floor - effect.y;
    const life = clamp(effect.age / effect.duration);
    const color = effect.color || '#fbe3af';
    ctx.save();
    switch (effect.type) {
      case 'hit': impact(ctx, x, y, life, color, false); break;
      case 'block': impact(ctx, x, y, life, color, true); break;
      case 'projectile': projectile(ctx, x, y, effect, color); break;
      case 'special':
        ctx.globalAlpha = 1 - life;
        glow(ctx, x, y, 60 + 57 * life, color);
        ring(ctx, x, y, 20 + 105 * life, 0.48, color, 2);
        fragments(ctx, x, y, life, 21, 130, color);
        break;
      case 'dust':
        for (let i = 0; i < 5; i++) {
          const offset = (i - 2) * (5 + 11 * life);
          glow(ctx, x + offset, y - (i % 3) * life * 10, 8 + 16 * life, color, (1 - life) * 0.36);
        }
        break;
    }
    ctx.restore();
  }
}

function seal(ctx, x, y, radius, flatness, color, turn) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, flatness);
  ctx.rotate(turn);
  ring(ctx, 0, 0, radius, 1, color, 3);
  ring(ctx, 0, 0, radius * 0.82, 1, color, 1.4);
  const points = Array.from({ length: 7 }, (_, i) => {
    const angle = i * TAU / 6;
    return [Math.cos(angle) * radius * 0.73, Math.sin(angle) * radius * 0.73];
  });
  path(ctx, points, null, color);
  for (let i = 0; i < 12; i++) {
    const angle = i * TAU / 12;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    path(ctx, [[dx * radius * 0.86, dy * radius * 0.86], [dx * radius * 0.95, dy * radius * 0.95]], null, color);
  }
  ctx.restore();
}

function stoneRite(ctx, x, floor, t, color, front) {
  if (!front) {
    seal(ctx, x, floor, 51 + 65 * t, 0.27, color, t * 1.8);
    for (const [dx, height] of [[-74, 99], [59, 150], [100, 94], [-110, 68]]) {
      const rise = height * Math.sin(range(t, 0.08, 0.97) * Math.PI);
      const left = x + dx - 18;
      const right = x + dx + 22;
      const peak = floor - rise;
      path(ctx, [[left, floor], [left + 4, peak + 14], [left + 21, peak - 3], [right - 5, peak + 8], [right, floor]], '#534136', color);
      path(ctx, [[left + 22, peak], [left + 24, floor], [right, floor], [right - 5, peak + 8]], '#282128');
    }
    return;
  }
  const fall = range(t, 0.15, 0.5);
  if (t < 0.55) {
    ctx.save();
    ctx.translate(x, 80 + fall ** 2 * (floor - 110));
    ctx.rotate(fall * 0.55);
    const boulder = [[-47, -25], [-13, -43], [27, -37], [54, -8], [40, 33], [-18, 37], [-53, 10]];
    glow(ctx, 0, 0, 83, color, 0.59);
    path(ctx, boulder, '#5d4237', color);
    path(ctx, [[-47, -25], [-13, -43], [27, -37], [14, -13], [-15, -6]], '#a47757');
    path(ctx, [[14, -13], [27, -37], [54, -8], [40, 33], [0, 21]], '#302633');
    ctx.restore();
  }
  if (t > 0.48) {
    const shock = range(t, 0.48, 0.98);
    fragments(ctx, x, floor - 8, shock, 42, 252, color, 74);
    ring(ctx, x, floor, 18 + 258 * shock, 0.17, color, 2.4 * (1 - shock) + 0.5);
  }
}

function bolt(ctx, x, y, endX, endY, seed, color, width) {
  const points = [[x, y]];
  for (let i = 1; i < 12; i++) {
    const side = Math.sin(seed + i * 1.96) * 23 * Math.sin((i / 12) * Math.PI);
    points.push([x + (endX - x) * i / 12 + side, y + (endY - y) * i / 12]);
  }
  points.push([endX, endY]);
  ctx.lineWidth = width + 5;
  path(ctx, points, null, `${color}55`);
  ctx.lineWidth = width;
  path(ctx, points, null, '#d8f8ff');
}

function stormRite(ctx, x, floor, t, color, front) {
  const y = floor - 66;
  if (!front) {
    glow(ctx, x, y - 92, 150, color, 0.64);
    seal(ctx, x, floor, 75 + t * 47, 0.33, color, -2.3 * t);
    return;
  }
  if (t > 0.18 && t < 0.78) {
    const strength = Math.sin(range(t, 0.18, 0.78) * Math.PI);
    ctx.lineWidth = 4;
    glow(ctx, x, y, 114, color, strength * 0.73);
    bolt(ctx, x - 88, -10, x, y + 44, t * 11, color, 1 + strength * 3);
    bolt(ctx, x + 115, 35, x + 7, y, t * 14 + 2, color, 1.1 + 1.4 * strength);
    bolt(ctx, x - 88, 176, x + 3, y + 28, t * 12 + 6, color, 1.2);
  }
  if (t > 0.27) fragments(ctx, x, y, range(t, 0.27, 1), 42, 245, color, 35);
}

function flameWing(ctx, side, lift, color) {
  ctx.save();
  ctx.scale(side, 1);
  ctx.rotate(-0.38 + lift * 0.48);
  for (let i = 0; i < 10; i++) {
    const span = 103 + i * 15;
    const y = 18 - i * 12;
    const feather = ctx.createLinearGradient(0, 0, span, y);
    feather.addColorStop(0, '#fff3a3');
    feather.addColorStop(0.54, color);
    feather.addColorStop(1, '#f3793a25');
    ctx.strokeStyle = feather;
    ctx.lineWidth = 1 + (10 - i) * 0.85;
    ctx.beginPath();
    ctx.moveTo(0, 11);
    ctx.bezierCurveTo(span * 0.24, -92 + y * 0.35, span * 0.64, 82 + y, span, y);
    ctx.stroke();
  }
  ctx.restore();
}

function emberRite(ctx, x, floor, t, color, front) {
  const lift = range(t, 0.12, 0.93);
  const y = floor - 32 - lift * 258;
  if (!front) {
    seal(ctx, x, floor, 85 + t * 57, 0.33, color, t * 2);
    glow(ctx, x, y, 164, color, 0.64);
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  flameWing(ctx, 1, Math.sin(t * 7), color);
  flameWing(ctx, -1, Math.sin(t * 7), color);
  path(ctx, [[-17, 20], [-7, -18], [-9, -34], [7, -42], [25, -30], [9, -24], [8, -10], [14, 20], [0, 52]], '#ffd487', color);
  ctx.restore();
  const drift = range(t, 0.2, 1);
  fragments(ctx, x, floor - 115, drift, 36, 224, color, -235);
}

function moonRite(ctx, x, floor, t, color, front) {
  const radius = 66 + range(t, 0.06, 0.43) * 48;
  const y = floor - 156;
  if (!front) {
    glow(ctx, x, y, radius * 2.15, color, 0.74);
    ctx.fillStyle = '#1b1229';
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();
    ring(ctx, x, y, radius, 1, color, 3.5);
    ring(ctx, x, y, radius + 8, 1, `${color}79`, 1.4);
    seal(ctx, x, floor, 100 + 56 * t, 0.33, color, -3.7 * t);
    return;
  }
  ctx.translate(x, y);
  for (let i = 0; i < 3; i++) {
    ctx.rotate(t * 2 + i * 0.45);
    ctx.lineWidth = 3 - i * 0.55;
    ctx.strokeStyle = i ? `${color}a0` : '#efe0ff';
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 1.46, (0.2 + i * 0.1) * radius, 0, -t * 2, Math.PI * (0.45 + t));
    ctx.stroke();
  }
  fragments(ctx, 0, 0, range(t, 0.12, 1), 38, 250, color, -35);
}

const RITES = { stone: stoneRite, storm: stormRite, ember: emberRite, moon: moonRite };

export function drawFinisher(ctx, state, floor, front) {
  const winner = state.fighters[state.winner];
  const loser = state.fighters[1 - state.winner];
  if (!winner || !loser) return;
  const progress = finisherProgress(state.phaseTime);
  const fade = range(progress, 0, 0.14) * (1 - range(progress, 0.79, 1));
  const color = ACCENTS[winner.id] || ACCENTS.stone;
  ctx.save();
  ctx.globalAlpha = fade;
  if (!front) {
    ctx.fillStyle = '#05030ac9';
    ctx.fillRect(0, 0, 960, 540);
  }
  (RITES[winner.id] || stoneRite)(ctx, loser.x, floor, progress, color, front);
  ctx.restore();
}
