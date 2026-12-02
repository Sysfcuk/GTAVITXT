//! Grand Theft Simp VI -- a text adventure that renders itself onto a browser
//! canvas. Rust owns the game, the terminal (scrollback, word-wrap, typewriter
//! effect, input line, history) and all drawing; the JavaScript shim only
//! forwards keyboard events and exposes a few canvas primitives.

pub mod game;
pub mod term;

#[cfg(target_arch = "wasm32")]
mod wasm {
    use crate::game::{Game, Line, Room, Style, ALL_ROOMS, SIMP_REQUIRED};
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
        map_hits: Vec<(Room, f32, f32, f32, f32)>,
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
                map_hits: Vec::new(),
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

    /// The next cutscene to play, or 0 when none is queued.
    #[no_mangle]
    pub extern "C" fn take_cutscene() -> u32 {
        let mut id = 0;
        with_app(|app| id = app.game.take_cutscene());
        id
    }

    /// Effect events since the last call (FX_* bit flags from the game).
    #[no_mangle]
    pub extern "C" fn take_fx() -> u32 {
        let mut fx = 0;
        with_app(|app| fx = app.game.take_fx());
        fx
    }

    /// A tap or click at canvas coordinates. Tapping an adjacent room on the
    /// mini map walks there; tapping your own room looks around.
    /// Returns 1 if the map handled it.
    #[no_mangle]
    pub extern "C" fn click(x: f32, y: f32) -> u32 {
        let mut handled = 0;
        with_app(|app| {
            let hit = app
                .map_hits
                .iter()
                .find(|&&(_, rx, ry, rw, rh)| x >= rx && x <= rx + rw && y >= ry && y <= ry + rh)
                .map(|&(r, ..)| r);
            let Some(room) = hit else { return };
            handled = 1;
            let here = app.game.room;
            let cmd = if room == here {
                Some("look".to_string())
            } else {
                here.neighbors().iter().find(|&&(_, n)| n == room).map(|&(d, _)| d.to_string())
            };
            app.term.flush();
            match cmd {
                Some(c) => {
                    app.game.command(&c);
                    let lines = std::mem::take(&mut app.game.out);
                    app.term.push(lines);
                }
                None => app.term.push(vec![
                    Line { text: "That's not next door. Follow the roads on the map.".into(), style: Style::Dim },
                    Line { text: String::new(), style: Style::Normal },
                ]),
            }
        });
        handled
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

    struct Area {
        x: f32,
        y: f32,
        w: f32,
        h: f32,
    }

    struct Layout {
        status_h: f32,
        text_x: f32,
        text_top: f32,
        cols: usize,
        body_rows: usize,
        input_y: f32,
        map: Area,
        panel: Option<Area>,
    }

    fn layout(app: &App) -> Layout {
        let (w, h, cw, ch) = (app.width, app.height, app.cell_w, app.cell_h);
        let pad_x = (cw * 1.5).max(8.0);
        let status_h = ch * 1.4;
        let input_y = h - ch * 1.8;
        let wide = w >= 860.0 && h >= 420.0;
        let (text_w, text_top, map, panel) = if wide {
            let pw = (w * 0.3).clamp(260.0, 360.0);
            let px = w - pw;
            let panel = Area { x: px, y: status_h, w: pw, h: input_y - ch * 0.4 - status_h };
            let map = Area { x: px + pad_x, y: status_h + ch * 2.4, w: pw - pad_x * 2.0, h: (pw - pad_x * 2.0) * 0.62 };
            (px, status_h + ch * 0.5, map, Some(panel))
        } else {
            let band_h = (ch * 5.0).min(h * 0.2);
            let map = Area { x: pad_x, y: status_h + ch * 0.5, w: w - pad_x * 2.0, h: band_h - ch * 0.6 };
            (w, status_h + band_h + ch * 0.4, map, None)
        };
        let cols = (((text_w - pad_x * 2.0) / cw).floor() as usize).max(20);
        let body_rows = (((input_y - ch * 0.6 - text_top) / ch).floor() as usize).max(1);
        Layout { status_h, text_x: pad_x, text_top, cols, body_rows, input_y, map, panel }
    }

    fn outline(x: f32, y: f32, w: f32, h: f32, t: f32, rgba: u32) {
        rect(x, y, w, t, rgba);
        rect(x, y + h - t, w, t, rgba);
        rect(x, y, t, h, rgba);
        rect(x + w - t, y, t, h, rgba);
    }

    fn pulse(t_ms: f64, period: f64) -> f32 {
        ((t_ms / period).sin() * 0.5 + 0.5) as f32
    }

    fn with_alpha(rgb: u32, a: f32) -> u32 {
        (rgb << 8) | (a.clamp(0.0, 1.0) * 255.0) as u32
    }

    fn map_cell(room: Room) -> (f32, f32) {
        match room {
            Room::Beach => (1.0, 0.0),
            Room::Pier => (2.0, 0.0),
            Room::Tattoo => (0.0, 1.0),
            Room::Strip => (1.0, 1.0),
            Room::GasStation => (2.0, 1.0),
            Room::Motel => (3.0, 1.0),
            Room::Basement => (1.0, 2.0),
            Room::Gym => (2.0, 2.0),
        }
    }

    fn map_label(room: Room) -> &'static str {
        match room {
            Room::Basement => "Home",
            Room::Strip => "Strip",
            Room::Beach => "Beach",
            Room::Pier => "Pier",
            Room::GasStation => "Gas",
            Room::Gym => "Gym",
            Room::Tattoo => "Tattoo",
            Room::Motel => "Motel",
        }
    }

