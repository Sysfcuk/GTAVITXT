//! The deterministic simulation: enemies, towers, projectiles, waves, fx.

use crate::defs::*;

// ---------------------------------------------------------------- events
pub const EV_SHOOT: f32 = 1.0; // tower kind, x, z, level, branch
pub const EV_KILL: f32 = 3.0; // enemy kind, x, z, combo
pub const EV_EXPLODE: f32 = 4.0; // x, z, size
pub const EV_LEAK: f32 = 5.0; // lives lost, lives left
pub const EV_WAVE: f32 = 6.0; // wave, boss kind or -1
pub const EV_CLEAR: f32 = 7.0; // wave, bonus, interest
pub const EV_COMBO: f32 = 9.0; // combo count
pub const EV_OVERDRIVE: f32 = 10.0;
pub const EV_BUILD: f32 = 11.0; // kind, x, z
pub const EV_UPGRADE: f32 = 12.0; // kind, level, x, z
pub const EV_SELL: f32 = 13.0; // x, z, refund
pub const EV_GAMEOVER: f32 = 14.0;
pub const EV_VICTORY: f32 = 15.0;
pub const EV_ORBITAL: f32 = 16.0; // x, z
pub const EV_CHAIN: f32 = 17.0; // x, z, links
pub const EV_PULSE: f32 = 18.0; // x, z, strength
pub const EV_FREEZE: f32 = 19.0; // x, z
pub const EV_SHOCK: f32 = 20.0; // x, z, strength
pub const EV_DROP: f32 = 21.0; // x, z
pub const EV_EXECUTE: f32 = 22.0; // x, z
pub const EV_BLACKOUT: f32 = 23.0; // x, z
pub const EV_LEVELUP: f32 = 24.0; // tower idx, stars
pub const EV_BOSSDEAD: f32 = 25.0; // x, z, kind
pub const EV_DMG: f32 = 26.0; // x, z, amount, style
pub const EV_SYNERGY: f32 = 27.0; // x, z, type (0 shatter, 1 superconduct, 2 overload)
pub const EV_ENRAGE: f32 = 28.0; // x, z, boss kind
pub const EV_ULT: f32 = 29.0; // tower idx, x, z, kind

/// Max-level tower ultimate: OVERCHARGE.
pub const ULT_TIME: f32 = 6.0;
pub const ULT_CD: f32 = 40.0;

pub const ST_BUILD: u8 = 0;
pub const ST_WAVE: u8 = 1;
pub const ST_OVER: u8 = 2;
pub const ST_VICTORY: u8 = 3;

// ---------------------------------------------------------------- rng
#[derive(Clone)]
pub struct Rng(pub u32);
impl Rng {
    pub fn next(&mut self) -> u32 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.0 = x;
        x
    }
    pub fn f(&mut self) -> f32 {
        (self.next() >> 8) as f32 / 16_777_216.0
    }
    pub fn r(&mut self, a: f32, b: f32) -> f32 {
        a + (b - a) * self.f()
    }
    pub fn i(&mut self, n: u32) -> u32 {
        self.next() % n.max(1)
    }
}

// ---------------------------------------------------------------- path
pub struct Path {
    pub pts: Vec<[f32; 2]>,
    pub cum: Vec<f32>,
    pub total: f32,
}

impl Path {
    fn new(wp: &[(i32, i32)]) -> Path {
        let pts: Vec<[f32; 2]> = wp.iter().map(|&(x, z)| [x as f32 + 0.5, z as f32 + 0.5]).collect();
        let mut cum = vec![0.0];
        for i in 1..pts.len() {
            let dx = pts[i][0] - pts[i - 1][0];
            let dz = pts[i][1] - pts[i - 1][1];
            let l = (dx * dx + dz * dz).sqrt();
            cum.push(cum[i - 1] + l);
        }
        let total = *cum.last().unwrap();
        Path { pts, cum, total }
    }
    /// Position and direction at a distance along the path.
    pub fn sample(&self, d: f32) -> (f32, f32, f32, f32) {
        let d = d.clamp(0.0, self.total);
        let mut i = 1;
        while i < self.pts.len() - 1 && self.cum[i] < d {
            i += 1;
        }
        let a = self.pts[i - 1];
        let b = self.pts[i];
        let l = (self.cum[i] - self.cum[i - 1]).max(1e-4);
        let t = ((d - self.cum[i - 1]) / l).clamp(0.0, 1.0);
        let dx = (b[0] - a[0]) / l;
        let dz = (b[1] - a[1]) / l;
        (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, dx, dz)
    }
}

// ---------------------------------------------------------------- entities
#[derive(Clone, Default)]
pub struct Enemy {
    pub uid: u32,
    pub alive: bool,
    pub kind: u8,
    pub path: u8,
    pub dist: f32,
    pub hp: f32,
    pub max_hp: f32,
    pub shield: f32,
    pub max_shield: f32,
    pub armor: f32,
    pub speed: f32,
    pub reward: f32,
    pub slow: f32,
    pub slow_t: f32,
    pub stun_t: f32,
    pub amp: f32,
    pub amp_t: f32,
    pub reveal_t: f32,
    pub hit: f32,
    pub lat: f32,
    pub x: f32,
    pub z: f32,
    pub rot: f32,
    pub ability_t: f32,
    pub wave: u32,
    pub hpm: f32,
    pub syn_t: f32,
    pub knocks: f32,
    pub elite: u8, // 0 none, 1 haste, 2 armored, 3 regen, 4 shielded
    pub enraged: bool,
}

#[derive(Clone, Default)]
pub struct Tower {
    pub kind: u8,
    pub level: u8,
    pub branch: u8,
    pub cx: i32,
    pub cz: i32,
    pub x: f32,
    pub z: f32,
    pub cd: f32,
    pub aim: f32,
    pub flash: f32,
    pub kills: u32,
    pub dealt: f32,
    pub invested: f32,
    pub priority: u8,
    pub buff_rate: f32,
    pub buff_dmg: f32,
    pub buff_range: f32,
    pub reso: u32,
    pub ramp: f32,
    pub timer: f32,
    pub timer2: f32,
    pub stars: u32,
    pub oc: u32,
    pub fresh: bool, // built or upgraded since the last wave started: full refund
    pub ult_t: f32,
    pub ult_cd: f32,
    pub st: Stats,
}

#[derive(Clone, Default)]
pub struct Proj {
    pub kind: u8, // 0 bolt, 1 shell, 2 bomblet, 3 refraction shard
    pub p: [f32; 3],
    pub v: [f32; 3],
    pub slot: usize,
    pub tuid: u32,
    pub dmg: f32,
    pub tower: i32,
    pub t: f32,
    pub dur: f32,
    pub s: [f32; 2],
    pub e: [f32; 2],
    pub splash: f32,
    pub ttl: f32,
    pub pierce: u32,
    pub c: [f32; 3],
    pub flag: f32,
    pub h: f32,
}

#[derive(Clone, Default)]
pub struct Area {
    pub kind: u8, // 0 napalm, 1 singularity, 2 plasma
    pub x: f32,
    pub z: f32,
    pub r: f32,
    pub dps: f32,
    pub life: f32,
    pub max: f32,
    pub tower: i32,
}

#[derive(Clone, Default)]
pub struct Particle {
    pub p: [f32; 3],
    pub v: [f32; 3],
    pub life: f32,
    pub max: f32,
    pub size: f32,
    pub c: [f32; 3],
    pub drag: f32,
    pub grav: f32,
    pub kind: u8, // 0 glow, 1 streak, 2 ember (flicker), 3 shard
}

#[derive(Clone, Default)]
pub struct Beam {
    pub a: [f32; 3],
    pub b: [f32; 3],
    pub c: [f32; 3],
    pub w: f32,
    pub life: f32,
    pub max: f32,
    pub kind: u8, // 0 laser, 1 lightning, 2 orbital column
    pub seed: f32,
}

#[derive(Clone, Default)]
pub struct Ring {
    pub x: f32,
    pub z: f32,
    pub r0: f32,
    pub r1: f32,
    pub w: f32,
    pub c: [f32; 3],
    pub life: f32,
    pub max: f32,
    pub kind: u8, // 0 expanding ring, 1 filled flash disc
}

#[derive(Clone)]
pub struct Spawn {
    pub t: f32,
    pub kind: u8,
    pub path: u8,
    pub hpm: f32,
    pub wave: u32,
}

#[derive(Clone, Copy, Default)]
pub struct Perks {
    pub credits: f32,
    pub lives: i32,
    pub interest: f32,
    pub od_charge: f32,
    pub cost_mult: f32,
    pub orbital_cd: f32,
    pub hp: f32,
}

pub struct Game {
    pub map: usize,
    pub rng: Rng,
    pub paths: Vec<Path>,
    pub grid: Vec<u8>, // 0 free, 1 path, 2 core, 3 tower
    pub grid_prog: Vec<f32>,
    pub enemies: Vec<Enemy>,
    pub free_slots: Vec<usize>,
    pub alive: u32,
    pub towers: Vec<Tower>,
    pub projs: Vec<Proj>,
    pub areas: Vec<Area>,
    pub parts: Vec<Particle>,
    pub beams: Vec<Beam>,
    pub rings: Vec<Ring>,
    pub spawns: Vec<Spawn>,
    pub pending: Vec<(u8, u8, f32, f32, u32)>, // kind, path, dist, hpm, wave
    pub events: Vec<[f32; 6]>,
    pub next_uid: u32,
    pub time: f32,
    pub credits: f32,
    pub lives: i32,
    pub max_lives: i32,
    pub wave: u32,
    pub state: u8,
    pub endless: bool,
    pub combo: u32,
    pub combo_t: f32,
    pub best_combo: u32,
    pub od_meter: f32,
    pub od_t: f32,
    pub orbital_cd: f32,
    pub kills: u32,
    pub leaked: u32,
    pub earned: f32,
    pub perks: Perks,
    pub buffs_dirty: bool,
    pub tick_n: u32,
    pub heal_t: f32,
    pub beat_n: u32,
    pub boss_alive: u32,
    pub danger: f32,
    pub max_parts: usize,
    pub mod_speed: f32,
    pub mod_reward: f32,
    pub syn: [u32; 4],
    pub aug: [u32; AUG_COUNT],
    pub mark_uid: u32,
    pub elites: u32,
    pub streak: u32,
    pub best_streak: u32,
    pub wave_leaked: bool,
}

pub const SNAP_VERSION: f32 = 3.0;
pub const SNAP_HEAD: usize = 20;
/// Run augments (roguelite picks every 5 waves). Index = id; see AUG_* uses.
pub const AUG_COUNT: usize = 18;
pub const AUG_KIND_DMG: [usize; 4] = [0, 1, 2, 3]; // pulse, rail, tesla, mortar +40% damage
pub const AUG_CRYO_RANGE: usize = 4;
pub const AUG_AMP_RANGE: usize = 5;
pub const AUG_RATE: usize = 6;
pub const AUG_RANGE: usize = 7;
pub const AUG_CASH: usize = 8;
pub const AUG_INTEREST: usize = 9;
pub const AUG_LIVES: usize = 10;
pub const AUG_CATALYST: usize = 11;
pub const AUG_BOUNTY: usize = 12;
pub const AUG_ORBITAL: usize = 13;
pub const AUG_OD: usize = 14;
pub const AUG_DISCOUNT: usize = 15;
pub const AUG_CRIT: usize = 16;
pub const AUG_VETERAN: usize = 17;
pub const SNAP_TOWER: usize = 11;

