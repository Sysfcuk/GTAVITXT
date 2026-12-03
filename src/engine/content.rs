//! The content data model: what a `content/*.toml` file may contain.
//!
//! Every file can hold any mix of these tables; files are merged at load
//! time. See CONTENT.md for a writer's guide.

use serde::Deserialize;
use std::collections::BTreeMap;

/// Text that is either a single string or a list of variants (one is picked
/// at random each time it is shown).
#[derive(Deserialize, Clone, Debug)]
#[serde(untagged)]
pub enum Text {
    One(String),
    Many(Vec<String>),
}

impl Default for Text {
    fn default() -> Self {
        Text::One(String::new())
    }
}

impl Text {
    pub fn variants(&self) -> Vec<&str> {
        match self {
            Text::One(s) => vec![s.as_str()],
            Text::Many(v) => v.iter().map(|s| s.as_str()).collect(),
        }
    }
    pub fn is_empty(&self) -> bool {
        self.variants().iter().all(|s| s.trim().is_empty())
    }
}

#[derive(Deserialize, Default, Debug)]
#[serde(deny_unknown_fields)]
pub struct File {
    pub game: Option<GameMeta>,
    #[serde(default)]
    pub stat: Vec<StatDef>,
    #[serde(default)]
    pub rank: Vec<Rank>,
    #[serde(default)]
    pub district: Vec<District>,
    #[serde(default)]
    pub room: Vec<Room>,
    #[serde(default)]
    pub item: Vec<Item>,
    #[serde(default)]
    pub npc: Vec<Npc>,
    #[serde(default)]
    pub action: Vec<Action>,
    #[serde(default)]
    pub mission: Vec<Mission>,
    #[serde(default)]
    pub business: Vec<Business>,
    #[serde(default)]
    pub crew: Vec<CrewDef>,
    #[serde(default)]
    pub trigger: Vec<Trigger>,
    #[serde(default)]
    pub choice: Vec<Choice>,
    #[serde(default)]
    pub ending: Vec<Ending>,
    /// Extra lines for an NPC defined in another file (side stories).
    #[serde(default)]
    pub dialogue: Vec<Dialogue>,
}

/// Talk lines added to an existing NPC from another file. They are checked
/// before the NPC's own lines, in file order.
#[derive(Deserialize, Debug, Clone)]
#[serde(deny_unknown_fields)]
pub struct Dialogue {
    pub npc: String,
    #[serde(default)]
    pub when: Vec<String>,
    pub text: Text,
    #[serde(default)]
    pub effects: Vec<String>,
    #[serde(default)]
    pub once: bool,
}

/// Global settings. Exactly one file must define `[game]`.
#[derive(Deserialize, Debug, Clone)]
#[serde(deny_unknown_fields)]
pub struct GameMeta {
    pub title: String,
    pub start_room: String,
    /// Shown once at the start of a new game, before the first room.
    #[serde(default)]
    pub intro: Text,
    /// Effects applied at the start of a new game (starting items, cutscenes...).
    #[serde(default)]
    pub start: Vec<String>,
    /// Conditions for using DRIVE between districts.
    #[serde(default)]
    pub travel_when: Vec<String>,
    #[serde(default)]
    pub travel_fail: String,
    #[serde(default)]
    pub help: Text,
    /// Replies to commands nobody understood.
    #[serde(default)]
    pub unknown: Text,
    /// The stat shown as the big meter, with a heart (e.g. "notice").
    #[serde(default)]
    pub meter: String,
}

#[derive(Deserialize, Debug, Clone)]
#[serde(deny_unknown_fields)]
pub struct StatDef {
    pub id: String,
    pub label: String,
    #[serde(default)]
    pub start: i64,
    #[serde(default)]
    pub min: i64,
    #[serde(default = "big")]
    pub max: i64,
    /// How the HUD shows it: "bar", "stars", "money", "number" or "" (hidden).
    #[serde(default)]
    pub hud: String,
    /// Hex colour for the HUD, e.g. "ff4fa3".
    #[serde(default)]
    pub color: String,
    /// Print a "+N LABEL" line when it changes.
    #[serde(default)]
    pub announce: bool,
}

