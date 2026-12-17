# NEON OVERDRIVE: design

A mobile-first synthwave tower defense that runs in the browser and installs as
a PWA. The look is Blade Runner by way of an 80s album cover: a rain-soaked
neon grid at night, wet reflections, fog, holographic signs, searchlights and
flying cars. The soundtrack is generated live and reacts to the fight.

## What the genre's best games do, and how we try to top it

| Game | What it does well | What we take, and push further |
|---|---|---|
| Bloons TD 6 | Deep, branching upgrade paths; absurd late-game power | Every tower has 3 shared tiers, then a fork into 2 specialisations, each ending in an **ultimate** that transforms the tower's look, sound and behaviour |
| Kingdom Rush | Readable paths, punchy feedback, set-piece bosses | A boss every 10 waves with its own music, intro card, minion spawns and a screen-shaking death |
| Vampire Survivors | Escalation into screen-filling chaos, dopamine feedback | Kill **combos** with announcer callouts, a credit multiplier, and an **Overdrive** that doubles every tower's fire rate and pushes the music to its top layer |
| Rez / Thumper | Sound and action as one thing | Kill sounds are quantised to the 16th-note grid and climb a pentatonic scale with the combo; Amp towers fire **on the beat** |
| Arknights / Legion TD | Placement puzzles | **Resonance**: towers next to a different tower type get +6% damage per distinct neighbour type, drawn as glowing links |

## Core loop

1. Build phase: place towers on free tiles, upgrade, choose specialisations.
2. Start the wave (or **call it early** while one is running, for bonus credits).
3. Wave clear pays a bonus plus **interest** on saved credits (3%, capped), plus
   Hype Amp income. Saving versus spending is a real decision.
4. Every 10 waves a boss: Juggernaut (10, 20), Titan (30), Overlord (40).
   Clearing wave 40 secures the sector; then **endless mode**, where enemy HP
   grows 9% per wave.
5. The run ends in data shards, spent on permanent **neural upgrades**.

## Towers (6 types × 2 branches × 6 levels = 36 forms)

Levels 1-3 are shared. At level 3 you pick a branch; levels 4-6 belong to it.
Level 6 is the ultimate (costs 15× the base price).

| Tower | Role | Branch A | Branch B |
|---|---|---|---|
| Pulse Laser | Fast homing bolts | **Prism** → Kaleidoscope: 5 rainbow bolts that refract into shards | **Gatling** → Photon Storm: 20 shots/s with spin-up to +200%, piercing |
| Railgun | Long pierce, ignores armour | **Lance** → Godbeam: 3 orbital strikes anywhere on the map | **Hyper** → Singularity: map-wide pierce; each shot opens a black hole that drags enemies back |
| Tesla Coil | Chain lightning, shreds shields | **Storm** → Thunderdome: 25 chains; arcs link Teslas into a kill-net | **EMP** → Blackout: stuns, and a city-block EMP every 6s |
| Plasma Mortar | Splash | **Nova** → Supernova: colossal blast, burning plasma | **Cluster** → Carpet Barrage: 12 napalm bomblets |
| Cryo Field | Slow aura, reveals cloaked | **Stasis** → Time Fracture: freeze pulses; frozen take 2× | **Corrupt** → Zero Day: +60% damage taken, deletes enemies under 12% HP |
| Synth Amp | Beat pulses, buffs neighbours | **Bass** → Wall of Sound: a 4-tile drop every bar that stuns | **Hype** → Headliner: massive rate/damage/range buffs, ¢250 a wave |

Towers earn veteran stars from kills (40/200/800 kills, +10% damage each).
Targeting can be set to first, last, strongest or closest.

## Enemies

Drone, Runner (fast), Brute (armoured), Swarm (dozens), Shielder (regenerating
shield), Splitter (bursts into 3), Phantom (cloaked: only Cryo and Amp reveal
it), Medic (heals neighbours); bosses Juggernaut, Titan and Overlord spawn
minions. Each new type is introduced with its own wave and a one-line tip.
Waves are procedural but deterministic (seeded by wave and sector) from a
point budget, with rush waves every 5.

## Player powers

* **Overdrive** (meter fills from kills): 10s of ×2 fire rate and ×1.5 damage,
  hue-shifted visuals, the music's top layer.
* **Orbital strike** (40s cooldown): tap anywhere; damage scales with the wave.

## Meta progression

