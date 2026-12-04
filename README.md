# SimEFB – Electronic Flight Bag für den Flugsimulator

Eigenständige Windows-App (Electron) für Microsoft Flight Simulator 2020/2024. Private Nutzung.

## Inhalt

**Klassische EFB-Funktionen**
- **Übersicht**: aktueller Flug, METAR für Abflug/Ziel/Ausweich, Schnellzugriff
- **OFP (SimBrief)**: neuester Flugplan per Pilot-ID oder Username; Übersicht (Flug, Zeiten, Fuel, Gewichte, Route), Navlog, vollständiger OFP-Text, PDF-Link, Übergabe an den VATSIM-Flugplan (wenn der OFP einen Prefile-Link enthält)
- **METAR / TAF**: Realwetter von aviationweather.gov mit einfacher Auswertung (Wind, Sicht, Ceiling, QNH, Flugkategorie)
- **Rechner**: Einheiten (kg/lb/Liter/Gallonen, hPa/inHg, °C/°F, ft/m, NM/km, kt), Wind-Komponenten, Sinkflugplanung (TOD, V/S), Druck- und Dichtehöhe, Kältekorrektur (Faustformel), TAS/Mach (Näherung), Endurance
- **Checklisten**: A320-Normal-Checkliste (generisch), abhakbar per Klick oder Leertaste, eigene Checklisten als JSON
- **Uhren & Zeiten**: UTC, Stoppuhr, Countdown mit Signalton, Blockzeiten (OUT/OFF/ON/IN) mit Plan-Vergleich
- **VATSIM Live**: eigener Flug (online/prefiled), Lotsen und ATIS an Abflug/Ziel/Ausweich, automatische Aktualisierung alle 30 s

**Eingebettete Seiten** (eigene Navigation, Zoom, „im Browser öffnen“, Logins bleiben gespeichert)

| Panel | Adresse (Standard) | Art der Einbindung |
|---|---|---|
| Fenix EFB | `http://localhost:8083` | Web-EFB des Fenix A320, läuft nur, wenn der Fenix im Sim geladen ist |
| GSX | (leer) | GSX Pro hat **kein offizielles Web-Panel**. Möglich über das Community-Tool *FlightSimServer* (Browser-Oberfläche im LAN); dessen Adresse eintragen |
| VDGS | `https://vdgs.nool.ee/` | Das Nool-VDGS ist ein Sim-Modul für Andocksysteme (inkl. vACDM-Zeiten auf VATSIM). Es gibt keine Piloten-Webansicht; eingebettet ist die Projektseite (unterstützte Flughäfen) |
| ELEVATEX | `https://elevatex.app/` | Webseite des Flight-Trackers |
| VATSIM Radar | `https://vatsim-radar.com/` | Webseite |
| VATSIM Flugplan | `https://my.vatsim.net/pilots/flightplan` | Flugplanaufgabe über myVATSIM |
| VATSIM | `https://vatsim.net/` | Homepage |
| MSFS Flight Planner | `https://planner.flightsimulator.com/` | Offizieller Planner von MSFS 2024 mit Karten/Charts; Login mit dem Xbox- bzw. PlayStation-Konto, das mit MSFS 2024 verknüpft ist |
| SimBrief Dispatch | `https://dispatch.simbrief.com/` | Flüge planen |

Alle Panels lassen sich unter **Einstellungen → Eingebettete Seiten** umbenennen, umgruppieren, deaktivieren, ändern oder ergänzen.

**Themes**: Lufthansa und Condor, umschaltbar oben rechts. Farben und Typografie sind angenähert; es sind **keine Original-Logos oder Bilddateien** enthalten.

## Installation und Start (Windows)

1. **Node.js LTS** installieren: <https://nodejs.org> (Standardoptionen genügen).
2. ZIP entpacken, z. B. nach `C:\SimEFB`.
3. **`start.bat`** doppelklicken. Beim ersten Start werden die Abhängigkeiten installiert (Internet nötig, ca. 1–2 Minuten), danach startet die App.

### Als Windows-Programm bauen (.exe)

**`build.bat`** doppelklicken (oder `npm run dist` in der Eingabeaufforderung im Projektordner). Ergebnis im Ordner `dist`:
- `SimEFB Setup 0.1.0.exe` – Installer mit Startmenü- und Desktop-Verknüpfung
- `SimEFB-0.1.0-portable.exe` – läuft ohne Installation

