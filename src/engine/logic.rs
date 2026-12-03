//! The condition/effect mini-language used throughout the content files.
//!
//! Conditions (all must hold):
//!   flag:x  !flag:x        a story flag is set / not set
//!   item:x  !item:x        you carry an item
//!   room:x  !room:x        you are in a room
//!   district:x             you are in a district
//!   visited:x              you have been to a room
//!   owns:x  !owns:x        you own a business
//!   crew:x  !crew:x        someone is in your crew
//!   done:m  active:m  started:m   (and ! versions) mission state
//!   mission:m=2            mission at step 2 (also >=, <=, >, <, !=)
//!   cash>=100  heat<3 ...  compare a stat; also `owned`, `crew_size`, `turns`,
//!                          `hour`, and a collection's id (how many found)
//!   time:night             night (20-6), day, morning, afternoon, evening
//!   found:x                a secret has been found
//!   chance:30              30% random
//!
//! Effects (applied in order):
//!   cash+50  heat-1  notice=100       change a stat (clamped to its range)
//!   cash*70                           scale a stat to 70%
//!   set:x  unset:x                    flags
//!   give:item  take:item  place:item@room  remove:item
//!   goto:room                         move without walking
//!   start:m  advance:m  complete:m  reset:m
//!   own:business  recruit:crew  payday
//!   say:text  news:headline           print a line / breaking news
//!   cutscene:kind|arg|arg...          play a cutscene in the browser
//!   choice:id  end:id  fx:flash|shake|love
//!   clock:9                           pass time until the next 9:00
//!   text:contact|message  post:author|message   phone texts / social feed
//!   find:secret  disown:business  radio:station|off

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Cmp {
    Ge,
    Le,
    Gt,
    Lt,
    Eq,
    Ne,
}