pub const OD_MAX: f32 = 1000.0;
pub const OD_TIME: f32 = 10.0;
pub const ORBITAL_CD: f32 = 40.0;

fn dist2(ax: f32, az: f32, bx: f32, bz: f32) -> f32 {
    (ax - bx) * (ax - bx) + (az - bz) * (az - bz)
}

pub fn hp_mult(w: u32) -> f32 {
    let x = (w.max(1) - 1) as f32;
    let mut m = 1.0 + 0.12 * x + 0.008 * x * x + 0.0003 * x * x * x;
    // run augments add power every 5 waves; the machines keep pace
    m *= 1.0 + 0.025 * (w as f32 - 10.0).max(0.0);
    if w > WIN_WAVE {
        m *= 1.09f32.powf((w - WIN_WAVE) as f32);
    }
    m
}

impl Game {
    pub fn new(map: usize, seed: u32, perks: Perks) -> Game {
        let map = map.min(MAPS.len() - 1);
        let md = &MAPS[map];
        let paths: Vec<Path> = md.paths.iter().map(|p| Path::new(p)).collect();
        let mut grid = vec![0u8; (W * H) as usize];
        let mut grid_prog = vec![0f32; (W * H) as usize];
        for (pi, wp) in md.paths.iter().enumerate() {
            let total = paths[pi].total;
            let mut d = 0.0;
            for i in 1..wp.len() {
                let (ax, az) = wp[i - 1];
                let (bx, bz) = wp[i];
                let sx = (bx - ax).signum();
                let sz = (bz - az).signum();
                let (mut x, mut z) = (ax, az);
                loop {
                    if x >= 0 && x < W && z >= 0 && z < H {
                        let k = (z * W + x) as usize;
                        grid[k] = 1;
                        if grid_prog[k] == 0.0 {
                            grid_prog[k] = (d / total).max(0.001);
                        }
                    }
                    if x == bx && z == bz {
                        break;
                    }
                    x += sx;
                    z += sz;
                    d += 1.0;
                }
            }
            let last = wp[wp.len() - 1];
            grid[(last.1 * W + last.0) as usize] = 2;
        }
        let perks = Perks {
            cost_mult: if perks.cost_mult <= 0.0 { 1.0 } else { perks.cost_mult },
            od_charge: if perks.od_charge <= 0.0 { 1.0 } else { perks.od_charge },
            orbital_cd: if perks.orbital_cd <= 0.0 { 1.0 } else { perks.orbital_cd },
            hp: if perks.hp <= 0.0 { 1.0 } else { perks.hp },
            ..perks
        };
        let lives = 20 + perks.lives;
        Game {
            map,
            rng: Rng(seed.max(1) ^ 0x9E37_79B9),
            paths,
            grid,
            grid_prog,
            enemies: Vec::new(),
            free_slots: Vec::new(),
            alive: 0,
            towers: Vec::new(),
            projs: Vec::new(),
            areas: Vec::new(),
            parts: Vec::new(),
            beams: Vec::new(),
            rings: Vec::new(),
            spawns: Vec::new(),
            pending: Vec::new(),
            events: Vec::new(),
            next_uid: 1,
            time: 0.0,
            credits: 450.0 + perks.credits,
            lives,
            max_lives: lives,
            wave: 0,
            state: ST_BUILD,
            endless: false,
            combo: 0,
            combo_t: 0.0,
            best_combo: 0,
            od_meter: 0.0,
            od_t: 0.0,
            orbital_cd: 0.0,
            kills: 0,
            leaked: 0,
            earned: 0.0,
            perks,
            buffs_dirty: true,
            tick_n: 0,
            heal_t: 0.0,
            beat_n: 0,
            boss_alive: 0,
            danger: 0.0,
            max_parts: 5000,
            mod_speed: 1.0,
            mod_reward: 1.0,
            syn: [0; 4],
            aug: [0; AUG_COUNT],
            mark_uid: 0,
            elites: 0,
            streak: 0,
            best_streak: 0,
            wave_leaked: false,
        }
    }

    fn ev(&mut self, t: f32, a: f32, b: f32, c: f32, d: f32, e: f32) {
        if self.events.len() < 512 {
            self.events.push([t, a, b, c, d, e]);
        }
    }

    // ------------------------------------------------------------ fx helpers
    pub fn part(&mut self, p: [f32; 3], v: [f32; 3], life: f32, size: f32, c: [f32; 3], drag: f32, grav: f32, kind: u8) {
        if self.parts.len() >= self.max_parts {
            return;
        }
        self.parts.push(Particle { p, v, life, max: life, size, c, drag, grav, kind });
    }

    pub fn burst(&mut self, x: f32, y: f32, z: f32, n: u32, speed: f32, c: [f32; 3], life: f32, size: f32, kind: u8) {
        for _ in 0..n {
            let a = self.rng.r(0.0, 6.2832);
            let u = self.rng.r(-0.3, 1.0);
            let s = speed * self.rng.r(0.3, 1.0);
            let h = (1.0 - u * u).max(0.0).sqrt();
            let v = [a.cos() * h * s, u.abs() * s * 0.9 + 0.3, a.sin() * h * s];
            let l = life * self.rng.r(0.5, 1.0);
            let g = if kind == 2 { -0.5 } else { 4.0 };
            let sz = size * self.rng.r(0.6, 1.2);
            self.part([x, y, z], v, l, sz, c, 2.0, g, kind);
        }
    }

    pub fn ring(&mut self, x: f32, z: f32, r0: f32, r1: f32, w: f32, c: [f32; 3], life: f32, kind: u8) {
        if self.rings.len() < 300 {
            self.rings.push(Ring { x, z, r0, r1, w, c, life, max: life, kind });
        }
    }

    pub fn beam(&mut self, a: [f32; 3], b: [f32; 3], c: [f32; 3], w: f32, life: f32, kind: u8) {
        if self.beams.len() < 600 {
            let seed = self.rng.f() * 100.0;
            self.beams.push(Beam { a, b, c, w, life, max: life, kind, seed });
        }
    }

    // ------------------------------------------------------------ economy
    pub fn build_cost(&self, kind: u8) -> f32 {
        (BASE_COST[kind as usize] * self.perks.cost_mult * self.discount()).round()
    }
    pub fn upgrade_cost(&self, ti: usize) -> f32 {
        let t = &self.towers[ti];
        if t.level >= MAX_LEVEL {
            // overclock: endless upgrades past the ultimate
            return (BASE_COST[t.kind as usize] * UP_MULT[6] * 0.6 * 1.45f32.powi(t.oc as i32) * self.perks.cost_mult * self.discount()).round();
        }
        (BASE_COST[t.kind as usize] * UP_MULT[(t.level + 1) as usize] * self.perks.cost_mult * self.discount()).round()
    }
    fn discount(&self) -> f32 {
        0.93f32.powi(self.aug[AUG_DISCOUNT] as i32)
    }
    pub fn od_time(&self) -> f32 {
        OD_TIME + 3.0 * self.aug[AUG_OD] as f32
    }
    pub fn orbital_cd_max(&self) -> f32 {
        ORBITAL_CD * self.perks.orbital_cd * 0.7f32.powi(self.aug[AUG_ORBITAL] as i32)
    }

    /// Apply a run augment (stackable).
    pub fn augment(&mut self, id: usize) -> bool {
        if id >= AUG_COUNT || self.state == ST_OVER {
            return false;
        }
        self.aug[id] += 1;
        match id {
            AUG_CASH => {
                let c = 300.0 + 40.0 * self.wave as f32;
                self.credits += c;
                self.earned += c;
            }
            AUG_LIVES => {
                self.lives += 5;
                self.max_lives += 5;
            }
            _ => {}
        }
        self.buffs_dirty = true;
        let core = *self.paths[0].pts.last().unwrap();
        self.ring(core[0], core[1], 0.3, 9.0, 0.25, [1.0, 0.8, 0.3], 1.0, 0);
        self.ev(EV_SHOCK, core[0], core[1], 1.0, 0.0, 0.0);
        true
    }

    /// Focus fire: mark the enemy nearest (x, z). Tapping the marked one clears it.
    pub fn mark_at(&mut self, x: f32, z: f32) -> bool {
        let mut best = None;
        let mut bd = 0.75f32 * 0.75;
        for (i, e) in self.enemies.iter().enumerate() {
            if !self.visible(e) {
                continue;
            }
            let d = dist2(x, z, e.x, e.z);
            if d < bd {
                bd = d;
                best = Some(i);
            }
        }
        match best {
            Some(i) => {
                let uid = self.enemies[i].uid;
                self.mark_uid = if self.mark_uid == uid { 0 } else { uid };
                true
            }
            None => false,
        }
    }
    pub fn marked(&self) -> Option<usize> {
        if self.mark_uid == 0 {
            return None;
        }
        self.enemies.iter().position(|e| e.alive && e.uid == self.mark_uid)
    }
    pub fn sell_value(&self, ti: usize) -> f32 {
        let f = if (self.state == ST_BUILD && self.wave == 0) || self.towers[ti].fresh { 1.0 } else { 0.7 };
        (self.towers[ti].invested * f).floor()
    }

    pub fn tower_at(&self, cx: i32, cz: i32) -> i32 {
        for (i, t) in self.towers.iter().enumerate() {
            if t.cx == cx && t.cz == cz {
                return i as i32;
            }
        }
        -1
    }

    pub fn cell(&self, cx: i32, cz: i32) -> u8 {
        if cx < 0 || cz < 0 || cx >= W || cz >= H {
            return 255;
        }
        self.grid[(cz * W + cx) as usize]
    }

    pub fn build(&mut self, kind: u8, cx: i32, cz: i32) -> i32 {
        if kind as usize >= TOWER_KINDS || self.cell(cx, cz) != 0 || self.state >= ST_OVER {
            return -1;
        }
        let cost = self.build_cost(kind);
        if self.credits < cost {
            return -1;
        }
        self.credits -= cost;
        self.grid[(cz * W + cx) as usize] = 3;
        let x = cx as f32 + 0.5;
        let z = cz as f32 + 0.5;
        let t = Tower {
            kind,
            level: 1,
            cx,
            cz,
            x,
            z,
            invested: cost,
            fresh: !self.wave_active(),
            aim: -1.5708,
            st: stats(kind, 1, 0),
            ..Default::default()
        };
        self.towers.push(t);
        self.buffs_dirty = true;
        let c = TOWER_COLOR[kind as usize];
        self.ring(x, z, 0.2, 1.4, 0.08, c, 0.5, 0);
        self.burst(x, 0.3, z, 24, 3.0, c, 0.6, 0.06, 1);
        self.ev(EV_BUILD, kind as f32, x, z, 0.0, 0.0);
        (self.towers.len() - 1) as i32
    }

