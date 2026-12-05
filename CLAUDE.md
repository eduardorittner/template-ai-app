# Proteus

Proteus is a local, single-user web app at http://localhost:3200. It starts as one chat. The user tells agents what the app must do, and the agents (you) change this repository while the app runs. Everything here can change at any time. The rules below keep the app working while it changes.

## The four rules that you must not break

1. **Do not break the chat.** The chat is how the user talks to you. If the server does not start, the user cannot ask for a fix. Run `npm run check` before you end your turn. Do not remove or rename the chat pane, the `/live` stream, the `/agent/*` routes or `src/agent`.
2. **Commit to `main`.** When you finish a change, commit it yourself before you end your turn. Do not ask for approval first.
3. **Use antislop.** Load the antislop skills that fit the change before you write it (see "Anti-slop" below), and name them in the commit trailer.
4. **Keep user data out of the code repository.** User data goes in the data folder (see "Data").

## Stack

- TypeScript, Node 22 or newer, run with `tsx`. There is no build step.
- Server: Hono (`src/app.ts`). Entry: `src/main.ts`. Port: `PROTEUS_PORT` (default 3200).
- Frontend: Datastar 1.0 (`public/vendor/datastar.js`). The server renders HTML with the `html` tagged template in `src/core/html.ts` and sends updates over SSE with the Datastar TypeScript SDK (`patchElements`, `patchSignals`, `executeScript`). Attribute syntax: `data-on:click`, `data-signals`, `data-bind:name`, `data-text`, `data-show`, `data-attr:x`, `data-class:x`, `data-init`. Actions: `@get('/x')`, `@post('/x')`. An element that you patch by id must have that id on its root element. There is no client-side framework. `public/app.js` only keeps the chat scrolled to the end.
- Agents: `@anthropic-ai/claude-agent-sdk` (`src/agent/session.ts`). It uses the Claude Code login of this machine.

## Layout of the code

| Folder | Contents | Can import |
| --- | --- | --- |
| `src/core` | Paths, machine config, UI state, bus, SSE, html | Only types from other folders |
| `src/agent` | Agent sessions, chat store, chat rendering | core |
| `src/sync` | Data folder setup and git sync | core |
| `src/integrations` | Access to outside services (Google connectors, Overleaf clones) | core, sync |
| `src/ui` | Page shell, chat pane, intro page, view registry | core, agent, sync, integrations |
| `src/views` | One file per view. Integrations is there from the start | core, ui, integrations, your own data modules |
| `src/routes` | Hono routes | everything above |
| `src/main.ts`, `src/app.ts` | Entry and route list | everything |
| `scripts` | Dev supervisor and launchd daemon | nothing in `src` |

- Every source file starts with a `/** ... */` comment that says what the file is for.
- Relative imports have no extension (`import { x } from './y'`).
- Prefer small files with clear exports.
- Send updates to the browser through the bus (`src/core/bus.ts`) and the `/live` stream (`src/routes/live.ts`). Emit an event. Do not try to reach the browser directly.

## Add a feature for the user

Most requests are "make Proteus do X". Do it like this:

1. **View.** Write `src/views/<id>.ts` that exports a `View` (see `src/ui/views.ts`), and add it to `VIEWS`. The view gets the URL `/view/<id>` and a tab in the nav. The chat moves to the side when the user opens a view.
2. **Routes.** Put the actions of the view in `src/routes/<id>.ts` and add them to `src/app.ts`.
3. **Data.** Put the data code in its own folder, for example `src/<feature>/store.ts`. Follow "Data" below.
4. **Live updates.** If the data can change while the view is open, add a bus event and patch the view in `src/routes/live.ts`. The `data:changed` event already renders the shell again after a sync pulls changes.
5. Every view has an empty state, a loading state where it loads, and an error state (antislop R-27).

## Data

