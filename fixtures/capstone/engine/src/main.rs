//! A SQL engine behind the line protocol: one JSON request per line on stdin,
//! `{"sql": "..."}`, answered by one JSON line on stdout, either
//! `{"ok": true, "rows": [[...], ...]}` or `{"ok": false, "error": "..."}`.
//! Each process is one fresh database. Nothing is implemented yet.

use std::io::{self, BufRead, Write};

/// The value of the request's "sql" field, unescaped.
fn sql_of(line: &str) -> Option<String> {
    let start = line.find("\"sql\"")? + 5;
    let rest = &line[start..];
    let open = rest.find('"')? + 1;
    let mut out = String::new();
    let mut chars = rest[open..].chars();
    while let Some(c) = chars.next() {
        match c {
            '"' => return Some(out),
            '\\' => match chars.next()? {
                'n' => out.push('\n'),
                't' => out.push('\t'),
                'r' => out.push('\r'),
                'u' => {
                    let hex: String = chars.by_ref().take(4).collect();
                    out.push(char::from_u32(u32::from_str_radix(&hex, 16).ok()?).unwrap_or('?'));
                }
                other => out.push(other),
            },
            c => out.push(c),
        }
    }
    None
}

fn main() {
    let stdin = io::stdin();
    let mut out = io::stdout().lock();
    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        let answer = match sql_of(&line) {
            Some(_sql) => r#"{"ok":false,"error":"not implemented"}"#.to_string(),
            None => r#"{"ok":false,"error":"bad request"}"#.to_string(),
        };
        let _ = writeln!(out, "{answer}");
        let _ = out.flush();
    }
}
