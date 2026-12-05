/**
 * Runs git commands for the data repository. Git never asks for input here
 * (GIT_TERMINAL_PROMPT=0), so a missing credential fails fast instead of
 * waiting for a password on a terminal that nobody sees.
 */
import { execFile } from 'node:child_process';

export class GitError extends Error {
  constructor(
    readonly args: string[],
    readonly stderr: string,
  ) {
    super(`git ${args.join(' ')} failed: ${stderr.trim() || 'no output'}`);
  }
}

const ENV = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '', SSH_ASKPASS: '' };

/** Runs git and returns stdout. Throws GitError when git exits with an error. */
export function git(cwd: string, args: string[], timeoutMs = 60_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd, env: ENV, timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new GitError(args, stderr || err.message));
      else resolve(stdout);
    });
  });
}

/** Like git(), but returns null in place of throwing. */
export async function gitMaybe(cwd: string, args: string[], timeoutMs?: number): Promise<string | null> {
  try {
    return await git(cwd, args, timeoutMs);
  } catch {
    return null;
  }
}

/** Raw bytes of a file at a stage of the index (2 = ours, 3 = theirs during a merge), or null. */
export function gitShowStage(cwd: string, stage: 2 | 3, file: string): Promise<Buffer | null> {
  return new Promise((resolve) => {
    execFile('git', ['show', `:${stage}:${file}`], { cwd, env: ENV, encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 }, (err, stdout) => {
      resolve(err ? null : stdout);
    });
  });
}

/** Name of the current branch, also when it has no commits yet. */
export async function currentBranch(cwd: string): Promise<string> {
  return (await git(cwd, ['symbolic-ref', '--short', 'HEAD'])).trim();
}
