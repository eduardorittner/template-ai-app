# Proteus

A local web app that Claude agents change while it runs. It starts as one chat. You tell the agent what you want ("a page that tracks my reading list", "a dashboard for my runs"), the agent changes the code, the server restarts and the page reloads with the result.

Your data (chats and everything the agents build for you) stays in a git repository on your machine. Give it a remote, and Proteus syncs it between your machines.

## Install with Claude

Proteus needs Claude to work, so Claude can also install it for you. Claude tells you its plan first, and asks you before each install. It never asks for your passwords.

**What you do:**

1. Install Claude Code and sign in. You need a paid Claude plan (Pro or Max) or an API key. Follow the steps at https://claude.com/claude-code.
2. Open a terminal (on macOS: the Terminal app), type `claude` and press Enter.
3. Paste this message:

   ```
   Install Proteus for me from https://github.com/eduardorittner/template-ai-app.
   Read INSTALL.md in that repository and follow it.
   ```

4. Read the plan that Claude shows, and answer its questions.

During the install, Claude asks you to do a few things that it cannot do for you: type your computer's password when an installer asks for it, click "Install" in a system dialog, and sign in to GitHub in your browser if you want to sync between computers. At the end you fill in a short form on the first Proteus page. Claude tells you what to type.

**What Claude does, after you say yes:**

| Step | What it installs or changes |
| --- | --- |
| Checks your computer | Nothing. It looks for Node.js, git and the GitHub CLI. |
| Installs what is missing | Node.js (runs Proteus) and git (gets Proteus, saves your data). |
| Gets Proteus | Downloads it to a folder you choose (`~/proteus` by default), and the libraries it uses into that folder. |
| Installs the antislop plugin | A Claude Code plugin with the writing and design rules that Proteus agents follow. |
| Sets up sync (optional) | Installs the GitHub CLI, connects git to your GitHub sign-in, and makes a private repository for your data. |
| Starts Proteus | On macOS, a background job that starts Proteus at login. Elsewhere, it tells you the command to run. |
| Shows a summary | Everything it did, with the command that undoes each step. |

The full instructions that Claude follows are in [INSTALL.md](INSTALL.md). You can read them before you start.

## Install by hand

You need Node.js 22 or newer, git, and Claude Code signed in on this computer (`claude`, then `/login`; or set `ANTHROPIC_API_KEY`). The project rules tell agents to use the antislop plugin:

```
claude plugin marketplace add miqdadbadjuber/anti-slop
claude plugin install antislop@anti-slop
```

Then:

```
git clone https://github.com/eduardorittner/template-ai-app proteus
cd proteus
npm install
npm run dev
```

Open http://localhost:3200. `PROTEUS_PORT` changes the port.

## First run

The first page explains the basics. Everything on it is optional: click "Start" to begin with only the chat. You can open these settings on that page:

| Setting | What it does |
| --- | --- |
| Git remote | A private repository for your data, for example `https://github.com/you/proteus-data.git`. Leave it empty to keep the data on this computer only. You can add it later in the Integrations tab. |
| Sync every | Minutes between two syncs. Default: 5. |
| Data folder | Default: `~/.proteus/data`. It is outside the code, so agents cannot commit your data by mistake. |
| Name of this computer | Shows in sync commits and in conflict file names. |

Git is optional too. Without git, the data folder is a plain folder and nothing syncs.

Proteus does not store passwords or tokens. Git uses the SSH key or the credential helper that it already uses on this computer. To use Proteus on a second computer, give the same remote on its first page.

## Integrations

The Integrations tab tells you what to do for each service and shows its state on this computer.

| Service | How Claude gets access | What you need |
| --- | --- | --- |
| Gmail, Google Drive | The connectors of your Claude account. You connect them on claude.ai. | Claude Code signed in with a Claude account, not an API key. |
| Overleaf | A git clone of each project in `~/Overleaf`. Git keeps your Overleaf token. | An Overleaf plan with git access (a paid plan). |
| Sync between computers | A git remote for the data folder. | Git, and a private repository with a git host. |

## How the sync works

- The data is plain text: one folder per chat, with a `meta.json` and an `events.jsonl` that only grows.
- On a timer, at start and before exit, Proteus commits the changes in the data folder, merges what other machines pushed, and pushes.
- `.jsonl` files merge line by line, so two machines that add to the same chat keep both sides.
- If two machines change the same other file, this machine's copy stays and the other one is saved next to it as `<file>.conflict-<time>`. The top bar shows how many conflict copies the last sync made. Nothing is deleted.
- "Sync now" in the top bar syncs at once.

Why plain files and not SQLite: git cannot merge a binary file. With SQLite, two machines that change data between two syncs would conflict on the whole database, and one side would lose its changes.

## If a change breaks the app

Each time the server starts, the supervisor saves the code as the last version that started. If a change stops the server from starting, the supervisor runs that saved version and shows a red banner. The chat still works, and the agent gets the error output, so you can ask it to fix the code. When its turn ends, Proteus tries the current code again.

## Keep it running (macOS)

```
npm run daemon:install
```

This installs a launchd agent (`~/Library/LaunchAgents/local.proteus.plist`) that runs the supervisor at login and starts it again when it exits. Stop any `npm run dev` first. Output goes to `.proteus/daemon.log`.

| Command | Effect |
| --- | --- |
| `npm run daemon:status` | Is the job loaded, which process has the port, does the page answer, last log lines. |
| `npm run daemon:logs` | Follow the log. `npm run daemon -- logs 200` shows more history first. |
| `npm run daemon:restart` | Restart the supervisor now. The page reloads itself. |
| `npm run daemon -- stop` | Stop until the next login or `npm run daemon -- start`. |
| `npm run daemon:uninstall` | Stop and remove the agent. |

## How it works

| Part | Where | What it does |
| --- | --- | --- |
| Server | `src/main.ts`, `src/app.ts`, `src/routes/*` | Hono on Node. Renders the page and answers Datastar actions with SSE patches. |
| Live channel | `src/routes/live.ts` | One SSE stream per tab. Sends chat events, status and sync state. Reloads the tab after a server restart. |
| Agents | `src/agent/*` | Claude Agent SDK sessions. Each chat is a resumable Claude Code session on each machine. |
| Data sync | `src/sync/*` | Data folder setup and the git sync of the data folder. |
| Integrations | `src/integrations/*`, `src/views/integrations.ts` | Google connector status and Overleaf clones. |
| UI | `src/ui/*`, `src/views/*`, `public/*` | Server-rendered HTML with Datastar attributes. Agents add views; Integrations is there from the start. |
| Supervisor | `scripts/dev.ts` | Restarts the server when the code changes, after the agent turn ends. Runs the last version that started when the current code does not start. |

The rules for agents are in `CLAUDE.md`. The visual direction is in `DESIGN.md`.
