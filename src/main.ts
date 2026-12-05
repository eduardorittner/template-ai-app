/**
 * Process entry point: starts the HTTP server, the public/ watcher and the
 * data sync. It tells the dev supervisor when the server is ready and when
 * agent turns start and end, so restarts wait for turns. It syncs once more
 * before it exits.
 */
import { serve } from '@hono/node-server';
import { app } from './app';
import { reloadChats } from './agent/store';
import { bus } from './core/bus';
import { BOOT_ID, CODE_ROOT, PORT, RECOVERY } from './core/paths';
import { startSync, syncNow } from './sync/sync';
import { startWatcher } from './watch';

process.chdir(CODE_ROOT);

startWatcher();
startSync();

bus.on('data:changed', () => reloadChats());
bus.on('agent:busy', () => process.send?.({ type: 'agent', busy: true }));
bus.on('agent:idle', () => process.send?.({ type: 'agent', busy: false }));

const server = serve({ fetch: app.fetch, port: PORT }, (info) => {
  console.log(`proteus ▸ http://localhost:${info.port}  boot ${BOOT_ID.slice(0, 8)}${RECOVERY ? '  RECOVERY MODE' : ''}`);
  process.send?.({ type: 'ready' });
});

let exiting = false;
for (const sig of ['SIGTERM', 'SIGINT'] as const) {
  process.on(sig, () => {
    if (exiting) return;
    exiting = true;
    server.close();
    // Save the last changes before exit, but never block a restart for long.
    const timeout = new Promise((resolve) => setTimeout(resolve, 5000));
    void Promise.race([syncNow(), timeout]).finally(() => process.exit(0));
  });
}
