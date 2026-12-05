/**
 * Chat transcript contract shared by the agent session, the store, the
 * renderer and the routes. Every event has a stable `id`, which is also the
 * DOM id ("ev-<id>") of its rendered element, so updates can morph in place.
 */
export interface BaseEvent {
  id: string;
  at: number;
}

export type ChatEvent =
  | (BaseEvent & { type: 'user'; text: string })
  /** An assistant text block. During streaming `text` is the accumulated text so far. */
  | (BaseEvent & { type: 'text'; text: string; done: boolean })
  /** Marker for a thinking block (content is not kept). */
  | (BaseEvent & { type: 'thinking'; done: boolean })
  | (BaseEvent & { type: 'tool_use'; toolUseId: string; name: string; input: unknown; done: boolean })
  | (BaseEvent & { type: 'tool_result'; toolUseId: string; isError: boolean; preview: string })
  | (BaseEvent & {
      type: 'result';
      ok: boolean;
      summary: string;
      costUsd: number;
      durationMs: number;
      numTurns: number;
    })
  | (BaseEvent & { type: 'error'; message: string });

export type ChatEventOf<T extends ChatEvent['type']> = Extract<ChatEvent, { type: T }>;

export interface Chat {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  /**
   * Claude Code session id per machine name. A session lives in ~/.claude of
   * the machine that ran it, so another machine cannot resume it.
   */
  sessions: Record<string, string>;
  model: string | null;
  events: ChatEvent[];
}

export interface ChatSummary {
  id: string;
  title: string;
  updatedAt: number;
  eventCount: number;
}

export interface SendOptions {
  chatId: string;
  text: string;
  /** Model alias or id; '' or undefined keeps the CLI default. */
  model?: string;
}
