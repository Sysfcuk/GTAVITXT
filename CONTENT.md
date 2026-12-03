# Writing content for Grand Theft Simp VI

The whole story lives in TOML files under `content/`. The Rust engine
(`src/engine/`) knows nothing about Lucia, Vice City or bananas. It just runs
whatever the content files describe. To add a district, a mission, a side job
or an ending, you add or edit a file. You don't touch any code.

- Every `content/**/*.toml` file is loaded automatically, in path order.
  `build.rs` embeds them, so a new file needs no registration.
- Files are merged. Any file can define any kind of thing. Exactly one file
  must have a `[game]` table.
- `cargo test` loads and validates everything:
  - unknown rooms, items, missions or flags;
  - a flag that is checked but never set;
  - a misspelled field;
  - bad conditions.

  It then plays the game from start to finish down every ending
  (`tests/story.rs`). A broken edit fails the build, not the game.

## Layout

```
content/
  game.toml                    title, intro, help, stats, ranks, global actions, busted
  districts/1_flamingo_heights.toml   district + rooms + items + people + businesses + local actions
  districts/2_vice_beach.toml ...
  story/act1.toml              Act I missions + the triggers that advance them
  story/act2.toml              crew, Act II missions
  story/act3.toml              Act III missions, the finale choice
  story/endings.toml           every ending
  side/*.toml                  eccentric strangers and their side stories, one per file
  city/police.toml             cops, chases, getting busted, Spray & Pray
  city/street_life.toml        random street events and encounters
  city/raids.toml              gangs raiding the businesses you own
  radio/stations.toml          the car radio: stations, hosts, songs, ads
  phone/contacts.toml          who you can call, story texts, the Vibez feed
  collect/cars.toml            collectible cars (they set your car speed)
  collect/vi_tags.toml         24 hidden VI tags
```

This layout is a convention, not a rule. Organize however you like.

## The condition/effect language

Most things take `when = [...]` (conditions, all must hold) and
`effects = [...]` (applied in order).

### Conditions

| Condition | Meaning |
|---|---|
| `flag:x` / `!flag:x` | A story flag is set / not set |
| `item:x` / `!item:x` | You carry an item |
| `room:x`, `district:x` | You are there |
| `visited:x` | You have been to a room |
| `owns:x`, `crew:x` | You own a business / someone is in your crew |
| `started:m`, `active:m`, `done:m` (and `!` versions) | Mission state |
| `mission:m=2` | Mission `m` is on step 2. Also `>=`, `<=`, `>`, `<`, `!=`. |
| `cash>=100`, `heat<3`, `notice>=80` | Compare a stat |
| `owned>=2`, `crew_size>=1`, `turns>10` | Built-in counters |
| `hour>=20` | The clock's hour (0-23) |
| `tags>=12` | How many secrets of a collection you've found |
| `time:night` | Also `day` (6:00-20:00), `morning`, `afternoon`, `evening` |
| `found:tag_alley` | You've found a secret |
| `chance:30` | 30% random |

### Effects

| Effect | Meaning |
|---|---|
| `cash+50`, `heat-1`, `notice=100` | Change a stat (clamped to its min and max) |
| `cash*70` | Scale a stat to 70% (getting busted) |
| `set:x`, `unset:x` | Flags |
| `give:item`, `take:item`, `remove:item`, `place:item@room` | Items |
| `goto:room` | Teleport (busted, cutscenes, taxis) |
| `start:m`, `advance:m`, `complete:m`, `reset:m` | Missions |
| `own:business`, `recruit:crew`, `payday` | Empire |
| `say:text`, `news:headline` | Print a line / breaking news, with a news cutscene |
| `cutscene:kind\|arg\|arg` | Play a browser cutscene (kinds below) |
| `choice:id`, `end:id` | Open a multiple-choice moment / end the game |
| `fx:flash`, `fx:shake`, `fx:love` | Screen effects |
| `clock:9` | Skip ahead to the next 9:00 (sleeping, a night in a cell) |
| `text:rosa\|Hi mijo` | A text from a contact |
| `post:@ViceScanner\|Gator on I-95` | A post on the Vibez feed |
| `find:secret` | Find a collectible (see Collections) |
| `disown:business` | Lose a business |
| `radio:wave`, `radio:off` | Tune the car radio |

