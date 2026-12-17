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

export const ENEMY_CSS = ['#ff3399', '#ffe633', '#ff5a1a', '#e64dff', '#3399ff', '#66ff4d', '#b3b3ff', '#4dff80', '#ff1a33', '#ff801a', '#ff1ae6'];

// Elemental synergies (numbers live in game.rs `hurt`).
export const SYNERGIES = [
  { name: 'SHATTER', css: '#8cfff2', desc: 'Rail and Mortar hits on chilled enemies deal +50%, ×2 on frozen ones.', pair: [1, 3, 4] },
  { name: 'SUPERCONDUCT', css: '#9a6bff', desc: 'Tesla arcs deal +50% to chilled enemies.', pair: [2, 4] },
  { name: 'OVERLOAD', css: '#29e8ff', desc: 'Pulse bolts deal +40% to stunned enemies.', pair: [0, 2, 5] },
  { name: 'CRIT', css: '#ffc23a', desc: 'Crit Matrix augment: a chance for any hit to deal triple damage.', pair: [] },
];
export const SYNERGY_HINT = [
  'Combo: +40% vs stunned enemies (Tesla EMP, Amp drops).',
  'Combo: +50% vs chilled, ×2 vs frozen (Cryo).',
  'Combo: +50% vs chilled enemies (Cryo).',
  'Combo: +50% vs chilled, ×2 vs frozen (Cryo).',
  'Chills enemies: Rail, Mortar and Tesla hit them harder.',
  'Drops stun enemies: Pulse bolts hit them harder.',
];

// Achievements: `test(s)` gets a run snapshot, see checkAchievements in main.js.
export const ACHIEVEMENTS = [
  { id: 'wave10', name: 'STREET LEVEL', desc: 'Clear wave 10.', shards: 5, test: (s) => s.cleared >= 10 },
  { id: 'wave20', name: 'NIGHT SHIFT', desc: 'Clear wave 20.', shards: 10, test: (s) => s.cleared >= 20 },
  { id: 'secure', name: 'SECTOR SECURED', desc: 'Clear wave 40.', shards: 25, test: (s) => s.cleared >= 40 },
  { id: 'endless50', name: 'AFTERHOURS', desc: 'Clear wave 50 in endless mode.', shards: 40, test: (s) => s.cleared >= 50 },
  { id: 'perfect20', name: 'NOT A SCRATCH', desc: 'Clear wave 20 without losing core integrity.', shards: 20, test: (s) => s.cleared >= 20 && s.leaked === 0 },
  { id: 'combo100', name: 'OVERLOADED', desc: 'Reach a ×100 combo.', shards: 8, test: (s) => s.combo >= 100 },
  { id: 'combo1000', name: 'SINGULARITY', desc: 'Reach a ×1000 combo.', shards: 30, test: (s) => s.combo >= 1000 },
  { id: 'ultimate', name: 'HEADLINER', desc: 'Upgrade a tower to its ultimate.', shards: 8, test: (s) => s.maxLevel >= 6 },
  { id: 'oc5', name: 'REDLINE', desc: 'Overclock a tower to +5.', shards: 15, test: (s) => s.maxOc >= 5 },
  { id: 'full', name: 'FULL BAND', desc: 'Field all six tower types at once.', shards: 8, test: (s) => s.kinds >= 6 },
  { id: 'vet', name: 'VETERAN', desc: 'Earn a tower three stars.', shards: 10, test: (s) => s.stars >= 3 },
  { id: 'boss', name: 'GIANT KILLER', desc: 'Destroy a boss.', shards: 6, test: (s) => s.bosses >= 1 },
  { id: 'overlord', name: 'KINGSLAYER', desc: 'Destroy the Overlord.', shards: 25, test: (s) => s.overlord },
  { id: 'synergy', name: 'CHEMISTRY', desc: 'Trigger all three elemental synergies in one run.', shards: 10, test: (s) => s.syn[0] > 0 && s.syn[1] > 0 && s.syn[2] > 0 },
  { id: 'shatter', name: 'GLASSWORKS', desc: '2,000 synergy hits in one run.', shards: 15, test: (s) => s.syn[0] + s.syn[1] + s.syn[2] >= 2000 },
  { id: 'rich', name: 'CORPORATE', desc: 'Hold ¢20,000 at once.', shards: 10, test: (s) => s.credits >= 20000 },
  { id: 'hard20', name: 'HARDWIRED', desc: 'Clear wave 20 on HARD or NIGHTMARE.', shards: 20, test: (s) => s.diff >= 1 && s.cleared >= 20 },
  { id: 'night40', name: 'NIGHTMARE FUEL', desc: 'Clear wave 40 on NIGHTMARE.', shards: 60, test: (s) => s.diff >= 2 && s.cleared >= 40 },
  { id: 'daily', name: 'DAILY GRIND', desc: 'Clear wave 15 in a daily run.', shards: 10, test: (s) => s.daily && s.cleared >= 15 },
  { id: 'aug8', name: 'FULLY AUGMENTED', desc: 'Hold 8 augments in one run.', shards: 20, test: (s) => s.augs >= 8 },
  { id: 'perfect10', name: 'FLAWLESS', desc: 'Clear 10 waves in a row without a leak.', shards: 15, test: (s) => s.perfect >= 10 },
  { id: 'wave60', name: 'LAST NEON STANDING', desc: 'Clear wave 60 in endless mode.', shards: 60, test: (s) => s.cleared >= 60 },
  { id: 'streak', name: 'CREATURE OF HABIT', desc: 'Play the daily run 5 days in a row.', shards: 25, test: (s) => s.streak >= 5 },
];

