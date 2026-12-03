//! Embeds every `content/**/*.toml` file in the binary, in path order, so a
//! new district or mission file is picked up without touching any code.

use std::{env, fs, path::Path};

fn collect(dir: &Path, out: &mut Vec<String>) {
    let Ok(rd) = fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let p = e.path();
        if p.is_dir() {
            collect(&p, out);
        } else if p.extension().is_some_and(|x| x == "toml") {
            out.push(p.to_string_lossy().replace('\\', "/"));
        }
    }
}

fn main() {
    let root = env::var("CARGO_MANIFEST_DIR").unwrap();
    let content = Path::new(&root).join("content");
    println!("cargo:rerun-if-changed=content");
    let mut files = Vec::new();
    collect(&content, &mut files);
    files.sort();
    let mut src = String::from("pub const CONTENT_FILES: &[(&str, &str)] = &[\n");
    for f in &files {
        println!("cargo:rerun-if-changed={f}");
        let rel = f.strip_prefix(&format!("{}/", root.replace('\\', "/"))).unwrap_or(f);
        src += &format!("    ({rel:?}, include_str!({f:?})),\n");
    }
    src += "];\n";
    let out = Path::new(&env::var("OUT_DIR").unwrap()).join("content_files.rs");
    fs::write(out, src).unwrap();
}
