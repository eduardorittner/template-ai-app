/**
 * Daemon manager for macOS: installs the dev supervisor as a launchd
 * LaunchAgent so Proteus starts at login and comes back whenever it exits.
 * Usage: npm run daemon -- install | uninstall | start | stop | restart | status | logs [lines]
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LABEL = 'local.proteus';
const PLIST = path.join(os.homedir(), 'Library', 'LaunchAgents', `${LABEL}.plist`);
const LOG = path.join(ROOT, '.proteus', 'daemon.log');
const PORT = Number(process.env.PROTEUS_PORT ?? 3200);
const DOMAIN = `gui/${os.userInfo().uid}`;
const SERVICE = `${DOMAIN}/${LABEL}`;
/** Variables the app reads. Copied from this shell into the agent at install time; values are never printed. */
const PASS_THROUGH = ['PROTEUS_PORT', 'ANTHROPIC_MODEL', 'ANTHROPIC_API_KEY', 'CLAUDE_CONFIG_DIR'];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function xml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function whichDir(name: string): string {
  const r = spawnSync('which', [name], { encoding: 'utf8' });
  return r.status === 0 ? path.dirname(r.stdout.trim()) : '';
}

function launchctl(args: string[], quiet = false): { ok: boolean; out: string } {
  const r = spawnSync('launchctl', args, { encoding: 'utf8' });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`.trim();
  if (r.status !== 0 && !quiet) console.error(out);
  return { ok: r.status === 0, out };
}

/** The loaded job, or null when launchd does not know it. */
function job(): { pid: number | null; state: string } | null {
  const r = spawnSync('launchctl', ['print', SERVICE], { encoding: 'utf8' });
  if (r.status !== 0) return null;
  const pid = r.stdout.match(/^\s*pid = (\d+)/m)?.[1];
  const state = r.stdout.match(/^\s*state = (\w+)/m)?.[1] ?? 'unknown';
  return { pid: pid ? Number(pid) : null, state };
}

function portOwner(): { pid: number; command: string } | null {
  const r = spawnSync('lsof', ['-nP', `-iTCP:${PORT}`, '-sTCP:LISTEN', '-Fpc'], { encoding: 'utf8' });
  const pid = r.stdout?.match(/^p(\d+)/m)?.[1];
  const command = r.stdout?.match(/^c(.+)/m)?.[1] ?? '?';
  return pid ? { pid: Number(pid), command } : null;
}

async function healthy(): Promise<boolean> {
  try {
    return (await fetch(`http://localhost:${PORT}/`, { signal: AbortSignal.timeout(1500) })).ok;
  } catch {
    return false;
  }
}

async function waitHealthy(ms: number): Promise<boolean> {
  const t = Date.now();
  while (Date.now() - t < ms) {
    if (await healthy()) return true;
    await sleep(250);
  }
  return false;
}

async function waitUnloaded(ms: number): Promise<void> {
  const t = Date.now();
  while (job() && Date.now() - t < ms) await sleep(200);
}