// Daily run modifiers. hp/speed/reward multiply, credits/lives/interest add, cost multiplies.
export const DAILY_MODS = [
  { id: 'fast', bonus: 0.25, name: 'OVERCLOCKED STREETS', desc: 'Enemies move 25% faster. Kills pay +20%.', speed: 1.25, reward: 1.2 },
  { id: 'heavy', bonus: 0.3, name: 'HEAVY METAL', desc: 'Enemies have +50% HP. Kills pay +30%.', hp: 1.5, reward: 1.3 },
  { id: 'austerity', bonus: 0.2, name: 'AUSTERITY', desc: 'No interest. Start with +¢400.', interest: -0.03, credits: 400 },
  { id: 'glass', bonus: 0.4, name: 'GLASS CORE', desc: 'Only 5 core integrity. Enemies have 20% less HP.', lives: -15, hp: 0.8 },
  { id: 'arsenal', bonus: 0.3, name: 'LIMITED ARSENAL', desc: 'Only three tower types are available.', towers: 3 },
  { id: 'sponsor', bonus: 0.1, name: 'CORPORATE SPONSOR', desc: 'Start with +¢1000. Everything costs 15% more.', credits: 1000, cost: 1.15 },
  { id: 'acid', bonus: 0.15, name: 'ACID RAIN', desc: 'Enemies are 15% slower but have +35% HP.', speed: 0.85, hp: 1.35 },
];

export const ENEMY_DESC = [
  'Basic attack drone. Comes in numbers.',
  'Fast and fragile. Punishes gaps in coverage.',
  'Heavy armor shrugs off small hits. Railguns ignore armor.',
  'Tiny drones in dense packs. Splash damage eats them.',
  'Regenerating energy shield. Tesla tears shields apart.',
  'Bursts into three drones when destroyed.',
  'Cloaked. Only Cryo, Amp or a hit can reveal it.',
  'Heals every machine around it. Kill it first.',
  'Boss (wave 10). Armored tank that drops drones as it goes.',
  'Boss (wave 30). Shielded giant that deploys shielders.',
  'Final boss (wave 40). Shielded, armored, and it cloaks its escorts.',
];
export const ELITE_NAMES = ['', 'HASTED', 'IRONCLAD', 'REGENERATING', 'SHIELDED'];
export const ELITE_DESC = 'From wave 15 some machines arrive as elites with a crown and a trait: HASTED (40% faster), IRONCLAD (heavy armor), REGENERATING (heals 2.5% a second) or SHIELDED (an extra shield). Elites have 2.2× HP and pay 1.5×.';

// Run augments: pick 1 of 3 after every 5th wave. Effects live in game.rs (AUG_*); they stack.
export const AUGMENTS = [
  { name: 'PULSE OVERDRIVE', desc: 'Pulse Lasers +25% damage.', css: '#29e8ff', icon: '⌁' },
  { name: 'RAIL CAPACITORS', desc: 'Railguns +25% damage.', css: '#ff2a8c', icon: '⟋' },
  { name: 'TESLA SURGE', desc: 'Tesla Coils +25% damage.', css: '#9a6bff', icon: 'ϟ' },
  { name: 'MORTAR PAYLOAD', desc: 'Plasma Mortars +25% damage.', css: '#ff7314', icon: '◉' },
  { name: 'PERMAFROST', desc: 'Cryo Fields +20% range.', css: '#8cfff2', icon: '❄' },
  { name: 'REVERB', desc: 'Synth Amp pulses and buffs reach +20% further.', css: '#ffc23a', icon: '♫' },
  { name: 'HAIR TRIGGER', desc: 'All towers fire 8% faster.', css: '#ff2a9a', icon: '⚡' },
  { name: 'LONG SIGHT', desc: 'All towers +6% range.', css: '#29e8ff', icon: '◎' },
  { name: 'VENTURE CAPITAL', desc: 'Instantly gain ¢300 + ¢40 per wave.', css: '#ffc23a', icon: '¢' },
  { name: 'COMPOUND', desc: '+2% interest and a 50% higher interest cap.', css: '#ffc23a', icon: '%' },
  { name: 'HARDENED CORE', desc: '+5 core integrity.', css: '#6dffb0', icon: '◆' },
  { name: 'CATALYST', desc: 'Elemental synergy bonuses are 50% stronger.', css: '#8cfff2', icon: '✦' },
  { name: 'BOUNTY', desc: 'Kills pay 10% more.', css: '#ffc23a', icon: '$' },
  { name: 'ORBITAL RELAY', desc: 'Orbital strike: 30% shorter cooldown, +50% damage.', css: '#ff5ab9', icon: '⌖' },
  { name: 'OVERDRIVE CELLS', desc: 'Overdrive charges 40% faster and lasts 3s longer.', css: '#ff2a9a', icon: '⚡' },
  { name: 'BULK ORDER', desc: 'Towers and upgrades cost 7% less.', css: '#6dffb0', icon: '▼' },
  { name: 'CRIT MATRIX', desc: 'Every hit has a 5% chance to deal triple damage.', css: '#ffc23a', icon: '✷' },
  { name: 'VETERANS', desc: 'Towers earn veterancy stars twice as fast.', css: '#ffc23a', icon: '★' },
];
