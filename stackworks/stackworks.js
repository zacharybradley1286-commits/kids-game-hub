import { COLS, ROWS, SWEEP_MAX, PIECES, createGame } from './engine.js';

const ui = Object.fromEntries([...document.querySelectorAll('[id]')].map(node => [node.id, node]));
const { board, curtain, start, pause, sweep, charge, status } = ui;
const next = ui['next-piece'];
const context = board.getContext('2d');
const preview = next.getContext('2d');
const movementButtons = [...document.querySelectorAll('button[data-move]')];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const moves = {
  ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'soft', ArrowUp: 'rotate',
  KeyZ: 'counterRotate', Space: 'drop', KeyC: 'sweep'
};
const repeatingMoves = new Set(['left', 'right', 'soft']);
const bestKey = 'stackworks.best';
const cell = board.width / COLS;
const pieceIds = Object.keys(PIECES);

let game;
let screen = 'ready';
let shownState;
let lastEvent;
let flash;
let lastTime;
let bestScore;

try { bestScore = Number(localStorage.getItem(bestKey)) || 0; }
catch { bestScore = 0; }

function tile(ctx, x, y, size, color, ghost = false) {
  ctx.save();
  ctx.translate(x, y);
  if (ghost) {
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 3]);
    ctx.strokeRect(4, 4, size - 8, size - 8);
    ctx.restore();
    return;
  }
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(1, 1, size - 2, size - 2, 4);
  ctx.fill();
  ctx.fillStyle = '#ffffff54';
  ctx.fillRect(5, 4, size - 10, 2);
  ctx.fillStyle = '#0d182c38';
  ctx.fillRect(4, size - 6, size - 8, 3);
  ctx.strokeStyle = '#12274330';
  ctx.strokeRect(6.5, 8.5, size - 13, size - 16);
  ctx.restore();
}

function paintGrid() {
  context.fillStyle = '#172638';
  context.fillRect(0, 0, board.width, board.height);
  context.beginPath();
  context.strokeStyle = '#34495d';
  for (let x = 1; x < COLS; x++) {
    context.moveTo(x * cell + 0.5, 0);
    context.lineTo(x * cell + 0.5, board.height);
  }
  for (let y = 1; y < ROWS; y++) {
    context.moveTo(0, y * cell + 0.5);
    context.lineTo(board.width, y * cell + 0.5);
  }
  context.stroke();
}

function paintPiece(piece, y, ghost = false) {
  const { color } = PIECES[piece.id];
  for (const [dx, dy] of piece.cells) {
    if (y + dy >= 0) tile(context, (piece.x + dx) * cell, (y + dy) * cell, cell, color, ghost);
  }
}

function paintBoard(state, now = 0) {
  paintGrid();
  if (!state) {
    const heights = [1, 3, 3, 1, 0, 2, 4, 4, 2, 3, 1];
    heights.forEach((height, x) => {
      for (let y = 1; y <= height; y++) {
        const id = pieceIds[Math.floor((x + 2 * y) / 2) % pieceIds.length];
        tile(context, x * cell, (ROWS - y) * cell, cell, PIECES[id].color);
      }
    });
    return;
  }
  state.board.forEach((row, y) => row.forEach((id, x) => {
    if (id) tile(context, x * cell, y * cell, cell, PIECES[id].color);
  }));
  if (state.active && !state.over) {
    if (state.ghostY > state.active.y) paintPiece(state.active, state.ghostY, true);
    paintPiece(state.active, state.active.y);
  }
  if (flash && !reduceMotion.matches) {
    const progress = (now - flash.start) / 200;
    if (progress >= 1) flash = undefined;
    else {
      context.fillStyle = `rgba(255, 224, 136, ${0.27 * (1 - progress)})`;
      flash.rows.forEach(y => context.fillRect(0, y * cell, board.width, cell));
    }
  } else if (flash) flash = undefined;
}

function paintNext(id) {
  preview.clearRect(0, 0, next.width, next.height);
  const piece = PIECES[id];
  next.setAttribute('aria-label', piece ? `Next piece: ${piece.name}` : 'No piece queued');
  if (!piece) return;
  const minX = Math.min(...piece.cells.map(([x]) => x));
  const minY = Math.min(...piece.cells.map(([, y]) => y));
  const width = Math.max(...piece.cells.map(([x]) => x)) - minX + 1;
  const height = Math.max(...piece.cells.map(([, y]) => y)) - minY + 1;
  const size = Math.min(22, Math.floor((next.width - 10) / width), Math.floor((next.height - 10) / height));
  const left = (next.width - width * size) / 2;
  const top = (next.height - height * size) / 2;
  piece.cells.forEach(([x, y]) => tile(preview, left + (x - minX) * size, top + (y - minY) * size, size, piece.color));
}