Hinweis: Die EXE ist nicht signiert. Windows SmartScreen zeigt beim ersten Start eine Warnung; über „Weitere Informationen → Trotzdem ausführen“ starten. Ein eigenes Programmsymbol kann als `build/icon.ico` (256×256) abgelegt werden.

## Erste Einrichtung

Unter **Einstellungen**:
- **SimBrief Pilot-ID** (SimBrief → Account Settings) oder Username
- **VATSIM CID**; Callsign optional (sonst aus dem OFP)
- Fenix auf einem anderen PC: statt `localhost` die IPv4-Adresse des Sim-PCs eintragen (`ipconfig`), z. B. `http://192.168.0.20:8083`

Tastenkürzel: `F11` Vollbild, `F12` Entwicklerwerkzeuge. Die Stecknadel oben rechts hält das Fenster im Vordergrund.

## Eigene Hintergründe, Logos und Themes

Beim ersten Start legt die App den Ordner **`Dokumente\SimEFB`** an (Einstellungen → „Theme-Ordner öffnen“).

```
Dokumente\SimEFB\
  themes\
    lufthansa\background.jpg   eigenes Hintergrundbild (jpg, png, webp)
    lufthansa\logo.png         eigenes Logo oben links (png, svg, webp)
    condor\background.jpg
    condor\logo.png
    meine-airline\theme.json   neues Theme (siehe unten)
  checklists\
    *.json                     eigene Checklisten
```

Danach in den Einstellungen auf **„Themes neu laden“** klicken.

**Neues Theme**: Ordner `Dokumente\SimEFB\themes\<id>\` anlegen und `themes\_beispiel\theme.json` aus dem Programmordner hineinkopieren. Mit `"extends": "lufthansa"` (oder `condor`) werden alle Werte übernommen und nur die angegebenen Farben überschrieben. Optional `theme.css` im selben Ordner für weitergehende Anpassungen. Die verfügbaren Variablen stehen in `themes/lufthansa/theme.json`.

Eingebaute Themes liegen in `themes/<id>/theme.json` und `theme.css` und können dort direkt erweitert werden.

## Eigene Checklisten

JSON-Datei in `Dokumente\SimEFB\checklists\` ablegen (Vorlage: `data/checklists/vorlage.json`):

```json
{
  "name": "Mein Flugzeug – Normal",
  "sections": [
    { "title": "BEFORE START", "items": [ { "c": "PARKING BRAKE", "r": "SET" } ] }
  ]
}
```

## Datenquellen

- SimBrief: `https://www.simbrief.com/api/xml.fetcher.php?userid=…|username=…&json=1` (Navigraph Developer Docs)
- Wetter: `https://aviationweather.gov/api/data/metar|taf?ids=…&format=raw` (NOAA Aviation Weather Center)
- VATSIM: `https://status.vatsim.net/status.json` → VATSIM Data Feed v3

Die Abrufe laufen im Hauptprozess der App; es werden keine Zugangsdaten gespeichert außer den Logins der eingebetteten Webseiten (lokal, löschbar über „Web-Logins löschen“).

## Bekannte Grenzen

- Wetter ist Realwetter; das Simulatorwetter kann abweichen.
- Startleistung und Landestrecke werden bewusst nicht berechnet (dafür das Fenix-EFB bzw. die Tools des jeweiligen Flugzeugs nutzen).
- ATC-Anzeige erfasst Positionen, die mit dem ICAO-Code des Platzes beginnen (z. B. `EDDF_TWR`); Center-Positionen werden nicht angezeigt.
- Ob eine eingebettete Seite funktioniert, hängt vom jeweiligen Anbieter ab (Login, Änderungen an der Seite).

## Projektstruktur

```
src/main/        Hauptprozess: Fenster, Datenabrufe, Einstellungen, Themes
src/renderer/    Oberfläche (HTML/CSS/JavaScript-Module)
themes/          eingebaute Themes (lufthansa, condor, _beispiel)
data/checklists  eingebaute Checklisten
```

Markenhinweis: „Lufthansa“ und „Condor“ sind Marken der jeweiligen Unternehmen. Dieses Projekt steht in keiner Verbindung zu ihnen und ist nur für die private Nutzung gedacht.