fn big() -> i64 {
    1_000_000_000
}

#[derive(Deserialize, Debug, Clone)]
#[serde(deny_unknown_fields)]
pub struct Rank {
    pub stat: String,
    pub at: i64,
    pub title: String,
}

#[derive(Deserialize, Debug, Clone)]
#[serde(deny_unknown_fields)]
pub struct District {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub tagline: String,
    /// The room you arrive in when you DRIVE here.
    pub hub: String,
    /// Conditions for driving here.
    #[serde(default)]
    pub when: Vec<String>,
    #[serde(default)]
    pub fail: String,
    /// Words that name this district in DRIVE TO ...
    #[serde(default)]
    pub words: Vec<String>,
    /// Music mood while you're here (see MUSIC_MOODS in world.rs).
    #[serde(default)]
    pub music: String,
}

#[derive(Deserialize, Debug, Clone)]
#[serde(untagged)]
pub enum Exit {
    To(String),
    Gated {
        to: String,
        #[serde(default)]
        when: Vec<String>,
        #[serde(default)]
        fail: String,
    },
}

impl Exit {
    pub fn to(&self) -> &str {
        match self {
            Exit::To(t) => t,
            Exit::Gated { to, .. } => to,
        }
    }
    pub fn when(&self) -> &[String] {
        match self {
            Exit::To(_) => &[],
            Exit::Gated { when, .. } => when,
        }
    }
    pub fn fail(&self) -> &str {
        match self {
            Exit::To(_) => "",
            Exit::Gated { fail, .. } => fail,
        }
    }
}

#[derive(Deserialize, Debug, Clone)]
#[serde(deny_unknown_fields)]
pub struct Room {
    pub id: String,
    pub district: String,
    pub name: String,
    /// Short label for the mini map.
    pub short: String,
    /// Position on the district's mini map grid: [column, row].
    pub map: [i32; 2],
    pub desc: Text,
    /// Direction -> room, e.g. `north = "motel_lot"` or
    /// `east = { to = "club", when = ["flag:vip"], fail = "Moose shakes his head." }`.
    #[serde(default)]
    pub exits: BTreeMap<String, Exit>,
    /// Items lying here at the start.
    #[serde(default)]
    pub items: Vec<String>,
    /// Extra things you can EXAMINE here: word -> text.
    #[serde(default)]
    pub details: BTreeMap<String, String>,
    #[serde(default)]
    pub safehouse: bool,
    /// Location-card subtitle shown in a cutscene on your first visit.
    #[serde(default)]
    pub card: String,
    /// Effects every time you enter.
    #[serde(default)]
    pub on_enter: Vec<String>,
    /// Effects the first time you enter.
    #[serde(default)]
    pub first_enter: Vec<String>,
    /// Overrides the district's music mood.
    #[serde(default)]
    pub music: String,
}

#[derive(Deserialize, Debug, Clone)]
#[serde(deny_unknown_fields)]
pub struct Item {
    pub id: String,
    pub name: String,
    /// Words that refer to it.
    pub words: Vec<String>,
    pub desc: String,
    /// The line shown when it is lying in a room.
    #[serde(default)]
    pub here: String,
    /// Where it starts, if not listed in a room's `items` (handy for side stories).
    #[serde(default)]
    pub room: String,
    /// Can't be picked up (scenery you can still examine).
    #[serde(default)]
    pub fixed: bool,
    #[serde(default)]
    pub take_text: String,
    /// Conditions for picking it up.
    #[serde(default)]
    pub take_when: Vec<String>,
    #[serde(default)]
    pub take_fail: String,
}

#[derive(Deserialize, Debug, Clone)]
#[serde(deny_unknown_fields)]
pub struct Placement {
    pub room: String,
    #[serde(default)]
    pub when: Vec<String>,
}

