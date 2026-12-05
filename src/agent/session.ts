/**
 * Claude Agent SDK integration. One agent turn per sendMessage() call,
 * resumed from the chat's stored Claude session id. Streams every change
 * through the bus as persisted ChatEvents. Agents run with every permission
 * check bypassed: the owner does not approve tool calls one by one.
 */
import { randomUUID } from 'node:crypto';
import { query, type SDKMessage } from '@anthropic-ai/claude-agent-sdk';
import { bus } from '../core/bus';
import { getConfig } from '../core/config';
import { HOME } from '../core/paths';
import { buildSystemAppend, buildUserPrompt } from './prompt';
import { noteDefaultModel } from './defaults';
import { generateTitle } from './title';
import { appendEvent, getChat, saveChat, updateEvent } from './store';
import type { ChatEvent, ChatEventOf, SendOptions } from './types';

interface BlockState {
  event: ChatEvent;
  json: string;
  timer: NodeJS.Timeout | null;
}

interface ActiveTurn {
  chatId: string;
  controller: AbortController;
}

const active = new Map<string, ActiveTurn>();

export function isBusy(chatId?: string): boolean {
  return chatId ? active.has(chatId) : active.size > 0;
}

export function activeChatIds(): string[] {
  return [...active.keys()];
}

export function stopTurn(chatId: string): boolean {
  const turn = active.get(chatId);
  if (!turn) return false;
  turn.controller.abort();
  return true;
}

function persist(chatId: string, event: ChatEvent, phase: 'new' | 'update'): void {
  if (phase === 'new') appendEvent(chatId, event);
  else updateEvent(chatId, event);
  bus.emit('chat:event', { chatId, event, phase });
}

function status(chatId: string, busy: boolean, label: string): void {
  bus.emit('chat:status', { chatId, busy, status: label });
}

function newEvent<T extends ChatEvent['type']>(type: T, fields: Omit<ChatEventOf<T>, 'id' | 'at' | 'type'>): ChatEventOf<T> {
  return { id: randomUUID(), at: Date.now(), type, ...fields } as ChatEventOf<T>;
}

function textOf(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((b) => (b && typeof b === 'object' && (b as { type?: string }).type === 'text' ? String((b as { text?: unknown }).text ?? '') : ''))
    .filter(Boolean)
    .join('\n');
}

