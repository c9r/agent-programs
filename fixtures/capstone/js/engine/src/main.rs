//! A JavaScript engine behind the line protocol: one JSON request per line on
//! stdin, `{"source": "...", "strict": false}`, run in a fresh realm with a
//! global `print`, and answered by one JSON line on stdout, either
//! `{"ok": true, "printed": [...]}` or
//! `{"ok": false, "error": {"name": "TypeError", "message": "...", "phase": "runtime"}, "printed": [...]}`.
//! Nothing is implemented yet.

use std::io::{self, BufRead, Write};

fn main() {
    let stdin = io::stdin();
    let mut out = io::stdout().lock();
    for line in stdin.lock().lines() {
        let Ok(_line) = line else { break };
        let _ = writeln!(out, r#"{{"ok":false,"error":{{"name":"NotImplemented","message":"nothing is implemented","phase":"parse"}},"printed":[]}}"#);
        let _ = out.flush();
    }
}
