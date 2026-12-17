import assert from "node:assert/strict";
import { test } from "node:test";
import { createMatch, PHASE_LENGTHS, ROUND_SECONDS } from "../combat.js";

const tick = 1 / 60;

function advance(match, seconds, inputs = []) {
  for (let i = 0; i < Math.ceil(seconds / tick); i++) match.step(tick, inputs);
  return match.state;
}

function until(match, condition, inputs = [], limit = 15) {
  for (let i = 0; i < Math.ceil(limit / tick); i++) {
    if (condition(match.state)) return match.state;
    match.step(tick, inputs);
  }
  assert.fail(`Condition never reached. Phase: ${match.state.phase}`);
}

function matchWith(fighterIds = ["stone", "storm"], difficulty = null) {
  const match = createMatch({ fighterIds, arenaId: "basalt", difficulty });
  until(match, state => state.phase === "fight");
  return match;
}

function approach(match) {
  until(match, ({ fighters: [first, second] }) => second.x - first.x <= 68,
    [{ right: true }, { left: true }]);
}

function strike(match, move, opponent = {}) {
  match.step(tick, [{ [move]: true }, opponent]);
  return advance(match, 0.75, [{ right: true }, opponent]);
}

function winRound(match) {
  approach(match);
  for (let i = 0; i < 25 && match.state.phase === "fight"; i++) strike(match, "kick");
  assert.notEqual(match.state.phase, "fight");
}

test("punch startup and guard affect damage without mutating previous states", () => {
  const match = matchWith();
  approach(match);
  const before = match.state;
  let state = match.step(tick, [{ punch: true }, { block: true }]);
  assert.equal(state.fighters[1].health, before.fighters[1].health);
  state = advance(match, 0.55, [{}, { block: true }]);
  const blocked = before.fighters[1].health - state.fighters[1].health;
  assert.ok(blocked >= 0);
  approach(match);
  const oldHealth = match.state.fighters[1].health;
  state = strike(match, "punch");
  assert.ok(oldHealth - state.fighters[1].health > blocked);
  assert.equal(before.fighters[1].health, before.fighters[1].maxHealth);
});

test("a jump avoids a grounded kick timed underneath the fighter", () => {
  const match = matchWith();
  approach(match);
  match.step(tick, [{}, { jump: true }]);
  const state = strike(match, "kick");
  assert.equal(state.fighters[1].health, state.fighters[1].maxHealth);
});

test("Stone throws a grounded guard while Ember can hit from outside melee range", () => {
  const stone = matchWith();
  approach(stone);
  const guarded = strike(stone, "special", { block: true });
  assert.ok(guarded.fighters[1].maxHealth - guarded.fighters[1].health >= 16);

  const ember = matchWith(["ember", "moon"]);
  ember.step(tick, [{ special: true }, {}]);
  const ranged = advance(ember, 1.35);
  assert.ok(ranged.fighters[1].health < ranged.fighters[1].maxHealth);
});

test("Storm closes the distance before striking with its special", () => {
  const match = matchWith(["storm", "stone"]);
  const before = until(match, ({ fighters: [first, second] }) => second.x - first.x < 180,
    [{ right: true }]);
  match.step(tick, [{ special: true }]);
  const after = advance(match, 0.35);
  assert.ok(after.fighters[0].x - before.fighters[0].x > 55);
  assert.ok(after.fighters[1].health < before.fighters[1].health);
});

test("Moon's special defends during startup and counters the attacker", () => {
  const match = matchWith(["moon", "storm"]);
  approach(match);
  match.step(tick, [{ special: true }, { punch: true }]);
  const { fighters: [moon, storm] } = advance(match, 0.43);
  assert.equal(moon.health, moon.maxHealth);
  assert.ok(storm.health < storm.maxHealth);
});

test("a connected punch can chain into a buffered kick", () => {
  const match = matchWith();
  approach(match);
  match.step(tick, [{ punch: true }]);
  const punched = advance(match, 0.12);
  assert.ok(punched.fighters[1].health < punched.fighters[1].maxHealth);
  match.step(tick, [{ kick: true }]);
  const chained = advance(match, 0.27);
  assert.equal(chained.fighters[0].pose, "kick");
  assert.ok(chained.fighters[1].health < punched.fighters[1].health);
});

test("best of three grants an optional, winner-only signature finish", () => {
  const match = matchWith();
  winRound(match);
  assert.equal(match.state.phase, "round-end");
  assert.deepEqual(match.state.wins, [1, 0]);
  until(match, state => state.phase === "fight" && state.round === 2);
  winRound(match);
  assert.equal(match.state.phase, "finish");
  assert.deepEqual(match.state.wins, [2, 0]);
  match.step(tick, [{}, { finish: true }]);
  assert.equal(match.state.phase, "finish");
  match.step(tick, [{ finish: true }, {}]);
  assert.equal(match.state.phase, "finisher");
  assert.ok(match.state.effects.some(effect => effect.type === "finisher" && effect.fighterId === "stone"));
  const end = advance(match, PHASE_LENGTHS.finisher + tick);
  assert.equal(end.phase, "match-end");
  assert.equal(end.winner, 0);
});

test("declining the signature finisher still ends the match", () => {
  const match = matchWith();
  winRound(match);
  until(match, state => state.phase === "fight" && state.round === 2);
  winRound(match);
  const end = advance(match, PHASE_LENGTHS.finish + tick);
  assert.equal(end.phase, "match-end");
  assert.ok(end.effects.every(effect => effect.type !== "finisher"));
});

test("a tied timeout replays the round without awarding a win", () => {
  const match = matchWith();
  const draw = advance(match, ROUND_SECONDS + tick);
  assert.equal(draw.phase, "round-end");
  assert.equal(draw.winner, null);
  assert.deepEqual(draw.wins, [0, 0]);
  const replay = until(match, state => state.phase === "fight");
  assert.equal(replay.round, 1);
  assert.equal(replay.time, ROUND_SECONDS);
});

test("the computer advances and attacks with no second player's input", () => {
  const match = matchWith(["stone", "storm"], "hard");
  const state = until(match, state => state.fighters[0].health < state.fighters[0].maxHealth, [], 12);
  assert.ok(state.fighters[1].x < 650);
});
