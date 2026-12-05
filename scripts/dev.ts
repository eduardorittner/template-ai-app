/**
 * Dev supervisor: runs src/main.ts, restarts it when files under src/ or
 * scripts/ change, and defers the restart while an agent turn is running so
 * an agent is never killed in the middle of its own edits.
 *
 * Recovery: each time the server reports ready, the supervisor saves a
 * snapshot of the working tree as refs/proteus/last-good. If the server then
 * exits before it is ready, the supervisor runs that snapshot from a worktree
 * in .proteus/recovery, so the chat stays usable and an agent can fix the
 * current code. The next change tries the current code again.
 *
 * Under launchd (PROTEUS_DAEMON=1, see daemon.ts) a change to this file makes
 * it exit, and launchd starts the new version.
 */
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCAL = path.join(ROOT, '.proteus');
const RECOVERY_DIR = path.join(LOCAL, 'recovery');
const ERROR_FILE = path.join(LOCAL, 'recovery-error.txt');
const LAST_GOOD = 'refs/proteus/last-good';
const WATCH = ['src', 'scripts'];
const IGNORED = /(^|\/)(\.[^/]*|.*~|.*\.swp|.*\.tmp)$/;
const SELF = 'scripts/dev.ts';
const DAEMON = process.env.PROTEUS_DAEMON === '1';
const RETRY_MS = 5000;

let child: ChildProcess | null = null;
let mode: 'current' | 'recovery' = 'current';
let ready = false;
let stderrTail = '';
let busy = false;
let pending = false;
let restarting = false;
let stopping = false;
let timer: NodeJS.Timeout | null = null;
let selfChanged = false;

const log = (msg: string) =>
  console.log(process.stdout.isTTY ? `\x1b[36m[dev]\x1b[0m ${msg}` : `${new Date().toISOString()} [dev] ${msg}`);

function git(args: string[], env?: NodeJS.ProcessEnv): string {
  return execFileSync('git', args, { cwd: ROOT, env: { ...process.env, ...env }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/** Saves the working tree as it is now (tracked and new files, not ignored ones) as the last good version. */
function saveLastGood(): void {
  const index = path.join(LOCAL, 'last-good.index');
  try {
    fs.mkdirSync(LOCAL, { recursive: true });
    fs.rmSync(index, { force: true });
    const env = { GIT_INDEX_FILE: index };
    let parent: string[] = [];
    try {
      parent = ['-p', git(['rev-parse', '--verify', 'HEAD'])];
      git(['read-tree', 'HEAD'], env);
    } catch {
      // A repository with no commits: the snapshot has no parent.
    }
    git(['add', '-A'], env);
    const tree = git(['write-tree'], env);
    const commit = git(['commit-tree', tree, ...parent, '-m', 'Last version that started'], env);
    git(['update-ref', LAST_GOOD, commit]);
  } catch (err) {
    log(`could not save the last good version: ${err instanceof Error ? err.message.split('\n')[0] : err}`);
  } finally {
    fs.rmSync(index, { force: true });
  }
}

/** Checks out the last good version in .proteus/recovery. Returns false when there is none. */
function prepareRecovery(): boolean {
  try {
    git(['rev-parse', '--verify', LAST_GOOD]);
  } catch {
    return false;
  }
  try {
    try {
      git(['worktree', 'remove', '--force', RECOVERY_DIR]);
    } catch {
      fs.rmSync(RECOVERY_DIR, { recursive: true, force: true });
    }
    git(['worktree', 'prune']);
    git(['worktree', 'add', '--detach', RECOVERY_DIR, LAST_GOOD]);
    fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(RECOVERY_DIR, 'node_modules'), 'junction');
    return true;
  } catch (err) {
    log(`could not prepare the recovery worktree: ${err instanceof Error ? err.message.split('\n')[0] : err}`);
    return false;
  }
}

function start(next: 'current' | 'recovery' = 'current'): void {
  mode = next;
  ready = false;
  stderrTail = '';
  const recovery = mode === 'recovery';
  child = spawn(process.execPath, ['--import', 'tsx', 'src/main.ts'], {
    cwd: recovery ? RECOVERY_DIR : ROOT,
    stdio: ['inherit', 'inherit', 'pipe', 'ipc'],
    env: {
      ...process.env,
      PROTEUS_SUPERVISED: '1',
      ...(recovery ? { PROTEUS_HOME: ROOT, PROTEUS_RECOVERY: '1', PROTEUS_RECOVERY_ERROR: ERROR_FILE } : {}),
    },
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    process.stderr.write(chunk);
    stderrTail = (stderrTail + chunk.toString()).slice(-8000);
  });
  child.on('message', (msg: unknown) => {
    const m = msg as { type?: string; busy?: boolean };
    if (m?.type === 'ready') {
      ready = true;
      if (mode === 'current') saveLastGood();
      return;
    }
    if (m?.type !== 'agent') return;
    busy = Boolean(m.busy);
    if (!busy && pending) {
      log('agent turn finished; applying deferred restart');
      restart();
    }
  });
  child.on('exit', (code, signal) => {
    child = null;
    busy = false;
    if (stopping) return;
    if (restarting) {
      restarting = false;
      start('current');
      return;
    }
    if (!ready && mode === 'current') {
      fs.mkdirSync(LOCAL, { recursive: true });
      fs.writeFileSync(ERROR_FILE, stderrTail || `The server exited with ${code ?? signal} before it was ready.`);
      if (prepareRecovery()) {
        log('the current code does not start; running the last version that started (recovery mode)');
        start('recovery');
      } else {
        log(`the current code does not start and there is no earlier version that started; trying again in ${RETRY_MS / 1000}s`);
        setTimeout(() => !child && start('current'), RETRY_MS);
      }
      return;
    }
    if (!ready) {
      log(`the recovery version does not start either; trying the current code again in ${RETRY_MS / 1000}s`);
      setTimeout(() => !child && start('current'), RETRY_MS);
      return;
    }
    log(`server exited (${code ?? signal}); restarting in 1s`);
    setTimeout(() => !child && start(mode), 1000);
  });
}

function restart(): void {
  pending = false;
  if (selfChanged && DAEMON) {
    log('supervisor changed; exiting so launchd starts the new version');
    stopping = true;
    child?.kill('SIGTERM');
    setTimeout(() => process.exit(0), 6000);
    child?.once('exit', () => process.exit(0));
    return;
  }
  if (!child) {
    start('current');
    return;
  }
  restarting = true;
  child.kill('SIGTERM');
}

function onChange(file: string): void {
  if (file === SELF) {
    selfChanged = true;
    if (!DAEMON) log('scripts/dev.ts changed; restart "npm run dev" to pick it up');
  }
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    if (busy) {
      if (!pending) log(`${file} changed; restart deferred until the agent turn ends`);
      pending = true;
      return;
    }
    log(`${file} changed; ${mode === 'recovery' ? 'trying the current code again' : 'restarting'}`);
    restart();
  }, 250);
}

for (const dir of WATCH) {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) continue;
  fs.watch(abs, { recursive: true }, (_event, filename) => {
    if (!filename) return;
    const rel = path.posix.join(dir, filename.toString().split(path.sep).join('/'));
    if (IGNORED.test(rel)) return;
    onChange(rel);
  });
}

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    stopping = true;
    if (!child) process.exit(0);
    // The server syncs the data before it exits; give it a few seconds.
    child.once('exit', () => process.exit(0));
    child.kill('SIGTERM');
    setTimeout(() => process.exit(0), 6000);
  });
}

log(`watching src/ and scripts/${DAEMON ? ' (launchd daemon)' : ''}`);
start('current');