Shards per run = waves cleared × sector multiplier + 5 per boss + 40 for a
win. Six perks: starting credits, core integrity, interest, overdrive charge,
build discount, orbital cooldown. Sector 2 unlocks at wave 15 of sector 1,
sector 3 at wave 15 of sector 2.

## Balance

`tests/balance.rs` has bots that play whole runs headless: a naive one-tower
bot (must die early), a "spam towers" bot and a "focus upgrades" bot. The
report (`cargo test --release -- --ignored --nocapture`, `TRACE=1` for
detail) drives the HP curve, upgrade costs and income. CI runs a fast smoke
test.

## Graphics (WebGL2, all procedural: no texture assets)

Researched current practice (2025-26) for real-time neon on mobile GPUs:

* **HDR linear pipeline** into RGBA16F, **AgX** tone mapping with a punchy
  look (keeps hot neon cores white while the glow holds its hue), in place of
  older ACES fits.
* **Physically based bloom**: the Call of Duty / Jimenez 13-tap downsample with
  a Karis average on the first mip (no fireflies) and a tent upsample chain.
  It's the cheap, stable choice that current mobile benchmarks favour over wide
  Gaussians.
* **Anamorphic streaks** (a separate horizontal blur chain), the Blade Runner
  lens look.
* **Planar reflections** of the whole scene into a half-res target, sampled by
  the wet ground with procedural rain-ripple normals and puddle masks.
* Neon "edge barycentrics" on flat-shaded meshes: crisp anti-aliased glowing
  outlines on polygon edges only, with fresnel rims and holographic scan bands.
* Up to 16 dynamic point lights (tower muzzle flashes, explosions, bosses,
  the core) that spill colour onto the wet street.
* Procedural city: instanced towers with window grids, neon trims, roof
  beacons, holographic kanji billboards, sweeping searchlights, flying spinners,
  GPU rain, height fog.
* Screen-space **shockwave distortion**, chromatic aberration tied to camera
  shake, film grain, scanlines, vignette, a danger pulse when the core is
  threatened.
* Adaptive quality: ultra (4× MSAA), high, battery saver, plus automatic
  downgrade when the frame time slips.

## Audio (Web Audio, all synthesised)

A 104 BPM step sequencer with pads, rolling bass, arpeggio through a tempo-
synced delay, drums with kick sidechain ducking, and a lead. Layers fade in
with the battle's intensity (enemies alive, how close they are to the core,
bosses); boss waves switch to a darker chord progression; pausing muffles the
mix through a low-pass. Every sound effect is pitched to the current chord.

## Round two: ten improvements

1. **Resume runs.** Mobile browsers kill background tabs, so the run is snapshotted (towers, economy, RNG) after every cleared wave, on pause-to-menu and when the app is hidden. CONTINUE on the title screen restores it (`snapshot`/`restore` in Rust, round-trip tested).
2. **Next-wave intel.** A strip above the controls lists what the next wave holds (counts by enemy type, bosses, new enemies, rushes), read straight from the deterministic wave generator.
3. **Elemental synergies.** SHATTER (Rail/Mortar vs chilled, ×2 vs frozen), SUPERCONDUCT (Tesla vs chilled) and OVERLOAD (Pulse vs stunned) reward mixing tower types. Each shows a floating word in the world, a chord-tuned sting, and a one-time discovery banner. The tower sheet says what each tower combos with.
4. **Boss-kill cinematic.** Slow motion, a camera punch-in on the wreck, DESTROYED! in the world and a dedicated sting.
5. **Coached first run.** Step-by-step bubbles with a pulsing target tile and glowing buttons: pick a tile, build, start, upgrade. Skippable, replayable from settings.
6. **Upgrade previews.** Every upgrade button shows the stat changes it buys (DMG 551→1165), including overclock levels.
7. **Achievements.** Twenty goals (combo, perfect waves, overclock, synergy counts, Nightmare, daily streaks) that pay data shards.
8. **Daily run.** One sector, seed and two modifiers per UTC day (e.g. ACID RAIN + CORPORATE SPONSOR, or LIMITED ARSENAL with three tower types), shards ×1.5 and a streak counter.
9. **After-action report.** Damage share by tower type and the MVP tower on the game-over screen.
10. **Comfort settings.** Reduce flashing & motion (caps flashes, chromatic aberration, shake and the cinematic zoom) and a haptics toggle.

