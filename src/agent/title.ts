/**
 * Short chat titles. The first user message gets a two-to-four word title
 * from a one-shot Haiku call with no tools; the chat keeps its word-clipped
 * fallback title (see store) if that call fails.
 */
import { query } from '@anthropic-ai/claude-agent-sdk';
import { bus } from '../core/bus';
import { HOME } from '../core/paths';
import { clipTitle, getChat, saveChat } from './store';

const INSTRUCTION =
  'Write a title of 2 to 4 words for a chat that starts with the message below. ' +
  'Reply with the title only: no quotes, no final period.\n\n<message>\n';

export async function generateTitle(chatId: string, text: string): Promise<void> {
  let reply = '';
  try {
    const q = query({
      prompt: INSTRUCTION + text.slice(0, 2000) + '\n</message>',
      options: {
        cwd: HOME,
        model: 'haiku',
        tools: [],
        maxTurns: 1,
        settingSources: [],
        persistSession: false,
        systemPrompt: 'You name chats. You answer with a short title only.',
        env: { ...process.env, CLAUDE_AGENT_SDK_CLIENT_APP: 'proteus/0.1.0' },
      },
    });
    for await (const message of q) {
      if (message.type === 'result' && message.subtype === 'success') reply = message.result;
    }
  } catch {
    return;
  }
  const title = reply.split('\n')[0].replace(/^["'`#*\s]+|["'`*.\s]+$/g, '');
  const chat = getChat(chatId);
  if (!title || !chat) return;
  chat.title = clipTitle(title);
  saveChat(chat);
  bus.emit('chat:title', { chatId });
}
