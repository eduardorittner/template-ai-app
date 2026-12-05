/**
 * The Integrations view: what the user must do to give the agents access to
 * an outside service, and the state of each one on this machine. Google
 * uses the claude.ai connectors, Overleaf uses git, and the data sync uses
 * a git remote. Proteus stores no password or token for any of them.
 */
import { html, jsonAttr, type Raw } from '../core/html';
import { getConfig } from '../core/config';
import { googleStatus, GOOGLE_CONNECTORS, type ConnectorState, type GoogleStatus } from '../integrations/google';
import { listProjects, OVERLEAF_DIR, type AddResult } from '../integrations/overleaf';
import { renderSetupError, renderSyncFields, setupDefaults } from '../ui/intro';
import type { View } from '../ui/views';

const CONNECTORS_URL = 'https://claude.ai/settings/connectors';

const STATE_LABEL: Record<ConnectorState, [string, string]> = {
  connected: ['Connected', 'is-ok'],
  'needs-auth': ['Added, not signed in to Google', 'is-warn'],
  missing: ['Not added', 'is-off'],
  failed: ['Does not respond', 'is-err'],
  disabled: ['Turned off in Claude Code', 'is-warn'],
};

function clock(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/** The connector states and the "Check again" button. Patched by POST /integrations/google/check. */
export function renderGoogleStatus(status: GoogleStatus): Raw {
  const checking = status.check === 'checking';
  let body: Raw;
  if (status.check === 'unknown' || (checking && !status.checkedAt)) {
    body = html`<p class="integration-muted">Checking what Claude Code on this computer can see. This takes a few seconds.</p>`;
  } else if (status.check === 'error') {
    body = html`<p class="integration-error">The check failed: ${status.error}</p>`;
  } else if (!status.claudeAccount) {
    body = html`<p class="integration-error">Claude Code on this computer shows no claude.ai connectors. This happens when it signs in with an API key instead of a Claude account. See step 1.</p>`;
  } else {
    body = html`<ul class="connector-list">
      ${GOOGLE_CONNECTORS.map((name) => {
        const [label, cls] = STATE_LABEL[status.connectors[name]];
        return html`<li><span class="connector-name">${name}</span><span class="state ${cls}">${label}</span></li>`;
      })}
    </ul>`;
  }
  return html`<div id="google-status" class="integration-status" aria-live="polite" ${status.check === 'unknown' ? html`data-init="@post('/integrations/google/check')"` : ''}>
    ${body}
    <div class="integration-actions">
      <button type="button" data-on:click="@post('/integrations/google/check')" ${checking ? 'disabled' : ''}>${checking ? 'Checking' : 'Check again'}</button>
      ${status.checkedAt && !checking ? html`<span class="integration-muted">Checked at ${clock(status.checkedAt)}</span>` : ''}
    </div>
  </div>`;
}

function renderGoogle(): Raw {
  return html`<section id="integration-google" class="integration" aria-labelledby="google-title">
    <h3 id="google-title">Google: Gmail and Google Drive</h3>
    <p>Claude can search and read your email and your Drive files. Proteus uses the Gmail and Google Drive connectors of your Claude account, so Google signs you in on claude.ai, not in Proteus.</p>
    ${renderGoogleStatus(googleStatus())}
    <h4>What you do</h4>
    <ol class="steps">
      <li>Make sure that Claude Code on this computer signs in with a Claude account (Pro, Max, Team or Enterprise), not with an API key. Connectors belong to the Claude account. If you installed Proteus with Claude Code and a Claude plan, this is already done.</li>
      <li>Open <a href="${CONNECTORS_URL}" target="_blank" rel="noopener">the connector settings on claude.ai</a>. Add Gmail and Google Drive if they are not in your list. Click "Connect" on each one, choose your Google account and allow the access that Google asks for. In a Team or Enterprise organization, an owner may have to turn the connectors on first.</li>
      <li>Click "Check again" above. When both show "Connected", ask in the chat, for example "Find the last email from my bank and summarize it".</li>
    </ol>
    <p class="integration-muted">When Claude reads an email or a file, its text goes to Claude, the same as a message that you type. Claude asks you before it sends an email or deletes or shares a file. To disconnect, use the same page on claude.ai.</p>
  </section>`;
}

/** The Overleaf section. Patched by POST /integrations/overleaf/add. */
export function renderOverleaf(result: AddResult | null = null): Raw {
  const projects = listProjects();
  return html`<section id="integration-overleaf" class="integration" aria-labelledby="overleaf-title" data-signals="${jsonAttr({ overleafLink: '', overleafFolder: '', adding: false })}">
    <h3 id="overleaf-title">Overleaf</h3>
    <p>Claude can edit your LaTeX projects: write sections, fix errors and update references. Each project is a copy in <code>${OVERLEAF_DIR}</code> that git keeps in step with Overleaf. Overleaf compiles the PDF after Claude sends a change. This needs an Overleaf plan with git access (a paid plan).</p>
    ${projects.length
      ? html`<ul class="connector-list">${projects.map((p) => html`<li><span class="connector-name">${p.name}</span><code class="integration-muted">${p.dir}</code></li>`)}</ul>`
      : html`<p class="integration-muted">No projects yet.</p>`}
    <h4>What you do</h4>
    <ol class="steps">
      <li>In Overleaf, open Account Settings, find "Git integration" and create a token. Copy it and keep it until step 3: Overleaf shows it only once.</li>
      <li>Open your project in Overleaf, copy its address from the browser (it starts with <code>https://www.overleaf.com/project/</code>), paste it below and click "Add project".</li>
      <li>The first time, git has no token yet, so Proteus shows a command. Run it in a terminal. When git asks for a password, paste the token. Git saves it (on macOS, in the Keychain), and Proteus adds your next projects by itself.</li>
    </ol>
    <form class="integration-form" data-on:submit__prevent="@post('/integrations/overleaf/add')">
      <div class="field">
        <label for="overleaf-link">Project address</label>
        <input id="overleaf-link" data-bind:overleaf-link type="text" autocomplete="off" spellcheck="false" placeholder="https://www.overleaf.com/project/…">
      </div>
      <div class="field field-short">
        <label for="overleaf-folder">Folder name <span class="optional">optional</span></label>
        <input id="overleaf-folder" data-bind:overleaf-folder type="text" autocomplete="off" spellcheck="false" placeholder="thesis">
      </div>
      <div class="integration-actions">
        <button type="submit" class="primary" data-indicator:adding data-attr:disabled="$adding || !$overleafLink.trim()">Add project</button>
      </div>
    </form>
    ${result && !result.ok
      ? html`<div class="setup-error" role="alert"><p>${result.error}</p>${result.command ? html`<pre>${result.command}</pre><p>When the command finishes, the project is in the list after you reload this page.</p>` : ''}</div>`
      : result?.ok
        ? html`<p class="integration-ok" role="status">Added ${result.project.name}. Ask in the chat, for example "Fix the LaTeX errors in ${result.project.name}".</p>`
        : ''}
    <p class="integration-muted">To remove a project from Proteus, delete its folder. This does not change the project on Overleaf.</p>
  </section>`;
}

function renderSync(): Raw {
  const config = getConfig();
  const remote = config?.remote ?? '';
  return html`<section id="sync" class="integration" aria-labelledby="sync-title" data-signals="${jsonAttr({ ...setupDefaults(), saving: false })}">
    <h3 id="sync-title">Sync between computers</h3>
    <p>${remote
      ? html`Your data syncs with <code>${remote}</code> every ${config?.syncMinutes} minutes.`
      : 'Off. Your data stays on this computer.'} To use Proteus on another computer, install it there and give the same remote on its first page.</p>
    <h4>What you do</h4>
    <ol class="steps">
      <li>Install git, and make a private repository for the data with a git host, for example GitHub. Do not use the repository of the Proteus code.</li>
      <li>Let git sign in to the host. For GitHub, the simplest way is to install the GitHub CLI and run <code>gh auth login</code> and then <code>gh auth setup-git</code> in a terminal.</li>
      <li>Paste the address of the repository below and click "Save". Proteus checks that it can open the repository before it saves.</li>
    </ol>
    <form class="integration-form" data-on:submit__prevent="@post('/settings/sync')">
      ${renderSyncFields()}
      ${renderSetupError('')}
      <div class="integration-actions">
        <button type="submit" class="primary" data-indicator:saving data-attr:disabled="$saving"><span data-show="!$saving">Save</span><span data-show="$saving" style="display: none">Checking the remote</span></button>
      </div>
    </form>
    ${config ? html`<p class="integration-muted">Data folder: <code>${config.dataDir}</code>. This computer: ${config.machine}.</p>` : ''}
  </section>`;
}

export const integrationsView: View = {
  id: 'integrations',
  label: 'Integrations',
  title: 'Connect Google, Overleaf and sync between computers',
  render: () => html`<div class="integrations">
    <h2 class="sr-only">Integrations</h2>
    ${renderGoogle()}
    ${renderOverleaf()}
    ${renderSync()}
  </div>`,
};
