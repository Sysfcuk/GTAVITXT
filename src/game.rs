//! Pure game logic for Grand Theft Simp VI.
//!
//! The game knows nothing about canvases or browsers: you feed it a command
//! string and it appends styled lines to its output buffer. That keeps it
//! testable with plain `cargo test`.

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Style {
    Normal,
    Title,
    Lucia,
    Dim,
    Good,
    Warn,
    Ending,
    Echo,
}

#[derive(Clone, Debug)]
pub struct Line {
    pub text: String,
    pub style: Style,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Room {
    Basement,
    Strip,
    Beach,
    Pier,
    GasStation,
    Gym,
    Tattoo,
    Motel,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Dir {
    N,
    S,
    E,
    W,
}

impl Dir {
    fn name(self) -> &'static str {
        match self {
            Dir::N => "north",
            Dir::S => "south",
            Dir::E => "east",
            Dir::W => "west",
        }
    }
}

pub const ALL_ROOMS: [Room; 8] = [
    Room::Basement,
    Room::Strip,
    Room::Beach,
    Room::Pier,
    Room::GasStation,
    Room::Gym,
    Room::Tattoo,
    Room::Motel,
];

/// Effect events for the renderer, as bit flags (see `Game::take_fx`).
pub const FX_SIMP: u32 = 1;
pub const FX_MOVE: u32 = 2;
pub const FX_ENDING: u32 = 4;
pub const FX_FINALE: u32 = 8;

/// Cutscene IDs, played by the browser (see `web/cutscenes.js`).
pub mod cut {
    pub const INTRO: u32 = 1;
    pub const STRIP: u32 = 2;
    pub const BEACH: u32 = 3;
    pub const ROSES: u32 = 4;
    pub const TATTOO: u32 = 5;
    pub const POEM: u32 = 6;
    pub const WORKOUT: u32 = 7;
    pub const SHRINE: u32 = 8;
    pub const READY: u32 = 9;
    pub const DOOR: u32 = 10;
    pub const GAS: u32 = 11;
    pub const MOTEL: u32 = 12;
    /// Endings are ENDING_BASE + ending index.
    pub const ENDING_BASE: u32 = 20;
}

impl Room {
    pub fn index(self) -> usize {
        ALL_ROOMS.iter().position(|&r| r == self).unwrap()
    }

    /// Neighbouring rooms with the direction word that leads to each.
    pub fn neighbors(self) -> Vec<(&'static str, Room)> {
        self.exits().iter().map(|&(d, r)| (d.name(), r)).collect()
    }

    pub fn name(self) -> &'static str {
        match self {
            Room::Basement => "Mom's Basement",
            Room::Strip => "The Vice Strip",
            Room::Beach => "Vice Beach",
            Room::Pier => "Pelican Pier",
            Room::GasStation => "Gas 'n' Gulp",
            Room::Gym => "Iron Flamingo Gym",
            Room::Tattoo => "Regret Ink Tattoo",
            Room::Motel => "Motel Flamingo",
        }
    }

