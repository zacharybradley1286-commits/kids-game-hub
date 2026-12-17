import { drawCombatEffects, drawFinisher, finisherProgress } from './effects-render.js';

const WIDTH = 960;
const HEIGHT = 540;
const FLOOR = 443;
const SPRITE_ANCHOR = [144, 239];
const FRAMES = { idle: 0, walk: 1, punch: 2, kick: 3, block: 4, crouch: 5, special: 6, hurt: 7 };
const SCHOOLS = {
  stone: { color: '#efb46c', cloth: '#816040', trim: '#db9a56', skin: '#b68460', size: 1.03 },
  storm: { color: '#7addeb', cloth: '#2d626b', trim: '#69d6e8', skin: '#ad785e', size: 0.91 },
  ember: { color: '#ff9a56', cloth: '#803e38', trim: '#fd9f50', skin: '#c0906d', size: 0.98 },
  moon: { color: '#c9a0fc', cloth: '#574971', trim: '#ba9de5', skin: '#bf9b84', size: 0.94 },
};
const ARENAS = {
  basalt: { sky: '#262336', rock: '#27212a', light: '#dd985a', floor: '#463735' },
  sky: { sky: '#183b4c', rock: '#182d38', light: '#90deed', floor: '#39464a' },
  lunar: { sky: '#282240', rock: '#231f35', light: '#b5a2e2', floor: '#3c3448' },
};

function loadAsset(file) {
  const image = new Image();
  image.decoding = 'async';
  const ready = new Promise((resolve) => {
    image.onload = resolve;
    image.onerror = resolve;
  });
  image.src = new URL(`./assets/${file}.webp`, import.meta.url).href;
  return { image, ready };
}

