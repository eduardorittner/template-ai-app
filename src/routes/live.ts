/**
 * GET /live: the one persistent SSE stream per browser tab. It forwards
 * bus events as DOM patches (chat events, status, sync, data from other
 * machines) and tells
 * a tab served by an older server process to reload itself.
 */
import { Hono } from 'hono';
import { bus } from '../core/bus';
import { BOOT_ID } from '../core/paths';
import { chatEventPatches, groupTurns, turnStatePatches } from '../agent/render';
import { isBusy } from '../agent/session';
import { getChat } from '../agent/store';
import { getState } from '../core/state';
import { readSignals, sse } from '../core/sse';
import { syncStatus } from '../sync/sync';
import { renderChatPicker } from '../ui/chat';
import { renderShell } from '../ui/layout';
import { renderSyncStatus } from '../ui/syncStatus';
import { currentView } from '../ui/views';

export const liveRoutes = new Hono();

const HEARTBEAT_MS = 25_000;

liveRoutes.get('/live', async (c) => {
  const signals = await readSignals<{ bootId: string }>(c);
  const stale = signals.bootId !== BOOT_ID;
  let finish: () => void = () => {};
  const closed = new Promise<void>((resolve) => {
    finish = resolve;
  });

  return sse(async (stream) => {
    if (stale) {
      stream.executeScript('location.reload()');
      return;
    }

    const unsubscribe = [
      bus.on('public:changed', () => stream.executeScript('location.reload()')),
      bus.on('chat:event', ({ chatId, event, phase }) => {
        if (chatId !== getState().chatId) return;
        const events = getChat(chatId)?.events ?? [event];
        for (const p of chatEventPatches(events, event, phase, isBusy(chatId))) {
          stream.patchElements(p.html, p.selector ? { selector: p.selector, mode: p.mode } : undefined);
        }
        // The first user message names the chat; refresh the picker so the title shows.
        if (phase === 'new' && event.type === 'user') stream.patchElements(renderChatPicker(getState()).html);
      }),
      bus.on('chat:title', () => stream.patchElements(renderChatPicker(getState()).html)),
      bus.on('sync:status', () => stream.patchElements(renderSyncStatus(syncStatus()).html)),
      // Another machine changed the data: render the chat and the view again, unless an agent is streaming into them.
      bus.on('data:changed', () => {
        if (!isBusy()) stream.patchElements(renderShell(getState(), currentView()).html);
      }),
      bus.on('chat:status', ({ chatId, busy, status }) => {
        if (chatId !== getState().chatId) return;
        stream.patchSignals(JSON.stringify({ busy, status }));
        // A turn that ends without a result event still has to show its answer.
        if (!busy) {
          const last = groupTurns(getChat(chatId)?.events ?? [], false).at(-1);
          if (last) for (const p of turnStatePatches(last)) stream.patchElements(p.html);
        }
      }),
    ];
    const heartbeat = setInterval(() => {
      try {
        stream.patchSignals(JSON.stringify({ _heartbeat: Date.now() }));
      } catch {
        finish();
      }
    }, HEARTBEAT_MS);

    const signal = c.req.raw.signal;
    if (signal.aborted) finish();
    else signal.addEventListener('abort', () => finish(), { once: true });

    await closed;
    clearInterval(heartbeat);
    for (const off of unsubscribe) off();
  }, () => finish());
});
