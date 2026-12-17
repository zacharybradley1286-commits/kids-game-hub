import { createAudio } from './audio.js';
import { createMatch, PHASE_LENGTHS } from './combat.js';
import { createControls, isCombatKey, readGamepad } from './controls.js';
import { createRenderer } from './render.js';
import { ARENAS, FIGHTERS } from './roster.js';

const app = document.querySelector('#app');
const topbar = document.querySelector('.topbar');
const help = document.querySelector('#controls-dialog');
const audio = createAudio();
const controls = createControls();
const fighterById = new Map(FIGHTERS.map(fighter => [fighter.id, fighter]));
const arenaById = new Map(ARENAS.map(arena => [arena.id, arena]));

const config = {
  mode: 'ladder',
  picks: [FIGHTERS[0].id, FIGHTERS[1].id],
  activePlayer: 0,
  arena: ARENAS[0].id,
  difficulty: 'normal',
  presets: ['simple', 'simple'],
  padSide: 0
};

let screen = 'home';
let muted = false;
let paused = false;
let pauseMessage = '';
let session;
let match;
let reservation = [null, null];
let connected = [];
let menuPad = {};
let previousMenuPad = {};
let lastDeviceCount = -1;
let renderTask;
let renderer;
let loading = false;
let hiddenPhase;
let previousPhase;
let previousHealth = [];
let lastFrame;
let accumulated = 0;
let simulationClock = 0;

app.innerHTML = `<section id="menu-page"></section>
  <section class="match-shell" id="match-page" hidden aria-labelledby="match-title">
    <div class="page-head">
      <div><p class="overline" id="match-mode"></p><h1 id="match-title"></h1></div>
      <div class="match-toolbar"><button type="button" class="secondary" data-action="pause">Pause</button></div>
    </div>
    <div class="viewport">
      <canvas width="960" height="540" aria-label="Fighting arena"></canvas>
      <div class="hud">
        ${hudPlayer(0)}
        <div class="clock-frame"><span class="round-clock" id="clock">60</span><span class="round-score" id="round"></span></div>
        ${hudPlayer(1)}
      </div>
      <div class="announcement" id="announcement" role="status"><strong></strong><span></span><i class="finish-clock" aria-hidden="true" hidden></i></div>
      <div class="phase-overlay" id="phase-overlay" hidden></div>
    </div>
    <div class="match-info" id="match-info"></div>
  </section>`;

const menuPage = document.querySelector('#menu-page');
const matchPage = document.querySelector('#match-page');
const canvas = matchPage.querySelector('canvas');
const matchMode = matchPage.querySelector('#match-mode');
const matchTitle = matchPage.querySelector('#match-title');
const clock = matchPage.querySelector('#clock');
const round = matchPage.querySelector('#round');
const hud = [...matchPage.querySelectorAll('.hud-player')];
const announcement = matchPage.querySelector('#announcement');
const announcementTitle = announcement.querySelector('strong');
const announcementNote = announcement.querySelector('span');
const finishClock = announcement.querySelector('.finish-clock');
const overlay = matchPage.querySelector('#phase-overlay');
const matchInfo = matchPage.querySelector('#match-info');
const pauseButton = matchPage.querySelector('[data-action="pause"]');

function hudPlayer(index) {
  return `<div class="hud-player">
    <div class="fighter-heading"><strong id="fighter-${index}"></strong><div class="win-pips" aria-hidden="true"><i></i><i></i></div></div>
    <span class="health-bar" role="meter" aria-labelledby="fighter-${index}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100"><span class="health"></span></span>
  </div>`;
}

function clearMatch() {
  match = undefined;
  paused = false;
  simulationClock = 0;
  accumulated = 0;
  controls.reset(config.presets);
  matchPage.hidden = true;
  menuPage.hidden = false;
}

