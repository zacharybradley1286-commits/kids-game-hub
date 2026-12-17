const movement = ['left', 'right', 'jump', 'crouch', 'block'];
const taps = ['punch', 'kick', 'special', 'finish'];
const actions = [...movement, ...taps];
const gestureWindow = 0.55;

const KEYBOARD = [
  { left: 'KeyA', right: 'KeyD', jump: 'KeyW', crouch: 'KeyS', punch: 'KeyF',
    kick: 'KeyG', block: 'KeyH', special: 'KeyR', finish: 'KeyF' },
  { left: 'ArrowLeft', right: 'ArrowRight', jump: 'ArrowUp', crouch: 'ArrowDown',
    punch: 'KeyJ', kick: 'KeyK', block: 'KeyL', special: 'KeyI', finish: 'KeyJ' }
];

const combatKeys = new Set(KEYBOARD.flatMap(layout => Object.values(layout)));

export function isCombatKey(code) {
  return combatKeys.has(code);
}

export function createClassicInput() {
  let downAt = -Infinity;
  let forwardAt = -Infinity;
  let wasDown = false;
  let wasForward = false;

  return (input, facing, now) => {
    const down = Boolean(input.crouch);
    const forward = Boolean(facing === 1 ? input.right : input.left);
    if (down && !wasDown) {
      downAt = now;
      forwardAt = -Infinity;
    }
    if (forward && !wasForward && now - downAt <= gestureWindow) forwardAt = now;
    wasDown = down;
    wasForward = forward;
    if ((input.punch || input.kick) && now - forwardAt <= gestureWindow) {
      forwardAt = -Infinity;
      downAt = -Infinity;
      return { ...input, special: true, punch: false, kick: false };
    }
    return { ...input, special: false };
  };
}

export function createInputBuffer() {
  let held = {};
  let previous = {};
  const queued = new Set();

  return {
    update(current) {
      held = Object.fromEntries(movement.filter(action => current[action]).map(action => [action, true]));
      for (const action of taps) {
        if (current[action] && !previous[action]) queued.add(action);
      }
      previous = current;
    },
    consume() {
      const input = { ...held, ...Object.fromEntries([...queued].map(action => [action, true])) };
      queued.clear();
      return input;
    },
    reset() {
      held = {};
      previous = {};
      queued.clear();
    }
  };
}

export function readGamepad(pad) {
  if (!pad || pad.mapping !== 'standard') return {};
  const button = index => Boolean(pad.buttons[index]?.pressed);
  const [x = 0, y = 0] = pad.axes;
  return {
    left: x < -0.45 || button(14),
    right: x > 0.45 || button(15),
    jump: y < -0.45 || button(12),
    crouch: y > 0.45 || button(13),
    punch: button(2),
    kick: button(0),
    block: button(5) || button(7),
    special: button(3),
    finish: button(2),
    accept: button(0),
    back: button(1),
    pause: button(9)
  };
}

export function createControls() {
  const keys = new Set();
  const buffers = [createInputBuffer(), createInputBuffer()];
  let presets = ['simple', 'simple'];
  let classic = [createClassicInput(), createClassicInput()];
  let playerPads = [{}, {}];

  function sync() {
    buffers.forEach((buffer, player) => {
      const layout = KEYBOARD[player];
      buffer.update(Object.fromEntries(
        actions.map(action => [action, keys.has(layout[action]) || Boolean(playerPads[player][action])])
      ));
    });
  }

  return {
    key(code, pressed) {
      if (pressed) keys.add(code);
      else keys.delete(code);
      sync();
    },
    pads(states, singlePadSide) {
      playerPads = states.length === 1 && singlePadSide === 1
        ? [{}, states[0]]
        : [states[0] || {}, states[1] || {}];
      sync();
    },
    reset(nextPresets = presets) {
      keys.clear();
      buffers.forEach(buffer => buffer.reset());
      presets = [...nextPresets];
      classic = [createClassicInput(), createClassicInput()];
    },
    consume(fighters, now) {
      return buffers.map((buffer, player) => {
        const input = buffer.consume();
        if (input.left && input.right) {
          delete input.left;
          delete input.right;
        }
        return presets[player] === 'classic' ? classic[player](input, fighters[player].facing, now) : input;
      });
    }
  };
}
