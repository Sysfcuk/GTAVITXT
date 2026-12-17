//! A bot plays every sector; prints how far it gets. `cargo test -- --nocapture`
//! shows the balance report. The test asserts the game is beatable but not
//! trivial: a reasonable bot must clear the early waves and must not cruise.

use neon_overdrive::defs::*;
use neon_overdrive::game::*;

fn coverage(g: &Game, cx: i32, cz: i32, r: f32) -> f32 {
    let mut n = 0.0;
    let (x, z) = (cx as f32 + 0.5, cz as f32 + 0.5);
    for qz in 0..H {
        for qx in 0..W {
            let c = g.cell(qx, qz);
            if c == 1 || c == 2 {
                let d = ((qx as f32 + 0.5 - x).powi(2) + (qz as f32 + 0.5 - z).powi(2)).sqrt();
                if d <= r {
                    // later path cells matter more (last line of defence)
                    n += 1.0 + g.grid_prog[(qz * W + qx) as usize];
                }
            }
        }
    }
    n
}

fn best_cell(g: &Game, r: f32) -> Option<(i32, i32)> {
    let mut best = None;
    let mut bs = 0.0;
    for cz in 0..H {
        for cx in 0..W {
            if g.cell(cx, cz) != 0 {
                continue;
            }
            let s = coverage(g, cx, cz, r);
            if s > bs {
                bs = s;
                best = Some((cx, cz));
            }
        }
    }
    best
}

/// skill: 0 = naive (one tower type, no branches), 1 = mixed builds
fn play(map: usize, skill: u32, max_wave: u32) -> (u32, i32, f32, u32) {
    let mut g = Game::new(map, 1234, Perks::default());
    g.max_parts = 0;
    let order: &[u8] = if skill == 0 { &[PULSE] } else { &[PULSE, MORTAR, TESLA, CRYO, PULSE, RAIL, AMP, MORTAR, TESLA, PULSE] };
    let mut nb = 0usize;
    let mut beat_t = 0.0;
    let dt = 1.0 / 60.0;
    loop {
        // spend
        for _ in 0..20 {
            let kind = order[nb % order.len()];
            let cost = g.build_cost(kind);
            // upgrade cheapest-to-upgrade tower if it is worth it
            let mut up: Option<(usize, f32)> = None;
            for i in 0..g.towers.len() {
                let c = g.upgrade_cost(i);
                if c > 0.0 && (up.is_none() || c < up.unwrap().1) {
                    up = Some((i, c));
                }
            }
            let cap = if skill >= 2 { 18 } else { 999 };
            let want_build = g.towers.len() < 6 || g.towers.len() < cap && up.map_or(true, |u| u.1 > cost * 1.6);
            if want_build && g.credits >= cost {
                let r = neon_overdrive::defs::stats(kind, 1, 0).range.min(3.0);
                if let Some((cx, cz)) = best_cell(&g, r) {
                    if g.build(kind, cx, cz) >= 0 {
                        nb += 1;
                        continue;
                    }
                }
            }
            if let Some((i, c)) = up {
                if g.credits >= c {
                    let br = if skill == 0 { 2 } else { 1 + (i as u8 % 2) };
                    g.upgrade(i, br);
                    continue;
                }
            }
            break;
        }
        if g.state == ST_OVER || g.wave >= max_wave && !g.wave_active() {
            break;
        }
        if !g.wave_active() {
            // augment pick every 5 cleared waves, like the game offers
            if skill >= 1 && g.wave > 0 && g.wave % 5 == 0 && std::env::var("NOAUG").is_err() {
                let picks = [AUG_RATE, AUG_RANGE, AUG_BOUNTY, AUG_CRIT, AUG_INTEREST, AUG_CATALYST];
                let id = std::env::var("AUGONLY").ok().and_then(|v| v.parse().ok()).unwrap_or(picks[(g.wave / 5) as usize % picks.len()]);
                g.augment(id);
            }
            g.next_wave();
        }
        // run until the wave clears
        let mut t = 0.0f32;
        while g.wave_active() && g.state != ST_OVER && t < 600.0 {
            g.tick(dt);
            beat_t += dt;
            t += dt;
            if beat_t > 60.0 / 108.0 {
                beat_t -= 60.0 / 108.0;
                g.beat();
            }
            if g.od_meter >= OD_MAX {
                g.overdrive();
            }
            // ultimates when a boss is on the field or the core is threatened
            if skill >= 1 && (g.boss_alive > 0 || g.danger > 0.6) {
                for ti in 0..g.towers.len() {
                    g.ultimate(ti);
                }
            }
            if g.orbital_cd <= 0.0 && g.danger > 0.7 {
                // fire at the most advanced enemy
                let mut bx = 0.0;
                let mut bz = 0.0;
                let mut bd = -1.0;
                for e in &g.enemies {
                    if e.alive && e.dist > bd {
                        bd = e.dist;
                        bx = e.x;
                        bz = e.z;
                    }
                }
                g.orbital(bx, bz);
            }
            if g.wave == 40 && std::env::var("D40").is_ok() && (t*2.0) as i32 % 10 == 0 && ((t-dt)*2.0) as i32 % 10 != 0 {
                let v: Vec<_> = g.enemies.iter().filter(|e| e.alive).map(|e| (e.kind, e.dist as i32, e.hp as i32, e.shield as i32)).take(5).collect();
                println!("   t{:.0} lives {} {:?}", t, g.lives, v);
            }
            g.events.clear();
        }
        if g.wave % 10 == 0 && std::env::var("TRACE").is_ok() {
            println!("   w{} lives {} earned {:.0} syn {:?} towers {} lvls {:?}", g.wave, g.lives, g.earned, g.syn, g.towers.len(), g.towers.iter().map(|t| t.level).collect::<Vec<_>>());
        }
        if t >= 600.0 {
            let v: Vec<_> = g.enemies.iter().filter(|e| e.alive).map(|e| (e.kind, e.dist as i32, e.hp as i32, e.stun_t as i32)).take(8).collect();
            println!("   STUCK w{} alive {} {:?}", g.wave, g.alive, v);
            break;
        }
        if g.state == ST_VICTORY {
            g.state = ST_BUILD;
        }
    }
    (g.wave, g.lives, g.earned, g.best_combo)
}

