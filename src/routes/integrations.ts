/**
 * Integration routes: POST /integrations/google/check checks the Google
 * connectors again, POST /integrations/overleaf/add clones an Overleaf project.
 */
import { Hono } from 'hono';
import { readSignals, sse } from '../core/sse';
import { checkGoogle, googleStatus } from '../integrations/google';
import { addProject } from '../integrations/overleaf';
import { renderGoogleStatus, renderOverleaf } from '../views/integrations';

export const integrationRoutes = new Hono();

integrationRoutes.post('/integrations/google/check', () =>
  sse(async (stream) => {
    const done = checkGoogle();
    stream.patchElements(renderGoogleStatus(googleStatus()).html);
    stream.patchElements(renderGoogleStatus(await done).html);
  }),
);

integrationRoutes.post('/integrations/overleaf/add', async (c) => {
  const s = await readSignals<{ overleafLink: string; overleafFolder: string }>(c);
  const result = await addProject(String(s.overleafLink ?? ''), String(s.overleafFolder ?? ''));
  return sse((stream) => {
    stream.patchElements(renderOverleaf(result).html);
  });
});
