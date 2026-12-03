//! Content validation and full playthroughs of every ending.

use grand_theft_simp::engine::Engine;

/// Scripted playthroughs run without chance events (street life, police).
fn new() -> Engine {
    Engine::quiet(7)
}

fn text(e: &Engine) -> String {
    e.out[e.out.len().saturating_sub(50)..].iter().map(|l| l.text.as_str()).collect::<Vec<_>>().join("\n")
}

/// Run commands, printing the transcript on failure.
fn run(e: &mut Engine, cmds: &[&str]) {
    for c in cmds {
        let before = e.out.len();
        e.command(c);
        let new: Vec<&str> = e.out[before..].iter().map(|l| l.text.as_str()).collect();
        let joined = new.join("\n");
        assert!(
            !joined.contains("Huh?") && !joined.contains("not a thing") && !joined.contains("Vice City is unimpressed"),
            "command `{c}` not understood:\n{}",
            e.out[e.out.len().saturating_sub(60)..].iter().map(|l| l.text.as_str()).collect::<Vec<_>>().join("\n")
        );
        // Wait text is allowed only for wait.
        let _ = joined;
    }
}

#[test]
fn content_loads() {
    let e = new();
    assert!(e.w.rooms.len() >= 30, "rooms: {}", e.w.rooms.len());
    assert!(e.w.endings.len() >= 10);
    assert!(text(&e).contains("Room 6"));
}

pub const ACT1: &[&str] = &[
    "s",
    "e",
    "n",
    "talk to rosa",
    "s",
    "s",
    "buy slim jim",
    "n",
    "w",
    "steal the stallion",
    "e",
    "n",
    "talk to rosa",
    "s",
    "w",
    "w",
    "take banana",
    "e",
    "e",
    "s",
    "rob the store",
    "n",
    "w",
    "n",
    "sleep",
    "s",
    "e",
    "n",
    "buy shades",
    "s",
    "drive to vice beach",
    "w",
    "work out",
    "e",
    "n",
    "talk to neon",
    "s",
    "s",
    "e",
    "open fabio's van",
    "w",
    "n",
    "n",
    "talk to neon",
];

#[test]
fn act_one() {
    let mut e = new();
    run(&mut e, ACT1);
    assert!(e.check("done:velvet_rope"), "{}", text(&e));
    assert!(e.check("flag:act2"));
}

pub const ACT2: &[&str] = &[
    // Earl and the gator
    "s",
    "drive to palmetto glades",
    "e",
    "talk to earl",
    "w",
    "w",
    "buy gator chow",
    "e",
    "s",
    "take the airboat",
    "s",
    "throw the gator chow",
    "free sir chompsalot",
    "n",
    "n",
    "e",
    "talk to earl",
    "w",
    // Container VI
    "drive to flamingo heights",
    "n",
    "talk to rosa",
    "s",
    "drive to port gator",
    "s",
    "open container vi",
    "n",
    "e",
    "take bolt cutters",
    "w",
    "s",
    "cut the lock",
    "s",
    "send earl",
    "n",
    "n",
    // Lay low
    "drive to flamingo heights",
    "w",
    "n",
    "sleep",
    "s",
    "e",
    // Tito
    "drive to bankers row",
    "talk to tito",
    "w",
    "pull the fire alarm",
    "raid the evidence room",
    "bribe reyes",
    "e",
    "talk to tito",
    // Empire (cash from the container job)
    "drive to flamingo heights",
    "e",
    "buy suds city",
    "w",
    "s",
    "buy gas n gulp",
    "n",
    // Blueprints
    "drive to bankers row",
    "n",
    "give her the perfume",
    "up to the server room",
    "s",
    "drive to flamingo heights",
    "n",
    "talk to rosa",
    "s",
];

#[test]
fn act_two() {
    let mut e = new();
    run(&mut e, ACT1);
    run(&mut e, ACT2);
    assert!(e.check("done:blueprints"), "{}", text(&e));
    assert!(e.check("flag:act3"));
}