    fn draw_map(app: &mut App, a: &Area, t_ms: f64) {
        let (cw, ch) = (app.cell_w, app.cell_h);
        let g = &app.game;
        let gap_x = (a.w * 0.06).max(6.0);
        let gap_y = (a.h * 0.12).max(5.0);
        let bw = (a.w - gap_x * 3.0) / 4.0;
        let bh = ((a.h - gap_y * 2.0) / 3.0).max(ch * 1.1);
        let pos = |r: Room| {
            let (c, row) = map_cell(r);
            (a.x + c * (bw + gap_x), a.y + row * (bh + gap_y))
        };
        let known = |r: Room| g.visited(r) || r.neighbors().iter().any(|&(_, n)| g.visited(n));

        // roads between rooms
        for &r in ALL_ROOMS.iter() {
            for (_, n) in r.neighbors() {
                if r.index() > n.index() || !known(r) || !known(n) {
                    continue;
                }
                let (x1, y1) = pos(r);
                let (x2, y2) = pos(n);
                let both = g.visited(r) && g.visited(n);
                let col = if both { 0x2DE2E6B0 } else { 0x9A92BE50 };
                let t = 3.0;
                if (y1 - y2).abs() < 0.5 {
                    let (xa, xb) = (x1.min(x2) + bw, x1.max(x2));
                    rect(xa, y1 + bh / 2.0 - t / 2.0, xb - xa, t, col);
                } else {
                    let (ya, yb) = (y1.min(y2) + bh, y1.max(y2));
                    rect(x1 + bw / 2.0 - t / 2.0, ya, t, yb - ya, col);
                }
            }
        }

        app.map_hits.clear();
        let ready = g.simp >= SIMP_REQUIRED && !g.is_over();
        for &r in ALL_ROOMS.iter() {
            if !known(r) {
                continue;
            }
            let (x, y) = pos(r);
            let current = r == g.room;
            let visited = g.visited(r);
            let max_chars = ((bw - cw * 0.6) / cw).floor().max(1.0) as usize;
            let (fill, border, label_col, label) = if current {
                let p = pulse(t_ms, 260.0);
                (with_alpha(0xFF4FA3, 0.75 + 0.25 * p), 0xFFFFFFFF, 0x1A0B2EFF, map_label(r))
            } else if visited {
                (0x2DE2E61F, 0x2DE2E6D0, 0xBFFCFFFF, map_label(r))
            } else {
                (0x0000004D, 0x9A92BE80, 0x9A92BEB0, "???")
            };
            rect(x, y, bw, bh, fill);
            outline(x, y, bw, bh, if current { 2.0 } else { 1.0 }, border);
            if r == Room::Motel && ready && !current {
                let p = pulse(t_ms, 180.0);
                outline(x - 3.0, y - 3.0, bw + 6.0, bh + 6.0, 2.0, with_alpha(0xFF4FA3, 0.4 + 0.6 * p));
            }
            let mut lab: String = label.chars().take(max_chars).collect();
            if r == Room::Motel && ready && lab.len() + 3 <= max_chars {
                lab.push_str(" <3");
            }
            let tx = x + (bw - lab.chars().count() as f32 * cw) / 2.0;
            let ty = y + (bh - ch) / 2.0;
            text(&lab, tx, ty, label_col, true);
            if current && (t_ms / 400.0) as i64 % 2 == 0 {
                rect(x + 4.0, y + 4.0, 5.0, 5.0, 0xFFFFFFFF);
            }
            app.map_hits.push((r, x, y, bw, bh));
        }
    }

