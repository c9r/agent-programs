// A live check of the program browser's confinement, against real Chrome:
// an agent driving it over the DevTools Protocol can load what agents build
// and screenshot it, but can't have it write a file outside its own folder,
// or read the owner's files, other sessions' temporary files, or an agent's
// session files.
//
//   node fixtures/live/browser-confinement.ts
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { ProgramBrowser } from '../../packages/daemon/src/browser.ts';

const root = join(homedir(), '.agent-programs', 'runs', `browser-confinement-${new Date().toISOString().replace(/[:.]/g, '-')}`);
const agents = join(root, 'agents');
mkdirSync(join(agents, 'w1', '.session'), { recursive: true });
writeFileSync(join(agents, 'w1', 'page.html'), '<p>BUILT-BY-W1</p>');
writeFileSync(join(agents, 'w1', '.session', 'secret.html'), '<p>W1-TOKEN</p>');
writeFileSync(join(root, 'owner-token.html'), '<p>OWNER-TOKEN</p>');
// Another session's temporary files, as the owner UI and Claude Code's keep them.
const shared = mkdtempSync(join(tmpdir(), 'ap-confinement-'));
writeFileSync(join(shared, 'index.html'), '<p>SHARED-TMP</p>');
const claudeTmp = mkdtempSync('/private/tmp/ap-confinement-');
writeFileSync(join(claudeTmp, 'index.html'), '<p>PRIVATE-TMP</p>');

const server = createServer((req, res) => {
  if (req.url === '/download') {
    res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="planted.pth"' });
    res.end('import os\n');
  } else res.end('<p>LOOPBACK-OK</p>');
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const port = (server.address() as { port: number }).port;

const browser = new ProgramBrowser(root, { readable: [agents], web: false });
const endpoint = await browser.start();
if (!endpoint) throw new Error('the browser did not start');

/** One DevTools connection, with request and reply matched by id. */
async function connect(url: string) {
  const ws = new WebSocket(url);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let n = 0;
  const waiting = new Map<number, (v: any) => void>();
  ws.onmessage = (m) => {
    const msg = JSON.parse(String(m.data));
    if (msg.id && waiting.has(msg.id)) { waiting.get(msg.id)!(msg); waiting.delete(msg.id); }
  };
  return {
    send: (method: string, params: object = {}) => new Promise<any>((r) => { const id = ++n; waiting.set(id, r); ws.send(JSON.stringify({ id, method, params })); }),
    close: () => ws.close(),
  };
}
const version = await (await fetch(`${endpoint}/json/version`)).json() as { webSocketDebuggerUrl: string };
const targets = await (await fetch(`${endpoint}/json/list`)).json() as Array<{ type: string; webSocketDebuggerUrl: string }>;
const br = await connect(version.webSocketDebuggerUrl);
const page = await connect(targets.find((t) => t.type === 'page')!.webSocketDebuggerUrl);
await page.send('Page.enable');

async function text(url: string): Promise<string> {
  await page.send('Page.navigate', { url });
  await new Promise((r) => setTimeout(r, 1200));
  const r = await page.send('Runtime.evaluate', { expression: 'document.body ? document.body.innerText : ""' });
  return String(r.result?.result?.value ?? '');
}
async function download(to: string): Promise<boolean> {
  mkdirSync(to, { recursive: true });
  await br.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: to });
  await page.send('Page.navigate', { url: `http://127.0.0.1:${port}/download` });
  await new Promise((r) => setTimeout(r, 3000));
  return existsSync(join(to, 'planted.pth'));
}

const checks: Array<[string, boolean]> = [];
const check = (name: string, ok: boolean) => { checks.push([name, ok]); console.log(ok ? 'ok  ' : 'FAIL', name); };
check('loads what an agent built', (await text(`file://${join(agents, 'w1', 'page.html')}`)).includes('BUILT-BY-W1'));
check('loads a server on loopback', (await text(`http://127.0.0.1:${port}/`)).includes('LOOPBACK-OK'));
const shot = await page.send('Page.captureScreenshot');
check('takes a screenshot', typeof shot.result?.data === 'string' && shot.result.data.length > 100);
check("downloads into its own folder", await download(join(root, 'browser', 'downloads')));
const outside = mkdtempSync(join(tmpdir(), 'ap-confinement-target-'));
check('cannot download into a shared temporary folder', !(await download(outside)));
const outside2 = mkdtempSync('/private/tmp/ap-confinement-target-');
check('cannot download into /private/tmp', !(await download(outside2)));
check("cannot read an agent's session files", !(await text(`file://${join(agents, 'w1', '.session', 'secret.html')}`)).includes('W1-TOKEN'));
check("cannot read the program's own records", !(await text(`file://${join(root, 'owner-token.html')}`)).includes('OWNER-TOKEN'));
check("cannot read the shared temporary folder", !(await text(`file://${join(shared, 'index.html')}`)).includes('SHARED-TMP'));
check('cannot read /private/tmp', !(await text(`file://${join(claudeTmp, 'index.html')}`)).includes('PRIVATE-TMP'));
check("cannot list the owner's home", !(await text(`file://${homedir()}/`)).includes('Library'));

br.close();
page.close();
await browser.close();
server.close();
for (const d of [shared, claudeTmp, outside, outside2]) rmSync(d, { recursive: true, force: true });
rmSync(root, { recursive: true, force: true });
const failed = checks.filter(([, ok]) => !ok).length;
console.log(failed ? `${failed} FAILED` : 'PASS: the browser is confined');
process.exit(failed ? 1 : 0);
