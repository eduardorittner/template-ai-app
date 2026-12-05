/**
 * The intro page: the whole page until the user starts Proteus for the first
 * time. It explains the basics, and every setting on it is optional. The
 * sync fields are shared with the Integrations view, where the user can
 * change them later.
 */
import { html, type Raw } from '../core/html';
import { DEFAULT_DATA_DIR } from '../core/paths';
import { defaultMachineName, getConfig } from '../core/config';
import { ANTISLOP_INSTALL, hasAntislop } from '../agent/plugins';

export interface SetupSignals {
  remote: string;
  dataDir: string;
  syncMinutes: number;
  machine: string;
}

/** The current settings, or the defaults before the first start. */
export function setupDefaults(): SetupSignals {
  const config = getConfig();
  if (config) return { remote: config.remote, dataDir: config.dataDir, syncMinutes: config.syncMinutes, machine: config.machine };
  return { remote: '', dataDir: DEFAULT_DATA_DIR, syncMinutes: 5, machine: defaultMachineName() };
}

/** The error box under a settings form. Patched by POST /setup and POST /settings/sync. */
export function renderSetupError(message: string): Raw {
  return html`<div id="setup-error" class="setup-error" role="alert">${message ? html`<p>${message}</p>` : ''}</div>`;
}

/** The remote and the sync interval. */
export function renderSyncFields(): Raw {
  return html`<div class="field">
      <label for="setup-remote">Git remote</label>
      <input id="setup-remote" data-bind:remote type="text" autocomplete="off" spellcheck="false" placeholder="https://github.com/you/proteus-data.git">
      <p class="field-help">A private repository that only you can open, for example on GitHub. Leave it empty to keep the data on this computer only. Git uses the login it already has for this host (an SSH key, or the login that <code>gh auth login</code> saves). Proteus does not store passwords or tokens.</p>
    </div>
    <div class="field field-short">
      <label for="setup-minutes">Sync every (minutes)</label>
      <input id="setup-minutes" data-bind:sync-minutes type="number" min="1" max="1440" step="1">
    </div>`;
}

/** The data folder and the machine name. Set once, at the first start. */
function renderFolderFields(): Raw {
  return html`<div class="field">
      <label for="setup-dir">Data folder</label>
      <input id="setup-dir" data-bind:data-dir type="text" autocomplete="off" spellcheck="false">
      <p class="field-help">A new or empty folder. To use the data of another computer, give the same remote above; Proteus copies the data into this folder.</p>
    </div>
    <div class="field field-short">
      <label for="setup-machine">Name of this computer</label>
      <input id="setup-machine" data-bind:machine type="text" autocomplete="off" spellcheck="false">
      <p class="field-help">Used in sync messages, so you can see which computer changed what.</p>
    </div>`;
}

export function renderIntro(): Raw {
  return html`<article id="intro" class="intro" aria-labelledby="intro-title">
    <h2 id="intro-title">Welcome to Proteus</h2>
    <p class="intro-lead">Proteus is an app on your computer that you change by talking to it. You tell Claude what you want in the chat, and Claude writes the code while the page stays open. It starts with only the chat. What it becomes is up to you.</p>

    <section class="intro-section" aria-labelledby="intro-how">
      <h3 id="intro-how">How it works</h3>
      <dl class="intro-list">
        <dt>The chat</dt>
        <dd>Ask for what you need, for example "Add a page where I can track my reading list". Claude changes the app, saves the change, and this page reloads by itself when it is done.</dd>
        <dt>Tabs</dt>
        <dd>The chat is a tab at the top, next to the pages that Claude builds for you and the Integrations tab. The chat can fill the window or sit on the left or the right of another tab. Click the Chat tab to minimize it, and again to open it.</dd>
      </dl>
    </section>

    <form class="setup-form" data-on:submit__prevent="@post('/setup')">
      <section class="intro-section" aria-labelledby="intro-optional">
        <h3 id="intro-optional">Optional</h3>
        <p class="intro-note">You can skip all of this and start now. Sync and the integrations are also in the Integrations tab later.</p>
        <details class="intro-option">
          <summary>Use Proteus on more than one computer</summary>
          <p>Proteus can copy your data to a git repository online and get the changes that your other computers made. It does this every few minutes, not after each change. You need git and an account with a git host, such as GitHub.</p>
          ${renderSyncFields()}
        </details>
        <details class="intro-option">
          <summary>Where the data is kept</summary>
          ${renderFolderFields()}
        </details>
        <details class="intro-option">
          <summary>Gmail, Google Drive and Overleaf</summary>
          <p>Claude can work with your email, your Drive files and your Overleaf projects after you connect them. Overleaf needs a paid Overleaf plan. The Integrations tab explains what you must do for each one.</p>
        </details>
        ${hasAntislop()
          ? ''
          : html`<details class="intro-option">
              <summary>The antislop plugin for Claude Code</summary>
              <p>The rules of this project tell Claude to use it each time it changes the design, the code comments or the text. Claude still works without it, but it cannot follow those rules. To install it, run these commands in a terminal:</p>
              <pre>${ANTISLOP_INSTALL.join('\n')}</pre>
            </details>`}
      </section>
      ${renderSetupError('')}
      <div class="setup-actions">
        <button type="submit" class="primary" data-indicator:saving data-attr:disabled="$saving">
          <span data-show="!$saving">Start</span><span data-show="$saving" style="display: none">Starting</span>
        </button>
      </div>
    </form>
  </article>`;
}
