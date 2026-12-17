//! NEON OVERDRIVE: wasm exports. The simulation runs here; JavaScript reads
//! flat f32 render buffers straight out of wasm memory and draws them with
//! WebGL2. No bindgen: every export takes and returns plain numbers.

pub mod defs;
pub mod game;
pub mod waves;

use defs::*;
use game::*;

pub const TOWER_F: usize = 14;
pub const ENEMY_F: usize = 12;
pub const BEAM_F: usize = 14;
pub const PART_F: usize = 12;
pub const RING_F: usize = 10;
pub const HUD_F: usize = 40;
pub const INFO_F: usize = 40;

struct Bufs {
    towers: Vec<f32>,
    enemies: Vec<f32>,
    beams: Vec<f32>,
    parts: Vec<f32>,
    rings: Vec<f32>,
    hud: Vec<f32>,
    events: Vec<f32>,
    info: Vec<f32>,
    path: Vec<f32>,
    grid: Vec<f32>,
    snap: Vec<f32>,
    wave_info: Vec<f32>,
}

struct World {
    game: Game,
    bufs: Bufs,
    acc: f32,
    speed: f32,
    perks: Perks,
}

static mut WORLD: Option<World> = None;
static mut MODS: (f32, f32) = (1.0, 1.0);
static mut PERKS: Perks = Perks { credits: 0.0, lives: 0, interest: 0.0, od_charge: 1.0, cost_mult: 1.0, orbital_cd: 1.0, hp: 1.0 };

#[allow(static_mut_refs)]
fn w() -> &'static mut World {
    unsafe {
        if WORLD.is_none() {
            WORLD = Some(World {
                game: Game::new(0, 1, PERKS),
                bufs: Bufs {
                    towers: Vec::new(),
                    enemies: Vec::new(),
                    beams: Vec::new(),
                    parts: Vec::new(),
                    rings: Vec::new(),
                    hud: vec![0.0; HUD_F],
                    events: Vec::new(),
                    info: vec![0.0; INFO_F],
                    path: Vec::new(),
                    grid: vec![0.0; (W * H * 2) as usize],
                    snap: Vec::new(),
                    wave_info: vec![0.0; 16],
                },
                acc: 0.0,
                speed: 1.0,
                perks: PERKS,
            });
        }
        WORLD.as_mut().unwrap()
    }
}

#[no_mangle]
pub extern "C" fn set_perks(credits: f32, lives: i32, interest: f32, od: f32, cost: f32, orbital: f32) {
    unsafe {
        PERKS = Perks { credits, lives, interest, od_charge: od, cost_mult: cost, orbital_cd: orbital, hp: PERKS.hp };
    }
}

/// Difficulty: enemy HP multiplier for the next `init`.
#[no_mangle]
pub extern "C" fn set_difficulty(hp: f32) {
    unsafe {
        PERKS.hp = hp;
    }
}

#[no_mangle]
pub extern "C" fn init(map: u32, seed: u32) {
    let wd = w();
    wd.perks = unsafe { PERKS };
    wd.game = Game::new(map as usize, seed, wd.perks);
    let (ms, mr) = unsafe { MODS };
    wd.game.mod_speed = ms;
    wd.game.mod_reward = mr;
    wd.acc = 0.0;
    wd.speed = 1.0;
    wd.bufs.events.clear();
    // grid: cell type + path progress
    let g = &wd.game;
    for i in 0..(W * H) as usize {
        wd.bufs.grid[i * 2] = g.grid[i] as f32;
        wd.bufs.grid[i * 2 + 1] = g.grid_prog[i];
    }
}

#[no_mangle]
pub extern "C" fn set_speed(s: f32) {
    w().speed = s.clamp(0.0, 4.0);
}

#[no_mangle]
pub extern "C" fn set_quality(max_parts: u32) {
    w().game.max_parts = max_parts as usize;
}