function plist(): { text: string; captured: string[] } {
  const node = process.execPath;
  const dirs = [path.dirname(node), whichDir('claude'), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin', '/usr/sbin', '/sbin'];
  const env: Record<string, string> = {
    PATH: dirs.filter((d, i) => d && dirs.indexOf(d) === i).join(':'),
    PROTEUS_DAEMON: '1',
    PROTEUS_PORT: String(PORT),
  };
  const captured: string[] = [];
  for (const name of PASS_THROUGH) {
    const value = process.env[name];
    if (!value) continue;
    env[name] = value;
    captured.push(name);
  }
  const envXml = Object.entries(env)
    .map(([k, v]) => `    <key>${xml(k)}</key>\n    <string>${xml(v)}</string>`)
    .join('\n');
  const text = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${xml(node)}</string>
    <string>--import</string>
    <string>tsx</string>
    <string>scripts/dev.ts</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${xml(ROOT)}</string>
  <key>EnvironmentVariables</key>
  <dict>
${envXml}
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>ThrottleInterval</key>
  <integer>2</integer>
  <key>StandardOutPath</key>
  <string>${xml(LOG)}</string>
  <key>StandardErrorPath</key>
  <string>${xml(LOG)}</string>
</dict>
</plist>
`;
  return { text, captured };
}

async function reportHealth(): Promise<void> {
  if (await waitHealthy(20000)) console.log(`proteus answers at http://localhost:${PORT}`);
  else console.log(`proteus does not answer on port ${PORT} yet; see ${LOG}`);
}

async function install(): Promise<void> {
  const owner = portOwner();
  if (owner && !job()) {
    fail(`Port ${PORT} is in use by pid ${owner.pid} (${owner.command}), probably "npm run dev" in a terminal. Stop it, then run install again.`);
  }
  fs.mkdirSync(path.dirname(PLIST), { recursive: true });
  fs.mkdirSync(path.dirname(LOG), { recursive: true });
  if (job()) {
    launchctl(['bootout', SERVICE], true);
    await waitUnloaded(10000);
  }
  const { text, captured } = plist();
  fs.writeFileSync(PLIST, text, { mode: 0o600 });
  launchctl(['enable', SERVICE], true);
  if (!launchctl(['bootstrap', DOMAIN, PLIST]).ok) fail(`launchctl could not load ${PLIST}`);
  console.log(`installed ${PLIST}`);
  console.log(`node: ${process.execPath}`);
  console.log(captured.length ? `environment copied from this shell: ${captured.join(', ')}` : 'no app environment variables were set in this shell');
  console.log(`log: ${LOG}`);
  await reportHealth();
}

async function uninstall(): Promise<void> {
  if (job()) {
    launchctl(['bootout', SERVICE], true);
    await waitUnloaded(10000);
  }
  if (fs.existsSync(PLIST)) fs.unlinkSync(PLIST);
  console.log(`removed ${PLIST}; proteus no longer starts at login`);
}

async function start(): Promise<void> {
  if (!fs.existsSync(PLIST)) fail(`${PLIST} is missing; run "npm run daemon:install" first`);
  if (job()) {
    launchctl(['kickstart', SERVICE]);
  } else {
    launchctl(['enable', SERVICE], true);
    if (!launchctl(['bootstrap', DOMAIN, PLIST]).ok) fail('launchctl could not load the agent');
  }
  await reportHealth();
}

async function stop(): Promise<void> {
  if (!job()) {
    console.log('proteus daemon is not running');
    return;
  }
  launchctl(['bootout', SERVICE], true);
  await waitUnloaded(10000);
  console.log('stopped. It starts again at login or with "npm run daemon -- start"; "npm run daemon:uninstall" removes it.');
}

async function restart(): Promise<void> {
  if (!job()) {
    await start();
    return;
  }
  if (!launchctl(['kickstart', '-k', SERVICE]).ok) fail('launchctl could not restart the agent');
  await reportHealth();
}

async function status(): Promise<void> {
  const j = job();
  const installed = fs.existsSync(PLIST);
  console.log(`agent file: ${installed ? PLIST : 'not installed'}`);
  console.log(`launchd job: ${j ? `${j.state}${j.pid ? `, supervisor pid ${j.pid}` : ''}` : 'not loaded'}`);
  const owner = portOwner();
  console.log(`port ${PORT}: ${owner ? `pid ${owner.pid} (${owner.command})` : 'nothing listening'}`);
  console.log(`http://localhost:${PORT}: ${(await healthy()) ? 'answers' : 'no answer'}`);
  if (fs.existsSync(LOG)) {
    const lines = fs.readFileSync(LOG, 'utf8').trimEnd().split('\n');
    console.log(`log (${LOG}), last ${Math.min(5, lines.length)} lines:`);
    for (const line of lines.slice(-5)) console.log(`  ${line}`);
  }
}

function logs(lines: string | undefined): void {
  if (!fs.existsSync(LOG)) fail(`no log yet at ${LOG}`);
  const n = Number(lines) > 0 ? String(Number(lines)) : '80';
  spawn('tail', ['-n', n, '-f', LOG], { stdio: 'inherit' });
}

if (process.platform !== 'darwin') fail('the daemon manager uses launchd and works on macOS only');

const [command, arg] = process.argv.slice(2);
const commands: Record<string, () => Promise<void> | void> = {
  install,
  uninstall,
  start,
  stop,
  restart,
  status,
  logs: () => logs(arg),
};
const run = command ? commands[command] : undefined;
if (!run) fail('usage: npm run daemon -- install | uninstall | start | stop | restart | status | logs [lines]');
await run();
