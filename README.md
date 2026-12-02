# Grand Theft Simp VI

A tiny text adventure written in Rust and compiled to WebAssembly. It draws
itself onto a browser `<canvas>` like an old terminal, in Vice City colors.

It's an unofficial fan parody of the "Lucia" meme around GTA VI. You don't
do crime. You *can't* do crime. Your only purpose is simping for Lucia.
Fill your simp meter to 75%, then knock on Room 6 at the Motel Flamingo.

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

Commands: `N/S/E/W`, `LOOK`, `EXAMINE`, `TAKE`, `BUY`, `USE`, `TALK`,
`INVENTORY`, `STATS`, `ENDINGS`, `HELP`. Try anything a simp would try.
There are 7 endings.

## Publishing

Live at https://sysfcuk.github.io/GTAVITXT/ (the path is case-sensitive).

`.github/workflows/pages.yml` tests and builds the game on every push. On the
default branch it also deploys to GitHub Pages using GitHub's recommended
`upload-pages-artifact` / `deploy-pages` flow. This needs the repository's
Settings > Pages > Source set to "GitHub Actions".

`./site.sh` does the same build locally into `dist/`. It tags the file links
with a content hash so browsers never mix cached old files with new ones.

## How it's built

* `src/game.rs` is the game itself: rooms, items, parser and endings. It's
  pure Rust, so it runs under `cargo test`.
* `src/term.rs` is the terminal model: scrollback, word-wrap, typewriter
  effect, input line and command history.
* `src/lib.rs` holds the wasm exports and does all the drawing through three
  imported canvas calls.
* Graphics: the game draws into an offscreen canvas, and a WebGL shader in
  `web/main.js` composites it over an animated synthwave sunset with a neon
  grid. The shader adds CRT curvature, glow, chromatic aberration, scanlines
  and grain, and flashes or shakes when your simp meter rises or you hit an
  ending. Without WebGL (or with `?nogl` in the URL) it falls back to plain 2D.
  Motion effects switch off if the device asks for reduced motion.
* Cutscenes: the game queues a scene at story moments: the opening titles,
  first visits to the Strip, beach, gas station and motel, the roses,
  tattoo, poem, workout and shrine, hitting 75%, Lucia's door, and all seven
  endings. `web/cutscenes.js` draws them as original procedural 80s-neon art
  and fades them over the game, under the same CRT shader. Tap or press any
  key to skip, or turn them off with the clapperboard button.
* The mini map shows rooms you've found and fogs the rest. Tap a
  neighbouring room to walk there. Wide screens also get a HUD panel with
  the simp meter, cash and inventory.
* `web/main.js` is otherwise a small shim. It forwards keys, wheel and touch input and
  provides the canvas calls.

The project has no dependencies. It needs only `rustup target add wasm32-unknown-unknown`.
