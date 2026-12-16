//! Procedural, deterministic wave composition.

use crate::defs::*;
use crate::game::Rng;

/// Kinds in the order they are introduced, with the wave they first appear.
const INTRO: [(u8, u32); 8] = [
    (DRONE, 1),
    (RUNNER, 3),
    (BRUTE, 5),
    (SWARM, 7),
    (SHIELD, 9),
    (SPLITTER, 12),
    (PHANTOM, 14),
    (HEALER, 16),
];

pub fn budget(w: u32) -> f32 {
    let w = w as f32;
    8.0 + 7.0 * w + 0.32 * w * w
}

/// Returns (time offset, kind, path index) for every spawn of wave `w`.
pub fn gen_wave(w: u32, npaths: u32, map: u32) -> Vec<(f32, u8, u8)> {
    let mut rng = Rng(w.wrapping_mul(7919) ^ map.wrapping_mul(104_729) ^ 0x51_7cc1);
    rng.next();
    let mut out = Vec::new();
    let mut b = budget(w);
    let speedup = (1.0 - w as f32 / 70.0).max(0.4);
    let np = npaths.max(1);

    if w % 10 == 0 {
        let bosses: &[u8] = match w {
            10 => &[JUGGERNAUT],
            20 => &[JUGGERNAUT, JUGGERNAUT],
            30 => &[TITAN],
            40 => &[OVERLORD],
            _ => {
                let k = (w / 10) % 3;
                match k {
                    0 => &[OVERLORD],
                    1 => &[TITAN, JUGGERNAUT, JUGGERNAUT],
                    _ => &[TITAN, TITAN],
                }
            }
        };
        for (i, &k) in bosses.iter().enumerate() {
            out.push((6.0 + i as f32 * 5.0, k, (i as u32 % np) as u8));
        }
        b *= 0.45;
    }

    let avail: Vec<u8> = INTRO.iter().filter(|(_, iw)| *iw <= w).map(|(k, _)| *k).collect();
    let newest = INTRO.iter().find(|(_, iw)| *iw == w).map(|(k, _)| *k);

    let mut groups: Vec<(u8, f32)> = Vec::new();
    if let Some(k) = newest {
        if k != DRONE {
            groups.push((k, 0.55));
            groups.push((DRONE, 0.45));
        }
    }
    if groups.is_empty() {
        if w % 5 == 0 && w % 10 != 0 {
            // rush wave
            groups.push((SWARM.min(*avail.last().unwrap()), 0.5));
            groups.push((RUNNER, 0.5));
            if w < 7 {
                groups[0].0 = RUNNER;
            }
        } else {
            let n = (1 + (w / 6).min(3)) as usize;
            let mut shares = Vec::new();
            for _ in 0..n {
                // bias toward newer kinds as waves rise
                let r = rng.f();
                let idx = ((r.powf(0.7)) * avail.len() as f32) as usize;
                let k = avail[idx.min(avail.len() - 1)];
                shares.push((k, rng.r(0.6, 1.4)));
            }
            let tot: f32 = shares.iter().map(|s| s.1).sum();
            for (k, s) in shares {
                groups.push((k, s / tot));
            }
        }
    }

    let mut t = 0.0f32;
    for (gi, &(k, share)) in groups.iter().enumerate() {
        let d = &ENEMIES[k as usize];
        let count = ((b * share) / d.cost).round().max(1.0) as u32;
        let interval = d.interval * speedup;
        let path = if np > 1 { (gi as u32 + w) % (np + 1) } else { 0 };
        for i in 0..count {
            // path == np means "alternate between paths"
            let p = if path >= np { i % np } else { path };
            out.push((t + i as f32 * interval, k, p as u8));
        }
        t += count as f32 * interval * 0.55 + 1.0;
    }
    out.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap());
    out
}
