# SimEFB – Electronic Flight Bag für den Flugsimulator

Eigenständige Windows-App (Electron) für Microsoft Flight Simulator 2020/2024. Private Nutzung.

## Inhalt

**Klassische EFB-Funktionen**
- **Übersicht**: grafische Flugkarte (Strecke, Reiseflughöhe, Blockzeit, Kraftstoff, Gewicht), Zeitleiste OUT/OFF/ON/IN, Kraftstofftabelle wie im OFP, METAR (kodiert) für Abflug/Ziel/Ausweich, Schnellzugriff
- **OFP (SimBrief)**: neuester Flugplan per Pilot-ID oder Username, als Original-OFP in einer Dokumentansicht wie im Flugzeug-EFB (Zoom unten rechts); die Leiste „Auf dieser Seite“ rechts springt zu den erkannten Abschnitten (Head OFP, Fuel Planning, Weights, Times, Routing, Flight Log, Wind, Weather, NOTAM, ATC Flight Plan …); PDF-Link, Filen auf VATSIM
- **METAR / TAF**: standardmäßig nur METAR, TAF per Schalter; Quelle wählbar: aviationweather.gov (NOAA), VATSIM oder metar-taf.com (eigener API-Schlüssel, kostenpflichtig); Standardquelle VATSIM; nur kodierte Meldungen mit Flugkategorie
- **Rechner – Fenix-Performance** (Standard): bettet die Performance-Seiten des Fenix-EFB ein, umschaltbar Departure (`/#/efb/depperf`) und Arrival (`/#/efb/arrperf`). Adresse oben im Rechner einstellbar (z. B. `http://192.168.178.27:8083`), sonst die des Panels „Fenix EFB“
- **Rechner – Performance-Rechner**: Eingabemaske im Aufbau von SimBrief (Aircraft Type, Airport, Runway, TORA/LDA, Längen- und Gewichtseinheit, Gewicht, Flaps, Thrust, Bleed, Anti-ice, Wind True/Mag, Temperatur, Druck inHg/hPa, Surface, Flex). „Aus OFP übernehmen“ füllt Gewicht, Flughafen und Piste (Pistendaten aus der SimBrief-Startbahnanalyse), „Populate Weather“ das METAR. Gerechnet wird erst mit „Calculate“, mit dem eigenen Näherungsmodell (SimBrief hat keine Schnittstelle dafür); SimBrief-Werte aus dem OFP stehen zum Vergleich darüber
- **Rechner – SimBrief-TLR (OFP)**: die SimBrief-Startbahnanalyse aus dem OFP mit allen Bahnen (Voraussetzung: „Runway Analysis“ beim Planen einschalten)
- **Rechner – Umrechnung**: Einheiten (kg/lb/Liter/Gallonen, hPa/inHg, °C/°F, ft/m, NM/km, kt), Wind-Komponenten, Sinkflugplanung (TOD, V/S), Druck- und Dichtehöhe, Kältekorrektur (Faustformel), TAS/Mach (Näherung), Endurance
- **Checklisten**: A319/A320/A321 Normal Checklist nach der Vorlage C3 (Oct 2025): COCKPIT PREPARATION bis SECURING THE AIRCRAFT, dazu DEPARTURE CHANGE und Single-Engine-Taxi; ECAM-Memo-Punkte grün darunter, abhakbar per Klick oder Leertaste, „Checklist complete“ am Abschnittsende, eigene Checklisten als JSON
- **Uhren & Zeiten**: UTC und Lokalzeit, Stoppuhr, Estimated Times aus dem OFP (EOBT/ETOT/ELDT/EIBT in UTC und Lokalzeit, mit Restzeit)
- **VATSIM Live**: eigener Flug (online/prefiled), Lotsen und ATIS an Abflug/Ziel/Ausweich, automatische Aktualisierung alle 30 s; Knopf „SimBrief-Flugplan auf VATSIM filen“ (offizieller Prefile-Link aus dem OFP, füllt das myVATSIM-Formular aus – abschicken dort selbst)

**Eingebettete Seiten** (eigene Navigation, Zoom, „im Browser öffnen“, Logins bleiben gespeichert)