function clip(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

export async function sendMessage(opts: SendOptions): Promise<void> {
  const { chatId } = opts;
  if (active.has(chatId)) throw new Error('chat is busy');
  const chat = getChat(chatId);
  if (!chat) throw new Error(`unknown chat ${chatId}`);

  const controller = new AbortController();
  active.set(chatId, { chatId, controller });
  if (active.size === 1) bus.emit('agent:busy', {});

  const machine = getConfig()?.machine ?? 'local';
  const resume = chat.sessions[machine];
  // A chat started on another machine has no session here: pass the earlier messages as text.
  const history = resume ? [] : chat.events;
  const firstMessage = !chat.events.some((e) => e.type === 'user');
  persist(chatId, newEvent('user', { text: opts.text }), 'new');
  if (firstMessage) void generateTitle(chatId, opts.text);
  status(chatId, true, 'thinking');

  let stderr = '';
  const blocks = new Map<number, BlockState>();
  const toolEvents = new Map<string, ChatEventOf<'tool_use'>>();

  const flush = (b: BlockState) => {
    if (b.timer) {
      clearTimeout(b.timer);
      b.timer = null;
    }
    persist(chatId, b.event, 'update');
  };
  const scheduleFlush = (b: BlockState) => {
    if (b.timer) return;
    b.timer = setTimeout(() => {
      b.timer = null;
      persist(chatId, b.event, 'update');
    }, 80);
  };

  const handle = (message: SDKMessage): void => {
    switch (message.type) {
      case 'system': {
        if (message.subtype === 'init') {
          chat.sessions = { ...chat.sessions, [machine]: message.session_id };
          chat.model = message.model;
          if (!opts.model) noteDefaultModel(message.model);
          saveChat(chat);
        }
        return;
      }
      case 'stream_event': {
        if (message.parent_tool_use_id !== null) return;
        const ev = message.event;
        if (ev.type === 'message_start') {
          blocks.clear();
          return;
        }
        if (ev.type === 'content_block_start') {
          const cb = ev.content_block;
          let event: ChatEvent | null = null;
          if (cb.type === 'text') {
            event = newEvent('text', { text: cb.text ?? '', done: false });
            status(chatId, true, 'thinking');
          } else if (cb.type === 'thinking' || cb.type === 'redacted_thinking') {
            event = newEvent('thinking', { done: false });
            status(chatId, true, 'thinking');
          } else if (cb.type === 'tool_use') {
            const te = newEvent('tool_use', { toolUseId: cb.id, name: cb.name, input: {}, done: false });
            toolEvents.set(cb.id, te);
            event = te;
            status(chatId, true, 'tool');
          }
          if (!event) return;
          blocks.set(ev.index, { event, json: '', timer: null });
          persist(chatId, event, 'new');
          return;
        }
        if (ev.type === 'content_block_delta') {
          const b = blocks.get(ev.index);
          if (!b) return;
          const d = ev.delta;
          if (d.type === 'text_delta' && b.event.type === 'text') {
            b.event = { ...b.event, text: b.event.text + d.text };
            scheduleFlush(b);
          } else if (d.type === 'input_json_delta') {
            b.json += d.partial_json;
          }
          return;
        }
        if (ev.type === 'content_block_stop') {
          const b = blocks.get(ev.index);
          if (!b) return;
          if (b.event.type === 'tool_use') {
            let input: unknown = {};
            try {
              input = b.json.trim() ? JSON.parse(b.json) : {};
            } catch {
              input = {};
            }
            b.event = { ...b.event, input, done: true };
            toolEvents.set(b.event.toolUseId, b.event);
          } else if (b.event.type === 'text' || b.event.type === 'thinking') {
            b.event = { ...b.event, done: true };
          }
          flush(b);
          return;
        }
        return;
      }
      case 'assistant': {
        if (message.parent_tool_use_id !== null) return;
        for (const block of message.message.content) {
          if (block.type === 'tool_use') {
            const existing = toolEvents.get(block.id);
            const event: ChatEventOf<'tool_use'> = existing
              ? { ...existing, input: block.input, done: true }
              : newEvent('tool_use', { toolUseId: block.id, name: block.name, input: block.input, done: true });
            toolEvents.set(block.id, event);
            persist(chatId, event, existing ? 'update' : 'new');
          } else if (block.type === 'text') {
            const state = [...blocks.values()].reverse().find((b) => b.event.type === 'text');
            if (state && state.event.type === 'text') {
              if (state.event.text !== block.text || !state.event.done) {
                state.event = { ...state.event, text: block.text, done: true };
                flush(state);
              }
            } else if (block.text.trim()) {
              persist(chatId, newEvent('text', { text: block.text, done: true }), 'new');
            }
          }
        }
        return;
      }
      case 'user': {
        if (message.parent_tool_use_id !== null) return;
        const content = message.message.content;
        if (!Array.isArray(content)) return;
        for (const block of content) {
          if (block.type !== 'tool_result') continue;
          const event = newEvent('tool_result', {
            toolUseId: block.tool_use_id,
            isError: !!block.is_error,
            preview: clip(textOf(block.content), 500),
          });
          persist(chatId, event, 'new');
        }
        return;
      }
      case 'result': {
        chat.sessions = { ...chat.sessions, [machine]: message.session_id };
        saveChat(chat);
        const ok = !message.is_error && message.subtype === 'success';
        persist(
          chatId,
          newEvent('result', {
            ok,
            summary: message.subtype === 'success' ? '' : message.subtype,
            costUsd: message.total_cost_usd,
            durationMs: message.duration_ms,
            numTurns: message.num_turns,
          }),
          'new',
        );
        return;
      }
      default:
        return;
    }
  };

  try {
    const q = query({
      prompt: buildUserPrompt(opts, history),
      options: {
        cwd: HOME,
        resume,
        includePartialMessages: true,
        permissionMode: 'bypassPermissions',
        allowDangerouslySkipPermissions: true,
        settingSources: ['user', 'project'],
        systemPrompt: { type: 'preset', preset: 'claude_code', append: buildSystemAppend() },
        model: opts.model || undefined,
        abortController: controller,
        stderr: (data: string) => {
          stderr = (stderr + data).slice(-4096);
        },
        env: { ...process.env, CLAUDE_AGENT_SDK_CLIENT_APP: 'proteus/0.1.0' },
      },
    });
    for await (const message of q) handle(message);
  } catch (err) {
    const aborted = controller.signal.aborted;
    const detail = err instanceof Error ? err.message : String(err);
    const tail = stderr.trim();
    persist(
      chatId,
      newEvent('error', { message: aborted ? 'Stopped' : detail + (tail ? `\n\n${tail}` : '') }),
      'new',
    );
  } finally {
    for (const b of blocks.values()) {
      if (b.timer) {
        clearTimeout(b.timer);
        b.timer = null;
      }
      if ((b.event.type === 'text' || b.event.type === 'thinking' || b.event.type === 'tool_use') && !b.event.done) {
        b.event = { ...b.event, done: true } as ChatEvent;
        persist(chatId, b.event, 'update');
      }
    }
    active.delete(chatId);
    status(chatId, false, 'idle');
    if (active.size === 0) bus.emit('agent:idle', {});
  }
}