/// Fast check for CI: a decent bot survives the opening on every sector,
/// and a one-tower bot does not cruise.
#[test]
fn smoke_early_game() {
    for map in 0..MAPS.len() {
        let (w, lives, _, _) = play(map, 1, 12);
        assert!(w >= 12 && lives > 0, "mixed bot lost early on map {map}: wave {w}");
        let (w, _, _, _) = play(map, 0, 30);
        assert!(w < 30, "single-tower bot reached wave 30 on map {map}");
    }
}

/// Full balance report: `cargo test --release -- --ignored --nocapture`
/// (MAP= and SKILL= narrow it, TRACE=1 prints every 10 waves).
#[test]
#[ignore]
fn balance_report() {
    let only_map: Option<usize> = std::env::var("MAP").ok().and_then(|v| v.parse().ok());
    let only_skill: Option<u32> = std::env::var("SKILL").ok().and_then(|v| v.parse().ok());
    for map in 0..MAPS.len() {
        if only_map.map_or(false, |m| m != map) {
            continue;
        }
        for skill in 0..3 {
            if only_skill.map_or(false, |s| s != skill) {
                continue;
            }
            let (w, lives, earned, combo) = play(map, skill, 50);
            println!(
                "map {} ({:18}) skill {} -> wave {:2} lives {:3} earned {:8.0} best combo {}",
                map, MAPS[map].name, skill, w, lives, earned, combo
            );
            assert!(w >= 8, "bot died too early on map {map}");
        }
    }
}

#[test]
fn waves_are_deterministic() {
    for w in 1..60 {
        assert_eq!(neon_overdrive::waves::gen_wave(w, 2, 1).len(), neon_overdrive::waves::gen_wave(w, 2, 1).len());
    }
}

