<img src="admin/github-status.png" alt="GitHub status" width="96" align="right">

# ioBroker.github-status

[![NPM version](https://img.shields.io/npm/v/iobroker.github-status.svg)](https://www.npmjs.com/package/iobroker.github-status)
[![Downloads](https://img.shields.io/npm/dm/iobroker.github-status.svg)](https://www.npmjs.com/package/iobroker.github-status)
[![Number of Installations](https://iobroker.live/badges/github-status-installed.svg)](https://www.iobroker.net/#en/adapters)
[![Test and Release](https://github.com/AlPi-BRV/ioBroker.github-status/actions/workflows/test-and-release.yml/badge.svg)](https://github.com/AlPi-BRV/ioBroker.github-status/actions/workflows/test-and-release.yml)
[![License](https://img.shields.io/github/license/AlPi-BRV/ioBroker.github-status)](LICENSE)
[![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-%E2%98%95-yellow)](https://buymeacoffee.com/alpi_brv)
[![PayPal](https://img.shields.io/badge/PayPal-Donate-00457C?logo=paypal)](https://paypal.me/AlPiBRV)

<a href="https://buymeacoffee.com/alpi_brv"><img src="admin/coffee.png" alt="Buy me a coffee" width="200" height="50"></a>
<a href="https://paypal.me/AlPiBRV"><img src="admin/paypal.png" alt="Coffee via PayPal" width="200" height="50"></a>

Shows the state of your repositories on **[GitHub](https://github.com)** in ioBroker – made for adapter developers and everybody who publishes projects on GitHub.

![HTML table of the adapter in VIS](docs/img/vis-table.png)

🇩🇪 **[Deutsche Anleitung](docs/de/README.md)**

## Features

- **Open issues and pull requests** per repository, newest entry, bots (Dependabot, ioBroker-Bot …) optionally counted separately
- **Notification on new issues / pull requests**: `summary.newActivity` becomes `true` (e.g. for Telegram, Alexa or a VIS signal), confirm by setting it to `false`
- **Releases**: newest version and date, number of releases, **downloads of the release files** (e.g. firmware for ESP projects)
- **GitHub Actions**: state of the newest run of every workflow on the default branch (`success`, `failure`, `running`)
- **ioBroker adapters** (repositories named `ioBroker.<name>`, detected automatically):
  version and downloads on **npm**, **active installations**, the version in the **stable repository** and whether the adapter is in the **latest repository** –
  read directly from [ioBroker.repositories](https://github.com/ioBroker/ioBroker.repositories) on GitHub, so a merged pull request shows up within minutes –
  and **open pull requests** there (e.g. a pending request for stable)
- **Summary** over all repositories and a ready-made **HTML table for VIS**
- New repositories appear automatically, deleted ones disappear (data points with custom settings such as history are kept)
- Only reads – the adapter never changes anything on GitHub

## Configuration

| Setting | Description |
|---|---|
| GitHub user or organisation | e.g. `ioBroker` or your own user name |
| Personal access token | optional. Without token: only public repositories and 60 requests per hour. With token: 5000 requests per hour and private repositories. A **fine-grained token with read-only rights** (Metadata, Issues, Pull requests, Actions, Contents) is enough |
| Update interval | in minutes, at least 5 (without token at least 15, automatically longer with many repositories) |
| Do not count bots | issues/PRs of bots are counted separately in `botItems` and do not trigger "new activity" |
| Statistics for ioBroker adapters | npm and ioBroker statistics, updated every 6 hours |
| Which repositories | all (forks, archived and private ones selectable) or only the ones switched on in the table |
| Table | optional: order of the repositories in the tables (arrows ↑↓), switch single repositories on/off, set the ioBroker adapter name (empty = automatic, `-` = none). The button "Load repositories into the table" fills it |

### Creating the GitHub token (needed for private repositories)

Without token the adapter sees only public repositories. For private ones create a **fine-grained token**
(GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → *Generate new token*):

1. **Resource owner**: your user (or the organisation)
2. **Repository access**: **All repositories** (or *Only select repositories* including the private ones)
3. **Permissions** → **+ Add permissions** → *Repositories* – choose these four, each **Read-only**:
   **Actions**, **Contents**, **Issues**, **Pull requests** (*Metadata* is added automatically)
4. Generate the token, copy it and enter it in the adapter configuration

> [!IMPORTANT]
> "All repositories" alone is **not** enough. As long as the token has no permissions ("Repositories 0"),
> GitHub does not show it any private repository. The permissions can be added later with *Edit* – the token stays the same.

> [!NOTE]
> **Organisations** can limit the lifetime of tokens, usually to **366 days**. A token that is valid longer (or without expiration)
> is rejected with `HTTP 403 … forbids access via a fine-grained personal access tokens`. Shorten the lifetime on GitHub or create a new token.

After saving, the log shows e.g. `Token of "user": 6 repositories visible, 1 of them private`.
If the token sees no private repository, the log says which setting is missing.

### Requests

Per repository and update 3 requests are needed (issues/PRs, releases, workflow runs), plus one for the list of repositories.
Unchanged answers are recognised by their ETag – with a token they do not count against the limit.
The remaining requests are shown in `info.rateLimit`. When the limit is reached the adapter waits for the reset
and then loads the missing repositories; until then the tables show their last known values.

Without token GitHub allows 60 requests per hour. The adapter extends the interval automatically if needed, e.g. to 60 minutes with 14 repositories
(about 45 requests per update). The limit applies per internet connection, so other scripts that ask GitHub without token count as well.
With more than about 10 repositories a token is recommended.

## Data points

`github-status.0.repos.<repository>` (dots in the name become `_`, e.g. `ioBroker_violet`):

| Data point | Content |
|---|---|
| `issues`, `pulls` | open issues / pull requests |
| `botItems` | open issues/PRs created by bots |
| `newestItem` | newest open issue or PR, e.g. `Issue #12 Crash on start` |
| `stars`, `forks`, `lastPush`, `private`, `archived`, `description`, `url` | repository data |
| `release.version`, `release.date`, `release.url`, `release.count` | newest release (pre-releases only if there is no other) |
| `release.downloads`, `release.downloadsLatest` | downloads of the files of all releases / of the newest release |
| `ci.status`, `ci.failed`, `ci.date`, `ci.url` | GitHub Actions: combined state, failed workflows, link |
| `adapter.name`, `adapter.npm`, `adapter.npmWeek`, `adapter.npmMonth` | ioBroker adapter: version and downloads on npm |
| `adapter.installed` | active installations |
| `adapter.stable`, `adapter.inStable`, `adapter.inLatest` | version in the stable repository, adapter listed in stable / latest (from ioBroker.repositories on GitHub) |
| `adapter.latest` | version in the latest repository as known to the own ioBroker (system.repositories) |
| `adapter.pr`, `adapter.prTarget`, `adapter.prUrl` | open pull request in ioBroker.repositories for this adapter, its target (`stable` / `latest`) and link |
| `json` | all values of the repository as JSON |

`github-status.0.summary`:

| Data point | Content |
|---|---|
| `repos`, `issues`, `pulls`, `stars`, `downloads`, `installed`, `npmWeek` | sums over all repositories |
| `ciFailed` | number of repositories with failed workflows |
| `newActivity` | `true` on new issues/PRs – set to `false` to confirm |
| `newActivityText` | the new entries (one per line) |
| `json` | table of all repositories (for JSON table widgets); with the option in the configuration also `downloadsLatest` (downloads of the latest release) for repositories without installation count. Missing values are shown as `–` |
| `html` | ready-made table for VIS; for repositories without installation count the column "Installations" shows the downloads of the latest release (⬇) |

Fields of each repository in `summary.json`:

| Field | Content |
|---|---|
| `repo`, `private`, `stars` | name, private repository (true/false), stars |
| `url` | link to the repository |
| `issues`, `issuesUrl` | open issues, link to the list |
| `pulls`, `pullsUrl` | open pull requests, link to the list |
| `newest`, `newestUrl` | newest open issue or pull request, e.g. `#12 Crash on start`, and link |
| `release`, `releaseDate`, `releaseUrl` | version, date (timestamp in ms) and link of the newest release |
| `downloads`, `downloadsLatest` | downloads of all releases / of the newest release (option, see above) |
| `ci`, `ciUrl` | state of GitHub Actions and link |
| `adapter`, `installed`, `npm`, `npmWeek` | ioBroker adapter: name, active installations, version and weekly downloads on npm |
| `stable`, `inLatest` | version in the stable repository, adapter listed in latest (true/false) |
| `pr`, `prUrl` | open pull request in ioBroker.repositories, e.g. `latest: #1234`, and link |

Links are empty if there is no target (e.g. no release yet).

`info.lastUpdate` is the time of the last successful update, `info.nextUpdate` the time of the next one.
`info.interval` is the interval in use in minutes – without token it can be longer than the configured one (see [Requests](#requests)).

`info.refresh` (button) updates at once, `info.lastError` shows the last error.

## VIS

The quickest way: widget **"basic – String (unescaped)"** with the object ID `github-status.0.summary.html`.
The table has no background of its own and uses the font colour of the widget, so it fits light and dark views.
Issues are shown orange, pull requests blue, failed workflows red; a stable version older than the version on npm is orange.
The column "Latest" shows ✓ if the adapter is in the latest repository; ⏳ in the columns "Stable" or "Latest" marks an open pull request in ioBroker.repositories (click opens it).

Single values (e.g. `repos.ioBroker_violet.issues`) can be used with every number widget,
`summary.newActivity` e.g. for a signal image or a notification script.

## Installation

Install the adapter in the ioBroker admin under **Adapters**.

## Trademarks

GitHub is a trademark of GitHub, Inc. This adapter is not affiliated with or endorsed by GitHub.

## Changelog

<!--
    Placeholder for the next version (at the beginning of the line):
    ### **WORK IN PROGRESS**
-->
### 0.1.10 (2027-01-02)
- New data points `info.interval` (update interval in use, in minutes) and `info.nextUpdate` (time of the next update) (#2)

### 0.1.9 (2026-12-29)
- Data points of repositories that are no longer watched are kept if they have custom settings (e.g. history, InfluxDB, SQL); the log says so
- Names of data points changed by the user are kept after a restart of the adapter
- Stopping the adapter cancels a running update cleanly; an error while writing no longer stops the updates
- Update interval and timeout are limited in the code as well, not only on the settings page
- German documentation is linked in ioBroker (`common.docs`), sections of the README in the recommended order

### 0.1.8 (2026-12-29)
- `summary.newActivity` has the role `switch` (it is writable for confirming; the role `indicator` is only for read-only data points)
- HTML table: no dash next to ⏳ if a pull request to stable or latest is open

### 0.1.7 (2026-12-22)
- Without token the interval is extended automatically so that many repositories stay within the limit of GitHub (60 requests per hour)
- Rate limit reached: the tables are written anyway (missing repositories with their last known values), the missing ones follow directly after the reset
- Clear hint if GitHub rejects the token (invalid, expired, lifetime longer than the organisation allows)
- Token for an organisation: no more wrong warning that only public repositories are visible
- Data points of a repository are no longer deleted if a single request fails

### 0.1.6 (2026-12-22)
- summary.json: new fields with links – `issuesUrl`, `pullsUrl`, `newestUrl`, `releaseUrl`, `ciUrl`, `prUrl` (the link to the repository was already there as `url`)
- README: all fields of summary.json described

### 0.1.5 (2026-12-12)
- Stable version and latest entry are read directly from ioBroker.repositories on GitHub (current within minutes) instead of the repository data of the own ioBroker, which could show the latest version as stable
- New: open pull requests in ioBroker.repositories (e.g. pending request for stable) – data points `adapter.pr`, `adapter.prTarget`, `adapter.prUrl`, marked with ⏳ in the HTML table
- New data points `adapter.inStable` and `adapter.inLatest`; HTML table with column "Latest" (✓), summary.json with fields `inLatest` and `pr`

### 0.1.4 (2026-12-04)
- HTML table: for repositories without installation count the column "Installations" shows the downloads of the latest release, marked with ⬇ (same option as for summary.json)

### 0.1.3 (2026-12-04)
- The tables (summary.json and summary.html) follow the order of the table in the configuration (arrows ↑↓); repositories that are not in the table follow alphabetically
- "Load repositories into the table" keeps the order of the table and adds new repositories at the end

### 0.1.2 (2026-12-04)
- summary.json: new field `downloadsLatest` (downloads of the latest release) for repositories without installation count, can be switched off in the configuration
- summary.json: missing values are shown as dash (–) instead of `null`

### 0.1.1 (2026-12-04)
- The log shows after the start how many repositories the token sees and how many of them are private; if it sees no private repository, the log says which setting on GitHub is missing. A token of another user gives a warning
- Guide for creating the token (fine-grained, permissions needed for private repositories) in the README and in the configuration
- Repository checker: no own wait variable, no installation from GitHub in the README

### 0.1.0 (2026-12-04)
- First version: open issues and pull requests, releases with downloads, GitHub Actions, npm downloads, adapter installations and stable version; summary as JSON and HTML table for VIS; notification on new issues/PRs

Older changes: [CHANGELOG_OLD.md](CHANGELOG_OLD.md)

## License

MIT License

Copyright (c) 2026-2027 Alexander Pietz <alex@1-5worlds.de>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
