import { ARENAS, FIGHTERS } from "./roster.js";

export const ROUND_SECONDS = 60;
export const PHASE_LENGTHS = Object.freeze({ intro: 1.6, "round-end": 1.65, finish: 4, finisher: 2.4 });
const TICKS_PER_SECOND = 60;
const EDGE = 48;
const RIGHT_EDGE = 960 - EDGE;
const BODY_WIDTH = 55;
const FIGHTER_BY_ID = new Map(FIGHTERS.map(fighter => [fighter.id, fighter]));
const BASIC_MOVES = {
  punch: { startup: 0.095, recovery: 0.19, range: 93, damage: 9, push: 110, kind: "punch" },
  kick: { startup: 0.17, recovery: 0.28, range: 126, damage: 14, push: 185, kind: "kick" },
};
const DIFFICULTIES = {
  easy: { cadence: 0.61, guard: 0.12, special: 0.18, jump: 0.06 },
  normal: { cadence: 0.4, guard: 0.31, special: 0.27, jump: 0.11 },
  hard: { cadence: 0.26, guard: 0.53, special: 0.38, jump: 0.15 },
};

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

function freshFighter(id, index) {
  const maxHealth = FIGHTER_BY_ID.get(id).health;
  return {
    id, x: index === 0 ? 318 : 642, y: 0, facing: index === 0 ? 1 : -1,
    health: maxHealth, maxHealth, pose: "idle", poseTime: 0, velocityY: 0,
    knockback: 0, stun: 0, attack: null, cooldown: 0, guarding: false, crouching: false,
  };
}

function setPose(fighter, pose, dt = 0) {
  return { ...fighter, pose, poseTime: fighter.pose === pose ? fighter.poseTime + dt : 0 };
}

function effect(type, fighter, x, y, duration, direction = fighter.facing) {
  const { color } = FIGHTER_BY_ID.get(fighter.id);
  return { type, x, y, color, age: 0, duration, fighterId: fighter.id, direction };
}

function startAttack(fighter, type) {
  return {
    ...fighter,
    attack: { type, age: 0, facing: fighter.facing, fired: false, connected: false, queuedKick: false },
  };
}

function moveFor(fighter, type) {
  return type === "special" ? FIGHTER_BY_ID.get(fighter.id).special : BASIC_MOVES[type];
}

function attackStep(fighter, input, dt) {
  const { attack } = fighter;
  const move = moveFor(fighter, attack.type);
  const age = attack.age + dt;
  const queuedKick = attack.queuedKick || (attack.type === "punch" && attack.connected && input.kick);
  if (queuedKick && age >= move.startup + 0.095) return startAttack(fighter, "kick");
  if (age >= move.startup + move.recovery) return { ...fighter, attack: null };
  return { ...fighter, attack: { ...attack, age, queuedKick } };
}

function acceptAttack(fighter, input) {
  if (input.special && fighter.cooldown === 0 && fighter.y < 1) {
    return {
      ...startAttack(fighter, "special"),
      cooldown: FIGHTER_BY_ID.get(fighter.id).special.cooldown,
    };
  }
  if (input.kick) return startAttack(fighter, "kick");
  if (input.punch) return startAttack(fighter, "punch");
  return fighter;
}

function movement(fighter, input) {
  const { attack } = fighter;
  if (attack?.type === "special") {
    const { kind, startup } = moveFor(fighter, "special");
    if (kind === "dash" && attack.age < startup) return attack.facing * 730;
  }
  if (fighter.stun || fighter.attack || fighter.crouching || fighter.guarding) return 0;
  const horizontal = Number(Boolean(input.right)) - Number(Boolean(input.left));
  return horizontal * FIGHTER_BY_ID.get(fighter.id).speed;
}

