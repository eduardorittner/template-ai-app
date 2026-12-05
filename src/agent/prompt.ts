/**
 * Prompt construction for agent turns: the Proteus system prompt addition
 * (with the recovery error when the current code does not start) and the
 * user prompt, which carries the earlier messages when this machine has no
 * Claude session for the chat.
 */
import fs from 'node:fs';
import { HOME, RECOVERY } from '../core/paths';
import { listProjects, overleafPromptNote } from '../integrations/overleaf';
import type { ChatEvent, SendOptions } from './types';

/** Characters of earlier conversation passed to a new session. Older messages are left out. */
const HISTORY_LIMIT = 12_000;

function recoveryNote(): string {
  if (!RECOVERY) return '';
  let error = '';
  try {
    error = fs.readFileSync(process.env.PROTEUS_RECOVERY_ERROR ?? '', 'utf8').trim();
  } catch {
    // No error file: the note still says that the code does not start.
  }
  return `
## Recovery mode: the current code does not start
The server you talk through is the last version that started. The code in ${HOME} fails when it starts. Fix that code first, run \`npm run check\`, and commit the fix. When your turn ends, the supervisor tries the current code again.
${error ? `\nLast error output:\n\`\`\`\n${error.slice(-4000)}\n\`\`\`` : ''}
`;
}

export function buildSystemAppend(): string {
  return `
# You are running inside Proteus

Proteus is a local, single-user web app. The user is looking at it right now in a browser tab on localhost. The repository you are in (${HOME}) IS the app: everything you change in it changes what the user sees. The user starts with only this chat and asks you to build the rest.

Read CLAUDE.md in the repository before you change anything. It has the rules for code, data, UI and commits. The most important ones:
- Commit every finished change to \`main\` yourself, in small commits that pass \`npm run check\`. Stage only the files you changed.
- Load the antislop skills that fit the change before you write it, and record them in the commit trailer \`Antislop: <skills>\`.
- Never break the chat. Run \`npm run check\` before you end your turn.
- Do not start, stop or restart servers. The supervisor restarts the server after your turn and the page reloads itself.
- User data goes in the data folder through the store helpers, as text files that git can merge. Never in the code repository.
${recoveryNote()}
## The user's accounts
The user connects outside services in the Integrations tab. Gmail and Google Drive come from the claude.ai connectors of the user's Claude account (tools named \`mcp__claude_ai_Gmail__*\` and \`mcp__claude_ai_Google_Drive__*\`), when the user connected them.
${overleafPromptNote(listProjects())}
Before an action that the user cannot undo in their own account (send an email, delete or share a file, change who can see something), say exactly what you will do and wait for the user to say yes, unless the user asked for that exact action in their last message.

## Talking to the user
- When the user asks for information rather than a change, answer in the chat using markdown. Keep answers short.
- When you change code, finish with a short summary of what changed and where.
`.trim();
}

function historyText(events: ChatEvent[]): string {
  const lines: string[] = [];
  for (const ev of events) {
    if (ev.type === 'user') lines.push(`User: ${ev.text}`);
    else if (ev.type === 'text' && ev.text.trim()) lines.push(`Assistant: ${ev.text}`);
  }
  let text = lines.join('\n\n');
  if (text.length > HISTORY_LIMIT) text = '…' + text.slice(-HISTORY_LIMIT);
  return text;
}

export function buildUserPrompt(opts: SendOptions, history: ChatEvent[] = []): string {
  const earlier = historyText(history);
  if (!earlier) return opts.text;
  return `<earlier-conversation>\nThis chat started on another machine. These are its earlier messages:\n\n${earlier}\n</earlier-conversation>\n\n${opts.text}`;
}