#[test]
#[ignore]
fn debug_dump() {
    let mut e = new();
    let cmds: Vec<String> = std::env::var("CMDS").unwrap_or_default().split(',').map(String::from).collect();
    run(&mut e, ACT1);
    if std::env::var("ACT2").is_ok() {
        run(&mut e, ACT2);
    }
    if let Ok(n) = std::env::var("ACT3") {
        let n: usize = n.parse().unwrap_or(ACT3.len());
        run(&mut e, &ACT3[..n.min(ACT3.len())]);
    }
    let start = e.out.len();
    for c in &cmds {
        e.command(c);
    }
    println!("{}", e.out[start..].iter().map(|l| l.text.as_str()).collect::<Vec<_>>().join("\n"));
}

pub const ACT3: &[&str] = &[
    "w",
    "n",
    "sleep",
    "s",
    "e",
    "drive to vice beach",
    "street race",
    "drive to flamingo heights",
    "n",
    "buy linen suit",
    "s",
    "drive to coral keys",
    "n",
    "talk to neon",
    "s",
    "e",
    "steal the tender",
    "w",
    // Plan it with Rosa: the quiet way, Neon on the fog machine.
    "drive to flamingo heights",
    "n",
    "plan the big score",
    "quiet",
    "neon",
    "s",
    "drive to coral keys",
    "n",
    "in",
    "talk to pratt",
    "down",
];

fn to_finale() -> Engine {
    let mut e = new();
    run(&mut e, ACT1);
    run(&mut e, ACT2);
    run(&mut e, ACT3);
    assert!(e.check("mission:big_score=4"), "{}", text(&e));
    e
}

fn ending_of(e: &Engine) -> String {
    assert!(e.is_over(), "game not over:\n{}", text(e));
    e.endings_found.last().cloned().unwrap()
}

#[test]
fn finale_endings_low_notice() {
    for (cmd, want) in [
        ("1", "kingpin"),
        ("help them crack it", "friend_zoned"),
        ("call the cops on them", "snitch"),
        ("walk away", "healed"),
    ] {
        let mut e = to_finale();
        assert!(e.stat("notice") < 80, "notice {}", e.stat("notice"));
        run(&mut e, &[cmd]);
        assert_eq!(ending_of(&e), want);
    }
}

#[test]
fn confession_depends_on_heat() {
    let mut e = to_finale();
    let hot = e.stat("heat") >= 3;
    run(&mut e, &["confess your feelings"]);
    assert_eq!(ending_of(&e), if hot { "busted_romeo" } else { "five_hundred_feet" });
}

/// Simp harder in Act II (billboard, song dedication, buying the club) for the good endings.
#[test]
fn finale_endings_high_notice() {
    let mut e = new();
    run(&mut e, ACT1);
    run(&mut e, ACT2);
    // Get rich: sleep for paydays, race and rob the ATM.
    for _ in 0..4 {
        run(
            &mut e,
            &[
                "w",
                "n",
                "sleep",
                "s",
                "e",
                "drive to vice beach",
                "street race",
                "drive to bankers row",
                "rob the atm",
                "w",
                "bribe reyes",
                "e",
                "drive to flamingo heights",
            ],
        );
    }
    run(
        &mut e,
        &[
            "drive to vice beach",
            "rent the billboard",
            "n",
            "dedicate a song",
            "buy club velvet",
            "s",
            "drive to flamingo heights",
            "w",
            "n",
            "post about lucia",
            "sleep",
            "s",
            "e",
        ],
    );
    run(&mut e, ACT3);
    assert!(e.stat("notice") >= 80, "notice {}", e.stat("notice"));
    let save = e.save();
    run(&mut e, &["take the vault for yourself"]);
    assert_eq!(ending_of(&e), "top_of_the_world");
    let mut e2 = new();
    assert!(e2.load(&save));
    run(&mut e2, &["help them crack it"]);
    assert_eq!(ending_of(&e2), "wingman");
    // Confess with no heat: restraining order.
    let mut e3 = new();
    e3.load(&save);
    e3.apply("heat=0");
    run(&mut e3, &["confess"]);
    assert_eq!(ending_of(&e3), "five_hundred_feet");
    let mut e4 = new();
    e4.load(&save);
    e4.apply("heat=4");
    run(&mut e4, &["confess"]);
    assert_eq!(ending_of(&e4), "busted_romeo");
}

