//! Grand Theft Simp VI -- a text adventure that renders itself onto a browser
//! canvas. Rust owns the game, the terminal (scrollback, word-wrap, typewriter
//! effect, input line, history) and all drawing; the JavaScript shim only
//! forwards keyboard events and exposes a few canvas primitives.

pub mod game;
pub mod term;

#[cfg(target_arch = "wasm32")]
mod wasm {
    use crate::game::{Game, Style, SIMP_REQUIRED};
    use crate::term::{Key, Term};
    use std::cell::RefCell;

    #[link(wasm_import_module = "env")]
    extern "C" {
        fn js_clear(w: f32, h: f32);
        fn js_rect(x: f32, y: f32, w: f32, h: f32, rgba: u32);
        fn js_text(ptr: *const u8, len: usize, x: f32, y: f32, rgba: u32, bold: u32);
    }

    struct App {
        game: Game,
        term: Term,
        width: f32,
        height: f32,
        cell_w: f32,
        cell_h: f32,
        last_t: f64,
        ui: String,
    }

    thread_local! {
        static APP: RefCell<Option<App>> = const { RefCell::new(None) };
    }

    fn with_app(f: impl FnOnce(&mut App)) {
        APP.with(|a| {
            if let Some(app) = a.borrow_mut().as_mut() {
                f(app);
            }
        });
    }

    fn color(style: Style) -> u32 {
        match style {
            Style::Normal => 0xE8E6F2FF,
            Style::Title => 0x2DE2E6FF,
            Style::Lucia => 0xFF4FA3FF,
            Style::Dim => 0x9A92BEFF,
            Style::Good => 0x7CFFB2FF,
            Style::Warn => 0xFFC857FF,
            Style::Ending => 0xFF6EC7FF,
            Style::Echo => 0xB8A6FFFF,
        }
    }

    fn text(s: &str, x: f32, y: f32, rgba: u32, bold: bool) {
        unsafe { js_text(s.as_ptr(), s.len(), x, y, rgba, bold as u32) }
    }

    fn rect(x: f32, y: f32, w: f32, h: f32, rgba: u32) {
        unsafe { js_rect(x, y, w, h, rgba) }
    }

    fn flush_game_output(app: &mut App) {
        let lines = std::mem::take(&mut app.game.out);
        app.term.push(lines);
    }

    #[no_mangle]
    pub extern "C" fn init(seed: u32) {
        let mut game = Game::new(seed as u64 ^ 0x9E37_79B9_7F4A_7C15);
        let mut term = Term::new();
        term.push(std::mem::take(&mut game.out));
        APP.with(|a| {
            *a.borrow_mut() = Some(App {
                game,
                term,
                width: 800.0,
                height: 600.0,
                cell_w: 9.0,
                cell_h: 18.0,
                last_t: 0.0,
                ui: String::new(),
            })
        });
    }

    #[no_mangle]
    pub extern "C" fn resize(w: f32, h: f32, cell_w: f32, cell_h: f32) {
        with_app(|app| {
            app.width = w;
            app.height = h;
            app.cell_w = cell_w;
            app.cell_h = cell_h;
        });
    }

    #[no_mangle]
    pub extern "C" fn key_char(c: u32) {
        with_app(|app| {
            if let Some(ch) = char::from_u32(c) {
                app.term.key(Key::Char(ch));
            }
        });
    }

    /// 1 Enter, 2 Backspace, 3 Up, 4 Down, 5 PageUp, 6 PageDown, 7 Escape
    #[no_mangle]
    pub extern "C" fn key_special(k: u32) {
        with_app(|app| {
            let key = match k {
                1 => Key::Enter,
                2 => Key::Backspace,
                3 => Key::Up,
                4 => Key::Down,
                5 => Key::PageUp,
                6 => Key::PageDown,
                7 => Key::Escape,
                _ => return,
            };
            if let Some(cmd) = app.term.key(key) {
                app.game.command(&cmd);
                flush_game_output(app);
            }
        });
    }

    /// Rebuilds the tap-button state and returns a pointer to it: one entry per
    /// line, exits prefixed with '@'. Read `ui_state_len()` bytes after calling.
    #[no_mangle]
    pub extern "C" fn ui_state() -> *const u8 {
        let mut ptr = std::ptr::null();
        with_app(|app| {
            let mut s = String::new();
            for e in app.game.exits() {
                s.push('@');
                s.push_str(e);
                s.push('\n');
            }
            for c in app.game.suggestions() {
                s.push_str(&c);
                s.push('\n');
            }
            app.ui = s;
            ptr = app.ui.as_ptr();
        });
        ptr
    }