| Panel | Adresse (Standard) | Art der Einbindung |
|---|---|---|
| Fenix EFB | `http://localhost:8083` | Web-EFB des Fenix A320, läuft nur, wenn der Fenix im Sim geladen ist |
| GSX | (leer) | GSX Pro hat **kein offizielles Web-Panel**. Möglich über das Community-Tool *FlightSimServer* (Browser-Oberfläche im LAN); dessen Adresse eintragen |
| VDGS | `https://vats.im/vdgs` | VATSIM-VDGS, Anmeldung mit dem VATSIM-Konto |
| ELEVATEX | `https://elevatex.app/` | Webseite des Flight-Trackers |
| VATSIM Radar | `https://vatsim-radar.com/` | Webseite |
| VATSIM Flugplan | `https://my.vatsim.net/pilots/flightplan` | Flugplanaufgabe über myVATSIM; öffnet standardmäßig im Standardbrowser, weil die Cloudflare-Prüfung eingebettet oft scheitert |
| MSFS Flight Planner | `https://planner.flightsimulator.com/` | Offizieller Planner von MSFS 2024 mit Karten/Charts; Login mit dem Xbox- bzw. PlayStation-Konto, das mit MSFS 2024 verknüpft ist |
| SimBrief Dispatch | `https://dispatch.simbrief.com/` | Flüge planen |

Alle Panels lassen sich unter **Einstellungen → Eingebettete Seiten** umbenennen, umgruppieren, deaktivieren, ändern oder ergänzen. Pro Panel ist wählbar, ob es eingebettet oder im Standardbrowser öffnet.

**Themes**: Lufthansa und Condor, umschaltbar oben rechts. Farben und Typografie sind angenähert; es sind **keine Original-Logos oder Bilddateien** enthalten.

## Installation und Start (Windows)

1. **Node.js LTS** installieren: <https://nodejs.org> (Standardoptionen genügen).
2. ZIP entpacken, z. B. nach `C:\SimEFB`.
3. **`start.bat`** doppelklicken. Beim ersten Start werden die Abhängigkeiten installiert (Internet nötig, ca. 1–2 Minuten), danach startet die App.

### Fertiger Installer (GitHub Releases)

Unter **Releases** im GitHub-Repo liegt zu jeder Version `SimEFB Setup <Version>.exe` (Installer) und eine portable EXE. Gebaut wird automatisch per GitHub Actions, sobald ein Tag `v<Version>` gepusht wird (oder manuell über Actions → „Windows-Installer bauen“ → Run workflow).

### Selbst als Windows-Programm bauen (.exe)

**`build.bat`** doppelklicken (oder `npm run dist` in der Eingabeaufforderung im Projektordner). Ergebnis im Ordner `dist`:
- `SimEFB Setup 0.3.2.exe` – Installer mit Startmenü- und Desktop-Verknüpfung
- `SimEFB-0.3.2-portable.exe` – läuft ohne Installation

Hinweis: Die EXE ist nicht signiert. Windows SmartScreen zeigt beim ersten Start eine Warnung; über „Weitere Informationen → Trotzdem ausführen“ starten. Ein eigenes Programmsymbol kann als `build/icon.ico` (256×256) abgelegt werden.

## Webapp im Heimnetz (Tablet, Handy, zweiter PC)

Die Desktop-App kann das EFB zusätzlich im Heimnetz bereitstellen:

1. In der App unter **Einstellungen → Webapp im Heimnetz** „EFB im Heimnetz freigeben“ einschalten (Port Standard 8095).
2. Beim ersten Mal fragt die Windows-Firewall: Zugriff in **privaten Netzwerken** zulassen.
3. Den angezeigten Link (mit Zugangsschlüssel) auf dem Tablet im Browser öffnen. Danach merkt sich der Browser die Anmeldung. Über „Zum Startbildschirm hinzufügen“ lässt sich eine Verknüpfung anlegen.

Hinweise:
- Die App muss auf dem PC laufen; Einstellungen, Checklisten und SimBrief-/Wetterabrufe kommen vom PC. OFP und Checklisten-Fortschritt speichert jedes Gerät für sich.
- Panels mit `localhost` (z. B. Fenix-EFB) werden auf dem Tablet automatisch auf die Adresse des PCs umgestellt.
- Eingebettete Fremdseiten laufen im Browser als iframe. Seiten, die das Einbetten verbieten (z. B. myVATSIM, SimBrief), bleiben leer; dafür gibt es „In neuem Tab öffnen“.
- Zugriff nur aus dem lokalen Netz und nur mit Schlüssel. „Neuen Link erzeugen“ macht alte Links ungültig. Unverschlüsseltes HTTP, daher nur im eigenen WLAN nutzen.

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
- Wetter: `https://aviationweather.gov/api/data/metar|taf?ids=…&format=raw` (NOAA Aviation Weather Center), `https://metar.vatsim.net/<ICAO,…>?format=json` (VATSIM, nur METAR), `https://api.metar-taf.com/metar|taf?api_key=…&v=2.3&id=…` (metar-taf.com, API-Schlüssel und Guthaben nötig)
- VATSIM: `https://status.vatsim.net/status.json` → VATSIM Data Feed v3

Die Abrufe laufen im Hauptprozess der App; es werden keine Zugangsdaten gespeichert außer den Logins der eingebetteten Webseiten (lokal, löschbar über „Web-Logins löschen“).

