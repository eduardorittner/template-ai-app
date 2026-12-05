/**
 * Agent and chat routes: send a message, stop a turn, create, open or
 * delete a chat, and save the model choice.
 */
import { Hono } from 'hono';
import { isBusy, sendMessage, stopTurn } from '../agent/session';
import { createChat, deleteChat, getChat, latestChatId } from '../agent/store';
import { getState, setState } from '../core/state';
import { noop, readSignals, sse } from '../core/sse';
import { html } from '../core/html';
import { chatStatus, renderChatPane } from '../ui/chat';

export const agentRoutes = new Hono();

interface ComposerSignals extends Record<string, unknown> {
  draft: string;
  chatId: string;
  model: string;
}

agentRoutes.post('/agent/send', async (c) => {
  const signals = await readSignals<ComposerSignals>(c);
  const text = (signals.draft ?? '').trim();
  if (!text) return noop();

  let chatId = signals.chatId || getState().chatId;
  let created = false;
  if (!chatId || !getChat(chatId)) {
    chatId = createChat().id;
    created = true;
  }
  const model = typeof signals.model === 'string' ? signals.model : getState().model;
  setState({ chatId, model });

  const turn = sendMessage({ chatId, text, model: model || undefined });
  turn.catch((err: unknown) => console.error('[agent]', err));

  // Surface an immediate rejection (e.g. "chat is busy") instead of silently dropping the message.
  const early = await Promise.race([turn.then(() => null, (err: unknown) => err), new Promise<null>((r) => setTimeout(() => r(null), 40))]);
  if (early) {
    const message = early instanceof Error ? early.message : String(early);
    return sse((stream) => {
      stream.patchElements(html`<div class="chat-ev chat-ev-error chat-error">${message}</div>`.html, { selector: '#chat-log', mode: 'append' });
    });
  }

  return sse((stream) => {
    stream.patchSignals(JSON.stringify({ draft: '', chatId }));
    if (created) stream.patchElements(renderChatPane(getState()).html);
  });
});

agentRoutes.post('/agent/stop', async (c) => {
  const signals = await readSignals<{ chatId: string }>(c);
  const chatId = signals.chatId || getState().chatId;
  if (chatId) stopTurn(chatId);
  return noop();
});

agentRoutes.post('/chat/new', () => {
  const chat = createChat();
  setState({ chatId: chat.id });
  return sse((stream) => {
    stream.patchSignals(JSON.stringify({ chatId: chat.id, busy: false, status: 'idle' }));
    stream.patchElements(renderChatPane(getState()).html);
  });
});

agentRoutes.get('/chat/open', async (c) => {
  const signals = await readSignals<{ chatId: string }>(c);
  const id = typeof signals.chatId === 'string' ? signals.chatId : '';
  if (id && getChat(id)) setState({ chatId: id });
  const state = getState();
  return sse((stream) => {
    stream.patchElements(renderChatPane(state).html);
    stream.patchSignals(JSON.stringify({ chatId: state.chatId ?? '', ...chatStatus(state) }));
  });
});

agentRoutes.post('/chat/delete', async (c) => {
  const signals = await readSignals<{ chatId: string }>(c);
  const id = signals.chatId || getState().chatId;
  if (!id || !getChat(id)) return noop();
  if (isBusy(id)) {
    return sse((stream) => {
      stream.patchElements(html`<div class="chat-ev chat-ev-error chat-error">Stop the agent before you delete this chat.</div>`.html, { selector: '#chat-log', mode: 'append' });
    });
  }
  deleteChat(id);
  setState({ chatId: latestChatId() });
  const state = getState();
  return sse((stream) => {
    stream.patchElements(renderChatPane(state).html);
    stream.patchSignals(JSON.stringify({ chatId: state.chatId ?? '', ...chatStatus(state) }));
  });
});

agentRoutes.post('/state', async (c) => {
  const signals = await readSignals<ComposerSignals>(c);
  const patch: Partial<ReturnType<typeof getState>> = {};
  if (typeof signals.model === 'string') patch.model = signals.model;
  setState(patch);
  return noop();
});