function activePose(fighter, velocity) {
  if (fighter.stun) return fighter.guarding ? "block" : "hurt";
  if (fighter.attack) return fighter.attack.type;
  if (fighter.y > 0) return "jump";
  if (fighter.guarding) return "block";
  if (fighter.crouching) return "crouch";
  return velocity ? "walk" : "idle";
}

function advanceFighter(previous, input, dt) {
  const cooldown = Math.max(0, previous.cooldown - dt);
  const stun = Math.max(0, previous.stun - dt);
  let fighter = { ...previous, cooldown, stun };
  if (fighter.attack) fighter = attackStep(fighter, input, dt);
  else if (!stun) fighter = acceptAttack(fighter, input);

  const grounded = previous.y === 0;
  const guardSpecial = fighter.attack?.type === "special" && fighter.id === "moon";
  const guarding = stun ? previous.guarding : grounded && (guardSpecial || (!fighter.attack && Boolean(input.block)));
  const crouching = grounded && !stun && !fighter.attack && Boolean(input.crouch);
  const jump = grounded && !stun && !fighter.attack && !guarding && !crouching && input.jump;
  const velocityY = jump ? 475 : previous.velocityY - 1310 * dt;
  const y = Math.max(0, previous.y + velocityY * dt);
  fighter = { ...fighter, guarding, crouching, y, velocityY: y ? velocityY : 0 };
  const velocity = movement(fighter, input);
  const x = clamp(previous.x + (velocity + previous.knockback) * dt, EDGE, RIGHT_EDGE);
  fighter = { ...fighter, x, knockback: previous.knockback * Math.exp(-9 * dt) };
  return setPose(fighter, activePose(fighter, velocity), dt);
}

function keepFightersApart([first, second], [previousFirst, previousSecond]) {
  const airborneCross = Math.abs(first.y - second.y) >= 59;
  const firstWasLeft = previousFirst.x <= previousSecond.x;
  const firstIsLeft = first.x <= second.x;
  const firstOnLeft = airborneCross ? firstIsLeft : firstWasLeft;
  let [left, right] = firstOnLeft ? [first, second] : [second, first];
  if (!airborneCross && right.x - left.x < BODY_WIDTH) {
    const midpoint = clamp((left.x + right.x) / 2, EDGE + BODY_WIDTH / 2, RIGHT_EDGE - BODY_WIDTH / 2);
    left = { ...left, x: midpoint - BODY_WIDTH / 2 };
    right = { ...right, x: midpoint + BODY_WIDTH / 2 };
  }
  left = { ...left, facing: left.attack?.facing ?? 1 };
  right = { ...right, facing: right.attack?.facing ?? -1 };
  return firstOnLeft ? [left, right] : [right, left];
}

function canReach(attacker, defender, move) {
  const distance = (defender.x - attacker.x) * attacker.attack.facing;
  if (distance < 0 || distance > move.range) return false;
  if (move.kind === "throw") return defender.y < 8;
  if (move.kind === "kick" && attacker.y < 8 && defender.y > 33) return false;
  if (move.kind === "punch" && defender.crouching && attacker.y > 25) return false;
  return Math.abs(defender.y - attacker.y) <= 58;
}

function attackContact(attacker, defender, index) {
  if (!attacker.attack || attacker.attack.fired) return {};
  const move = moveFor(attacker, attacker.attack.type);
  if (attacker.attack.age < move.startup) return {};
  const facing = attacker.attack.facing;
  if (move.kind === "projectile") {
    return {
      fired: true,
      visual: effect("special", attacker, attacker.x + facing * 28, 84, 0.36, facing),
      projectile: {
        ...effect("projectile", attacker, attacker.x + facing * 31, 76, 1.45, facing),
        move, owner: index, speed: 495,
      },
    };
  }
  return {
    fired: true,
    visual: attacker.attack.type === "special"
      ? effect("special", attacker, attacker.x + facing * 39, 71 + attacker.y, 0.42, facing)
      : null,
    hit: canReach(attacker, defender, move) ? { attacker, move, facing } : null,
  };
}

