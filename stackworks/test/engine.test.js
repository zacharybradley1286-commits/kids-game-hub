import assert from 'node:assert/strict';
import test from 'node:test';
import { COLS, ROWS, SWEEP_MAX, PIECES, createGame } from '../engine.js';

const orderedGame = () => createGame(() => 0.99);

// A fixed legal run against the ordered bag, going from an empty well to six cleared rows.
const sixRowRun = [
  [0, 0], [0, 3], [2, 0], [0, 3], [0, 6], [2, 9], [0, 5], [1, 7], [0, 8], [3, 2],
  [2, 8], [0, 5], [0, 0], [0, 3], [1, 10], [2, 8], [1, 0], [3, 6], [0, 3]
];

function pack(game, [rotations, column]) {
  for (let i = 0; i < rotations; i++) game.act('rotate');
  const offset = column - game.state.active.x;
  for (let i = 0; i < Math.abs(offset); i++) game.act(offset < 0 ? 'left' : 'right');
  assert.equal(game.state.active.x, column);
  const positioned = game.state;
  game.act('drop');
  return positioned;
}

test('packing starts with an empty well, an active piece and a visible next piece', () => {
  const { state } = orderedGame();
  assert.equal(state.board.length, ROWS);
  assert(state.board.every(row => row.length === COLS && row.every(cell => cell === null)));
  assert(PIECES[state.active.id]);
  assert(PIECES[state.next]);
  assert.notEqual(state.active.id, state.next);
  assert.equal(state.level, 1);
  assert.equal(state.ghostY, ROWS - 1);
});

test('movement and rotation stay in bounds and preserve earlier snapshots', () => {
  const game = orderedGame();
  const before = game.state;
  for (let i = 0; i < COLS; i++) game.act('left');
  assert.equal(game.state.active.x, 0);
  game.act('rotate');
  assert.equal(new Set(game.state.active.cells.map(([x]) => x)).size, 1);
  for (let i = 0; i < COLS; i++) game.act('right');
  assert.equal(game.state.active.x, COLS - 1);
  game.act('counterRotate');
  assert.equal(new Set(game.state.active.cells.map(([, y]) => y)).size, 1);
  assert(game.state.active.cells.every(([x]) => game.state.active.x + x < COLS));
  assert.equal(before.active.x, 4);
  assert.equal(before.board.flat().filter(Boolean).length, 0);
});

test('a hard drop scores, settles exactly at the ghost and releases the preview piece', () => {
  const game = orderedGame();
  const { active, next, ghostY } = game.state;
  game.act('drop');
  assert.equal(game.state.active.id, next);
  assert.equal(game.state.event.kind, 'lock');
  assert.equal(game.state.score, (ghostY - active.y) * 2 + 5);
  for (const [x, y] of active.cells) {
    assert.equal(game.state.board[ghostY + y][active.x + x], active.id);
  }
});

test('gravity and a lock delay give time to slide a grounded piece before it settles', () => {
  const game = orderedGame();
  game.tick(1000);
  assert.equal(game.state.active.y, 1);
  assert.equal(game.state.score, 0);
  for (let i = 0; i < ROWS; i++) game.act('soft');
  const grounded = game.state;
  assert.equal(grounded.ghostY, grounded.active.y);
  game.tick(300);
  assert.equal(game.state.board.flat().filter(Boolean).length, 0);
  game.act('left');
  game.tick(340);
  assert.equal(game.state.board.flat().filter(Boolean).length, 0);
  game.tick(20);
  assert.equal(game.state.board[ROWS - 1][grounded.active.x - 1], grounded.active.id);
});

test('blocked spawns end a run and further moves leave the result intact', () => {
  const game = orderedGame();
  for (let i = 0; i < ROWS && !game.state.over; i++) game.act('drop');
  const finished = game.state;
  assert(finished.over);
  assert.equal(finished.event.kind, 'over');
  assert.equal(game.act('drop'), finished);
  assert.equal(game.tick(1000), finished);
});

test('full rows compact the well, add score and charge, and accelerate gravity at six rows', () => {
  const game = orderedGame();
  sixRowRun.slice(0, 5).forEach(move => pack(game, move));
  const before = pack(game, sixRowRun[5]);
  assert.equal(game.state.event.kind, 'clear');
  assert.deepEqual(game.state.event.rows, [ROWS - 1]);
  assert.equal(game.state.score - before.score, (before.ghostY - before.active.y) * 2 + 105);
  assert.equal(game.state.lines, 1);
  assert.equal(game.state.charge, 1);
  const uncharged = game.state;
  assert.equal(game.act('sweep'), uncharged);
  assert(game.state.board.every(row => row.some(cell => cell === null)));
  sixRowRun.slice(6).forEach(move => pack(game, move));
  assert.equal(game.state.lines, 6);
  assert.equal(game.state.level, 2);
  assert.equal(game.state.charge, SWEEP_MAX);
  game.tick(750);
  assert.equal(game.state.active.y, 1);
});

test('charged Sweep removes the lowest settled row and leaves the active piece and line count unchanged', () => {
  const game = orderedGame();
  sixRowRun.forEach(move => pack(game, move));
  const before = game.state;
  assert(before.board[ROWS - 1].some(Boolean));
  const after = game.act('sweep');
  assert.equal(after.event.kind, 'sweep');
  assert.deepEqual(after.event.rows, [ROWS - 1]);
  assert.equal(after.charge, 0);
  assert.equal(after.lines, before.lines);
  assert.equal(after.score, before.score);
  assert.equal(after.active, before.active);
  assert.deepEqual(after.board.slice(1), before.board.slice(0, -1));
  assert.equal(game.act('sweep'), after);
});
