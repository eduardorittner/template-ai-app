/**
 * Setup of the data folder, at the first run and when the user changes the
 * sync later: test access to the remote, clone it or start a new repository,
 * and write the machine config. Sync is optional, and so is git: without git
 * the data folder is a plain folder. Credentials stay with git (SSH keys or a
 * credential helper); Proteus never stores a token.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getConfig, saveConfig, type MachineConfig } from '../core/config';
import { git, gitMaybe, GitError } from './git';
import { keepBoth } from './sync';

/** Merge rule for the data repository: event logs only grow, so a union merge keeps both sides. */
const GITATTRIBUTES = '*.jsonl merge=union\n';
const GITIGNORE = '*.tmp\n.DS_Store\n';

export interface SetupInput {
  remote: string;
  dataDir: string;
  syncMinutes: number;
  machine: string;
}

/** Turns "~/x" into an absolute path. */
export function expandHome(p: string): string {
  return p === '~' || p.startsWith('~/') ? path.join(os.homedir(), p.slice(1)) : path.resolve(p);
}

/** A short message that tells the user what to do when git cannot reach the remote. */
function accessHelp(remote: string, err: unknown): string {
  const detail = err instanceof GitError ? err.stderr.split('\n').map((l) => l.trim()).filter(Boolean).slice(-3).join(' ') : String(err);
  const ssh = /^git@|^ssh:\/\//.test(remote);
  const fix = ssh
    ? 'Check that this machine has an SSH key that the Git host accepts: run "ssh -T git@<host>" in a terminal.'
    : 'Check that git has a credential for this host: for GitHub run "gh auth login", or clone the repository once in a terminal so the credential helper saves the login.';
  return `Git cannot read ${remote}. ${fix} Git said: ${detail}`;
}

async function hasCommits(dir: string): Promise<boolean> {
  return (await gitMaybe(dir, ['rev-parse', '--verify', '-q', 'HEAD'])) !== null;
}

/** Prepares the data folder and saves the config. Returns an error message, or null when the setup is complete. */
export async function runSetup(input: SetupInput): Promise<string | null> {
  const remote = input.remote.trim();
  const dataDir = expandHome(input.dataDir.trim());
  const machine = input.machine.trim();

  if (!machine || !/^[A-Za-z0-9_-]+$/.test(machine)) return 'The machine name can only have letters, digits, "-" and "_".';
  const config: MachineConfig = { dataDir, remote, syncMinutes: input.syncMinutes, machine };

  if ((await gitMaybe(os.homedir(), ['--version'])) === null) {
    if (remote) return 'Sync needs git, and git is not installed or not on the PATH. Install git, then try again, or leave the remote empty.';
    // No git and no sync: the data folder is a plain folder.
    fs.mkdirSync(dataDir, { recursive: true });
    saveConfig(config);
    return null;
  }

  if (remote) {
    try {
      await git(os.homedir(), ['ls-remote', '--heads', remote], 30_000);
    } catch (err) {
      return accessHelp(remote, err);
    }
  }

  const exists = fs.existsSync(dataDir);
  const isRepo = exists && fs.existsSync(path.join(dataDir, '.git'));
  // The current data folder may be a plain folder (made when git was missing): it becomes a repository in place.
  const current = getConfig()?.dataDir === dataDir;
  if (exists && !isRepo && !current && fs.readdirSync(dataDir).length > 0) {
    return `${dataDir} is not empty and is not a git repository. Choose an empty or new folder.`;
  }

  try {
    if (!isRepo && exists && current) {
      await git(dataDir, ['init', '-b', 'main']);
      if (remote) await git(dataDir, ['remote', 'add', 'origin', remote]);
    } else if (!isRepo) {
      fs.mkdirSync(path.dirname(dataDir), { recursive: true });
      if (remote) await git(path.dirname(dataDir), ['clone', remote, dataDir], 120_000);
      else await git(path.dirname(dataDir), ['init', '-b', 'main', dataDir]);
    } else if (remote) {
      const current = (await gitMaybe(dataDir, ['remote', 'get-url', 'origin']))?.trim();
      if (!current) await git(dataDir, ['remote', 'add', 'origin', remote]);
      else if (current !== remote) await git(dataDir, ['remote', 'set-url', 'origin', remote]);
    }

    // An empty clone has no branch yet; name it main so every machine uses the same one.
    if (!(await hasCommits(dataDir))) await git(dataDir, ['symbolic-ref', 'HEAD', 'refs/heads/main']);

    // Sync commits need an author. Use the machine's git identity when it has one.
    if (!(await gitMaybe(dataDir, ['config', 'user.email']))?.trim()) {
      await git(dataDir, ['config', 'user.email', `proteus@${machine}.local`]);
      await git(dataDir, ['config', 'user.name', `Proteus (${machine})`]);
    }

    const attributes = path.join(dataDir, '.gitattributes');
    if (!fs.existsSync(attributes)) fs.writeFileSync(attributes, GITATTRIBUTES);
    const ignore = path.join(dataDir, '.gitignore');
    if (!fs.existsSync(ignore)) fs.writeFileSync(ignore, GITIGNORE);
    await git(dataDir, ['add', '.gitattributes', '.gitignore']);
    if ((await git(dataDir, ['status', '--porcelain'])).trim()) {
      await git(dataDir, ['commit', '-m', `Start Proteus data (${machine})`]);
    }
    if (remote) {
      // Sync added to a folder that already has data: merge what the remote has before the first push.
      await git(dataDir, ['fetch', '-q', 'origin'], 120_000);
      const branch = (await git(dataDir, ['symbolic-ref', '--short', 'HEAD'])).trim();
      if ((await gitMaybe(dataDir, ['rev-parse', '--verify', '-q', `origin/${branch}`])) !== null) {
        try {
          await git(dataDir, ['merge', '-q', '--no-edit', '--allow-unrelated-histories', `origin/${branch}`]);
        } catch (err) {
          if (!(err instanceof GitError)) throw err;
          await keepBoth(dataDir);
        }
      }
      await git(dataDir, ['push', '-u', 'origin', 'HEAD'], 120_000);
    }
  } catch (err) {
    if (remote && err instanceof GitError && /push|clone/.test(err.args[0])) return accessHelp(remote, err);
    return err instanceof Error ? err.message : String(err);
  }

  saveConfig(config);
  return null;
}
