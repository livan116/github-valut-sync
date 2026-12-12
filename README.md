# Git Sync

> Sync your Obsidian vault across every device using your own **free private GitHub repo**.  
> No subscription. No cloud fees. Works on desktop (Windows / macOS / Linux) and mobile (iOS / Android).

Git Sync saves your notes to a private repository in your own GitHub account and keeps every device you use in step with it. You don't need to know Git: install the plugin, sign in to GitHub once, and it handles the rest.

## Quick Start

1. [Install the plugin](#installation) from Community Plugins.
2. [Connect your GitHub account](#getting-started--connect-github) in the plugin settings. This takes one approval click in your browser.
3. The plugin creates a private repo named after your vault and uploads your notes.
4. To use the same notes on another device, [create a vault with the same name there](#adding-another-device-laptop-phone-tablet) and connect the same account.

Want to build the plugin from source or contribute? See [Build from Source](#build-from-source) near the end of this file.

---

## How It Works

```
Your GitHub Account
        │
        ├── obsidian-personal-notes  ← Vault 1 (all your devices sync here)
        ├── obsidian-work-notes      ← Vault 2 (separate repo, same account)
        └── obsidian-research        ← Vault 3 (separate repo, same account)

Desktop  ──┐
Mobile   ──┼──▶  obsidian-personal-notes  (same private GitHub repo)
Laptop   ──┘
```

1. You connect your GitHub account once (in-browser, one approval click).
2. The plugin auto-creates a **private repo** named after your vault.
3. Every file save is automatically committed and pushed in the background.
4. Every device syncs when Obsidian opens and when you switch back to it.
5. Edits to different parts of a note merge automatically; only edits to the same lines ask you to choose, in a side-by-side view.

---

## Features

- **Works on all devices** — desktop and mobile via isomorphic-git (pure JS, no native binary)
- **One GitHub account, multiple vaults** — each vault gets its own private repo
- **Auto-sync** — changes push silently in the background after a short debounce
- **Sync on open and on return** — up to date when you open Obsidian or switch back to it on your phone
- **Conflict resolution UI** — side-by-side view when two devices edit the same file
- **Zero cost** — uses your own free GitHub repos, no server involved
- **No data leaves your account** — all files go into your own private GitHub repo

---
## Requirements

- Obsidian **1.0.0** or later
- A **free GitHub account** — [sign up at github.com](https://github.com/join) if you don't have one
- Internet access for sync (offline edits are queued and synced when back online)

---

## Installation

Install the plugin on **every device** you want to sync, using any one of these methods.

### Option A — Community Plugins (recommended, desktop and mobile)

1. In Obsidian, open **Settings** → **Community plugins**. Turn off **Restricted Mode** if prompted.
2. Click **Browse** and search for **Git Sync**.
3. Click **Install**, then **Enable**.

### Option B — BRAT (install from the GitHub repo)

Use this to install straight from the GitHub repo instead of the Community Plugins listing.

1. Install the [BRAT plugin](https://github.com/TfTHacker/obsidian42-brat) from Community Plugins.
2. Open BRAT settings → **Add Beta Plugin**
3. Paste the repo URL: `https://github.com/livan116/github-valut-sync`
4. Click **Add Plugin** — BRAT installs it automatically.
5. Turn **Git Sync** on under **Settings** → **Community plugins**.

### Option C — Manual install from a release

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/livan116/github-valut-sync/releases/latest).
2. Create the plugin folder inside your vault:
   ```
   YourVault/.obsidian/plugins/git-obsi-sync/
   ```
3. Copy the three files into that folder.
4. Open Obsidian → **Settings** → **Community plugins**, turn off **Restricted Mode** if prompted, then turn the plugin **ON**.

---

## Getting Started — Connect GitHub

> Do this on **every device** where you want sync. Use the **same GitHub account** each time.

### Step 1 — Open Plugin Settings

Go to **Settings** → **Git Sync** (scroll down in the left sidebar under Community Plugins).

### Step 2 — Click "Connect GitHub"

You will see a screen like this:

```
┌─────────────────────────────────────────┐
│  Open this URL in your browser:         │
│  https://github.com/login/device        │
│                                         │
│           AB12-CD34                     │
│                                         │
│  Waiting for approval in browser…       │
└─────────────────────────────────────────┘
```

Your browser will open automatically. If it doesn't, copy the URL manually.

### Step 3 — Enter the Code in Your Browser

1. The GitHub page asks: **"Enter the code shown in your app"**
2. Type in the 8-character code (e.g. `AB12-CD34`)
3. Click **Continue**
4. Review what access the plugin requests: **private repos** (to create and sync your vault repo)
5. Click **Authorize**

### Step 4 — Done

Back in Obsidian you'll see:

```
Created your-github-username/obsidian-<vault-name>. Syncing…
Vault synced.
```

(On a device joining an existing repo the first line says `Joined` instead of `Created`.)

The plugin will:
- **First device**: Create a new private repo named `obsidian-<your-vault-name>` and push all your files.
- **Additional devices**: Detect the existing repo and download it. Notes already in that vault are kept and merged in.

If setup fails (for example the connection drops), the settings page shows **Retry setup** instead of pretending to be connected.

### Adding Another Device (laptop, phone, tablet)

The plugin picks the GitHub repo from the **vault name** (`obsidian-<vault-name>`, lowercased, with every run of characters other than letters and digits replaced by a single `-`). It does not link devices in any other way. So a second device must open a vault with the same name as the first one.

On the new device:

1. **Create a new vault** in Obsidian with the **same name** as the vault on your first device. An empty vault is simplest; there's no need to copy the vault folder over.
2. **Install the plugin** in that vault (see [Installation](#installation)). It's the same on every device, including mobile.
3. Open **Settings** → **Git Sync** and follow Steps 1–3 above, using the **same GitHub account**.
4. The plugin finds `obsidian-<vault-name>` on your account and downloads it into the vault. Wait for the `Vault synced.` notice.

Repeat for each additional device. Each device logs in on its own (the token in `data.json` is never synced).

To confirm two devices use the same repo, compare the `github.com/<you>/obsidian-…` line shown in **Settings → Git Sync** on each device. Names that differ only by case, spaces, or punctuation (`My Notes` / `my-notes`) map to the **same** repo; a different word maps to a different repo and starts a separate sync.

> **Already have notes on the new device?** That's fine. Notes that exist only on the device are uploaded, notes that exist only in the repo are downloaded, and identical notes are left alone. If the same note exists in both places with different content, you're asked which version to keep. The vault's settings folder (`.obsidian`) is never synced, so each device keeps its own settings, plugins and GitHub sign-in.

---
## Using the Plugin

### Automatic Sync

Once connected, the plugin runs silently in the background:

| Event | What happens |
|---|---|
| You save / edit a file | Changes are committed and pushed after 3 seconds of inactivity (adjustable) |
| You open Obsidian | Local changes are sent and the latest changes are downloaded |
| You switch away from Obsidian (e.g. on your phone) | Pending changes are pushed straight away |
| You switch back after a minute or more | Latest changes are downloaded |
| You close Obsidian | Any pending changes are flushed and pushed |
| Two devices edit different parts of a file | Both edits are merged automatically |
| Two devices edit the same lines | You choose which version to keep (see [Resolving Conflicts](#resolving-conflicts)) |
| One device deletes a file another device edited | The edited file is kept |

Syncs never overlap: if a sync is requested while another is running (for example on open, while you edit, and when you tap Sync), it waits its turn.

### Status Bar

The bottom-right corner shows the current sync state:

| Indicator | Meaning |
|---|---|
| `✓ Git Sync` | All good, fully synced |
| `↓ Syncing…` | Syncing (on open or on return) |
| `↑ Syncing…` | Syncing your changes |
| `⚠ Conflict` | Two devices edited the same lines — action needed |
| `✗ Sync Error` | Network or auth issue — the detail is shown next to it |

Click the status bar item to trigger an **immediate manual sync** at any time.

Obsidian's mobile app has no status bar, so on phones and tablets background sync errors and conflicts are shown as notices instead (each error once, until a sync succeeds again).

### Manual Sync

- Click the status bar item, **or**
- Open the Command Palette (`Ctrl/Cmd + P`) → search **"Git Sync: Sync vault now"**

---

## Resolving Conflicts

A conflict happens when the **same lines** of a note are changed on two devices before either has synced. Changes to different lines are merged automatically, and a file deleted on one device but edited on another is kept with the edit.

For attachments (images, PDFs) changed on both devices, both versions are kept: this device's under the original name and the other device's as `name (conflict YYYY-MM-DD).ext`.

When you open Obsidian or sync manually and there's a conflict, a modal appears. If it comes up during background auto-sync, you get a notice instead; run **Sync vault now** to open the modal.

```
┌──────────────────────────────────────────────────┐
│  Sync Conflict (1 / 2)                           │
│  File: notes/daily/2025-06-01.md                 │
│                                                  │
│  Changed lines:                                  │
│  Line 4:                                         │
│    - meeting at 3pm                              │
│    + meeting at 4pm                              │
│                                                  │
│  YOUR VERSION        │  REMOTE VERSION           │
│  ──────────────────  │  ─────────────────        │
│  # June 1            │  # June 1                 │
│  meeting at 3pm      │  meeting at 4pm           │
│                                                  │
│  [Keep Mine]  [Keep Theirs]  [Open in Editor]    │
└──────────────────────────────────────────────────┘
```

| Button | Action |
|---|---|
| **Keep Mine** | Use the version from this device, discard remote changes |
| **Keep Theirs** | Use the remote version, discard local changes |
| **Open in Editor** | Close modal, open the file — edit it manually, then sync again |

Until every conflicted file is resolved, nothing is pushed and auto-sync stays paused (the status bar shows `⚠ Conflict`; click it to reopen the modal — the pending conflict survives an Obsidian restart). All other incoming changes are already in your vault, and a conflicted note keeps this device's version until you choose. Once the last file is resolved, the merge is committed and pushed.

---

## Multiple Vaults

Each vault gets its **own separate repo** automatically. There's nothing extra to configure.

```
Vault: "Personal Notes"   →  github.com/you/obsidian-personal-notes
Vault: "Work"             →  github.com/you/obsidian-work
Vault: "Research"         →  github.com/you/obsidian-research
```

On each device:
1. Open the vault in Obsidian. On a new device, first create a vault with the same name as the original — see [Adding Another Device](#adding-another-device-laptop-phone-tablet).
2. Go to **Settings → Git Sync** → connect your GitHub account.
3. The plugin derives the repo name from the open vault's name and connects to that repo automatically.

---

## Settings Reference

| Setting | Default | Description |
|---|---|---|
| **Auto-sync** | On | Automatically sync on file changes |
| **Sync debounce** | 3000 ms | How long to wait after your last keystroke before syncing |
| **Excluded patterns** | None | Extra files this device should not upload |

### Never Synced

These are always left out, whatever the settings say:

| Path | Why |
|---|---|
| `.obsidian/` (your config folder) | Per-device settings, themes and plugins, and this plugin's `data.json`, which holds your GitHub token |
| `.trash/` | Obsidian's own trash |
| `.git/` | The plugin's sync data |

Hidden files and folders (names starting with `.`, such as `.DS_Store` or other plugins' data folders) aren't uploaded either, just as in earlier versions. If the repo already contains some, they're still downloaded.

If another git tool put `.obsidian` into the repo, Git Sync leaves the repo's copy exactly as it is: it never uploads your settings over it and never downloads it over your device's own. To remove it from the repo, first update **every** device to 1.0.6 or later, then delete the folder on GitHub. A device still on an older version deletes its own `.obsidian` folder, including installed plugins, when the folder disappears from the repo. If the repo ever contained `data.json`, revoke the token (see [Privacy & Security](#privacy--security)), because it stays in the repo's history.

### Excluded Patterns

To keep more files from being uploaded, open **Settings → Git Sync → Excluded patterns** and add one pattern per line. `*` matches anything, and a folder name also covers everything inside it.

Example — keep a `Private` folder and all PDFs on this device only:
```
Private
*.pdf
```

Patterns apply to the device they're set on. They stop that device uploading those files; they never delete anything another device already synced.

---
## Troubleshooting

### "Device code expired"
The 8-character code has a 15-minute expiry. Click **Connect GitHub** again to get a fresh code.

### "Access denied"
You clicked **Cancel** on the GitHub authorization page. Click **Connect GitHub** to try again.

### Sync shows `✗ Sync Error`
1. Check your internet connection.
2. Open **Settings → Git Sync** — if disconnected, click **Connect GitHub** to re-authenticate.
3. GitHub tokens occasionally expire — reconnecting issues a fresh token.

### Files not appearing on second device
1. Make sure you connected the **same GitHub account** on both devices.
2. Check the status bar on both devices — both should show `✓ Git Sync`.
3. Trigger a manual sync on the device that has the new files (`Ctrl/Cmd + P` → "Sync vault now").
4. Open **Settings → Git Sync** on both devices and compare the `github.com/<you>/obsidian-…` line. If they differ, the vault names don't match — see [Adding Another Device](#adding-another-device-laptop-phone-tablet).

### "Your local changes to the following files would be overwritten by checkout" or "Cannot read properties of null (reading 'startsWith')"
Both came from versions before **1.0.6**, when a second device's vault already had files at the same paths as the repo (often `.obsidian/…`). Update the plugin to 1.0.6 or later. The next sync repairs the damaged setup on its own; if the settings page shows **Retry setup**, click it.

### Files created on one device were deleted after syncing on another
Versions before **1.0.6** could do this when two syncs overlapped or a sync was interrupted. Update to 1.0.6 or later. Deleted files are still in your repo's history: on GitHub, open the commit that removed them and restore them from the commit before it, or run `git checkout <commit>^ -- "<file>"` in a clone.

### Mobile — "Cannot sync"
- Ensure your mobile device has an internet connection.
- The plugin uses Obsidian's built-in HTTP layer so it does not need special mobile permissions.
- If syncing fails on mobile, try disconnecting and reconnecting your GitHub account.
- "Failed to load plugin" on iOS/Android means you have a build from before the Buffer fix — update to **1.0.3** or later.
- Install from the **latest GitHub release** (`main.js`, `manifest.json`, `styles.css`). If the plugin reports an older version than the release, delete the plugin folder and reinstall.

### `.git` folder visible in vault
The `.git` folder is hidden in Obsidian by default. If you see it, go to  
**Settings → Files & Links → Excluded files** and add `.git`.
---

## FAQ

**Q: Is my data private?**  
A: Yes. The plugin creates a **private** GitHub repo. Only your GitHub account can access it.

**Q: Does the plugin developer see my notes?**  
A: No. The plugin runs entirely on your device and connects directly to your own GitHub account. There is no intermediate server.

**Q: What happens if I edit the same file on two offline devices?**  
A: When both devices come online, the plugin detects the conflict and shows you the resolution modal.

**Q: Can I use this with an existing vault that already has files?**  
A: Yes. On the **first** device the plugin pushes all your existing files to the new GitHub repo. On **additional** devices, existing notes are merged with the repo — see [Adding Another Device](#adding-another-device-laptop-phone-tablet).

**Q: Does this work with Obsidian's built-in sync?**  
A: It's designed to replace, not complement, Obsidian Sync. Using both at once is not recommended as they may conflict.

**Q: What is the storage limit?**  
A: GitHub repos have a soft limit of 1 GB per repo. A typical Obsidian vault of markdown files is well under 100 MB.

**Q: Can I view my notes on GitHub directly?**  
A: Yes — GitHub renders Markdown files beautifully. Browse your private repo at `github.com/your-github-username/obsidian-<vaultname>`.

**Q: Why does the plugin need the `repo` OAuth scope?**  
A: The `repo` scope is the minimum required to create and push to **private** repositories. Without it GitHub only allows access to public repos.

---

## Network Use & Disclosure

Git Sync makes network requests **only** to GitHub, and only to do what you ask:

| Destination | Purpose |
|---|---|
| `github.com/login/device/code` and `github.com/login/oauth/access_token` | GitHub Device Flow login (shows you a code, then waits for you to approve it) |
| `api.github.com` | Read your username, check whether the vault repo exists, and create it (private) |
| `github.com/<you>/<repo>.git` (HTTPS) | Git fetch / push of your vault's files |

No analytics, telemetry, or third-party servers are used. The plugin reads the list of files in your vault in order to sync them.

---

## Privacy & Security

- Your GitHub **access token** is stored only in Obsidian's local plugin data folder (`.obsidian/plugins/git-obsi-sync/data.json`) on each device. It never leaves your device except to communicate directly with GitHub's API.
- The plugin requests only the **`repo` scope** — the minimum required to create and access private repositories.
- To revoke access at any time: GitHub → Settings → Applications → Authorized OAuth Apps → **Revoke**.

---

## Build from Source

> Only needed if you want to modify or build the plugin yourself. To just use it, see [Installation](#installation).

### Prerequisites

| Tool | Version | Install |
|---|---|---|
| Node.js | 20.12+ | https://nodejs.org |
| npm | 9+ | Bundled with Node.js |
| Git | any | https://git-scm.com |

### Clone the Repository

```bash
git clone https://github.com/livan116/github-valut-sync.git
cd github-valut-sync
```

### Install Dependencies

```bash
npm install
```

This installs:
- `isomorphic-git` — pure-JS git engine (works on mobile, no native binaries)
- `esbuild` — fast bundler
- `typescript` — type checker
- `obsidian` — type definitions only (not bundled)

### Register a GitHub OAuth App

You need to register a free OAuth App so users can log in with their GitHub account.
This is done **once** — the `client_id` is then baked into the plugin code.

1. Go to [github.com/settings/developers](https://github.com/settings/developers)
2. Click **OAuth Apps** → **New OAuth App**
3. Fill in the form:

   | Field | Value |
   |---|---|
   | Application name | `GitHub Vault Sync` |
   | Homepage URL | `https://github.com/livan116/github-valut-sync` |
   | Authorization callback URL | `https://obsidian.md` *(placeholder — Device Flow doesn't use this)* |

4. Click **Register application**
5. Copy the **Client ID** (looks like `Ov23li...`)
6. Copy `.env.example` to `.env` and set your Client ID:
   ```
   CLIENT_ID=Ov23liYOUR_ACTUAL_ID
   ```

   The build reads `CLIENT_ID` from `.env` (or a real environment variable / CI secret, which wins) and bakes it into `main.js`. If it is missing, the build prints a warning and falls back to the original author's public Client ID — **set your own if you are distributing a fork.**

> **Do not** generate a Client Secret — Device Flow doesn't need it and secrets must never be embedded in plugin code.

### Build the Plugin

```bash
# Development build (watch mode — rebuilds on every save)
npm run dev

# Production build (minified, no source maps)
npm run build
```

Both commands output a single `main.js` file in the project root.

**Watch mode** (`npm run dev`) keeps running and rebuilds automatically as you edit source files. Leave it running while you test in Obsidian.

### Project Structure

```
github-valut-sync/
├── src/
│   ├── buffer-shim.ts            # Installs global Buffer on mobile (no Node.js there)
│   ├── main.ts                   # Plugin entry point — wires everything together
│   ├── types.ts                  # All TypeScript interfaces & types
│   ├── constants.ts              # App-wide constants (CLIENT_ID injected here at build)
│   ├── auth/
│   │   └── github-device.ts      # GitHub OAuth Device Flow (no server needed)
│   ├── github/
│   │   └── api.ts                # GitHub REST API wrapper (create repo, get user)
│   ├── sync/
│   │   ├── fs-adapter.ts         # Bridges Obsidian DataAdapter → isomorphic-git fs
│   │   ├── git-sync.ts           # Sync engine: connect / commit / three-way merge / apply / push, all under one lock
│   │   ├── paths.ts              # Which paths are never synced, and the user's exclude patterns
│   │   ├── queue.ts              # Debounces auto-sync after edits
│   │   └── conflict.ts           # Conflict diff summary helper
│   └── ui/
│       ├── settings-tab.ts       # Plugin settings page
│       ├── conflict-modal.ts     # Side-by-side conflict resolution modal
│       └── status-bar.ts         # Live sync indicator in the status bar
├── .env                          # Local secrets — git-ignored, never committed
├── .env.example                  # Template — copy to .env and fill in CLIENT_ID
├── manifest.json                 # Obsidian plugin manifest
├── styles.css                    # All plugin styling (no inline styles)
├── package.json
├── tsconfig.json
├── esbuild.config.mjs
└── main.js                       # Built output (git-ignored, generated by build)
```

### Test Your Build in Obsidian

Copy `main.js`, `manifest.json` and `styles.css` into `YourVault/.obsidian/plugins/git-obsi-sync/`, then enable the plugin under **Settings → Community plugins**.

You can symlink the project directory directly into your vault's plugins folder so the built `main.js` is picked up automatically after each build:

```bash
# Windows (run as Administrator)
mklink /D "C:\path\to\vault\.obsidian\plugins\git-obsi-sync" "C:\path\to\github-valut-sync"

# macOS / Linux
ln -s /path/to/github-valut-sync /path/to/vault/.obsidian/plugins/git-obsi-sync
```

### Build Problems

### Build fails with "Cannot find module 'obsidian'"
Run `npm install` to install devDependencies. The `obsidian` package provides types only.

### Build warns "CLIENT_ID is not set"
Copy `.env.example` to `.env` and fill in your GitHub OAuth App Client ID.

### TypeScript errors after pulling
Run `npm install` — a dependency may have been added. Then re-run `npm run build`.

---

## Architecture Notes (for Contributors)

| Concern | Solution | Why |
|---|---|---|
| Auth | GitHub OAuth Device Flow | No server or callback URL needed |
| Storage | User's own private GitHub repo | Free, private, version-controlled |
| Sync engine | isomorphic-git (pure JS) | Works on iOS/Android — no native binaries |
| File system | Custom adapter wrapping DataAdapter | Obsidian's API works on all platforms |
| HTTP | Obsidian's `requestUrl` API | Bypasses CORS, works on mobile |

**Key constraints:**
- Never use `require('fs')` — always use the `fs-adapter` so mobile works.
- Every git operation goes through a public `GitSync` method, which runs under the engine's lock, so syncs can never interleave.
- Don't use isomorphic-git's `clone`, `merge` or `checkout` for syncing. `GitSync` merges trees and applies them to the vault itself, so the config folder is never touched, a file edited during a sync isn't overwritten, and the branch only moves after the vault has been updated.
- Never rely on a Node global (`Buffer`, `process`) at runtime — mobile has none. `Buffer` is polyfilled by `src/buffer-shim.ts` (keep it the first import in `main.ts`); `process.env.CLIENT_ID` is replaced at build time by esbuild.
- Release by tagging exactly the `manifest.json` version (no `v` prefix) and adding it to `versions.json`; the release workflow rejects mismatches.
- Always use `requestUrl` from obsidian for HTTP — never `fetch` or `axios`.
- Never store the GitHub token anywhere other than `this.saveData()`.

---

## Contributing

Pull requests welcome!

```bash
# 1. Fork and clone
git clone https://github.com/livan116/github-valut-sync.git
cd github-valut-sync

# 2. Install deps
npm install

# 3. Copy .env.example to .env and set your CLIENT_ID
cp .env.example .env

# 4. Start watch mode
npm run dev

# 5. Symlink into your test vault (see Test Your Build in Obsidian above)
# 6. Make your changes — Obsidian hot-reloads the plugin automatically
# 7. Run a type check before submitting
npx tsc --noEmit
```

For bugs and feature requests, open an [issue](https://github.com/livan116/github-valut-sync/issues).

---
---

## License

