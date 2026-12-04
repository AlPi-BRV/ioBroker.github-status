# ioBroker.github-status – Arbeitsstand (Übergabe für neue Gespräche)

Stand: 2026-12-04, Version 0.1.0 (erste Version, noch nicht von Alex getestet, noch nicht auf npm)
Repository: https://github.com/AlPi-BRV/ioBroker.github-status
Autor: Alexander Pietz <alex@1-5worlds.de>

## Arbeitsweise (wie bei ioBroker.violet)
- Entwicklung auf `dev`; nach `main` erst nach Alex' Test-OK
- Veröffentlichung: Alex legt auf GitHub ein Release an (Tag vX.Y.Z auf main) → Workflow test-and-release veröffentlicht per Trusted Publishing auf npm (auf npmjs.com für dieses Repo einrichten)
- Konfiguration wird erzeugt: `python3 tools/i18n_admin.py` (jsonConfig + 11 Sprachen)
- Versionswechsel: io-package.json (version + news in 11 Sprachen), package.json, README-Changelog
- package-lock.json ist aus ioBroker.violet übernommen (gleiche Abhängigkeiten); bei Bedarf mit `npm install` neu erzeugen

## Grundsätze
- Nur lesend – der Adapter ändert nichts auf GitHub
- Keine zusätzlichen Abhängigkeiten: HTTP über das eingebaute `fetch` (Node.js >= 22)

## Aufbau
- main.js – Ablauf: Repo-Liste → je Repo Issues/PRs, Releases, Workflow-Läufe (parallel) → Adapter-Statistik (6 h Cache) → Datenpunkte, Zusammenfassung, HTML; Knopf „Repositories laden“ (onMessage loadRepos); entfernt Datenpunkte nicht mehr beobachteter Repos
- lib/http.js – fetch mit Timeout und ETag-Cache (304), RateLimitError
- lib/github.js – GitHub-REST-API (Repos, Issues+PRs aus einem Endpunkt, Releases, Actions); combineRuns: neuester Lauf je Workflow, skipped/cancelled zählen nicht
- lib/stats.js – npm (registry + downloads-API), ioBroker-Installationen/Stable-Version: zuerst aus system.repositories (Feld `stat`), sonst aus den Badges von iobroker.live
- lib/datapoints.js – Datenpunktdefinitionen mit Namen in 11 Sprachen
- lib/render.js – summary.json und summary.html (VIS: Widget „basic – String (unescaped)“)
- test/unit.js – Tests mit simulierten API-Antworten (ohne Netz)

## Offen / zu prüfen
- Ob `system.repositories` wirklich das Feld `stat` liefert – sonst greifen die Badges
- Test auf Alex' ioBroker (Raspberry Pi), mit und ohne Token