## Text markup

Wherever there is text (descriptions, dialogue, endings):

- Lines join into paragraphs. A blank line starts a new paragraph.
- A line starting with an UPPERCASE NAME and a colon is dialogue, and gets its
  own line:
  - `ABUELA ROSA: Sit.` is drawn in amber.
  - `LUCIA:` is drawn in pink.
- `@dim`, `@good`, `@warn`, `@lucia`, `@title`, `@news` or `@ending` at the
  start of a line styles that line.
- A line starting with two spaces is kept exactly as written (lists, poems).
- `{cash}`, `{notice}` (any stat), `{rank}`, `{owned}`, `{crew_size}`,
  `{time}`, `{completion}` and `{objective}` (the current job's next step)
  insert live values.
- A text can be an array of strings: one is picked at random each time.

## Things you can define

### Stats, ranks

```toml
[[stat]]
id = "heat"
label = "Heat"
max = 5
hud = "stars"        # bar | stars | money | number | "" (hidden)
color = "FF5A5A"
announce = true      # print "[ +1 Heat -> 3 ]" when it changes

[[rank]]             # the highest rank whose `at` you've reached is shown
stat = "rep"
at = 155
title = "Kingpin"
```

`[game] meter = "notice"` names the stat whose rise triggers the pink flash.

### Districts and rooms

```toml
[[district]]
id = "vice_beach"
name = "Vice Beach"
hub = "neon_mile"              # where you arrive when you DRIVE here
words = ["vice", "beach"]      # extra words for "drive to ..."
when = ["flag:keys_open"]      # optional: locked until...
fail = "The guard laughs at you."

[[room]]
id = "neon_mile"
district = "vice_beach"
name = "The Neon Mile"
short = "Neon"                 # mini-map label (keep it short)
map = [1, 1]                   # mini-map cell: x 0-3, y 0-2
card = "Vice Beach. Where the sunset is a lifestyle."   # first-visit cutscene caption
desc = "..."
exits = { south = "the_beach", north = { to = "club_velvet", when = ["style>=2"], fail = "MOOSE: Nah." } }
items = ["banana"]
details = { "billboard sign" = "Text for EXAMINE BILLBOARD (or SIGN)." }
first_enter = ["notice+1"]     # effects on the first visit
on_enter = []                  # effects on every visit
indoors = true                 # street events don't happen in here

[[room.notes]]                 # extra lines LOOK adds while `when` holds
when = ["time:night"]
text = "@dim At night the Mile turns pink. Everything hums."
```

Directions are north, south, east, west, up, down, in and out. Travel between
districts uses DRIVE, from a district's hub, once `[game] travel_when` holds.

### Items, people

```toml
[[item]]
id = "banana"
name = "a banana"
words = ["banana", "fruit"]
here = "On a dumpster: a single perfect banana."   # shown in the room
desc = "..."                                        # EXAMINE text
take_when = []                                      # optional gate
room = "gas_station"                                # optional: start here (instead of a room's `items`)
take_text = "You take the banana."

[[npc]]
id = "earl"
name = "Earl"
words = ["earl"]
room = "earl_trailer"
moves = [{ room = "harbor", when = ["flag:earl_at_harbor"] }]   # first match wins
here = "EARL sits in a bathtub hot tub."
desc = "Florida Man."

[[npc.talk]]          # checked top to bottom; the first whose `when` holds is said
when = ["flag:act2", "!started:gator_bait"]
text = "EARL: They stole my gator!"
effects = ["start:gator_bait"]
once = false          # true: only ever said once
```

### Side stories

A side story is a self-contained file in `content/side/`. A typical one has:
- an eccentric NPC, with `moves` so they only turn up when the time is right;
- a mission with `act = 0`. The journal shows it as a "Side story", and it
  ends with "STORY'S END" rather than "JOB DONE";
- items that place themselves with `room = "..."`;
- `[[dialogue]]` entries that add lines to characters from other files:

```toml
[[dialogue]]
npc = "rosa"                    # defined in districts/1_flamingo_heights.toml
when = ["active:mango_network", "item:mangoes", "!flag:mango_rosa"]
text = "ABUELA ROSA: Thirty years he sends me mangoes."
effects = ["set:mango_rosa"]
```

Dialogue entries are checked before the NPC's own lines, so give them
conditions narrow enough not to block the main story. Deleting a side-story
file removes the whole story cleanly.

### Actions: anything the player can type

Actions are how most of the game works: buying, robbing, hacking and flirting.

```toml
[[action]]
id = "rob_gas"
at = ["gas_station"]                  # rooms, "district:x", or empty for anywhere
verbs = ["rob", "hold up", "point banana"]
button = "ROB THE STORE"              # tap button, shown while `when` holds
when = ["item:banana", "!flag:robbed_gas"]
fail = "..."                          # optional: printed when `when` fails
text = "..."
effects = ["cash+150", "heat+2", "set:robbed_gas", "cutscene:robbery"]
once = false
priority = 0
```

How a typed command picks an action:

- A verb phrase matches if its first word starts the command and the rest
  appear in order. Small words like "the" and "to" are ignored, so
  `rob the store` matches `rob`.
- The button label always matches.
- Longer matches win, then higher `priority`.
- If the best match's `when` fails:
  - with a `fail` text, that text is printed;
  - without one, the next match is tried.

  That lets you write a "you can't do that yet" variant with lower priority.
- If nothing matches, the built-in commands run (LOOK, TAKE, TALK and so on).

### Missions and triggers

```toml
[[mission]]
id = "wheels"
act = 1
title = "Wheels"
summary = "Shown when the job starts."
steps = ["Talk to Rosa.", "Buy a slim jim.", "Steal the Stallion.", "Show Rosa."]
reward = "+$50  +10 REP"       # shown on the JOB DONE screen
on_complete = ["cash+50", "start:corner_caper"]
```

- `repeatable = true`: the job resets when done, so it can come up again
  (business raids). It doesn't count toward completion.
- `alternative_to = "big_score"`: another way to do the same job. Finishing
  either counts as one job for completion.
- `start:m` begins a mission at step 1.
- `advance:m` moves it to the next step. Past the last step, the mission
  completes and its `on_complete` effects run.

Triggers advance missions when something becomes true, however the player
got there:

```toml
[[trigger]]
id = "wheels_car"
when = ["mission:wheels=3", "flag:has_car"]
effects = ["advance:wheels"]
once = true                     # default; false = fire every time `when` holds
```

Triggers are checked after every command. With `tick = true`, a trigger is
only checked after moves that pass time, so counters like `pursuit+1` don't
tick on JOURNAL or HELP. Prefer triggers to putting
`advance:` in an action, because they handle any order. For example, a player
might steal the car before Rosa asked them to.

### Choices and endings

```toml
[[choice]]
id = "finale"
prompt = "What do you do?"

[[choice.options]]
label = "Take the vault for yourself"
verbs = ["take", "rob"]
when = ["notice>=80"]          # only options whose `when` holds are offered
effects = ["end:top_of_the_world"]

[[ending]]
id = "top_of_the_world"
title = "TOP OF THE WORLD"
subtitle = "..."
verdict = "..."
art = "sunset"                 # crown | sunset | heart | phone | door | cuffs | grass | clock
text = "..."
```

Endings found are remembered across games, and ENDINGS lists them.

## The living city

### The clock

```toml
[game]
start_hour = 21        # you arrive on the 9pm bus
minutes_per_turn = 10  # every move; JOURNAL, HELP and other menus are free
drive_minutes = 30
new_day = ["day+1"]    # effects at midnight
event_gap = 3          # at least 3 moves between random events
```

The status bar and LOOK show the time. Night is 20:00 to 6:00. Use
`time:night` conditions, room `notes` and `[[soundtrack]]` rules to make it
matter. The browser darkens the sky at night.

### Events and encounters

Random things that happen as you walk around:

```toml
[[event]]
id = "mugging"
at = ["district:vice_beach"]   # rooms or districts; empty = anywhere outdoors
when = ["time:night"]
chance = 14                    # % per eligible move
on = "enter"                   # "enter" (walking in) or "tick" (any move that passes time)
once = false
text = "A tourist is being mugged by a guy in an alligator mask."
effects = []
ignore = "You walk away. Behind you: 'MY FANNY PACK!'"   # if you leave
ignore_effects = []

[[event.options]]              # with options, it's an encounter
label = "Help the tourist"     # shown as a button while you're here
verbs = ["help", "stop mugger"]
when = []
text = "..."
effects = ["cash+20", "rep+3"]
```

- Rooms with `indoors = true` only get events that name them in `at`.
- An event with no options just happens. With options, it waits for you:
  pick one, or walk away to get the `ignore` text.
- Tick events can't have options. Use them for texts, Vibez posts and raids.
- Events don't happen in scripted tests (`Engine::quiet`), so story routes
  stay deterministic.

### The police

`content/city/police.toml` is plain content built on these pieces:
- events that spot you, by heat level, and set the `pursuit` flag;
- a `cops` NPC that follows you (`moves = [{ room = "here", ... }]`);
- tick triggers that count your moves and bust you on the fourth;
- escape actions: FLOOR IT (depends on `car_speed`), RUN, HIDE, BRIBE and
  GIVE UP;
- a `[[soundtrack]]` rule that plays `chase` music while you're pursued.

### Radio

```toml
[[station]]
id = "wave"
name = "WAVE 88.6"
tag = "Synthwave, all night long"
host = "Midnight Ricky"
music = "wave"                 # the mood that plays while you listen
words = ["wave", "synthwave"]  # for TUNE TO WAVE
songs = ["Laser Lagoon - 'Pastel Hearts'"]
ads = true                     # this station plays [[ad]]s

[[station.lines]]              # chatter; with `when`, a reaction to what you did
when = ["flag:robbed_gas"]
text = "MIDNIGHT RICKY: Somebody held up the Gas 'n' Gulp with a BANANA."

[[ad]]
id = "ad_spray"
when = []
text = "AD: Feeling hot? SPRAY & PRAY. New color, new you."
```

Every DRIVE plays a segment of the station you're tuned to:
- first, a reaction line you haven't heard yet;
- otherwise an ad, chatter or a song.

You're "in your car" on a district's main street once `[game] travel_when`
holds. There, RADIO, CHANGE STATION, TUNE TO x and RADIO OFF work.

### The phone

```toml
[[contact]]
id = "rosa"
name = "Abuela Rosa"
words = ["rosa", "abuela"]     # for CALL ROSA
when = ["visited:pawn_shop"]   # in your contacts from then on
voicemail = "..."              # when no call's `when` holds

[[contact.calls]]              # first match is said, like npc.talk
when = ["heat>=3"]
text = "ABUELA ROSA: Why do I hear sirens?"
effects = []
```

- A contact with no `when` appears only once they've texted you.
- Texts (`text:rosa|...`) and Vibez posts (`post:@who|...`) show in the
  story and in the phone overlay. PHONE, TEXTS, FEED and CALL x work as
  typed commands too.

### Collections and secrets

```toml
[[collection]]
id = "tags"                    # also a number: `tags>=12`
name = "VI Tags"
hint = "Somebody's been spray-painting VI all over Vice City."
reward = "+$1000"              # shown when you find the last one
on_complete = ["cash+1000"]

[[secret]]
id = "tag_alley"
collection = "tags"
room = "back_alley"            # SEARCH here finds it
when = ["time:night"]          # optional
name = "Back Alley"
text = "Behind the dumpster: a perfect stenciled VI."
effects = []
```

- A secret with a `room` is found by SEARCH there.
- One without a room is found by a `find:` effect. Cars work this way: the
  steal action does `find:car_stallion`.

### Soundtrack rules

```toml
[[soundtrack]]                 # first match beats the car radio and the room
when = ["flag:pursuit"]
music = "chase"
```

### Completion

COMPLETION, and the ending screen, show a percentage. It averages:
- story jobs and side stories (not `repeatable` ones);
- every collection;
- businesses, crew and places explored.

Add content, and it counts.

## Cutscenes

`cutscene:kind|arg|...` effects are drawn by `web/cutscenes.js`. The engine
queues some itself:

- `location` on a room's first visit, when the room has a `card`;
- `mission` when a job completes;
- `news` for `news:` effects;
- `deal` when you buy a business;
- `payday` when businesses pay out;
- `ending` when the game ends.

| Kind | Args |
|---|---|
| `intro` | none |
| `location` | name, caption, district (picks the backdrop) |
| `mission` | title, reward |
| `act` | e.g. `ACT II`, `SOMEBODY` |
| `news` | headline |
| `car` | name, caption |
| `robbery`, `busted`, `party`, `door` | none |
| `payday` | amount |
| `gift` | name, billboard text |
| `style` | name, bonus text |
| `deal` | business, income |
| `ending` | title, subtitle, verdict, art |
| `drive` | district, station, now playing (queued by DRIVE) |
| `chase`, `escape`, `tag` | none |
| `heist` | approach, job |
| `raid` | business, `SAVED` or `LOST` |
| `collect` | collection, reward (queued when a collection completes) |

To add a new kind:
1. Add a scene to `SCENES` in `web/cutscenes.js`.
2. Add its name to `CUTSCENE_KINDS` in `src/engine/world.rs`, so the validator
   accepts it.

## Music

`web/audio.js` synthesizes the soundtrack live (no audio files). Pick a mood
for a district and override it for individual rooms:

```toml
[[district]]
music = "beach"

[[room]]
id = "club_velvet"
music = "club"
```

| Mood | Feel |
|---|---|
| `motel` | Chill: A minor, 90 bpm |
| `beach` | Bright and driving: lush major sevenths |
| `club` | Four-on-the-floor, offbeat bass |
| `port` | Dark D minor |
| `swamp` | Slow and sparse |
| `downtown` | 16th-note bass, urgent |
| `keys` | Lush and rich |
| `party` | Four-on-the-floor |
| `tension` | Heartbeat |
| `ending` | Warm, slow |
| `wave` | Radio: bright synthwave |
| `freestyle` | Radio: latin freestyle, clap-heavy |
| `rock` | Radio: power chords, 132 bpm |
| `talk` | Radio: a quiet talk-show bed |
| `chase` | 148 bpm, alarm-red: the police are on you |

Priority:
1. A choice plays `tension`, and a finished game plays `ending`.
2. Then `[[soundtrack]]` rules (a police chase).
3. Then, in your car, the radio station.
4. Then the room's mood, then its district's.

The music reacts on its own:
- Heat 2+ doubles the hi-hats, 3+ adds a distant siren synth, and 4+ pushes
  the tempo.
- Lucia's Notice opens the pads' filter, and past 50% it adds sparkle bells.
- Every cutscene kind has a stinger.

To add a mood:
1. Add it to `MOODS` in `web/audio.js`.
2. Add its name to `MUSIC_MOODS` in `src/engine/world.rs`.

## Saves

The browser autosaves after every command (localStorage). Saves store ids, not
positions in a list, so you can edit and reorder content freely. Anything a
save mentions that no longer exists is skipped.
