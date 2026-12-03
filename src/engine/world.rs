//! Loads and merges content files into an indexed `World`, and validates every
//! cross-reference so broken content fails loudly (and in `cargo test`).

use super::content::*;
use super::logic::{parse_cond, parse_effect, Cond, Effect};
use std::collections::HashMap;

/// Known cutscene kinds (drawn by web/cutscenes.js).
pub const CUTSCENE_KINDS: &[&str] = &[
    "intro", "location", "mission", "act", "news", "car", "robbery", "busted", "payday", "party", "door", "ending",
    "gift", "style", "deal", "drive", "chase", "escape", "heist", "raid", "collect", "tag",
];

/// Music moods (played by web/audio.js).
pub const MUSIC_MOODS: &[&str] = &[
    "motel",
    "beach",
    "club",
    "port",
    "swamp",
    "downtown",
    "keys",
    "party",
    "tension",
    "ending",
    "wave",
    "freestyle",
    "rock",
    "talk",
    "chase",
];

pub const DIRECTIONS: &[&str] = &["north", "south", "east", "west", "up", "down", "in", "out"];

#[derive(Default)]
pub struct World {
    pub game: Option<GameMeta>,
    pub stats: Vec<StatDef>,
    pub ranks: Vec<Rank>,
    pub districts: Vec<District>,
    pub rooms: Vec<Room>,
    pub items: Vec<Item>,
    pub npcs: Vec<Npc>,
    pub actions: Vec<Action>,
    pub missions: Vec<Mission>,
    pub businesses: Vec<Business>,
    pub crew: Vec<CrewDef>,
    pub triggers: Vec<Trigger>,
    pub choices: Vec<Choice>,
    pub endings: Vec<Ending>,
    pub stations: Vec<Station>,
    pub ads: Vec<Ad>,
    pub events: Vec<Event>,
    pub contacts: Vec<Contact>,
    pub collections: Vec<Collection>,
    pub secrets: Vec<Secret>,
    pub soundtrack: Vec<Soundtrack>,
    index: HashMap<(&'static str, String), usize>,
}

impl World {
    /// Parse and merge `(path, toml)` files. Errors name the file and problem.
    pub fn load(files: &[(&str, &str)]) -> Result<World, String> {
        let mut w = World::default();
        let mut extra: Vec<Dialogue> = Vec::new();
        for (path, src) in files {
            let f: File = toml::from_str(src).map_err(|e| format!("{path}: {e}"))?;
            if let Some(g) = f.game {
                if w.game.is_some() {
                    return Err(format!("{path}: [game] is defined in more than one file"));
                }
                w.game = Some(g);
            }
            w.stats.extend(f.stat);
            w.ranks.extend(f.rank);
            w.districts.extend(f.district);
            w.rooms.extend(f.room);
            w.items.extend(f.item);
            w.npcs.extend(f.npc);
            w.actions.extend(f.action);
            w.missions.extend(f.mission);
            w.businesses.extend(f.business);
            w.crew.extend(f.crew);
            w.triggers.extend(f.trigger);
            w.choices.extend(f.choice);
            w.endings.extend(f.ending);
            extra.extend(f.dialogue);
            w.stations.extend(f.station);
            w.ads.extend(f.ad);
            w.events.extend(f.event);
            w.contacts.extend(f.contact);
            w.collections.extend(f.collection);
            w.secrets.extend(f.secret);
            w.soundtrack.extend(f.soundtrack);
        }
        let mut inserted: std::collections::HashMap<String, usize> = std::collections::HashMap::new();
        for d in extra {
            let Some(n) = w.npcs.iter_mut().find(|n| n.id == d.npc) else {
                return Err(format!("dialogue: unknown npc `{}`", d.npc));
            };
            let at = inserted.entry(d.npc.clone()).or_insert(0);
            n.talk.insert(*at, Talk { when: d.when, text: d.text, effects: d.effects, once: d.once });
            *at += 1;
        }
        if w.game.is_none() {
            return Err("no file defines [game]".into());
        }
        w.build_index()?;
        w.validate()?;
        Ok(w)
    }

    pub fn game(&self) -> &GameMeta {
        self.game.as_ref().expect("validated")
    }