function showHome(moveFocus = false) {
  clearMatch();
  screen = 'home';
  menuPage.innerHTML = `<div class="hero"><div class="hero-content">
    <div class="hero-kicker"><span class="emblem" aria-hidden="true"></span> A mystic arcade fighter</div>
    <h1>Eclipse <span>Rite</span></h1>
    <p class="hero-description">Four rival schools. One tournament under a darkened sky.</p>
    <div class="menu-choices">
      <button type="button" id="mode-ladder" class="mode-button" data-action="mode" data-value="ladder">
        <strong>Arcade Ladder</strong><small>Solo against the computer</small><b aria-hidden="true">→</b>
      </button>
      <button type="button" id="mode-versus" class="mode-button" data-action="mode" data-value="versus">
        <strong>Local Versus</strong><small>Two players, same screen</small><b aria-hidden="true">→</b>
      </button>
    </div>
    <p class="input-note">Keyboard <span aria-hidden="true">·</span> Gamepads</p>
  </div></div>`;
  if (moveFocus) focus(menuPage.querySelector('#mode-ladder'));
}

function segment(action, value, label, selected, id = `${action}-${value}`) {
  return `<button type="button" class="segment" id="${id}" data-action="${action}" data-value="${value}" aria-pressed="${selected}">${label}</button>`;
}

function field(title, id, choices) {
  return `<div role="group" aria-labelledby="${id}"><div class="field-title" id="${id}">${title}</div><div class="segment-group">${choices.join('')}</div></div>`;
}

function rosterCard(fighter) {
  const { id, name, school, color } = fighter;
  const selected = config.picks[config.activePlayer] === id;
  const markers = config.picks.flatMap((pick, player) =>
    pick === id && (config.mode === 'versus' || player === 0)
      ? [`<span class="player-marker p${player + 1}">P${player + 1}</span>`]
      : []
  );
  return `<button type="button" class="fighter-card" id="fighter-pick-${id}" style="--fighter:${color}" data-action="fighter" data-value="${id}" aria-pressed="${selected}">
    <img src="./assets/${id}-portrait.webp" alt="">
    <span class="player-markers" aria-hidden="true">${markers.join('')}</span>
    <small>${school}</small><strong>${name}</strong>
  </button>`;
}

function loadout(id) {
  const fighter = fighterById.get(id);
  return `<section style="--fighter:${fighter.color}">
    <h3>${fighter.name} · ${fighter.style}</h3>
    <p><strong>${fighter.specialName}.</strong> ${fighter.specialDescription}<br><strong>Finish:</strong> ${fighter.finisherName}</p>
  </section>`;
}

function controlFields(versus) {
  const players = versus ? [0, 1] : [0];
  return players.map(player => field(
    versus ? `Player ${player + 1} controls` : 'Controls preset',
    `preset-label-${player}`,
    ['simple', 'classic'].map(preset =>
      segment(`preset-${player}`, preset, preset === 'simple' ? 'Simple' : 'Classic', config.presets[player] === preset)
    )
  )).join('');
}

function setupOptions(versus) {
  const arena = arenaById.get(config.arena);
  if (versus) {
    return `<div><div class="arena-preview"><img src="./assets/${arena.id}.webp" alt=""></div>
      ${field('Arena', 'arena-options', ARENAS.map(stage => segment('arena', stage.id, stage.name, config.arena === stage.id)))}</div>
      ${controlFields(true)}
      ${field('When using one gamepad', 'pad-side-options', ['Player 1', 'Player 2'].map((label, index) => segment('pad-side', index, label, config.padSide === index)))}`;
  }
  return `${field('CPU difficulty', 'difficulty-options', ['Easy', 'Normal', 'Hard'].map(label => {
    const value = label.toLowerCase();
    return segment('difficulty', value, label, config.difficulty === value);
  }))}
  ${controlFields(false)}`;
}

