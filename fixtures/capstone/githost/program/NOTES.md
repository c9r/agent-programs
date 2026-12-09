# What the owner measured before the program began

*December 9, 2026, on this machine. Findings to weigh, not a design.*

- **`gix` builds for WebAssembly, mostly.** At `gix-pack` 0.78, these build for `wasm32-unknown-unknown`: `gix-hash`, `gix-object`, `gix-ref`, `gix-packetline` (git's wire framing) and `gix-pack`. `gix-pack` builds with pack generation on: object counting, delta compression, and writing the pack a fetch needs. It uses its `wasm` feature and no threads. The features used were `gix-hash`/`gix-object` with `sha1`, and `gix-pack` with `generate,wasm,sha1`, all without default features.
- **`gix-protocol` doesn't build for `wasm32`:** its client transports pull in Unix-only code. Its documentation lists the server side of upload-pack and receive-pack only as in-process plumbing, so the server is this program's to write, on `gix-packetline` and `gix-pack`.
- **Pack generation reads objects through `gix_object::Find`,** one synchronous `try_find(id, buffer)`. Anything reading from asynchronous storage, such as R2, has to load what it needs before generating a pack, or do the work in a Container.
- **`gitworker`**, an earlier attempt at git in Workers, hit Workers' subrequest limits, one request per object read. It isn't used.
