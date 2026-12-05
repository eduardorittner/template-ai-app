/**
 * GET /, GET /chat and GET /view/:id: render the whole page. Before the first start the
 * page is the intro; after it, the chat and the current view.
 */
import { Hono } from 'hono';
import type { Context } from 'hono';
import { latestChatId } from '../agent/store';
import { getConfig } from '../core/config';
import { getState, setState } from '../core/state';
import { syncStatus } from '../sync/sync';
import { chatStatus } from '../ui/chat';
import { renderPage } from '../ui/layout';
import { currentView, findView } from '../ui/views';

export const pageRoutes = new Hono();

function page(c: Context) {
  const setup = !getConfig();
  if (!setup && !getState().chatId) {
    const latest = latestChatId();
    if (latest) setState({ chatId: latest });
  }
  const state = getState();
  return c.html(renderPage({ state, view: setup ? null : currentView(), setup, sync: syncStatus(), live: chatStatus(state) }).html);
}

pageRoutes.get('/', page);

pageRoutes.get('/chat', (c) => {
  setState({ chatOpen: true });
  return page(c);
});

pageRoutes.get('/view/:id', (c) => {
  const view = findView(c.req.param('id'));
  if (!view) return c.redirect('/');
  // Tabs switch like tabs: a chat that fills the page gives way to the view. A chat beside the views stays.
  setState({ view: view.id, chatOpen: getState().chatOpen && getState().dock !== 'full' });
  return page(c);
});
