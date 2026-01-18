# KlassenKompass

Eine browserbasierte Unterrichtsanwendung, die sich wie eine App anfühlt, aber die Flexibilität des Browsers nutzt. Durch lokale Speicherung, historienbasierte Sitzplangenerierung und klare didaktische Funktionen entsteht ein Werkzeug, das nicht nur organisiert, sondern über Zeit hinweg fairere Unterrichtsstrukturen unterstützt.

## Features

### Modul 1: SitzplanGenierung
- **Feste Platzzuweisung** (z.B. T3:S12)
- **Ausschlussregeln** (z.B. Schüler 5 und 17 dürfen nicht zusammen sitzen)
- **Generierungsmodi:**
  - Zufällig
  - Leistungsheterogen
  - Leistungshomogen
  - Geschlechtsheterogen
- Berücksichtigung von harten Regeln und Sitzplatz-Historie (Fairness)
- Automatische Speicherung in IndexedDB
- Zwei Ansichten: Lehrkraft-Ansicht (vollständig) und Schüler*innen-Ansicht (nur Nummer + Vorname, 180° gedreht)
- Export: PDF, JPEG, JSON

### Modul 2: GruppenBilder
- Manuelle oder automatische Gruppenbildung
- Gruppen nach Anzahl, Größe oder Leistungsniveau
- Konstellationsregeln nutzbar
- Speicherung pro Klasse
- Export: PDF, JPEG, JSON, CSV

### Modul 3: ZufallAuswahl
- Gewichtete Auswahl pro Schüler*in
- Nummeriertes Protokoll mit Hinweisfeld
- Historie wird gespeichert und berücksichtigt
- Export: PDF, CSV, JSON

### Modul 4: ZeitRadar
- Zeitangabe per Slider oder Zahl
- Start / Pause / Reset
- Kreisdiagramm-Anzeige
- Sozialformen: EA (Einzelarbeit), PA (Partnerarbeit), GA (Gruppenarbeit), UG (Unterrichtsgespräch), SG (Schülergeleitete Gruppe)
- Drei Endsignale (Glocke, Gong, Melodie)
- Optionale Hintergrundmusik

## Mehrsprachigkeit

- Deutsch
- English
- Français
- Español

Dynamische Umschaltung, alle Sprachdateien lokal, offline nutzbar.

## Datenschutz & DSGVO

- **Alle Daten bleiben auf dem Gerät** (IndexedDB)
- Keine Nutzerkonten
- Keine Tracker
- Keine Analyse-Tools
- Klare Löschfunktion (einzelne Klassen oder alle Daten)
- DSGVO-konform durch Datenminimierung

## Technologie-Stack

- **Frontend:** React 18 + TypeScript
- **Build Tool:** Vite
- **Styling:** TailwindCSS
- **Datenbank:** IndexedDB (via Dexie.js)
- **Internationalisierung:** i18next
- **PWA:** vite-plugin-pwa
- **Export:** jsPDF, html2canvas
- **Icons:** Lucide React

## Installation

```bash
# Dependencies installieren
npm install

# Entwicklungsserver starten
npm run dev

# Produktions-Build erstellen
npm run build

# Produktions-Build testen
npm run preview
```

## Entwicklung

```bash
# TypeScript-Prüfung
npm run lint

# Build für Produktion
npm run build
```

## Projektstruktur

```
src/
├── components/        # Wiederverwendbare UI-Komponenten
│   ├── ExportModal.tsx
│   ├── Layout.tsx
│   └── Modal.tsx
├── db/               # IndexedDB Datenbank-Layer
│   └── index.ts
├── i18n/             # Mehrsprachigkeit
│   ├── index.ts
│   └── locales/
│       ├── de.json
│       ├── en.json
│       ├── fr.json
│       └── es.json
├── pages/            # Seiten-Komponenten
│   ├── Classes.tsx
│   ├── ClassDetail.tsx
│   ├── Groups.tsx
│   ├── Home.tsx
│   ├── RandomSelection.tsx
│   ├── SeatingPlan.tsx
│   ├── Settings.tsx
│   └── Timer.tsx
├── App.tsx           # Haupt-App-Komponente
├── main.tsx          # Entry Point
└── index.css         # Globale Styles
```

## Lizenz

MIT
