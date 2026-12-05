/**
 * Names the model an agent gets when the user picks "default model": the
 * ANTHROPIC_MODEL variable, else the `model` key of the Claude Code settings
 * (project local, project, user), else the model the last default turn ran on.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HOME } from '../core/paths';

let observed: string | null = null;

/** Records the model a turn without an explicit model actually ran on. */
export function noteDefaultModel(model: string): void {
  observed = model;
}

function settingsModel(file: string): string | null {
  try {
    const value = (JSON.parse(fs.readFileSync(file, 'utf8')) as { model?: unknown }).model;
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  } catch {
    return null;
  }
}

/** Shortens a full model id ("claude-opus-5-5") to its family ("opus"). */
function shortName(model: string): string {
  return model.match(/opus|sonnet|haiku|fable/i)?.[0].toLowerCase() ?? model;
}

export function defaultModelName(): string | null {
  const configured =
    process.env.ANTHROPIC_MODEL ||
    settingsModel(path.join(HOME, '.claude', 'settings.local.json')) ||
    settingsModel(path.join(HOME, '.claude', 'settings.json')) ||
    settingsModel(path.join(os.homedir(), '.claude', 'settings.json')) ||
    observed;
  return configured ? shortName(configured) : null;
}
