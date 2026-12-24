# Session Mate

Save your open Firefox tabs and bring them back whenever you need them. Works offline. Sends no data.

**Contents:** [What it does](#what-it-does) · [Privacy](#privacy) · [Get it](#get-it) · [How to use](#how-to-use) · [For developers](#for-developers)

## What it does

### Save your tabs

Save every window, or only the current one, under a name you choose. Saved sessions stay until you delete them.

### Recover tabs you lost

Session Mate saves automatically when your tabs change. You can also save every few minutes. After Firefox closes, restarts or crashes, your last tabs are listed under **Automatic**.

### Bring tabs back without slowing down

Restore a whole session, one window or a single tab. Restored tabs load when you select them, except pinned tabs.

### Find any tab

Search the titles and addresses in every session at once.

### Take your tabs elsewhere

Export a session as a spreadsheet (CSV), a web page (HTML) or plain text (TXT).

### See how many tabs are open

The number of open tabs shows on the toolbar icon. You can turn it off.

### Light and dark

The app matches your system, or stays light or dark.

## Privacy

- Your sessions stay in Firefox on your computer.
- No accounts, no tracking, no adverts.
- The app itself never connects to the internet. Websites load only when you open or restore their tabs.
- Site icons come from Firefox. They are never downloaded.
- Private windows are never saved or counted.
- Firefox asks you to allow access to your tabs. The app needs this to read tab titles and addresses.

## Get it

Session Mate needs Firefox 140 or later on Windows, macOS or Linux.

1. Open the [Releases page](https://github.com/TariqMK/Session-Mate/releases).
2. Select the file that ends in `-firefox.xpi`.
3. Select **Add** when Firefox asks.

> [!NOTE]
> A file that ends in `-unsigned.zip` is for testing. Firefox removes it when it closes.

### Removing it

> [!WARNING]
> Removing Session Mate also deletes all its sessions. To keep them, select **Settings**, then **Back up all sessions** first.

1. Open the Firefox menu and select **Extensions and themes**.
2. Select **Remove** next to Session Mate.

## How to use

### Save a session

1. Select the Session Mate icon.
2. Type a name, or leave it empty to use the date and time.
3. Select **Save all windows** or **Save this window**.

### Restore a session

1. Select the Session Mate icon.
2. Select **Restore** next to a recent session, or select **Open all sessions** to see them all.

Sessions open in new windows. Your current tabs stay open. Firefox does not let extensions open some addresses, such as `about:config` and files on your computer. Session Mate skips them and tells you how many.

Container tabs open as normal tabs. Tab groups are not restored.

### Keep an automatic save

1. Select **Open all sessions**.
2. Select the session under **Automatic**.
3. Select **Keep** and type a name.

### Export a session

1. Select **Open all sessions**.
2. Select a session, or **Open now** for the tabs open at the moment.
3. Select **Export** and choose a format.

### Change automatic saves

Select **Open all sessions**, then **Settings**.

- **Save when tabs change** saves about 2 seconds after a change. A new entry starts every 5 minutes, or when you close a window or several tabs.
- **Save every** adds a save at the interval you choose, from 1 to 1440 minutes, if your tabs have changed.
- **Keep the previous session** lists your last tabs the next time Firefox starts.
- **Keep the newest** sets how many automatic saves are kept. The 5 newest previous sessions are kept as well.

### Move sessions to another computer

1. Select **Settings**, then **Back up all sessions**.
2. On the other computer, select **Settings**, then **Import backup**.
3. Select the backup file.

## For developers

Building the app yourself or changing it? Everything you need is below.

<details>
<summary><strong>Run from source</strong></summary>

1. Install Node.js 24 and Firefox 140 or later.
2. Run `npm install`.
3. Run `npm start`. Firefox opens with the extension loaded.

The extension itself has no dependencies and no build step. You can also open `about:debugging#/runtime/this-firefox`, select **Load Temporary Add-on** and choose `extension/manifest.json`.

</details>

<details>
<summary><strong>Run the tests</strong></summary>

1. Run `npm test` for the unit tests.
2. Run `npm run lint` for Mozilla's extension checks. The warning about Firefox for Android is expected, because the app is for desktop only.

</details>

<details>
<summary><strong>Creating a Release</strong></summary>

1. On GitHub, open **Actions**, then **Release**, and select **Run workflow**.
2. Select the branch, **draft** or **public**, and **patch**, **minor** or **major**.

The workflow finds the highest existing version, drafts included, and raises the part you chose. It never commits to a branch.

A branch other than `main` makes a test build, such as `v1.5.0-new-sync.1`. A public test build is marked **Pre-release** and is never offered as the latest version.

**Signing.** Firefox only installs extensions that Mozilla has signed. Do this once:

1. Sign in at <https://addons.mozilla.org/developers/addon/api/key/> and create credentials.
2. In the repository settings, add the secrets `AMO_JWT_ISSUER` and `AMO_JWT_SECRET`.

Without them, the release holds an unsigned file for testing only. With them, every run sends the extension to Mozilla for signing, drafts included. Mozilla accepts each version once, so do not delete a signed draft and reuse its version.

</details>