function showSetup(focusId) {
  clearMatch();
  screen = 'setup';
  const versus = config.mode === 'versus';
  const playerTabs = versus ? field('Select for', 'pick-player', ['Player 1', 'Player 2'].map((label, index) =>
    segment('player', index, label, config.activePlayer === index))) : '';
  menuPage.innerHTML = `<div class="setup-shell"><div class="page-head">
    <div><p class="overline">${versus ? 'Local Versus' : 'Arcade Ladder'}</p><h1>Choose your fighter</h1></div>
    <button type="button" class="secondary" data-action="home">Back</button></div>
    <div class="setup-content">
      <section class="roster-panel" aria-label="Fighter roster">
        ${playerTabs}
        <div class="roster">${FIGHTERS.map(rosterCard).join('')}</div>
        <div class="loadout">${(versus ? config.picks : config.picks.slice(0, 1)).map(loadout).join('')}</div>
      </section>
      <section class="options-panel" aria-label="Match settings">
        ${setupOptions(versus)}
        <p class="device-status" aria-live="polite" id="device-status"></p>
        <button type="button" class="primary start-fight" id="start-match" data-action="start">Start ${versus ? 'match' : 'ladder'}</button>
        <p id="loading-error" class="muted" role="alert" hidden></p>
      </section>
    </div>
  </div>`;
  lastDeviceCount = -1;
  updateDeviceStatus();
  if (focusId) focus(document.getElementById(focusId));
}

function focus(element, asPad = false) {
  if (!element) return;
  document.querySelector('.pad-focus')?.classList.remove('pad-focus');
  element.focus({ preventScroll: !asPad });
  if (asPad) element.classList.add('pad-focus');
}

function describeMatchInputs() {
  const classicOrSimple = (player, key) =>
    config.presets[player] === 'classic' ? 'Down, toward + attack' : `${key} special`;
  return `<span><strong>P1</strong> WASD move, F punch, G kick, H block, ${classicOrSimple(0, 'R')}</span>
    ${session.mode === 'versus' ? `<span><strong>P2</strong> Arrows move, J punch, K kick, L block, ${classicOrSimple(1, 'I')}</span>` : ''}
    <span>Esc / Start pauses</span>`;
}

function setupBout() {
  const arcade = session.mode === 'ladder';
  const opponent = arcade ? session.opponents[session.bout] : config.picks[1];
  const arenaId = arcade ? ARENAS[session.bout % ARENAS.length].id : config.arena;
  match = createMatch({
    fighterIds: [config.picks[0], opponent],
    arenaId,
    difficulty: arcade ? config.difficulty : null
  });
  matchMode.textContent = arcade ? `Arcade Ladder · Bout ${session.bout + 1} of ${session.opponents.length}` : 'Local Versus';
  matchTitle.textContent = arenaById.get(arenaId).name;
  matchInfo.innerHTML = describeMatchInputs();
  matchPage.hidden = false;
  menuPage.hidden = true;
  screen = 'match';
  paused = false;
  pauseMessage = '';
  accumulated = 0;
  simulationClock = 0;
  previousPhase = undefined;
  previousHealth = [];
  hiddenPhase = undefined;
  controls.reset(config.presets);
  reservation = [null, null];
  assignControllers();
  updateMatchView(match.state);
  updateOverlay();
  focus(pauseButton);
}

async function begin() {
  if (loading) return;
  loading = true;
  const startButton = document.querySelector('#start-match');
  startButton.disabled = true;
  const label = startButton.textContent;
  startButton.textContent = 'Loading arenas…';
  try {
    renderTask ??= createRenderer(canvas);
    renderer = await renderTask;
    if (screen !== 'setup') return;
    session = {
      mode: config.mode,
      bout: 0,
      opponents: FIGHTERS.map(fighter => fighter.id).filter(id => id !== config.picks[0])
    };
    setupBout();
  } catch (error) {
    console.error(error);
    renderTask = undefined;
    const errorMessage = document.querySelector('#loading-error');
    if (errorMessage) {
      errorMessage.textContent = 'The arena could not load. Try starting the match again.';
      errorMessage.hidden = false;
    }
  } finally {
    loading = false;
    startButton.disabled = false;
    startButton.textContent = label;
  }
}