    pub fn upgrade(&mut self, ti: usize, branch: u8) -> bool {
        if ti >= self.towers.len() || self.state >= ST_OVER {
            return false;
        }
        let cost = self.upgrade_cost(ti);
        if cost < 0.0 || self.credits < cost {
            return false;
        }
        if self.towers[ti].level >= MAX_LEVEL {
            self.credits -= cost;
            let t = &mut self.towers[ti];
            t.oc += 1;
            t.invested += cost;
            t.flash = 1.0;
            let (x, z, kind, oc) = (t.x, t.z, t.kind, t.oc);
            let c = TOWER_COLOR[kind as usize];
            self.ring(x, z, 0.2, 2.5, 0.15, [1.0, 0.85, 0.3], 0.8, 0);
            self.burst(x, 0.8, z, 60, 5.0, c, 1.0, 0.07, 1);
            self.beam([x, 0.0, z], [x, 14.0, z], [1.0, 0.85, 0.3], 0.3, 0.7, 2);
            self.ev(EV_SHOCK, x, z, 0.6, 0.0, 0.0);
            self.ev(EV_UPGRADE, kind as f32, (6 + oc) as f32, x, z, self.towers[ti].branch as f32);
            return true;
        }
        let t = &mut self.towers[ti];
        if t.level == 3 {
            if branch != 1 && branch != 2 {
                return false;
            }
            t.branch = branch;
        }
        self.credits -= cost;
        t.level += 1;
        t.invested += cost;
        t.st = stats(t.kind, t.level, t.branch);
        t.flash = 1.0;
        let (x, z, kind, level) = (t.x, t.z, t.kind, t.level);
        self.buffs_dirty = true;
        let c = TOWER_COLOR[kind as usize];
        let big = level as f32 / 3.0;
        self.ring(x, z, 0.2, 1.5 + big, 0.12, c, 0.7, 0);
        self.burst(x, 0.6, z, 30 + 10 * level as u32, 4.0 + big, c, 0.9, 0.07, 1);
        self.beam([x, 0.0, z], [x, 14.0, z], c, 0.18 * big, 0.6, 2);
        if level == 6 {
            self.ev(EV_SHOCK, x, z, 1.0, 0.0, 0.0);
            self.ring(x, z, 0.3, 6.0, 0.2, [1.0, 1.0, 1.0], 1.0, 0);
        }
        self.ev(EV_UPGRADE, kind as f32, level as f32, x, z, self.towers[ti].branch as f32);
        true
    }

    pub fn sell(&mut self, ti: usize) {
        if ti >= self.towers.len() || self.state >= ST_OVER {
            return;
        }
        let v = self.sell_value(ti);
        let t = self.towers.remove(ti);
        self.credits += v;
        self.grid[(t.cz * W + t.cx) as usize] = 0;
        self.buffs_dirty = true;
        for p in self.projs.iter_mut() {
            if p.tower == ti as i32 {
                p.tower = -1;
            } else if p.tower > ti as i32 {
                p.tower -= 1;
            }
        }
        for a in self.areas.iter_mut() {
            if a.tower == ti as i32 {
                a.tower = -1;
            } else if a.tower > ti as i32 {
                a.tower -= 1;
            }
        }
        self.burst(t.x, 0.3, t.z, 30, 3.0, [1.0, 0.8, 0.2], 0.7, 0.06, 1);
        self.ev(EV_SELL, t.x, t.z, v, 0.0, 0.0);
    }

    // ------------------------------------------------------------ save
    /// Between-wave snapshot of a run (towers, economy, progress) as f32s.
    pub fn snapshot(&self) -> Vec<f32> {
        let mut v = vec![
            SNAP_VERSION, self.map as f32, self.wave as f32, self.credits, self.lives as f32, self.max_lives as f32,
            self.endless as i32 as f32, self.best_combo as f32, self.od_meter, self.orbital_cd, self.kills as f32,
            self.leaked as f32, self.earned, (self.rng.0 & 0xffff) as f32, (self.rng.0 >> 16) as f32,
            self.towers.len() as f32, self.time, self.syn[0] as f32, self.syn[1] as f32, self.syn[2] as f32,
        ];
        let towers_start = v.len();
        let _ = towers_start;
        for t in &self.towers {
            v.extend_from_slice(&[
                t.kind as f32, t.level as f32, t.branch as f32, t.cx as f32, t.cz as f32, t.kills as f32,
                t.dealt, t.invested, t.priority as f32, t.stars as f32, t.oc as f32,
            ]);
        }
        for a in self.aug.iter() {
            v.push(*a as f32);
        }
        v.push(self.streak as f32);
        v.push(self.best_streak as f32);
        v
    }

    /// Apply a snapshot to a freshly created game on the same map.
    pub fn restore(&mut self, s: &[f32]) -> bool {
        if s.len() < SNAP_HEAD || (s[0] != SNAP_VERSION && s[0] != 1.0 && s[0] != 2.0) || s[1] as usize != self.map {
            return false;
        }
        let n = s[15] as usize;
        if s.len() < SNAP_HEAD + n * SNAP_TOWER {
            return false;
        }
        self.wave = s[2] as u32;
        self.credits = s[3];
        self.lives = s[4] as i32;
        self.max_lives = s[5] as i32;
        self.endless = s[6] > 0.0;
        self.best_combo = s[7] as u32;
        self.od_meter = s[8];
        self.orbital_cd = s[9];
        self.kills = s[10] as u32;
        self.leaked = s[11] as u32;
        self.earned = s[12];
        self.rng = Rng(((s[13] as u32) | ((s[14] as u32) << 16)).max(1));
        self.time = s[16];
        self.syn = [s[17] as u32, s[18] as u32, s[19] as u32, 0];
        self.state = ST_BUILD;
        for k in 0..n {
            let o = SNAP_HEAD + k * SNAP_TOWER;
            let (kind, level, branch, cx, cz) = (s[o] as u8, s[o + 1] as u8, s[o + 2] as u8, s[o + 3] as i32, s[o + 4] as i32);
            if kind as usize >= TOWER_KINDS || self.cell(cx, cz) != 0 || level == 0 || level > MAX_LEVEL {
                continue;
            }
            self.grid[(cz * W + cx) as usize] = 3;
            self.towers.push(Tower {
                kind,
                level,
                branch,
                cx,
                cz,
                x: cx as f32 + 0.5,
                z: cz as f32 + 0.5,
                kills: s[o + 5] as u32,
                dealt: s[o + 6],
                invested: s[o + 7],
                priority: s[o + 8] as u8,
                stars: s[o + 9] as u32,
                oc: s[o + 10] as u32,
                aim: -1.5708,
                st: stats(kind, level, branch),
                ..Default::default()
            });
        }
        let ao = SNAP_HEAD + n * SNAP_TOWER;
        if s[0] >= 2.0 && s.len() >= ao + AUG_COUNT {
            for k in 0..AUG_COUNT {
                self.aug[k] = s[ao + k] as u32;
            }
            if s[0] >= 3.0 && s.len() >= ao + AUG_COUNT + 2 {
                self.streak = s[ao + AUG_COUNT] as u32;
                self.best_streak = s[ao + AUG_COUNT + 1] as u32;
            }
        }
        self.buffs_dirty = true;
        true
    }

    // ------------------------------------------------------------ waves
    pub fn wave_active(&self) -> bool {
        !self.spawns.is_empty() || self.alive > 0
    }

    pub fn next_wave(&mut self) -> bool {
        if self.state >= ST_OVER && !(self.state == ST_VICTORY && self.endless) {
            return false;
        }
        if self.state == ST_VICTORY {
            self.state = ST_BUILD;
        }
        if self.wave_active() {
            // calling early: bonus credits
            let bonus = (15.0 + 3.0 * self.wave as f32).round();
            self.credits += bonus;
            self.earned += bonus;
        }
        for t in self.towers.iter_mut() {
            t.fresh = false;
        }
        self.wave += 1;
        let w = self.wave;
        let list = crate::waves::gen_wave(w, self.paths.len() as u32, self.map as u32);
        let hpm = hp_mult(w) * MAPS[self.map].hp_mult * self.perks.hp;
        let t0 = self.time + 0.5;
        let mut boss = -1.0;
        for (t, kind, path) in list {
            if is_boss(kind) {
                boss = kind as f32;
            }
            self.spawns.push(Spawn { t: t0 + t, kind, path, hpm, wave: w });
        }
        self.state = ST_WAVE;
        self.wave_leaked = false;
        self.ev(EV_WAVE, w as f32, boss, 0.0, 0.0, 0.0);
        true
    }

    fn spawn_enemy(&mut self, kind: u8, path: u8, dist: f32, hpm: f32, wave: u32) {
        let d = ENEMIES[kind as usize];
        let path = (path as usize).min(self.paths.len() - 1) as u8;
        let lat = if is_boss(kind) { 0.0 } else { self.rng.r(-0.2, 0.2) };
        let mut armor = if d.armor > 0.0 { d.armor * (1.0 + wave as f32 * 0.04) } else { 0.0 };
        // elites: from wave 15 some machines roll a trait, more hp and triple pay
        let mut elite = 0u8;
        let mut hpm = hpm;
        let mut speed_m = 1.0;
        if wave >= 15 && !is_boss(kind) && kind != DRONE {
            let p = ((wave as f32 - 14.0) * 0.012).min(0.22);
            if self.rng.f() < p {
                elite = 1 + self.rng.i(4) as u8;
                hpm *= 2.2;
                match elite {
                    1 => speed_m = 1.4,
                    2 => armor += 8.0 + wave as f32 * 0.6,
                    _ => {}
                }
                self.elites += 1;
            }
        }
        let shield0 = if elite == 4 { d.hp * hpm * 0.5 } else { 0.0 };
        let e = Enemy {
            uid: self.next_uid,
            alive: true,
            kind,
            path,
            dist,
            hp: d.hp * hpm,
            max_hp: d.hp * hpm,
            shield: d.shield * hpm + shield0,
            max_shield: d.shield * hpm + shield0,
            armor,
            speed: d.speed * (1.0 + (wave as f32 * 0.004).min(0.25)) * self.mod_speed * speed_m,
            elite,
            reward: d.reward * if elite > 0 { 1.5 } else { 1.0 },
            lat,
            rot: self.rng.r(0.0, 6.28),
            wave,
            hpm,
            ability_t: 2.0,
            ..Default::default()
        };
        self.next_uid += 1;
        self.alive += 1;
        if is_boss(kind) {
            self.boss_alive += 1;
        }
        if let Some(s) = self.free_slots.pop() {
            self.enemies[s] = e;
            self.update_pos(s);
        } else {
            self.enemies.push(e);
            let s = self.enemies.len() - 1;
            self.update_pos(s);
        }
    }

    fn update_pos(&mut self, i: usize) {
        let e = &self.enemies[i];
        let (x, z, dx, dz) = self.paths[e.path as usize].sample(e.dist);
        let lat = e.lat;
        let e = &mut self.enemies[i];
        e.x = x - dz * lat;
        e.z = z + dx * lat;
    }