/// Advance by `dt` real seconds (scaled by game speed), fixed 60 Hz steps.
#[no_mangle]
pub extern "C" fn step(dt: f32) {
    let wd = w();
    wd.acc += dt.min(0.1) * wd.speed;
    let h = 1.0 / 60.0;
    let mut n = 0;
    while wd.acc >= h && n < 16 {
        wd.game.tick(h);
        wd.acc -= h;
        n += 1;
    }
    if n == 0 && wd.speed == 0.0 {
        // paused: let fx settle slowly so the screen isn't frozen dead
    }
}

#[no_mangle]
pub extern "C" fn beat() {
    w().game.beat();
}

#[no_mangle]
pub extern "C" fn build(kind: u32, cx: i32, cz: i32) -> i32 {
    w().game.build(kind as u8, cx, cz)
}

#[no_mangle]
pub extern "C" fn upgrade(ti: u32, branch: u32) -> i32 {
    w().game.upgrade(ti as usize, branch as u8) as i32
}

#[no_mangle]
pub extern "C" fn sell(ti: u32) {
    w().game.sell(ti as usize)
}

#[no_mangle]
pub extern "C" fn set_priority(ti: u32, p: u32) {
    let g = &mut w().game;
    if (ti as usize) < g.towers.len() {
        g.towers[ti as usize].priority = (p % 4) as u8;
    }
}

#[no_mangle]
pub extern "C" fn next_wave() -> i32 {
    w().game.next_wave() as i32
}

#[no_mangle]
pub extern "C" fn overdrive() -> i32 {
    w().game.overdrive() as i32
}

#[no_mangle]
pub extern "C" fn orbital(x: f32, z: f32) -> i32 {
    w().game.orbital(x, z) as i32
}

#[no_mangle]
pub extern "C" fn tower_at(cx: i32, cz: i32) -> i32 {
    w().game.tower_at(cx, cz)
}

#[no_mangle]
pub extern "C" fn cell(cx: i32, cz: i32) -> i32 {
    w().game.cell(cx, cz) as i32
}

#[no_mangle]
pub extern "C" fn build_cost(kind: u32) -> f32 {
    w().game.build_cost(kind as u8)
}

#[no_mangle]
pub extern "C" fn grid_w() -> i32 {
    W
}
#[no_mangle]
pub extern "C" fn grid_h() -> i32 {
    H
}

/// Stats of any (kind, level, branch) into the info buffer, for previews.
#[no_mangle]
pub extern "C" fn preview(kind: u32, level: u32, branch: u32) -> *const f32 {
    let s = stats(kind as u8, level as u8, branch as u8);
    let b = &mut w().bufs.info;
    b.fill(0.0);
    fill_stats(b, &s);
    b.as_ptr()
}

fn fill_stats(b: &mut [f32], s: &Stats) {
    b[0] = s.dmg;
    b[1] = s.rate;
    b[2] = s.range;
    b[3] = s.pierce as f32;
    b[4] = s.chain as f32;
    b[5] = s.splash;
    b[6] = s.slow;
    b[7] = s.amp;
    b[8] = s.stun_chance;
    b[9] = s.stun;
    b[10] = s.bolts as f32;
    b[11] = s.buff_rate;
    b[12] = s.buff_dmg;
    b[13] = s.buff_range;
    b[14] = s.knock;
    b[15] = s.income;
    b[16] = s.special;
    b[17] = s.global as i32 as f32;
}

/// Live info about a placed tower.
#[no_mangle]
pub extern "C" fn tower_info(ti: u32) -> *const f32 {
    let wd = w();
    let g = &wd.game;
    let b = &mut wd.bufs.info;
    b.fill(0.0);
    let ti = ti as usize;
    if ti >= g.towers.len() {
        return b.as_ptr();
    }
    let t = &g.towers[ti];
    fill_stats(b, &t.st);
    b[18] = t.kind as f32;
    b[19] = t.level as f32;
    b[20] = t.branch as f32;
    b[21] = g.dmg_mult(ti);
    b[22] = g.rate_mult(ti);
    b[23] = g.range_of(ti);
    b[24] = t.kills as f32;
    b[25] = t.dealt;
    b[26] = g.sell_value(ti);
    b[27] = g.upgrade_cost(ti);
    b[28] = t.priority as f32;
    b[29] = t.stars as f32;
    b[30] = t.reso as f32;
    b[31] = t.buff_rate + t.buff_dmg + t.buff_range;
    b[32] = t.oc as f32;
    b[33] = t.ult_t.max(0.0);
    b[34] = t.ult_cd;
    b.as_ptr()
}