function updateEffects(effects, fighters, dt) {
  const hits = [[], []];
  const live = effects.flatMap(visual => {
    const age = visual.age + dt;
    if (age >= visual.duration) return [];
    if (visual.type !== "projectile") return [{ ...visual, age }];
    const defender = fighters[1 - visual.owner];
    const x = visual.x + visual.direction * visual.speed * dt;
    const closeX = Math.abs(defender.x - x) < 28;
    const aligned = defender.y < visual.y + 6 && !defender.crouching;
    if (closeX && aligned) {
      hits[1 - visual.owner].push({ attacker: fighters[visual.owner], move: visual.move, facing: visual.direction });
      return [];
    }
    return x < -25 || x > 985 ? [] : [{ ...visual, age, x }];
  });
  return { live, hits };
}

function takeImpact(defender, hits, visuals) {
  return hits.reduce((fighter, { attacker, move, facing }) => {
    const guarded = defender.guarding && defender.facing === -facing && move.kind !== "throw";
    const mirror = guarded && defender.id === "moon" && defender.attack?.type === "special";
    const damageFactor = mirror ? 0 : guarded ? 0.13 : 1;
    const damage = Math.round(move.damage * FIGHTER_BY_ID.get(attacker.id).damage * damageFactor);
    visuals.push(effect(guarded ? "block" : "hit", attacker, fighter.x - facing * 16,
      fighter.y + (fighter.crouching ? 48 : 90), guarded ? 0.28 : 0.34, facing));
    return setPose({
      ...fighter, health: Math.max(0, fighter.health - damage), guarding: guarded,
      attack: mirror ? fighter.attack : null, stun: mirror ? 0 : guarded ? 0.13 : 0.29,
      knockback: facing * move.push * (guarded ? 0.43 : 1),
    }, mirror ? "special" : guarded ? "block" : "hurt");
  }, defender);
}

function fightFrame(state, inputs, dt) {
  const fighters = keepFightersApart(state.fighters.map((fighter, i) =>
    advanceFighter(fighter, inputs[i] ?? {}, dt)), state.fighters);
  const { live, hits } = updateEffects(state.effects, fighters, dt);
  const contacts = fighters.map((fighter, i) => attackContact(fighter, fighters[1 - i], i));
  for (let index = 0; index < contacts.length; index++) {
    const { projectile, hit, visual } = contacts[index];
    if (projectile) live.push(projectile);
    if (visual) live.push(visual);
    if (hit) hits[1 - index].push(hit);
    if (state.fighters[index].y > 0 && fighters[index].y === 0) {
      live.push(effect("dust", fighters[index], fighters[index].x, 2, 0.26));
    }
  }
  return {
    ...state, time: Math.max(0, state.time - dt),
    fighters: fighters.map((fighter, i) => {
      const contact = contacts[i];
      const marked = contact.fired
        ? { ...fighter, attack: { ...fighter.attack, fired: true, connected: Boolean(contact.hit) } }
        : fighter;
      return takeImpact(marked, hits[i], live);
    }),
    effects: live,
  };
}

function decideRound(state) {
  const [first, second] = state.fighters;
  if (state.time > 0 && first.health && second.health) return state;
  const difference = first.health / first.maxHealth - second.health / second.maxHealth;
  const winner = Math.abs(difference) < 0.00001 ? null : Number(difference < 0);
  const wins = state.wins.map((count, i) => count + Number(i === winner));
  const matchWon = winner !== null && wins[winner] === 2;
  return {
    ...state, wins, winner, phase: matchWon ? "finish" : "round-end", phaseTime: 0,
    fighters: state.fighters.map((fighter, i) => setPose(
      { ...fighter, attack: null, y: 0 }, winner === null ? "idle" : i === winner ? "win" : "down"
    )),
    effects: state.effects.filter(visual => visual.type !== "projectile"),
  };
}