    // ------------------------------------------------------------ damage
    /// Deal damage to enemy `i`. Returns true when it died.
    pub fn hurt(&mut self, i: usize, dmg: f32, src: i32, shield_mult: f32, pierce_armor: bool) -> bool {
        let src_kind = if src >= 0 && (src as usize) < self.towers.len() { self.towers[src as usize].kind as i32 } else { -1 };
        let e = &mut self.enemies[i];
        if !e.alive || dmg <= 0.0 {
            return false;
        }
        // elemental synergies between tower types
        let mut syn = -1i32;
        let mut sm = 1.0;
        if (src_kind == RAIL as i32 || src_kind == MORTAR as i32) && e.slow >= 0.3 {
            syn = 0;
            sm = if e.stun_t > 0.0 { 2.0 } else { 1.5 };
        } else if src_kind == TESLA as i32 && e.slow > 0.0 {
            syn = 1;
            sm = 1.5;
        } else if src_kind == PULSE as i32 && e.stun_t > 0.0 {
            syn = 2;
            sm = 1.4;
        }
        if sm > 1.0 {
            sm = 1.0 + (sm - 1.0) * (1.0 + 0.5 * self.aug[AUG_CATALYST] as f32);
        }
        if src_kind >= 0 && self.aug[AUG_CRIT] > 0 && self.rng.f() < 0.05 * self.aug[AUG_CRIT] as f32 {
            sm *= 3.0;
            if syn < 0 {
                syn = 3;
            }
        }
        let e = &mut self.enemies[i];
        let dmg = dmg * sm;
        let mut show_syn = false;
        if syn >= 0 && e.syn_t <= 0.0 {
            e.syn_t = 0.9;
            show_syn = true;
        }
        let mut d = dmg * (1.0 + e.amp);
        if e.shield > 0.0 {
            let sd = d * shield_mult;
            if sd >= e.shield {
                d -= e.shield / shield_mult;
                e.shield = 0.0;
            } else {
                e.shield -= sd;
                d = 0.0;
            }
        }
        if d > 0.0 {
            if !pierce_armor && e.armor > 0.0 {
                d = (d - e.armor).max(d * 0.2);
            }
            e.hp -= d;
        }
        let total = dmg * (1.0 + e.amp);
        let (ex, ez) = (e.x, e.z);
        e.hit = 1.0;
        e.reveal_t = e.reveal_t.max(0.4);
        let big = src < 0 || (src as usize) < self.towers.len() && {
            let k = self.towers[src as usize].kind;
            k == RAIL || (k == MORTAR && self.towers[src as usize].level >= 4) || (k == AMP && self.towers[src as usize].level >= 4)
        };
        if big && total >= 40.0 {
            let style = if src < 0 { 2.0 } else { self.towers[src as usize].kind as f32 };
            self.ev(EV_DMG, ex, ez, total, style, 0.0);
        }
        if syn >= 0 {
            self.syn[syn as usize] += 1;
            if show_syn {
                let c = [[0.6, 1.0, 1.0], [0.7, 0.6, 1.0], [0.4, 1.0, 1.0], [1.0, 0.85, 0.3]][syn as usize];
                self.burst(ex, 0.5, ez, 14, 3.5, c, 0.5, 0.06, if syn == 0 { 3 } else { 1 });
                self.ev(EV_SYNERGY, ex, ez, syn as f32, 0.0, 0.0);
            }
        }
        if src >= 0 && (src as usize) < self.towers.len() {
            self.towers[src as usize].dealt += dmg;
        }
        if self.enemies[i].hp <= 0.0 {
            self.kill(i, src);
            return true;
        }
        false
    }

    fn kill(&mut self, i: usize, src: i32) {
        let e = self.enemies[i].clone();
        self.enemies[i].alive = false;
        if e.uid == self.mark_uid {
            self.mark_uid = 0;
        }
        self.free_slots.push(i);
        self.alive -= 1;
        self.kills += 1;
        if is_boss(e.kind) {
            self.boss_alive = self.boss_alive.saturating_sub(1);
        }
        // combo
        self.combo = if self.combo_t > 0.0 { self.combo + 1 } else { 1 };
        self.combo_t = 1.6;
        if self.combo > self.best_combo {
            self.best_combo = self.combo;
        }
        let cm = 1.0 + (self.combo.min(200) as f32) / 400.0;
        let reward = (e.reward * cm * (1.0 + e.wave as f32 * 0.005) * self.mod_reward * (1.0 + 0.1 * self.aug[AUG_BOUNTY] as f32)).round();
        self.credits += reward;
        self.earned += reward;
        if self.od_t <= 0.0 {
            self.od_meter = (self.od_meter + (e.reward * 0.8 + 2.0) * self.perks.od_charge * (1.0 + 0.4 * self.aug[AUG_OD] as f32)).min(OD_MAX);
        }
        if matches!(self.combo, 10 | 25 | 50 | 100 | 200 | 350 | 500 | 750 | 1000) || (self.combo > 1000 && self.combo % 500 == 0) {
            self.ev(EV_COMBO, self.combo as f32, 0.0, 0.0, 0.0, 0.0);
        }
        if src >= 0 && (src as usize) < self.towers.len() {
            let t = &mut self.towers[src as usize];
            t.kills += 1;
            let k = t.kills * (1 + self.aug[AUG_VETERAN]);
            let stars = match k {
                0..=39 => 0,
                40..=199 => 1,
                200..=799 => 2,
                _ => 3,
            };
            if stars > t.stars {
                t.stars = stars;
                let (x, z) = (t.x, t.z);
                self.ev(EV_LEVELUP, src as f32, stars as f32, x, z, 0.0);
                self.ring(x, z, 0.2, 1.2, 0.06, [1.0, 0.85, 0.3], 0.6, 0);
            }
        }
        let d = ENEMIES[e.kind as usize];
        let col = enemy_color(e.kind);
        let y = 0.35 + d.size * 0.5;
        let n = if is_boss(e.kind) { 160 } else { 10 + (d.size * 30.0) as u32 };
        self.burst(e.x, y, e.z, n, 2.5 + d.size * 4.0, col, 0.8, 0.05 + d.size * 0.08, 1);
        self.burst(e.x, y, e.z, n / 3, 1.5, [1.0, 1.0, 1.0], 0.35, 0.05, 0);
        self.burst(e.x, y, e.z, n / 3, 1.2, col, 1.2, d.size * 0.3, 3);
        self.ring(e.x, e.z, 0.1, d.size * 2.5, 0.06, col, 0.35, 0);
        self.ev(EV_KILL, e.kind as f32, e.x, e.z, self.combo as f32, reward);
        if is_boss(e.kind) {
            self.ev(EV_BOSSDEAD, e.x, e.z, e.kind as f32, 0.0, 0.0);
            self.ev(EV_SHOCK, e.x, e.z, 2.0, 0.0, 0.0);
            self.ring(e.x, e.z, 0.2, 7.0, 0.3, [1.0, 1.0, 1.0], 1.2, 0);
            self.ring(e.x, e.z, 0.2, 4.0, 0.2, col, 0.9, 1);
        }
        if e.kind == SPLITTER {
            for k in 0..3 {
                let dd = (e.dist - 0.15 * k as f32).max(0.0);
                self.pending.push((DRONE, e.path, dd, e.hpm * 0.6, e.wave));
            }
        }
    }

    // ------------------------------------------------------------ targeting
    fn visible(&self, e: &Enemy) -> bool {
        e.alive && (e.kind != PHANTOM || e.reveal_t > 0.0)
    }

    fn remaining(&self, e: &Enemy) -> f32 {
        self.paths[e.path as usize].total - e.dist
    }

    fn score(&self, e: &Enemy, prio: u8, x: f32, z: f32) -> f32 {
        match prio {
            0 => -self.remaining(e),
            1 => self.remaining(e),
            2 => e.hp + e.shield,
            _ => -dist2(x, z, e.x, e.z),
        }
    }

