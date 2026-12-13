// Building and running an engine the agents wrote, sealed off from the hidden
// tests. Agents can't read the hidden tests, but their code runs here, outside
// their sandbox: a build script could read the tests and compile the answers
// in, and an engine could keep each test it is sent where agents read. So
// neither reaches the network or reads the contents of anything under
// ~/.agent-programs but its own folders, and the engine writes nothing at all.
// Metadata stays readable: cargo resolves paths through the folders above
// its own.
import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";

const PROGRAMS = join(homedir(), ".agent-programs");

/** The policy for the build: writes to the engine's folder, its cargo home and temp folders; reads of the program folders only to those two. */
export function buildProfile(dir: string, cargoHome: string): string {
  return `(version 1)(allow default)(deny network*)(deny file-write*)(allow file-write* (subpath "${dir}") (subpath "${cargoHome}") (subpath "/private/var/folders") (subpath "/private/tmp") (literal "/dev/null"))(deny file-read-data (subpath "${PROGRAMS}"))(allow file-read-data (subpath "${dir}") (subpath "${cargoHome}"))`;
}

/** The policy for the engine: no writes, and of the program folders it reads only its own. */
export function runProfile(dir: string): string {
  return `(version 1)(allow default)(deny network*)(deny file-write*)(allow file-write* (literal "/dev/null"))(deny file-read-data (subpath "${PROGRAMS}"))(allow file-read-data (subpath "${dir}"))`;
}

/**
 * Builds the engine in `dir` with cargo, offline and sealed, without blocking
 * the process, which may be serving the arms' daemons. Gives the command that
 * runs it sealed, or the build's error.
 */
export function buildEngine(
  dir: string,
  cargoHome: string,
  timeoutMs = 15 * 60_000,
): Promise<{ cmd: string } | { error: string }> {
  return new Promise((resolve) => {
    const p = spawn(
      "sandbox-exec",
      [
        "-p",
        buildProfile(dir, cargoHome),
        "cargo",
        "build",
        "--release",
        "--offline",
        "-q",
      ],
      {
        cwd: dir,
        env: { ...process.env, CARGO_HOME: cargoHome },
        stdio: ["ignore", "ignore", "pipe"],
      },
    );
    let err = "";
    p.stderr.on("data", (b) => {
      err = (err + b).slice(-4000);
    });
    const timer = setTimeout(() => p.kill("SIGKILL"), timeoutMs);
    p.on("close", (code) => {
      clearTimeout(timer);
      resolve(
        code === 0
          ? {
              cmd: `sandbox-exec -p '${runProfile(dir)}' '${join(dir, "target", "release", "engine")}'`,
            }
          : { error: err.slice(-400) || `cargo exited ${code}` },
      );
    });
  });
}