function displayScreen(mode) {
  screen = mode;
  lastTime = undefined;
  curtain.hidden = mode === 'playing';
  start.disabled = mode === 'playing';
  pause.textContent = mode === 'paused' ? 'Resume' : 'Pause';
  pause.disabled = mode !== 'playing' && mode !== 'paused';
  movementButtons.forEach(button => { button.disabled = mode !== 'playing'; });
  sweep.disabled = mode !== 'playing' || (game?.state.charge ?? 0) < SWEEP_MAX;
  if (mode === 'playing') {
    board.focus({ preventScroll: true });
    return;
  }
  const screens = {
    ready: ['Ready to stack?', 'Fill a row all the way across to clear it.', 'Start game'],
    paused: ['Paused', 'Pick up where you left off.', 'Resume'],
    over: ['Chute full', `Final score: ${game?.state.score.toLocaleString() ?? 0}`, 'Play again']
  };
  const [title, description, action] = screens[mode];
  ui['game-title'].textContent = title;
  ui['game-description'].textContent = description;
  start.textContent = action;
  if (mode !== 'ready') start.focus({ preventScroll: true });
}

function announce(event, now) {
  if (!event || event === lastEvent) return;
  lastEvent = event;
  if (event.kind === 'clear' || event.kind === 'sweep') {
    if (event.rows?.length) flash = { rows: event.rows, start: now };
    status.textContent = event.kind === 'sweep' ? 'Sweep cleared the lowest row.'
      : `${event.rows.length} ${event.rows.length === 1 ? 'row' : 'rows'} cleared.`;
  }
  if (event.kind === 'sweepBlocked') status.textContent = 'Move or drop the piece, then try Sweep again.';
}

function refresh(now = performance.now()) {
  const state = game.state;
  if (state.score > bestScore) {
    bestScore = state.score;
    try { localStorage.setItem(bestKey, String(bestScore)); } catch { /* Storage may be turned off. */ }
  }
  if (shownState?.score !== state.score) ui.score.textContent = state.score.toLocaleString();
  ui.best.textContent = bestScore.toLocaleString();
  ui.rows.textContent = state.lines;
  ui.level.textContent = state.level;
  if (shownState?.next !== state.next) paintNext(state.next);
  const ready = state.charge >= SWEEP_MAX;
  const canSweep = ready && state.board.some(row => row.some(Boolean));
  charge.setAttribute('aria-valuenow', state.charge);
  [...charge.children].forEach((segment, index) => segment.classList.toggle('filled', index < state.charge));
  sweep.disabled = screen !== 'playing' || !canSweep;
  ui['sweep-hint'].textContent = !ready ? 'Clear four rows to charge. Sweep removes the lowest occupied row.'
    : !canSweep ? 'Charged. Sweep is ready after a piece lands.'
    : state.event?.kind === 'sweepBlocked' ? 'Move or drop the piece, then try again.' : 'Charged. Use Sweep to clear the lowest occupied row.';
  announce(state.event, now);
  if (state.over && screen !== 'over') {
    displayScreen('over');
    status.textContent = `Game over. Score ${state.score}.`;
  }
  shownState = state;
  paintBoard(state, now);
}

function startOrResume() {
  if (screen !== 'paused') {
    game = createGame();
    shownState = lastEvent = flash = undefined;
    status.textContent = 'Game started.';
  }
  displayScreen('playing');
  refresh();
}

function togglePause() {
  if (screen === 'playing') displayScreen('paused');
  else if (screen === 'paused') startOrResume();
}

function act(move) {
  if (screen !== 'playing') return;
  game.act(move);
  if (game.state !== shownState) refresh();
}

function frame(now) {
  if (screen === 'playing') {
    if (lastTime !== undefined) game.tick(Math.min(100, now - lastTime));
    lastTime = now;
    if (game.state !== shownState) refresh(now);
    else if (flash) paintBoard(shownState, now);
  }
  requestAnimationFrame(frame);
}

start.addEventListener('click', startOrResume);
pause.addEventListener('click', togglePause);
sweep.addEventListener('click', () => { board.focus({ preventScroll: true }); act('sweep'); });
movementButtons.forEach(button => button.addEventListener('click', () => act(button.dataset.move)));
document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if ((event.code === 'Escape' || event.code === 'KeyP') && (screen === 'playing' || screen === 'paused')) {
    event.preventDefault();
    if (!event.repeat) togglePause();
    return;
  }
  const move = moves[event.code];
  if (screen !== 'playing' || !move || (event.code === 'Space' && event.target.closest('button, a, summary'))) return;
  event.preventDefault();
  if (!event.repeat || repeatingMoves.has(move)) act(move);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && screen === 'playing') displayScreen('paused');
});

ui.best.textContent = bestScore.toLocaleString();
displayScreen('ready');
paintBoard();
requestAnimationFrame(frame);
