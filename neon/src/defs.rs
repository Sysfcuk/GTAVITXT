//! Static game data: towers, enemies, maps.

pub const W: i32 = 9;
pub const H: i32 = 14;

// ---------------------------------------------------------------- towers
pub const PULSE: u8 = 0;
pub const RAIL: u8 = 1;
pub const TESLA: u8 = 2;
pub const MORTAR: u8 = 3;
pub const CRYO: u8 = 4;
pub const AMP: u8 = 5;
pub const TOWER_KINDS: usize = 6;

pub const BASE_COST: [f32; TOWER_KINDS] = [100.0, 250.0, 175.0, 200.0, 150.0, 225.0];
/// Cost of reaching level N, as a multiple of the base cost.
pub const UP_MULT: [f32; 7] = [0.0, 1.0, 0.75, 1.4, 2.6, 6.0, 15.0];
pub const MAX_LEVEL: u8 = 6;

/// Hue of each tower, HDR linear RGB.
pub const TOWER_COLOR: [[f32; 3]; TOWER_KINDS] = [
    [0.15, 0.95, 1.0],  // pulse: cyan
    [1.0, 0.15, 0.55],  // rail: hot pink
    [0.55, 0.45, 1.0],  // tesla: electric violet
    [1.0, 0.45, 0.08],  // mortar: plasma orange
    [0.55, 1.0, 0.95],  // cryo: ice
    [1.0, 0.8, 0.2],    // amp: gold
];

#[derive(Clone, Copy, Default, Debug)]
pub struct Stats {
    pub dmg: f32,
    pub rate: f32,
    pub range: f32,
    pub pierce: u32,
    pub chain: u32,
    pub splash: f32,
    pub slow: f32,
    pub amp: f32,
    pub stun_chance: f32,
    pub stun: f32,
    pub bolts: u32,
    pub buff_rate: f32,
    pub buff_dmg: f32,
    pub buff_range: f32,
    pub knock: f32,
    pub income: f32,
    /// Branch-specific extra: refractions, ramp, bomblets, freeze period...
    pub special: f32,
    pub global: bool,
}

