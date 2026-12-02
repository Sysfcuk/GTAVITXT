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

Then open http://localhost:8080. To publish to GitHub Pages, run `./deploy.sh`.
It builds the game and pushes `web/` to the `gh-pages` branch, tagging file
links with a version so browsers always load a matching set.
A prebuilt `.wasm` is committed, so you can also skip the build and just serve `web/`.

On phones, tap the buttons under the screen: they change with each room and
only offer exits that exist. The keyboard button opens the keyboard for typing.

Commands: `N/S/E/W`, `LOOK`, `EXAMINE`, `TAKE`, `BUY`, `USE`, `TALK`,
`INVENTORY`, `STATS`, `ENDINGS`, `HELP`. Try anything a simp would try.
There are 7 endings.

## How it's built

* `src/game.rs` is the game itself: rooms, items, parser and endings. It's
  pure Rust, so it runs under `cargo test`.
* `src/term.rs` is the terminal model: scrollback, word-wrap, typewriter
  effect, input line and command history.
* `src/lib.rs` holds the wasm exports and does all the drawing through three
  imported canvas calls.
* `web/main.js` is a small shim. It forwards keys, wheel and touch input and
  provides the canvas calls.

The project has no dependencies. It needs only `rustup target add wasm32-unknown-unknown`.