function showAnnouncement(state) {
  let title = '';
  let note = '';
  const winner = state.winner == null ? undefined : fighterById.get(state.fighters[state.winner].id);
  if (state.phase === 'intro') title = `Round ${state.round}`;
  if (state.phase === 'fight' && state.phaseTime < 0.62) title = 'Fight';
  if (state.phase === 'round-end') title = winner ? `${winner.name} wins the round` : 'Draw';
  let showFinishClock = false;
  if (state.phase === 'finish' && winner) {
    const cpu = session.mode === 'ladder' && state.winner === 1;
    title = cpu ? `${winner.name} wins` : 'Finish!';
    if (!cpu) {
      note = 'Press Punch to unleash your signature finish';
      showFinishClock = true;
    }
  }
  if (state.phase === 'finisher' && winner) title = winner.finisherName;
  announcement.hidden = !title || paused;
  if (announcementTitle.textContent !== title) announcementTitle.textContent = title;
  if (announcementNote.textContent !== note) announcementNote.textContent = note;
  finishClock.hidden = !showFinishClock;
  if (showFinishClock) {
    finishClock.style.transform = `scaleX(${Math.max(0, 1 - state.phaseTime / PHASE_LENGTHS.finish)})`;
  }
}

function updateMatchView(state) {
  const seconds = String(Math.ceil(state.time)).padStart(2, '0');
  if (clock.textContent !== seconds) clock.textContent = seconds;
  const roundLabel = `Round ${state.round}`;
  if (round.textContent !== roundLabel) round.textContent = roundLabel;
  state.fighters.forEach(({ id, health, maxHealth }, index) => {
    const fighter = fighterById.get(id);
    const element = hud[index];
    const name = element.querySelector('.fighter-heading strong');
    if (name.textContent !== fighter.name) name.textContent = fighter.name;
    element.style.setProperty('--fighter', fighter.color);
    element.querySelector('.health').style.transform = `scaleX(${health / maxHealth})`;
    element.querySelector('.health-bar').setAttribute('aria-valuenow', Math.round(health * 100 / maxHealth));
    [...element.querySelectorAll('.win-pips i')].forEach((pip, i) => pip.classList.toggle('lit', i < state.wins[index]));
  });
  showAnnouncement(state);
}

function overlayCard(title, subtitle, actions) {
  return `<div class="pause-card" role="group" aria-labelledby="overlay-title"><h2 id="overlay-title">${title}</h2>
    ${subtitle ? `<p>${subtitle}</p>` : ''}
    <div class="pause-actions">${actions.map(([action, label], index) =>
      `<button type="button" data-action="${action}" class="${index === 0 ? 'primary' : 'secondary'}">${label}</button>`
    ).join('')}</div></div>`;
}

function updateOverlay(moveFocus = true) {
  if (!match) return;
  const state = match.state;
  const phase = paused ? 'paused' : state.phase;
  if (phase === hiddenPhase) return;
  hiddenPhase = phase;
  overlay.hidden = phase !== 'paused' && phase !== 'match-end';
  pauseButton.disabled = state.phase === 'match-end';
  if (overlay.hidden) return;

  if (paused) {
    overlay.innerHTML = overlayCard('Paused', pauseMessage, [
      ['resume', 'Resume'], ['rematch', 'Restart bout'], ['setup', 'Fighter select']
    ]);
  } else {
    const playerWin = state.winner === 0;
    const arcade = session.mode === 'ladder';
    const hasNext = playerWin && arcade && session.bout + 1 < session.opponents.length;
    const champion = playerWin && arcade && !hasNext;
    const title = champion ? 'Eclipse Champion' : state.winner == null
      ? 'Match drawn'
      : `${fighterById.get(state.fighters[state.winner].id).name} wins`;
    const subtitle = champion ? 'Arcade Ladder cleared' : 'Best of three rounds';
    const actions = [[hasNext ? 'next' : champion ? 'new-ladder' : 'rematch',
      hasNext ? 'Next opponent' : champion ? 'Play again' : arcade ? 'Retry bout' : 'Rematch'], ['setup', 'Fighter select']];
    overlay.innerHTML = overlayCard(title, subtitle, actions);
  }
  if (moveFocus) focus(overlay.querySelector('button'));
}