function drawScenery(ctx, image, arenaId) {
  if (image?.naturalWidth) {
    const scale = Math.max(WIDTH / image.naturalWidth, HEIGHT / image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    ctx.drawImage(image, (WIDTH - width) / 2, (HEIGHT - height) / 2, width, height);
    return;
  }

  const colors = ARENAS[arenaId] || ARENAS.basalt;
  const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  sky.addColorStop(0, '#10101d');
  sky.addColorStop(0.72, colors.sky);
  sky.addColorStop(1, '#15121d');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const moon = ctx.createRadialGradient(480, 183, 45, 480, 183, 290);
  moon.addColorStop(0, `${colors.light}70`);
  moon.addColorStop(1, `${colors.light}00`);
  ctx.fillStyle = moon;
  ctx.fillRect(0, 0, WIDTH, 430);
  ctx.fillStyle = colors.light;
  ctx.beginPath();
  ctx.arc(480, 183, 69, 0, Math.PI * 2);
  ctx.fill();
  drawTemple(ctx, colors);
}

function drawTemple(ctx, colors) {
  ctx.fillStyle = colors.rock;
  for (const x of [32, 145, 760, 874]) {
    ctx.fillRect(x, 110, 52, 291);
    ctx.fillRect(x - 10, 100, 72, 26);
    ctx.fillRect(x - 14, 359, 80, 52);
    ctx.fillStyle = `${colors.light}33`;
    ctx.fillRect(x + 7, 126, 4, 241);
    ctx.fillStyle = colors.rock;
  }
  const floor = ctx.createLinearGradient(0, 380, 0, HEIGHT);
  floor.addColorStop(0, colors.floor);
  floor.addColorStop(1, '#15111a');
  ctx.fillStyle = floor;
  ctx.fillRect(0, 380, WIDTH, 160);
  ctx.strokeStyle = `${colors.light}22`;
  for (let x = -600; x < 1500; x += 165) {
    ctx.beginPath();
    ctx.moveTo(480 + (x - 480) * 0.18, 380);
    ctx.lineTo(x, HEIGHT);
    ctx.stroke();
  }
  ctx.fillStyle = `${colors.light}22`;
  for (const y of [381, 405, 443, 495]) ctx.fillRect(0, y, WIDTH, 1);
}

function drawAir(ctx, now, arenaId) {
  const { light } = ARENAS[arenaId] || ARENAS.basalt;
  ctx.fillStyle = light;
  for (let i = 0; i < 34; i++) {
    const x = ((i * 131.39 + now * (4 + i % 7)) % (WIDTH + 40)) - 20;
    const y = 55 + ((i * 74.27) % 355) + Math.sin(i + now * 0.6) * 17;
    ctx.globalAlpha = 0.12 + (0.5 + 0.5 * Math.sin(now * 0.95 + i)) * 0.21;
    ctx.fillRect(x, y, i % 3 ? 1 : 2, i % 4 ? 1 : 2);
  }
  ctx.globalAlpha = 1;
}

function drawShadow(ctx, fighter, index, visual) {
  const x = fighter.x + visual.x;
  const separation = fighter.y + visual.y;
  ctx.save();
  ctx.translate(x, FLOOR + 2);
  ctx.scale(1, 0.22);
  const radius = fighter.pose === 'down' ? 87 : 60;
  const gradient = ctx.createRadialGradient(0, 0, 8, 0, 0, radius);
  gradient.addColorStop(0, 'rgba(6, 3, 10, .85)');
  gradient.addColorStop(0.65, 'rgba(6, 3, 10, .54)');
  gradient.addColorStop(1, 'rgba(6, 3, 10, 0)');
  ctx.globalAlpha = Math.max(0.24, 1 - separation / 155);
  ctx.fillStyle = gradient;
  ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
  if (fighter.pose !== 'down') {
    ctx.beginPath();
    ctx.arc(0, 0, 41, 0, Math.PI * 2);
    ctx.strokeStyle = index === 0 ? '#f3bf7190' : '#8bdbf590';
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
  ctx.restore();
}

function selectPose(fighter, t) {
  switch (fighter.pose) {
    case 'walk': return { frame: Math.sin(t * 22) > -0.18 ? 'walk' : 'idle', x: 0, y: Math.abs(Math.sin(t * 12)) * 4, angle: 0.04, stretch: 1 };
    case 'jump': return { frame: 'walk', x: -2, y: 0, angle: 0.14 - Math.min(t, 0.7) * 0.4, stretch: 0.98 };
    case 'punch': return { frame: fighter.attack?.fired === false ? 'idle' : 'punch', x: -5 + Math.sin(Math.min(t / 0.33, 1) * Math.PI) * 14, y: 0, angle: 0.025, stretch: 1 };
    case 'kick': return { frame: fighter.attack?.fired === false && t < 0.1 ? 'idle' : 'kick', x: 8 * Math.sin(Math.min(t / 0.5, 1) * Math.PI), y: 1, angle: 0, stretch: 1 };
    case 'special': return { frame: 'special', x: 2, y: Math.sin(t * 13) * 3, angle: -0.025, stretch: 1.035 };
    case 'hurt': return { frame: 'hurt', x: -7, y: 1, angle: -0.08, stretch: 0.99 };
    case 'down': return { frame: 'hurt', x: 0, y: 13, angle: -1.45 * Math.min(1, t / 0.24), stretch: 0.95 };
    case 'win': return { frame: t < 0.35 ? 'special' : 'idle', x: 0, y: 1, angle: -0.03, stretch: 1 + Math.sin(t * 6) * 0.012 };
    case 'block': return { frame: 'block', x: -2, y: 0, angle: -0.035, stretch: 0.99 };
    case 'crouch': return { frame: 'crouch', x: 0, y: 0, angle: 0, stretch: 1 };
    default: return { frame: 'idle', x: 0, y: 0, angle: Math.sin(t * 4) * 0.012, stretch: 1 + Math.sin(t * 5) * 0.012 };
  }
}

function drawAtlas(ctx, image, frame) {
  const index = FRAMES[frame] ?? 0;
  const cellWidth = image.naturalWidth / 4;
  const cellHeight = image.naturalHeight / 2;
  const anchorX = cellWidth === 320 ? SPRITE_ANCHOR[0] : cellWidth / 2;
  ctx.drawImage(image, (index % 4) * cellWidth, Math.floor(index / 4) * cellHeight,
    cellWidth, cellHeight, -anchorX, -SPRITE_ANCHOR[1], cellWidth, cellHeight);
}

function drawFighter(ctx, fighter, image, now, visual) {
  const team = SCHOOLS[fighter.id] || SCHOOLS.stone;
  const animatedFighter = visual.casting ? { ...fighter, pose: 'special' } : fighter;
  const pose = selectPose(animatedFighter, Math.max(0, fighter.poseTime ?? now));
  const originY = FLOOR - fighter.y - visual.y - pose.y;
  ctx.save();
  ctx.translate(fighter.x + visual.x + fighter.facing * pose.x, originY);
  ctx.scale(fighter.facing * team.size, team.size * pose.stretch);
  ctx.rotate(pose.angle + visual.angle);
  ctx.globalAlpha = visual.alpha;
  if (fighter.pose === 'special' || visual.aura) {
    ctx.shadowColor = team.color;
    ctx.shadowBlur = visual.aura ? 20 : 11;
  }
  ctx.imageSmoothingEnabled = false;
  if (image?.naturalWidth) drawAtlas(ctx, image, pose.frame);
  else drawSilhouette(ctx, team, pose.frame);
  ctx.restore();
}

function limb(ctx, points, width, color) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (const point of points.slice(1)) ctx.lineTo(...point);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = width + 4;
  ctx.strokeStyle = '#171521';
  ctx.stroke();
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function drawSilhouette(ctx, team, frame) {
  ctx.save();
  if (frame === 'crouch') ctx.scale(1.12, 0.64);
  const rightKnee = frame === 'kick' ? [45, -104] : [24, -57];
  const rightBoot = frame === 'kick' ? [88, -122] : [34, -10];
  const leftBoot = frame === 'walk' ? [-48, -7] : [-26, -9];
  const hand = frame === 'punch' ? [88, -155] : [39, -154];
  const backHand = frame === 'special' ? [-12, -206] : [15, -158];
  limb(ctx, [[-10, -102], [-24, -55], leftBoot], 25, team.cloth);
  limb(ctx, [[12, -106], rightKnee, rightBoot], 28, team.cloth);
  limb(ctx, [[-24, -157], [-38, -132], backHand], 17, team.trim);
  const tunic = ctx.createLinearGradient(-27, 0, 26, 0);
  tunic.addColorStop(0, team.cloth);
  tunic.addColorStop(0.56, team.trim);
  tunic.addColorStop(1, team.cloth);
  ctx.fillStyle = tunic;
  ctx.beginPath();
  ctx.moveTo(-28, -158);
  ctx.quadraticCurveTo(0, -181, 29, -157);
  ctx.lineTo(20, -111);
  ctx.lineTo(32, -82);
  ctx.lineTo(-27, -91);
  ctx.closePath();
  ctx.fill();
  limb(ctx, [[18, -153], [38, -130], hand], 19, team.trim);
  const face = ctx.createLinearGradient(-14, 0, 20, 0);
  face.addColorStop(0, '#42313a');
  face.addColorStop(1, team.skin);
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.ellipse(6, -181, 15, 21, 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#272230';
  ctx.fillRect(-7, -187, 24, 5);
  ctx.restore();
}

function displacement(state, fighter, index) {
  const still = { x: 0, y: 0, angle: 0, alpha: 1, aura: false };
  if (state.phase !== 'finisher') return still;
  if (index === state.winner) return { ...still, aura: true, casting: true };
  const winner = state.fighters[state.winner];
  const progress = finisherProgress(state.phaseTime);
  const lift = Math.sin(Math.max(0, (progress - 0.24) / 0.76) * Math.PI);
  const heights = { stone: 31, storm: 64, ember: 62, moon: 46 };
  return {
    x: (fighter.x < winner.x ? -1 : 1) * lift * (winner.id === 'stone' ? 24 : 12),
    y: lift * (heights[winner.id] ?? 32),
    angle: lift * (winner.id === 'moon' ? -0.12 : 0.22),
    alpha: winner.id === 'moon' ? 1 - lift * 0.35 : 1,
    aura: true,
  };
}

export async function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const fighters = Object.fromEntries(Object.keys(SCHOOLS).map((id) => [id, loadAsset(`${id}-sprites`)]));
  const arenas = Object.fromEntries(Object.keys(ARENAS).map((id) => [id, loadAsset(id)]));
  const ready = Promise.all([...Object.values(fighters), ...Object.values(arenas)].map((asset) => asset.ready));

  return {
    ready,
    draw(state, now) {
      if (!state) return;
      ctx.setTransform(canvas.width / WIDTH, 0, 0, canvas.height / HEIGHT, 0, 0);
      ctx.imageSmoothingEnabled = true;
      drawScenery(ctx, arenas[state.arenaId]?.image, state.arenaId);
      drawAir(ctx, now, state.arenaId);
      const visuals = state.fighters.map((fighter, index) => displacement(state, fighter, index));
      if (state.phase === 'finisher') drawFinisher(ctx, state, FLOOR, false);
      state.fighters.forEach((fighter, index) => drawShadow(ctx, fighter, index, visuals[index]));
      state.fighters.forEach((fighter, index) => drawFighter(ctx, fighter, fighters[fighter.id]?.image, now, visuals[index]));
      drawCombatEffects(ctx, state.effects || [], FLOOR);
      if (state.phase === 'finisher') drawFinisher(ctx, state, FLOOR, true);
    },
  };
}
