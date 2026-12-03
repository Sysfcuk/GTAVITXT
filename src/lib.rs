//! Grand Theft Simp VI -- a text adventure that renders itself onto a browser
//! canvas. The story lives in `content/*.toml` and is run by `engine`; this
//! file owns the terminal and all drawing. The JavaScript shim forwards input,
//! exposes a few canvas primitives, plays cutscenes and stores saves.

pub mod engine;
pub mod term;

#[cfg(target_arch = "wasm32")]
mod wasm {
    use crate::engine::{Engine, Line, Style};
    use crate::term::{wrap, Key, Term};
    use std::cell::RefCell;

    #[link(wasm_import_module = "env")]
    extern "C" {
        fn js_clear(w: f32, h: f32);
        fn js_rect(x: f32, y: f32, w: f32, h: f32, rgba: u32);
        fn js_text(ptr: *const u8, len: usize, x: f32, y: f32, rgba: u32, bold: u32);
    }

    struct App {
        game: Engine,
        term: Term,
        width: f32,
        height: f32,
        cell_w: f32,
        cell_h: f32,
        last_t: f64,
        /// Strings handed to JS (ui state, cutscene, save); read with `out_len()`.
        out: String,
        /// Bytes JS writes into (a save to load).
        inbox: Vec<u8>,
        map_hits: Vec<(usize, f32, f32, f32, f32)>,
    }

    thread_local! {
        static APP: RefCell<Option<App>> = const { RefCell::new(None) };
    }