    fn find_targets(&self, x: f32, z: f32, range: f32, prio: u8, n: usize, out: &mut Vec<usize>) {
        out.clear();
        let r2 = range * range;
        let mut best: Vec<(f32, usize)> = Vec::new();
        for (i, e) in self.enemies.iter().enumerate() {
            if !self.visible(e) || dist2(x, z, e.x, e.z) > r2 {
                continue;
            }
            let s = self.score(e, prio, x, z);
            if best.len() < n {
                best.push((s, i));
                best.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap());
            } else if s > best[n - 1].0 {
                best[n - 1] = (s, i);
                best.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap());
            }
        }
        out.extend(best.iter().map(|b| b.1));
        if let Some(m) = self.marked() {
            let e = &self.enemies[m];
            if self.visible(e) && dist2(x, z, e.x, e.z) <= r2 {
                out.retain(|&i| i != m);
                out.insert(0, m);
                out.truncate(n.max(1));
            }
        }
    }

    fn nearest_excluding(&self, x: f32, z: f32, range: f32, exclude: &[usize]) -> Option<usize> {
        let mut best = None;
        let mut bd = range * range;
        for (i, e) in self.enemies.iter().enumerate() {
            if !e.alive || exclude.contains(&i) {
                continue;
            }
            let d = dist2(x, z, e.x, e.z);
            if d < bd {
                bd = d;
                best = Some(i);
            }
        }
        best
    }

    fn enemies_in(&self, x: f32, z: f32, r: f32, out: &mut Vec<usize>) {
        out.clear();
        for (i, e) in self.enemies.iter().enumerate() {
            if !e.alive {
                continue;
            }
            let rr = r + ENEMIES[e.kind as usize].size * 0.5;
            if dist2(x, z, e.x, e.z) <= rr * rr {
                out.push(i);
            }
        }
    }

    // ------------------------------------------------------------ buffs
    fn compute_buffs(&mut self) {
        let n = self.towers.len();
        for i in 0..n {
            let (mut br, mut bd, mut bg) = (0.0f32, 0.0f32, 0.0f32);
            let (x, z, kind, cx, cz) = {
                let t = &self.towers[i];
                (t.x, t.z, t.kind, t.cx, t.cz)
            };
            let mut kinds = [false; TOWER_KINDS];
            for j in 0..n {
                if i == j {
                    continue;
                }
                let o = &self.towers[j];
                if (o.cx - cx).abs() <= 1 && (o.cz - cz).abs() <= 1 && o.kind != kind {
                    kinds[o.kind as usize] = true;
                }
                if o.kind == AMP && kind != AMP {
                    let r = o.st.range * (1.0 + 0.2 * self.aug[AUG_AMP_RANGE] as f32) + 0.01;
                    if dist2(x, z, o.x, o.z) <= r * r {
                        let m = if o.st.special > 0.0 && o.branch == 2 { 1.0 } else { 0.0 };
                        br = br.max(o.st.buff_rate * (1.0 + m * 0.0));
                        bd = bd.max(o.st.buff_dmg);
                        bg = bg.max(o.st.buff_range);
                    }
                }
            }
            let t = &mut self.towers[i];
            t.buff_rate = br;
            t.buff_dmg = bd;
            t.buff_range = bg;
            t.reso = kinds.iter().filter(|&&k| k).count() as u32;
        }
    }

    pub fn dmg_mult(&self, ti: usize) -> f32 {
        let t = &self.towers[ti];
        let od = if self.od_t > 0.0 { 1.5 } else { 1.0 };
        let ka = if (t.kind as usize) < 4 { 1.0 + 0.25 * self.aug[AUG_KIND_DMG[t.kind as usize]] as f32 } else { 1.0 };
        let ult = if t.ult_t > 0.0 { 1.5 } else { 1.0 };
        (1.0 + t.buff_dmg) * (1.0 + 0.06 * t.reso as f32) * (1.0 + 0.1 * t.stars as f32) * od * (1.0 + 0.3 * t.oc as f32) * ka * ult
    }
    pub fn rate_mult(&self, ti: usize) -> f32 {
        let t = &self.towers[ti];
        let od = if self.od_t > 0.0 { 2.0 } else { 1.0 };
        let ult = if t.ult_t > 0.0 { 2.5 } else { 1.0 };
        (1.0 + t.buff_rate) * od * (1.0 + t.ramp) * (1.0 + 0.05 * t.oc as f32) * (1.0 + 0.08 * self.aug[AUG_RATE] as f32) * ult
    }
    pub fn range_of(&self, ti: usize) -> f32 {
        let t = &self.towers[ti];
        let mut m = 1.0 + 0.06 * self.aug[AUG_RANGE] as f32;
        if t.kind == CRYO {
            m += 0.2 * self.aug[AUG_CRYO_RANGE] as f32;
        }
        t.st.range * m + t.buff_range
    }

    // ------------------------------------------------------------ abilities
    /// OVERCHARGE: a max-level tower fires ×2.5 faster for ×1.5 damage for ULT_TIME.
    pub fn ultimate(&mut self, ti: usize) -> bool {
        if ti >= self.towers.len() || self.state >= ST_OVER {
            return false;
        }
        let t = &self.towers[ti];
        if t.level < MAX_LEVEL || t.ult_t > 0.0 || t.ult_cd > 0.0 {
            return false;
        }
        let (x, z, k) = (t.x, t.z, t.kind);
        let t = &mut self.towers[ti];
        t.ult_t = ULT_TIME;
        t.ult_cd = ULT_CD;
        let c = TOWER_COLOR[k as usize];
        self.ring(x, z, 0.2, 3.0, 0.4, c, 0.8, 0);
        self.ring(x, z, 0.2, 1.6, 1.2, [1.0, 1.0, 1.0], 0.5, 0);
        self.burst(x, 1.0, z, 60, 5.0, c, 0.9, 0.08, 1);
        self.ev(EV_ULT, ti as f32, x, z, k as f32, 0.0);
        true
    }

    pub fn overdrive(&mut self) -> bool {
        if self.od_meter < OD_MAX || self.od_t > 0.0 || self.state >= ST_OVER {
            return false;
        }
        self.od_meter = 0.0;
        self.od_t = self.od_time();
        for i in 0..self.towers.len() {
            let (x, z, k) = (self.towers[i].x, self.towers[i].z, self.towers[i].kind);
            self.beam([x, 0.0, z], [x, 16.0, z], TOWER_COLOR[k as usize], 0.25, 0.8, 2);
        }
        self.ev(EV_OVERDRIVE, 0.0, 0.0, 0.0, 0.0, 0.0);
        self.ev(EV_SHOCK, 4.5, 7.0, 1.5, 0.0, 0.0);
        true
    }

    pub fn orbital(&mut self, x: f32, z: f32) -> bool {
        if self.orbital_cd > 0.0 || self.state >= ST_OVER {
            return false;
        }
        self.orbital_cd = self.orbital_cd_max();
        let dmg = (300.0 + 80.0 * self.wave as f32 + 2.0 * (self.wave * self.wave) as f32) * (1.0 + 0.5 * self.aug[AUG_ORBITAL] as f32);
        let mut hits = Vec::new();
        self.enemies_in(x, z, 1.7, &mut hits);
        for &i in &hits {
            self.enemies[i].stun_t = self.enemies[i].stun_t.max(1.2);
            self.enemies[i].reveal_t = 3.0;
            self.hurt(i, dmg, -1, 1.5, true);
        }
        let c = [1.0, 0.25, 0.9];
        self.beam([x, 0.0, z], [x, 30.0, z], [3.0, 1.2, 3.0], 1.1, 0.9, 2);
        self.beam([x, 0.0, z], [x, 30.0, z], [1.0, 1.0, 1.0], 0.35, 0.7, 2);
        self.ring(x, z, 0.2, 3.5, 0.25, c, 0.8, 0);
        self.ring(x, z, 0.1, 1.8, 0.0, c, 0.6, 1);
        self.burst(x, 0.3, z, 140, 7.0, c, 1.0, 0.08, 1);
        self.burst(x, 0.3, z, 60, 2.0, [1.0, 0.6, 1.0], 1.6, 0.2, 2);
        self.ev(EV_ORBITAL, x, z, 0.0, 0.0, 0.0);
        self.ev(EV_SHOCK, x, z, 1.6, 0.0, 0.0);
        true
    }

    /// Called on each musical beat (from the audio clock).
    pub fn beat(&mut self) {
        self.beat_n += 1;
        if self.state >= ST_OVER {
            return;
        }
        let bar = self.beat_n % 4 == 0;
        let mut hits = Vec::new();
        for ti in 0..self.towers.len() {
            if self.towers[ti].kind != AMP {
                continue;
            }
            let (x, z, st, br) = {
                let t = &self.towers[ti];
                (t.x, t.z, t.st, t.branch)
            };
            let dm = self.dmg_mult(ti);
            let c = TOWER_COLOR[AMP as usize];
            self.towers[ti].flash = 1.0;
            let wall = st.special > 0.0 && br == 1 && bar;
            let r = if wall { 4.2 } else { st.range * (1.0 + 0.2 * self.aug[AUG_AMP_RANGE] as f32 + 0.06 * self.aug[AUG_RANGE] as f32) };
            let dmg = if wall { st.dmg * 3.5 } else { st.dmg } * dm;
            self.enemies_in(x, z, r, &mut hits);
            for &i in &hits {
                if st.knock > 0.0 && !is_boss(self.enemies[i].kind) {
                    let k = if wall { st.knock * 2.0 } else { st.knock };
                    // diminishing returns so a wall of amps can't pin a wave forever
                    let e = &mut self.enemies[i];
                    let f = 0.8f32.powf(e.knocks);
                    e.knocks += 1.0;
                    e.dist = (e.dist - k * f).max(0.0);
                }
                if wall {
                    self.enemies[i].stun_t = self.enemies[i].stun_t.max(0.6);
                }
                self.hurt(i, dmg, ti as i32, 1.0, false);
            }
            if wall {
                self.ring(x, z, 0.3, r, 0.35, [1.0, 0.5, 1.0], 0.7, 0);
                self.ring(x, z, 0.2, r, 0.0, c, 0.4, 1);
                self.burst(x, 0.4, z, 50, 6.0, c, 0.8, 0.07, 1);
                self.ev(EV_DROP, x, z, 0.0, 0.0, 0.0);
                self.ev(EV_SHOCK, x, z, 1.2, 0.0, 0.0);
            } else {
                self.ring(x, z, 0.3, r, 0.1 + 0.03 * st.knock * 10.0, c, 0.45, 0);
                if !hits.is_empty() {
                    self.ev(EV_PULSE, x, z, st.level_hint(), 0.0, 0.0);
                }
            }
        }
    }

    // ------------------------------------------------------------ main tick
    pub fn tick(&mut self, dt: f32) {
        if self.state == ST_OVER {
            self.update_fx(dt);
            return;
        }
        self.time += dt;
        self.tick_n += 1;
        // spawns
        let mut i = 0;
        while i < self.spawns.len() {
            if self.spawns[i].t <= self.time {
                let s = self.spawns.swap_remove(i);
                self.spawn_enemy(s.kind, s.path, 0.0, s.hpm, s.wave);
                if is_boss(s.kind) {
                    let (x, z) = (self.paths[s.path as usize].pts[1][0], 0.0);
                    self.ev(EV_SHOCK, x, z, 1.0, 0.0, 0.0);
                }
            } else {
                i += 1;
            }
        }
        if self.buffs_dirty || self.tick_n % 20 == 0 {
            self.compute_buffs();
            self.buffs_dirty = false;
        }
        self.update_enemies(dt);
        self.update_towers(dt);
        self.update_projs(dt);
        self.update_areas(dt);
        let pend: Vec<_> = self.pending.drain(..).collect();
        for (k, p, d, h, w) in pend {
            self.spawn_enemy(k, p, d, h, w);
        }
        if self.combo_t > 0.0 {
            self.combo_t -= dt;
            if self.combo_t <= 0.0 {
                self.combo = 0;
            }
        }
        if self.od_t > 0.0 {
            self.od_t -= dt;
        }
        if self.orbital_cd > 0.0 {
            self.orbital_cd = (self.orbital_cd - dt).max(0.0);
        }
        if self.state == ST_WAVE && !self.wave_active() {
            let w = self.wave;
            let bonus = (30.0 + 6.0 * w as f32).round();
            let ia = self.aug[AUG_INTEREST] as f32;
            let interest = (self.credits * (0.03 + self.perks.interest + 0.02 * ia).max(0.0)).min((150.0 + 15.0 * w as f32) * (1.0 + 0.5 * ia)).floor();
            let mut income = 0.0;
            for t in &self.towers {
                income += t.st.income;
            }
            if self.wave_leaked {
                self.streak = 0;
            } else {
                self.streak += 1;
                self.best_streak = self.best_streak.max(self.streak);
            }
            let perfect = if self.wave_leaked { 0.0 } else { (bonus * 0.06 * self.streak.min(10) as f32).round() };
            let got = bonus + perfect + interest + income;
            self.credits += got;
            self.earned += got;
            self.state = ST_BUILD;
            self.ev(EV_CLEAR, w as f32, bonus + perfect, interest, income, if self.wave_leaked { 0.0 } else { self.streak as f32 });
            if w >= WIN_WAVE && !self.endless {
                self.state = ST_VICTORY;
                self.endless = true;
                self.ev(EV_VICTORY, 0.0, 0.0, 0.0, 0.0, 0.0);
            }
        }
        // danger: how close the nearest enemy is to the core (0..1)
        let mut dg = 0.0f32;
        for e in &self.enemies {
            if e.alive {
                let p = &self.paths[e.path as usize];
                dg = dg.max(e.dist / p.total);
            }
        }
        self.danger = dg;
        self.update_fx(dt);
    }

    fn update_enemies(&mut self, dt: f32) {
        self.heal_t -= dt;
        let do_heal = self.heal_t <= 0.0;
        if do_heal {
            self.heal_t = 1.0;
        }
        let mut heals: Vec<(f32, f32)> = Vec::new();
        let mut boss_spawns: Vec<(u8, u8, f32, f32, u32, u32)> = Vec::new();
        let mut enrages: Vec<(f32, f32, u8)> = Vec::new();
        for i in 0..self.enemies.len() {
            if !self.enemies[i].alive {
                continue;
            }
            let total = self.paths[self.enemies[i].path as usize].total;
            let e = &mut self.enemies[i];
            let d = ENEMIES[e.kind as usize];
            e.hit = (e.hit - dt * 6.0).max(0.0);
            e.syn_t -= dt;
            if e.elite == 3 && e.hp < e.max_hp {
                e.hp = (e.hp + e.max_hp * 0.025 * dt).min(e.max_hp);
            }
            e.reveal_t -= dt;
            if e.slow_t > 0.0 {
                e.slow_t -= dt;
                if e.slow_t <= 0.0 {
                    e.slow = 0.0;
                }
            }
            if e.amp_t > 0.0 {
                e.amp_t -= dt;
                if e.amp_t <= 0.0 {
                    e.amp = 0.0;
                }
            }
            let boss = is_boss(e.kind);
            if boss && !e.enraged && e.hp < e.max_hp * 0.5 {
                e.enraged = true;
                e.ability_t = 0.0;
                enrages.push((e.x, e.z, e.kind));
            }
            let mut v = e.speed * (1.0 - e.slow * if boss { 0.5 } else { 1.0 }) * if e.enraged { 1.15 } else { 1.0 };
            if e.stun_t > 0.0 {
                e.stun_t -= dt * if boss { 2.5 } else { 1.0 };
                v = 0.0;
            }
            if e.max_shield > 0.0 && e.shield < e.max_shield {
                e.shield = (e.shield + e.max_shield * if boss { 0.015 } else { 0.05 } * dt).min(e.max_shield);
            }
            e.dist += v * dt;
            e.rot += dt * (0.8 + d.speed * 1.5);
            if e.kind == HEALER && do_heal {
                heals.push((e.x, e.z));
            }
            if boss {
                e.ability_t -= dt;
                if e.ability_t <= 0.0 {
                    let (k, n, per) = match e.kind {
                        JUGGERNAUT => (DRONE, 2, 3.5),
                        TITAN => (SHIELD, 2, 4.0),
                        _ => (PHANTOM, 4, 3.0),
                    };
                    e.ability_t = per * if e.enraged { 0.7 } else { 1.0 };
                    boss_spawns.push((k, e.path, e.dist, e.hpm, e.wave, n));
                }
            }
            if e.dist >= total {
                // leak
                let lost = d.lives;
                e.alive = false;
                self.free_slots.push(i);
                self.alive -= 1;
                if boss {
                    self.boss_alive = self.boss_alive.saturating_sub(1);
                }
                self.leaked += 1;
                self.wave_leaked = true;
                self.lives -= lost;
                let (x, z) = (e.x, e.z);
                self.ring(x, z, 0.2, 2.5, 0.2, [1.0, 0.1, 0.2], 0.6, 0);
                self.burst(x, 0.4, z, 40, 4.0, [1.0, 0.15, 0.2], 0.7, 0.08, 1);
                self.ev(EV_LEAK, lost as f32, self.lives.max(0) as f32, x, z, 0.0);
                self.ev(EV_SHOCK, x, z, 0.8, 0.0, 0.0);
                if self.lives <= 0 {
                    self.lives = 0;
                    self.state = ST_OVER;
                    self.ev(EV_GAMEOVER, 0.0, 0.0, 0.0, 0.0, 0.0);
                    let core = *self.paths[0].pts.last().unwrap();
                    self.burst(core[0], 0.5, core[1], 300, 9.0, [1.0, 0.2, 0.4], 2.0, 0.1, 1);
                    self.ring(core[0], core[1], 0.2, 12.0, 0.5, [1.0, 0.2, 0.4], 2.0, 0);
                    self.ev(EV_SHOCK, core[0], core[1], 3.0, 0.0, 0.0);
                }
                continue;
            }
            self.update_pos(i);
        }
        for (x, z, k) in enrages {
            self.ring(x, z, 0.3, 6.0, 0.3, [1.0, 0.1, 0.25], 1.2, 0);
            self.ring(x, z, 0.3, 3.5, 0.6, [1.0, 0.5, 0.1], 0.8, 0);
            self.burst(x, 0.8, z, 120, 7.0, [1.0, 0.15, 0.3], 1.2, 0.1, 1);
            self.ev(EV_ENRAGE, x, z, k as f32, 0.0, 0.0);
            self.ev(EV_SHOCK, x, z, 1.0, 0.0, 0.0);
        }
        for (k, p, d, h, w, n) in boss_spawns {
            for j in 0..n {
                self.pending.push((k, p, (d + 0.2 * j as f32).max(0.0), h * 0.8, w));
            }
        }
        for (hx, hz) in heals {
            let mut hit = Vec::new();
            self.enemies_in(hx, hz, 1.4, &mut hit);
            for &j in &hit {
                let e = &mut self.enemies[j];
                if is_boss(e.kind) {
                    continue;
                }
                e.hp = (e.hp + e.max_hp * 0.12).min(e.max_hp);
            }
            self.ring(hx, hz, 0.2, 1.4, 0.05, [0.3, 1.0, 0.4], 0.5, 0);
        }
    }

    fn update_towers(&mut self, dt: f32) {
        let mut tg: Vec<usize> = Vec::new();
        let mut tmp: Vec<usize> = Vec::new();
        for ti in 0..self.towers.len() {
            let (kind, x, z, st, prio, branch, level) = {
                let t = &mut self.towers[ti];
                t.flash = (t.flash - dt * 5.0).max(0.0);
                if t.ult_t > 0.0 {
                    t.ult_t -= dt;
                } else if t.ult_cd > 0.0 {
                    t.ult_cd = (t.ult_cd - dt).max(0.0);
                }
                (t.kind, t.x, t.z, t.st, t.priority, t.branch, t.level)
            };
            let range = self.range_of(ti);
            let col = TOWER_COLOR[kind as usize];
            // reveal phantoms
            if kind == CRYO || kind == AMP {
                let r2 = range * range;
                for e in self.enemies.iter_mut() {
                    if e.alive && e.kind == PHANTOM && dist2(x, z, e.x, e.z) <= r2 {
                        e.reveal_t = e.reveal_t.max(0.3);
                    }
                }
            }
            match kind {
                PULSE => {
                    let n = st.bolts.max(1) as usize;
                    self.find_targets(x, z, range, prio, n, &mut tg);
                    if tg.is_empty() {
                        self.towers[ti].ramp = (self.towers[ti].ramp - dt * 0.8).max(0.0);
                        self.towers[ti].cd = (self.towers[ti].cd - dt * st.rate).max(0.0);
                        continue;
                    }
                    if st.special > 0.0 && branch == 2 {
                        let t = &mut self.towers[ti];
                        t.ramp = (t.ramp + dt * 0.35).min(st.special);
                    }
                    let rate = st.rate * self.rate_mult(ti);
                    let dm = self.dmg_mult(ti);
                    let e0 = &self.enemies[tg[0]];
                    let aim = (e0.z - z).atan2(e0.x - x);
                    self.towers[ti].aim = aim;
                    self.towers[ti].cd -= dt * rate;
                    let mut shots = 0;
                    while self.towers[ti].cd <= 0.0 && shots < 8 {
                        self.towers[ti].cd += 1.0;
                        shots += 1;
                        self.towers[ti].flash = 1.0;
                        for (k, &ei) in tg.iter().enumerate() {
                            let e = &self.enemies[ei];
                            let (ex, ez) = (e.x, e.z);
                            let a = (ez - z).atan2(ex - x) + (k as f32 * 0.3);
                            let sx = x + a.cos() * 0.3;
                            let sz = z + a.sin() * 0.3;
                            let jitter = if branch == 2 { self.rng.r(-0.08, 0.08) } else { 0.0 };
                            let c = if branch == 1 && level >= 4 {
                                hue_shift(k as f32 * 0.17 + self.time * 0.3)
                            } else {
                                col
                            };
                            self.projs.push(Proj {
                                kind: 0,
                                p: [sx + jitter, 0.75, sz - jitter],
                                v: [a.cos() * 16.0, 0.0, a.sin() * 16.0],
                                slot: ei,
                                tuid: e.uid,
                                dmg: st.dmg * dm,
                                tower: ti as i32,
                                ttl: 1.2,
                                pierce: st.pierce,
                                c,
                                flag: st.special * if branch == 1 { 1.0 } else { 0.0 },
                                ..Default::default()
                            });
                        }
                    }
                    if shots > 0 {
                        self.ev(EV_SHOOT, kind as f32, x, z, level as f32, branch as f32);
                    }
                }
                RAIL => {
                    let rate = st.rate * self.rate_mult(ti);
                    self.towers[ti].cd -= dt * rate;
                    if self.towers[ti].cd > 0.0 {
                        continue;
                    }
                    let dm = self.dmg_mult(ti);
                    if st.global {
                        self.find_targets(x, z, 99.0, 2, st.bolts.max(1) as usize, &mut tg);
                        if tg.is_empty() {
                            self.towers[ti].cd = 0.0;
                            continue;
                        }
                        self.towers[ti].cd = 1.0;
                        self.towers[ti].flash = 1.0;
                        let targets = tg.clone();
                        for &ei in &targets {
                            let (ex, ez) = (self.enemies[ei].x, self.enemies[ei].z);
                            self.towers[ti].aim = (ez - z).atan2(ex - x);
                            self.enemies_in(ex, ez, st.splash, &mut tmp);
                            let hits = tmp.clone();
                            for &j in &hits {
                                let f = if j == ei { 1.0 } else { 0.5 };
                                self.hurt(j, st.dmg * dm * f, ti as i32, 1.0, true);
                            }
                            self.beam([ex, 0.0, ez], [ex, 25.0, ez], [2.5, 0.4, 1.4], 0.35, 0.5, 2);
                            self.beam([ex, 0.0, ez], [ex, 25.0, ez], [1.0, 1.0, 1.0], 0.1, 0.35, 2);
                            self.beam([x, 1.2, z], [x, 25.0, z], col, 0.08, 0.3, 2);
                            self.ring(ex, ez, 0.1, st.splash * 1.6, 0.12, col, 0.5, 0);
                            self.burst(ex, 0.2, ez, 40, 5.0, col, 0.7, 0.06, 1);
                            self.ev(EV_EXPLODE, ex, ez, st.splash, 1.0, 0.0);
                        }
                        self.ev(EV_SHOOT, kind as f32, x, z, level as f32, branch as f32);
                        if level == 6 {
                            self.ev(EV_SHOCK, x, z, 0.5, 0.0, 0.0);
                        }
                        continue;
                    }
                    self.find_targets(x, z, range, prio, 1, &mut tg);
                    if tg.is_empty() {
                        self.towers[ti].cd = 0.0;
                        continue;
                    }
                    self.towers[ti].cd = 1.0;
                    self.towers[ti].flash = 1.0;
                    let (ex, ez) = (self.enemies[tg[0]].x, self.enemies[tg[0]].z);
                    let mut dx = ex - x;
                    let mut dz = ez - z;
                    let l = (dx * dx + dz * dz).sqrt().max(0.01);
                    dx /= l;
                    dz /= l;
                    self.towers[ti].aim = dz.atan2(dx);
                    let len = if st.pierce > 100 { 30.0 } else { range + 0.5 };
                    // hits along the line
                    let mut line: Vec<(f32, usize)> = Vec::new();
                    for (j, e) in self.enemies.iter().enumerate() {
                        if !e.alive {
                            continue;
                        }
                        let px = e.x - x;
                        let pz = e.z - z;
                        let along = px * dx + pz * dz;
                        if along < 0.0 || along > len {
                            continue;
                        }
                        let perp = (px * dz - pz * dx).abs();
                        if perp < 0.3 + ENEMIES[e.kind as usize].size * 0.5 {
                            line.push((along, j));
                        }
                    }
                    line.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap());
                    let mut endl = len;
                    let mut dmgv = st.dmg * dm;
                    for (k, &(al, j)) in line.iter().enumerate() {
                        if k as u32 >= st.pierce {
                            endl = al;
                            break;
                        }
                        if st.amp > 0.0 {
                            self.enemies[j].amp = self.enemies[j].amp.max(st.amp);
                            self.enemies[j].amp_t = 3.0;
                        }
                        let (hx, hz) = (self.enemies[j].x, self.enemies[j].z);
                        self.burst(hx, 0.4, hz, 8, 3.0, col, 0.4, 0.05, 1);
                        self.hurt(j, dmgv, ti as i32, 1.0, true);
                        if st.pierce < 100 {
                            dmgv *= 0.85;
                        }
                    }
                    let a = [x + dx * 0.4, 0.8, z + dz * 0.4];
                    let b = [x + dx * endl, 0.4, z + dz * endl];
                    let w = if st.pierce > 100 { 0.16 } else { 0.1 };
                    self.beam(a, b, [col[0] * 2.0, col[1] * 2.0, col[2] * 2.0], w, 0.35, 0);
                    self.beam(a, b, [1.5, 1.5, 1.5], w * 0.3, 0.2, 0);
                    // smoke trail
                    for s in 0..12 {
                        let f = s as f32 / 12.0 * endl;
                        let p = [x + dx * f, 0.6, z + dz * f];
                        self.part(p, [0.0, 0.3, 0.0], 0.8, 0.08, [col[0] * 0.4, col[1] * 0.4, col[2] * 0.4], 1.0, -0.2, 2);
                    }
                    if st.special > 0.0 {
                        self.areas.push(Area { kind: 1, x: ex, z: ez, r: 1.3, dps: st.dmg * dm * 0.4, life: 3.0, max: 3.0, tower: ti as i32 });
                        self.ev(EV_SHOCK, ex, ez, 0.7, 0.0, 0.0);
                    }
                    self.ev(EV_SHOOT, kind as f32, x, z, level as f32, branch as f32);
                }
                TESLA => {
                    let rate = st.rate * self.rate_mult(ti);
                    let dm = self.dmg_mult(ti);
                    // EMP blackout
                    if branch == 2 && st.special > 0.0 {
                        self.towers[ti].timer += dt;
                        if self.towers[ti].timer >= st.special {
                            self.enemies_in(x, z, 3.4, &mut tmp);
                            if !tmp.is_empty() {
                                self.towers[ti].timer = 0.0;
                                let hits = tmp.clone();
                                for &j in &hits {
                                    self.enemies[j].stun_t = self.enemies[j].stun_t.max(1.8);
                                    self.enemies[j].shield = 0.0;
                                    self.hurt(j, 900.0 * dm, ti as i32, 3.0, true);
                                }
                                self.ring(x, z, 0.3, 3.4, 0.3, [0.6, 0.7, 1.0], 0.8, 0);
                                self.ring(x, z, 0.2, 3.4, 0.0, [0.4, 0.4, 1.0], 0.4, 1);
                                self.burst(x, 1.0, z, 80, 6.0, [0.6, 0.7, 1.0], 0.8, 0.06, 1);
                                self.ev(EV_BLACKOUT, x, z, 0.0, 0.0, 0.0);
                                self.ev(EV_SHOCK, x, z, 1.0, 0.0, 0.0);
                            }
                        }
                    }
                    // STORM network
                    if branch == 1 && st.special > 0.0 {
                        self.towers[ti].timer2 += dt;
                        if self.towers[ti].timer2 >= 0.45 {
                            self.towers[ti].timer2 = 0.0;
                            for tj in 0..self.towers.len() {
                                if tj == ti || self.towers[tj].kind != TESLA {
                                    continue;
                                }
                                let o = &self.towers[tj];
                                if o.branch == 1 && o.level == 6 && tj < ti {
                                    continue;
                                }
                                let (ox, oz) = (o.x, o.z);
                                if dist2(x, z, ox, oz) > 4.5 * 4.5 {
                                    continue;
                                }
                                self.beam([x, 1.5, z], [ox, 1.3, oz], [1.6, 1.4, 3.0], 0.07, 0.3, 1);
                                // damage along the arc
                                let (dx, dz) = (ox - x, oz - z);
                                let l2 = dx * dx + dz * dz;
                                for j in 0..self.enemies.len() {
                                    let e = &self.enemies[j];
                                    if !e.alive {
                                        continue;
                                    }
                                    let t = (((e.x - x) * dx + (e.z - z) * dz) / l2).clamp(0.0, 1.0);
                                    let px = x + dx * t;
                                    let pz = z + dz * t;
                                    if dist2(px, pz, e.x, e.z) < 0.35 * 0.35 {
                                        self.hurt(j, st.dmg * dm * 0.6, ti as i32, 2.0, false);
                                    }
                                }
                            }
                        }
                    }
                    self.towers[ti].cd -= dt * rate;
                    if self.towers[ti].cd > 0.0 {
                        continue;
                    }
                    self.find_targets(x, z, range, prio, 1, &mut tg);
                    if tg.is_empty() {
                        self.towers[ti].cd = 0.0;
                        continue;
                    }
                    self.towers[ti].cd = 1.0;
                    self.towers[ti].flash = 1.0;
                    let jump = if branch == 1 && level == 6 { 2.6 } else { 1.7 };
                    let mut chain = vec![tg[0]];
                    let mut from = [x, 1.5, z];
                    let mut dmgv = st.dmg * dm;
                    let mut k = 0;
                    while k < chain.len() && (chain.len() as u32) <= st.chain {
                        let ei = chain[k];
                        let (ex, ez) = (self.enemies[ei].x, self.enemies[ei].z);
                        let to = [ex, 0.45, ez];
                        self.beam(from, to, [1.3, 1.1, 3.0], 0.06, 0.22, 1);
                        self.beam(from, to, [1.2, 1.2, 1.8], 0.02, 0.15, 1);
                        self.burst(ex, 0.45, ez, 5, 2.5, [0.7, 0.7, 1.0], 0.3, 0.04, 1);
                        if st.stun_chance > 0.0 && self.rng.f() < st.stun_chance {
                            self.enemies[ei].stun_t = self.enemies[ei].stun_t.max(st.stun);
                        }
                        let sm = if branch == 2 { 3.0 } else { 2.0 };
                        self.hurt(ei, dmgv, ti as i32, sm, false);
                        dmgv *= 0.88;
                        from = to;
                        if (chain.len() as u32) < st.chain {
                            if let Some(n) = self.nearest_excluding(ex, ez, jump, &chain) {
                                chain.push(n);
                            }
                        }
                        k += 1;
                    }
                    self.towers[ti].aim += 1.0;
                    self.ev(EV_CHAIN, x, z, chain.len() as f32, level as f32, 0.0);
                }
                MORTAR => {
                    let rate = st.rate * self.rate_mult(ti);
                    self.towers[ti].cd -= dt * rate;
                    if self.towers[ti].cd > 0.0 {
                        continue;
                    }
                    self.find_targets(x, z, range, prio, 1, &mut tg);
                    if tg.is_empty() {
                        self.towers[ti].cd = 0.0;
                        continue;
                    }
                    self.towers[ti].cd = 1.0;
                    self.towers[ti].flash = 1.0;
                    let e = &self.enemies[tg[0]];
                    let flight = 0.9;
                    let v = e.speed * (1.0 - e.slow) * if e.stun_t > 0.0 { 0.0 } else { 1.0 };
                    let (px, pz, _, _) = self.paths[e.path as usize].sample(e.dist + v * flight);
                    self.towers[ti].aim = (pz - z).atan2(px - x);
                    let dm = self.dmg_mult(ti);
                    self.projs.push(Proj {
                        kind: 1,
                        p: [x, 1.0, z],
                        s: [x, z],
                        e: [px, pz],
                        dur: flight,
                        dmg: st.dmg * dm,
                        splash: st.splash,
                        tower: ti as i32,
                        c: col,
                        pierce: if branch == 2 { st.bolts } else { 0 },
                        flag: st.special + if branch == 1 { 10.0 } else { 0.0 },
                        h: 3.0,
                        ttl: 3.0,
                        ..Default::default()
                    });
                    self.burst(x, 1.1, z, 10, 2.0, col, 0.4, 0.06, 1);
                    self.ev(EV_SHOOT, kind as f32, x, z, level as f32, branch as f32);
                }
                CRYO => {
                    self.towers[ti].cd -= dt * st.rate * self.rate_mult(ti).min(2.0);
                    let mut freeze = false;
                    if st.special > 0.0 && branch == 1 {
                        self.towers[ti].timer += dt;
                        if self.towers[ti].timer >= st.special {
                            self.towers[ti].timer = 0.0;
                            freeze = true;
                        }
                    }
                    if self.towers[ti].cd > 0.0 && !freeze {
                        continue;
                    }
                    if self.towers[ti].cd <= 0.0 {
                        self.towers[ti].cd += 1.0;
                    }
                    let dm = self.dmg_mult(ti);
                    self.enemies_in(x, z, range, &mut tmp);
                    let hits = tmp.clone();
                    for &j in &hits {
                        let e = &mut self.enemies[j];
                        e.slow = e.slow.max(st.slow);
                        e.slow_t = 1.2;
                        if st.amp > 0.0 {
                            e.amp = e.amp.max(st.amp);
                            e.amp_t = 0.5;
                        }
                        if freeze {
                            e.stun_t = e.stun_t.max(st.stun);
                        }
                        let frozen = e.stun_t > 0.0;
                        let (hx, hz) = (e.x, e.z);
                        let mul = if frozen && branch == 1 && level == 6 { 2.0 } else { 1.0 };
                        let died = self.hurt(j, st.dmg * dm * mul, ti as i32, 1.0, false);
                        if !died && st.special > 0.0 && branch == 2 {
                            let e = &self.enemies[j];
                            if !is_boss(e.kind) && e.hp < e.max_hp * st.special {
                                self.hurt(j, 1e9, ti as i32, 1.0, true);
                                self.burst(hx, 0.4, hz, 25, 3.0, [0.2, 1.0, 0.4], 0.6, 0.07, 3);
                                self.ev(EV_EXECUTE, hx, hz, 0.0, 0.0, 0.0);
                            }
                        }
                    }
                    if freeze {
                        self.ring(x, z, 0.2, range, 0.0, [0.6, 1.0, 1.0], 0.6, 1);
                        self.ring(x, z, 0.2, range, 0.15, [0.8, 1.0, 1.0], 0.6, 0);
                        self.burst(x, 0.8, z, 50, 3.5, [0.7, 1.0, 1.0], 1.0, 0.06, 3);
                        self.ev(EV_FREEZE, x, z, 0.0, 0.0, 0.0);
                    }
                    if !hits.is_empty() && self.rng.f() < 0.5 {
                        let a = self.rng.r(0.0, 6.28);
                        let r = self.rng.r(0.3, range);
                        let p = [x + a.cos() * r, 0.1, z + a.sin() * r];
                        let c = if branch == 2 { [0.3, 1.0, 0.5] } else { [0.6, 1.0, 1.0] };
                        self.part(p, [0.0, 0.8, 0.0], 0.9, 0.05, c, 0.5, -0.3, 3);
                    }
                }
                _ => {}
            }
        }
    }

    fn update_projs(&mut self, dt: f32) {
        let mut i = 0;
        let mut tmp = Vec::new();
        while i < self.projs.len() {
            let mut done = false;
            let kind = self.projs[i].kind;
            if kind == 0 || kind == 3 {
                // homing bolt
                let (slot, tuid) = (self.projs[i].slot, self.projs[i].tuid);
                let tgt = if slot < self.enemies.len() && self.enemies[slot].alive && self.enemies[slot].uid == tuid {
                    Some((self.enemies[slot].x, self.enemies[slot].z))
                } else {
                    None
                };
                let p = &mut self.projs[i];
                p.ttl -= dt;
                if let Some((tx, tz)) = tgt {
                    let dx = tx - p.p[0];
                    let dz = tz - p.p[2];
                    let dy = 0.4 - p.p[1];
                    let l = (dx * dx + dz * dz + dy * dy).sqrt().max(1e-3);
                    let sp = 16.0;
                    p.v = [dx / l * sp, dy / l * sp, dz / l * sp];
                    if l < sp * dt + 0.2 {
                        done = true;
                        let (dmg, tw, pierce, flag, c) = (p.dmg, p.tower, p.pierce, p.flag, p.c);
                        let tw = if tw >= 0 && (tw as usize) < self.towers.len() { tw } else { -1 };
                        self.hurt(slot, dmg, tw, 1.0, false);
                        self.burst(tx, 0.4, tz, 4, 2.0, c, 0.25, 0.04, 1);
                        if pierce > 1 {
                            self.enemies_in(tx, tz, 0.6, &mut tmp);
                            let hits: Vec<usize> = tmp.iter().copied().filter(|&j| j != slot).take(pierce as usize - 1).collect();
                            for j in hits {
                                self.hurt(j, dmg * 0.7, tw, 1.0, false);
                            }
                        }
                        if flag > 0.0 && kind == 0 {
                            // prism refraction shards
                            let mut ex = vec![slot];
                            for _ in 0..(flag as usize) {
                                if let Some(n) = self.nearest_excluding(tx, tz, 1.8, &ex) {
                                    ex.push(n);
                                    let e = &self.enemies[n];
                                    let c2 = hue_shift(self.rng.f());
                                    self.projs.push(Proj {
                                        kind: 3,
                                        p: [tx, 0.45, tz],
                                        slot: n,
                                        tuid: e.uid,
                                        dmg: dmg * 0.45,
                                        tower: tw,
                                        ttl: 0.6,
                                        pierce: 1,
                                        c: c2,
                                        ..Default::default()
                                    });
                                }
                            }
                        }
                    }
                }
                let p = &mut self.projs[i];
                p.p[0] += p.v[0] * dt;
                p.p[1] += p.v[1] * dt;
                p.p[2] += p.v[2] * dt;
                if p.ttl <= 0.0 {
                    done = true;
                }
            } else {
                // arcing shell / bomblet
                let p = &mut self.projs[i];
                p.t += dt;
                let f = (p.t / p.dur).min(1.0);
                let ox = p.p[0];
                let oz = p.p[2];
                p.p[0] = p.s[0] + (p.e[0] - p.s[0]) * f;
                p.p[2] = p.s[1] + (p.e[1] - p.s[1]) * f;
                p.p[1] = 0.2 + (if kind == 1 { 0.8 } else { 0.3 }) * (1.0 - f) + p.h * 4.0 * f * (1.0 - f);
                p.v = [(p.p[0] - ox) / dt.max(1e-4), 0.0, (p.p[2] - oz) / dt.max(1e-4)];
                let pos = p.p;
                let c = p.c;
                if self.rng.f() < 0.7 {
                    self.part(pos, [0.0, 0.2, 0.0], 0.45, 0.09, [c[0] * 0.8, c[1] * 0.5, c[2] * 0.3], 1.0, -0.3, 2);
                }
                if f >= 1.0 {
                    done = true;
                    let p = self.projs[i].clone();
                    let tw = if p.tower >= 0 && (p.tower as usize) < self.towers.len() { p.tower } else { -1 };
                    let (x, z) = (p.e[0], p.e[1]);
                    self.enemies_in(x, z, p.splash, &mut tmp);
                    let hits = tmp.clone();
                    for &j in &hits {
                        self.hurt(j, p.dmg, tw, 1.0, false);
                    }
                    let big = p.splash;
                    self.ring(x, z, 0.1, big * 1.2, 0.1 + big * 0.05, p.c, 0.45, 0);
                    self.ring(x, z, 0.1, big, 0.0, [p.c[0] * 1.5, p.c[1] * 1.2, p.c[2]], 0.25, 1);
                    let n = (20.0 + big * 30.0) as u32;
                    self.burst(x, 0.2, z, n, 2.0 + big * 3.0, p.c, 0.7, 0.06, 1);
                    self.burst(x, 0.2, z, n / 3, 1.0 + big, [1.0, 0.6, 0.2], 1.0, 0.12 + big * 0.06, 2);
                    let nova6 = p.flag >= 11.0;
                    self.ev(EV_EXPLODE, x, z, big, if kind == 2 { 2.0 } else { 0.0 }, 0.0);
                    if big >= 1.4 {
                        self.ev(EV_SHOCK, x, z, (big - 1.0) * 0.6, 0.0, 0.0);
                    }
                    if nova6 {
                        self.areas.push(Area { kind: 2, x, z, r: big * 0.8, dps: p.dmg * 0.35, life: 3.0, max: 3.0, tower: tw });
                    }
                    if kind == 1 && p.pierce > 0 {
                        // cluster bomblets
                        let n = p.pierce;
                        for k in 0..n {
                            let a = k as f32 / n as f32 * 6.2832 + self.rng.r(0.0, 0.5);
                            let r = self.rng.r(0.7, 1.6) * if n > 6 { 1.3 } else { 1.0 };
                            self.projs.push(Proj {
                                kind: 2,
                                p: [x, 0.3, z],
                                s: [x, z],
                                e: [x + a.cos() * r, z + a.sin() * r],
                                dur: self.rng.r(0.3, 0.5),
                                dmg: p.dmg * 0.5,
                                splash: p.splash * 0.7,
                                tower: tw,
                                c: [1.0, 0.7, 0.2],
                                flag: if p.flag > 0.0 && p.flag < 10.0 { 1.0 } else { 0.0 },
                                h: 0.8,
                                ttl: 2.0,
                                ..Default::default()
                            });
                        }
                    }
                    if kind == 2 && p.flag > 0.0 && self.areas.len() < 80 {
                        self.areas.push(Area { kind: 0, x, z, r: 0.6, dps: p.dmg * 0.25, life: 2.5, max: 2.5, tower: tw });
                    }
                }
            }
            if done {
                self.projs.swap_remove(i);
            } else {
                i += 1;
            }
        }
    }

    fn update_areas(&mut self, dt: f32) {
        let mut tmp = Vec::new();
        let mut i = 0;
        while i < self.areas.len() {
            let a = self.areas[i].clone();
            self.areas[i].life -= dt;
            self.enemies_in(a.x, a.z, a.r, &mut tmp);
            let hits = tmp.clone();
            let tw = if a.tower >= 0 && (a.tower as usize) < self.towers.len() { a.tower } else { -1 };
            for &j in &hits {
                if a.kind == 1 && !is_boss(self.enemies[j].kind) {
                    // shares the knockback budget so overlapping holes can't pin a wave
                    let e = &mut self.enemies[j];
                    let f = 0.8f32.powf(e.knocks);
                    e.knocks += dt * 0.5;
                    e.dist = (e.dist - 0.9 * dt * f).max(0.0);
                }
                self.hurt(j, a.dps * dt, tw, 1.0, a.kind == 1);
            }
            let f = a.life / a.max;
            match a.kind {
                0 => {
                    if self.rng.f() < 0.6 {
                        let ang = self.rng.r(0.0, 6.28);
                        let r = self.rng.r(0.0, a.r);
                        self.part([a.x + ang.cos() * r, 0.05, a.z + ang.sin() * r], [0.0, 1.2, 0.0], 0.5, 0.08, [1.0, 0.4 * f + 0.1, 0.05], 1.0, -1.0, 2);
                    }
                }
                1 => {
                    for _ in 0..3 {
                        let ang = self.rng.r(0.0, 6.28);
                        let r = a.r * 1.3;
                        let p = [a.x + ang.cos() * r, 0.3 + self.rng.r(0.0, 0.6), a.z + ang.sin() * r];
                        let v = [-ang.cos() * r * 2.5, 0.0, -ang.sin() * r * 2.5];
                        self.part(p, v, 0.4, 0.04, [0.8, 0.3, 1.0], 0.0, 0.0, 1);
                    }
                }
                _ => {
                    if self.rng.f() < 0.8 {
                        let ang = self.rng.r(0.0, 6.28);
                        let r = self.rng.r(0.0, a.r);
                        self.part([a.x + ang.cos() * r, 0.05, a.z + ang.sin() * r], [0.0, 1.5, 0.0], 0.6, 0.1, [1.0, 0.5, 0.15], 1.0, -1.0, 2);
                    }
                }
            }
            if self.areas[i].life <= 0.0 {
                self.areas.swap_remove(i);
            } else {
                i += 1;
            }
        }
    }

    pub fn update_fx(&mut self, dt: f32) {
        let mut i = 0;
        while i < self.parts.len() {
            let p = &mut self.parts[i];
            p.life -= dt;
            if p.life <= 0.0 {
                self.parts.swap_remove(i);
                continue;
            }
            let d = (1.0 - p.drag * dt).max(0.0);
            p.v[0] *= d;
            p.v[1] = p.v[1] * d - p.grav * dt;
            p.v[2] *= d;
            p.p[0] += p.v[0] * dt;
            p.p[1] += p.v[1] * dt;
            p.p[2] += p.v[2] * dt;
            if p.p[1] < 0.02 {
                p.p[1] = 0.02;
                p.v[1] = -p.v[1] * 0.4;
                p.v[0] *= 0.7;
                p.v[2] *= 0.7;
            }
            i += 1;
        }
        let mut i = 0;
        while i < self.beams.len() {
            self.beams[i].life -= dt;
            if self.beams[i].life <= 0.0 {
                self.beams.swap_remove(i);
            } else {
                i += 1;
            }
        }
        let mut i = 0;
        while i < self.rings.len() {
            self.rings[i].life -= dt;
            if self.rings[i].life <= 0.0 {
                self.rings.swap_remove(i);
            } else {
                i += 1;
            }
        }
    }
}

