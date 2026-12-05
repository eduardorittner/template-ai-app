/**
 * Renders chat events to HTML, grouped into turns. A turn is one user
 * message, a collapsed list of the agent's steps (tools, thinking, interim
 * text) and the final answer. Each event element has id "ev-<id>" and each
 * turn part has its own id, so streaming updates morph only what changed
 * and an expanded step list stays open.
 */
import path from 'node:path';
import { marked } from 'marked';
import { html, raw, escapeHtml, type Raw } from '../core/html';
import { HOME } from '../core/paths';
import type { ChatEvent, ChatEventOf } from './types';

marked.use({
  gfm: true,
  breaks: false,
  renderer: {
    html(token) {
      return escapeHtml(token.text);
    },
  },
});

function rel(p: unknown): string {
  if (typeof p !== 'string') return '';
  return p.startsWith(HOME) ? path.relative(HOME, p) || '.' : p;
}

function clip(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

function field(input: unknown, key: string): unknown {
  return input && typeof input === 'object' ? (input as Record<string, unknown>)[key] : undefined;
}

export function summarizeToolInput(name: string, input: unknown): string {
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  switch (name) {
    case 'Edit':
    case 'Write':
    case 'Read':
    case 'NotebookEdit':
    case 'MultiEdit':
      return rel(field(input, 'file_path')) || rel(field(input, 'notebook_path'));
    case 'Bash':
      return clip(str(field(input, 'command')).replace(/\s+/g, ' '), 160);
    case 'Grep':
    case 'Glob': {
      const p = str(field(input, 'path'));
      return clip(str(field(input, 'pattern')) + (p ? `  in ${rel(p)}` : ''), 160);
    }
    case 'Agent':
    case 'Task':
      return clip(str(field(input, 'description')), 160);
    case 'WebFetch':
      return clip(str(field(input, 'url')), 160);
    case 'WebSearch':
      return clip(str(field(input, 'query')), 160);
    case 'TodoWrite':
      return 'update todos';
    default: {
      try {
        return clip(JSON.stringify(input ?? {}), 160);
      } catch {
        return '';
      }
    }
  }
}

function pretty(input: unknown): string {
  try {
    return JSON.stringify(input ?? {}, null, 2);
  } catch {
    return String(input);
  }
}

function markdown(text: string): Raw {
  return raw(marked.parse(text, { async: false }) as string);
}

export function renderChatEvent(ev: ChatEvent): Raw {
  const id = `ev-${ev.id}`;
  switch (ev.type) {
    case 'user':
      return html`<div id="${id}" class="chat-ev chat-ev-user chat-user">
        <div class="chat-user-text">${ev.text}</div>
      </div>`;
    case 'text':
      return html`<div id="${id}" class="chat-ev chat-ev-text chat-text md${ev.done ? '' : ' is-streaming'}">${markdown(
        ev.text,
      )}</div>`;
    case 'thinking':
      return html`<div id="${id}" class="chat-ev chat-ev-thinking chat-thinking${ev.done ? ' is-done' : ''}">${
        ev.done ? 'Thought' : 'Thinking…'
      }</div>`;
    case 'tool_use':
      return html`<div id="${id}" class="chat-ev chat-ev-tool chat-tool${ev.done ? ' is-done' : ' is-running'}">
        <div class="chat-tool-head">
          <span class="chat-tool-name">${ev.name}</span>
          <span class="chat-tool-summary">${summarizeToolInput(ev.name, ev.input)}</span>
        </div>
        <details class="chat-details"><summary>input</summary><pre>${pretty(ev.input)}</pre></details>
      </div>`;
    case 'tool_result':
      return html`<div id="${id}" class="chat-ev chat-ev-tool-result chat-tool-result${ev.isError ? ' is-error' : ''}">
        <pre>${ev.preview || (ev.isError ? '(error)' : '(no output)')}</pre>
      </div>`;
    case 'result':
      return html`<div id="${id}" class="chat-ev chat-ev-result chat-result${ev.ok ? '' : ' is-error'}">
        <span>$${ev.costUsd.toFixed(4)}</span>
        <span>${(ev.durationMs / 1000).toFixed(1)}s</span>
        <span>${ev.numTurns} ${ev.numTurns === 1 ? 'turn' : 'turns'}</span>
        ${ev.ok ? null : html`<span class="chat-result-summary">${ev.summary}</span>`}
      </div>`;
    case 'error':
      return html`<div id="${id}" class="chat-ev chat-ev-error chat-error">${ev.message}</div>`;
  }
}

/** One user message and everything the agent did in reply to it. */
export interface Turn {
  /** Id of the user event, or "start" for events logged before any user message. */
  id: string;
  user: ChatEventOf<'user'> | null;
  /** Tool calls, tool results, thinking and text events, in order. */
  steps: ChatEvent[];
  /** Result and error events, shown under the final answer. */
  foot: ChatEvent[];
  /** True when the agent has finished this turn. */
  done: boolean;
}

function isFoot(ev: ChatEvent): boolean {
  return ev.type === 'result' || ev.type === 'error';
}

/** Splits a transcript into turns. `busy` says whether the agent is still working on the last one. */
export function groupTurns(events: ChatEvent[], busy: boolean): Turn[] {
  const turns: Turn[] = [];
  let turn: Turn | null = null;
  for (const ev of events) {
    if (ev.type === 'user') {
      turn = { id: ev.id, user: ev, steps: [], foot: [], done: true };
      turns.push(turn);
      continue;
    }
    if (!turn) {
      turn = { id: 'start', user: null, steps: [], foot: [], done: true };
      turns.push(turn);
    }
    (isFoot(ev) ? turn.foot : turn.steps).push(ev);
  }
  const last = turns[turns.length - 1];
  if (last) last.done = !busy || last.foot.length > 0;
  return turns;
}

/** The last text block of a finished turn: the agent's answer. */
function finalText(turn: Turn): ChatEventOf<'text'> | null {
  if (!turn.done) return null;
  for (let i = turn.steps.length - 1; i >= 0; i--) {
    const ev = turn.steps[i];
    if (ev.type === 'text' && ev.text.trim()) return ev;
  }
  return null;
}

function stepLabel(ev: ChatEvent): string {
  switch (ev.type) {
    case 'tool_use':
      return `${ev.name} ${summarizeToolInput(ev.name, ev.input)}`.trim();
    case 'thinking':
      return 'thinking';
    case 'text':
      return 'writing';
    default:
      return '';
  }
}

/** The <summary> of a turn's step list: a count when done, the current step while working. */
export function renderStepsSummary(turn: Turn): Raw {
  const final = finalText(turn);
  const steps = turn.steps.filter((ev) => ev.type !== 'tool_result' && ev !== final);
  const count = `${steps.length} ${steps.length === 1 ? 'step' : 'steps'}`;
  const current = [...steps].reverse().find((ev) => stepLabel(ev));
  return html`<summary id="steps-sum-${turn.id}" class="chat-steps-sum${steps.length ? '' : ' is-empty'}${turn.done ? '' : ' is-working'}">
    ${turn.done
      ? html`<span>${count}</span>`
      : html`<span>Working · ${count}</span>${current ? html`<span class="chat-steps-now">${stepLabel(current)}</span>` : null}`}
  </summary>`;
}

/** The answer shown under a finished turn. Empty while the agent works. */
export function renderFinal(turn: Turn): Raw {
  const final = finalText(turn);
  return final
    ? html`<div id="final-${turn.id}" class="chat-final has-text chat-text md">${markdown(final.text)}</div>`
    : html`<div id="final-${turn.id}" class="chat-final"></div>`;
}

export function renderTurn(turn: Turn): Raw {
  return html`<div id="turn-${turn.id}" class="chat-turn">
    ${turn.user ? renderChatEvent(turn.user) : null}
    <details id="steps-${turn.id}" class="chat-steps">
      ${renderStepsSummary(turn)}
      <div id="steps-body-${turn.id}" class="chat-steps-body">${turn.steps.map(renderChatEvent)}</div>
    </details>
    ${renderFinal(turn)}
    <div id="foot-${turn.id}" class="chat-turn-foot">${turn.foot.map(renderChatEvent)}</div>
  </div>`;
}

/** A DOM patch for the /live stream. Without a selector it morphs the element with the same id. */
export interface ChatPatch {
  html: string;
  selector?: string;
  mode?: 'append';
}

/**
 * Patches that bring the browser up to date after `event` was added or
 * changed. Only the event itself and the small parts of its turn are sent.
 */
export function chatEventPatches(events: ChatEvent[], event: ChatEvent, phase: 'new' | 'update', busy: boolean): ChatPatch[] {
  const turns = groupTurns(events, busy);
  const has = (list: ChatEvent[]) => list.some((ev) => ev.id === event.id);
  const turn = turns.find((t) => t.user?.id === event.id || has(t.steps) || has(t.foot));
  if (!turn) return [];
  if (event.type === 'user') {
    return phase === 'new' ? [{ html: renderTurn(turn).html, selector: '#chat-log', mode: 'append' }] : [{ html: renderChatEvent(event).html }];
  }
  const patches: ChatPatch[] =
    phase === 'new'
      ? [{ html: renderChatEvent(event).html, selector: `#${isFoot(event) ? 'foot' : 'steps-body'}-${turn.id}`, mode: 'append' }]
      : [{ html: renderChatEvent(event).html }];
  patches.push(...turnStatePatches(turn));
  return patches;
}

/** Patches for the step summary and the final answer of a turn. */
export function turnStatePatches(turn: Turn): ChatPatch[] {
  return [{ html: renderStepsSummary(turn).html }, { html: renderFinal(turn).html }];
}

export function renderChatLog(events: ChatEvent[], busy = false): Raw {
  const empty = html`<div id="chat-empty" class="chat-empty">
    <p>No messages in this chat yet.</p>
    <p>Proteus is this page and the code behind it. Describe what you want it to do, for example a page that tracks your reading list, and an agent builds it here.</p>
  </div>`;
  return html`<div id="chat-log" class="chat-log">${events.length ? groupTurns(events, busy).map(renderTurn) : empty}</div>`;
}
