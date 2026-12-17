export const FIGHTERS = Object.freeze([
  {
    id: "stone", name: "Bastion", school: "Stone", style: "Grappler", color: "#ffc475",
    specialName: "Faultline Throw", finisherName: "Mountain's Judgment",
    specialDescription: "A close throw that breaks guard.",
    health: 114, speed: 154, damage: 1.12,
    special: { startup: 0.22, recovery: 0.39, range: 95, damage: 25, push: 290, kind: "throw", cooldown: 1.15 },
  },
  {
    id: "storm", name: "Tempest", school: "Storm", style: "Fast striker", color: "#74e5f9",
    specialName: "Thunder Step", finisherName: "Break the Sky",
    specialDescription: "A quick dash into lightning range.",
    health: 96, speed: 227, damage: 0.94,
    special: { startup: 0.13, recovery: 0.24, range: 113, damage: 17, push: 230, kind: "dash", cooldown: 0.9 },
  },
  {
    id: "ember", name: "Cinder", school: "Ember", style: "Balanced", color: "#ff8357",
    specialName: "Sun Spark", finisherName: "Phoenix Crown",
    specialDescription: "Send a spark racing across the arena.",
    health: 104, speed: 188, damage: 1,
    special: { startup: 0.21, recovery: 0.29, range: 0, damage: 18, push: 220, kind: "projectile", cooldown: 1.0 },
  },
  {
    id: "moon", name: "Vesper", school: "Moon", style: "Defensive illusionist", color: "#d0a3ff",
    specialName: "Mirror Guard", finisherName: "Hall of Moons",
    specialDescription: "Raise a shield and strike back with a crescent.",
    health: 105, speed: 174, damage: 0.97,
    special: { startup: 0.31, recovery: 0.27, range: 149, damage: 15, push: 300, kind: "guard", cooldown: 1.06 },
  },
].map(fighter => Object.freeze({ ...fighter, special: Object.freeze(fighter.special) })));

export const ARENAS = Object.freeze([
  { id: "basalt", name: "Basalt Gate", description: "A doorway carved into a sleeping volcano.", color: "#ff9755" },
  { id: "sky", name: "Sky Shrine", description: "A windswept dojo high above the clouds.", color: "#78bce9" },
  { id: "lunar", name: "Lunar Court", description: "A garden where the moon never sets.", color: "#b897ff" },
].map(arena => Object.freeze(arena)));
