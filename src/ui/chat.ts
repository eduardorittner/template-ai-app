/**
 * The chat pane: chat picker, new and delete, model, dock control,
 * transcript and composer.
 */
import { html, type Raw } from '../core/html';
import { DOCKS, type Dock, type UiState } from '../core/state';
import { renderChatLog } from '../agent/render';
import { getChat, listChats } from '../agent/store';
import { isBusy } from '../agent/session';
import { defaultModelName } from '../agent/defaults';

const MODELS: Array<[string, string]> = [
  ['sonnet', 'sonnet'],
  ['opus', 'opus'],
  ['haiku', 'haiku'],
];

const DOCK_LABELS: Record<Dock, [string, string]> = {
  full: ['Full', 'Chat fills the page'],
  left: ['Left', 'Chat on the left, view on the right'],
  right: ['Right', 'Chat on the right, view on the left'],
};

function defaultLabel(): string {
  const name = defaultModelName();
  return name ? `default model (${name})` : 'default model';
}

/** The conversation <select>. Patched on its own when a chat gets its title. */
export function renderChatPicker(state: UiState): Raw {
  const chats = listChats();
  return html`<select id="chat-picker" class="chat-picker" data-bind:chat-id data-on:change="@get('/chat/open')" aria-label="Conversation" title="Conversation">
    ${chats.length ? '' : html`<option value="">No chats yet</option>`}
    ${chats.map((c) => html`<option value="${c.id}" ${c.id === state.chatId ? 'selected' : ''}>${c.title}</option>`)}
  </select>`;
}

function renderDockControl(dock: Dock): Raw {
  return html`<div class="dock" role="group" aria-label="Chat position">
    ${DOCKS.map(
      (d) => html`<button type="button" aria-pressed="${d === dock ? 'true' : 'false'}" title="${DOCK_LABELS[d][1]}" data-on:click="@post('/dock?to=${d}')">${DOCK_LABELS[d][0]}</button>`,
    )}
  </div>`;
}

export function renderChatPane(state: UiState): Raw {
  const chat = state.chatId ? getChat(state.chatId) : null;
  return html`<section id="chat-pane" class="chat-pane" aria-label="Chat">
    <div class="chat-head">
      ${renderChatPicker(state)}
      <button data-on:click="@post('/chat/new')" title="Start a new conversation">New</button>
      <button class="danger" data-on:click="@post('/chat/delete')" data-attr:disabled="$busy || !$chatId" ${chat ? '' : 'disabled'} title="Delete this conversation">Delete</button>
      <select class="model-picker" data-bind:model data-on:change="@post('/state')" aria-label="Model for the next message" title="Model for the next message">
        <option value="" ${state.model === '' ? 'selected' : ''}>${defaultLabel()}</option>
        ${MODELS.map(([value, label]) => html`<option value="${value}" ${value === state.model ? 'selected' : ''}>${label}</option>`)}
      </select>
      ${renderDockControl(state.dock)}
    </div>
    ${renderChatLog(chat?.events ?? [], chat ? isBusy(chat.id) : false)}
    <div class="composer">
      <label for="composer-input" class="sr-only">Message to the agent</label>
      <textarea id="composer-input" data-bind:draft rows="3" placeholder="Describe what Proteus should do. Enter sends, Shift+Enter adds a line." data-on:keydown="evt.key === 'Enter' && !evt.shiftKey && !evt.isComposing && (evt.preventDefault(), !$busy && $draft.trim() && @post('/agent/send'))"></textarea>
      <div class="composer-actions">
        <span class="composer-hint" data-show="$busy">An agent is working. The page reloads by itself when its changes land.</span>
        <button data-show="$busy" data-on:click="@post('/agent/stop')">Stop</button>
        <button class="primary" data-on:click="@post('/agent/send')" data-attr:disabled="$busy || !$draft.trim()">Send</button>
      </div>
    </div>
  </section>`;
}

/** Busy flag and status label for the open chat, as the page signals expect them. */
export function chatStatus(state: UiState): { busy: boolean; status: string } {
  const busy = state.chatId ? isBusy(state.chatId) : false;
  return { busy, status: busy ? 'working' : 'idle' };
}