    fn build_index(&mut self) -> Result<(), String> {
        let mut index = HashMap::new();
        let mut add = |kind: &'static str, ids: Vec<String>| -> Result<(), String> {
            for (i, id) in ids.into_iter().enumerate() {
                if index.insert((kind, id.clone()), i).is_some() {
                    return Err(format!("duplicate {kind} id `{id}`"));
                }
            }
            Ok(())
        };
        add("stat", self.stats.iter().map(|x| x.id.clone()).collect())?;
        add("district", self.districts.iter().map(|x| x.id.clone()).collect())?;
        add("room", self.rooms.iter().map(|x| x.id.clone()).collect())?;
        add("item", self.items.iter().map(|x| x.id.clone()).collect())?;
        add("npc", self.npcs.iter().map(|x| x.id.clone()).collect())?;
        add("action", self.actions.iter().map(|x| x.id.clone()).collect())?;
        add("mission", self.missions.iter().map(|x| x.id.clone()).collect())?;
        add("business", self.businesses.iter().map(|x| x.id.clone()).collect())?;
        add("crew", self.crew.iter().map(|x| x.id.clone()).collect())?;
        add("trigger", self.triggers.iter().map(|x| x.id.clone()).collect())?;
        add("choice", self.choices.iter().map(|x| x.id.clone()).collect())?;
        add("ending", self.endings.iter().map(|x| x.id.clone()).collect())?;
        add("station", self.stations.iter().map(|x| x.id.clone()).collect())?;
        add("ad", self.ads.iter().map(|x| x.id.clone()).collect())?;
        add("event", self.events.iter().map(|x| x.id.clone()).collect())?;
        add("contact", self.contacts.iter().map(|x| x.id.clone()).collect())?;
        add("collection", self.collections.iter().map(|x| x.id.clone()).collect())?;
        add("secret", self.secrets.iter().map(|x| x.id.clone()).collect())?;
        self.index = index;
        Ok(())
    }

    pub fn find(&self, kind: &'static str, id: &str) -> Option<usize> {
        self.index.get(&(kind, id.to_string())).copied()
    }

    pub fn room(&self, id: &str) -> usize {
        self.find("room", id).unwrap_or_else(|| panic!("unknown room {id}"))
    }

    /// Every flag name that some effect can set (for validating `flag:` checks).
    fn settable_flags(&self) -> std::collections::HashSet<String> {
        let mut set = std::collections::HashSet::new();
        for e in self.all_effects() {
            if let Ok(Effect::Do { kind, arg }) = parse_effect(&e.1) {
                if kind == "set" {
                    set.insert(arg);
                }
            }
        }
        set
    }

    fn all_effects(&self) -> Vec<(String, String)> {
        let mut v: Vec<(String, String)> = Vec::new();
        let mut push = |ctx: String, list: &[String]| v.extend(list.iter().map(|e| (ctx.clone(), e.clone())));
        let g = self.game();
        push("game.start".into(), &g.start);
        for r in &self.rooms {
            push(format!("room {}", r.id), &r.on_enter);
            push(format!("room {}", r.id), &r.first_enter);
        }
        for n in &self.npcs {
            for t in &n.talk {
                push(format!("npc {}", n.id), &t.effects);
            }
        }
        for a in &self.actions {
            push(format!("action {}", a.id), &a.effects);
        }
        for m in &self.missions {
            push(format!("mission {}", m.id), &m.on_complete);
        }
        for t in &self.triggers {
            push(format!("trigger {}", t.id), &t.effects);
        }
        for c in &self.choices {
            for o in &c.options {
                push(format!("choice {}", c.id), &o.effects);
            }
        }
        push("game.new_day".into(), &g.new_day);
        for st in &self.stations {
            for l in &st.lines {
                push(format!("station {}", st.id), &l.effects);
            }
        }
        for r in &self.rooms {
            for n in &r.notes {
                push(format!("room {} note", r.id), &n.effects);
            }
        }
        for ev in &self.events {
            push(format!("event {}", ev.id), &ev.effects);
            push(format!("event {}", ev.id), &ev.ignore_effects);
            for o in &ev.options {
                push(format!("event {}", ev.id), &o.effects);
            }
        }
        for c in &self.contacts {
            for t in &c.calls {
                push(format!("contact {}", c.id), &t.effects);
            }
        }
        for c in &self.collections {
            push(format!("collection {}", c.id), &c.on_complete);
        }
        for sc in &self.secrets {
            push(format!("secret {}", sc.id), &sc.effects);
        }
        v
    }

