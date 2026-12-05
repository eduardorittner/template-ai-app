/**
 * The sync state in the top bar: when the data last synced, a running sync,
 * or the error, with a button that syncs now. Patched on every sync:status event.
 */
import fs from 'node:fs';
import path from 'node:path';
import { html, type Raw } from '../core/html';
import { getConfig } from '../core/config';
import type { SyncStatus } from '../sync/sync';

function clock(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function renderSyncStatus(status: SyncStatus): Raw {
  const config = getConfig();
  if (!config) return html`<div id="sync-status" class="sync"></div>`;
  let label: string;
  let cls = '';
  if (status.state === 'syncing') label = 'Syncing';
  else if (status.state === 'error') {
    label = 'Sync failed';
    cls = 'is-error';
  } else if (!config.remote) label = 'On this computer only';
  else label = status.lastAt ? `Synced at ${clock(status.lastAt)}` : 'Not synced yet';
  const detail =
    status.state === 'error'
      ? status.message
      : status.conflicts.length
        ? `Both machines changed the same files. This machine's copy stays in place; the other copy is saved as: ${status.conflicts.join(', ')}`
        : config.remote
          ? `Data: ${config.dataDir}. Syncs with ${config.remote} every ${config.syncMinutes} min.`
          : `Data: ${config.dataDir}. Commits locally every ${config.syncMinutes} min.`;
  // Without git the data folder is a plain folder: nothing to save or sync.
  const hasGit = fs.existsSync(path.join(config.dataDir, '.git'));
  if (!hasGit) label = 'Saved on this computer';
  return html`<div id="sync-status" class="sync ${cls}">
    <span class="sync-label" title="${detail}">${label}${status.conflicts.length ? html`, <span class="sync-conflicts">${status.conflicts.length} conflict ${status.conflicts.length === 1 ? 'copy' : 'copies'}</span>` : ''}</span>
    ${status.state === 'error' ? html`<span class="sync-error">${status.message}</span>` : ''}
    ${config.remote
      ? html`<button data-on:click="@post('/sync')" ${status.state === 'syncing' ? 'disabled' : ''} title="${detail}">Sync now</button>`
      : html`<a href="/view/integrations#sync" title="${detail}">Set up sync</a>`}
  </div>`;
}