Balance fixes found on the way: Amp knockback now has diminishing returns per enemy (a wall of Amps could pin a wave at the spawn forever), boss shields regenerate at 1.5%/s instead of 5%/s, and chill lingers 1.2s after leaving a Cryo field.

## Round three: ten more

1. **Run augments.** After every 5th wave the game pauses and offers three of 18 augments (tower-type damage, fire rate, range, interest, crits, catalyst for synergies, orbital and overdrive upgrades, veteran training...). They stack, are saved with the run, and show on the pause screen. Late-wave HP rises 2.5% per wave past 10 to keep pace; the bots confirm the difficulty bands held.
2. **Elite machines.** From wave 15 some machines roll a trait (HASTED, IRONCLAD, REGENERATING, SHIELDED) with 2.2× HP and 1.5× pay, marked by a spinning crown and an aura light. The intel strip warns when elites are possible.
3. **Focus fire.** Tap a machine during a wave and every tower that can reach it shoots it first; a red reticle tracks it.
4. **Full refunds for fresh builds.** Anything built since the last wave started sells for its full price, so misplacements cost nothing.
5. **Coverage heatmap.** In placement mode every free tile glows by how much road the selected tower would cover there.
6. **Glitch dissolve.** Destroyed machines split into magenta and cyan holograms that slide apart, stretch and fade.
7. **Battle scars.** Explosions, orbital strikes and boss deaths scorch the street; ember cores cool and the marks fade over about 30 seconds.
8. **Boss storms.** While a boss is on the board, lightning forks into the city with a strobing flash, a light burst and rolling thunder.
9. **Share card.** The game-over screen renders a 4:5 card (the last frame, stats, MVP) and opens the system share sheet, or downloads it.
10. **Codex.** Towers and their paths, machines you have met, elites, combos you have discovered and every augment.

Bugs found and fixed on the way: long menu screens could scroll out of reach; knockback and Singularity drag could still pin a wave forever (both now share a geometric knockback budget).

## Round four

1. **OVERCHARGE ultimates.** Every max-level tower gets an active ability in its sheet: ×2.5 fire rate and ×1.5 damage for 6 s, 40 s cooldown. Crown ring, sky beam and shimmering range ring while live. Bots fire them on bosses; balance unchanged.
2. **Boss phase two.** Bosses enrage at 50% HP: +15% speed, escorts every 0.7× as often, red-hot tint, spike rings, a stinger and a PHASE 2 banner.
3. **Perfect-wave streak.** Each leak-free clear raises a streak worth +6% of the clear bonus per step (cap 10). Callout, chime and an achievement (FLAWLESS); the streak survives save/resume (snapshot v3, v1/v2 still load).
4. **Endless milestones.** Every 10 waves past 40 pays bonus shards with a banner; new LAST NEON STANDING achievement at 60.
5. **Pinch-zoom and pan.** Two-finger pinch (wheel on desktop) zooms up to 2.6× around the fingers; one-finger drag pans while zoomed; it snaps back near 1×, double-click or `0` resets.
6. **Drag-to-place.** Drag a tower straight up off the bar onto the board; the ghost floats above the finger so it is never hidden, release builds. Tap-to-place still works.
7. **Holographic construction.** Builds and upgrades run a rising wireframe scan frame and plane in the tower's colour (taller for ultimates).
8. **Build-reactive music.** Each tower type on the board adds its own layer: Pulse chirps, Rail sub stabs, Tesla crackle, Mortar tom fills, Cryo glass bells, Amp pumping swell.
9. **Stereo SFX.** Positional sounds are panned by where they happen on screen (7 shared StereoPanner buses), so a fight on the left sounds on the left.
10. **Custom runs and lifetime stats.** Pick a sector and stack the daily mutators for a bigger shard multiplier (each shows its bonus). The achievements screen now opens with lifetime stats: runs, play time, kills, bosses, waves, towers, overcharges, best wave/combo/streak, shards earned.

## Tech

* `src/` Rust simulation compiled to `wasm32-unknown-unknown` with no
  dependencies and no bindgen. JS reads flat f32 render buffers straight out of
  wasm memory each frame.
* `web/js/render.js` renderer, `shaders.js` GLSL, `meshes.js` primitives,
  `audio.js` music and SFX, `main.js` game loop, input, HUD and menus.
* PWA: manifest, service worker (offline, versioned cache), install button
  (`beforeinstallprompt`, with an Add to Home Screen guide on iOS).