    fn rank(simp: i32) -> &'static str {
        match simp {
            0..=9 => "Normal Person",
            10..=29 => "Casual Admirer",
            30..=49 => "Reply Guy",
            50..=74 => "Down Bad",
            75..=94 => "Professional Simp",
            _ => "LEGENDARY SIMP",
        }
    }

    fn draw_panel(app: &App, p: &Area, map_bottom: f32, t_ms: f64) {
        let (cw, ch) = (app.cell_w, app.cell_h);
        let g = &app.game;
        let pad = (cw * 1.5).max(8.0);
        rect(p.x, p.y, p.w, p.h, 0x0A021466);
        rect(p.x, p.y, 2.0, p.h, 0xFF4FA399);
        let x = p.x + pad;
        text("VICE CITY", x, p.y + ch * 0.8, 0x2DE2E6FF, true);
        let mut y = map_bottom + ch * 1.2;

        // simp gauge
        text("SIMP METER", x, y, 0xFF4FA3FF, true);
        y += ch * 1.2;
        let gw = p.w - pad * 2.0;
        let gh = ch * 0.9;
        rect(x, y, gw, gh, 0x00000080);
        let segs = 20;
        let filled = (g.simp as f32 / 100.0 * segs as f32).round() as usize;
        let sw = gw / segs as f32;
        for i in 0..filled {
            let k = i as f32 / (segs - 1) as f32;
            // teal -> pink
            let r = (0x2D as f32 + (0xFF - 0x2D) as f32 * k) as u32;
            let gg = (0xE2 as f32 + (0x4F as f32 - 0xE2 as f32) * k) as u32;
            let b = (0xE6 as f32 + (0xA3 as f32 - 0xE6 as f32) * k) as u32;
            rect(x + i as f32 * sw + 1.0, y + 2.0, sw - 2.0, gh - 4.0, (r << 24) | (gg << 16) | (b << 8) | 0xFF);
        }
        let mx = x + gw * SIMP_REQUIRED as f32 / 100.0;
        rect(mx - 1.0, y - 3.0, 2.0, gh + 6.0, with_alpha(0xFFFFFF, 0.6 + 0.4 * pulse(t_ms, 300.0)));
        outline(x, y, gw, gh, 1.0, 0xFF4FA3AA);
        y += gh + ch * 0.5;
        text(&format!("{}%  {}", g.simp, rank(g.simp)), x, y, 0xE8E6F2FF, false);
        y += ch * 1.6;

        text(&format!("CASH  ${}", g.cash), x, y, 0x7CFFB2FF, true);
        y += ch * 1.6;

        text("INVENTORY", x, y, 0x2DE2E6FF, true);
        y += ch * 1.2;
        let items = g.inventory_labels();
        let bottom = p.y + p.h - ch * 1.6;
        if items.is_empty() {
            text("Nothing but feelings", x, y, 0x9A92BEFF, false);
        }
        for it in items {
            if y > bottom - ch {
                break;
            }
            text(&format!("* {}", it), x, y, 0xE8E6F2FF, false);
            y += ch;
        }
        text("Tap a room to walk there", x, bottom, 0x9A92BEB0, false);
    }

    fn draw(app: &mut App, t_ms: f64) {
        let (w, h, cw, ch) = (app.width, app.height, app.cell_w, app.cell_h);
        unsafe { js_clear(w, h) };
        let l = layout(app);
        let full_cols = (((w - l.text_x * 2.0) / cw).floor() as usize).max(20);

        // ---- side panel or map band
        if let Some(p) = &l.panel {
            let map_bottom = l.map.y + l.map.h;
            draw_panel(app, p, map_bottom, t_ms);
        } else {
            rect(0.0, l.status_h, w, l.text_top - l.status_h - ch * 0.4, 0x0A021459);
            rect(0.0, l.text_top - ch * 0.4, w, 1.0, 0xFF4FA366);
        }
        draw_map(app, &l.map, t_ms);

        // ---- status bar
        rect(0.0, 0.0, w, l.status_h, 0xFF4FA3E6);
        let g = &app.game;
        let filled = (g.simp / 10) as usize;
        let bar = format!("[{}{}]", "#".repeat(filled), "-".repeat(10 - filled));
        let left = format!("SIMP {} {:>3}%", bar, g.simp);
        let right = format!("${}  @ {}", g.cash, g.room.name());
        let cols = full_cols;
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
        text(&status, l.text_x, ch * 0.2, 0x1A0B2EFF, true);
        if g.simp >= SIMP_REQUIRED && !g.is_over() {
            rect(0.0, l.status_h, w, 2.0, with_alpha(0x2DE2E6, 0.4 + 0.6 * pulse(t_ms, 300.0)));
        }

        // ---- scrollback
        let visible = app.term.visible_rows(l.cols, l.body_rows);
        for (i, (s, style)) in visible.iter().enumerate() {
            let bold = matches!(style, Style::Title | Style::Ending);
            text(s, l.text_x, l.text_top + i as f32 * ch, color(*style), bold);
        }
        if app.term.scroll_offset() > 0 {
            let msg = "-- more below --";
            let right_edge = l.panel.as_ref().map(|p| p.x).unwrap_or(w);
            text(msg, right_edge - l.text_x - msg.len() as f32 * cw, l.text_top + (l.body_rows as f32 - 1.0) * ch, 0x2DE2E6FF, true);
        }

        // ---- input line
        let input_y = l.input_y;
        rect(0.0, input_y - ch * 0.4, w, 1.0, 0xFF4FA366);
        let prompt = if app.term.is_typing() { "  " } else { "> " };
        let input = app.term.input();
        let max_in = full_cols.saturating_sub(3);
        let shown: String = if input.chars().count() > max_in {
            input.chars().skip(input.chars().count() - max_in).collect()
        } else {
            input.to_string()
        };
        text(prompt, l.text_x, input_y, 0xFF4FA3FF, true);
        text(&shown, l.text_x + 2.0 * cw, input_y, 0xFFFFFFFF, false);
        if !app.term.is_typing() && (t_ms / 530.0) as i64 % 2 == 0 {
            let cx = l.text_x + (2 + shown.chars().count()) as f32 * cw;
            rect(cx, input_y + 1.0, cw, ch - 2.0, 0x2DE2E6CC);
        }
    }
}
