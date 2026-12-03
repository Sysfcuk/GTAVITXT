//! A tiny terminal model: scrollback with word-wrap, a typewriter effect for
//! new output, an editable input line and command history.

use crate::engine::{Line, Style};
use std::collections::VecDeque;

const MAX_LINES: usize = 2000;
const CHARS_PER_MS: f64 = 0.35;
const MAX_INPUT: usize = 120;

pub enum Key {
    Char(char),
    Enter,
    Backspace,
    Up,
    Down,
    PageUp,
    PageDown,
    Escape,
}

pub struct Term {
    lines: Vec<(String, Style)>,
    queue: VecDeque<(String, Style)>,
    current: Option<(Vec<char>, Style, f64)>,
    input: String,
    history: Vec<String>,
    hist_idx: Option<usize>,
    scroll: usize,
    last_page: usize,
}

impl Default for Term {
    fn default() -> Self {
        Self::new()
    }
}

impl Term {
    pub fn new() -> Self {
        Term {
            lines: Vec::new(),
            queue: VecDeque::new(),
            current: None,
            input: String::new(),
            history: Vec::new(),
            hist_idx: None,
            scroll: 0,
            last_page: 10,
        }
    }

    pub fn push(&mut self, lines: Vec<Line>) {
        for l in lines {
            self.queue.push_back((l.text, l.style));
        }
        self.scroll = 0;
    }

    pub fn is_typing(&self) -> bool {
        self.current.is_some() || !self.queue.is_empty()
    }

    pub fn input(&self) -> &str {
        &self.input
    }

    pub fn scroll_offset(&self) -> usize {
        self.scroll
    }

    fn commit(&mut self, s: String, style: Style) {
        self.lines.push((s, style));
        if self.lines.len() > MAX_LINES {
            let excess = self.lines.len() - MAX_LINES;
            self.lines.drain(..excess);
        }
    }

    /// Instantly reveal everything that is still being typed.
    pub fn flush(&mut self) {
        if let Some((chars, style, _)) = self.current.take() {
            self.commit(chars.into_iter().collect(), style);
        }
        while let Some((s, style)) = self.queue.pop_front() {
            self.commit(s, style);
        }
    }

    pub fn tick(&mut self, dt_ms: f64) {
        let mut budget = dt_ms * CHARS_PER_MS;
        loop {
            if self.current.is_none() {
                match self.queue.pop_front() {
                    Some((s, style)) => self.current = Some((s.chars().collect(), style, 0.0)),
                    None => return,
                }
            }
            let (chars, style, shown) = self.current.as_mut().unwrap();
            let remaining = chars.len() as f64 - *shown;
            if remaining <= budget {
                budget -= remaining.max(0.0);
                // a short pause after each line so paragraphs breathe
                budget -= 2.0;
                let s: String = chars.iter().collect();
                let st = *style;
                self.current = None;
                self.commit(s, st);
                if budget <= 0.0 {
                    return;
                }
            } else {
                *shown += budget;
                return;
            }
        }
    }

    /// Handle a key. Returns a command when the player submits one.
    pub fn key(&mut self, key: Key) -> Option<String> {
        if self.is_typing() && !matches!(key, Key::PageUp | Key::PageDown) {
            self.flush();
        }
        match key {
            Key::Char(c) => {
                if !c.is_control() && self.input.chars().count() < MAX_INPUT {
                    self.input.push(c);
                }
                self.scroll = 0;
                None
            }
            Key::Backspace => {
                self.input.pop();
                None
            }
            Key::Enter => {
                let cmd = std::mem::take(&mut self.input);
                self.hist_idx = None;
                if cmd.trim().is_empty() {
                    return None;
                }
                if self.history.last() != Some(&cmd) {
                    self.history.push(cmd.clone());
                }
                Some(cmd)
            }
            Key::Up => {
                if self.history.is_empty() {
                    return None;
                }
                let i = match self.hist_idx {
                    None => self.history.len() - 1,
                    Some(0) => 0,
                    Some(i) => i - 1,
                };
                self.hist_idx = Some(i);
                self.input = self.history[i].clone();
                None
            }
            Key::Down => {
                match self.hist_idx {
                    Some(i) if i + 1 < self.history.len() => {
                        self.hist_idx = Some(i + 1);
                        self.input = self.history[i + 1].clone();
                    }
                    _ => {
                        self.hist_idx = None;
                        self.input.clear();
                    }
                }
                None
            }
            Key::PageUp => {
                self.scroll(self.last_page.saturating_sub(2).max(1) as i32);
                None
            }
            Key::PageDown => {
                self.scroll(-(self.last_page.saturating_sub(2).max(1) as i32));
                None
            }
            Key::Escape => {
                self.input.clear();
                self.hist_idx = None;
                None
            }
        }
    }