#[no_mangle]
pub extern "C" fn grid_ptr() -> *const f32 {
    w().bufs.grid.as_ptr()
}

#[no_mangle]
pub extern "C" fn path_count() -> u32 {
    w().game.paths.len() as u32
}

/// Path waypoints as x,z pairs; returns pointer, length via path_len.
#[no_mangle]
pub extern "C" fn path_ptr(i: u32) -> *const f32 {
    let wd = w();
    wd.bufs.path.clear();
    if let Some(p) = wd.game.paths.get(i as usize) {
        for pt in &p.pts {
            wd.bufs.path.push(pt[0]);
            wd.bufs.path.push(pt[1]);
        }
    }
    wd.bufs.path.as_ptr()
}
#[no_mangle]
pub extern "C" fn path_len() -> u32 {
    w().bufs.path.len() as u32
}

/// Fill every render buffer. Call once per frame after `step`.
#[no_mangle]
pub extern "C" fn render() {
    let wd = w();
    let g = &mut wd.game;
    let b = &mut wd.bufs;
    let od = if g.od_t > 0.0 { 1.0 } else { 0.0 };

    b.towers.clear();
    for (i, t) in g.towers.iter().enumerate() {
        b.towers.extend_from_slice(&[
            t.x,
            t.z,
            t.kind as f32,
            t.level as f32,
            t.branch as f32,
            t.aim,
            t.flash,
            t.stars as f32,
            t.buff_rate + t.buff_dmg,
            if t.ult_t > 0.0 { 1.6 } else { od },
            t.ramp,
            t.reso as f32,
            g.range_of(i),
            t.oc as f32,
        ]);
    }

    b.enemies.clear();
    for e in g.enemies.iter() {
        if !e.alive {
            continue;
        }
        let d = &ENEMIES[e.kind as usize];
        let mut flags = 0.0;
        if e.kind == PHANTOM && e.reveal_t <= 0.0 {
            flags += 1.0;
        }
        if e.slow > 0.0 {
            flags += 2.0;
        }
        if e.stun_t > 0.0 {
            flags += 4.0;
        }
        if e.amp > 0.0 {
            flags += 8.0;
        }
        flags += 16.0 * e.elite as f32;
        if e.uid == g.mark_uid {
            flags += 128.0;
        }
        if e.enraged {
            flags += 256.0;
        }
        let bob = ((g.time * 3.0 + e.uid as f32).sin() * 0.06) * if e.stun_t > 0.0 { 0.0 } else { 1.0 };
        b.enemies.extend_from_slice(&[
            e.x,
            0.3 + d.size * 0.6 + bob,
            e.z,
            e.kind as f32,
            e.rot,
            (e.hp / e.max_hp).clamp(0.0, 1.0),
            if e.max_shield > 0.0 { e.shield / e.max_shield } else { 0.0 },
            e.hit,
            d.size,
            flags,
            e.slow,
            (e.uid % 997) as f32,
        ]);
    }

    b.beams.clear();
    for bm in g.beams.iter() {
        let f = (bm.life / bm.max).clamp(0.0, 1.0);
        b.beams.extend_from_slice(&[
            bm.a[0], bm.a[1], bm.a[2], bm.b[0], bm.b[1], bm.b[2], bm.c[0], bm.c[1], bm.c[2], bm.w, f, bm.kind as f32, bm.seed, 0.0,
        ]);
    }

    b.parts.clear();
    for p in g.parts.iter() {
        let f = (p.life / p.max).clamp(0.0, 1.0);
        let a = match p.kind {
            2 => f * f,
            3 => f,
            _ => f.sqrt(),
        };
        b.parts.extend_from_slice(&[
            p.p[0], p.p[1], p.p[2], p.size, p.c[0], p.c[1], p.c[2], a, p.v[0], p.v[1], p.v[2], p.kind as f32,
        ]);
    }
    // projectiles render as particles
    for p in g.projs.iter() {
        let (sz, k, a) = match p.kind {
            0 => (0.11, 1.0, 1.0),
            3 => (0.07, 1.0, 1.0),
            1 => (0.2, 0.0, 1.0),
            _ => (0.11, 0.0, 1.0),
        };
        let s = if p.kind == 0 || p.kind == 3 { 2.2 } else { 2.5 };
        b.parts.extend_from_slice(&[
            p.p[0],
            p.p[1],
            p.p[2],
            sz,
            p.c[0] * s,
            p.c[1] * s,
            p.c[2] * s,
            a,
            p.v[0],
            p.v[1],
            p.v[2],
            k,
        ]);
    }

    b.rings.clear();
    for r in g.rings.iter() {
        let f = 1.0 - (r.life / r.max).clamp(0.0, 1.0);
        let e = 1.0 - (1.0 - f) * (1.0 - f) * (1.0 - f);
        let rad = r.r0 + (r.r1 - r.r0) * e;
        let a = (1.0 - f).powf(1.5);
        b.rings.extend_from_slice(&[r.x, r.z, rad, r.w, r.c[0], r.c[1], r.c[2], a, r.kind as f32, 0.0]);
    }
    for a in g.areas.iter() {
        let f = (a.life / a.max).clamp(0.0, 1.0);
        let c = match a.kind {
            0 => [1.0, 0.35, 0.05],
            1 => [0.6, 0.1, 1.0],
            _ => [1.0, 0.5, 0.15],
        };
        b.rings.extend_from_slice(&[a.x, a.z, a.r, 0.0, c[0], c[1], c[2], f.min(1.0) * 0.8, 2.0 + a.kind as f32, g.time]);
    }

    let h = &mut b.hud;
    h[0] = g.credits;
    h[1] = g.lives as f32;
    h[2] = g.max_lives as f32;
    h[3] = g.wave as f32;
    h[4] = WIN_WAVE as f32;
    h[5] = g.state as f32;
    h[6] = g.combo as f32;
    h[7] = g.combo_t;
    h[8] = g.od_meter / OD_MAX;
    h[9] = (g.od_t / g.od_time()).max(0.0);
    h[10] = g.orbital_cd / g.orbital_cd_max();
    h[11] = wd.speed;
    h[12] = g.alive as f32;
    h[13] = g.wave_active() as i32 as f32;
    h[14] = (15.0 + 3.0 * g.wave as f32).round();
    h[15] = g.kills as f32;
    h[16] = g.best_combo as f32;
    h[17] = g.danger;
    h[18] = g.boss_alive as f32;
    h[19] = g.time;
    h[20] = g.endless as i32 as f32;
    h[21] = g.earned;
    h[22] = g.towers.len() as f32;
    h[23] = g.spawns.len() as f32;
    h[24] = g.leaked as f32;
    h[25] = g.parts.len() as f32;
    h[28] = g.syn[0] as f32;
    h[29] = g.syn[1] as f32;
    h[30] = g.syn[2] as f32;
    h[31] = g.syn[3] as f32;
    h[32] = -1.0;
    if let Some(m) = g.marked() {
        h[32] = 1.0;
        h[33] = g.enemies[m].x;
        h[34] = g.enemies[m].z;
    }
    h[35] = g.elites as f32;
    h[36] = g.streak as f32;
    h[37] = g.best_streak as f32;
    // boss hp fraction (first boss alive)
    h[26] = 0.0;
    h[27] = -1.0;
    for e in g.enemies.iter() {
        if e.alive && is_boss(e.kind) {
            h[26] = (e.hp + e.shield) / (e.max_hp + e.max_shield);
            h[27] = e.kind as f32;
            break;
        }
    }

    b.events.clear();
    for e in g.events.drain(..) {
        b.events.extend_from_slice(&e);
    }
}

