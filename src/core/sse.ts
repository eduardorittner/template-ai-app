/**
 * Datastar SSE helpers for Hono routes: open a patch stream and read the
 * signals the browser sent with the request.
 */
import type { Context } from 'hono';
import { ServerSentEventGenerator } from '@starfederation/datastar-sdk/web';

export type Stream = ServerSentEventGenerator;

/** Respond with a Datastar SSE stream. The stream closes when `fn` returns. */
export function sse(fn: (stream: Stream) => void | Promise<void>, onAbort?: () => void): Response {
  return ServerSentEventGenerator.stream(fn, {
    onError: (err) => console.error('[sse]', err),
    onAbort,
  });
}

/** An SSE response that patches nothing (for actions that only change server state). */
export function noop(): Response {
  return sse(() => {});
}

/** Signals sent by Datastar: `?datastar=` on GET, JSON body otherwise. Missing → {}. */
export async function readSignals<T extends Record<string, unknown>>(c: Context): Promise<Partial<T>> {
  const result = await ServerSentEventGenerator.readSignals(c.req.raw);
  return result.success ? (result.signals as Partial<T>) : {};
}