    /// Positive scrolls back in history, negative toward the newest output.
    pub fn scroll(&mut self, rows: i32) {
        if rows >= 0 {
            self.scroll = self.scroll.saturating_add(rows as usize);
        } else {
            self.scroll = self.scroll.saturating_sub((-rows) as usize);
        }
    }

    /// The wrapped rows that fit in a `cols` x `rows` viewport, respecting scroll.
    pub fn visible_rows(&mut self, cols: usize, rows: usize) -> Vec<(String, Style)> {
        self.last_page = rows;
        let mut out: Vec<(String, Style)> = Vec::new();
        for (s, style) in &self.lines {
            for r in wrap(s, cols) {
                out.push((r, *style));
            }
        }
        if let Some((chars, style, shown)) = &self.current {
            let n = (*shown as usize).min(chars.len());
            let partial: String = chars[..n].iter().collect();
            for r in wrap(&partial, cols) {
                out.push((r, *style));
            }
        }
        let max_scroll = out.len().saturating_sub(rows);
        self.scroll = self.scroll.min(max_scroll);
        let end = out.len() - self.scroll;
        let start = end.saturating_sub(rows);
        out.drain(start..end).collect()
    }
}

/// Word-wrap a line to `cols` characters, keeping leading indentation on
/// continuation rows and hard-splitting words that are too long.
pub fn wrap(s: &str, cols: usize) -> Vec<String> {
    let cols = cols.max(4);
    if s.chars().count() <= cols {
        // fits as-is: keep the author's spacing (ASCII art, aligned columns)
        return vec![s.to_string()];
    }
    let indent_len = s.chars().take_while(|c| *c == ' ').count().min(cols / 2);
    let indent: String = " ".repeat(indent_len);
    let mut rows = Vec::new();
    let mut cur = indent.clone();
    let mut cur_len = indent_len;
    let mut fresh = true;
    for word in s.split(' ').filter(|w| !w.is_empty()) {
        let mut word: Vec<char> = word.chars().collect();
        loop {
            let need = if fresh { word.len() } else { word.len() + 1 };
            if cur_len + need <= cols {
                if !fresh {
                    cur.push(' ');
                }
                cur.extend(word.iter());
                cur_len += need;
                fresh = false;
                break;
            }
            if fresh {
                // word longer than the row: hard split
                let take = cols - cur_len;
                cur.extend(word[..take].iter());
                word.drain(..take);
                rows.push(std::mem::take(&mut cur));
            } else {
                rows.push(std::mem::take(&mut cur));
            }
            cur = indent.clone();
            cur_len = indent_len;
            fresh = true;
        }
    }
    if !fresh || rows.is_empty() {
        rows.push(cur);
    }
    rows
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wraps_words() {
        let r = wrap("the quick brown fox jumps", 10);
        assert_eq!(r, vec!["the quick", "brown fox", "jumps"]);
        assert!(r.iter().all(|l| l.len() <= 10));
    }

    #[test]
    fn wraps_long_word_and_indent() {
        let r = wrap("  aaaaaaaaaaaaaaa bb", 8);
        assert!(r.iter().all(|l| l.chars().count() <= 8), "{:?}", r);
        assert!(r.iter().all(|l| l.starts_with("  ")), "{:?}", r);
    }

    #[test]
    fn history_and_submit() {
        let mut t = Term::new();
        for c in "look".chars() {
            t.key(Key::Char(c));
        }
        assert_eq!(t.key(Key::Enter).as_deref(), Some("look"));
        t.key(Key::Up);
        assert_eq!(t.input(), "look");
    }
}
