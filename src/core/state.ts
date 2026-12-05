/**
 * UI state that the server must remember between requests and restarts:
 * which chat is open, the model, where the chat is docked, if it is
 * minimized and which view is open. Stored in .proteus/ui.json. It is per machine, so it does not sync.
 */
import fs from 'node:fs';
import path from 'node:path';
import { LOCAL_DIR } from './paths';

/** Where the chat sits: the whole page, or a column next to the current view. */
export type Dock = 'full' | 'left' | 'right';
export const DOCKS: readonly Dock[] = ['full', 'left', 'right'];

export interface UiState {
  chatId: string | null;
  model: string;
  dock: Dock;
  /** False when the user minimized the chat: the view fills the page. */
  chatOpen: boolean;
  /** Id of the last view the user opened, or null. */
  view: string | null;
}

const FILE = path.join(LOCAL_DIR, 'ui.json');

const DEFAULTS: UiState = {
  chatId: null,
  model: '',
  dock: 'full',
  chatOpen: true,
  view: null,
};

let state: UiState = load();

function load(): UiState {
  try {
    const parsed = JSON.parse(fs.readFileSync(FILE, 'utf8')) as Partial<UiState>;
    const merged = { ...DEFAULTS, ...parsed };
    if (!DOCKS.includes(merged.dock)) merged.dock = 'full';
    return merged;
  } catch {
    return { ...DEFAULTS };
  }
}

export function getState(): UiState {
  return state;
}

export function setState(patch: Partial<UiState>): UiState {
  state = { ...state, ...patch };
  fs.mkdirSync(LOCAL_DIR, { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(state, null, 2));
  return state;
}