    fn all_conds(&self) -> Vec<(String, String)> {
        let mut v: Vec<(String, String)> = Vec::new();
        let mut push = |ctx: String, list: &[String]| v.extend(list.iter().map(|e| (ctx.clone(), e.clone())));
        push("game.travel_when".into(), &self.game().travel_when);
        for d in &self.districts {
            push(format!("district {}", d.id), &d.when);
        }
        for r in &self.rooms {
            for e in r.exits.values() {
                push(format!("room {} exit", r.id), e.when());
            }
        }
        for i in &self.items {
            push(format!("item {}", i.id), &i.take_when);
        }
        for n in &self.npcs {
            for p in &n.moves {
                push(format!("npc {} moves", n.id), &p.when);
            }
            for t in &n.talk {
                push(format!("npc {} talk", n.id), &t.when);
            }
        }
        for a in &self.actions {
            push(format!("action {}", a.id), &a.when);
        }
        for t in &self.triggers {
            push(format!("trigger {}", t.id), &t.when);
        }
        for c in &self.choices {
            for o in &c.options {
                push(format!("choice {}", c.id), &o.when);
            }
        }
        for st in &self.stations {
            for l in &st.lines {
                push(format!("station {}", st.id), &l.when);
            }
        }
        for a in &self.ads {
            push(format!("ad {}", a.id), &a.when);
        }
        for r in &self.rooms {
            for n in &r.notes {
                push(format!("room {} note", r.id), &n.when);
            }
        }
        for ev in &self.events {
            push(format!("event {}", ev.id), &ev.when);
            for o in &ev.options {
                push(format!("event {} option", ev.id), &o.when);
            }
        }
        for c in &self.contacts {
            push(format!("contact {}", c.id), &c.when);
            for t in &c.calls {
                push(format!("contact {} call", c.id), &t.when);
            }
        }
        for sc in &self.secrets {
            push(format!("secret {}", sc.id), &sc.when);
        }
        for m in &self.soundtrack {
            push("soundtrack".into(), &m.when);
        }
        v
    }