- The data folder is a folder outside the code. It is a git repository when git is installed; without git it is a plain folder and nothing syncs. Its path is `getConfig().dataDir` (`src/core/config.ts`). The setup writes the config to `.proteus/machine.json`.
- The sync (`src/sync/sync.ts`) commits the data folder, merges the remote and pushes, on a timer, at start and before exit. It runs every `syncMinutes`.
- Store data as text files that git can merge. Do not use SQLite or other binary files: git cannot merge them, and one machine would lose its changes.
  - One file per record (`<kind>/<id>.json`), so that two machines rarely change the same file.
  - For lists that only grow, append one JSON line per entry to a `.jsonl` file. The data repository merges `.jsonl` files as a union, so both sides keep their lines. An entry that changes is appended again; when you read the file, the last copy of each id wins. See `src/agent/store.ts`.
  - Write a whole file to `<file>.tmp`, then rename it. A sync never commits a half-written file.
- If two machines change the same file, the sync keeps this machine's copy and saves the other one as `<file>.conflict-<time>`. It never deletes data.
- After a sync pulls changes, the bus emits `data:changed`. A store with a cache must reload on that event (see `reloadChats` in `src/main.ts`).
- Machine-local state (open chat, dock, last view) goes in `.proteus/`, which git ignores. It does not sync.

## Integrations

- The Integrations view (`src/views/integrations.ts`) tells the user what to do for each service. Proteus never stores a password or token: access comes from the user's Claude account (claude.ai connectors) or from git's credential helper.
- To add a service, add a module in `src/integrations/`, a section in the view with the same parts (what it gives, its state on this machine, "What you do"), and a note in the agent prompt (`src/agent/prompt.ts`) if the agent must know where things are.

## Recovery

The supervisor (`scripts/dev.ts`) saves the working tree as `refs/proteus/last-good` each time the server starts. If the server then fails before it is ready, the supervisor runs that version from `.proteus/recovery` and shows a banner. In that mode the system prompt contains the error. Fix the code in the main checkout (not in `.proteus/recovery`), run `npm run check` and commit. After your turn the supervisor tries the current code again. Do not delete `refs/proteus/last-good` or `.proteus/recovery`.

## Dev loop

- `npm run dev` runs the supervisor. It restarts the server when `src/` or `scripts/` change, but only after the current agent turn ends. The browser reloads itself after a restart. Do not start or stop servers yourself.
- On macOS the supervisor can run as a launchd agent (`scripts/daemon.ts`, `npm run daemon:status`). Do not run the daemon commands from inside an agent turn: they stop the process you run in. A change to `scripts/dev.ts` makes the daemon restart itself after the turn ends.
- Before you finish a change, run `npm run check` (tsc). A type error means the server can fail to start.
- There is no test suite. Verify by running the code: call the routes with `curl`, or start a second server on another port with `PROTEUS_PORT`.

## Anti-slop

Use the skills of the antislop plugin for all UI, UX, code and text work:

| Change | Skills to load |
| --- | --- |
| Any change | `antislop` (core) |
| HTML, CSS, layout, components | `antislop-ui` |
| Layout that must work on a phone | `antislop-layoutmobile` |
| Contrast, keyboard, focus, states | `antislop-human` |
| Code comments | `antislop-code` |
| Text that the user reads | `antislop-copywriting` |

- Load the skills before you write the change, not after.
- Before you finish UI work, run the Delivery Gate of the core skill. Record it in `anti-slop/audit-NNN-YYYY-MM-DD.md`. The numbers keep rising.
- Read `DESIGN.md` before you change styles or layout. If the user changes the visual direction, update `DESIGN.md` in the same commit.
- If the skills are not loaded in your session, read them from `~/.claude/plugins/cache/anti-slop/antislop/<version>/skills/*/SKILL.md`. If the plugin is not installed, tell the user how to install it (see README.md) and continue.

## Git

- Trunk-based. `main` is the only long-lived branch. Everyone commits to `main`.
- Each commit is small and complete, and passes `npm run check`.
- Commit only the changes you made. Other agents can edit the tree at the same time, so stage your own files or hunks. Do not use `git add -A` or `git add .`.
- A branch is permitted for a risky change. Keep it short and merge it into `main` on the same day. Do not make develop or release branches.
- Do not rewrite the history of `main` (no force push, no rebase of pushed commits, no amend of pushed commits).
- End the commit message with a trailer that names the antislop skills you loaded:

  ```
  Add a reading list view

  Antislop: antislop, antislop-ui, antislop-copywriting
  ```

  Use `Antislop: none` only for a change with no code, UI or text in it (for example a dependency bump).