#[derive(Deserialize, Debug, Clone)]
#[serde(deny_unknown_fields)]
pub struct Npc {
    pub id: String,
    pub name: String,
    pub words: Vec<String>,
    /// Where they usually are ("" = nowhere until a `moves` entry applies).
    #[serde(default)]
    pub room: String,
    /// Later placements; the first whose conditions hold wins.
    #[serde(default)]
    pub moves: Vec<Placement>,
    #[serde(default)]
    pub desc: String,
    /// Line shown in the room description.
    #[serde(default)]
    pub here: String,
    /// Conversation entries; the first whose conditions hold is used.
    #[serde(default)]
    pub talk: Vec<Talk>,
}

#[derive(Deserialize, Debug, Clone)]
#[serde(deny_unknown_fields)]
pub struct Talk {
    #[serde(default)]
    pub when: Vec<String>,
    pub text: Text,
    #[serde(default)]
    pub effects: Vec<String>,
    /// Only ever said once.
    #[serde(default)]
    pub once: bool,
}

#[derive(Deserialize, Debug, Clone)]
#[serde(deny_unknown_fields)]
pub struct Action {
    pub id: String,
    /// Rooms where this works ("" or empty = anywhere). `district:<id>` also works.
    #[serde(default)]
    pub at: Vec<String>,
    /// Phrases that trigger it, e.g. "steal car". All words must appear in order.
    pub verbs: Vec<String>,
    /// Tap-button label, shown when the action is available.
    #[serde(default)]
    pub button: String,
    #[serde(default)]
    pub when: Vec<String>,
    /// Shown when the verbs match but the conditions don't. Without it the
    /// parser keeps looking for another meaning.
    #[serde(default)]
    pub fail: Text,
    #[serde(default)]
    pub text: Text,
    #[serde(default)]
    pub effects: Vec<String>,
    #[serde(default)]
    pub once: bool,
    /// Higher wins when several actions match equally well.
    #[serde(default)]
    pub priority: i32,
}

#[derive(Deserialize, Debug, Clone)]
#[serde(deny_unknown_fields)]
pub struct Mission {
    pub id: String,
    pub act: u32,
    pub title: String,
    #[serde(default)]
    pub giver: String,
    pub summary: String,
    /// One objective per step.
    pub steps: Vec<String>,
    #[serde(default)]
    pub reward: String,
    #[serde(default)]
    pub on_complete: Vec<String>,
}

#[derive(Deserialize, Debug, Clone)]
#[serde(deny_unknown_fields)]
pub struct Business {
    pub id: String,
    pub name: String,
    pub income: i64,
}

#[derive(Deserialize, Debug, Clone)]
#[serde(deny_unknown_fields)]
pub struct CrewDef {
    pub id: String,
    pub name: String,
    pub role: String,
}

#[derive(Deserialize, Debug, Clone)]
#[serde(deny_unknown_fields)]
pub struct Trigger {
    pub id: String,
    pub when: Vec<String>,
    #[serde(default)]
    pub text: Text,
    #[serde(default)]
    pub effects: Vec<String>,
    /// Fire only once per game (default). Set false for repeating rules.
    #[serde(default = "yes")]
    pub once: bool,
}

fn yes() -> bool {
    true
}

#[derive(Deserialize, Debug, Clone)]
#[serde(deny_unknown_fields)]
pub struct Choice {
    pub id: String,
    pub prompt: Text,
    pub options: Vec<ChoiceOption>,
}

#[derive(Deserialize, Debug, Clone)]
#[serde(deny_unknown_fields)]
pub struct ChoiceOption {
    pub label: String,
    pub verbs: Vec<String>,
    #[serde(default)]
    pub when: Vec<String>,
    #[serde(default)]
    pub text: Text,
    #[serde(default)]
    pub effects: Vec<String>,
}

#[derive(Deserialize, Debug, Clone)]
#[serde(deny_unknown_fields)]
pub struct Ending {
    pub id: String,
    pub title: String,
    pub subtitle: String,
    pub verdict: String,
    /// Cutscene art variant (see web/cutscenes.js).
    #[serde(default)]
    pub art: String,
    #[serde(default)]
    pub text: Text,
}
