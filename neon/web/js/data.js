// Names and words for the UI. Numbers live in the Rust core.

export const TOWERS = [
  {
    name: 'PULSE LASER', short: 'PULSE', css: '#29e8ff',
    desc: 'Rapid homing bolts. Cheap and reliable.',
    base: [['Focus Lens', 'More damage and range.'], ['Overcharge', 'More damage, faster fire.']],
    A: { name: 'PRISM', lv: [['Twin Prism', 'Fires 2 bolts at 2 targets.'], ['Refractor', '3 bolts. Each hit refracts 2 shards.'], ['KALEIDOSCOPE', '5 rainbow bolts, 3 shards each. Pure chaos.']] },
    B: { name: 'GATLING', lv: [['Rotary', '8 shots per second.'], ['Spin-Up', '12/s and up to +100% while firing.'], ['PHOTON STORM', '20/s, +200% spin-up, piercing shots.']] },
  },
  {
    name: 'RAILGUN', short: 'RAIL', css: '#ff2a8c',
    desc: 'Long-range slug that pierces 3 enemies. Ignores armor.',
    base: [['Capacitor', 'Heavier slugs, more range.'], ['Magnetic Coils', 'Heavier still.']],
    A: { name: 'LANCE', lv: [['Uplink', 'Orbital strike on the strongest enemy anywhere.'], ['Ion Lance', 'Huge damage, wider blast.'], ['GODBEAM', 'Three orbital strikes every volley.']] },
    B: { name: 'HYPER', lv: [['Hyperrail', 'Pierces everything across the whole map.'], ['Tracer', 'Hit enemies take +25% damage.'], ['SINGULARITY', 'Every shot opens a black hole that drags enemies back.']] },
  },
  {
    name: 'TESLA COIL', short: 'TESLA', css: '#9a6bff',
    desc: 'Lightning that chains between 3 enemies. Shreds shields.',
    base: [['Coil Stack', '+1 chain, more damage.'], ['Ion Spire', '+1 chain, more damage.']],
    A: { name: 'STORM', lv: [['Storm Coil', 'Chains 7 times.'], ['Superstorm', 'Chains 11 times, fires faster.'], ['THUNDERDOME', '25 chains. Arcs link nearby Teslas into a kill-net.']] },
    B: { name: 'EMP', lv: [['EMP Coil', 'Chance to stun. Triple damage to shields.'], ['Hard Reset', 'Longer, more frequent stuns.'], ['BLACKOUT', 'City-block EMP: 900 damage and a 1.8s stun every 6s.']] },
  },
  {
    name: 'PLASMA MORTAR', short: 'MORTAR', css: '#ff7314',
    desc: 'Lobbed plasma shells. Splash damage.',
    base: [['Bigger Shells', 'More damage and range.'], ['Plasma Payload', 'More damage, bigger blast.']],
    A: { name: 'NOVA', lv: [['Nova Shell', 'Bigger blast.'], ['Hypernova', 'Massive blast.'], ['SUPERNOVA', 'Colossal blast that leaves burning plasma.']] },
    B: { name: 'CLUSTER', lv: [['Cluster', 'Shells burst into 4 bomblets.'], ['Incendiary', '6 bomblets that leave napalm.'], ['CARPET BARRAGE', '12 napalm bomblets per shell.']] },
  },
  {
    name: 'CRYO FIELD', short: 'CRYO', css: '#8cfff2',
    desc: 'Slows and chills everything nearby. Reveals cloaked enemies.',
    base: [['Deep Chill', 'Stronger slow, more damage.'], ['Absolute Zero', 'Stronger slow, more damage.']],
    A: { name: 'STASIS', lv: [['Stasis', '50% slow.'], ['Freeze Pulse', 'Freezes everything in range every 6s.'], ['TIME FRACTURE', 'Freeze every 4s. Frozen enemies take 2× damage.']] },
    B: { name: 'CORRUPT', lv: [['Corrupt', 'Enemies in range take +20% damage.'], ['Malware', '+35% damage taken.'], ['ZERO DAY', '+60% damage taken. Deletes enemies under 12% HP.']] },
  },
  {
    name: 'SYNTH AMP', short: 'AMP', css: '#ffc23a',
    desc: 'Pulses on the beat. Speeds up adjacent towers. Reveals cloaked enemies.',
    base: [['Bass Boost', 'Bigger pulses and buffs.'], ['Hype Man', 'Adds a damage buff.']],
    A: { name: 'BASS', lv: [['Sub Drop', 'Huge beat pulses knock enemies back.'], ['Wobble', 'Even bigger drops.'], ['WALL OF SOUND', 'Every bar, a 4-tile drop stuns and shatters.']] },
    B: { name: 'HYPE', lv: [['Hype', 'Big rate, damage and range buffs. +¢40 a wave.'], ['Encore', 'Bigger buffs. +¢100 a wave.'], ['HEADLINER', 'Massive buffs. +¢250 a wave.']] },
  },
];

export const ENEMY_NAMES = ['DRONE', 'RUNNER', 'BRUTE', 'SWARM', 'SHIELDER', 'SPLITTER', 'PHANTOM', 'MEDIC', 'JUGGERNAUT', 'TITAN', 'OVERLORD'];
export const ENEMY_INTRO = {
  3: ['RUNNERS', 'Fast and fragile.'],
  5: ['BRUTES', 'Armored. Railguns ignore armor.'],
  7: ['SWARM', 'Dozens of tiny drones. Use splash.'],
  9: ['SHIELDERS', 'Regenerating shields. Tesla shreds them.'],
  12: ['SPLITTERS', 'Burst into 3 drones on death.'],
  14: ['PHANTOMS', 'Cloaked. Only Cryo and Amp can reveal them.'],
  16: ['MEDICS', 'Heal everything around them.'],
};

export const COMBO_NAMES = { 10: 'NICE', 25: 'SICK', 50: 'RADICAL', 100: 'OVERLOAD', 200: 'NEON GOD', 350: 'TRANSCENDENT', 500: 'BEYOND', 750: 'UNREAL', 1000: 'SINGULARITY' };

export const SECTORS = [
  { name: 'TYRELL BOULEVARD', desc: 'One long serpent road. Learn the grid.', unlock: null },
  { name: 'CHINATOWN RAIN', desc: 'Two entry points merge into one. Tougher machines.', unlock: [0, 15] },
  { name: 'OFF-WORLD DOCKS', desc: 'A spiral to the core in the middle. The toughest machines.', unlock: [1, 15] },
];

export const PERKS = [
  { id: 'credits', name: 'SEED CAPITAL', desc: '+¢60 starting credits', max: 5, cost: 8 },
  { id: 'lives', name: 'REINFORCED CORE', desc: '+4 core integrity', max: 5, cost: 8 },
  { id: 'interest', name: 'COMPOUND INTEREST', desc: '+1% interest between waves', max: 3, cost: 14 },
  { id: 'od', name: 'OVERCLOCK', desc: '+15% overdrive charge', max: 4, cost: 10 },
  { id: 'cost', name: 'BULK FABRICATION', desc: '-4% tower and upgrade costs', max: 5, cost: 12 },
  { id: 'orbital', name: 'ORBITAL UPLINK', desc: '-12% orbital strike cooldown', max: 3, cost: 10 },
];

export const TARGETS = ['FIRST', 'LAST', 'STRONG', 'CLOSE'];