#[test]
fn joke_endings() {
    let mut e = new();
    run(&mut e, &["wait", "wait", "wait", "wait", "wait", "wait"]);
    assert_eq!(ending_of(&e), "still_waiting");
    run(&mut e, &["restart"]);
    assert!(!e.is_over());
    assert_eq!(e.endings_found, vec!["still_waiting".to_string()]);
    run(&mut e, ACT1);
    run(&mut e, &["s", "drive to palmetto glades", "touch grass"]);
    assert_eq!(ending_of(&e), "grass_toucher");
}

/// Every button the game offers along the whole walkthrough must do something.
#[test]
fn every_suggestion_is_understood() {
    let mut e = new();
    let all: Vec<&str> = ACT1.iter().chain(ACT2).chain(ACT3).copied().collect();
    for (i, c) in all.iter().enumerate() {
        let save = e.save();
        for s in e.suggestions() {
            let mut probe = new();
            assert!(probe.load(&save));
            let before = probe.out.len();
            probe.command(&s);
            let out: Vec<&str> = probe.out[before..].iter().map(|l| l.text.as_str()).collect();
            let out = out.join("\n");
            assert!(
                !out.contains("Huh?") && !out.contains("not a thing"),
                "step {i} ({c}): button `{s}` not understood:\n{out}"
            );
        }
        run(&mut e, &[c]);
    }
}

#[test]
fn save_round_trip() {
    let mut e = new();
    run(&mut e, ACT1);
    let s = e.save();
    let mut f = new();
    assert!(f.load(&s));
    assert_eq!(f.save(), s);
    assert!(!f.load("garbage"));
}

/// The eccentric side stories, played to their (pointless) ends.
#[test]
fn side_stories() {
    let mut e = new();
    run(&mut e, ACT1);
    // Kevin From 2031 (appears from day 2) and the Raccoon Job.
    run(
        &mut e,
        &[
            "s",
            "s",
            "talk to kevin",
            "n",
            "talk to madame flamingo",
            "drive to flamingo heights",
            "s",
            "take newspaper",
            "buy hot dog",
            "n",
            "w",
            "w",
            "offer the raccoon a hot dog",
            "e",
            "e",
            "drive to vice beach",
            "talk to madame",
            "s",
            "talk to kevin",
            "n",
            "drive to flamingo heights",
            "n",
            "buy lava lamp",
            "s",
            "drive to vice beach",
            "s",
            "talk to kevin",
            "n",
            "drive to flamingo heights",
            "w",
            "n",
            "sleep",
            "s",
        ],
    );
    assert!(e.check("done:kevin_2031"), "{}", text(&e));
    assert!(e.check("done:crystal_ball"), "{}", text(&e));
    assert!(e.check("item:future_coin"));
    // The Mango Network (Earl's line comes before his gator job).
    run(
        &mut e,
        &[
            "e",
            "talk to mango man",
            "n",
            "talk to rosa",
            "s",
            "drive to port gator",
            "s",
            "s",
            "talk to pete",
            "n",
            "n",
            "drive to palmetto glades",
            "e",
            "talk to earl",
            "w",
            "drive to flamingo heights",
            "talk to mango man",
            "eat mango",
        ],
    );
    assert!(e.check("done:mango_network"), "{}", text(&e));
    // Greg v. Pelican (Act II).
    run(&mut e, &["drive to vice beach", "n"]);
    e.apply("cash+300"); // the side stories cost a little
    run(&mut e, ACT2);
    run(
        &mut e,
        &[
            "drive to bankers row",
            "talk to greg",
            "drive to vice beach",
            "s",
            "e",
            "photograph the pelican",
            "talk to old salt",
            "w",
            "n",
            "drive to bankers row",
            "talk to greg",
            "journal",
        ],
    );
    assert!(e.check("done:pelican_case"), "{}", text(&e));
    assert!(text(&e).contains("Side story") || text(&e).contains("Jobs done"));
}

// ====================================================================
// The living city: clock, radio, police, street life, phone, collections,
// raids and heist planning.
// ====================================================================

/// Output of the last command only.
fn last(e: &Engine) -> String {
    let start = e.out.iter().rposition(|l| l.text.starts_with("> ")).unwrap_or(0);
    e.out[start..].iter().map(|l| l.text.as_str()).collect::<Vec<_>>().join("\n")
}