trait LevelHint {
    fn level_hint(&self) -> f32;
}
impl LevelHint for Stats {
    fn level_hint(&self) -> f32 {
        self.dmg
    }
}

pub fn enemy_color(kind: u8) -> [f32; 3] {
    match kind {
        DRONE => [1.0, 0.2, 0.6],
        RUNNER => [1.0, 0.9, 0.2],
        BRUTE => [1.0, 0.35, 0.1],
        SWARM => [0.9, 0.3, 1.0],
        SHIELD => [0.2, 0.6, 1.0],
        SPLITTER => [0.4, 1.0, 0.3],
        PHANTOM => [0.7, 0.7, 1.0],
        HEALER => [0.3, 1.0, 0.5],
        JUGGERNAUT => [1.0, 0.1, 0.2],
        TITAN => [1.0, 0.5, 0.1],
        _ => [1.0, 0.1, 0.9],
    }
}

pub fn hue_shift(h: f32) -> [f32; 3] {
    let h = (h - h.floor()) * 6.0;
    let f = |n: f32| {
        let k = (n + h) % 6.0;
        1.0 - k.min(4.0 - k).clamp(0.0, 1.0)
    };
    [f(5.0) * 1.3 + 0.1, f(3.0) * 1.3 + 0.1, f(1.0) * 1.3 + 0.1]
}