pub fn stats(kind: u8, level: u8, branch: u8) -> Stats {
    let mut s = Stats::default();
    let l = level.clamp(1, 6);
    let a = branch == 1;
    match kind {
        PULSE => {
            s.bolts = 1;
            s.pierce = 1;
            let t = [(10.0, 3.0, 2.5), (15.0, 3.3, 2.7), (22.0, 3.7, 2.9)];
            if l <= 3 {
                let (d, r, g) = t[(l - 1) as usize];
                s.dmg = d;
                s.rate = r;
                s.range = g;
            } else if a {
                // PRISM: split bolts and refractions
                let t = [(34.0, 3.8, 3.1, 2, 0.0), (58.0, 4.0, 3.3, 3, 2.0), (120.0, 4.4, 3.6, 5, 3.0)];
                let (d, r, g, b, sp) = t[(l - 4) as usize];
                s.dmg = d;
                s.rate = r;
                s.range = g;
                s.bolts = b;
                s.special = sp;
            } else {
                // GATLING: rate and spin-up
                let t = [(24.0, 8.0, 3.0, 0.0, 1), (36.0, 12.0, 3.1, 1.0, 1), (66.0, 20.0, 3.3, 2.0, 2)];
                let (d, r, g, sp, p) = t[(l - 4) as usize];
                s.dmg = d;
                s.rate = r;
                s.range = g;
                s.special = sp;
                s.pierce = p;
            }
        }
        RAIL => {
            s.pierce = 3;
            let t = [(90.0, 0.5, 5.0), (140.0, 0.52, 5.3), (210.0, 0.56, 5.6)];
            if l <= 3 {
                let (d, r, g) = t[(l - 1) as usize];
                s.dmg = d;
                s.rate = r;
                s.range = g;
            } else if a {
                // LANCE: orbital strikes anywhere
                let t = [(520.0, 0.5, 0.8, 1), (1100.0, 0.6, 1.2, 1), (2600.0, 0.7, 1.6, 3)];
                let (d, r, sp, b) = t[(l - 4) as usize];
                s.dmg = d;
                s.rate = r;
                s.splash = sp;
                s.bolts = b;
                s.range = 99.0;
                s.global = true;
            } else {
                // HYPER: infinite pierce across the map
                let t = [(360.0, 0.6, 0.0, 0.0), (700.0, 0.65, 0.25, 0.0), (1500.0, 0.7, 0.3, 1.0)];
                let (d, r, am, sp) = t[(l - 4) as usize];
                s.dmg = d;
                s.rate = r;
                s.range = 6.0;
                s.pierce = 999;
                s.amp = am;
                s.special = sp; // singularity
            }
        }
        TESLA => {
            let t = [(22.0, 1.1, 2.4, 3), (33.0, 1.15, 2.55, 4), (48.0, 1.2, 2.7, 5)];
            if l <= 3 {
                let (d, r, g, c) = t[(l - 1) as usize];
                s.dmg = d;
                s.rate = r;
                s.range = g;
                s.chain = c;
            } else if a {
                // STORM: massive chains, then a tesla network
                let t = [(70.0, 1.3, 2.9, 7, 0.0), (110.0, 1.6, 3.0, 11, 0.0), (220.0, 2.0, 3.2, 25, 1.0)];
                let (d, r, g, c, sp) = t[(l - 4) as usize];
                s.dmg = d;
                s.rate = r;
                s.range = g;
                s.chain = c;
                s.special = sp;
            } else {
                // EMP: stuns, shreds shields, blackout pulse
                let t = [(65.0, 1.25, 2.8, 5, 0.3, 0.35, 0.0), (100.0, 1.35, 2.9, 6, 0.4, 0.6, 0.0), (180.0, 1.5, 3.0, 7, 0.45, 0.7, 6.0)];
                let (d, r, g, c, sc, st, sp) = t[(l - 4) as usize];
                s.dmg = d;
                s.rate = r;
                s.range = g;
                s.chain = c;
                s.stun_chance = sc;
                s.stun = st;
                s.special = sp;
            }
        }
        MORTAR => {
            let t = [(35.0, 0.6, 3.8, 0.9), (55.0, 0.62, 4.0, 0.95), (80.0, 0.66, 4.2, 1.0)];
            if l <= 3 {
                let (d, r, g, sp) = t[(l - 1) as usize];
                s.dmg = d;
                s.rate = r;
                s.range = g;
                s.splash = sp;
            } else if a {
                // NOVA: huge blasts, burning plasma
                let t = [(170.0, 0.66, 4.4, 1.4, 0.0), (320.0, 0.7, 4.6, 1.8, 0.0), (760.0, 0.72, 5.0, 2.4, 1.0)];
                let (d, r, g, sp, x) = t[(l - 4) as usize];
                s.dmg = d;
                s.rate = r;
                s.range = g;
                s.splash = sp;
                s.special = x;
            } else {
                // CLUSTER: bomblets and napalm
                let t = [(110.0, 0.7, 4.3, 1.0, 4), (170.0, 0.75, 4.5, 1.05, 6), (300.0, 0.8, 4.8, 1.1, 12)];
                let (d, r, g, sp, b) = t[(l - 4) as usize];
                s.dmg = d;
                s.rate = r;
                s.range = g;
                s.splash = sp;
                s.bolts = b;
                s.special = if l >= 5 { 1.0 } else { 0.0 };
            }
        }
        CRYO => {
            s.rate = 4.0; // ticks per second
            let t = [(4.0, 1.8, 0.3), (7.0, 1.9, 0.35), (12.0, 2.0, 0.4)];
            if l <= 3 {
                let (d, g, sl) = t[(l - 1) as usize];
                s.dmg = d;
                s.range = g;
                s.slow = sl;
            } else if a {
                // STASIS: deep slow, freeze pulses
                let t = [(20.0, 2.2, 0.5, 0.0, 0.0), (35.0, 2.3, 0.6, 6.0, 0.8), (70.0, 2.5, 0.65, 4.0, 1.5)];
                let (d, g, sl, sp, st) = t[(l - 4) as usize];
                s.dmg = d;
                s.range = g;
                s.slow = sl;
                s.special = sp;
                s.stun = st;
            } else {
                // CORRUPT: damage amplification, executes
                let t = [(18.0, 2.1, 0.3, 0.2, 0.0), (30.0, 2.2, 0.3, 0.35, 0.0), (60.0, 2.4, 0.35, 0.6, 0.12)];
                let (d, g, sl, am, ex) = t[(l - 4) as usize];
                s.dmg = d;
                s.range = g;
                s.slow = sl;
                s.amp = am;
                s.special = ex;
            }
        }
        _ => {
            // AMP: support aura + beat pulses
            let t = [(15.0, 1.6, 0.12, 0.0), (25.0, 1.6, 0.16, 0.0), (40.0, 1.7, 0.2, 0.05)];
            if l <= 3 {
                let (d, g, br, bd) = t[(l - 1) as usize];
                s.dmg = d;
                s.range = g;
                s.buff_rate = br;
                s.buff_dmg = bd;
            } else if a {
                // BASS: crushing drops with knockback
                let t = [(140.0, 1.8, 0.2, 0.05, 0.25, 0.0), (300.0, 1.9, 0.22, 0.08, 0.4, 0.0), (700.0, 2.0, 0.25, 0.1, 0.5, 1.0)];
                let (d, g, br, bd, k, sp) = t[(l - 4) as usize];
                s.dmg = d;
                s.range = g;
                s.buff_rate = br;
                s.buff_dmg = bd;
                s.knock = k;
                s.special = sp;
            } else {
                // HYPE: huge buffs and income
                let t = [(40.0, 1.7, 0.3, 0.15, 0.3, 40.0), (55.0, 1.8, 0.4, 0.25, 0.5, 100.0), (90.0, 2.0, 0.6, 0.45, 0.8, 250.0)];
                let (d, g, br, bd, bg, inc) = t[(l - 4) as usize];
                s.dmg = d;
                s.range = g;
                s.buff_rate = br;
                s.buff_dmg = bd;
                s.buff_range = bg;
                s.income = inc;
                s.special = if l == 6 { 1.0 } else { 0.0 };
            }
        }
    }
    s
}