fn event(e: &Engine, id: &str) -> usize {
    e.w.events.iter().position(|ev| ev.id == id).unwrap_or_else(|| panic!("no event {id}"))
}

#[test]
fn clock_and_days() {
    let mut e = new();
    assert_eq!(e.clock(), "21:00");
    assert!(e.check("time:night"));
    run(&mut e, &["journal", "look", "stats", "phone", "completion"]);
    assert_eq!(e.clock(), "21:00", "looking around takes no time");
    run(&mut e, &["s"]);
    assert_eq!(e.clock(), "21:10");
    run(&mut e, &["n", "sleep"]);
    assert_eq!(e.clock(), "09:00");
    assert_eq!(e.stat("day"), 2);
    assert!(e.check("time:morning"));
    assert!(last(&e).contains("gecko") || text(&e).contains("Morning"), "{}", text(&e));
    // Driving takes half an hour.
    run(&mut e, ACT1);
    let before = e.s.minutes;
    run(&mut e, &["s", "drive to flamingo heights"]);
    assert_eq!(e.s.minutes - before, 10 + 30);
}

#[test]
fn radio_plays_and_reacts() {
    let mut e = new();
    run(&mut e, ACT1);
    // Act I's first drive came after the banana robbery: the DJ had something to say.
    let all: String = e.out.iter().map(|l| l.text.as_str()).collect::<Vec<_>>().join("\n");
    assert_eq!(all.matches("banana man").count(), 1, "a reactive line comes first, once");
    run(&mut e, &["s", "drive to flamingo heights"]);
    let out = last(&e);
    assert!(out.contains("[RADIO] WAVE 88.6"), "{out}");
    assert!(e.s.in_car);
    assert!(e.music().starts_with("wave|"));
    let mut scenes = Vec::new();
    while let Some(c) = e.take_cutscene() {
        scenes.push(c);
    }
    assert!(scenes.iter().any(|c| c.starts_with("drive|Flamingo Heights|WAVE 88.6")), "{scenes:?}");
    assert!(e.suggestions().contains(&"CHANGE STATION".to_string()));
    run(&mut e, &["change station"]);
    assert!(last(&e).contains("RITMO 104.1"));
    assert!(e.music().starts_with("freestyle|"));
    run(&mut e, &["radio talk"]);
    assert!(last(&e).contains("TALK LEONIDA"));
    assert!(e.music().starts_with("talk|"));
    run(&mut e, &["radio off"]);
    assert!(e.music().starts_with("motel|"), "{}", e.music());
    run(&mut e, &["radio on", "n"]);
    assert!(!e.s.in_car, "walking away leaves the car");
    assert!(e.music().starts_with("motel|"));
    // Reactive lines play once each.
    run(&mut e, &["s", "radio wave", "drive to vice beach", "drive to flamingo heights"]);
    assert_eq!(text(&e).matches("banana man").count(), 0, "{}", text(&e));
}

#[test]
fn police_chase_gets_you_busted() {
    let mut e = new();
    run(&mut e, ACT1);
    e.apply("cash=1000");
    e.apply("heat=3");
    e.apply("set:pursuit");
    run(&mut e, &["s"]);
    assert!(text(&e).contains("POLICE CRUISER"), "the cops follow you:\n{}", text(&e));
    assert!(e.music().starts_with("chase|"));
    run(&mut e, &["w"]);
    assert!(last(&e).contains("right on your bumper"), "{}", last(&e));
    run(&mut e, &["e", "s"]);
    assert!(text(&e).contains("WEE-OOO"), "{}", text(&e));
    assert_eq!(e.room_name(), "Room 6, Pink Flamingo Motel");
    assert_eq!(e.stat("cash"), 700, "busted costs 30%");
    assert_eq!(e.stat("heat"), 0);
    assert!(!e.check("flag:pursuit"));
    assert_eq!(e.clock(), "09:00", "a night in a cell");
}

