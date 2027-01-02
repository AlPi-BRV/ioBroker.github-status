<img src="../../admin/github-status.png" alt="GitHub-Status" width="96" align="right">

# ioBroker.github-status – Anleitung

[![NPM version](https://img.shields.io/npm/v/iobroker.github-status.svg)](https://www.npmjs.com/package/iobroker.github-status)
[![Number of Installations](https://iobroker.live/badges/github-status-installed.svg)](https://www.iobroker.net/#de/adapters)
[![Test and Release](https://github.com/AlPi-BRV/ioBroker.github-status/actions/workflows/test-and-release.yml/badge.svg)](https://github.com/AlPi-BRV/ioBroker.github-status/actions/workflows/test-and-release.yml)
[![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-%E2%98%95-yellow)](https://buymeacoffee.com/alpi_brv)
[![PayPal](https://img.shields.io/badge/PayPal-Spenden-00457C?logo=paypal)](https://paypal.me/AlPiBRV)

<a href="https://buymeacoffee.com/alpi_brv"><img src="../../admin/coffee.png" alt="Buy me a coffee" width="200" height="50"></a>
<a href="https://paypal.me/AlPiBRV"><img src="../../admin/paypal.png" alt="Coffee via PayPal" width="200" height="50"></a>

Zeigt den Stand deiner **GitHub-Repositories** in ioBroker – gedacht für Adapter-Entwickler und alle, die Projekte auf GitHub veröffentlichen.

![HTML-Tabelle des Adapters in der VIS](../img/vis-tabelle.png)

🇬🇧 [English README](../../README.md) · Änderungen: [Changelog](../../README.md#changelog)

## Funktionen

- **Offene Issues und Pull-Requests** je Repository, neuester Eintrag; Bots (Dependabot, ioBroker-Bot …) auf Wunsch getrennt gezählt
- **Meldung bei neuen Issues / Pull-Requests**: `summary.newActivity` wird `true` (z. B. für Telegram, Alexa oder ein Signal in der VIS), quittieren durch Setzen auf `false`
- **Releases**: neueste Version mit Datum, Anzahl Releases, **Downloads der Release-Dateien** (z. B. Firmware bei ESP-Projekten)
- **GitHub Actions**: Ergebnis des neuesten Laufs jedes Workflows auf dem Standard-Branch (`success`, `failure`, `running`)
- **ioBroker-Adapter** (Repositories mit dem Namen `ioBroker.<name>`, automatisch erkannt):
  Version und Downloads auf **npm**, **aktive Installationen** und die Version im **Stable-Repository**
- **Zusammenfassung** über alle Repositories und fertige **HTML-Tabelle für die VIS**
- Neue Repositories erscheinen automatisch, gelöschte verschwinden (Datenpunkte mit eigenen Einstellungen wie History bleiben erhalten)
- Nur lesend – der Adapter ändert nichts auf GitHub

## Konfiguration

| Einstellung | Bedeutung |
|---|---|
| GitHub-Benutzer oder Organisation | z. B. `ioBroker` oder der eigene Benutzername |
| Persönlicher Zugriffstoken | optional. Ohne Token: nur öffentliche Repositories und 60 Anfragen pro Stunde. Mit Token: 5000 Anfragen pro Stunde und private Repositories. Ein **fine-grained Token mit Nur-Lese-Rechten** (Metadata, Issues, Pull requests, Actions, Contents) reicht |
| Abfrage-Intervall | in Minuten, mindestens 5 (ohne Token mindestens 15, bei vielen Repositories automatisch länger) |
| Bots nicht mitzählen | Issues/PRs von Bots stehen getrennt in `botItems` und lösen keine „neue Aktivität“ aus |
| Statistik für ioBroker-Adapter | npm- und ioBroker-Statistik, Aktualisierung alle 6 Stunden |
| Welche Repositories | alle (Forks, archivierte und private wählbar) oder nur die in der Tabelle eingeschalteten |
| Tabelle | optional: Reihenfolge der Repositories in den Tabellen (Pfeile ↑↓), einzelne Repositories aus-/einschalten, ioBroker-Adapternamen festlegen (leer = automatisch, `-` = keiner). Der Knopf „Repositories in die Tabelle laden“ füllt sie |

### GitHub-Token anlegen (nötig für private Repositories)

Ohne Token sieht der Adapter nur öffentliche Repositories. Für private einen **fine-grained Token** anlegen
(GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → *Generate new token*):

1. **Resource owner**: der eigene Benutzer (oder die Organisation)
2. **Repository access**: **All repositories** (oder *Only select repositories* inklusive der privaten)
3. **Permissions** → **+ Add permissions** → *Repositories* – diese vier wählen, jeweils **Read-only**:
   **Actions**, **Contents**, **Issues**, **Pull requests** (*Metadata* kommt automatisch dazu)
4. Token erzeugen, kopieren und in der Adapter-Konfiguration eintragen

> [!IMPORTANT]
> „All repositories“ allein reicht **nicht**. Solange der Token keine Rechte hat („Repositories 0“),
> zeigt GitHub ihm kein privates Repository. Die Rechte lassen sich später per *Edit* ergänzen – der Token bleibt derselbe.

> [!NOTE]
> **Organisationen** können die Laufzeit von Token begrenzen, üblich sind **366 Tage**. Ein Token mit längerer Laufzeit (oder ohne Ablauf)
> wird mit `HTTP 403 … forbids access via a fine-grained personal access tokens` abgelehnt. Dann auf GitHub die Laufzeit verkürzen oder einen neuen Token anlegen.

Nach dem Speichern steht im Log z. B. `Token of "user": 6 repositories visible, 1 of them private`.
Sieht der Token kein privates Repository, steht im Log, welche Einstellung fehlt.

### Anfragen

Je Repository und Abfrage sind 3 Anfragen nötig (Issues/PRs, Releases, Workflow-Läufe), dazu eine für die Liste der Repositories.
Unveränderte Antworten erkennt der Adapter am ETag – mit Token zählen sie nicht gegen das Limit.
Die verbleibenden Anfragen stehen in `info.rateLimit`. Ist das Limit erreicht, wartet der Adapter bis zum Zurücksetzen
und lädt dann die fehlenden Repositories; bis dahin zeigen die Tabellen deren letzte bekannte Werte.

Ohne Token erlaubt GitHub 60 Anfragen pro Stunde. Der Adapter verlängert das Intervall bei Bedarf automatisch, z. B. auf 60 Minuten bei 14 Repositories
(rund 45 Anfragen pro Abfrage). Das Limit gilt je Internetanschluss, andere Skripte ohne Token zählen also mit.
Ab etwa 10 Repositories ist ein Token zu empfehlen.

## Datenpunkte

`github-status.0.repos.<Repository>` (Punkte im Namen werden zu `_`, z. B. `ioBroker_violet`):

| Datenpunkt | Inhalt |
|---|---|
| `issues`, `pulls` | offene Issues / Pull-Requests |
| `botItems` | offene Issues/PRs von Bots |
| `newestItem` | neuester offener Eintrag, z. B. `Issue #12 Absturz beim Start` |
| `stars`, `forks`, `lastPush`, `private`, `archived`, `description`, `url` | Daten des Repositories |
| `release.version`, `release.date`, `release.url`, `release.count` | neuestes Release (Vorabversionen nur, wenn es kein anderes gibt) |
| `release.downloads`, `release.downloadsLatest` | Downloads der Dateien aller Releases / des neuesten Releases |
| `ci.status`, `ci.failed`, `ci.date`, `ci.url` | GitHub Actions: Gesamtstatus, fehlgeschlagene Workflows, Link |
| `adapter.name`, `adapter.npm`, `adapter.npmWeek`, `adapter.npmMonth` | ioBroker-Adapter: Version und Downloads auf npm |
| `adapter.installed`, `adapter.stable`, `adapter.latest` | aktive Installationen, Version im Stable- / Latest-Repository |
| `json` | alle Werte des Repositories als JSON |

`github-status.0.summary`:

| Datenpunkt | Inhalt |
|---|---|
| `repos`, `issues`, `pulls`, `stars`, `downloads`, `installed`, `npmWeek` | Summen über alle Repositories |
| `ciFailed` | Anzahl Repositories mit fehlgeschlagenen Workflows |
| `newActivity` | `true` bei neuen Issues/PRs – zum Quittieren auf `false` setzen |
| `newActivityText` | die neuen Einträge (einer pro Zeile) |
| `json` | Tabelle aller Repositories (für JSON-Tabellen-Widgets); mit der Option in der Konfiguration zusätzlich `downloadsLatest` (Downloads des neuesten Releases) bei Repositories ohne Installationszahl. Fehlende Werte erscheinen als `–` |
| `html` | fertige Tabelle für die VIS; bei Repositories ohne Installationszahl stehen in der Spalte „Installationen“ die Downloads des neuesten Releases (⬇) |

`info.lastUpdate` ist der Zeitpunkt der letzten erfolgreichen Abfrage, `info.nextUpdate` der Zeitpunkt der nächsten.
`info.interval` ist das tatsächlich verwendete Intervall in Minuten – ohne Token kann es länger sein als eingestellt (siehe [Anfragen](#anfragen)).

`info.refresh` (Knopf) aktualisiert sofort, `info.lastError` zeigt den letzten Fehler.

## VIS

Am schnellsten: Widget **„basic – String (unescaped)“** mit der Objekt-ID `github-status.0.summary.html`.
Die Tabelle hat keinen eigenen Hintergrund und übernimmt die Schriftfarbe des Widgets – passt also zu hellen und dunklen Views.
Issues erscheinen orange, Pull-Requests blau, fehlgeschlagene Workflows rot; eine Stable-Version, die älter ist als die Version auf npm, ist orange.

Einzelwerte (z. B. `repos.ioBroker_violet.issues`) gehen mit jedem Zahlen-Widget,
`summary.newActivity` z. B. für ein Signalbild oder ein Benachrichtigungsskript.

## Installation

Den Adapter im ioBroker-Admin unter **Adapter** installieren.
