/**
 * Project paths and the per-process boot id.
 * CODE_ROOT is where the running code is. HOME is the checkout that agents
 * edit and that holds the machine config. They differ only in recovery mode,
 * when the supervisor runs the last good version from a separate worktree.
 */
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

/** Folder of the running code (the one that holds package.json). */
export const CODE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
/** The checkout that agents edit. Set by the supervisor in recovery mode. */
export const HOME = process.env.PROTEUS_HOME ? path.resolve(process.env.PROTEUS_HOME) : CODE_ROOT;
export const PUBLIC_DIR = path.join(CODE_ROOT, 'public');
/** Machine-local files (config, UI state, supervisor state). Ignored by git, never synced. */
export const LOCAL_DIR = path.join(HOME, '.proteus');
/** Data folder used when the setup does not choose another one. */
export const DEFAULT_DATA_DIR = path.join(os.homedir(), '.proteus', 'data');
/** Changes once per server process. The browser compares it to decide when to reload. */
export const BOOT_ID = randomUUID();
export const PORT = Number(process.env.PROTEUS_PORT ?? 3200);
/** True when the supervisor runs the last good version because the current code does not start. */
export const RECOVERY = process.env.PROTEUS_RECOVERY === '1';