function setPause(value, message = '') {
  if (!match || match.state.phase === 'match-end' || paused === value) return;
  paused = value;
  pauseMessage = message;
  accumulated = 0;
  controls.reset(config.presets);
  showAnnouncement(match.state);
  updateOverlay();
  if (!paused) focus(pauseButton);
}

function handleAction(button) {
  const { action, value } = button.dataset;
  const buttonId = button.id;
  audio.unlock().then(() => audio.play('select'));
  switch (action) {
    case 'mode':
      config.mode = value;
      config.activePlayer = 0;
      showSetup(`fighter-pick-${config.picks[0]}`);
      break;
    case 'home':
      showHome(true);
      break;
    case 'fighter':
      config.picks[config.activePlayer] = value;
      showSetup(buttonId);
      break;
    case 'player':
      config.activePlayer = Number(value);
      showSetup(buttonId);
      break;
    case 'arena':
      config.arena = value;
      showSetup(buttonId);
      break;
    case 'difficulty':
      config.difficulty = value;
      showSetup(buttonId);
      break;
    case 'pad-side':
      config.padSide = Number(value);
      showSetup(buttonId);
      break;
    case 'preset-0':
    case 'preset-1':
      config.presets[Number(action.at(-1))] = value;
      showSetup(buttonId);
      break;
    case 'start':
      begin();
      break;
    case 'pause':
      setPause(true);
      break;
    case 'resume':
      setPause(false);
      break;
    case 'rematch':
      setupBout();
      break;
    case 'next':
      session.bout += 1;
      setupBout();
      break;
    case 'new-ladder':
      session.bout = 0;
      setupBout();
      break;
    case 'setup':
      config.activePlayer = 0;
      showSetup(`fighter-pick-${config.picks[0]}`);
      break;
    case 'help':
      setPause(true);
      if (!help.open) help.showModal();
      break;
    case 'mute':
      muted = !muted;
      audio.setMute(muted);
      button.setAttribute('aria-pressed', String(muted));
      button.textContent = muted ? 'Sound off' : 'Sound on';
      break;
  }
}

app.addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (button) handleAction(button);
});
topbar.addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (button) handleAction(button);
});
document.addEventListener('pointerdown', () => document.querySelector('.pad-focus')?.classList.remove('pad-focus'));
document.addEventListener('keydown', event => {
  if (help.open || !match) return;
  if (event.code === 'Escape' && !event.repeat) {
    event.preventDefault();
    setPause(!paused);
    return;
  }
  if (paused || match.state.phase === 'match-end' || !isCombatKey(event.code)) return;
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  controls.key(event.code, true);
});
document.addEventListener('keyup', event => {
  if (isCombatKey(event.code)) controls.key(event.code, false);
});
window.addEventListener('blur', () => setPause(true));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) setPause(true);
});

function updateDeviceStatus() {
  if (connected.length === lastDeviceCount) return;
  lastDeviceCount = connected.length;
  const status = document.querySelector('#device-status');
  if (!status) return;
  status.textContent = connected.length
    ? `${connected.length} gamepad${connected.length === 1 ? '' : 's'} connected. Keyboard also ready.`
    : 'Keyboard ready. Press a button on a gamepad to connect it.';
}

function assignControllers() {
  const activeIndices = new Set(connected.map(({ index }) => index));
  const available = connected.filter(({ index }) => !reservation.includes(index));
  const initialSinglePad = config.padSide === 1 && available.length === 1 && reservation.every(slot => slot == null);
  const slots = session?.mode === 'ladder' ? [0] : initialSinglePad ? [1, 0] : [0, 1];
  const replacementSlots = paused ? slots.filter(slot =>
    reservation[slot] != null && !activeIndices.has(reservation[slot])) : [];
  const emptySlots = slots.filter(slot => reservation[slot] == null);
  for (const slot of [...replacementSlots, ...emptySlots]) {
    if (available.length) reservation[slot] = available.shift().index;
  }
}

