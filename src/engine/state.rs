//! Everything that changes during play, plus a plain-text save format.
//!
//! Saves store ids rather than indices, so they survive content edits:
//! anything a save names that no longer exists is simply skipped.

use super::world::World;
use std::collections::BTreeSet;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Mode {
    Playing,
    Choosing(usize),
    Over,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Loc {
    Room(usize),
    Carried,
    Gone,
}

/// A phone message: a text from a contact, or a post on the social feed.
#[derive(Clone, Debug, PartialEq)]
pub struct Msg {
    /// 'T' text, 'P' post.
    pub kind: char,
    /// Contact id for texts; the author's handle for posts.
    pub from: String,
    pub body: String,
    pub unread: bool,
}

#[derive(Clone)]
pub struct State {
    pub room: usize,
    pub stats: Vec<i64>,
    pub flags: BTreeSet<String>,
    pub items: Vec<Loc>,
    /// Order items were picked up, for the inventory list.
    pub carried: Vec<usize>,
    /// 0 = not started, 1..=steps = on that step, steps+1 = done.
    pub missions: Vec<u32>,
    pub owned: BTreeSet<usize>,
    pub crew: BTreeSet<usize>,
    pub visited: Vec<bool>,
    pub fired: BTreeSet<usize>,
    pub used_actions: BTreeSet<usize>,
    pub used_talk: BTreeSet<(usize, usize)>,
    /// Phone calls already made, for `once` call entries: (contact, entry).
    pub used_calls: BTreeSet<(usize, usize)>,
    pub mode: Mode,
    pub turns: i64,
    /// Minutes since midnight on the first day.
    pub minutes: i64,
    /// Car radio station (None = off) and whether you're sitting in the car.
    pub station: Option<usize>,
    pub in_car: bool,
    /// Reactive radio lines already played: (station, line).
    pub heard: BTreeSet<(usize, usize)>,
    /// An encounter in progress: (event, room).
    pub encounter: Option<(usize, usize)>,
    pub events_seen: BTreeSet<usize>,
    pub last_event: i64,
    pub phone: Vec<Msg>,
    pub found: BTreeSet<usize>,
    pub collected: BTreeSet<usize>,
}

impl State {
    pub fn new(w: &World) -> State {
        let mut items: Vec<Loc> =
            w.items.iter().map(|it| w.find("room", &it.room).map(Loc::Room).unwrap_or(Loc::Gone)).collect();
        for (ri, r) in w.rooms.iter().enumerate() {
            for id in &r.items {
                if let Some(i) = w.find("item", id) {
                    items[i] = Loc::Room(ri);
                }
            }
        }
        State {
            room: w.room(&w.game().start_room),
            stats: w.stats.iter().map(|s| s.start).collect(),
            flags: BTreeSet::new(),
            items,
            carried: Vec::new(),
            missions: vec![0; w.missions.len()],
            owned: BTreeSet::new(),
            crew: BTreeSet::new(),
            visited: vec![false; w.rooms.len()],
            fired: BTreeSet::new(),
            used_actions: BTreeSet::new(),
            used_talk: BTreeSet::new(),
            used_calls: BTreeSet::new(),
            mode: Mode::Playing,
            turns: 0,
            minutes: w.game().start_hour * 60,
            station: if w.stations.is_empty() { None } else { Some(0) },
            in_car: false,
            heard: BTreeSet::new(),
            encounter: None,
            events_seen: BTreeSet::new(),
            last_event: -100,
            phone: Vec::new(),
            found: BTreeSet::new(),
            collected: BTreeSet::new(),
        }
    }

    pub fn save(&self, w: &World) -> String {
        let mut s = String::from("gts-save 1\n");
        s += &format!("room {}\nturns {}\n", w.rooms[self.room].id, self.turns);
        for (i, v) in self.stats.iter().enumerate() {
            s += &format!("stat {} {}\n", w.stats[i].id, v);
        }
        for f in &self.flags {
            s += &format!("flag {f}\n");
        }
        for &i in &self.carried {
            s += &format!("carry {}\n", w.items[i].id);
        }
        for (i, loc) in self.items.iter().enumerate() {
            match loc {
                Loc::Room(r) => s += &format!("item {} {}\n", w.items[i].id, w.rooms[*r].id),
                Loc::Gone => s += &format!("gone {}\n", w.items[i].id),
                Loc::Carried => {}
            }
        }
        for (i, &m) in self.missions.iter().enumerate() {
            if m > 0 {
                s += &format!("mission {} {}\n", w.missions[i].id, m);
            }
        }
        for &b in &self.owned {
            s += &format!("own {}\n", w.businesses[b].id);
        }
        for &c in &self.crew {
            s += &format!("crew {}\n", w.crew[c].id);
        }
        for (i, &v) in self.visited.iter().enumerate() {
            if v {
                s += &format!("visited {}\n", w.rooms[i].id);
            }
        }
        for &t in &self.fired {
            s += &format!("fired {}\n", w.triggers[t].id);
        }
        for &a in &self.used_actions {
            s += &format!("used {}\n", w.actions[a].id);
        }
        for &(n, t) in &self.used_talk {
            s += &format!("talked {} {}\n", w.npcs[n].id, t);
        }
        for &(c, t) in &self.used_calls {
            s += &format!("called {} {}\n", w.contacts[c].id, t);
        }
        if let Mode::Choosing(c) = self.mode {
            s += &format!("choosing {}\n", w.choices[c].id);
        }
        if self.mode == Mode::Over {
            s += "over\n";
        }
        s += &format!("clock {}\n", self.minutes);
        match self.station {
            Some(i) => s += &format!("station {}\n", w.stations[i].id),
            None => s += "station off\n",
        }
        if self.in_car {
            s += "in_car\n";
        }
        for &(st, l) in &self.heard {
            s += &format!("heard {} {}\n", w.stations[st].id, l);
        }
        if let Some((e, r)) = self.encounter {
            s += &format!("encounter {} {}\n", w.events[e].id, w.rooms[r].id);
        }
        for &e in &self.events_seen {
            s += &format!("event {}\n", w.events[e].id);
        }
        s += &format!("last_event {}\n", self.last_event);
        for m in &self.phone {
            // Message text never contains newlines or tabs (see Engine::message).
            s += &format!("msg {}\t{}\t{}\t{}\n", m.kind, m.from, m.unread as u8, m.body);
        }
        for &f in &self.found {
            s += &format!("found_secret {}\n", w.secrets[f].id);
        }
        for &c in &self.collected {
            s += &format!("collected {}\n", w.collections[c].id);
        }
        s
    }

    pub fn load(w: &World, src: &str) -> Option<State> {
        let mut lines = src.lines();
        if lines.next()? != "gts-save 1" {
            return None;
        }
        let mut st = State::new(w);
        // Items not mentioned keep their starting place; carried ones are listed.
        for line in lines {
            let mut p = line.split(' ');
            let key = p.next().unwrap_or("");
            let a = p.next().unwrap_or("");
            let b = p.next().unwrap_or("");
            match key {
                "room" => {
                    if let Some(r) = w.find("room", a) {
                        st.room = r;
                    }
                }
                "turns" => st.turns = a.parse().unwrap_or(0),
                "stat" => {
                    if let (Some(i), Ok(v)) = (w.find("stat", a), b.parse()) {
                        st.stats[i] = v;
                    }
                }
                "flag" => {
                    st.flags.insert(a.to_string());
                }
                "carry" => {
                    if let Some(i) = w.find("item", a) {
                        st.items[i] = Loc::Carried;
                        st.carried.push(i);
                    }
                }
                "item" => {
                    if let (Some(i), Some(r)) = (w.find("item", a), w.find("room", b)) {
                        st.items[i] = Loc::Room(r);
                    }
                }
                "gone" => {
                    if let Some(i) = w.find("item", a) {
                        st.items[i] = Loc::Gone;
                    }
                }
                "mission" => {
                    if let (Some(i), Ok(v)) = (w.find("mission", a), b.parse()) {
                        st.missions[i] = v;
                    }
                }
                "own" => {
                    if let Some(i) = w.find("business", a) {
                        st.owned.insert(i);
                    }
                }
                "crew" => {
                    if let Some(i) = w.find("crew", a) {
                        st.crew.insert(i);
                    }
                }
                "visited" => {
                    if let Some(i) = w.find("room", a) {
                        st.visited[i] = true;
                    }
                }
                "fired" => {
                    if let Some(i) = w.find("trigger", a) {
                        st.fired.insert(i);
                    }
                }
                "used" => {
                    if let Some(i) = w.find("action", a) {
                        st.used_actions.insert(i);
                    }
                }
                "talked" => {
                    if let (Some(n), Ok(t)) = (w.find("npc", a), b.parse()) {
                        st.used_talk.insert((n, t));
                    }
                }
                "called" => {
                    if let (Some(c), Ok(t)) = (w.find("contact", a), b.parse()) {
                        st.used_calls.insert((c, t));
                    }
                }
                "choosing" => {
                    if let Some(c) = w.find("choice", a) {
                        st.mode = Mode::Choosing(c);
                    }
                }
                "over" => st.mode = Mode::Over,
                "clock" => st.minutes = a.parse().unwrap_or(st.minutes),
                "station" => st.station = w.find("station", a),
                "in_car" => st.in_car = true,
                "heard" => {
                    if let (Some(s), Ok(l)) = (w.find("station", a), b.parse()) {
                        st.heard.insert((s, l));
                    }
                }
                "encounter" => {
                    if let (Some(e), Some(r)) = (w.find("event", a), w.find("room", b)) {
                        st.encounter = Some((e, r));
                    }
                }
                "event" => {
                    if let Some(e) = w.find("event", a) {
                        st.events_seen.insert(e);
                    }
                }
                "last_event" => st.last_event = a.parse().unwrap_or(-100),
                "msg" => {
                    let rest = line.strip_prefix("msg ").unwrap_or("");
                    let mut f = rest.splitn(4, '\t');
                    if let (Some(k), Some(from), Some(u), Some(body)) = (f.next(), f.next(), f.next(), f.next()) {
                        if let Some(kind) = k.chars().next() {
                            st.phone.push(Msg { kind, from: from.into(), body: body.into(), unread: u == "1" });
                        }
                    }
                }
                "found_secret" => {
                    if let Some(i) = w.find("secret", a) {
                        st.found.insert(i);
                    }
                }
                "collected" => {
                    if let Some(i) = w.find("collection", a) {
                        st.collected.insert(i);
                    }
                }
                _ => {}
            }
        }
        // Items that started in a room but are now carried were listed by "carry".
        Some(st)
    }
}
