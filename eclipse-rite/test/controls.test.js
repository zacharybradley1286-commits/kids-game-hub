import assert from 'node:assert/strict';
import test from 'node:test';
import { createClassicInput, createInputBuffer, readGamepad } from '../controls.js';

test('classic specials require down, forward, and an attack in order', () => {
  const classic = createClassicInput();
  assert.deepEqual(classic({ crouch: true }, 1, 10), { crouch: true, special: false });
  classic({ right: true }, 1, 10.15);
  assert.deepEqual(classic({ punch: true }, 1, 10.3), { punch: false, special: true, kick: false });
  assert.deepEqual(classic({ punch: true, special: true }, 1, 10.4), { punch: true, special: false });
});

test('classic input recognizes forward after changing sides and rejects expired gestures', () => {
  const classic = createClassicInput();
  classic({ crouch: true }, -1, 1);
  classic({ left: true }, -1, 1.3);
  assert.equal(classic({ kick: true }, -1, 1.6).special, true);
  classic({ crouch: true }, 1, 2);
  classic({ right: true }, 1, 2.7);
  assert.equal(classic({ kick: true }, 1, 2.8).special, false);
});

test('attack taps before the next simulation tick are consumed once', () => {
  const buffer = createInputBuffer();
  buffer.update({ right: true, punch: true, block: true });
  buffer.update({ right: true });
  assert.deepEqual(buffer.consume(), { right: true, punch: true });
  assert.deepEqual(buffer.consume(), { right: true });
});

test('standard controllers support axes, D-pad, and held buttons', () => {
  const buttons = Array.from({ length: 16 }, () => ({ pressed: false }));
  for (const index of [2, 5, 12, 14]) buttons[index] = { pressed: true };
  const input = readGamepad({ mapping: 'standard', axes: [0, 0.1], buttons });
  assert.equal(input.left, true);
  assert.equal(input.jump, true);
  assert.equal(input.punch, true);
  assert.equal(input.block, true);
  assert.equal(input.special, false);
});
