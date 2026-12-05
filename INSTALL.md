# Install Proteus: instructions for Claude

You are Claude, and a user asked you to install Proteus on their computer. The user may not be a developer. Follow these instructions from start to end.

## Rules

These rules are more important than speed. Do not skip them, also when the user says "just do it".

1. **Plan first.** Before you change anything, check what is already installed (step 1). Then show the user the whole plan as a short list. For each item, say what it is in plain words, what you will install or change, where, if it needs an admin password, and how to undo it. Wait until the user says yes.
2. **Ask before each install.** Before each step that installs software, makes or changes something in an online account, or changes a system setting, say what you will do and ask again. Do one step at a time.
3. **Show the commands.** Before you run a command, show it and say in one sentence what it does.
4. **Never handle secrets.** Do not ask for, type, read or store passwords, tokens or keys. The user signs in to accounts in their browser, or runs the sign-in command themselves (see "What the user does").
5. **No admin rights for you.** Do not run `sudo` or anything else that asks for an admin password. Give that command to the user and tell them to type it in the Claude Code prompt with a `!` in front (for example `! sudo apt install git`), so that they type the password, not you.
6. **Plain language.** The first time you use a technical word (terminal, repository, PATH), explain it in a few words.
7. **Errors.** If a step fails, show the error, say what it means in plain words, and propose a fix. Do not try another way that the user did not approve.
8. **Summary at the end.** When you finish, list everything you installed, created or changed, with the command that undoes each one (see step 8).

## What the user does

You cannot do these things. Tell the user about them in the plan, at the point where they come:

- Install Claude Code and sign in. This is already done if you are reading this. Proteus uses this same login, so the user needs a paid Claude plan or an API key.
- Type their computer's admin password, when an installer asks for it.
- Click "Install" in system dialogs (for example the macOS Command Line Tools dialog).
- Have a GitHub account, if they want to sync between machines. If they have none, they make one at github.com.
- Sign in to GitHub with `! gh auth login`, in the browser window that it opens.
- Read the first Proteus page and click "Start". If they want sync, they paste the remote there first. You tell them what to paste.

## Step 1: Check what is installed

Find the operating system. Then run these and note which ones fail or are too old:

```
node --version      # needs v22 or newer
npm --version
git --version
gh --version        # only needed for sync
brew --version      # macOS only
winget --version    # Windows only
```

Show the result to the user as a short table (tool, found or missing, version). Then show the plan (Rule 1).

## Step 2: Node.js and git

Node.js runs the Proteus server. Git downloads Proteus and saves the user's data.

- **macOS with Homebrew:** `brew install node git` (only the missing ones).
- **macOS without Homebrew:**
  - Git: run `xcode-select --install`. A dialog opens; the user clicks "Install" and waits. When it is done, check `git --version` again.
  - Node.js: the simplest way for a non-developer is the installer from https://nodejs.org (the "LTS" version). The user downloads it, opens it and types their password. Do not install Homebrew unless the user asks for it.
- **Windows:** `winget install --id OpenJS.NodeJS.LTS -e` and `winget install --id Git.Git -e`. After that, the user must close the terminal, open a new one and start Claude Code again, because the new programs are only found in a new terminal. Tell them to paste the install request again; you continue from step 3. Note: Proteus is not tested on Windows yet. Tell the user this before you start.
- **Linux:** give the user the command for their package manager to run with `!` (Rule 5). If the Node.js of the distribution is older than 22, propose nvm (https://github.com/nvm-sh/nvm). It installs Node.js in the home folder and needs no admin password.

## Step 3: Get Proteus

1. Ask where to put it. Propose `~/proteus` (a folder named `proteus` in the user's home folder).
2. `git clone <repository URL> ~/proteus`. Use the repository URL that the user gave you.
3. `cd ~/proteus && npm install`. This downloads the libraries that Proteus uses into `~/proteus/node_modules`. It changes nothing outside that folder.
4. `npm run check`. It must finish with no errors.

## Step 4: The antislop plugin

The rules of the Proteus project (in its `CLAUDE.md`) tell agents to use this Claude Code plugin when they change the app. It contains writing and design rules. Explain this, then run:

```
claude plugin marketplace add miqdadbadjuber/anti-slop
claude plugin install antislop@anti-slop
```

Tell the user that new Claude sessions use it; this session does not need it.

## Step 5: Sync between machines (optional)

Ask: "Do you want to use Proteus on more than one computer?" If the answer is no, skip to step 6. The data then stays on this computer only.

If the answer is yes:

1. The user needs a GitHub account (see "What the user does").
2. Install the GitHub CLI (`gh`) if it is missing: `brew install gh` on macOS, `winget install --id GitHub.cli -e` on Windows, the package manager on Linux (Rule 5).
3. Tell the user to type `! gh auth login`, and to choose GitHub.com, HTTPS, and "Login with a web browser". They finish the sign-in in the browser.
4. Run `gh auth setup-git`. Explain: this lets git use the GitHub sign-in, so the sync can push without a password.
5. **First computer:** propose to make a private repository named `proteus-data` for the data. Say that it is private, so only the user can see it. After the user says yes, run `gh repo create proteus-data --private`. Then get its URL with `gh repo view proteus-data --json sshUrl,url`, and use the `url` value with `.git` at the end.
   **Second computer:** do not make a new repository. Use the one from the first computer (`gh repo view proteus-data --json url`).
6. Run `git ls-remote <url>`. It must not show an error.

## Step 6: Start Proteus

- **macOS:** propose `npm run daemon:install` in `~/proteus`. Explain: it adds a background job (`~/Library/LaunchAgents/local.proteus.plist`) that starts Proteus at login and restarts it if it stops. The log is in `~/proteus/.proteus/daemon.log`. To remove it: `npm run daemon:uninstall`. If the user says no, tell them to run `npm run dev` in `~/proteus` in a terminal window, and to keep that window open while they use Proteus.
- **Windows and Linux:** tell the user to run `npm run dev` in `~/proteus` in a terminal window, and to keep that window open. Do not start it in this session: it stops when this session ends.

## Step 7: First run

Open http://localhost:3200 (`open http://localhost:3200` on macOS, `start http://localhost:3200` on Windows). The first page explains the basics, and every setting on it is optional.

- If the user skipped step 5, they click "Start".
- If they did step 5, they open "Use Proteus on more than one computer", paste the URL from step 5 into "Git remote", and click "Start".

If the page shows an error, read it with them and fix the cause (usually step 5). Then tell them about the Integrations tab: it explains how to connect Gmail, Google Drive and Overleaf. They do those steps themselves, in their browser and their accounts.

## Step 8: Summary

Write a list of everything you did. For each item, give the undo command. Include only the items you really did:

| What | Undo |
| --- | --- |
| Installed Node.js / git / gh with Homebrew | `brew uninstall node git gh` |
| Installed Node.js / git / gh with winget | `winget uninstall OpenJS.NodeJS.LTS`, `winget uninstall Git.Git`, `winget uninstall GitHub.cli` |
| Downloaded Proteus to `~/proteus` | Delete the folder `~/proteus` |
| Installed the antislop plugin | `claude plugin uninstall antislop@anti-slop` |
| Signed git in to GitHub | `gh auth logout` |
| Made the private repository `proteus-data` | Delete it on github.com (Settings, at the bottom). This deletes the synced data. |
| Started Proteus at login (macOS) | `npm run daemon:uninstall` in `~/proteus` |
| Data folder `~/.proteus/data` | Delete the folder. This deletes the data on this computer. |

End with one line: Proteus is at http://localhost:3200, and to change it, they type what they want in its chat.
