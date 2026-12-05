/**
 * The Hono application: static files under /static and every route group.
 */
import { Hono } from 'hono';
import { serveStatic } from '@hono/node-server/serve-static';
import { PUBLIC_DIR } from './core/paths';
import { pageRoutes } from './routes/page';
import { agentRoutes } from './routes/agent';
import { liveRoutes } from './routes/live';
import { setupRoutes } from './routes/setup';
import { integrationRoutes } from './routes/integrations';

export const app = new Hono();

app.use(
  '/static/*',
  serveStatic({
    root: PUBLIC_DIR,
    rewriteRequestPath: (p) => p.replace(/^\/static/, ''),
  }),
);

app.route('/', pageRoutes);
app.route('/', agentRoutes);
app.route('/', liveRoutes);
app.route('/', setupRoutes);
app.route('/', integrationRoutes);

app.onError((err, c) => {
  console.error('[http]', err);
  return c.text(String(err), 500);
});