function updateControllers() {
  const lastIds = new Set(connected.map(pad => pad.index));
  connected = Array.from(navigator.getGamepads?.() || []).filter(pad => pad?.connected && pad.mapping === 'standard');
  const currentIds = new Set(connected.map(pad => pad.index));
  if (match) {
    if (reservation.some(index => lastIds.has(index) && !currentIds.has(index))) {
      setPause(true, 'A gamepad disconnected. Reconnect it or continue with the keyboard.');
    }
    assignControllers();
  }
  const mapped = connected.map(readGamepad);
  const byIndex = new Map(connected.map((pad, index) => [pad.index, mapped[index]]));
  controls.pads(reservation.map(index => byIndex.get(index) || {}), 0);
  previousMenuPad = menuPad;
  menuPad = Object.fromEntries(['left', 'right', 'jump', 'crouch', 'accept', 'back', 'pause']
    .map(action => [action, mapped.some(input => input[action])]));
  updateDeviceStatus();
}

function menuDirections() {
  if (help.open) return [...help.querySelectorAll('button:not(:disabled)')];
  if (screen === 'match') return [...overlay.querySelectorAll('button:not(:disabled)')];
  return [...menuPage.querySelectorAll('button:not(:disabled)')];
}

function handleMenuPad() {
  const pressed = action => menuPad[action] && !previousMenuPad[action];
  if (help.open && pressed('back')) {
    help.close();
    return;
  }
  if (!help.open && match && pressed('pause')) {
    audio.unlock();
    setPause(!paused);
    return;
  }
  if (!help.open && screen === 'match' && overlay.hidden) return;
  if (pressed('back')) {
    if (paused) setPause(false);
    else if (screen === 'setup') showHome(true);
    else if (screen === 'match') showSetup();
    return;
  }
  const candidates = menuDirections();
  if (!candidates.length) return;
  const active = candidates.indexOf(document.activeElement);
  if (pressed('accept')) {
    if (active >= 0) candidates[active].click();
    else focus(candidates[0], true);
    return;
  }
  const direction = pressed('left') || pressed('jump') ? -1 : pressed('right') || pressed('crouch') ? 1 : 0;
  if (direction === 0) return;
  const next = active < 0 ? 0 : (active + direction + candidates.length) % candidates.length;
  focus(candidates[next], true);
}

function playCombatSounds(state) {
  if (previousPhase !== state.phase) {
    if (state.phase === 'fight') audio.play('fight');
    if (state.phase === 'finisher') audio.play('finish');
    if (state.phase === 'match-end') audio.play('win');
  }
  if (state.phase === 'fight' || previousPhase === 'fight') {
    if (state.effects.some(effect => effect.type === 'block' && effect.age === 0)) audio.play('block');
    else if (state.fighters.some((fighter, index) => fighter.health < previousHealth[index])) audio.play('hit');
    else if (state.fighters.some(fighter => fighter.pose === 'special' && fighter.poseTime <= 1 / 60)) audio.play('special');
  }
  previousPhase = state.phase;
  previousHealth = state.fighters.map(fighter => fighter.health);
}

function frame(time) {
  const now = time / 1000;
  const elapsed = lastFrame == null ? 0 : Math.min(0.1, now - lastFrame);
  lastFrame = now;
  updateControllers();
  handleMenuPad();
  if (match) {
    if (!paused && !help.open && match.state.phase !== 'match-end') {
      accumulated += elapsed;
      while (accumulated >= 1 / 60) {
        simulationClock += 1 / 60;
        match.step(1 / 60, controls.consume(match.state.fighters, simulationClock));
        accumulated -= 1 / 60;
        playCombatSounds(match.state);
      }
    }
    updateMatchView(match.state);
    updateOverlay();
    renderer.draw(match.state, now);
  }
  requestAnimationFrame(frame);
}

showHome();
requestAnimationFrame(frame);
