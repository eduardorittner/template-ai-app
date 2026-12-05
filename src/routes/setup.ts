/**
 * Setup and layout routes: POST /setup starts Proteus from the intro page,
 * POST /settings/sync changes the sync later, POST /sync syncs the data now,
 * POST /dock moves the chat, POST /chat/toggle opens or minimizes it.
 */
import { Hono } from 'hono';
import { bus } from '../core/bus';
import { getConfig } from '../core/config';
import { DOCKS, getState, setState, type Dock } from '../core/state';
import { noop, readSignals, sse } from '../core/sse';
import { runSetup } from '../sync/setup';
import { startSync, syncNow } from '../sync/sync';
import { renderShell, renderViewNav } from '../ui/layout';
import { renderSetupError, type SetupSignals } from '../ui/intro';
import { currentView } from '../ui/views';

export const setupRoutes = new Hono();

setupRoutes.post('/setup', async (c) => {
  if (getConfig()) return sse((stream) => {
    stream.executeScript('location.reload()');
  });
  const s = await readSignals<SetupSignals & Record<string, unknown>>(c);
  const minutes = Math.round(Number(s.syncMinutes));
  const error =
    typeof s.dataDir !== 'string' || !s.dataDir.trim()
      ? 'Enter a data folder.'
      : !(minutes >= 1 && minutes <= 1440)
        ? 'Sync every: enter a number of minutes from 1 to 1440.'
        : await runSetup({
            remote: typeof s.remote === 'string' ? s.remote : '',
            dataDir: s.dataDir,
            syncMinutes: minutes,
            machine: typeof s.machine === 'string' ? s.machine : '',
          });
  if (error) return sse((stream) => {
    stream.patchElements(renderSetupError(error).html);
  });
  bus.emit('data:changed', {});
  startSync();
  return sse((stream) => {
    stream.executeScript('location.reload()');
  });
});

setupRoutes.post('/settings/sync', async (c) => {
  const config = getConfig();
  if (!config) return noop();
  const s = await readSignals<SetupSignals & Record<string, unknown>>(c);
  const minutes = Math.round(Number(s.syncMinutes));
  const error = !(minutes >= 1 && minutes <= 1440)
    ? 'Sync every: enter a number of minutes from 1 to 1440.'
    : await runSetup({
        remote: typeof s.remote === 'string' ? s.remote : '',
        dataDir: config.dataDir,
        syncMinutes: minutes,
        machine: config.machine,
      });
  if (error) return sse((stream) => {
    stream.patchElements(renderSetupError(error).html);
  });
  // A remote with data from another computer was merged in: show its chats.
  bus.emit('data:changed', {});
  startSync();
  return sse((stream) => {
    stream.executeScript('location.reload()');
  });
});

setupRoutes.post('/sync', () => {
  void syncNow();
  return noop();
});

setupRoutes.post('/dock', (c) => {
  const to = c.req.query('to') as Dock;
  if (!DOCKS.includes(to) || !getConfig()) return noop();
  setState({ dock: to, chatOpen: true });
  return patchLayout();
});

setupRoutes.post('/chat/toggle', () => {
  if (!getConfig()) return noop();
  setState({ chatOpen: !getState().chatOpen });
  return patchLayout();
});

/** Patches the shell and the tabs after the chat moved or was minimized. */
function patchLayout(): Response {
  return sse((stream) => {
    stream.patchElements(renderShell(getState(), currentView()).html);
    stream.patchElements(renderViewNav(getState(), currentView()).html);
  });
}
