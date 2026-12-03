//! Output lines and the light markup used in content text.
//!
//! In content strings:
//! * Lines are joined into paragraphs; a blank line starts a new paragraph.
//! * A line starting with `@style ` gets that style: @title @lucia @dim
//!   @good @warn @news @ending @phone @radio.
//! * A line starting with an UPPERCASE NAME followed by `:` is dialogue and
//!   starts its own line (`LUCIA:` is drawn in pink).
//! * A line starting with two spaces is kept as-is (poems, lists).
//! * `{cash}`, `{heat}` etc. are replaced with stat values.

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
    News,
    Phone,
    Radio,
}

#[derive(Clone, Debug)]
pub struct Line {
    pub text: String,
    pub style: Style,
}

impl Line {
    pub fn new(text: impl Into<String>, style: Style) -> Self {
        Line { text: text.into(), style }
    }
}

pub fn style_named(name: &str) -> Option<Style> {
    Some(match name {
        "title" => Style::Title,
        "lucia" | "pink" => Style::Lucia,
        "dim" => Style::Dim,
        "good" => Style::Good,
        "warn" => Style::Warn,
        "news" => Style::News,
        "ending" => Style::Ending,
        "phone" => Style::Phone,
        "radio" => Style::Radio,
        "normal" => Style::Normal,
        _ => return None,
    })
}

/// If `line` starts with `NAME:` (uppercase speaker), return the speaker.
fn speaker(line: &str) -> Option<&str> {
    let (name, _) = line.split_once(':')?;
    if name.len() < 2 || name.len() > 28 {
        return None;
    }
    let ok = name.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit() || " .'-\"".contains(c))
        && name.chars().any(|c| c.is_ascii_uppercase());
    ok.then_some(name)
}

/// Turn a content string into styled output lines.
pub fn render(src: &str, base: Style) -> Vec<Line> {
    let mut out: Vec<Line> = Vec::new();
    let mut para = String::new();
    let mut para_style = base;
    let flush = |out: &mut Vec<Line>, para: &mut String, style: Style| {
        if !para.is_empty() {
            out.push(Line::new(std::mem::take(para), style));
        }
    };
    for raw in src.trim_matches('\n').lines() {
        let line = raw.trim_end();
        if line.trim().is_empty() {
            flush(&mut out, &mut para, para_style);
            out.push(Line::new("", Style::Normal));
            para_style = base;
            continue;
        }
        if let Some(rest) = line.trim_start().strip_prefix('@') {
            let (name, text) = rest.split_once(' ').unwrap_or((rest, ""));
            if let Some(st) = style_named(name) {
                flush(&mut out, &mut para, para_style);
                para.push_str(text.trim());
                para_style = st;
                continue;
            }
        }
        if line.starts_with("  ") {
            flush(&mut out, &mut para, para_style);
            out.push(Line::new(line, base));
            para_style = base;
            continue;
        }
        let trimmed = line.trim();
        if let Some(name) = speaker(trimmed) {
            flush(&mut out, &mut para, para_style);
            para.push_str(trimmed);
            para_style = if name.trim() == "LUCIA" { Style::Lucia } else { Style::Warn };
            continue;
        }
        if !para.is_empty() {
            para.push(' ');
        }
        para.push_str(trimmed);
    }
    flush(&mut out, &mut para, para_style);
    out
}

/// Replace `{name}` with `lookup(name)` where it returns a value.
pub fn interpolate(src: &str, lookup: impl Fn(&str) -> Option<String>) -> String {
    let mut out = String::with_capacity(src.len());
    let mut rest = src;
    while let Some(i) = rest.find('{') {
        out.push_str(&rest[..i]);
        let after = &rest[i + 1..];
        match after.find('}') {
            Some(j) if j <= 24 => {
                let key = &after[..j];
                match lookup(key) {
                    Some(v) => out.push_str(&v),
                    None => {
                        out.push('{');
                        out.push_str(key);
                        out.push('}');
                    }
                }
                rest = &after[j + 1..];
            }
            _ => {
                out.push('{');
                rest = after;
            }
        }
    }
    out.push_str(rest);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn joins_paragraphs_and_styles_speakers() {
        let lines = render(
            "You walk in.\nIt smells of bleach.\n\nABUELA ROSA: Sit, mijo.\nLUCIA: Who?\n@dim (a hint)\n  a poem line",
            Style::Normal,
        );
        let t: Vec<(&str, Style)> = lines.iter().map(|l| (l.text.as_str(), l.style)).collect();
        assert_eq!(
            t,
            vec![
                ("You walk in. It smells of bleach.", Style::Normal),
                ("", Style::Normal),
                ("ABUELA ROSA: Sit, mijo.", Style::Warn),
                ("LUCIA: Who?", Style::Lucia),
                ("(a hint)", Style::Dim),
                ("  a poem line", Style::Normal),
            ]
        );
    }

    #[test]
    fn interpolates() {
        let s = interpolate("You have ${cash} and {nope}.", |k| (k == "cash").then(|| "50".to_string()));
        assert_eq!(s, "You have $50 and {nope}.");
    }
}
