/**
 * Overleaf projects through Overleaf's git access (a paid Overleaf plan).
 * Each project is a git clone in ~/Overleaf/<name>. The Overleaf token stays
 * with git's credential helper (the macOS Keychain, for example); Proteus
 * never sees it. The first clone needs the token, so when git has none,
 * Proteus gives the user a command to run once in a terminal.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { git, gitMaybe, GitError } from '../sync/git';

export const OVERLEAF_DIR = path.join(os.homedir(), 'Overleaf');
const HOST = 'git.overleaf.com';

export interface OverleafProject {
  name: string;
  dir: string;
  remote: string;
}

/** Project id from a project link (https://www.overleaf.com/project/<id>), a git URL or the bare id. */
export function projectId(input: string): string | null {
  const match = input.trim().match(/(?:overleaf\.com\/(?:project\/)?|^)([0-9a-f]{24})(?:[/?#.].*)?$/i);
  return match ? match[1].toLowerCase() : null;
}

export function cloneUrl(id: string): string {
  return `https://git@${HOST}/${id}`;
}

/** The url of the "origin" remote, read from .git/config. */
function originUrl(dir: string): string {
  try {
    const config = fs.readFileSync(path.join(dir, '.git', 'config'), 'utf8');
    return config.match(/\[remote "origin"\][^[]*?\burl\s*=\s*(\S+)/)?.[1] ?? '';
  } catch {
    return '';
  }
}

/** The clones in ~/Overleaf whose remote is Overleaf, by folder name. */
export function listProjects(): OverleafProject[] {
  let names: string[];
  try {
    names = fs.readdirSync(OVERLEAF_DIR).sort();
  } catch {
    return [];
  }
  return names
    .map((name) => ({ name, dir: path.join(OVERLEAF_DIR, name), remote: originUrl(path.join(OVERLEAF_DIR, name)) }))
    .filter((p) => p.remote.includes(HOST));
}

export type AddResult =
  | { ok: true; project: OverleafProject }
  | { ok: false; error: string; command?: string };

/** Clones the project into ~/Overleaf/<name>. Git never asks for the token here; without one it fails and the result has the command to run once. */
export async function addProject(link: string, folder: string): Promise<AddResult> {
  const id = projectId(link);
  if (!id) return { ok: false, error: 'This is not an Overleaf project link. Open the project in Overleaf and copy the address from the browser, for example https://www.overleaf.com/project/0123456789abcdef01234567.' };
  const name = folder.trim() || id;
  if (!/^[A-Za-z0-9][A-Za-z0-9 _.-]*$/.test(name)) return { ok: false, error: 'The folder name can only have letters, digits, spaces, ".", "-" and "_".' };
  const dir = path.join(OVERLEAF_DIR, name);
  if (fs.existsSync(dir)) return { ok: false, error: `The folder ${dir} already exists. Choose another folder name.` };
  if ((await gitMaybe(os.homedir(), ['--version'])) === null) return { ok: false, error: 'Git is not installed or not on the PATH. Install git, then try again.' };
  fs.mkdirSync(OVERLEAF_DIR, { recursive: true });
  const url = cloneUrl(id);
  try {
    await git(OVERLEAF_DIR, ['clone', '-q', url, name], 120_000);
  } catch (err) {
    fs.rmSync(dir, { recursive: true, force: true });
    const detail = err instanceof GitError ? err.stderr : String(err);
    if (/terminal prompts disabled|could not read Username|Authentication failed|403|401/i.test(detail)) {
      return {
        ok: false,
        error: 'Git has no Overleaf token yet. Run this command once in a terminal. When git asks for a password, paste your Overleaf token.',
        command: `git clone ${url} "${dir}"`,
      };
    }
    if (/not found|404/i.test(detail)) return { ok: false, error: 'Overleaf did not find this project. Check the link, and check that your account can open the project.' };
    return { ok: false, error: `Git could not clone the project. Git said: ${detail.trim().split('\n').slice(-2).join(' ')}` };
  }
  return { ok: true, project: { name, dir, remote: url } };
}

/** Lines for the agent's system prompt: where the projects are and how to change them. */
export function overleafPromptNote(projects: OverleafProject[]): string {
  if (!projects.length) return '';
  return `Overleaf projects (git clones; Overleaf compiles the PDF after a push):
${projects.map((p) => `- ${p.name}: ${p.dir}`).join('\n')}
Run \`git pull\` before you change a project, and commit and \`git push\` when you finish. If the push fails because Overleaf has newer changes, pull, merge and push again.`;
}