function cpuInput(state, settings, timer, random) {
  const [target, cpu] = state.fighters;
  if (cpu.stun > 0 || cpu.attack) return {};
  const gap = Math.abs(cpu.x - target.x);
  const direction = cpu.x > target.x ? { left: true } : { right: true };
  const inReach = gap <= 122;
  if (inReach && target.attack && random() < settings.guard) return { block: true };
  if (timer > 0) return gap > 87 ? direction : {};

  const rank = random();
  if (cpu.cooldown === 0 && (inReach || cpu.id === "ember" && gap < 410) && rank < settings.special) {
    return { special: true };
  }
  if (inReach) return rank < 0.57 && gap < 90 ? { punch: true } : { kick: true };
  if (rank > 1 - settings.jump && gap < 198) return { ...direction, jump: true };
  return direction;
}

function nextRound(state) {
  return {
    ...state, phase: "intro", phaseTime: 0, round: state.round + Number(state.winner !== null),
    winner: null, time: ROUND_SECONDS, effects: [],
    fighters: state.fighters.map((fighter, i) => freshFighter(fighter.id, i)),
  };
}

function advancePhase(state, inputs, dt, computer) {
  const phaseTime = state.phaseTime + dt;
  const updated = {
    ...state, phaseTime,
    fighters: state.fighters.map(fighter => setPose(fighter, fighter.pose, dt)),
    effects: state.effects.map(visual => ({ ...visual, age: visual.age + dt })).filter(visual => visual.age < visual.duration),
  };
  if (state.phase === "finish" && !(computer && state.winner === 1) && inputs[state.winner]?.finish) {
    const victor = state.fighters[state.winner];
    const defeated = state.fighters[1 - state.winner];
    return {
      ...updated, phase: "finisher", phaseTime: 0,
      effects: [effect("finisher", victor, defeated.x, 91, PHASE_LENGTHS.finisher)],
    };
  }
  if (phaseTime + 0.000001 < PHASE_LENGTHS[state.phase]) return updated;
  if (state.phase === "round-end") return nextRound(state);
  const phase = state.phase === "intro" ? "fight" : "match-end";
  return { ...updated, phase, phaseTime: 0 };
}

export function createMatch({ fighterIds, arenaId, difficulty = null, random = Math.random }) {
  if (!Array.isArray(fighterIds) || fighterIds.length !== 2 || !fighterIds.every(id => FIGHTER_BY_ID.has(id))) {
    throw new RangeError("Pick two fighters from the tournament roster.");
  }
  if (!ARENAS.some(arena => arena.id === arenaId)) throw new RangeError("Pick an arena from the tournament.");
  if (difficulty !== null && !Object.hasOwn(DIFFICULTIES, difficulty)) throw new RangeError("Unknown difficulty.");
  const cpu = difficulty === null ? null : DIFFICULTIES[difficulty];
  let state = {
    arenaId, phase: "intro", phaseTime: 0, round: 1, time: ROUND_SECONDS,
    wins: [0, 0], winner: null, effects: [], fighters: fighterIds.map(freshFighter),
  };
  let cpuTimer = 0;

  return {
    get state() { return state; },
    step(delta, inputs = []) {
      if (!Number.isFinite(delta) || delta <= 0 || state.phase === "match-end") return state;
      const dt = Math.min(delta, 2 / TICKS_PER_SECOND);
      if (state.phase !== "fight") {
        state = advancePhase(state, inputs, dt, Boolean(cpu));
        return state;
      }
      if (cpu) {
        cpuTimer -= dt;
        const command = cpuInput(state, cpu, cpuTimer, random);
        if (command.punch || command.kick || command.special || command.jump) cpuTimer = cpu.cadence;
        inputs = [inputs[0], command];
      }
      state = decideRound(fightFrame({ ...state, phaseTime: state.phaseTime + dt }, inputs, dt));
      return state;
    },
  };
}