    #[no_mangle]
    pub extern "C" fn ui_state_len() -> usize {
        let mut n = 0;
        with_app(|app| n = app.ui.len());
        n
    }

    /// Finish the typewriter animation immediately.
    #[no_mangle]
    pub extern "C" fn skip() {
        with_app(|app| app.term.flush());
    }

    #[no_mangle]
    pub extern "C" fn scroll(lines: i32) {
        with_app(|app| app.term.scroll(lines));
    }

    #[no_mangle]
    pub extern "C" fn frame(t_ms: f64) {
        with_app(|app| {
            let dt = if app.last_t == 0.0 { 16.0 } else { (t_ms - app.last_t).min(100.0) };
            app.last_t = t_ms;
            app.term.tick(dt);
            draw(app, t_ms);
        });
    }

    fn draw(app: &mut App, t_ms: f64) {
        let (w, h, cw, ch) = (app.width, app.height, app.cell_w, app.cell_h);
        unsafe { js_clear(w, h) };

        let pad_x = (cw * 1.5).max(8.0);
        let cols = (((w - pad_x * 2.0) / cw).floor() as usize).max(20);
        let rows = ((h / ch).floor() as usize).max(6);

        // ---- status bar
        rect(0.0, 0.0, w, ch * 1.4, 0xFF4FA3E6);
        let g = &app.game;
        let filled = (g.simp / 10) as usize;
        let bar = format!("[{}{}]", "#".repeat(filled), "-".repeat(10 - filled));
        let left = format!("SIMP {} {:>3}%", bar, g.simp);
        let right = format!("${}  @ {}", g.cash, g.room.name());
        let status = if left.len() + right.len() + 3 <= cols {
            format!("{}{}{}", left, " ".repeat(cols - left.len() - right.len()), right)
        } else {
            // narrow screens: drop the bar graphic, keep money and location
            let left = format!("SIMP {}%", g.simp);
            let right = format!("${} @ {}", g.cash, g.room.name());
            if left.len() + right.len() + 2 <= cols {
                format!("{}{}{}", left, " ".repeat(cols - left.len() - right.len()), right)
            } else {
                format!("{} ${}", left, g.cash)
            }
        };
        let bar_y = ch * 0.2;
        text(&status, pad_x, bar_y, 0x1A0B2EFF, true);
        // a goal marker on the meter when you're ready
        if g.simp >= SIMP_REQUIRED && !g.is_over() {
            let pulse = ((t_ms / 300.0).sin() * 0.5 + 0.5) as f32;
            let a = (0x60 as f32 + pulse * 0x9F as f32) as u32;
            rect(0.0, ch * 1.4, w, 2.0, 0x2DE2E600 | a);
        }

        // ---- scrollback
        let top = ch * 1.4 + ch * 0.5;
        let input_rows = 2;
        let body_rows = rows.saturating_sub(input_rows + 2).max(1);
        let visible = app.term.visible_rows(cols, body_rows);
        for (i, (s, style)) in visible.iter().enumerate() {
            let bold = matches!(style, Style::Title | Style::Ending);
            text(s, pad_x, top + i as f32 * ch, color(*style), bold);
        }

        // ---- scroll indicator
        if app.term.scroll_offset() > 0 {
            let msg = "-- more below (PgDn / scroll) --";
            text(msg, w - pad_x - msg.len() as f32 * cw, top + (body_rows as f32 - 1.0) * ch, 0x2DE2E6FF, true);
        }

        // ---- input line
        let input_y = h - ch * 1.8;
        rect(0.0, input_y - ch * 0.4, w, 1.0, 0xFF4FA366);
        let prompt = if app.term.is_typing() { "  " } else { "> " };
        let input = app.term.input();
        let max_in = cols.saturating_sub(3);
        let shown: String = if input.chars().count() > max_in {
            input.chars().skip(input.chars().count() - max_in).collect()
        } else {
            input.to_string()
        };
        text(prompt, pad_x, input_y, 0xFF4FA3FF, true);
        text(&shown, pad_x + 2.0 * cw, input_y, 0xFFFFFFFF, false);
        if !app.term.is_typing() && (t_ms / 530.0) as i64 % 2 == 0 {
            let cx = pad_x + (2 + shown.chars().count()) as f32 * cw;
            rect(cx, input_y + 1.0, cw, ch - 2.0, 0x2DE2E6CC);
        }
    }
}