## Bekannte Grenzen

- Wetter ist Realwetter; das Simulatorwetter kann abweichen.
- Der Performance-Rechner ist ein Näherungsmodell (siehe unten) und ersetzt nicht den Rechner des Flugzeug-Add-ons (Fenix, FlyByWire).
- myVATSIM liegt hinter einer Cloudflare-Prüfung, die in eingebetteten Seiten oft scheitert. Das Flugplan-Panel öffnet deshalb den Standardbrowser; gleiches ist für VDGS umstellbar.
- Die Abschnitte im OFP werden aus dem Text erkannt (Überschriften in Großbuchstaben). Je nach SimBrief-Layout kann ein Abschnitt fehlen; dann bleiben die Seitenumbrüche als Sprungziele.
- ATC-Anzeige erfasst Positionen, die mit dem ICAO-Code des Platzes beginnen (z. B. `EDDF_TWR`); Center-Positionen werden nicht angezeigt.
- Ob eine eingebettete Seite funktioniert, hängt vom jeweiligen Anbieter ab (Login, Änderungen an der Seite).

## Performance-Rechner: Methode und Quellen

Die echten Airbus-Leistungsdaten (AFM/FCOM, FlySmart) sind nicht öffentlich. Der Rechner nutzt deshalb ein eigenes, vereinfachtes physikalisches Modell nach öffentlich dokumentierten Definitionen. **Nur für die Flugsimulation.**

**Start**
- Atmosphäre nach ICAO-Standardatmosphäre, Druckhöhe aus Platzhöhe und QNH.
- VS1g aus einem angenommenen CLmax je Klappenstellung; V2 ≥ 1,13 VS1g und ≥ 1,10 VMCA, VR ≥ 1,05 VMCA, V1 zwischen VMCG und VR (CS 25.107).
- Startlauf wird numerisch integriert: Schub (mit Höhen- und Geschwindigkeitsabfall, Flat-Rating bis ISA+15), Luftwiderstand, Rollreibung, Bahnneigung, Wind (Gegenwind 50 %, Rückenwind 150 %, CS 25.105).
- TOD = max(1,15 × Strecke mit allen Triebwerken bis 35 ft, Strecke mit Triebwerksausfall kurz vor V1 bis 35 ft bzw. 15 ft auf nasser Bahn); ASD = beschleunigen bis V1 + 2 s + Vollbremsung ohne Umkehrschub (CS 25.109/25.113). V1 wird als Balanced V1 gewählt.
- FLEX: höchste angenommene Temperatur, bei der TORA/TODA/ASDA noch reichen; höchstens 25 % Schubreduktion (FAA AC 25-13), höchstens ISA+55, nicht auf kontaminierter Bahn.
- Nicht enthalten: Steiggradienten- und Hindernisgrenzen, Reifen- und Bremsenergie, MEL/CDL.

**Landung**
- VLS = 1,23 VS1g; VAPP = VLS + max(5 kt, 1/3 Gegenwind), höchstens +15 kt.
- Landestrecke nach der „Operational Landing Distance“ (TALPA/EASA, Airbus Safety First Nr. 10): Luftstrecke 7 s bei Anfluggeschwindigkeit über Grund mit 4 % Fahrtabbau, danach Bremsen mit Autobrake-Sollwert (LO 1,7 m/s², MED 3,0 m/s²) oder bis zur Reibungsgrenze des Bahnzustands (RWYCC 6–1), Umkehrschub optional.
- Im Flug wird 15 % Zuschlag empfohlen; die Planungsvorgabe (Dispatch) ist trocken Landestrecke / 0,6 und nass zusätzlich × 1,15.

**Flugzeugdaten** (`src/renderer/js/modules/perf-data.js`)
- Gewichte: höchste Gewichtsvariante laut Airbus „Aircraft Characteristics – Airport and Maintenance Planning“ (A319/A320/A321). Dein Flugzeug kann eine andere Variante haben.
- Startschub: EASA-Musterzulassungen der CFM56-5B bzw. LEAP-1A.
- CLmax, VMCG/VMCA, Widerstands- und Reibwerte sind **Annahmen**, abgestimmt auf typische Größenordnungen.

## Projektstruktur

```
src/main/        Hauptprozess: Fenster, Datenabrufe, Einstellungen, Themes
src/renderer/    Oberfläche (HTML/CSS/JavaScript-Module)
themes/          eingebaute Themes (lufthansa, condor, _beispiel)
data/checklists  eingebaute Checklisten
```

Markenhinweis: „Lufthansa“ und „Condor“ sind Marken der jeweiligen Unternehmen. Dieses Projekt steht in keiner Verbindung zu ihnen und ist nur für die private Nutzung gedacht.