macro_rules! buf_export {
    ($ptr:ident, $len:ident, $field:ident) => {
        #[no_mangle]
        pub extern "C" fn $ptr() -> *const f32 {
            w().bufs.$field.as_ptr()
        }
        #[no_mangle]
        pub extern "C" fn $len() -> u32 {
            w().bufs.$field.len() as u32
        }
    };
}
buf_export!(towers_ptr, towers_len, towers);
buf_export!(enemies_ptr, enemies_len, enemies);
buf_export!(beams_ptr, beams_len, beams);
buf_export!(parts_ptr, parts_len, parts);
buf_export!(rings_ptr, rings_len, rings);
buf_export!(hud_ptr, hud_len, hud);
buf_export!(events_ptr, events_len, events);

/// Attract mode / tests: grant credits.
#[no_mangle]
pub extern "C" fn add_credits(x: f32) {
    w().game.credits += x;
}

/// Fast-forward used by the attract-mode demo: skip straight to a wave.
#[no_mangle]
pub extern "C" fn set_wave(n: u32) {
    let g = &mut w().game;
    if !g.wave_active() {
        g.wave = n;
    }
}

/// Challenge modifiers for the next `init`: enemy speed and kill reward multipliers.
#[no_mangle]
pub extern "C" fn set_mods(speed: f32, reward: f32) {
    unsafe {
        MODS = (speed.clamp(0.25, 4.0), reward.clamp(0.0, 10.0));
    }
}