// ---------------------------------------------------------------- enemies
pub const DRONE: u8 = 0;
pub const RUNNER: u8 = 1;
pub const BRUTE: u8 = 2;
pub const SWARM: u8 = 3;
pub const SHIELD: u8 = 4;
pub const SPLITTER: u8 = 5;
pub const PHANTOM: u8 = 6;
pub const HEALER: u8 = 7;
pub const JUGGERNAUT: u8 = 8;
pub const TITAN: u8 = 9;
pub const OVERLORD: u8 = 10;
pub const ENEMY_KINDS: usize = 11;

#[derive(Clone, Copy)]
pub struct EnemyDef {
    pub hp: f32,
    pub speed: f32,
    pub reward: f32,
    pub armor: f32,
    pub lives: i32,
    pub size: f32,
    pub shield: f32,
    pub cost: f32,
    pub interval: f32,
}

pub const ENEMIES: [EnemyDef; ENEMY_KINDS] = [
    EnemyDef { hp: 40.0, speed: 1.0, reward: 6.0, armor: 0.0, lives: 1, size: 0.30, shield: 0.0, cost: 1.0, interval: 0.7 },
    EnemyDef { hp: 28.0, speed: 1.9, reward: 5.0, armor: 0.0, lives: 1, size: 0.26, shield: 0.0, cost: 1.0, interval: 0.5 },
    EnemyDef { hp: 240.0, speed: 0.55, reward: 18.0, armor: 3.0, lives: 2, size: 0.42, shield: 0.0, cost: 5.0, interval: 1.6 },
    EnemyDef { hp: 14.0, speed: 1.35, reward: 2.0, armor: 0.0, lives: 1, size: 0.17, shield: 0.0, cost: 0.35, interval: 0.13 },
    EnemyDef { hp: 90.0, speed: 0.85, reward: 14.0, armor: 0.0, lives: 1, size: 0.34, shield: 90.0, cost: 3.5, interval: 1.0 },
    EnemyDef { hp: 140.0, speed: 0.8, reward: 10.0, armor: 0.0, lives: 2, size: 0.40, shield: 0.0, cost: 4.5, interval: 1.2 },
    EnemyDef { hp: 80.0, speed: 1.25, reward: 12.0, armor: 0.0, lives: 1, size: 0.30, shield: 0.0, cost: 3.0, interval: 0.8 },
    EnemyDef { hp: 110.0, speed: 0.85, reward: 14.0, armor: 0.0, lives: 1, size: 0.33, shield: 0.0, cost: 4.0, interval: 1.2 },
    EnemyDef { hp: 2400.0, speed: 0.42, reward: 250.0, armor: 8.0, lives: 10, size: 0.75, shield: 0.0, cost: 60.0, interval: 4.0 },
    EnemyDef { hp: 9000.0, speed: 0.38, reward: 600.0, armor: 14.0, lives: 20, size: 0.95, shield: 3000.0, cost: 150.0, interval: 6.0 },
    EnemyDef { hp: 22000.0, speed: 0.33, reward: 2000.0, armor: 22.0, lives: 1000, size: 1.2, shield: 8000.0, cost: 400.0, interval: 8.0 },
];

pub fn is_boss(kind: u8) -> bool {
    kind >= JUGGERNAUT
}

// ---------------------------------------------------------------- maps
pub struct MapDef {
    pub name: &'static str,
    /// Waypoint lists in cell coordinates; first point is off-board.
    pub paths: &'static [&'static [(i32, i32)]],
    pub hp_mult: f32,
}

pub const MAPS: [MapDef; 3] = [
    MapDef {
        name: "TYRELL BOULEVARD",
        paths: &[&[(1, -2), (1, 2), (7, 2), (7, 5), (1, 5), (1, 8), (7, 8), (7, 11), (4, 11), (4, 13)]],
        hp_mult: 0.9,
    },
    MapDef {
        name: "CHINATOWN RAIN",
        paths: &[
            &[(0, -2), (0, 3), (4, 3), (4, 6), (1, 6), (1, 9), (7, 9), (7, 12), (4, 12), (4, 13)],
            &[(8, -2), (8, 3), (4, 3), (4, 6), (1, 6), (1, 9), (7, 9), (7, 12), (4, 12), (4, 13)],
        ],
        hp_mult: 1.1,
    },
    MapDef {
        name: "OFF-WORLD DOCKS",
        paths: &[&[(7, -2), (7, 1), (1, 1), (1, 12), (7, 12), (7, 4), (4, 4), (4, 9)]],
        hp_mult: 1.25,
    },
];

pub const WIN_WAVE: u32 = 40;