    fn validate(&self) -> Result<(), String> {
        let mut errs: Vec<String> = Vec::new();
        let g = self.game();
        let need = |errs: &mut Vec<String>, kind: &'static str, id: &str, ctx: &str| {
            if self.find(kind, id).is_none() {
                errs.push(format!("{ctx}: unknown {kind} `{id}`"));
            }
        };
        need(&mut errs, "room", &g.start_room, "game.start_room");
        if !g.meter.is_empty() {
            need(&mut errs, "stat", &g.meter, "game.meter");
        }
        for r in &self.ranks {
            need(&mut errs, "stat", &r.stat, "rank");
        }
        for d in &self.districts {
            need(&mut errs, "room", &d.hub, &format!("district {}", d.id));
            if !d.music.is_empty() && !MUSIC_MOODS.contains(&d.music.as_str()) {
                errs.push(format!("district {}: unknown music mood `{}`", d.id, d.music));
            }
        }
        for r in &self.rooms {
            let ctx = format!("room {}", r.id);
            need(&mut errs, "district", &r.district, &ctx);
            if !r.music.is_empty() && !MUSIC_MOODS.contains(&r.music.as_str()) {
                errs.push(format!("{ctx}: unknown music mood `{}`", r.music));
            }
            for (dir, e) in &r.exits {
                if !DIRECTIONS.contains(&dir.as_str()) {
                    errs.push(format!("{ctx}: unknown direction `{dir}`"));
                }
                need(&mut errs, "room", e.to(), &ctx);
            }
            for i in &r.items {
                need(&mut errs, "item", i, &ctx);
            }
        }
        for i in &self.items {
            if !i.room.is_empty() {
                need(&mut errs, "room", &i.room, &format!("item {}", i.id));
            }
        }
        for n in &self.npcs {
            let ctx = format!("npc {}", n.id);
            if !n.room.is_empty() {
                need(&mut errs, "room", &n.room, &ctx);
            }
            for p in &n.moves {
                // "here" follows the player around (police on your tail).
                if p.room != "here" {
                    need(&mut errs, "room", &p.room, &ctx);
                }
            }
            if n.talk.is_empty() {
                errs.push(format!("{ctx}: has nothing to say"));
            }
        }
        for a in &self.actions {
            let ctx = format!("action {}", a.id);
            for at in &a.at {
                if let Some(d) = at.strip_prefix("district:") {
                    need(&mut errs, "district", d, &ctx);
                } else if !at.is_empty() {
                    need(&mut errs, "room", at, &ctx);
                }
            }
            if a.verbs.is_empty() {
                errs.push(format!("{ctx}: no verbs"));
            }
        }
        for m in &self.missions {
            if m.steps.is_empty() {
                errs.push(format!("mission {}: no steps", m.id));
            }
            if !m.alternative_to.is_empty() {
                need(&mut errs, "mission", &m.alternative_to, &format!("mission {}", m.id));
            }
        }
        for c in &self.choices {
            if c.options.is_empty() {
                errs.push(format!("choice {}: no options", c.id));
            }
        }
        for st in &self.stations {
            if !MUSIC_MOODS.contains(&st.music.as_str()) {
                errs.push(format!("station {}: unknown music mood `{}`", st.id, st.music));
            }
            if st.lines.is_empty() && st.songs.is_empty() {
                errs.push(format!("station {}: has nothing to play", st.id));
            }
        }
        for m in &self.soundtrack {
            if !MUSIC_MOODS.contains(&m.music.as_str()) {
                errs.push(format!("soundtrack: unknown music mood `{}`", m.music));
            }
        }
        for ev in &self.events {
            let ctx = format!("event {}", ev.id);
            for at in &ev.at {
                if let Some(d) = at.strip_prefix("district:") {
                    need(&mut errs, "district", d, &ctx);
                } else if !at.is_empty() {
                    need(&mut errs, "room", at, &ctx);
                }
            }
            if !["enter", "tick"].contains(&ev.on.as_str()) {
                errs.push(format!("{ctx}: `on` must be \"enter\" or \"tick\""));
            }
            if ev.on == "tick" && !ev.options.is_empty() {
                errs.push(format!("{ctx}: tick events can't have options (there's no room to stay in)"));
            }
            if ev.chance == 0 || ev.chance > 100 {
                errs.push(format!("{ctx}: chance must be 1-100"));
            }
            for o in &ev.options {
                if o.label.trim().is_empty() {
                    errs.push(format!("{ctx}: an option has no label"));
                }
            }
        }
        for sc in &self.secrets {
            let ctx = format!("secret {}", sc.id);
            need(&mut errs, "collection", &sc.collection, &ctx);
            if !sc.room.is_empty() {
                need(&mut errs, "room", &sc.room, &ctx);
            }
        }
        for c in &self.collections {
            if !self.secrets.iter().any(|s| s.collection == c.id) {
                errs.push(format!("collection {}: has no secrets", c.id));
            }
        }
        for c in &self.contacts {
            if c.calls.is_empty() && c.voicemail.is_empty() {
                errs.push(format!("contact {}: has no calls or voicemail", c.id));
            }
        }
        let flags = self.settable_flags();
        for (ctx, src) in self.all_conds() {
            match parse_cond(&src) {
                Err(e) => errs.push(format!("{ctx}: {e}")),
                Ok(c) => self.check_cond(&c, &ctx, &flags, &mut errs),
            }
        }
        for (ctx, src) in self.all_effects() {
            match parse_effect(&src) {
                Err(e) => errs.push(format!("{ctx}: {e}")),
                Ok(e) => self.check_effect(&e, &ctx, &mut errs),
            }
        }
        if errs.is_empty() {
            Ok(())
        } else {
            Err(errs.join("\n"))
        }
    }

    fn is_number(&self, name: &str) -> bool {
        matches!(name, "owned" | "crew_size" | "turns" | "hour")
            || self.find("stat", name).is_some()
            || self.find("collection", name).is_some()
            || name.strip_prefix("mission:").is_some_and(|m| self.find("mission", m).is_some())
    }

    fn check_cond(&self, c: &Cond, ctx: &str, flags: &std::collections::HashSet<String>, errs: &mut Vec<String>) {
        match c {
            Cond::Compare { name, .. } => {
                if !self.is_number(name) {
                    errs.push(format!("{ctx}: unknown number `{name}`"));
                }
            }
            Cond::Is { kind, arg, .. } => {
                let k: Option<&'static str> = match kind.as_str() {
                    "item" => Some("item"),
                    "room" | "visited" => Some("room"),
                    "district" => Some("district"),
                    "owns" => Some("business"),
                    "crew" => Some("crew"),
                    "done" | "active" | "started" => Some("mission"),
                    "found" => Some("secret"),
                    _ => None,
                };
                if let Some(k) = k {
                    if self.find(k, arg).is_none() {
                        errs.push(format!("{ctx}: unknown {k} `{arg}`"));
                    }
                }
                if kind == "time" && !super::logic::TIMES.contains(&arg.as_str()) {
                    errs.push(format!("{ctx}: unknown time `{arg}` (night, day, morning, afternoon, evening)"));
                }
                if kind == "flag" && !flags.contains(arg) {
                    errs.push(format!("{ctx}: flag `{arg}` is checked but never set"));
                }
            }
            Cond::Chance(_) => {}
        }
    }

    fn check_effect(&self, e: &Effect, ctx: &str, errs: &mut Vec<String>) {
        match e {
            Effect::Stat { name, .. } => {
                if self.find("stat", name).is_none() {
                    errs.push(format!("{ctx}: unknown stat `{name}`"));
                }
            }
            Effect::Do { kind, arg } => {
                let k: Option<&'static str> = match kind.as_str() {
                    "give" | "take" | "remove" => Some("item"),
                    "goto" => Some("room"),
                    "start" | "advance" | "complete" | "reset" => Some("mission"),
                    "own" | "disown" => Some("business"),
                    "recruit" => Some("crew"),
                    "find" => Some("secret"),
                    "choice" => Some("choice"),
                    "end" => Some("ending"),
                    _ => None,
                };
                if let Some(k) = k {
                    if self.find(k, arg).is_none() {
                        errs.push(format!("{ctx}: unknown {k} `{arg}`"));
                    }
                }
                if kind == "place" {
                    match arg.split_once('@') {
                        Some((i, r)) => {
                            if self.find("item", i).is_none() {
                                errs.push(format!("{ctx}: unknown item `{i}`"));
                            }
                            if self.find("room", r).is_none() {
                                errs.push(format!("{ctx}: unknown room `{r}`"));
                            }
                        }
                        None => errs.push(format!("{ctx}: place needs item@room")),
                    }
                }
                if kind == "cutscene" {
                    let k = arg.split('|').next().unwrap_or("");
                    if !CUTSCENE_KINDS.contains(&k) {
                        errs.push(format!("{ctx}: unknown cutscene kind `{k}`"));
                    }
                }
                if kind == "fx" && !["flash", "shake", "love"].contains(&arg.as_str()) {
                    errs.push(format!("{ctx}: unknown fx `{arg}`"));
                }
                if kind == "clock" && !arg.parse::<i64>().is_ok_and(|h| (0..24).contains(&h)) {
                    errs.push(format!("{ctx}: clock needs an hour, 0-23"));
                }
                if kind == "text" {
                    match arg.split_once('|') {
                        Some((c, _)) if self.find("contact", c).is_some() => {}
                        Some((c, _)) => errs.push(format!("{ctx}: unknown contact `{c}`")),
                        None => errs.push(format!("{ctx}: text needs contact|message")),
                    }
                }
                if kind == "post" && !arg.contains('|') {
                    errs.push(format!("{ctx}: post needs author|message"));
                }
                if kind == "radio" && arg != "off" && self.find("station", arg).is_none() {
                    errs.push(format!("{ctx}: unknown station `{arg}`"));
                }
            }
        }
    }
}
