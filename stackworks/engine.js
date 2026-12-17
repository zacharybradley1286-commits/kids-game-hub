export const COLS = 11;
export const ROWS = 18;
export const SWEEP_MAX = 4;

const LOCK_DELAY = 350;
const LOCK_RESETS = 8;
const ROWS_PER_LEVEL = 6;
const MIN_GRAVITY = 95;

function shape(name, color, cells) {
  return Object.freeze({ name, color, cells: Object.freeze(cells.map(cell => Object.freeze(cell))) });
}

export const PIECES = Object.freeze({
  rail: shape('Rail', '#49cfba', [[0, 0], [1, 0], [2, 0]]),
  elbow: shape('Elbow', '#f29e64', [[0, 0], [0, 1], [1, 1]]),
  fork: shape('Fork', '#b49bfd', [[0, 0], [1, 0], [2, 0], [1, 1], [1, 2]]),
  stair: shape('Stair', '#a9d369', [[0, 0], [1, 0], [1, 1], [2, 1], [2, 2]]),
  cradle: shape('Cradle', '#f4d173', [[0, 0], [2, 0], [0, 1], [1, 1], [2, 1]]),
  key: shape('Key', '#f38baa', [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2]]),
  tile: shape('Tile', '#7ab6fa', [[0, 0], [1, 0], [0, 1], [1, 1]])
});

const IDS = Object.keys(PIECES);
const KICKS = [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, -1], [-1, -1], [1, -1], [0, -2]];
const emptyRow = () => Array(COLS).fill(null);
const widthOf = cells => Math.max(...cells.map(([x]) => x)) + 1;
const heightOf = cells => Math.max(...cells.map(([, y]) => y)) + 1;

function makeBag(random) {
  const bag = [...IDS];
  for (let last = bag.length - 1; last > 0; last--) {
    const index = Math.floor(random() * (last + 1));
    [bag[index], bag[last]] = [bag[last], bag[index]];
  }
  return bag;
}

function freshPiece(id) {
  const { cells } = PIECES[id];
  return { id, cells, x: Math.floor((COLS - widthOf(cells)) / 2), y: 0 };
}

function fits(board, { cells, x, y }) {
  return cells.every(([dx, dy]) => {
    const column = x + dx;
    const row = y + dy;
    return column >= 0 && column < COLS && row >= -2 && row < ROWS &&
      (row < 0 || board[row][column] === null);
  });
}

function landingRow(board, piece) {
  let y = piece.y;
  while (fits(board, { ...piece, y: y + 1 })) y++;
  return y;
}

function settle(board, piece) {
  const stamped = board.map(row => [...row]);
  for (const [dx, dy] of piece.cells) stamped[piece.y + dy][piece.x + dx] = piece.id;
  const rows = [];
  const remaining = stamped.filter((row, index) => {
    if (row.every(cell => cell !== null)) {
      rows.push(index);
      return false;
    }
    return true;
  });
  return { rows, board: [...Array.from({ length: rows.length }, emptyRow), ...remaining] };
}

function rotation(piece, clockwise) {
  const size = clockwise ? heightOf(piece.cells) : widthOf(piece.cells);
  return piece.cells.map(([x, y]) => clockwise ? [size - y - 1, x] : [y, size - x - 1]);
}

function gravityFor(level) {
  return Math.max(MIN_GRAVITY, 890 * 0.84 ** (level - 1));
}

export function createGame(random = Math.random) {
  let bag = [];
  const draw = () => {
    if (!bag.length) bag = makeBag(random);
    const [id, ...rest] = bag;
    bag = rest;
    return id;
  };
  const board = Array.from({ length: ROWS }, emptyRow);
  const active = freshPiece(draw());
  let state = {
    board, active, next: draw(), ghostY: landingRow(board, active),
    score: 0, lines: 0, level: 1, charge: 0, over: false, event: null
  };
  let gravityElapsed = 0;
  let lockElapsed = 0;
  let lockResets = 0;

  function move(active, score = state.score) {
    state = { ...state, active, ghostY: landingRow(state.board, active), score };
  }

  function tryPosition(candidate) {
    if (!fits(state.board, candidate)) return false;
    const grounded = state.active.y === state.ghostY;
    move(candidate);
    if (!grounded || state.active.y !== state.ghostY) lockElapsed = 0;
    else if (lockResets < LOCK_RESETS) {
      lockElapsed = 0;
      lockResets++;
    }
    return true;
  }

  function endRun() {
    state = { ...state, over: true, event: { kind: 'over' } };
  }

  function land() {
    const piece = state.active;
    if (piece.cells.some(([, dy]) => piece.y + dy < 0)) {
      endRun();
      return;
    }
    const { board, rows } = settle(state.board, piece);
    const lines = state.lines + rows.length;
    const score = state.score + (5 + rows.length ** 2 * 100) * state.level;
    const active = freshPiece(state.next);
    const over = !fits(board, active);
    state = {
      board, active, next: draw(), ghostY: over ? active.y : landingRow(board, active),
      score, lines, level: 1 + Math.floor(lines / ROWS_PER_LEVEL),
      charge: Math.min(SWEEP_MAX, state.charge + rows.length), over,
      event: { kind: over ? 'over' : rows.length ? 'clear' : 'lock', rows }
    };
    gravityElapsed = 0;
    lockElapsed = 0;
    lockResets = 0;
  }

  function sweep() {
    if (state.charge < SWEEP_MAX) return;
    const row = state.board.findLastIndex(cells => cells.some(Boolean));
    if (row < 0) return;
    const board = [emptyRow(), ...state.board.filter((_, index) => index !== row)];
    if (!fits(board, state.active)) {
      state = { ...state, event: { kind: 'sweepBlocked' } };
      return;
    }
    state = {
      ...state, board, charge: 0, ghostY: landingRow(board, state.active),
      event: { kind: 'sweep', rows: [row] }
    };
    if (state.active.y !== state.ghostY) lockElapsed = 0;
  }

  function act(action) {
    if (state.over) return state;
    const { active, ghostY, score } = state;
    if (action === 'left' || action === 'right') {
      tryPosition({ ...active, x: active.x + (action === 'left' ? -1 : 1) });
    } else if (action === 'rotate' || action === 'counterRotate') {
      const cells = rotation(active, action === 'rotate');
      for (const [dx, dy] of KICKS) {
        if (tryPosition({ ...active, cells, x: active.x + dx, y: active.y + dy })) break;
      }
    } else if (action === 'soft' && active.y < ghostY) {
      move({ ...active, y: active.y + 1 }, score + 1);
      gravityElapsed = 0;
    } else if (action === 'drop') {
      move({ ...active, y: ghostY }, score + (ghostY - active.y) * 2);
      land();
    } else if (action === 'sweep') {
      sweep();
    }
    return state;
  }

  function tick(ms) {
    if (!Number.isFinite(ms) || ms <= 0) return state;
    let remaining = ms;
    while (remaining > 0 && !state.over) {
      if (state.active.y === state.ghostY) {
        const delay = LOCK_DELAY - lockElapsed;
        if (remaining < delay) {
          lockElapsed += remaining;
          break;
        }
        remaining -= delay;
        land();
      } else {
        const delay = gravityFor(state.level) - gravityElapsed;
        if (remaining < delay) {
          gravityElapsed += remaining;
          break;
        }
        remaining -= delay;
        gravityElapsed = 0;
        move({ ...state.active, y: state.active.y + 1 });
      }
    }
    return state;
  }

  return { get state() { return state; }, tick, act };
}
