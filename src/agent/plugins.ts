/**
 * Checks for the Claude Code plugins that the project rules need. The rules
 * in CLAUDE.md tell agents to load the antislop skills before each commit,
 * so the setup warns when the plugin is not installed on this machine.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PLUGINS_DIR = path.join(process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), '.claude'), 'plugins');

export const ANTISLOP_INSTALL = ['claude plugin marketplace add miqdadbadjuber/anti-slop', 'claude plugin install antislop@anti-slop'];

export function hasAntislop(): boolean {
  try {
    return fs.readFileSync(path.join(PLUGINS_DIR, 'installed_plugins.json'), 'utf8').includes('antislop@');
  } catch {
    return fs.existsSync(path.join(PLUGINS_DIR, 'cache', 'anti-slop', 'antislop'));
  }
}