#[test]
fn no_sleeping_through_a_chase() {
    let mut e = new();
    run(&mut e, ACT1);
    run(&mut e, &["s", "drive to flamingo heights", "w", "n"]);
    e.apply("heat=2");
    e.apply("set:pursuit");
    run(&mut e, &["sleep"]);
    assert!(last(&e).contains("Lose them first"), "{}", last(&e));
    assert!(e.check("flag:pursuit"));
    run(&mut e, &["give up"]);
    assert!(!e.check("flag:pursuit"));
    run(&mut e, &["sleep"]);
    assert!(e.check("flag:slept"));
}

#[test]
fn police_chase_escapes() {
    let mut e = new();
    run(&mut e, ACT1);
    e.apply("cash=2000");
    let chase = |e: &mut Engine, heat: i64| {
        e.apply(&format!("heat={heat}"));
        e.apply("set:pursuit");
        e.apply("pursuit=0");
    };
    // Bribes scale with heat.
    chase(&mut e, 3);
    assert!(e.suggestions().contains(&"BRIBE THE COPS ($300)".to_string()), "{:?}", e.suggestions());
    run(&mut e, &["bribe the cops"]);
    assert_eq!(e.stat("cash"), 1700);
    assert!(!e.check("flag:pursuit"));
    assert_eq!(e.stat("heat"), 2);
    // A fast car always gets away.
    run(&mut e, &["s"]);
    e.apply("car_speed=3");
    chase(&mut e, 2);
    assert!(e.suggestions().contains(&"FLOOR IT".to_string()));
    run(&mut e, &["floor it"]);
    assert!(!e.check("flag:pursuit"), "{}", last(&e));
    // Tito wipes the cameras, once a day.
    e.apply("recruit:tito");
    chase(&mut e, 4);
    run(&mut e, &["call tito"]);
    assert!(last(&e).contains("Say less"));
    assert!(!e.check("flag:pursuit"));
    chase(&mut e, 4);
    assert!(!e.suggestions().contains(&"CALL TITO".to_string()));
    // Hiding only works somewhere with corners.
    run(&mut e, &["hide"]);
    assert!(last(&e).contains("nowhere to hide"), "{}", last(&e));
    // Giving up is giving up.
    run(&mut e, &["give up"]);
    assert_eq!(e.room_name(), "Room 6, Pink Flamingo Motel");
    // Spray & Pray takes the heat off.
    run(&mut e, &["s", "e", "s", "e"]);
    e.apply("heat=3");
    run(&mut e, &["respray the car"]);
    assert_eq!(e.stat("heat"), 0, "{}", last(&e));
}

#[test]
fn street_encounters() {
    let mut e = Engine::new(5);
    run(&mut e, &["s"]);
    let m = event(&e, "mugging");
    e.fire_event(m);
    assert!(e.suggestions().contains(&"HELP THE TOURIST".to_string()), "{:?}", e.suggestions());
    let cash = e.stat("cash");
    run(&mut e, &["help the tourist"]);
    assert_eq!(e.stat("cash"), cash + 20);
    assert!(e.s.encounter.is_none());
    // Walking away has its own line.
    e.fire_event(m);
    run(&mut e, &["e"]);
    assert!(text(&e).contains("MY FANNY PACK"), "{}", text(&e));
    assert!(!e.suggestions().contains(&"HELP THE TOURIST".to_string()));
    // Options can depend on who you are: no crew, no fight.
    e.apply("set:act2");
    e.fire_event(event(&e, "swamp_kings_toll"));
    run(&mut e, &["throw hands"]);
    assert!(last(&e).contains("Get a crew"), "{}", last(&e));
}

/// Wander the city with chance events on, tapping random buttons: every
/// button must be understood, saves must round-trip, and nothing may panic.
#[test]
fn living_city_fuzz() {
    for seed in 1..=10u64 {
        let mut e = Engine::new(seed);
        let mut r = seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1;
        let mut next = |n: usize| {
            r ^= r << 13;
            r ^= r >> 7;
            r ^= r << 17;
            (r % n as u64) as usize
        };
        e.apply("cash+3000");
        for step in 0..300 {
            if e.is_over() {
                break;
            }
            let mut opts = e.suggestions();
            opts.retain(|s| s != "RESTART");
            opts.extend(["search", "radio", "call rosa", "n", "s", "e", "w", "texts", "feed"].map(String::from));
            let cmd = opts[next(opts.len())].clone();
            let before = e.out.len();
            e.command(&cmd);
            let out: Vec<&str> = e.out[before..].iter().map(|l| l.text.as_str()).collect();
            let out = out.join("\n");
            assert!(!out.contains("Huh?") && !out.contains("not a thing"), "seed {seed} step {step}: `{cmd}`:\n{out}");
            if let Some((ev, room)) = e.s.encounter {
                let r = &e.w.rooms[room];
                assert!(
                    !r.indoors || e.w.events[ev].at.contains(&r.id),
                    "seed {seed}: a street event indoors, in {}",
                    r.id
                );
            }
            if step % 50 == 0 {
                let s = e.save();
                let mut f = Engine::new(seed);
                assert!(f.load(&s));
                assert_eq!(f.save(), s, "seed {seed} step {step}");
            }
        }
    }
}

