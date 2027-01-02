# ioBroker.github-status – Arbeitsstand (Übergabe für neue Gespräche)

Stand: 2027-01-02, Version 0.1.10 auf dev (info.interval und info.nextUpdate, Issue #2), Test durch Alex steht aus; Version 0.1.9 auf main und npm (Korrekturen aus der Vorprüfung mit dem Review-Skill: Datenpunkte mit common.custom bleiben erhalten, sauberes Stoppen, Grenzen für Intervall/Timeout, geänderte Namen bleiben erhalten, common.docs; davor 0.1.8: Rolle switch für summary.newActivity); von Alex getestet, läuft mit Token inkl. privater Repos
Repository: https://github.com/AlPi-BRV/ioBroker.github-status
Autor: Alexander Pietz <alex@1-5worlds.de>
Forum (Tester, seit 2026-12-04): https://forum.iobroker.net/topic/86015/test-adapter-github-status-0.1.x-status-github-repository

## Arbeitsweise (wie bei ioBroker.violet)
- Entwicklung auf `dev`; nach `main` erst nach Alex' Test-OK
- Veröffentlichung: Alex legt auf GitHub ein Release an (Tag vX.Y.Z auf main) → Workflow test-and-release veröffentlicht per Trusted Publishing auf npm (auf npmjs.com für dieses Repo einrichten)
- Konfiguration wird erzeugt: `python3 tools/i18n_admin.py` (jsonConfig + 11 Sprachen)
- Versionswechsel: io-package.json (version + news in 11 Sprachen), package.json, README-Changelog
- package-lock.json ist aus ioBroker.violet übernommen (gleiche Abhängigkeiten); bei Bedarf mit `npm install` neu erzeugen

## npm (neues Paket – Ablauf 2026-12-04)
- Trusted Publishing geht erst, wenn das Paket auf npm existiert → erste Version von Hand:
  auf dem Pi (Remote Desktop, kein Passkey dort): `git clone …`, `npm login --auth-type=web`, `npm publish`;
  den angezeigten Link im Browser auf Alex' PC öffnen und mit Passkey bestätigen. Fehlversuche beim Login können zu einer 72-h-Sperre führen
- 0.1.0 so veröffentlicht (davor Platzhalter 0.0.0-stage); bluefox ist Maintainer (Einladung angenommen)
- Trusted Publisher (npm → Settings): GitHub Actions, AlPi-BRV / ioBroker.github-status / test-and-release.yml, Environment leer, „Allow npm publish“ an.
  Angelegt 2026-12-04 und mit Release v0.1.1 bestätigt (neue Konfigurationen müssen innerhalb von 2 Tagen einmal veröffentlichen, sonst verfallen sie → beim nächsten neuen Paket erst kurz vor dem Release anlegen)
- Ab jetzt wie bei violet: Version auf main → Alex legt Release vX.Y.Z an → Workflow veröffentlicht
- Der GitHub-Lauf „Test and Release“ für v0.1.0 ist gescheitert (ENEEDAUTH, kein Trusted Publisher) – egal, 0.1.0 ist von Hand veröffentlicht

## Tests auf GitHub
- Seit 2026-12-22 nur noch Ubuntu und Windows: macOS-Runner waren oft nicht verfügbar, die Jobs wurden nach 15 min abgebrochen und `deploy` übersprungen (v0.1.6). Der Repochecker verlangt nur ubuntu und windows
- Der Workflow „Repository checker“ ist immer grün (`|| true`) – Ergebnis nur im Log

## Grundsätze
- Nur lesend – der Adapter ändert nichts auf GitHub
- Keine zusätzlichen Abhängigkeiten: HTTP über das eingebaute `fetch` (Node.js >= 22)

## Aufbau
- main.js – Ablauf: Repo-Liste → je Repo Issues/PRs, Releases, Workflow-Läufe (parallel) → Adapter-Statistik (6 h Cache) → Datenpunkte, Zusammenfassung, HTML; Knopf „Repositories laden“ (onMessage loadRepos); entfernt Datenpunkte nicht mehr beobachteter Repos
- lib/http.js – fetch mit Timeout und ETag-Cache (304), RateLimitError
- lib/limits.js (ab 0.1.7) – Mindestintervall ohne Token nach Anzahl der Repos, Hinweise bei abgelehntem Token (tokenHint)
- Rate-Limit (ab 0.1.7): poll() schreibt die Tabellen trotzdem, fehlende Repos aus `repos.<id>.json`; `pending` = Repos, die der nächste Lauf direkt nach dem Reset allein nachlädt
- lib/github.js – GitHub-REST-API (Repos, Issues+PRs aus einem Endpunkt, Releases, Actions); combineRuns: neuester Lauf je Workflow, skipped/cancelled zählen nicht
- lib/stats.js – npm (registry + downloads-API), ioBroker-Installationen: zuerst aus system.repositories (Feld `stat`), sonst aus dem Badge von iobroker.live
- lib/repolists.js (ab 0.1.5) – Stable-Version, Latest-Eintrag und offene PRs direkt aus ioBroker/ioBroker.repositories auf GitHub
  (raw: sources-dist-stable.json mit Version, sources-dist.json ohne Version; PR-Liste über die API, mit Token alle 10 min, ohne 30 min; Listen alle 10 min mit ETag).
  Grund: system.repositories bzw. download.iobroker.net werden nur alle paar Tage aktualisiert, und bei aktivem Latest-Repo zeigte 0.1.4 die Latest-Version als „Stable“ (violet 0.8.0, pvnode 0.2.5, obwohl nicht im Stable)
  PR-Ziel aus dem Titel: „… to STABLE“ / „Update x to 1.2.3“ → stable, „Add x to LATEST“ → latest
- lib/datapoints.js – Datenpunktdefinitionen mit Namen in 11 Sprachen
- lib/render.js – summary.json und summary.html (VIS: Widget „basic – String (unescaped)“)
- test/poll.js – Ablauf von main.js mit nachgebildetem Adapter (Limit, Fortsetzung, Fehler)
- test/unit.js – Tests mit simulierten API-Antworten (ohne Netz)

## Offen / zu prüfen
- Ob `system.repositories` wirklich das Feld `stat` liefert – sonst greifen die Badges
- Token für private Repos: fine-grained, All repositories UND Rechte Actions/Contents/Issues/Pull requests (read-only) – ohne Rechte bleiben private Repos unsichtbar (in README und Konfiguration beschrieben)
- Aufnahme ins ioBroker-Repository (latest) beantragt am 2026-12-29: https://github.com/ioBroker/ioBroker.repositories/pull/7628 – Review steht aus; Objekt-Export (0.1.8) ist im PR, private Repos vor jedem Hochladen entfernen
