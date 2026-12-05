/**
 * Page shell: <head>, the Datastar bootstrap, the top bar and the main area.
 * The main area is the intro page before the first start; after it, the chat
 * docked full, left or right of the current view, or the view alone when
 * the chat is minimized. The signals shared by the
 * whole UI are declared on <body>, and <body> opens the /live stream.
 */
import fs from 'node:fs';
import path from 'node:path';
import { html, jsonAttr, type Raw } from '../core/html';
import { BOOT_ID, PUBLIC_DIR, RECOVERY } from '../core/paths';
import type { UiState } from '../core/state';
import type { SyncStatus } from '../sync/sync';
import { renderChatPane } from './chat';
import { renderIntro, setupDefaults } from './intro';
import { renderSyncStatus } from './syncStatus';
import { VIEWS, type View } from './views';

/** Static asset URL with a cache-busting version taken from the file's mtime. */
export function assetUrl(file: string): string {
  let version = '0';
  try {
    version = String(Math.floor(fs.statSync(path.join(PUBLIC_DIR, file)).mtimeMs));
  } catch {
    /* missing asset: still render the link */
  }
  return `/static/${file}?v=${version}`;
}

/** True when the chat fills the page, so no view is on screen. */
function chatOnly(state: UiState): boolean {
  return state.chatOpen && state.dock === 'full';
}

/** The tabs in the top bar: the chat, then the views. A tab is current when it is on screen. The Chat tab opens and minimizes the chat. Patched when the dock changes. */
export function renderViewNav(state: UiState, view: View | null): Raw {
  const current = chatOnly(state) ? null : view;
  return html`<nav id="views" aria-label="Tabs">
  <ul>
    <li><a href="/chat" data-on:click__prevent="@post('/chat/toggle')" title="${state.chatOpen ? 'Minimize the chat' : 'Open the chat'}" class="${state.chatOpen ? 'is-current' : ''}" ${state.chatOpen ? html`aria-current="page"` : ''}>Chat</a></li>
    ${VIEWS.map(
      (v) => html`<li><a href="/view/${v.id}" title="${v.title}" class="${v === current ? 'is-current' : ''}" ${v === current ? html`aria-current="page"` : ''}>${v.label}</a></li>`,
    )}
  </ul>
</nav>`;
}

function renderView(view: View | null): Raw {
  if (view) return html`<section id="view" class="view" aria-label="${view.label}">${view.render()}</section>`;
  return html`<section id="view" class="view is-empty" aria-label="View">
    <div class="view-empty">
      <h2>No views yet</h2>
      <p>A view is a page that an agent builds for you next to the chat: a list, a dashboard, a form. Ask for one in the chat, for example "Add a view that lists the books I want to read".</p>
    </div>
  </section>`;
}

/** The chat and the current view, in the order and size that the dock sets. Patched when the dock changes. */
export function renderShell(state: UiState, view: View | null): Raw {
  const side = html`<div class="view-col">${renderView(view)}</div>`;
  if (!state.chatOpen) return html`<main id="shell" class="dock-none">${side}</main>`;
  const chat = renderChatPane(state);
  if (chatOnly(state)) return html`<main id="shell" class="dock-full">${chat}</main>`;
  return html`<main id="shell" class="dock-${state.dock}">${state.dock === 'left' ? html`${chat}${side}` : html`${side}${chat}`}</main>`;
}

function renderRecoveryBanner(): Raw | '' {
  if (!RECOVERY) return '';
  return html`<div id="recovery" class="recovery" role="alert">
    <strong>The current code does not start.</strong> This page runs the last version that started. Ask the agent to fix the error; it already has the error output. When its turn ends, Proteus tries the current code again.
  </div>`;
}

export interface PageInput {
  state: UiState;
  /** Null before the first start. */
  view: View | null;
  setup: boolean;
  sync: SyncStatus;
  live: { busy: boolean; status: string };
}

export function renderPage({ state, view, setup, sync, live }: PageInput): Raw {
  const signals = {
    chatId: state.chatId ?? '',
    model: state.model,
    draft: '',
    busy: live.busy,
    status: live.status,
    bootId: BOOT_ID,
    ...(setup ? { ...setupDefaults(), saving: false } : {}),
  };
  const liveOptions = '{retryInterval: 500, retryScaler: 1, retryMaxWait: 2000, retryMaxCount: 1000000}';
  return html`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Proteus</title>
<link rel="stylesheet" href="${assetUrl('app.css')}">
<script type="module" src="${assetUrl('vendor/datastar.js')}"></script>
</head>
<body data-signals="${jsonAttr(signals)}" data-init="@get('/live', ${liveOptions})" data-on:datastar-fetch="evt.detail.type === 'retrying' ? ($status = 'reconnecting') : evt.detail.type === 'retries-failed' ? ($status = 'server unreachable') : evt.detail.type === 'started' && $status === 'reconnecting' ? ($status = 'idle') : null">
  <header id="topbar">
    <h1 class="brand">Proteus</h1>
    ${setup ? '' : renderViewNav(state, view)}
    <div class="status" role="status" aria-live="polite"><span class="dot" data-class:is-busy="$busy" aria-hidden="true"></span><span data-text="$status">${live.status}</span></div>
    <div class="spacer"></div>
    ${renderSyncStatus(sync)}
    <span class="boot" title="Server boot id. Changes on every restart.">${BOOT_ID.slice(0, 8)}</span>
  </header>
  ${renderRecoveryBanner()}
  ${setup ? html`<main id="shell" class="dock-setup">${renderIntro()}</main>` : renderShell(state, view)}
  <script src="${assetUrl('app.js')}" defer></script>
</body>
</html>`;
}