    fn with_app<R: Default>(f: impl FnOnce(&mut App) -> R) -> R {
        APP.with(|a| a.borrow_mut().as_mut().map(f).unwrap_or_default())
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
            Style::News => 0x6EE7FFFF,
            Style::Phone => 0x7CE0FFFF,
            Style::Radio => 0xFFB86BFF,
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

    fn hand_out(app: &mut App, s: String) -> *const u8 {
        app.out = s;
        app.out.as_ptr()
    }

    #[no_mangle]
    pub extern "C" fn init(seed: u32) {
        let mut game = Engine::new(seed as u64 ^ 0x9E37_79B9_7F4A_7C15);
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
                out: String::new(),
                inbox: Vec::new(),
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

    /// Length of the last string returned by `ui_state`, `take_cutscene` or `save`.
    #[no_mangle]
    pub extern "C" fn out_len() -> usize {
        with_app(|app| app.out.len())
    }

    /// Tap-button state: one entry per line, exits prefixed with '@'.
    #[no_mangle]
    pub extern "C" fn ui_state() -> *const u8 {
        APP.with(|a| {
            let mut a = a.borrow_mut();
            let Some(app) = a.as_mut() else {
                return std::ptr::null();
            };
            let mut s = String::new();
            for e in app.game.exits() {
                s += &format!("@{e}\n");
            }
            for c in app.game.suggestions() {
                s += &format!("{c}\n");
            }
            hand_out(app, s)
        })
    }

    /// The next cutscene spec ("kind|arg|..."), or null when none is queued.
    #[no_mangle]
    pub extern "C" fn take_cutscene() -> *const u8 {
        APP.with(|a| {
            let mut a = a.borrow_mut();
            let Some(app) = a.as_mut() else {
                return std::ptr::null();
            };
            match app.game.take_cutscene() {
                Some(c) => hand_out(app, c),
                None => std::ptr::null(),
            }
        })
    }

    /// Effect events since the last call (FX_* bit flags from the engine).
    #[no_mangle]
    pub extern "C" fn take_fx() -> u32 {
        with_app(|app| app.game.take_fx())
    }

    /// What the soundtrack should play: "mood|heat|notice".
    #[no_mangle]
    pub extern "C" fn music() -> *const u8 {
        APP.with(|a| {
            let mut a = a.borrow_mut();
            let Some(app) = a.as_mut() else {
                return std::ptr::null();
            };
            let s = app.game.music();
            hand_out(app, s)
        })
    }

    /// The world around you: "key=value" lines (time, night, station, now
    /// playing, unread texts, completion %).
    #[no_mangle]
    pub extern "C" fn hud_state() -> *const u8 {
        APP.with(|a| {
            let mut a = a.borrow_mut();
            let Some(app) = a.as_mut() else {
                return std::ptr::null();
            };
            let s = app.game.hud_state();
            hand_out(app, s)
        })
    }

    /// The phone: contacts, then texts and posts, newest last.
    #[no_mangle]
    pub extern "C" fn phone() -> *const u8 {
        APP.with(|a| {
            let mut a = a.borrow_mut();
            let Some(app) = a.as_mut() else {
                return std::ptr::null();
            };
            let s = app.game.phone_data();
            hand_out(app, s)
        })
    }

    /// Marks every message read (the player opened the phone).
    #[no_mangle]
    pub extern "C" fn phone_read() {
        with_app(|app| app.game.mark_read())
    }

    /// The current game as text, for localStorage.
    #[no_mangle]
    pub extern "C" fn save() -> *const u8 {
        APP.with(|a| {
            let mut a = a.borrow_mut();
            let Some(app) = a.as_mut() else {
                return std::ptr::null();
            };
            let s = app.game.save();
            hand_out(app, s)
        })
    }

    /// A buffer of `len` bytes for JS to write a save into before `load`.
    #[no_mangle]
    pub extern "C" fn inbox(len: usize) -> *mut u8 {
        APP.with(|a| {
            let mut a = a.borrow_mut();
            let Some(app) = a.as_mut() else {
                return std::ptr::null_mut();
            };
            app.inbox = vec![0; len];
            app.inbox.as_mut_ptr()
        })
    }

    /// Load the save in the inbox. Returns 1 on success.
    #[no_mangle]
    pub extern "C" fn load() -> u32 {
        with_app(|app| {
            let src = String::from_utf8_lossy(&app.inbox).into_owned();
            if app.game.load(&src) {
                app.term = Term::new();
                flush_game_output(app);
                app.term.flush();
                1
            } else {
                0
            }
        })
    }

    /// A tap or click at canvas coordinates. Tapping an adjacent room on the
    /// mini map walks there; tapping your own room looks around.
    /// Returns 1 if the map handled it.
    #[no_mangle]
    pub extern "C" fn click(x: f32, y: f32) -> u32 {
        with_app(|app| {
            let hit = app
                .map_hits
                .iter()
                .find(|&&(_, rx, ry, rw, rh)| x >= rx && x <= rx + rw && y >= ry && y <= ry + rh)
                .map(|&(r, ..)| r);
            let Some(room) = hit else { return 0 };
            app.term.flush();
            if !app.game.walk_to(room) {
                app.game.out.push(Line::new("That's not next door. Follow the roads on the map.", Style::Dim));
                app.game.out.push(Line::new("", Style::Normal));
            }
            flush_game_output(app);
            1
        })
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
            let pw = (w * 0.3).clamp(270.0, 370.0);
            let px = w - pw;
            let panel = Area { x: px, y: status_h, w: pw, h: input_y - ch * 0.4 - status_h };
            let map = Area { x: px + pad_x, y: status_h + ch * 2.4, w: pw - pad_x * 2.0, h: (pw - pad_x * 2.0) * 0.58 };
            (px, status_h + ch * 0.5, map, Some(panel))
        } else {
            let band_h = (ch * 5.6).min(h * 0.22);
            let map = Area { x: pad_x, y: status_h + ch * 1.4, w: w - pad_x * 2.0, h: band_h - ch * 1.5 };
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

    /// The district map: a 4x3 grid; each room sits at its `map` cell.
    fn draw_map(app: &mut App, a: &Area, t_ms: f64) {
        const COLS: f32 = 4.0;
        const ROWS: f32 = 3.0;
        let (cw, ch) = (app.cell_w, app.cell_h);
        let view = app.game.map_view();
        let gap_x = (a.w * 0.06).max(6.0);
        let gap_y = (a.h * 0.12).max(5.0);
        let bw = (a.w - gap_x * (COLS - 1.0)) / COLS;
        let bh = ((a.h - gap_y * (ROWS - 1.0)) / ROWS).max(ch * 1.1);
        // Centre narrow districts.
        let used = view.rooms.iter().map(|r| r.x).max().unwrap_or(0) as f32 + 1.0;
        let off = ((COLS - used.max(3.0)) / 2.0).floor().max(0.0);
        let pos = |x: i32, y: i32| (a.x + (x as f32 + off) * (bw + gap_x), a.y + y as f32 * (bh + gap_y));
        let find = |idx: usize| view.rooms.iter().find(|r| r.idx == idx);

        for &(ra, rb) in &view.links {
            let (Some(r1), Some(r2)) = (find(ra), find(rb)) else {
                continue;
            };
            let (x1, y1) = pos(r1.x, r1.y);
            let (x2, y2) = pos(r2.x, r2.y);
            let col = if r1.visited && r2.visited { 0x2DE2E6B0 } else { 0x9A92BE50 };
            let t = 3.0;
            let (cx1, cy1) = (x1 + bw / 2.0, y1 + bh / 2.0);
            let (cx2, cy2) = (x2 + bw / 2.0, y2 + bh / 2.0);
            // horizontal leg at y1, then vertical leg at x2
            rect(cx1.min(cx2), cy1 - t / 2.0, (cx2 - cx1).abs(), t, col);
            rect(cx2 - t / 2.0, cy1.min(cy2), t, (cy2 - cy1).abs(), col);
        }

        app.map_hits.clear();
        let max_chars = ((bw - cw * 0.6) / cw).floor().max(1.0) as usize;
        for r in &view.rooms {
            let (x, y) = pos(r.x, r.y);
            let (fill, border, label_col, label) = if r.current {
                let p = pulse(t_ms, 260.0);
                (with_alpha(0xFF4FA3, 0.75 + 0.25 * p), 0xFFFFFFFF, 0x1A0B2EFF, r.label.as_str())
            } else if r.visited {
                (0x2DE2E61F, 0x2DE2E6D0, 0xBFFCFFFF, r.label.as_str())
            } else {
                (0x0000004D, 0x9A92BE80, 0x9A92BEB0, "???")
            };
            rect(x, y, bw, bh, fill);
            outline(x, y, bw, bh, if r.current { 2.0 } else { 1.0 }, border);
            if r.hub && !r.current {
                rect(x + bw - 7.0, y + 3.0, 4.0, 4.0, 0xFFC857FF);
            }
            let lab: String = label.chars().take(max_chars).collect();
            let tx = x + (bw - lab.chars().count() as f32 * cw) / 2.0;
            let ty = y + (bh - ch) / 2.0;
            text(&lab, tx, ty, label_col, true);
            if r.current && (t_ms / 400.0) as i64 % 2 == 0 {
                rect(x + 4.0, y + 4.0, 5.0, 5.0, 0xFFFFFFFF);
            }
            app.map_hits.push((r.idx, x, y, bw, bh));
        }
        let name = view.district.to_uppercase();
        text(&name, a.x + off * (bw + gap_x), a.y - ch * 1.25, 0x2DE2E6FF, true);
    }

    fn stars(x: f32, y: f32, size: f32, n: i64, max: i64, t_ms: f64) {
        for i in 0..max {
            let on = i < n;
            let col = if on { with_alpha(0xFF5A5A, 0.7 + 0.3 * pulse(t_ms, 120.0)) } else { 0xFFFFFF30 };
            let cx = x + i as f32 * size * 1.25;
            // a chunky little star: plus sign + centre
            rect(cx + size * 0.35, y, size * 0.3, size, col);
            rect(cx, y + size * 0.35, size, size * 0.3, col);
            rect(cx + size * 0.2, y + size * 0.2, size * 0.6, size * 0.6, col);
        }
    }

    fn draw_panel(app: &App, p: &Area, map_bottom: f32, t_ms: f64) {
        let (cw, ch) = (app.cell_w, app.cell_h);
        let g = &app.game;
        let pad = (cw * 1.5).max(8.0);
        rect(p.x, p.y, p.w, p.h, 0x0A021466);
        rect(p.x, p.y, 2.0, p.h, 0xFF4FA399);
        let x = p.x + pad;
        let gw = p.w - pad * 2.0;
        let cols = (gw / cw).floor() as usize;
        let mut y = map_bottom + ch * 0.9;
        let bottom = p.y + p.h - ch * 1.4;

        for s in g.hud() {
            match s.kind.as_str() {
                "bar" => {
                    text(&format!("{} {}%", s.label.to_uppercase(), s.value), x, y, s.color << 8 | 0xFF, true);
                    y += ch * 1.15;
                    let gh = ch * 0.8;
                    rect(x, y, gw, gh, 0x00000080);
                    let segs = 20;
                    let filled = (s.value as f32 / s.max.max(1) as f32 * segs as f32).round() as usize;
                    let sw = gw / segs as f32;
                    for i in 0..filled {
                        let k = i as f32 / (segs - 1) as f32;
                        let r = (0x2D as f32 + (0xFF - 0x2D) as f32 * k) as u32;
                        let gg = (0xE2 as f32 + (0x4F as f32 - 0xE2 as f32) * k) as u32;
                        let b = (0xE6 as f32 + (0xA3 as f32 - 0xE6 as f32) * k) as u32;
                        rect(
                            x + i as f32 * sw + 1.0,
                            y + 2.0,
                            sw - 2.0,
                            gh - 4.0,
                            (r << 24) | (gg << 16) | (b << 8) | 0xFF,
                        );
                    }
                    outline(x, y, gw, gh, 1.0, with_alpha(s.color, 0.7));
                    y += gh + ch * 0.6;
                }
                "stars" => {
                    text(&s.label.to_uppercase(), x, y, s.color << 8 | 0xFF, true);
                    stars(x + (s.label.len() as f32 + 1.0) * cw, y + ch * 0.15, ch * 0.7, s.value, s.max, t_ms);
                    y += ch * 1.3;
                }
                "money" => {
                    text(&format!("{}  ${}", s.label.to_uppercase(), s.value), x, y, s.color << 8 | 0xFF, true);
                    y += ch * 1.3;
                }
                _ => {
                    let extra = if s.label == "Rep" {
                        format!("  {}", g.rank())
                    } else if s.label == "Day" && g.has_clock() {
                        format!("  {}{}", g.clock(), if g.is_night() { " NIGHT" } else { "" })
                    } else {
                        String::new()
                    };
                    text(&format!("{}  {}{}", s.label.to_uppercase(), s.value, extra), x, y, s.color << 8 | 0xFF, true);
                    y += ch * 1.3;
                }
            }
        }

        if let Some((title, step)) = g.active_objective() {
            y += ch * 0.3;
            text(&title.to_uppercase(), x, y, 0xFF4FA3FF, true);
            y += ch * 1.1;
            for l in wrap(&step, cols).into_iter().take(4) {
                if y > bottom - ch {
                    break;
                }
                text(&l, x, y, 0xE8E6F2FF, false);
                y += ch;
            }
        }

        let crew = g.crew_names();
        if !crew.is_empty() && y < bottom - ch * 2.0 {
            y += ch * 0.4;
            for l in wrap(&format!("CREW: {}", crew.join(", ")), cols).into_iter().take(2) {
                text(&l, x, y, 0x7CFFB2FF, false);
                y += ch;
            }
        }

        if y < bottom - ch * 2.0 {
            y += ch * 0.4;
            text("POCKETS", x, y, 0x2DE2E6FF, true);
            y += ch * 1.1;
            for it in g.inventory_names() {
                if y > bottom - ch {
                    break;
                }
                let s: String = format!("* {it}").chars().take(cols).collect();
                text(&s, x, y, 0xE8E6F2FF, false);
                y += ch;
            }
        }
        text("Tap a room to walk there", x, bottom, 0x9A92BEB0, false);
    }

    fn status_line(app: &App, cols: usize) -> String {
        let g = &app.game;
        let notice = g.stat("notice");
        let heat = g.stat("heat").clamp(0, 5) as usize;
        let room = g.room_name();
        let wanted = format!("{}{}", "*".repeat(heat), "-".repeat(5 - heat));
        let clock = if g.has_clock() { format!("  {}", g.clock()) } else { String::new() };
        let left = format!("LUCIA {notice:>3}%  {wanted}  ${}{clock}", g.stat("cash"));
        let fit = |l: &str, r: &str| {
            (l.len() + r.len() + 2 <= cols).then(|| format!("{l}{}{r}", " ".repeat(cols - l.len() - r.len())))
        };
        fit(&left, room)
            .or_else(|| fit(&left, ""))
            .unwrap_or_else(|| format!("LUCIA {notice}% {wanted} ${}", g.stat("cash")))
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
        let status = status_line(app, full_cols);
        text(&status, l.text_x, ch * 0.2, 0x1A0B2EFF, true);
        if app.game.stat("heat") >= 3 && !app.game.is_over() {
            rect(0.0, l.status_h, w, 2.0, with_alpha(0xFF5A5A, 0.4 + 0.6 * pulse(t_ms, 150.0)));
        }

        // ---- scrollback
        let visible = app.term.visible_rows(l.cols, l.body_rows);
        for (i, (s, style)) in visible.iter().enumerate() {
            let bold = matches!(style, Style::Title | Style::Ending | Style::News);
            text(s, l.text_x, l.text_top + i as f32 * ch, color(*style), bold);
        }
        if app.term.scroll_offset() > 0 {
            let msg = "-- more below --";
            let right_edge = l.panel.as_ref().map(|p| p.x).unwrap_or(w);
            text(
                msg,
                right_edge - l.text_x - msg.len() as f32 * cw,
                l.text_top + (l.body_rows as f32 - 1.0) * ch,
                0x2DE2E6FF,
                true,
            );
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