/// Enemy counts of wave `wv` by kind (0..ENEMY_KINDS), then [11] boss kind or -1, [12] total.
#[no_mangle]
pub extern "C" fn wave_preview(wv: u32) -> *const f32 {
    let wd = w();
    let g = &wd.game;
    let b = &mut wd.bufs.wave_info;
    b.fill(0.0);
    b[11] = -1.0;
    let list = waves::gen_wave(wv.max(1), g.paths.len() as u32, g.map as u32);
    for (_, k, _) in &list {
        b[*k as usize] += 1.0;
        if is_boss(*k) {
            b[11] = *k as f32;
        }
    }
    b[12] = list.len() as f32;
    b.as_ptr()
}

/// Snapshot the run between waves. Returns its length (0 while a wave is live).
#[no_mangle]
pub extern "C" fn snapshot() -> u32 {
    let wd = w();
    if wd.game.wave_active() || wd.game.state == ST_OVER {
        return 0;
    }
    wd.bufs.snap = wd.game.snapshot();
    wd.bufs.snap.len() as u32
}

#[no_mangle]
pub extern "C" fn snap_ptr() -> *const f32 {
    w().bufs.snap.as_ptr()
}

/// Reserve `len` floats for JS to write a snapshot into; returns the pointer.
#[no_mangle]
pub extern "C" fn restore_buf(len: u32) -> *mut f32 {
    let b = &mut w().bufs.snap;
    b.clear();
    b.resize(len as usize, 0.0);
    b.as_mut_ptr()
}

/// Apply the snapshot written into `restore_buf` to the game made by `init`.
#[no_mangle]
pub extern "C" fn restore() -> i32 {
    let wd = w();
    let s = wd.bufs.snap.clone();
    wd.game.restore(&s) as i32
}

/// Apply a run augment by id (see game::AUG_*).
#[no_mangle]
pub extern "C" fn augment(id: u32) -> i32 {
    w().game.augment(id as usize) as i32
}

/// How many of augment `id` this run holds.
#[no_mangle]
pub extern "C" fn aug_count(id: u32) -> u32 {
    w().game.aug.get(id as usize).copied().unwrap_or(0)
}

/// Focus fire: mark the enemy nearest a tap. Returns 1 if one was in reach.
#[no_mangle]
pub extern "C" fn mark_at(x: f32, z: f32) -> i32 {
    w().game.mark_at(x, z) as i32
}

/// 1 if tower `ti` would sell for its full price (built since the last wave began).
#[no_mangle]
pub extern "C" fn tower_fresh(ti: u32) -> i32 {
    let g = &w().game;
    g.towers.get(ti as usize).map_or(0, |t| t.fresh as i32)
}

/// OVERCHARGE a max-level tower. Returns 1 on success.
#[no_mangle]
pub extern "C" fn ultimate(ti: u32) -> i32 {
    w().game.ultimate(ti as usize) as i32
}
