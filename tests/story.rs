//! Content validation and full playthroughs of every ending.

use grand_theft_simp::engine::Engine;

fn new() -> Engine {
    Engine::new(7)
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
    "s", "e", "n", "talk to rosa", "s", "s", "buy slim jim", "n", "w", "steal the stallion", "e", "n", "talk to rosa",
    "s", "w", "w", "take banana", "e", "e", "s", "rob the store", "n", "w", "n", "sleep", "s", "e", "n", "buy shades",
    "s", "drive to vice beach", "w", "work out", "e", "n", "talk to neon", "s", "s", "e", "open fabio's van", "w", "n",
    "n", "talk to neon",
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
    "s", "drive to palmetto glades", "e", "talk to earl", "w", "w", "buy gator chow", "e", "s", "take the airboat",
    "s", "throw the gator chow", "free sir chompsalot", "n", "n", "e", "talk to earl", "w",
    // Container VI
    "drive to flamingo heights", "n", "talk to rosa", "s", "drive to port gator", "s", "open container vi", "n", "e",
    "take bolt cutters", "w", "s", "cut the lock", "s", "send earl", "n", "n",
    // Lay low
    "drive to flamingo heights", "w", "n", "sleep", "s", "e",
    // Tito
    "drive to bankers row", "talk to tito", "w", "pull the fire alarm", "raid the evidence room", "bribe reyes", "e",
    "talk to tito",
    // Empire (cash from the container job)
    "drive to flamingo heights", "e", "buy suds city", "w", "s", "buy gas n gulp", "n",
    // Blueprints
    "drive to bankers row", "n", "give her the perfume", "up to the server room", "s", "drive to flamingo heights",
    "n", "talk to rosa", "s",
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
    let start = e.out.len();
    for c in &cmds {
        e.command(c);
    }
    println!("{}", e.out[start..].iter().map(|l| l.text.as_str()).collect::<Vec<_>>().join("\n"));
}

pub const ACT3: &[&str] = &[
    "w", "n", "sleep", "s", "e", "drive to vice beach", "street race", "drive to flamingo heights", "n", "buy linen suit", "s", "drive to coral keys", "n", "talk to neon", "s", "e", "steal the tender", "w", "n", "in",
    "talk to pratt", "down",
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
        run(&mut e, &["w", "n", "sleep", "s", "e", "drive to vice beach", "street race", "drive to bankers row", "rob the atm",
            "w", "bribe reyes", "e", "drive to flamingo heights"]);
    }
    run(&mut e, &["drive to vice beach", "rent the billboard", "n", "dedicate a song", "buy club velvet", "s",
        "drive to flamingo heights", "w", "n", "post about lucia", "sleep", "s", "e"]);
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
            assert!(!out.contains("Huh?") && !out.contains("not a thing"), "step {i} ({c}): button `{s}` not understood:\n{out}");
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
    run(&mut e, &[
        "s", "s", "talk to kevin", "n", "talk to madame flamingo",
        "drive to flamingo heights", "s", "take newspaper", "buy hot dog", "n", "w", "w",
        "offer the raccoon a hot dog", "e", "e", "drive to vice beach", "talk to madame", "s", "talk to kevin", "n",
        "drive to flamingo heights", "n", "buy lava lamp", "s", "drive to vice beach", "s", "talk to kevin", "n",
        "drive to flamingo heights", "w", "n", "sleep", "s",
    ]);
    assert!(e.check("done:kevin_2031"), "{}", text(&e));
    assert!(e.check("done:crystal_ball"), "{}", text(&e));
    assert!(e.check("item:future_coin"));
    // The Mango Network (Earl's line comes before his gator job).
    run(&mut e, &[
        "e", "talk to mango man", "n", "talk to rosa", "s", "drive to port gator", "s", "s", "talk to pete", "n", "n",
        "drive to palmetto glades", "e", "talk to earl", "w", "drive to flamingo heights", "talk to mango man", "eat mango",
    ]);
    assert!(e.check("done:mango_network"), "{}", text(&e));
    // Greg v. Pelican (Act II).
    run(&mut e, &["drive to vice beach", "n"]);
    e.apply("cash+300"); // the side stories cost a little
    run(&mut e, ACT2);
    run(&mut e, &[
        "drive to bankers row", "talk to greg", "drive to vice beach", "s", "e", "photograph the pelican",
        "talk to old salt", "w", "n", "drive to bankers row", "talk to greg", "journal",
    ]);
    assert!(e.check("done:pelican_case"), "{}", text(&e));
    assert!(text(&e).contains("Side story") || text(&e).contains("Jobs done"));
}