#[test]
fn phone_texts_calls_and_lucia() {
    let mut e = new();
    run(&mut e, ACT1);
    run(&mut e, ACT2);
    let names: Vec<String> = e.contacts().iter().map(|&c| e.w.contacts[c].name.clone()).collect();
    for want in ["Abuela Rosa", "Earl", "Tito Two-Phones", "DJ Neon", "Benny (your manager)"] {
        assert!(names.iter().any(|n| n == want), "{want} missing from {names:?}");
    }
    assert!(!names.iter().any(|n| n == "Lucia"), "her number comes later: {names:?}");
    assert!(e.unread() > 0);
    assert!(e.suggestions().contains(&"PHONE".to_string()));
    run(&mut e, &["texts"]);
    assert!(last(&e).contains("Earl in the Palmetto Glades"));
    run(&mut e, &["call rosa"]);
    assert!(last(&e).contains("ABUELA ROSA"), "{}", last(&e));
    // Enough noise and she texts you.
    e.apply("notice=60");
    run(&mut e, &["look"]);
    assert!(e.check("flag:lucia_number"));
    run(&mut e, &["call lucia"]);
    assert!(last(&e).contains("Who is this?"), "{}", last(&e));
    assert_eq!(e.stat("notice"), 63);
    run(&mut e, &["call lucia"]);
    assert!(!last(&e).contains("Who is this?"));
    // Reply to her posts: liked, then too much, then blocked.
    e.apply("set:lucia_post");
    e.apply("unset:replied");
    run(&mut e, &["reply to lucia"]);
    assert!(last(&e).contains("liked your reply"), "{}", last(&e));
    run(&mut e, &["reply to lucia", "reply to lucia"]);
    assert!(last(&e).contains("blocked"), "{}", last(&e));
    assert!(e.check("flag:lucia_blocked"));
    let data = e.phone_data();
    assert!(data.contains("C\tAbuela Rosa\trosa") && data.contains("P\t@pinkneon"), "{data}");
}

#[test]
fn vi_tags_and_completion() {
    let mut e = new();
    let pct = e.completion_pct();
    run(&mut e, &["s", "w", "search"]);
    assert!(last(&e).contains("FOUND: Back Alley (1/24 VI Tags)"), "{}", last(&e));
    assert!(last(&e).contains("THE TAGGER"));
    run(&mut e, &["search"]);
    assert!(!last(&e).contains("FOUND"));
    // Some tags only show at night.
    run(&mut e, &["e", "search"]);
    assert!(last(&e).contains("FOUND: Pink Flamingo Lot"), "{}", last(&e));
    assert!(e.completion_pct() > pct);
    // Find the rest and the collection pays out.
    let cash = e.stat("cash");
    let ids: Vec<String> = e.w.secrets.iter().filter(|s| s.collection == "tags").map(|s| s.id.clone()).collect();
    for id in ids {
        e.apply(&format!("find:{id}"));
    }
    assert!(e.check("tags>=24"));
    assert_eq!(e.stat("cash"), cash + 1000);
    assert!(e.phone_data().contains("kevin. from 2031"));
}

