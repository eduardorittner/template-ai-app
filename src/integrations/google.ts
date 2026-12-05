/**
 * Google access through the claude.ai connectors (Gmail, Google Drive). The
 * user connects them on claude.ai; the agents in Proteus get their tools
 * because Claude Code loads the connectors of the signed-in Claude account.
 * Proteus stores no Google password or token. This module only checks
 * which connectors this machine's Claude Code can see, and their state.
 */
import { query } from '@anthropic-ai/claude-agent-sdk';
import { HOME } from '../core/paths';

/** The connectors that the Google integration covers, by their claude.ai name. */
export const GOOGLE_CONNECTORS = ['Gmail', 'Google Drive'] as const;
export type GoogleConnector = (typeof GOOGLE_CONNECTORS)[number];

/** 'missing': the connector is not added to the Claude account. */
export type ConnectorState = 'connected' | 'needs-auth' | 'failed' | 'disabled' | 'missing';

export interface GoogleStatus {
  /** 'unknown' before the first check. */
  check: 'unknown' | 'checking' | 'done' | 'error';
  checkedAt: number | null;
  /** False when Claude Code shows no claude.ai connector at all (for example, it signs in with an API key). */
  claudeAccount: boolean;
  connectors: Record<GoogleConnector, ConnectorState>;
  error: string;
}

/** Claude Code starts the connectors in the background; wait at most this long for them. */
const CHECK_TIMEOUT_MS = 20_000;

let status: GoogleStatus = {
  check: 'unknown',
  checkedAt: null,
  claudeAccount: true,
  connectors: { Gmail: 'missing', 'Google Drive': 'missing' },
  error: '',
};
let running: Promise<GoogleStatus> | null = null;

export function googleStatus(): GoogleStatus {
  return status;
}

/** A prompt that never sends a message, so the check starts Claude Code without a model call. */
async function* noMessages(signal: AbortSignal): AsyncGenerator<never> {
  await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }));
}

async function runCheck(): Promise<GoogleStatus> {
  const controller = new AbortController();
  const q = query({
    prompt: noMessages(controller.signal),
    options: { cwd: HOME, abortController: controller, settingSources: ['user'], env: { ...process.env, CLAUDE_AGENT_SDK_CLIENT_APP: 'proteus/0.1.0' } },
  });
  try {
    const deadline = Date.now() + CHECK_TIMEOUT_MS;
    let servers = await q.mcpServerStatus();
    while (Date.now() < deadline && (servers.length === 0 || servers.some((s) => s.status === 'pending'))) {
      await new Promise((r) => setTimeout(r, 1000));
      servers = await q.mcpServerStatus();
    }
    const claudeai = servers.filter((s) => s.name.startsWith('claude.ai '));
    const connectors = {} as Record<GoogleConnector, ConnectorState>;
    for (const name of GOOGLE_CONNECTORS) {
      const found = claudeai.find((s) => s.name === `claude.ai ${name}`);
      connectors[name] = !found ? 'missing' : found.status === 'pending' ? 'failed' : found.status;
    }
    return { check: 'done', checkedAt: Date.now(), claudeAccount: claudeai.length > 0, connectors, error: '' };
  } finally {
    controller.abort();
  }
}

/** Checks the connectors again. A call during a running check waits for that one. */
export function checkGoogle(): Promise<GoogleStatus> {
  if (!running) {
    status = { ...status, check: 'checking', error: '' };
    running = runCheck()
      .catch((err: unknown) => ({ ...status, check: 'error' as const, checkedAt: Date.now(), error: err instanceof Error ? err.message : String(err) }))
      .then((result) => (status = result))
      .finally(() => (running = null));
  }
  return running;
}