    fn exits(self) -> &'static [(Dir, Room)] {
        match self {
            Room::Basement => &[(Dir::N, Room::Strip)],
            Room::Strip => &[
                (Dir::N, Room::Beach),
                (Dir::S, Room::Basement),
                (Dir::E, Room::GasStation),
                (Dir::W, Room::Tattoo),
            ],
            Room::Beach => &[(Dir::S, Room::Strip), (Dir::E, Room::Pier)],
            Room::Pier => &[(Dir::W, Room::Beach)],
            Room::GasStation => &[
                (Dir::W, Room::Strip),
                (Dir::E, Room::Motel),
                (Dir::S, Room::Gym),
            ],
            Room::Gym => &[(Dir::N, Room::GasStation)],
            Room::Tattoo => &[(Dir::E, Room::Strip)],
            Room::Motel => &[(Dir::W, Room::GasStation)],
        }
    }

    fn description(self) -> &'static str {
        match self {
            Room::Basement => "Your bedroom, office, gaming den and emotional support bunker. \
                Every wall is covered in blurry photos of Lucia, printed off the fan forum. \
                Above the gaming chair hangs a corkboard of red string and sticky notes: THE PLAN. \
                Stairs lead north, up and out into the humid Leonida air.",
            Room::Strip => "Neon. Palm trees. A convertible drives past blasting synthwave. \
                A Florida Man is wrestling an alligator in the middle of the road, and honestly he's winning. \
                Everyone here is plotting a heist. You are plotting how to get noticed by Lucia.",
            Room::Beach => "White sand, turquoise water, and approximately four hundred influencers filming \
                the same sunset. Some scraggly dune grass grows along the boardwalk. \
                A pier stretches out to the east.",
            Room::Pier => "A creaky wooden pier. An old fisherman sits at the end, staring at the horizon like \
                a man who once loved someone and never told her. Seagulls watch you with contempt. \
                It's quiet. A good place to write.",
            Room::GasStation => "A fluorescent-lit gas station convenience store. A tired clerk stands behind \
                the counter next to a bucket of suspiciously cheap roses. A fridge hums with SIMP ENERGY drinks. \
                Body spray called 'Eau de Vice' sits on a rack. \
                A door leads south to a gym, and the motel's neon sign glows to the east.",
            Room::Gym => "The Iron Flamingo. It smells like protein powder and ambition. \
                A gym bro is doing curls in the squat rack and maintaining eye contact with himself in the mirror.",
            Room::Tattoo => "A tattoo parlor with a flickering 'WALK-INS WELCOME (NO REFUNDS)' sign. \
                The artist, a guy named Shaky Dale, waves at you with a tattoo gun. His hand will not stop trembling.",
            Room::Motel => "The parking lot of the Motel Flamingo. Room 6 -- yes, SIX, VI, it's a sign -- \
                has its light on. You can hear two voices inside. One of them is HER. \
                The other one sounds like a guy named Jason. You choose not to think about that.",
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Item {
    Phone,
    PiggyBank,
    Roses,
    SimpEnergy,
    BodySpray,
    Poster,
    Pen,
    Poem,
    Sunglasses,
}

impl Item {
    fn name(self) -> &'static str {
        match self {
            Item::Phone => "a cracked phone",
            Item::PiggyBank => "a piggy bank",
            Item::Roses => "a bouquet of gas station roses",
            Item::SimpEnergy => "a can of SIMP ENERGY",
            Item::BodySpray => "a can of Eau de Vice body spray",
            Item::Poster => "a poster of Lucia",
            Item::Pen => "a chewed pen",
            Item::Poem => "a love poem",
            Item::Sunglasses => "some sandy sunglasses",
        }
    }

    fn floor_text(self) -> &'static str {
        match self {
            Item::Phone => "Your cracked phone is charging on the desk.",
            Item::PiggyBank => "A piggy bank labeled 'LUCIA FUND' sits on the shelf.",
            Item::Poster => "A promotional poster of Lucia is taped to the window.",
            Item::Pen => "A chewed pen hangs from the counter on a string.",
            Item::Sunglasses => "A pair of sunglasses pokes out of the sand.",
            _ => "Something is lying here.",
        }
    }

    fn examine(self) -> &'static str {
        match self {
            Item::Phone => "The screen is cracked in the exact shape of a broken heart. \
                Your browser has one tab open: Lucia's page. Try REFRESH.",
            Item::PiggyBank => "It rattles. You've fed it every day since you first saw Lucia. \
                The label says 'LUCIA FUND'. Try SMASH PIGGY.",
            Item::Roses => "Twelve roses, slightly wilted, $15. They smell faintly of gasoline. Perfect.",
            Item::SimpEnergy => "'SIMP ENERGY: 400mg caffeine, 0mg self-respect.' Try DRINK.",
            Item::BodySpray => "'Eau de Vice: Smell like a man who has a plan.' Try SPRAY or USE.",
            Item::Poster => "Lucia, looking like she's about to commit three felonies and pay none of the consequences. \
                It would look great above your gaming chair. Try BUILD SHRINE in the basement.",
            Item::Pen => "Chewed by countless gas station customers. Ink: mostly. Try WRITE POEM somewhere quiet.",
            Item::Poem => "'Lucia, Lucia, my heart is a ruin-a / I'd wait a hundred years for you-a.' \
                It is, objectively, a poem.",
            Item::Sunglasses => "Gas station aviators, slightly sandy. Try WEAR them.",
        }
    }

    fn from_word(w: &str) -> Option<Item> {
        Some(match w {
            "phone" | "cellphone" | "cell" | "iphone" | "smartphone" => Item::Phone,
            "piggy" | "pig" | "bank" | "piggybank" => Item::PiggyBank,
            "rose" | "roses" | "flowers" | "flower" | "bouquet" => Item::Roses,
            "drink" | "energy" | "simpenergy" | "can" | "soda" => Item::SimpEnergy,
            "spray" | "bodyspray" | "eau" | "cologne" | "perfume" | "deodorant" => Item::BodySpray,
            "poster" | "picture" => Item::Poster,
            "pen" => Item::Pen,
            "poem" | "letter" => Item::Poem,
            "sunglasses" | "glasses" | "shades" | "aviators" => Item::Sunglasses,
            _ => return None,
        })
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
enum Mode {
    Playing,
    Finale,
    Over,
}

pub const ENDINGS: [&str; 7] = [
    "FRIEND ZONE: VICE CITY EDITION",
    "MAIN CHARACTER OF THE INTERNET",
    "PERMANENT MISTAKE",
    "500 FEET",
    "HEALED",
    "GRASS TOUCHER",
    "STILL WAITING",
];

pub const SIMP_REQUIRED: i32 = 75;

pub struct Game {
    pub room: Room,
    pub simp: i32,
    pub cash: i32,
    inv: Vec<Item>,
    floor: Vec<(Room, Item)>,
    mode: Mode,
    rng: u64,
    pub turns: u32,
    waits: u32,
    refreshes: u32,
    simp_cmds: u32,
    crimes: u32,
    piggy_smashed: bool,
    dug: bool,
    tattoo: bool,
    shrine: bool,
    swole: bool,
    wearing_shades: bool,
    sprayed: bool,
    drank: bool,
    talked: [bool; 5],
    pub endings_found: Vec<usize>,
    pub out: Vec<Line>,
    visited: [bool; 8],
    fx: u32,
    cutscenes: Vec<u32>,
}

fn clean(input: &str) -> Vec<String> {
    const FILLER: &[&str] = &["the", "a", "an", "to", "at", "with", "my", "some", "on", "her", "for", "of", "in", "into"];
    input
        .to_lowercase()
        .split(|c: char| !c.is_ascii_alphanumeric() && c != '?')
        .filter(|w| !w.is_empty() && !FILLER.contains(w))
        .map(|w| w.to_string())
        .collect()
}

impl Game {
    pub fn new(seed: u64) -> Self {
        let mut g = Game {
            room: Room::Basement,
            simp: 0,
            cash: 0,
            inv: Vec::new(),
            floor: Vec::new(),
            mode: Mode::Playing,
            rng: seed | 1,
            turns: 0,
            waits: 0,
            refreshes: 0,
            simp_cmds: 0,
            crimes: 0,
            piggy_smashed: false,
            dug: false,
            tattoo: false,
            shrine: false,
            swole: false,
            wearing_shades: false,
            sprayed: false,
            drank: false,
            talked: [false; 5],
            endings_found: Vec::new(),
            out: Vec::new(),
            visited: [false; 8],
            fx: 0,
            cutscenes: Vec::new(),
        };
        g.reset_world();
        g.intro();
        g
    }

    fn reset_world(&mut self) {
        self.room = Room::Basement;
        self.simp = 0;
        self.cash = 0;
        self.inv.clear();
        self.floor = vec![
            (Room::Basement, Item::Phone),
            (Room::Basement, Item::PiggyBank),
            (Room::GasStation, Item::Poster),
            (Room::GasStation, Item::Pen),
            (Room::Beach, Item::Sunglasses),
        ];
        self.mode = Mode::Playing;
        self.turns = 0;
        self.waits = 0;
        self.refreshes = 0;
        self.simp_cmds = 0;
        self.crimes = 0;
        self.piggy_smashed = false;
        self.dug = false;
        self.tattoo = false;
        self.shrine = false;
        self.swole = false;
        self.wearing_shades = false;
        self.sprayed = false;
        self.drank = false;
        self.talked = [false; 5];
        self.visited = [false; 8];
        self.visited[Room::Basement.index()] = true;
        self.fx |= FX_MOVE;
    }

    pub fn visited(&self, room: Room) -> bool {
        self.visited[room.index()]
    }

    /// The next queued cutscene ID, or 0 if none.
    pub fn take_cutscene(&mut self) -> u32 {
        if self.cutscenes.is_empty() {
            0
        } else {
            self.cutscenes.remove(0)
        }
    }

    /// Effect events since the last call, as FX_* bit flags.
    pub fn take_fx(&mut self) -> u32 {
        std::mem::take(&mut self.fx)
    }

    /// Short names of carried items for the HUD.
    pub fn inventory_labels(&self) -> Vec<&'static str> {
        let mut v: Vec<&'static str> = self
            .inv
            .iter()
            .map(|i| match i {
                Item::Phone => "Phone",
                Item::PiggyBank => "Piggy bank",
                Item::Roses => "Roses",
                Item::SimpEnergy => "SIMP ENERGY",
                Item::BodySpray => "Eau de Vice",
                Item::Poster => "Lucia poster",
                Item::Pen => "Pen",
                Item::Poem => "Love poem",
                Item::Sunglasses => "Sunglasses",
            })
            .collect();
        if self.tattoo {
            v.push("LUCIA tattoo");
        }
        v
    }

    pub fn is_over(&self) -> bool {
        self.mode == Mode::Over
    }

    /// The exits from the current room, as direction words ("north", ...).
    /// Empty outside normal play.
    pub fn exits(&self) -> Vec<&'static str> {
        if self.mode != Mode::Playing {
            return Vec::new();
        }
        self.room.exits().iter().map(|(d, _)| d.name()).collect()
    }

    /// Context-sensitive commands for tap-to-play buttons, most useful first.
    pub fn suggestions(&self) -> Vec<String> {
        let mut s: Vec<&str> = Vec::new();
        match self.mode {
            Mode::Over => return vec!["RESTART".into(), "ENDINGS".into()],
            Mode::Finale => {
                if self.has(Item::Roses) {
                    s.push("GIVE ROSES");
                }
                if self.has(Item::Poem) {
                    s.push("READ POEM");
                }
                if self.tattoo {
                    s.push("SHOW TATTOO");
                }
                s.push("PROPOSE");
                s.push("LEAVE");
                return s.into_iter().map(String::from).collect();
            }
            Mode::Playing => {}
        }
        for &(r, i) in &self.floor {
            if r == self.room {
                s.push(match i {
                    Item::Phone => "TAKE PHONE",
                    Item::PiggyBank => "TAKE PIGGY BANK",
                    Item::Poster => "TAKE POSTER",
                    Item::Pen => "TAKE PEN",
                    Item::Sunglasses => "TAKE SUNGLASSES",
                    _ => continue,
                });
            }
        }
        match self.room {
            Room::Basement => {
                if self.has(Item::Poster) && !self.shrine {
                    s.push("BUILD SHRINE");
                }
            }
            Room::Strip => s.push("TALK"),
            Room::Beach => {
                if !self.dug {
                    s.push("DIG");
                }
                s.push("TOUCH GRASS");
            }
            Room::Pier => {
                if self.has(Item::Pen) && !self.has(Item::Poem) {
                    s.push("WRITE POEM");
                }
                s.push("TALK");
                s.push("FISH");
            }
            Room::GasStation => {
                if !self.has(Item::Roses) {
                    s.push("BUY ROSES");
                }
                if !self.has(Item::SimpEnergy) && !self.drank {
                    s.push("BUY SIMP ENERGY");
                }
                if !self.has(Item::BodySpray) {
                    s.push("BUY BODY SPRAY");
                }
                s.push("TALK");
            }
            Room::Gym => {
                if !self.swole {
                    s.push("WORKOUT");
                }
                s.push("TALK");
            }
            Room::Tattoo => {
                if !self.tattoo {
                    s.push("TATTOO");
                }
                s.push("TALK");
            }
            Room::Motel => s.push("KNOCK"),
        }
        if !self.piggy_smashed && (self.has(Item::PiggyBank) || self.here(Item::PiggyBank)) {
            s.push("SMASH PIGGY BANK");
        }
        if self.has(Item::SimpEnergy) {
            s.push("DRINK SIMP ENERGY");
        }
        if self.has(Item::Sunglasses) && !self.wearing_shades {
            s.push("WEAR SUNGLASSES");
        }
        if self.has(Item::BodySpray) && !self.sprayed {
            s.push("SPRAY");
        }
        if self.has(Item::Phone) {
            s.push("REFRESH");
        }
        s.extend(["PLAN", "SIMP", "INVENTORY", "STATS", "WAIT", "HELP"]);
        s.into_iter().map(String::from).collect()
    }

    // ---------------------------------------------------------------- output

    fn say(&mut self, style: Style, text: &str) {
        for l in text.split('\n') {
            self.out.push(Line { text: l.to_string(), style });
        }
    }
    fn p(&mut self, text: &str) {
        self.say(Style::Normal, text);
    }
    fn blank(&mut self) {
        self.say(Style::Normal, "");
    }

    fn rand(&mut self, n: usize) -> usize {
        // xorshift64
        let mut x = self.rng;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.rng = x;
        (x % n as u64) as usize
    }

    fn pick<'a>(&mut self, opts: &[&'a str]) -> &'a str {
        let i = self.rand(opts.len());
        opts[i]
    }

    fn add_simp(&mut self, amount: i32) {
        let before = self.simp;
        self.simp = (self.simp + amount).clamp(0, 100);
        let gained = self.simp - before;
        if gained > 0 {
            self.fx |= FX_SIMP;
            let msg = format!("[ SIMP METER +{}%  ->  {}% ]", gained, self.simp);
            self.say(Style::Good, &msg);
            if before < SIMP_REQUIRED && self.simp >= SIMP_REQUIRED {
                self.cutscenes.push(cut::READY);
                self.say(
                    Style::Lucia,
                    "Your simp aura is now visible from space. You feel a pull toward Room 6 at the Motel Flamingo...",
                );
            }
        }
    }

    fn has(&self, item: Item) -> bool {
        self.inv.contains(&item)
    }

    fn remove(&mut self, item: Item) {
        self.inv.retain(|&i| i != item);
    }

    fn here(&self, item: Item) -> bool {
        self.floor.iter().any(|&(r, i)| r == self.room && i == item)
    }

    // ----------------------------------------------------------------- intro

    fn intro(&mut self) {
        self.cutscenes.push(cut::INTRO);
        self.say(Style::Lucia, "  ================================");
        self.say(Style::Lucia, "      G R A N D   T H E F T");
        self.say(Style::Title, "         S  I  M  P    V I");
        self.say(Style::Lucia, "  ================================");
        self.say(Style::Dim, "   a text adventure in Leonida");
        self.say(Style::Dim, "   (unofficial fan parody)");
        self.blank();
        self.p(
            "Vice City, Leonida. Land of crime, chaos and opportunity. \
             Everyone here has a plan: a heist, a score, one last big job.",
        );
        self.blank();
        self.p(
            "You have a plan too. Not a heist. Not a score. You have no interest in crime of any kind. \
             Your plan is called OPERATION: NOTICE ME, and it has exactly one purpose:",
        );
        self.blank();
        self.say(Style::Lucia, "SIMPING FOR LUCIA.");
        self.blank();
        self.p(&format!(
            "Your simp meter is at 0%. Lucia doesn't notice anyone below {}%. Fix that.",
            SIMP_REQUIRED
        ));
        self.say(Style::Dim, "Type PLAN to see the plan. Type HELP if you're lost. Type anything else if you're down bad.");
        self.blank();
        self.look();
        self.blank();
    }

    // -------------------------------------------------------------- commands

    pub fn command(&mut self, raw: &str) {
        let raw = raw.trim();
        if raw.is_empty() {
            return;
        }
        self.say(Style::Echo, &format!("> {}", raw));
        let words = clean(raw);
        if words.is_empty() {
            self.p("You make a noise that is not a word. A nearby seagull makes the same noise back.");
            self.blank();
            return;
        }
        match self.mode {
            Mode::Over => self.over_command(&words),
            Mode::Finale => self.finale_command(&words),
            Mode::Playing => {
                self.turns += 1;
                self.play_command(&words);
            }
        }
        self.blank();
    }

    fn over_command(&mut self, words: &[String]) {
        match words[0].as_str() {
            "restart" | "again" | "yes" | "y" | "replay" | "new" => self.restart(),
            "endings" | "stats" | "score" => self.show_endings(),
            _ => self.say(Style::Dim, "The game is over. Type RESTART to simp again, or ENDINGS to see your collection."),
        }
    }

    fn restart(&mut self) {
        self.reset_world();
        self.cutscenes.push(cut::INTRO);
        self.out.push(Line { text: String::new(), style: Style::Normal });
        self.say(Style::Lucia, "--- NEW GAME (the simping never truly ends) ---");
        self.blank();
        self.look();
    }

    fn play_command(&mut self, w: &[String]) {
        let verb = w[0].as_str();
        let rest: Vec<&str> = w[1..].iter().map(|s| s.as_str()).collect();
        let obj = rest.first().copied().unwrap_or("");
        let target_item = rest.iter().find_map(|x| Item::from_word(x));

        match verb {
            "help" | "h" | "?" | "commands" => self.help(),
            "look" | "l" => {
                if rest.is_empty() || obj == "around" {
                    self.look()
                } else {
                    self.examine(&rest)
                }
            }
            "examine" | "x" | "inspect" | "read" | "check" => {
                if verb == "check" && (obj == "phone" || obj == "page" || obj == "forum" || obj == "socials") {
                    self.refresh();
                } else {
                    self.examine(&rest)
                }
            }
            "n" | "north" => self.go(Dir::N),
            "s" | "south" => self.go(Dir::S),
            "e" | "east" => self.go(Dir::E),
            "w" | "west" => self.go(Dir::W),
            "u" | "up" | "out" | "outside" | "exit" | "leave" => {
                if self.room == Room::Basement {
                    self.go(Dir::N)
                } else if verb == "leave" || verb == "exit" {
                    self.p("Leave? Leave Vice City? Leave HER? Absolutely not. (Try a direction: N, S, E, W.)")
                } else {
                    self.p("You're already outside. You're always outside now. Mom changed the basement lock.")
                }
            }
            "d" | "down" | "home" | "basement" => {
                if self.room == Room::Strip {
                    self.go(Dir::S)
                } else {
                    self.p("Your basement is just south of the Vice Strip.")
                }
            }
            "go" | "walk" | "run" | "head" | "move" | "travel" => match obj {
                "n" | "north" => self.go(Dir::N),
                "s" | "south" => self.go(Dir::S),
                "e" | "east" => self.go(Dir::E),
                "w" | "west" => self.go(Dir::W),
                "up" | "out" | "outside" if self.room == Room::Basement => self.go(Dir::N),
                "" => self.p("Go where? (N, S, E or W)"),
                _ => self.p("Pick a direction: NORTH, SOUTH, EAST or WEST. Your heart already knows the way."),
            },
            "i" | "inv" | "inventory" | "items" | "bag" | "pockets" => self.inventory(),
            "stats" | "score" | "status" | "meter" => self.stats(),
            "endings" => self.show_endings(),
            "plan" | "board" | "corkboard" | "todo" | "notes" | "list" | "operation" => self.plan(),
            "take" | "get" | "grab" | "pick" | "steal" | "loot" | "collect" => {
                if verb == "steal" && target_item.is_none() {
                    self.crime();
                } else {
                    self.take(target_item, &rest)
                }
            }
            "drop" | "throw" | "discard" => self.drop(target_item),
            "smash" | "break" | "shatter" | "open" | "crack" => self.smash(target_item),
            "buy" | "purchase" | "pay" => self.buy(target_item, &rest),
            "dig" | "search" => self.dig(),
            "talk" | "speak" | "chat" | "ask" | "greet" | "hi" | "hello" => self.talk(),
            "drink" | "chug" | "sip" => self.drink(target_item),
            "wear" | "equip" | "don" => self.wear(target_item),
            "spray" => self.spray(),
            "use" => self.use_item(target_item),
            "write" | "compose" => self.write(),
            "workout" | "lift" | "exercise" | "train" | "curl" | "pump" | "bench" | "squat" | "gym" => self.workout(),
            "tattoo" | "ink" => self.get_tattoo(),
            "build" | "make" | "shrine" | "pray" | "worship" | "hang" | "place" | "put" => self.shrine(verb, &rest),
            "refresh" | "reload" | "f5" | "browse" | "scroll" => self.refresh(),
            "call" | "text" | "dm" | "message" | "tweet" | "post" => self.call(),
            "simp" | "swoon" | "sigh" | "dream" | "daydream" | "fantasize" | "love" => self.simp_cmd(),
            "lucia" => self.p("You whisper her name. A seagull hears you. The seagull is disappointed in you."),
            "jason" => self.p("We don't talk about Jason."),
            "wait" | "z" | "sleep" | "rest" => self.wait(),
            "touch" | "grass" => self.touch(&rest),
            "knock" | "enter" | "door" => self.knock(),
            "fish" => self.fish(),
            "dance" => self.p("You do a little dance. In your head, Lucia is watching. In reality, a pelican is."),
            "flex" | "pose" => {
                if self.swole {
                    self.p("You flex. A single tourist claps. You dedicate it to Lucia.")
                } else {
                    self.p("You flex. Nothing happens. Maybe hit the gym first.")
                }
            }
            "cry" | "sob" => self.p("You shed a single tear. It reflects the neon lights beautifully. Lucia would never know."),
            "rob" | "shoot" | "kill" | "murder" | "punch" | "fight" | "attack" | "carjack" | "jack" | "heist"
            | "stab" | "gun" | "weapon" | "crime" | "wanted" | "hijack" | "mug" | "drive" | "car" | "hotwire"
            | "explode" | "bomb" => self.crime(),
            "restart" => self.restart(),
            "quit" | "q" => self.p(
                "There is no quitting. Simps never quit. That's the whole problem. (Or type RESTART.)",
            ),
            "kiss" | "hug" | "propose" | "marry" => {
                if self.room == Room::Motel {
                    self.knock()
                } else {
                    self.p("You pucker up at nobody in particular. A passing tourist takes a photo. Not of you -- of the alligator behind you.")
                }
            }
            _ => {
                let msg = self.pick(&[
                    "That's not simping. Try something simpier. (Type HELP.)",
                    "You try that, but your brain auto-corrects it to 'think about Lucia'. (Type HELP.)",
                    "I don't understand that, but Lucia would. Probably. (Type HELP.)",
                    "Unknown command. Have you tried simping? (Type HELP.)",
                ]);
                self.say(Style::Dim, msg);
            }
        }
    }

    fn help(&mut self) {
        self.say(Style::Title, "SIMP MANUAL");
        self.p("Move:      N, S, E, W  (or GO NORTH, etc.)");
        self.p("Look:      LOOK, EXAMINE <thing>, INVENTORY (I)");
        self.p("Things:    TAKE, DROP, USE, BUY, SMASH, DRINK, WEAR");
        self.p("People:    TALK");
        self.p("Feelings:  SIMP, WAIT, WRITE, REFRESH, and more");
        self.p("Progress:  PLAN, STATS, ENDINGS, RESTART");
        self.say(
            Style::Dim,
            "Crime is technically possible in this game. It just doesn't work. You're too busy simping.",
        );
    }

    fn look(&mut self) {
        let room = self.room;
        self.say(Style::Title, &format!("== {} ==", room.name()));
        self.p(room.description());
        // extra state-dependent details
        if room == Room::Basement && self.shrine {
            self.say(Style::Lucia, "Above your gaming chair hangs your shrine to Lucia, lit by an RGB strip on 'breathing' mode.");
        }
        if room == Room::Beach && self.dug {
            self.p("There's a hole where you dug up someone's lost cash. Finders keepers.");
        }
        let items: Vec<Item> = self
            .floor
            .iter()
            .filter(|&&(r, _)| r == room)
            .map(|&(_, i)| i)
            .collect();
        for i in items {
            self.p(i.floor_text());
        }
        let exits: Vec<&str> = room.exits().iter().map(|(d, _)| d.name()).collect();
        self.say(Style::Dim, &format!("Exits: {}", exits.join(", ")));
    }

    fn go(&mut self, d: Dir) {
        let dest = self.room.exits().iter().find(|(dir, _)| *dir == d).map(|&(_, r)| r);
        match dest {
            Some(r) => {
                self.room = r;
                if !self.visited[r.index()] {
                    match r {
                        Room::Strip => self.cutscenes.push(cut::STRIP),
                        Room::Beach => self.cutscenes.push(cut::BEACH),
                        Room::GasStation => self.cutscenes.push(cut::GAS),
                        Room::Motel => self.cutscenes.push(cut::MOTEL),
                        _ => {}
                    }
                }
                self.visited[r.index()] = true;
                self.fx |= FX_MOVE;
                self.look();
                if r == Room::Motel && self.simp >= SIMP_REQUIRED {
                    self.say(Style::Lucia, "Your heart is pounding. You could KNOCK on the door of Room 6...");
                }
            }
            None => {
                let msg = self.pick(&[
                    "You can't go that way. Much like your chances with Lucia.",
                    "A wall. Even the wall has more rizz than you.",
                    "That way is blocked by a Florida Man and his emotional support alligator.",
                    "You can't go that way. Lucia isn't that way. Nothing is that way.",
                ]);
                self.p(msg);
            }
        }
    }

    fn inventory(&mut self) {
        if self.inv.is_empty() {
            self.p("You are carrying nothing but feelings.");
        } else {
            self.p("You are carrying:");
            let names: Vec<&str> = self.inv.iter().map(|i| i.name()).collect();
            for n in names {
                self.p(&format!("  - {}", n));
            }
        }
        if self.tattoo {
            self.p("  - a fresh LUCIA tattoo (permanent)");
        }
        self.p(&format!("Cash: ${}", self.cash));
    }

    fn stats(&mut self) {
        let filled = (self.simp / 10) as usize;
        let bar = format!("[{}{}]", "#".repeat(filled), "-".repeat(10 - filled));
        self.say(Style::Lucia, &format!("SIMP METER {} {}%", bar, self.simp));
        self.p(&format!("Cash: ${}   Turns wasted: {}", self.cash, self.turns));
        self.p(&format!("Page refreshes: {}   Crimes attempted (and failed): {}", self.refreshes, self.crimes));
        let rank = match self.simp {
            0..=9 => "Normal Person (gross)",
            10..=29 => "Casual Admirer",
            30..=49 => "Reply Guy",
            50..=74 => "Certified Down Bad",
            75..=94 => "Professional Simp",
            _ => "LEGENDARY SIMP OF LEONIDA",
        };
        self.p(&format!("Rank: {}", rank));
        self.p(&format!("Endings found: {}/{}", self.endings_found.len(), ENDINGS.len()));
    }

    fn show_endings(&mut self) {
        self.say(Style::Title, &format!("ENDINGS FOUND: {}/{}", self.endings_found.len(), ENDINGS.len()));
        for (i, name) in ENDINGS.iter().enumerate() {
            if self.endings_found.contains(&i) {
                self.say(Style::Lucia, &format!("  * {}", name));
            } else {
                self.say(Style::Dim, "  * ???");
            }
        }
    }

    fn plan(&mut self) {
        if self.room == Room::Basement {
            self.p("You study the corkboard. Red string connects everything to one blurry photo of Lucia.");
        } else {
            self.p("You open the backup copy of the plan in your notes app.");
        }
        self.say(Style::Title, "OPERATION: NOTICE ME");
        let steps: [(bool, &str); 8] = [
            (self.piggy_smashed || self.dug, "Fund the operation (that piggy bank... and the beach?)"),
            (self.has(Item::Roses), "Flowers. Women love flowers. (Gas 'n' Gulp)"),
            (self.has(Item::Poem), "Words from the heart (somewhere quiet, with a pen)"),
            (self.tattoo, "Prove eternal commitment (Regret Ink Tattoo)"),
            (self.shrine, "Build a shrine (needs a poster of her)"),
            (self.swole, "Get swole for her (Iron Flamingo Gym)"),
            (self.sprayed, "Smell irresistible (body spray, Gas 'n' Gulp)"),
            (self.simp >= SIMP_REQUIRED, "Reach peak simp, then KNOCK on Room 6, Motel Flamingo"),
        ];
        for (done, text) in steps {
            let line = format!("  [{}] {}", if done { "x" } else { " " }, text);
            self.say(if done { Style::Good } else { Style::Normal }, &line);
        }
        self.say(Style::Dim, &format!("Simp meter: {}% of {}% required.", self.simp, SIMP_REQUIRED));
    }

    fn examine(&mut self, rest: &[&str]) {
        if rest.is_empty() {
            self.p("Examine what?");
            return;
        }
        if matches!(rest[0], "plan" | "board" | "corkboard" | "string" | "notes" | "operation") {
            self.plan();
            return;
        }
        let item = rest.iter().find_map(|x| Item::from_word(x));
        if let Some(i) = item {
            if self.has(i) || self.here(i) {
                self.p(i.examine());
                return;
            }
        }
        let w = rest[0];
        let text = match (self.room, w) {
            (_, "tattoo") if self.tattoo => {
                "It says LUCIA in big swoopy letters. Probably. It's hard to read upside-down, and Shaky Dale was shaking a lot."
            }
            (_, "me" | "self" | "myself") => "You look like a person who has a plan. The plan is simping.",
            (_, "lucia") => "She's not here. She's never here. That's what makes it so powerful.",
            (Room::Strip, "man" | "florida" | "alligator" | "gator") => {
                "The Florida Man has the alligator in a headlock. The alligator looks at you as if to say 'help'. You look back as if to say 'have you met Lucia?'"
            }
            (Room::GasStation, "clerk") => "The clerk has the thousand-yard stare of someone who has sold roses to many, many simps.",
            (Room::GasStation, "fridge") => "SIMP ENERGY, $5. The fridge light flickers in a heart shape. Maybe.",
            (Room::GasStation, "bucket") => "Roses. $15 a bunch. A sign says 'FOR HER (WHOEVER SHE IS)'.",
            (Room::Pier, "fisherman" | "man" | "old") => "He's wearing a faded t-shirt that says 'I SIMPED IN '87'. He has seen things.",
            (Room::Gym, "bro" | "guy" | "mirror") => "His shirt says 'DO YOU EVEN SIMP'. Respect.",
            (Room::Tattoo, "dale" | "artist" | "gun") => "Shaky Dale's hand vibrates like a phone on silent. His portfolio is mostly apologies.",
            (Room::Motel, "door" | "room" | "6" | "light") => "Room 6. VI. Destiny. You could KNOCK.",
            (Room::Beach, "grass" | "dune") => "Real grass. Touchable grass. Some say it cures simping. You'd have to TOUCH GRASS to find out.",
            (Room::Basement, "chair") => "Your gaming chair. It's seen your highest highs and your lowest left-on-read lows.",
            (Room::Basement, "walls" | "screenshots" | "wall") => "Photo #2,047: Lucia, blurry, taken from very far away by someone on the fan forum. You know every pixel.",
            (Room::Basement, "shrine") if self.shrine => "It's beautiful. Your mom says it's 'a lot'. Your mom doesn't understand art.",
            _ => "You don't see anything special about that. Nothing is special unless it's Lucia.",
        };
        self.p(text);
    }

    fn take(&mut self, item: Option<Item>, rest: &[&str]) {
        if rest.first() == Some(&"all") || rest.first() == Some(&"everything") {
            let room = self.room;
            let items: Vec<Item> = self.floor.iter().filter(|&&(r, _)| r == room).map(|&(_, i)| i).collect();
            if items.is_empty() {
                self.p("There's nothing here to take. Except your chances. Those were taken long ago.");
            }
            for i in items {
                self.take(Some(i), &[]);
            }
            return;
        }
        match item {
            Some(i) if self.here(i) => {
                let room = self.room;
                self.floor.retain(|&(r, x)| !(r == room && x == i));
                self.inv.push(i);
                let msg = match i {
                    Item::Poster => "You peel the Lucia poster off the window. The clerk sees you. The clerk does not care.",
                    Item::Pen => "You yank the pen off its string. The string has seen worse.",
                    Item::Phone => "You unplug your phone. 3% battery. Enough to refresh Lucia's page a few more times.",
                    Item::Sunglasses => "You dig out the sunglasses. They're cheap aviators. They're perfect.",
                    _ => "Taken.",
                };
                self.p(msg);
            }
            Some(i) if self.has(i) => self.p("You already have that. Calm down."),
            Some(Item::Roses | Item::SimpEnergy | Item::BodySpray) if self.room == Room::GasStation => {
                self.p("The clerk clears their throat. 'You gotta BUY that, man.'")
            }
            Some(_) => self.p("You don't see that here."),
            None => {
                if rest.contains(&"grass") {
                    self.touch(&["grass"]);
                } else if rest.contains(&"lucia") {
                    self.p("She's not an item. She's a QUEEN. (She's also not here.)");
                } else if rest.is_empty() {
                    self.p("Take what?");
                } else {
                    self.p("You can't take that.");
                }
            }
        }
    }

    fn drop(&mut self, item: Option<Item>) {
        match item {
            Some(i) if self.has(i) => {
                self.remove(i);
                self.floor.push((self.room, i));
                self.p("Dropped. You'll come back for it. Probably.");
            }
            _ => self.p("You don't have that."),
        }
    }

    fn smash(&mut self, item: Option<Item>) {
        match item {
            Some(Item::PiggyBank) if self.has(Item::PiggyBank) || self.here(Item::PiggyBank) => {
                self.remove(Item::PiggyBank);
                self.floor.retain(|&(_, i)| i != Item::PiggyBank);
                self.piggy_smashed = true;
                self.cash += 45;
                self.p("CRASH. Ceramic everywhere. Inside: $45 and a note in your own handwriting:");
                self.say(Style::Lucia, "'For Lucia. Whatever she needs. Even if she never knows.'");
                self.p("You wrote that last Tuesday. Now the money fulfils its destiny. (+$45)");
            }
            Some(Item::Phone) => self.p("Smash your phone? How would you refresh Lucia's page? Are you insane?"),
            Some(_) => self.p("Violence is not the answer. Simping is the answer."),
            None => self.crime(),
        }
    }

    fn buy(&mut self, item: Option<Item>, rest: &[&str]) {
        if self.room == Room::Tattoo && (rest.contains(&"tattoo") || rest.is_empty()) {
            self.get_tattoo();
            return;
        }
        if self.room != Room::GasStation {
            self.p("There's nothing for sale here. Try the Gas 'n' Gulp, east of the Strip.");
            return;
        }
        let (price, simp, msg) = match item {
            Some(Item::Roses) => (15, 10, "You buy a bouquet of gas station roses. The clerk says 'for her?' You say 'for HER.' The clerk understands."),
            Some(Item::SimpEnergy) => (5, 0, "You buy a SIMP ENERGY. The can is warm, somehow."),
            Some(Item::BodySpray) => (10, 0, "You buy a can of Eau de Vice. The clerk takes a step back preemptively."),
            Some(Item::Poster) | Some(Item::Pen) => {
                self.p("The clerk shrugs. 'That's free, man. Just take it.'");
                return;
            }
            _ => {
                self.p("For sale: ROSES ($15), SIMP ENERGY ($5), BODY SPRAY ($10).");
                return;
            }
        };
        let item = item.unwrap();
        if self.has(item) {
            self.p("You already have one. Even simps have limits. Not many, but some.");
            return;
        }
        if self.cash < price {
            self.p(&format!(
                "That costs ${}. You have ${}. The clerk looks at you with pity. Maybe smash that piggy bank, or dig around the beach?",
                price, self.cash
            ));
            return;
        }
        self.cash -= price;
        self.inv.push(item);
        if item == Item::Roses {
            self.cutscenes.push(cut::ROSES);
        }
        self.p(msg);
        self.p(&format!("(-${}, ${} left)", price, self.cash));
        self.add_simp(simp);
    }

    fn dig(&mut self) {
        if self.room != Room::Beach {
            self.p("You dig through your pockets. Lint. Feelings. No answers.");
            return;
        }
        if self.dug {
            self.p("You dig some more. Just sand. And a crab who calls you a simp. Fair.");
            return;
        }
        self.dug = true;
        self.cash += 20;
        self.p("You dig in the sand like a dog. An influencer films you for content. You find a soggy $20 bill! (+$20)");
    }

    fn talk(&mut self) {
        let (idx, line, reply): (usize, &str, &str) = match self.room {
            Room::GasStation => (
                0,
                "You ask the clerk if they've ever seen Lucia come in here.",
                "CLERK: 'Man, every guy who walks in asks me that. You know what she buys? Nothing. Because she's not real. \
                 ...Anyway, roses are fifteen bucks.'",
            ),
            Room::Gym => (
                1,
                "You ask the gym bro for advice on impressing Lucia.",
                "GYM BRO: 'Bro. BRO. Step one: WORKOUT. Step two: there is no step two. Step two is also workout.'",
            ),
            Room::Pier => (
                2,
                "You sit beside the old fisherman and tell him about Lucia.",
                "FISHERMAN: 'I loved a woman like that once. Wrote her a poem. Never gave it to her. \
                 Forty years I've sat on this pier wondering. Write her a POEM, son. And actually give it to her.'",
            ),
            Room::Tattoo => (
                3,
                "You tell Shaky Dale you want to prove your love to Lucia.",
                "SHAKY DALE: 'Say less. A name tattoo is forever, man. I've only misspelled one... twice... okay, a few. \
                 Thirty-five bucks. Just say TATTOO.'",
            ),
            Room::Strip => (
                4,
                "You ask the Florida Man if he's seen Lucia.",
                "FLORIDA MAN: (still wrestling the alligator) 'She's at the Motel Flamingo, Room 6, but she ain't talkin' \
                 to nobody who ain't a certified SIMP, bud. Check your STATS.'",
            ),
            Room::Motel => {
                self.p("You practice what you'll say to her. You say 'hey' to a vending machine. It goes well. Now KNOCK.");
                return;
            }
            Room::Basement => {
                self.p("MOM (from upstairs): 'Are you talking about that Lucia woman again?!' ...Yes. Yes you are.");
                return;
            }
            Room::Beach => {
                self.p("You tell an influencer about Lucia. She says 'that's so valid' and keeps filming herself.");
                return;
            }
        };
        self.p(line);
        self.say(Style::Warn, reply);
        if !self.talked[idx] {
            self.talked[idx] = true;
            self.add_simp(3);
        }
    }

    fn drink(&mut self, item: Option<Item>) {
        match item {
            Some(Item::SimpEnergy) | None if self.has(Item::SimpEnergy) => {
                self.remove(Item::SimpEnergy);
                self.drank = true;
                self.p("You crack open the SIMP ENERGY and chug it. Your heart rate hits 190. Your thoughts are 100% Lucia.");
                self.p("You are now speedrunning simping.");
                self.add_simp(5);
            }
            _ => self.p("You have nothing to drink. You're thirsty in more ways than one."),
        }
    }

    fn wear(&mut self, item: Option<Item>) {
        match item {
            Some(Item::Sunglasses) if self.has(Item::Sunglasses) => {
                if self.wearing_shades {
                    self.p("You're already wearing them. Indoors too. Like a legend.");
                } else {
                    self.wearing_shades = true;
                    self.p("You put on the sandy aviators. You are now 40% more Vice City. The vibes are immaculate.");
                    self.add_simp(3);
                }
            }
            Some(Item::BodySpray) => self.spray(),
            _ => self.p("You can't wear that."),
        }
    }

    fn spray(&mut self) {
        if !self.has(Item::BodySpray) {
            self.p("You have nothing to spray. Your natural musk will have to do. (It won't.)");
            return;
        }
        if self.sprayed {
            self.p("You spray more. A bird falls out of the sky. Maybe that's enough.");
            return;
        }
        self.sprayed = true;
        self.p("PSSSSSHHHHHHHHHHHHHH. You empty half the can on yourself. Pedestrians cross the street. Lucia would LOVE this.");
        self.add_simp(5);
    }

    fn use_item(&mut self, item: Option<Item>) {
        match item {
            Some(i) if !self.has(i) && !self.here(i) => self.p("You don't have that."),
            Some(Item::Phone) => self.refresh(),
            Some(Item::PiggyBank) => self.smash(Some(Item::PiggyBank)),
            Some(Item::SimpEnergy) => self.drink(Some(Item::SimpEnergy)),
            Some(Item::BodySpray) => self.spray(),
            Some(Item::Sunglasses) => self.wear(Some(Item::Sunglasses)),
            Some(Item::Pen) => self.write(),
            Some(Item::Poster) => self.shrine("build", &["shrine"]),
            Some(Item::Roses) => {
                if self.room == Room::Motel {
                    self.knock()
                } else {
                    self.p("You smell the roses. Gasoline, mostly. Save them for HER, at the Motel Flamingo.")
                }
            }
            Some(Item::Poem) => self.p("You read your poem aloud. A seagull drops a fish in protest. Save it for HER."),
            None => self.p("Use what?"),
        }
    }

    fn write(&mut self) {
        if self.has(Item::Poem) {
            self.p("You already wrote a poem. It's perfect. Don't touch it.");
            return;
        }
        if !self.has(Item::Pen) {
            self.p("You have nothing to write with. There's a pen at the Gas 'n' Gulp.");
            return;
        }
        if self.room != Room::Pier {
            self.p("Too noisy here. You need somewhere quiet and dramatic to write. Like the end of a pier at sunset.");
            return;
        }
        self.inv.push(Item::Poem);
        self.cutscenes.push(cut::POEM);
        self.p("You sit at the end of the pier, the sunset painting the sky Lucia-pink. You write on the back of a receipt:");
        self.blank();
        self.say(Style::Lucia, "  Lucia, Lucia, my heart is a ruin-a,");
        self.say(Style::Lucia, "  I'd wait a hundred years for you-a.");
        self.say(Style::Lucia, "  You posted once, my heart did stop,");
        self.say(Style::Lucia, "  Lucia, Lucia, Lucia, Lucia. (Lucia.)");
        self.blank();
        self.p("The fisherman wipes away a single tear. 'Kid... that's the worst thing I've ever heard. She'll love it.'");
        self.add_simp(15);
    }

    fn workout(&mut self) {
        if self.room != Room::Gym {
            self.p("You do one push-up on the sidewalk. It's a start. The Iron Flamingo Gym is south of the gas station.");
            return;
        }
        if self.swole {
            self.p("You're already swole. Any more and Lucia won't recognize you. (She doesn't know you.)");
            return;
        }
        self.swole = true;
        self.cutscenes.push(cut::WORKOUT);
        self.p("You hit the weights. Every curl: 'Lu-'. Every rep: '-cia'. The gym bro spots you, tears in his eyes.");
        self.say(Style::Warn, "GYM BRO: 'That's the most beautiful set I've ever seen, bro. She's gonna notice. She HAS to.'");
        self.add_simp(10);
    }

    fn get_tattoo(&mut self) {
        if self.room != Room::Tattoo {
            self.p("Regret Ink Tattoo is west of the Vice Strip. Your skin is ready. Your mom is not.");
            return;
        }
        if self.tattoo {
            self.p("You already have the tattoo. Shaky Dale says a second one 'would be a cry for help'.");
            return;
        }
        if self.cash < 35 {
            self.p(&format!(
                "SHAKY DALE: 'Thirty-five bucks, man. You got ${}.' Maybe there's money in that piggy bank? Or buried at the beach?",
                self.cash
            ));
            return;
        }
        self.cash -= 35;
        self.tattoo = true;
        self.cutscenes.push(cut::TATTOO);
        self.p("You sit in the chair. Shaky Dale's gun buzzes. His hand buzzes more. It hurts. It's worth it.");
        self.p("You can't quite see it from this angle, but you're SURE it says LUCIA.");
        self.p(&format!("(-$35, ${} left)", self.cash));
        self.add_simp(20);
    }

    fn shrine(&mut self, verb: &str, rest: &[&str]) {
        let about_shrine = verb == "shrine"
            || verb == "pray"
            || verb == "worship"
            || rest.contains(&"shrine")
            || rest.contains(&"poster")
            || rest.contains(&"altar");
        if !about_shrine {
            self.p("Build what? (Hint: what would a true simp build?)");
            return;
        }
        if self.shrine {
            self.p("You kneel at your shrine and whisper 'one day'. The RGB lights pulse in agreement.");
            return;
        }
        if self.room != Room::Basement {
            self.p("A shrine needs a sacred space. Like your mom's basement.");
            return;
        }
        if !self.has(Item::Poster) {
            self.p("You need something to put on the shrine. A poster of Lucia, perhaps? Gas stations always have posters.");
            return;
        }
        self.remove(Item::Poster);
        self.shrine = true;
        self.cutscenes.push(cut::SHRINE);
        self.p("You hang the poster above your gaming chair, surround it with RGB lights and your three best candles.");
        self.say(Style::Lucia, "It is a shrine. It is beautiful. It is deeply concerning.");
        self.p("MOM (from upstairs): 'WHY DO I SMELL CANDLES?'");
        self.add_simp(15);
    }

    fn refresh(&mut self) {
        if !self.has(Item::Phone) {
            if self.here(Item::Phone) {
                self.p("Your phone is right there. Take it first. (TAKE PHONE)");
            } else {
                self.p("You don't have your phone. You feel naked. You feel uninformed.");
            }
            return;
        }
        self.refreshes += 1;
        let msg = self.pick(&[
            "You refresh Lucia's page. Nothing new. You refresh again. Nothing. A single bead of sweat.",
            "She posted! ...A sunset, no caption. You analyze it for 40 minutes. It means something. You KNOW it.",
            "You refresh. Someone in the comments says 'Lucia is mid'. You type a 900-word reply. You delete it. You post it.",
            "You refresh. A fan account posts a 4K zoom of Lucia's left eyebrow. You save it. For research.",
            "You refresh. The fan forum says Lucia was spotted at the Motel Flamingo, Room 6. Your heart does a backflip.",
            "You refresh so hard your thumb cramps. Your screen-time report says 14 hours. You are thriving.",
        ]);
        self.p(msg);
        self.say(Style::Dim, &format!("(Refreshed {} time{} today.)", self.refreshes, if self.refreshes == 1 { "" } else { "s" }));
        if self.refreshes <= 5 {
            self.add_simp(2);
        }
    }

    fn call(&mut self) {
        if !self.has(Item::Phone) {
            self.p("You don't have your phone.");
            return;
        }
        let msg = self.pick(&[
            "You don't have Lucia's number. You do have a pizza place's number. You order a pizza in her honor.",
            "You post 'good morning Lucia' for the 400th day in a row. 2 likes. One of them is your mom.",
            "You DM a Lucia fan account: 'is she ok? she looked tired in her last post.' They block you. Understandable.",
        ]);
        self.p(msg);
        self.add_simp(1);
    }

    fn simp_cmd(&mut self) {
        self.simp_cmds += 1;
        let msg = self.pick(&[
            "You stare into the middle distance and sigh 'Lucia...' A palm tree sways sympathetically.",
            "You imagine Lucia saying your name. She mispronounces it. You love it.",
            "You practice saying 'I'd take a bullet for you' in a store window. A cop watches. You move on.",
            "You open your notes app and add item #312 to 'Things I'd Do For Lucia'. #312: 'literally anything'.",
            "You hum the song you've decided is 'your song' with Lucia. She has never heard it. Or of you.",
            "You think about how Lucia would look in the sunset. Then you realize you ARE in a sunset. Alone.",
        ]);
        self.p(msg);
        if self.simp_cmds <= 5 {
            self.add_simp(2);
        } else {
            self.say(Style::Dim, "(Generic simping has diminishing returns. Go DO something for her.)");
        }
    }

    fn wait(&mut self) {
        self.waits += 1;
        match self.waits {
            1 => self.p("You wait for Lucia to notice you. Nothing happens. Waiting is what you're good at."),
            2 => self.p("You wait some more. The fan forum says she's 'about to post'. You wait harder."),
            3 => self.p("You wait. Your phone buzzes! It's a spam call. Your hair grays slightly. Worth it."),
            4 => self.p("You wait. Seasons change. The fisherman at the pier nods at you knowingly."),
            5 => self.say(Style::Warn, "You wait. The sun rises and sets. Rises and sets. Something terrible is coming. (Maybe stop waiting.)"),
            _ => {
                self.p("You wait for her to make the first move. And wait. And wait. Years pass.");
                self.p("You are now 81 years old. Your simp meter has gone gray, like your beard.");
                self.p("Lucia never came. She didn't know she was supposed to. She never knew you existed.");
                self.ending(6);
            }
        }
    }

    fn touch(&mut self, rest: &[&str]) {
        if !rest.contains(&"grass") {
            self.p("Touch what? There's only one thing worth touching around here, and it's not you, and it's not her.");
            return;
        }
        if self.room != Room::Beach {
            self.p("There's no grass here. Just concrete and neon. The dune grass at Vice Beach, though...");
            return;
        }
        self.p("You kneel down by the boardwalk and, for the first time in years, touch grass.");
        self.p("It's... nice. Real. The wind is warm. The ocean is loud. A crab waves at you.");
        self.p("You feel the simp leaving your body like a ghost from a haunted house. You think about calling a friend.");
        self.p("You think about drinking water. You think about going outside on purpose.");
        self.say(Style::Good, "You are free.");
        self.ending(5);
    }

    fn fish(&mut self) {
        if self.room != Room::Pier {
            self.p("You can't fish here. You can only fish for compliments, and nobody's biting.");
            return;
        }
        self.p("You borrow the fisherman's rod. You catch an old boot. Inside the boot: a wet note that says 'she's not real'.");
        self.p("You throw it back. Some messages aren't meant for you.");
    }

    fn crime(&mut self) {
        self.crimes += 1;
        let msg = self.pick(&[
            "You consider stealing a car. Instead you leave a sticky note on the windshield: 'Have you heard of Lucia?'",
            "You try to start a crime spree. Your brain says 'what would Lucia think?' You go buy her imaginary flowers instead.",
            "You reach for a weapon. Your hand finds a bouquet. It's always a bouquet.",
            "WANTED LEVEL: 0 stars. SIMP LEVEL: 5 stars.",
            "This isn't THAT kind of GTA. This is Grand Theft SIMP. The only thing you can steal is a glance, and she's not here.",
            "You plan a heist. The target: Lucia's heart. The crew: you. The plan: hope. You call it off.",
            "You attempt crime. A cop walks by. You panic and compliment his mustache. You are now best friends.",
        ]);
        self.say(Style::Warn, msg);
        if self.crimes <= 3 {
            self.add_simp(1);
        }
    }

    // ----------------------------------------------------------------- finale

    fn knock(&mut self) {
        if self.room != Room::Motel {
            self.p("You knock on the air. The air does not answer. Lucia is at the Motel Flamingo, Room 6.");
            return;
        }
        if self.simp < SIMP_REQUIRED {
            self.p("You raise your hand to knock... and freeze. Your simp aura is too weak. Your knees buckle.");
            self.say(
                Style::Dim,
                &format!(
                    "SIMP TIP: Lucia only notices certified simps. Simp meter required: {}%. Yours: {}%.",
                    SIMP_REQUIRED, self.simp
                ),
            );
            return;
        }
        self.mode = Mode::Finale;
        self.cutscenes.push(cut::DOOR);
        self.fx |= FX_FINALE;
        self.p("You knock. Three times. Then six more times, because VI.");
        self.p("The door opens.");
        self.blank();
        self.say(Style::Lucia, "It's her. It's LUCIA.");
        self.p("She is even more Lucia in person. Behind her, Jason is eating cereal out of a mixing bowl.");
        self.blank();
        self.say(Style::Lucia, "LUCIA: '...Can I help you?'");
        self.blank();
        self.finale_menu();
    }

    fn finale_menu(&mut self) {
        self.say(Style::Title, "What do you do?");
        let opt = |has: bool, s: &str| -> String {
            if has {
                s.to_string()
            } else {
                format!("{} (you don't have it)", s)
            }
        };
        let roses = opt(self.has(Item::Roses), "  1) GIVE her the roses");
        let poem = opt(self.has(Item::Poem), "  2) READ her your poem");
        let tattoo = opt(self.tattoo, "  3) SHOW her your tattoo");
        self.p(&roses);
        self.p(&poem);
        self.p(&tattoo);
        self.p("  4) PROPOSE");
        self.p("  5) Say 'sorry, wrong room' and LEAVE");
    }

    fn finale_command(&mut self, w: &[String]) {
        let has = |k: &str| w.iter().any(|x| x == k);
        let choice = if has("1") || has("roses") || has("rose") || has("flowers") || has("give") {
            1
        } else if has("2") || has("poem") || has("read") {
            2
        } else if has("3") || has("tattoo") || has("show") {
            3
        } else if has("4") || has("propose") || has("marry") || has("kiss") {
            4
        } else if has("5") || has("leave") || has("sorry") || has("go") || has("wrong") || has("bye") {
            5
        } else {
            0
        };
        match choice {
            1 if self.has(Item::Roses) => {
                self.remove(Item::Roses);
                self.p("You hold out the gas station roses with trembling hands. 'These are for you.'");
                self.say(Style::Lucia, "LUCIA: 'Oh. Wow. They smell like... unleaded.'");
                self.p("She turns around. 'Babe, someone brought flowers.'");
                self.p("She hands them to Jason. Jason nods at you. 'Thanks, man. That's real nice of you.'");
                self.p("The door closes. You hear Jason say 'he seems cool' and Lucia say 'who?'");
                self.ending(0);
            }
            2 if self.has(Item::Poem) => {
                self.p("You unfold the receipt and read your poem with your whole chest.");
                self.say(Style::Lucia, "LUCIA: '...Did you rhyme Lucia with Lucia four times?'");
                self.p("Jason is filming. By morning the clip has 40 million views. You are a meme.");
                self.p("You are on every timeline. Lucia reposts it with a single skull emoji. SHE NOTICED YOU.");
                self.p("Tomorrow the internet will forget you. But today... today you are the main character.");
                self.ending(1);
            }
            3 if self.tattoo => {
                self.p("You roll up your sleeve and proudly reveal your tattoo.");
                self.say(Style::Lucia, "LUCIA: (squinting) '...Who's LUICA?'");
                self.p("You look down. For the first time you see it right-side-up. L-U-I-C-A.");
                self.p("Somewhere across town, Shaky Dale sneezes.");
                self.p("Jason laughs so hard milk comes out of his nose. The door closes. The tattoo does not.");
                self.ending(2);
            }
            4 => {
                self.p("You drop to one knee. You have no ring. You offer her a SIMP ENERGY tab instead.");
                self.say(Style::Lucia, "LUCIA: 'Absolutely not.'");
                self.p("Jason puts down the mixing bowl and stands up. He is much bigger than he sounded through the door.");
                self.p("Twenty minutes later, a nice police officer hands you a piece of paper. It's a restraining order.");
                self.p("You must stay 500 feet away from Lucia at all times. You frame it. She signed something for you!");
                self.ending(3);
            }
            5 => {
                self.p("You look at her. You look at Jason and his mixing bowl of cereal. They seem happy.");
                self.p("'Sorry,' you say. 'Wrong room.'");
                self.say(Style::Lucia, "LUCIA: 'No worries. Have a good night.'");
                self.p("She smiles. Not a romantic smile. A normal, human, 'that was polite' smile. And somehow, that's enough.");
                self.p("You walk home through the neon. Maybe you'll call a friend. Maybe you'll take down the shrine.");
                self.p("(You will not take down the shrine. But it's a start.)");
                self.ending(4);
            }
            1..=3 => {
                self.p("You reach for something you don't have. You mime it. Jason slow-claps. Think fast!");
                self.blank();
                self.finale_menu();
            }
            _ => {
                self.say(Style::Lucia, "LUCIA: '...Hello? Are you okay?'");
                self.p("You are frozen. Choose 1-5.");
                self.blank();
                self.finale_menu();
            }
        }
    }

    fn ending(&mut self, idx: usize) {
        self.mode = Mode::Over;
        self.fx |= FX_ENDING;
        self.cutscenes.push(cut::ENDING_BASE + idx as u32);
        let new = !self.endings_found.contains(&idx);
        if new {
            self.endings_found.push(idx);
        }
        self.blank();
        self.say(Style::Ending, "**********************************");
        self.say(Style::Ending, &format!("ENDING: {}", ENDINGS[idx]));
        self.say(Style::Ending, "**********************************");
        let filled = (self.simp / 10) as usize;
        self.p(&format!(
            "Final simp meter: [{}{}] {}%   Turns: {}",
            "#".repeat(filled),
            "-".repeat(10 - filled),
            self.simp,
            self.turns
        ));
        self.p(&format!(
            "Endings found: {}/{}{}",
            self.endings_found.len(),
            ENDINGS.len(),
            if new { "  (NEW!)" } else { "" }
        ));
        if self.endings_found.len() == ENDINGS.len() {
            self.say(Style::Lucia, "You found every ending. You are the simp of legend. Lucia still doesn't know your name.");
        }
        self.say(Style::Dim, "Type RESTART to simp again.");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(g: &mut Game, cmds: &[&str]) {
        for c in cmds {
            g.command(c);
        }
    }

    fn text(g: &Game) -> String {
        g.out.iter().map(|l| l.text.as_str()).collect::<Vec<_>>().join("\n")
    }

    #[test]
    fn full_playthrough_reaches_finale() {
        let mut g = Game::new(42);
        run(
            &mut g,
            &[
                "take phone", "smash piggy bank", "n", "e", "take poster", "take pen", "buy roses",
                "buy simp energy", "drink it", "w", "s", "build shrine", "n", "n", "dig", "take sunglasses", "wear sunglasses", "s", "w", "tattoo", "e", "n", "e", "write poem", "talk",
                "w", "s", "e", "s", "workout", "talk", "n", "e",
            ],
        );
        assert!(g.simp >= SIMP_REQUIRED, "simp was {}\n{}", g.simp, text(&g));
        g.command("knock");
        assert_eq!(g.mode, Mode::Finale);
        g.command("3");
        assert!(g.is_over());
        assert!(text(&g).contains("LUICA"));
        g.command("restart");
        assert!(!g.is_over());
        assert_eq!(g.endings_found, vec![2]);
    }

    #[test]
    fn every_suggestion_is_understood() {
        let route = [
            "take phone", "smash piggy bank", "n", "e", "take poster", "take pen", "buy roses",
            "buy simp energy", "w", "s", "build shrine", "n", "n", "dig", "take sunglasses", "s", "w",
            "tattoo", "e", "n", "e", "write poem", "w", "s", "e", "s", "workout", "talk", "n", "e",
            "talk", "w", "w", "talk", "e", "e", "knock",
        ];
        for step in 0..=route.len() {
            let mut g = Game::new(3);
            run(&mut g, &route[..step]);
            for sug in g.suggestions() {
                let mut h = Game::new(3);
                run(&mut h, &route[..step]);
                h.out.clear();
                h.command(&sug);
                let t = text(&h);
                assert!(!t.contains("(Type HELP.)"), "step {} '{}' not understood:\n{}", step, sug, t);
            }
        }
    }

    #[test]
    fn cutscenes_fire_in_story_order() {
        let mut g = Game::new(5);
        assert_eq!(g.take_cutscene(), cut::INTRO);
        run(&mut g, &["take phone", "smash piggy bank", "n", "e", "buy roses"]);
        let mut got = Vec::new();
        loop {
            match g.take_cutscene() {
                0 => break,
                c => got.push(c),
            }
        }
        assert_eq!(got, vec![cut::STRIP, cut::GAS, cut::ROSES]);
        run(&mut g, &["w", "e"]);
        assert_eq!(g.take_cutscene(), 0, "revisits don't replay scenes");
        run(&mut g, &["w", "n", "touch grass"]);
        assert_eq!(g.take_cutscene(), cut::BEACH);
        assert_eq!(g.take_cutscene(), cut::ENDING_BASE + 5);
    }

    #[test]
    fn touching_grass_ends_game() {
        let mut g = Game::new(7);
        run(&mut g, &["n", "n", "touch grass"]);
        assert!(g.is_over());
        assert!(g.endings_found.contains(&5));
    }

    #[test]
    fn waiting_too_long_ends_game() {
        let mut g = Game::new(7);
        for _ in 0..6 {
            g.command("wait");
        }
        assert!(g.is_over());
    }

    #[test]
    fn knock_blocked_without_simp() {
        let mut g = Game::new(1);
        run(&mut g, &["n", "e", "e", "knock"]);
        assert_eq!(g.mode, Mode::Playing);
    }
}
