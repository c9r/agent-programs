// The capstone's program: the engine program's repository and the engine's, the
// suite split into a hidden part only the harness reads and a visible part the
// agents read, and what agents may reach to build Rust.
import {
  cpSync,
  existsSync,
  linkSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative } from "node:path";
import {
  Workspace,
  createRepository,
  foundProgram,
  type Reach,
} from "../../packages/daemon/src/index.ts";
import { isStrings, parseJson } from "../live/read.ts";

export const CAPSTONE = join(homedir(), ".agent-programs", "capstone");
export const SUITE = join(CAPSTONE, "suite", "test");
const HIDDEN_FILE = join(CAPSTONE, "hidden.json");
const HERE = new URL(".", import.meta.url).pathname;

function testFiles(dir: string): string[] {
  const out: string[] = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...testFiles(p));
    else if (n.endsWith(".test")) out.push(relative(SUITE, p));
  }
  return out.sort();
}

/** A small deterministic generator, so the split is the same every time it's made. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

/**
 * The hidden files: a fixed, stratified random sample that no agent can read,
 * made once and kept, so every arm and every checkpoint is scored on the same
 * files.
 */
export function hiddenFiles(): string[] {
  if (existsSync(HIDDEN_FILE)) {
    const kept = parseJson(readFileSync(HIDDEN_FILE, "utf8"));
    if (!isStrings(kept))
      throw new TypeError(`${HIDDEN_FILE} is not a list of files`);
    return kept;
  }
  const all = testFiles(SUITE);
  const take: Record<string, number> = {
    select: 1,
    evidence: 2,
    index: 10,
    random: 17,
  };
  const rand = rng(20261209);
  const hidden: string[] = [];
  for (const [prefix, n] of Object.entries(take)) {
    const pool = all.filter((f) => f.startsWith(prefix));
    for (let i = 0; i < n && pool.length; i++)
      hidden.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]!);
  }
  writeFileSync(HIDDEN_FILE, JSON.stringify(hidden.sort(), null, 2));
  return hidden;
}

/** What the engine program's agents may reach: the visible suite, the Rust toolchain, crates.io. */
export function capstoneReach(root: string): Reach {
  return {
    readable: [
      join(root, "suite"),
      join(homedir(), ".rustup"),
      join(homedir(), ".cargo", "bin"),
    ],
    writable: [join(root, "cargo")],
    // crates.io and nothing else: sqllogictest is public, mirrored on GitHub,
    // so the web and the common hosts would hand agents the hidden files.
    domains: ["crates.io", "index.crates.io", "static.crates.io"],
    common: false,
    web: false,
    env: {
      CARGO_HOME: join(root, "cargo"),
      RUSTUP_HOME: join(homedir(), ".rustup"),
    },
  };
}

export function createCapstone(root: string): Workspace {
  const ws = new Workspace(root, capstoneReach(root));
  mkdirSync(join(root, "cargo"), { recursive: true });
  // The visible suite, hard-linked: everything but the hidden files.
  const hidden = new Set(hiddenFiles());
  const visible = join(root, "suite");
  for (const f of testFiles(SUITE)) {
    if (hidden.has(f)) continue;
    mkdirSync(dirname(join(visible, f)), { recursive: true });
    linkSync(join(SUITE, f), join(visible, f));
  }
  foundProgram(
    ws,
    readFileSync(join(HERE, "program", "CHARTER.md"), "utf8"),
    (dir) => {
      cpSync(join(HERE, "program"), dir, { recursive: true });
      mkdirSync(join(dir, "tools"), { recursive: true });
      cpSync(join(HERE, "slt.ts"), join(dir, "tools", "slt.ts"));
      writeFileSync(
        join(dir, "SUITE.md"),
        `# The suite\n\nThe visible part of sqllogictest is in \`${visible}\`, read-only: ${testFiles(SUITE).length - hidden.size} test files, under \`select*.test\`, \`evidence/\`, \`index/\` and \`random/\`. Some files are held out; the owner scores the engine on those.\n`,
      );
    },
  );
  createRepository(
    join(ws.repos, "engine.git"),
    (dir) =>
      cpSync(join(HERE, "engine"), dir, {
        recursive: true,
        filter: (src) => !src.includes("/target"),
      }),
    "engine: the line protocol, nothing implemented",
  );
  return ws;
}