/// A saved run restores to the same towers, economy and wave.
#[test]
fn snapshot_round_trip() {
    let mut g = Game::new(1, 42, Perks::default());
    g.credits = 20000.0;
    let a = g.build(RAIL, 2, 0);
    let b = g.build(CRYO, 2, 2);
    assert!(a >= 0 && b >= 0);
    for _ in 0..4 {
        g.upgrade(a as usize, 2);
    }
    g.upgrade(b as usize, 0);
    g.towers[0].kills = 77;
    g.wave = 12;
    g.lives = 13;
    let snap = g.snapshot();
    let mut h = Game::new(1, 999, Perks::default());
    assert!(h.restore(&snap));
    assert_eq!(h.wave, 12);
    assert_eq!(h.lives, 13);
    assert_eq!(h.credits, g.credits);
    assert_eq!(h.towers.len(), 2);
    assert_eq!(h.towers[0].level, g.towers[0].level);
    assert_eq!(h.towers[0].branch, 2);
    assert_eq!(h.towers[0].kills, 77);
    assert_eq!(h.rng.0, g.rng.0);
    assert_eq!(h.cell(2, 0), 3);
    // wrong map is refused
    let mut m = Game::new(0, 1, Perks::default());
    assert!(!m.restore(&snap));
}

/// Towers built since the last wave began sell for their full price; older ones for 70%.
#[test]
fn fresh_towers_refund_in_full() {
    let mut g = Game::new(0, 3, Perks::default());
    g.credits = 5000.0;
    let a = g.build(PULSE, 0, 0) as usize;
    g.next_wave();
    for _ in 0..3000 {
        g.tick(1.0 / 60.0);
    }
    assert!(!g.towers[a].fresh);
    let b = g.build(RAIL, 2, 0) as usize;
    g.upgrade(b, 0);
    let inv_b = g.towers[b].invested;
    assert_eq!(g.sell_value(b), inv_b.floor());
    assert!(g.sell_value(a) < g.towers[a].invested);
}

/// Focus fire puts the marked enemy first in a tower's target list.
#[test]
fn focus_fire_marks_and_targets() {
    let mut g = Game::new(0, 3, Perks::default());
    g.next_wave();
    for _ in 0..600 {
        g.tick(1.0 / 60.0);
    }
    let alive: Vec<usize> = (0..g.enemies.len()).filter(|&i| g.enemies[i].alive).collect();
    assert!(alive.len() >= 2);
    let last = *alive.iter().min_by(|&&a, &&b| g.enemies[a].dist.partial_cmp(&g.enemies[b].dist).unwrap()).unwrap();
    let (x, z) = (g.enemies[last].x, g.enemies[last].z);
    assert!(g.mark_at(x, z));
    assert_eq!(g.marked(), Some(last));
    assert!(g.mark_at(x, z)); // second tap clears
    assert_eq!(g.marked(), None);
}

/// OVERCHARGE only works on max-level towers and goes on cooldown.
#[test]
fn ultimate_needs_max_level_and_cools_down() {
    let mut g = Game::new(0, 3, Perks::default());
    g.credits = 1e7;
    let a = g.build(PULSE, 0, 0) as usize;
    assert!(!g.ultimate(a));
    while g.towers[a].level < MAX_LEVEL {
        assert!(g.upgrade(a, 1));
    }
    let r0 = g.rate_mult(a);
    assert!(g.ultimate(a));
    assert!(g.rate_mult(a) > r0 * 2.0);
    assert!(!g.ultimate(a));
    for _ in 0..(60.0 * (ULT_TIME + 1.0)) as usize {
        g.tick(1.0 / 60.0);
    }
    assert!((g.rate_mult(a) - r0).abs() < 1e-4);
    assert!(!g.ultimate(a));
    for _ in 0..(60.0 * ULT_CD) as usize {
        g.tick(1.0 / 60.0);
    }
    assert!(g.ultimate(a));
}

/// Clean waves build a streak that survives a snapshot.
#[test]
fn perfect_streak_counts_and_persists() {
    let mut g = Game::new(0, 3, Perks::default());
    g.credits = 1e6;
    for (cx, cz) in [(2, 2), (4, 2), (6, 2), (2, 4), (4, 4), (6, 6)] {
        let t = g.build(PULSE, cx, cz);
        if t >= 0 {
            for _ in 0..3 {
                g.upgrade(t as usize, 0);
            }
        }
    }
    for _ in 0..3 {
        g.next_wave();
        let mut n = 0;
        while g.state == ST_WAVE && n < 60 * 120 {
            g.tick(1.0 / 60.0);
            n += 1;
        }
    }
    assert_eq!(g.leaked, 0);
    assert_eq!(g.streak, 3);
    let snap = g.snapshot();
    let mut h = Game::new(0, 3, Perks::default());
    assert!(h.restore(&snap));
    assert_eq!(h.streak, 3);
    assert_eq!(h.best_streak, 3);
}
