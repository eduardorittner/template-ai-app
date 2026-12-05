/**
 * Data sync. On a timer (and at start, on request and before exit) it
 * commits the changes in the data folder, merges what other machines pushed
 * and pushes the result. A file that both sides changed is never lost: this
 * machine's copy stays in place and the other copy is saved next to it as
 * "<file>.conflict-<time>".
 */
import fs from 'node:fs';
import path from 'node:path';
import { bus } from '../core/bus';
import { getConfig } from '../core/config';
import { currentBranch, git, gitMaybe, gitShowStage, GitError } from './git';

export interface SyncStatus {
  state: 'off' | 'idle' | 'syncing' | 'error';
  /** Time of the last sync that finished without an error. */
  lastAt: number | null;
  /** Error text when state is 'error'. */
  message: string;
  /** Conflict copies made by the last merge. */
  conflicts: string[];
}

let status: SyncStatus = { state: 'off', lastAt: null, message: '', conflicts: [] };
let running: Promise<void> | null = null;
let timer: NodeJS.Timeout | null = null;

export function syncStatus(): SyncStatus {
  return status;
}

function setStatus(patch: Partial<SyncStatus>): void {
  status = { ...status, ...patch };
  bus.emit('sync:status', {});
}

function stamp(): string {
  return new Date().toISOString().replace(/[-:]/g, '').replace(/\..*$/, '').replace('T', '-') + 'Z';
}

/** Keeps this machine's copy of each conflicted file and saves the other copy next to it. */
export async function keepBoth(dir: string): Promise<string[]> {
  const files = (await git(dir, ['diff', '--name-only', '--diff-filter=U'])).split('\n').filter(Boolean);
  const copies: string[] = [];
  const when = stamp();
  for (const file of files) {
    const ours = await gitShowStage(dir, 2, file);
    const theirs = await gitShowStage(dir, 3, file);
    const abs = path.join(dir, file);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    if (ours) fs.writeFileSync(abs, ours);
    else if (theirs) fs.writeFileSync(abs, theirs);
    if (ours && theirs) {
      const copy = `${file}.conflict-${when}`;
      fs.writeFileSync(path.join(dir, copy), theirs);
      copies.push(copy);
    }
  }
  await git(dir, ['add', '-A']);
  await git(dir, ['commit', '--no-edit']);
  return copies;
}

async function syncOnce(): Promise<void> {
  const config = getConfig();
  if (!config) return;
  const dir = config.dataDir;
  // A plain data folder (no git on this machine) has nothing to commit or sync.
  if (!fs.existsSync(path.join(dir, '.git'))) return setStatus({ state: 'off', lastAt: null });
  setStatus({ state: 'syncing', message: '' });
  try {
    await git(dir, ['add', '-A']);
    if ((await git(dir, ['status', '--porcelain'])).trim()) {
      await git(dir, ['commit', '-q', '-m', `Sync from ${config.machine}`]);
    }
    let conflicts: string[] = [];
    if (config.remote) {
      const branch = await currentBranch(dir);
      await git(dir, ['fetch', '-q', 'origin'], 120_000);
      const remoteRef = `origin/${branch}`;
      const hasRemote = (await gitMaybe(dir, ['rev-parse', '--verify', '-q', remoteRef])) !== null;
      if (hasRemote) {
        const before = (await git(dir, ['rev-parse', 'HEAD'])).trim();
        try {
          await git(dir, ['merge', '-q', '--no-edit', remoteRef]);
        } catch (err) {
          if (!(err instanceof GitError)) throw err;
          conflicts = await keepBoth(dir);
        }
        const after = (await git(dir, ['rev-parse', 'HEAD'])).trim();
        if (after !== before) bus.emit('data:changed', {});
      }
      const ahead = hasRemote ? (await git(dir, ['rev-list', '--count', `${remoteRef}..HEAD`])).trim() !== '0' : true;
      if (ahead) await git(dir, ['push', '-q', 'origin', `HEAD:${branch}`], 120_000);
    }
    setStatus({ state: config.remote ? 'idle' : 'off', lastAt: Date.now(), conflicts });
  } catch (err) {
    const message = err instanceof GitError ? err.stderr.trim().split('\n').slice(-2).join(' ') : String(err);
    setStatus({ state: 'error', message: message || 'git failed' });
  }
}

/** Runs one sync now. A call during a running sync waits for that one. */
export function syncNow(): Promise<void> {
  if (!running) running = syncOnce().finally(() => (running = null));
  return running;
}

/** Starts the timer. Call again after the config changes. */
export function startSync(): void {
  if (timer) clearInterval(timer);
  timer = null;
  const config = getConfig();
  if (!config) return;
  setStatus({ state: config.remote ? 'idle' : 'off' });
  void syncNow();
  timer = setInterval(() => void syncNow(), config.syncMinutes * 60_000);
  timer.unref();
}