#[test]
fn cars_set_your_speed() {
    let mut e = new();
    run(&mut e, ACT1);
    assert_eq!(e.stat("car_speed"), 1, "the Stallion");
    run(&mut e, &["s"]);
    assert!(!e.suggestions().iter().any(|s| s.contains("PALMERA")), "it's daytime");
    run(&mut e, &["steal the palmera"]);
    assert!(last(&e).contains("only after dark"));
    e.s.minutes += 12 * 60; // wait for night
    run(&mut e, &["steal the palmera gt"]);
    assert_eq!(e.stat("car_speed"), 3, "{}", last(&e));
    run(&mut e, &["street race"]);
    assert!(last(&e).contains("$300"), "{}", last(&e));
}

fn to_plan() -> Engine {
    let mut e = new();
    run(&mut e, ACT1);
    run(&mut e, ACT2);
    let at = ACT3.iter().position(|c| *c == "plan the big score").unwrap();
    run(&mut e, &ACT3[..=at]);
    e
}

#[test]
fn heist_plans() {
    // Quiet, Tito: no need for Pratt's code.
    let mut e = to_plan();
    run(&mut e, &["quiet", "tito", "s", "drive to coral keys", "n", "in", "down"]);
    assert!(e.check("mission:big_score=4"), "{}", text(&e));
    assert!(text(&e).contains("Who's this guy?"));
    // Quiet, Earl: a gator at a party. It all goes wrong; plan again.
    let mut e = to_plan();
    run(&mut e, &["quiet", "earl", "s", "drive to coral keys", "n", "in"]);
    assert!(text(&e).contains("ABORT"));
    assert!(e.check("active:heist_plan") && e.check("flag:pursuit"));
    assert_eq!(e.room_name(), "Pratt Mansion Gates");
    // Loud, Neon: fog machine, sprinklers, sirens.
    let mut e = to_plan();
    run(&mut e, &["loud", "neon", "s", "drive to coral keys", "e", "hit the sea wall"]);
    assert!(text(&e).contains("ABORT") && e.check("active:heist_plan"), "{}", text(&e));
    // Loud, Earl: through the wall, and it counts as the big score.
    let mut e = to_plan();
    run(&mut e, &["loud", "earl", "s", "drive to coral keys", "e", "hit the sea wall"]);
    assert!(e.check("mission:big_score_loud=2"), "{}", text(&e));
    assert!(e.stat("heat") >= 2);
    run(&mut e, &["walk away"]);
    assert_eq!(ending_of(&e), "healed");
    let story = e.progress().into_iter().find(|p| p.label == "Story jobs").unwrap();
    assert_eq!(story.done, story.total, "an ending finishes the story");
}

#[test]
fn business_raids() {
    let mut e = new();
    run(&mut e, ACT1);
    run(&mut e, ACT2);
    assert!(e.check("owns:laundromat"));
    // Ignore it and lose it.
    e.fire_event(event(&e, "raid_laundromat"));
    assert!(e.check("active:defend_laundromat"));
    assert!(text(&e).contains("URGENT: DEFEND SUDS CITY"), "{}", text(&e));
    for _ in 0..5 {
        run(&mut e, &["n", "s"]);
    }
    assert!(!e.check("owns:laundromat"), "{}", text(&e));
    assert!(!e.check("active:defend_laundromat"));
    // Get there in time and keep it.
    e.fire_event(event(&e, "raid_gas_n_gulp"));
    run(&mut e, &["drive to flamingo heights", "s", "fight off the swamp kings"]);
    assert!(e.check("owns:gas_n_gulp"), "{}", text(&e));
    assert!(!e.check("active:defend_gas_n_gulp") && !e.check("flag:raid_on"));
    // Raids can happen again.
    e.fire_event(event(&e, "raid_gas_n_gulp"));
    assert!(e.check("active:defend_gas_n_gulp"));
}

#[test]
fn living_state_survives_saves() {
    let mut e = new();
    run(&mut e, ACT1);
    run(&mut e, &["s", "drive to flamingo heights", "radio ritmo", "w", "w", "search", "texts"]);
    let m = event(&e, "mugging");
    e.fire_event(m);
    let s = e.save();
    let mut f = new();
    assert!(f.load(&s));
    assert_eq!(f.save(), s);
    assert_eq!(f.clock(), e.clock());
    assert_eq!(f.s.station, e.s.station);
    assert_eq!(f.s.phone, e.s.phone);
    assert!(f.check("found:tag_alley"));
    assert!(f.suggestions().contains(&"HELP THE TOURIST".to_string()));
}
