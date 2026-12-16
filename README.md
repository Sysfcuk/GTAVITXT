# Grand Theft Simp VI

A tiny text adventure written in Rust and compiled to WebAssembly. It draws
itself onto a browser `<canvas>` like an old terminal, in Vice City colors.

It's an unofficial fan parody of the "Lucia" meme around GTA VI. You step off
a bus in Vice City with $20, a newspaper photo of Lucia and a plan: become the
biggest criminal in the city, so she'll finally notice you.

Three acts across six districts:
- **Act I, Nobody:** steal your first car, rob a gas station with a banana, and
  talk your way past the velvet rope.
- **Act II, Somebody:** build a crew (a Florida Man, a hacker, a DJ), buy
  businesses, and crack Container VI.
- **Act III, Kingpin:** crash a billionaire's party, rob his vault, and finally
  meet her.

Ten endings. Lucia's Notice, the pink bar, decides which ones you can reach.

The city around you is alive:
- **A clock.** Day and night, shops and secrets that only open after dark,
  and a sky that changes with the hour.
- **Car radio.** Four made-up stations with hosts who react to your crimes,
  songs and terrible ads.
- **Cops.** From two stars of heat, the police can spot you. Floor it, run,
  hide, bribe, or get busted and lose 30% of your cash. Spray & Pray will
  repaint your car.
- **A phone.** Contacts to call for hints, texts that move the story, and
  Vibez, the city's social feed, where Lucia posts as @pinkneon. Jason posts
  too.
- **Street life.** Muggings, selfies, gang tolls, armored trucks, and
  reactions to your rank.
- **The big score.** Plan it: the quiet way or the loud way, and pick who
  helps. A bad pairing goes wrong.
- **An empire to defend.** Gangs raid the businesses you own.
- **Collectibles.** 6 cars (faster cars outrun cops) and 24 hidden VI tags.
  COMPLETION counts everything toward 100%.

Along the way, eccentric strangers offer side stories that go nowhere,
gloriously:
- a time traveler from 2031;
- a psychic whose crystal ball was stolen by a raccoon;
- a lawyer in a gator suit suing a pelican;
- a mango vendor with a mysterious delivery network.

Not affiliated with Rockstar Games.

## Play

```sh
./build.sh                          # builds web/grand_theft_simp.wasm
python3 -m http.server -d web 8080  # any static server works
```

Then open http://localhost:8080.
A prebuilt `.wasm` is committed, so you can also skip the build and just serve `web/`.

On phones, tap the buttons under the screen: they change with each room and
only offer exits that exist. The keyboard button opens the keyboard for typing.

Commands: `N/S/E/W`, `LOOK`, `EXAMINE`, `TAKE`, `TALK TO`, `DRIVE TO`,
`RADIO`, `CHANGE STATION`, `PHONE`, `CALL`, `TEXTS`, `FEED`, `SEARCH`,
`COMPLETION`, `TIME`, `JOURNAL`, `STATS`, `SLEEP`, `ENDINGS`, `HELP`, plus
whatever each place offers (`ROB`, `BUY`, `BRIBE`...). The phone button opens
the phone. The game autosaves in your browser.

## Publishing

Live at https://sysfcuk.github.io/GTAVITXT/ (the path is case-sensitive).

`.github/workflows/pages.yml` tests and builds the game on every push. On the
default branch it also deploys to GitHub Pages using GitHub's recommended
`upload-pages-artifact` / `deploy-pages` flow. This needs the repository's
Settings > Pages > Source set to "GitHub Actions".

`./site.sh` does the same build locally into `dist/`. It tags the file links
with a content hash so browsers never mix cached old files with new ones.

## How it's built

* `content/*.toml` holds the story: districts, rooms, people, missions, side
  jobs, triggers, cutscene cues and endings. **[CONTENT.md](CONTENT.md)** is
  the writer's guide. To add a district or a mission, add a file. No code
  changes are needed.
* `src/engine/` is a story-agnostic engine that runs the content:
  - `content.rs`: the file format;
  - `world.rs`: loading and validation;
  - `logic.rs`: the condition/effect language;
  - `state.rs`: game state and the save format;
  - `text.rs`: text markup;
  - `mod.rs`: the parser, built-in commands, missions, triggers and the UI
    queries.
* `build.rs` embeds every content file. `tests/story.rs` validates the
  content and plays every ending from start to finish, so a broken edit fails
  `cargo test`.
* `src/term.rs` is the terminal: scrollback, word-wrap, typewriter effect,
  input line and command history.
* `src/lib.rs` holds the wasm exports and does all the drawing through three
  imported canvas calls:
  - the status bar;
  - the district mini map, from each room's `map` cell (tap a neighbouring
    room to walk there);
  - on wide screens, a HUD panel built from the stat definitions, with the
    current objective, crew and pockets.
* Graphics: the game draws into an offscreen canvas. A WebGL shader in
  `web/main.js` composites it over an animated synthwave sunset with:
  - CRT curvature, glow, chromatic aberration, scanlines and grain;
  - flashes when Lucia's Notice rises;
  - shakes when you pick up heat;
  - a night sky with a moon, following the game clock;
  - red and blue sirens at the edges during a police chase.

  `?nogl` in the URL falls back to plain 2D. Motion effects switch off if the
  device asks for reduced motion.
* Cutscenes: content queues specs like `mission|Wheels|+$50`.
  `web/cutscenes.js` draws them as original procedural 80s-neon art:
  - district location cards;
  - job done, act titles and breaking news;
  - car reveals, a robbery, getting busted and payday;
  - the party, the vault door and the endings;
  - drives with the radio on the dash, chases and escapes;
  - the heist planning board, gang raids and completed collections.

  Tap or press any key to skip, or turn them off with the clapperboard button.
* Music: `web/audio.js` is a small Web Audio synth and sequencer that plays
  original synthwave live:
  - gated-reverb drums;
  - a sidechain-pumped bass and detuned saw pads;
  - arpeggios and a lead line generated per mood.

  Each district or room names a mood in its content file. The music reacts:
  - heat adds drums, a siren synth and tempo;
  - Lucia's Notice brightens the pads;
  - in your car, the radio station sets the style;
  - a police chase switches to chase music;
  - cutscenes and events get stingers.

  The speaker button mutes it.
* `web/main.js` is otherwise a small shim. It forwards input, provides the
  canvas calls and autosaves to localStorage. It also draws the phone overlay
  and the radio's now-playing card from `hud_state()` and `phone()`.

Dependencies: `serde` and `toml` for the content files. Building needs
`rustup target add wasm32-unknown-unknown`.

## Also here: NEON OVERDRIVE

A synthwave tower defense for phones, in `neon/`: a Rust simulation compiled to
WebAssembly, a WebGL2 renderer with HDR bloom, wet-street reflections and AgX
tone mapping, and a procedural soundtrack that reacts to the fight. It
installs as an offline PWA.

Play it at https://sysfcuk.github.io/GTAVITXT/neon/ once deployed, or locally:

```sh
./neon/build.sh
python3 -m http.server -d neon/web 8080
```

See [neon/DESIGN.md](neon/DESIGN.md) for the game design.