impl Cmp {
    pub fn test(self, a: i64, b: i64) -> bool {
        match self {
            Cmp::Ge => a >= b,
            Cmp::Le => a <= b,
            Cmp::Gt => a > b,
            Cmp::Lt => a < b,
            Cmp::Eq => a == b,
            Cmp::Ne => a != b,
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub enum Cond {
    /// A boolean test by kind (flag, item, room, ...) and argument, maybe negated.
    Is {
        kind: String,
        arg: String,
        negate: bool,
    },
    /// Compare a number (stat name, or `mission:<id>`) with a value.
    Compare {
        name: String,
        cmp: Cmp,
        value: i64,
    },
    Chance(u32),
}

pub const BOOL_KINDS: &[&str] =
    &["flag", "item", "room", "district", "visited", "owns", "crew", "done", "active", "started", "time", "found"];

pub const TIMES: &[&str] = &["night", "day", "morning", "afternoon", "evening"];

fn split_cmp(s: &str) -> Option<(&str, Cmp, &str)> {
    for (op, cmp) in [
        (">=", Cmp::Ge),
        ("<=", Cmp::Le),
        ("!=", Cmp::Ne),
        ("==", Cmp::Eq),
        (">", Cmp::Gt),
        ("<", Cmp::Lt),
        ("=", Cmp::Eq),
    ] {
        if let Some(i) = s.find(op) {
            return Some((s[..i].trim(), cmp, s[i + op.len()..].trim()));
        }
    }
    None
}

pub fn parse_cond(src: &str) -> Result<Cond, String> {
    let s = src.trim();
    if let Some(rest) = s.strip_prefix("chance:") {
        return rest.trim().parse().map(Cond::Chance).map_err(|_| format!("bad chance in `{src}`"));
    }
    if let Some((name, cmp, value)) = split_cmp(s) {
        let value = value.parse::<i64>().map_err(|_| format!("bad number in `{src}`"))?;
        if name.is_empty() {
            return Err(format!("missing name in `{src}`"));
        }
        return Ok(Cond::Compare { name: name.to_string(), cmp, value });
    }
    let (negate, body) = match s.strip_prefix('!') {
        Some(b) => (true, b),
        None => (false, s),
    };
    let (kind, arg) = body.split_once(':').ok_or_else(|| format!("can't read condition `{src}`"))?;
    if !BOOL_KINDS.contains(&kind) {
        return Err(format!("unknown condition kind `{kind}` in `{src}`"));
    }
    if arg.trim().is_empty() {
        return Err(format!("missing argument in `{src}`"));
    }
    Ok(Cond::Is { kind: kind.to_string(), arg: arg.trim().to_string(), negate })
}

#[derive(Clone, Debug, PartialEq)]
pub enum Effect {
    Stat {
        name: String,
        op: char,
        value: i64,
    },
    /// kind:arg effects; see the module docs for the list.
    Do {
        kind: String,
        arg: String,
    },
}

pub const EFFECT_KINDS: &[&str] = &[
    "set", "unset", "give", "take", "place", "remove", "goto", "start", "advance", "complete", "reset", "own",
    "recruit", "payday", "say", "news", "cutscene", "choice", "end", "fx", "clock", "text", "post", "find", "disown",
    "radio",
];

pub fn parse_effect(src: &str) -> Result<Effect, String> {
    let s = src.trim();
    if s == "payday" {
        return Ok(Effect::Do { kind: "payday".into(), arg: String::new() });
    }
    if let Some((kind, arg)) = s.split_once(':') {
        if EFFECT_KINDS.contains(&kind) {
            if arg.trim().is_empty() {
                return Err(format!("missing argument in `{src}`"));
            }
            return Ok(Effect::Do { kind: kind.to_string(), arg: arg.trim().to_string() });
        }
    }
    for op in ['+', '-', '=', '*'] {
        if let Some(i) = s.find(op) {
            let name = s[..i].trim();
            let value = s[i + 1..].trim();
            if name.is_empty() || !name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
                break;
            }
            let value = value.parse::<i64>().map_err(|_| format!("bad number in `{src}`"))?;
            return Ok(Effect::Stat { name: name.to_string(), op, value });
        }
    }
    Err(format!("can't read effect `{src}`"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_conditions() {
        assert_eq!(parse_cond("cash>=100").unwrap(), Cond::Compare { name: "cash".into(), cmp: Cmp::Ge, value: 100 });
        assert_eq!(parse_cond("!flag:car").unwrap(), Cond::Is { kind: "flag".into(), arg: "car".into(), negate: true });
        assert_eq!(
            parse_cond("mission:wheels=2").unwrap(),
            Cond::Compare { name: "mission:wheels".into(), cmp: Cmp::Eq, value: 2 }
        );
        assert!(parse_cond("bogus:thing").is_err());
        assert!(parse_cond("cash>=lots").is_err());
    }

    #[test]
    fn parses_effects() {
        assert_eq!(parse_effect("heat+2").unwrap(), Effect::Stat { name: "heat".into(), op: '+', value: 2 });
        assert_eq!(parse_effect("cash-15").unwrap(), Effect::Stat { name: "cash".into(), op: '-', value: 15 });
        assert_eq!(
            parse_effect("cutscene:mission|WHEELS|+$50").unwrap(),
            Effect::Do { kind: "cutscene".into(), arg: "mission|WHEELS|+$50".into() }
        );
        assert_eq!(
            parse_effect("say:Hello there: friend").unwrap(),
            Effect::Do { kind: "say".into(), arg: "Hello there: friend".into() }
        );
        assert!(parse_effect("explode").is_err());
        assert_eq!(parse_effect("cash*70").unwrap(), Effect::Stat { name: "cash".into(), op: '*', value: 70 });
        assert_eq!(
            parse_effect("text:rosa|Come by, mijo.").unwrap(),
            Effect::Do { kind: "text".into(), arg: "rosa|Come by, mijo.".into() }
        );
        assert_eq!(
            parse_cond("time:night").unwrap(),
            Cond::Is { kind: "time".into(), arg: "night".into(), negate: false }
        );
    }
}
