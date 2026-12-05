/**
 * Machine config written by the first-run setup: where the data folder is,
 * which remote it syncs with and how often. Stored in .proteus/machine.json.
 * It stays on this machine: each machine has its own paths and name.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LOCAL_DIR } from './paths';

export interface MachineConfig {
  /** Absolute path of the data folder. It is a git repository. */
  dataDir: string;
  /** Git remote URL of the data repository, or '' for no sync. */
  remote: string;
  /** Minutes between two sync runs. */
  syncMinutes: number;
  /** Name of this machine in sync commit messages and conflict file names. */
  machine: string;
}

const FILE = path.join(LOCAL_DIR, 'machine.json');

let cached: MachineConfig | null | undefined;

export function defaultMachineName(): string {
  return os.hostname().replace(/\.local$/, '').replace(/[^A-Za-z0-9_-]+/g, '-') || 'machine';
}

/** The config, or null before the setup is complete. */
export function getConfig(): MachineConfig | null {
  if (cached !== undefined) return cached;
  try {
    const parsed = JSON.parse(fs.readFileSync(FILE, 'utf8')) as Partial<MachineConfig>;
    cached =
      typeof parsed.dataDir === 'string' && parsed.dataDir
        ? {
            dataDir: parsed.dataDir,
            remote: typeof parsed.remote === 'string' ? parsed.remote : '',
            syncMinutes: Number(parsed.syncMinutes) > 0 ? Number(parsed.syncMinutes) : 5,
            machine: typeof parsed.machine === 'string' && parsed.machine ? parsed.machine : defaultMachineName(),
          }
        : null;
  } catch {
    cached = null;
  }
  return cached;
}

export function saveConfig(config: MachineConfig): void {
  fs.mkdirSync(LOCAL_DIR, { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(config, null, 2));
  cached = config;
}
