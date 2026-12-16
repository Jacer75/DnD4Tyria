# Konzeptdokument: DnD4Tyria Charakterverwaltung (Charakter-Editor & Level-Up-Engine)

* **Projekt:** DnD4Tyria Web-Plattform (`dnd4tyria.de` / GitHub Pages)
* **Zielgruppe / Umsetzer:** Antigravity (KI-Entwicklungsagent) & Projektleitung
* **Datenbasis:** GitHub-Repository `/de/aurora/` (`DnD4Tyria.index` + XML-Regeldaten)
* **Dateiformat (Import/Export):** `.dnd5e` (100 % kompatibel zum Aurora Character Builder)
* **Status:** Freigegeben v1.2 (Final – Phase 1: Einklassige Charaktere, Client-Side XML-Engine)

---

## 1. Vision & Zielsetzung

Die **DnD4Tyria Charakterverwaltung** ist ein reines Client-Side-Webwerkzeug (HTML/CSS/ES6-JavaScript) für PC und Tablet. Es ermöglicht Spielern und Spielleitern, Charaktere auf Basis der eigenen *DnD4Tyria*-Regeldateien (`/de/aurora/`) direkt im Browser zu **erstellen**, aus bestehenden `.dnd5e`-Dateien **einzulesen**, **im Level aufsteigen zu lassen** und wieder als gültige `.dnd5e`-Datei **herunterzuladen**.

### Kernprinzipien

1. **Volle Aurora-Kompatibilität (Bidirektional):** Jede erzeugte oder bearbeitete `.dnd5e`-Datei muss sich fehlerfrei im nativen *Aurora Character Builder* öffnen lassen – und umgekehrt muss jede bestehende Aurora-Datei aus dem System eingelesen werden können.
2. **Kein hartcodiertes Regelwerk (XML-First & Total-Conversion-ready):** Auch Aurora-interne Systemelemente (Stufen `ID_LEVEL_1..20`, Fertigkeiten `ID_PROFICIENCY_SKILL_*`, Übungen `ID_PROFICIENCY_*`, interne Grants) werden nicht im JavaScript-Code versteckt, sondern über eigene, strukturierte XML-Dateien unter `/de/aurora/core/` gepflegt. Damit bleibt das System vollständig entkoppelt: Solange Aurora parallel genutzt wird, sichern diese Dateien 100 % Kompatibilität; später können sie für eigene Regelwerke oder Total Conversions beliebig ausgetauscht werden, ohne die Codebasis anpassen zu müssen.
3. **Nahtlose Integration in die DnD4Tyria-Plattform:** Das Werkzeug wird als eigenständiges Tool unter `/tools/character-builder.html` (analog zu `/tools/encounter-designer.html`) eingebunden, nutzt das bestehende Tyria-Designsystem (`design-system.css`) und baut optisch sowie strukturell auf dem interaktiven Charakterbogen auf.
4. **Schrittweiser Ausbau:** Phase 1 fokussiert sich auf einklassige Charaktere (Stufe 1–20). Multiclassing ist architektonisch im Datenmodell vorgesehen, wird aber in der UI und Regellogik erst in einer späteren Ausbaustufe aktiviert, sobald die XML-Klassen-Dateien entsprechend ergänzt wurden.

---

## 2. Funktionaler Umfang (Phase 1)

### 2.1 Einstieg & Dateiverwaltung (Lokales Laufwerk)

Da die Plattform statisch auf GitHub Pages gehostet wird, erfolgt die Dateiverwaltung vollständig lokal im Browser des Nutzers (PC oder Tablet):

* **Neuen Charakter erstellen:** Startet den geführten Charakter-Erstellungs-Wizard auf Stufe 1.
* **Charakter einlesen (`.dnd5e` Import):**
  * Datei-Auswahl über `<input type="file" accept=".dnd5e,.xml">` sowie Drag-&-Drop-Zone.
  * Parsen der `.dnd5e`-XML-Struktur, Rekonstruktion des gesamten Regel- und Auswahlbaums sowie Berechnung aller abgeleiteten Werte.
* **Charakter speichern (`.dnd5e` Export):**
  * Serialisierung des aktuellen Charakterzustands in ein wohlgeformtes, UTF-8-kodiertes `.dnd5e`-XML-Dokument.
  * Auslösen eines lokalen Browser-Downloads (`<Charaktername>_Lvl<Stufe>.dnd5e`) über `Blob` und `URL.createObjectURL`.
  * Zusätzlich automatische Zwischenspeicherung des aktuellen Arbeitsstands im `localStorage` des Browsers als Schutz gegen versehentliches Neuladen.

### 2.2 Charakter-Erstellung (Wizard für Stufe 1)

Geführter, validierter Ablauf zur Erstellung eines neuen Charakters:

1. **Stammdaten & Darstellung:** Name, Spielername, Geschlecht, Gesinnung, Gottheit, Aussehen/Notizen, optionales Portrait (Base64-kodiert in `<display-properties><portrait>` für volle Aurora-Kompatibilität).
2. **Volk (Race & Subrace):** Auswahl aus allen in `/de/aurora/` definierten Tyria-Völkern (z. B. Charr, Norn, Asura, Sylvari, Menschen) inklusive automatischer Auflösung abhängiger Untervölker, Boni und Merkmale.
3. **Klasse (Class):** Auswahl der Startklasse (Stufe 1), inklusive automatischer Vergabe von Trefferwürfel (Stufe 1 = maximales Ergebnis), Rüstungs-/Waffenübungen, Rettungswürfen und Klassen-Auswahl-Slots (`<select>`).
4. **Hintergrund (Background):** Auswahl des Tyria-Hintergrunds inklusive Fertigkeitsübungen, Sprachen, Werkzeugen, Hintergrund-Merkmal sowie Persönlichkeitsmerkmalen (`type="List"`).
5. **Attributswerte (Ability Scores):**
   * Unterstützung von **Standard Array** (`15, 14, 13, 12, 10, 8`), **Point Buy** (27 Punkte) und **Freier Eingabe / Gewürfelt**.
   * Live-Vorschau der Basiswerte (`<abilities>`), Rassen-/Element-Modifikatoren und finalen Gesamtwerte sowie Modifikatoren.
6. **Rekursiver Auswahl-Wizard (`<select>`-Kaskaden):** Dynamische UI für alle offenen Auswahl-Slots auf Stufe 1 (Klassenfertigkeiten, Sprachen, Werkzeuge, Kampfstil, ggf. Subklasse auf Stufe 1 wie Kleriker-Domäne, Zaubertricks und Startzauber).
7. **Startausrüstung & Inventar:** Wahl der Startausrüstung (Ausrüstungspakete oder Startgold) sowie Verwaltung von Waffen, Rüstungen, Runen/Sigillen (`d4t:*`-Metadaten) und allgemeinen Gegenständen.

### 2.3 Stufenaufstieg & Editierbare Trefferpunkte (`rndhp`)

Steht für jeden geladenen oder neu erstellten Charakter (Stufe 1 bis 19) zur Verfügung:

* **Stufenwechsel (Level +1):** Fügt das entsprechende Stufen-Element (`ID_LEVEL_<n>`) in den `<build><elements>`-Baum ein. Alle an die Klasse gebundenen Merkmale (`level <= currentLevel`) werden dadurch automatisch aktiviert.
* **Trefferpunkte (HP) – Editierbare Stufenwürfel (`rndhp`-Array):**
  * Aurora speichert die 20 Trefferwürfel-Ergebnisse im `rndhp`-Attribut von `ID_LEVEL_1` (z. B. `rndhp="8,5,6,..."`, wobei Index 0 immer dem maximalen Trefferwürfel für Stufe 1 entspricht).
  * **Tischregel & Editierbarkeit:** Beim Stufenaufstieg wird ein Trefferwürfel (`1W[hd]`) gewürfelt (mit optionalem Reroll-Helfer für Würfe unter dem aufgerundeten 5e-Durchschnitt `Math.floor(hd / 2) + 1`). Der Spieler oder SL kann den Wert jeder erreichten Stufe (Stufe 2 bis aktuelles Level) **direkt über ein Zahlenfeld / einen Stepper (`1` bis `hd`) oder per „5e-Durchschnitt“-Button** festlegen und auch **nachträglich jederzeit im Charakterbogen bearbeiten**.
  * **Aurora-Sync:** Jede Änderung schreibt direkt an Index `level - 1` des `rndhp`-Arrays zurück, sodass die Gesamt-TP beim Re-Import in Aurora exakt übereinstimmen.
* **Rekursive Entscheidungs-Kaskaden beim Level-Up:**
  * **Subklasse / Spezialisierungspfad:** Auf der jeweiligen Klassenstufe (z. B. Stufe 2 beim Magier, Stufe 3 bei Kämpfer/Schurke/Barbar) poppt automatisch das `<select type="Archetype">` auf und zieht rekursiv dessen eigene `<grant>`- und `<select>`-Regeln nach.
  * **Attributswerterhöhung (ASI) oder Talent (Feat):** Auf den ASI-Stufen der Klasse (z. B. 4, 8, 12, 16, 19) öffnet das `<select>` zunächst die Grundsatzwahl (*„+2 auf Attribute“* vs. *„Talent wählen“*) und schaltet daraufhin dynamisch die Kind-Slots frei: zwei `+1`-Attributswahlen (Deckelung bei 20) **oder** eine `Feat`-Auswahl aus den XML-Daten inklusive Prüfung aller `<requirements>` (z. B. `[type:spell]`, `[str:13]`).
  * **Neue Zauber & Zauber-Austausch:** Öffnet alle auf der neuen Stufe freigeschalteten `<select type="Spell">`-Slots und unterstützt bei entsprechenden Klassen das optionale Ersetzen eines bestehenden Zaubers durch einen neuen.

### 2.4 Freies Zauberbuch- & Inventar-Management (ohne Item-Krücke)

Zusätzlich zu den regelgebundenen Klassen-Slots bietet der Charakterbogen direkte Verwaltungsfunktionen:

* **Freies Hinzufügen/Entfernen von Zaubern (z. B. Magier-Zauberbuch / Schriftrollen):**
  * Über **„+ Zauber aus Kompendium hinzufügen“** können beliebige Zauber (gefiltert nach Klasse, Zaubergrad oder Gesamtkatalog) direkt ins Zauberbuch des Charakters aufgenommen oder wieder entfernt werden – ohne die Aurora-Krücke „Zauber als Ausrüstungsgegenstand“.
  * Beim `.dnd5e`-Export werden diese frei hinzugefügten Zauber sauber in `<build>/<magic>/<spellcasting>/<spells>` sowie als `<element type="Spell" id="ID_D4T_SPELL_..." />` im `<elements>`-Baum und in `<sum>` serialisiert, sodass Aurora sie beim Re-Import direkt erkennt.
* **Freies Hinzufügen/Entfernen von Items (`<equipment>`):**
  * **Aus XML-Kompendium:** Durchsuchbarer Katalog aller geladenen Waffen, Rüstungen, Runen/Sigille und Ausrüstungsgegenstände; beim Hinzufügen wird eine eindeutige UUID (`identifier`) generiert.
  * **Benutzerdefinierte Freitext-Items:** Möglichkeit, spontan am Tisch vergebene Gegenstände mit eigenem Namen, Gewicht, Menge und Beschreibung anzulegen.
  * **Verwalten:** Ausrüsten/Ablegen (`equipped`), Einstimmen (`attuned`), Mengenänderung (`amount`) und Löschen (inkl. Bereinigung verknüpfter `<attacks>` und `<sum>`-Einträge).

### 2.4a Begleiter-, Tiergestalt- & Vertrauten-Verwaltung (`Companion` / `Wild Shape`)

Für Klassen mit tierischen Begleitern, Vertrauten oder Gestaltwandlung verwaltet der Charakterbogen einen eigenen Bereich **„Begleiter & Gestalten“** auf Basis von `d4t-companions.xml` (sowie optional `bestiary_manifest.xml` für höherstufige Druiden-Gestalten):

* **Vertraute & Tiergefährten (`type="Companion"`):**
  * Filterung über `<supports>Familiar</supports>` (*Vertrauten finden*) bzw. `<supports>Familiar,Pact of the Chain</supports>` (*Pakt der Kette* des Nebelrufers: *Schatten-Kobold*, *Fleischreißerin*, *Nebel-Wyrmling*, *Irrlicht*).
  * Persistente Speicherung im `.dnd5e`-Savegame als `<element type="Companion" id="ID_D4T_COMPANION_..." />` inklusive optionalem Eigennamen, aktueller Gestaltwandler-Form, Live-TP-Stepper und Status-Toggle (*„In Taschendimension / Abwesend“*).
* **Tiergestalten des Druiden (*Wild Shape*):**
  * Automatische Filterung verfügbarer Tierformen (`type="Tier"`) nach Druidenstufe, Zirkel (*Zirkel des Mondes* inkl. Elementarformen ab Stufe 10) sowie zulässigem HG und Bewegungsarten.
  * Verwaltung einer persönlichen Favoritenliste (*„Bekannte Tiergestalten“*) sowie ein interaktiver **Wild-Shape-Overlay-Modus** im Spielbetrieb: Überschreibt physische Attribute (`STÄ`, `GES`, `KON`), `RK`, Bewegungsraten, Sinne und Angriffe durch die Tier-XML, behält geistige Attribute (`INT`, `WEI`, `CHA`), Klassenmerkmale sowie jeweils den höheren geübten Rettungswurf-/Fertigkeitsbonus bei und stellt einen eigenen Tier-TP-Tracker bereit.

### 2.5 Interaktiver Charakterbogen (Live-Vorschau & Spielmodus)

* Kopfbereich mit Portrait, Name, Volk, Klasse & Stufe, Hintergrund, Übungsbonus, Initiative, Rüstungsklasse (AC), Geschwindigkeit und Trefferpunkten (inkl. temporärer HP und Klick-Editor für die Stufen-Trefferwürfel).
* Attribute & Rettungswürfe (mit Kennzeichnung der Übung).
* Fertigkeitenliste mit berechneten Gesamtboni (inkl. Expertise/Halber Übung) – dynamisch gespeist aus `core/core-skills.xml`.
* Angriffe & Waffen (inkl. `d4t:*`-Eigenschaften und Schadensberechnung).
* Merkmale & Talente (aufklappbar mit formatiertem `<description>`-HTML aus den XML-Quellen).
* Zauberbuch (sortiert nach Zaubergrad, inklusive Zauber-SG, Zauberangriffsbonus, Zauberplätzen, Vorbereitungsschalter und „+ Zauber hinzufügen“-Dialog).
* Ausrüstung & Inventar (inkl. Ausrüsten-Toggle, Gewichtsberechnung, Währungsbeutel und „+ Gegenstand hinzufügen“-Dialog).

### 2.6 Tyrianisierte PDF- & Druckausgabe (`@media print`)

Für das analoge Spielen am Tisch mit Stift und Papier erzeugt die Charakterverwaltung direkt aus dem berechneten Charakterzustand (`CharacterViewModel`) ein mehrseitiges, im *DnD4Tyria*-Stil gestaltetes DIN-A4-Charakterblatt (`window.print()` → *„Als PDF speichern“* oder direkter Ausdruck) ohne externe Server-Abhängigkeiten oder starre AcroForm-Templates.

#### Seitenarchitektur (4 Kernseiten + optionale 3×3-Kartenseiten)

1. **Seite 1 – Kernbogen (Kampf, Werte & Merkmale):**
   * Kopfzeile mit Charaktername, Stufe, Volk, Klasse & Subklasse, Hintergrund, Gesinnung, Gottheit, Erfahrungspunkten und Spielername.
   * Linke Spalte: Die 6 Attribute (Gesamtwert + Modifikator), Übungsbonus, Inspiration, 6 Rettungswürfe (mit Übungskreis), 18 Fertigkeiten (mit Übungskreis) und Passive Wahrnehmung.
   * Mittlere Spalte: Rüstungsklasse (AC), Initiative, Geschwindigkeit (Gehen, Fliegen, Klettern, Schwimmen), maximale Trefferpunkte, Trefferwürfel (`XdY`), leere Bleistift-Felder für *Aktuelle TP*, *Temporäre TP* und *Todesrettungswürfe*, Angriffstabelle (Waffe, Reichweite, Angriffsbonus, Schaden/Schadensart) sowie Übungen & Sprachen.
   * Rechte Spalte: Kompakte Liste aller aktiven Völker-, Klassen-, Subklassen- und Talent-Merkmale (aus den `<sheet>`-Kurzbeschreibungen der XMLs mit aufgelösten `{{...}}`-Platzhaltern).
2. **Seite 2 – Hintergrund, Erscheinungsbild & Notizen:**
   * Charakter-Portrait (Base64 aus `<display-properties><portrait>` oder Platzhalterrahmen), Alter, Größe, Gewicht, Augen-, Haut- und Haarfarbe, Persönlichkeitsmerkmale, Ideale, Bindungen, Makel, Hintergrund-Merkmal, Organisation/Verbündete und Hintergrundgeschichte.
3. **Seite 3 – Inventar, Traglast & Münzen:**
   * Tabellen für Abenteuerausrüstung (ausgerüstete Gegenstände hervorgehoben) und Magische Gegenstände, Einstimmungs-Slots (`X / 3`), Münzbeutel (`KM`, `SM`, `EM`, `GM`, `PM`), berechnete Traglastwerte (*Getragenes Gewicht*, *Tragkapazität* = `15 × STÄ`, *Schieben/Ziehen/Heben* = `30 × STÄ`) sowie Kurzbeschreibungen wichtiger magischer/besonderer Gegenstände.
4. **Seite 4 – Zauberübersicht (falls Zauberwirker):**
   * Zauberwirkende Klasse, Zauberattribut, Zauberangriffsbonus, Zauber-SG, Anzahl vorzubereitender Zauber, Zauberplätze pro Grad (`1–9` mit ankreuzbaren Kästchen für den Tischbetrieb) sowie alle Zaubertricks und verfügbaren/bekannten Zauber nach Grad mit Vorbereitet-Checkbox (`☐`) und Markierung für stets vorbereitete Domänen-/Kreiszauber (`•`).
5. **Optionale 3×3-Kartenseiten (im Druck-Dialog einzeln zuschaltbar):**
   * *Zauberkarten:* Bekannte Zaubertricks & vorbereitete Zauber im 3×3-DIN-A4-Schnittmuster (inkl. Grad, Schule, Zeitaufwand, Reichweite, Wirkungsdauer, Komponenten und Volltext).
   * *Gegenstandskarten:* Inventar-Gegenstände (Standard: Items mit `card="true"` oder alle Items) mit Kategorie, Gewicht, Seltenheit und Funktionsbeschreibung.
   * *Merkmals- & Talentkarten:* Vollständige `<description>`-Regeltexte aller aktiven Völker-, Klassen-, Subklassen- und Talent-Merkmale.
   * *Begleiter- & Vertrautenkarten:* Kompakter Statblock des aktiven Vertrauten oder Begleiters (Attribute, RK, Max-TP, Bewegungsarten, Sinne sowie die `<sheet><description>`-Kurztexte aller zugehörigen `Companion Trait`- und `Companion Action`-Elemente) inklusive Bleistift-Kästchen für aktuelle TP.
   
#### Layout-Sicherung & Auto-Shrink auf DIN A4

Um zu verhindern, dass variable Textblöcke (insbesondere **Merkmale & Talente** sowie **Angriffe** auf Seite 1) bei umfangreichen Charakteren über die Seitenränder hinauswachsen, gelten folgende technische Regeln:

1. **Feste A4-Seiten-Container:** Jede Druckseite besitzt im `@media print` eine exakt definierte Höhe (`277mm` bei `10mm` Seitenrand) und `page-break-after: always`. Seite 1 verwendet ein geschlossenes CSS-Grid (`grid-template-rows: auto 1fr` mit `min-height: 0` auf den Spalten-Containern).
2. **Dynamische Schrift-Skalierung (`fitTextToBox` in `print-sheet.js`):** Vor dem Öffnen des Druckdialogs prüft ein JS-Layout-Pass alle variablen Boxen (Startgröße `8.5pt` bis `9pt`). Solange `box.scrollHeight > box.clientHeight` gilt, wird die Schriftgröße schrittweise um `0.25pt` (inklusive leicht angepasster Zeilenhöhe) bis zu einer lesbaren Untergrenze von **`6.0pt`** verkleinert – analog zum Verhalten des Aurora Builders.
3. **Automatische Überlauf-Fortsetzungsseite:** Reicht bei sehr hochstufigen Charakteren selbst `6.0pt` nicht aus, verschiebt das Skript die überstehenden Einträge automatisch auf eine formatgleiche **Zusatzseite („Beiblatt: Weitere Merkmale & Aktionen“)**, statt Text abzuschneiden oder den Rahmen zu sprengen.
4. **Tinte-sparendes Tyria-Print-Styling:** Weißer Seitenhintergrund für sauberen Ausdruck am Heimdrucker, kombiniert mit den charakteristischen *DnD4Tyria*-Akzentfarben, feinen Eck-Ornamenten und klaren Rahmenlinien (`print-color-adjust: exact`).

---

## 3. Datenarchitektur & XML-Engine

### 3.1 Repository-Struktur & Core-XMLs (Variante A – Sauberer Schnitt)

Alle bisher intern in Aurora verdrahteten Basis-Elemente liegen unter `/de/aurora/core/` als reguläre XML-Dateien mit den **exakten Aurora-Original-IDs** und sind in `DnD4Tyria.index` eingebunden:

```
/de/aurora/
├── DnD4Tyria.index          # Haupt-Index (verweist auf Core- und Tyria-XMLs)
├── core/                    # Ausgelagerte System-Basis-Elemente
│   ├── core-system.xml      # Stufen (ID_LEVEL_1..20), Basis-Grants, Größen, Gesinnungen, Optionen
│   ├── core-proficiencies.xml # Rettungswürfe, Zauberfokusse, Rüstungs- & Waffenkaskaden
│   ├── core-skills.xml      # Alle 18 Fertigkeiten (ID_PROFICIENCY_SKILL_*, inkl. <set name="ability">)
│   └── core-asi.xml         # Attributswerterhöhungen (ID_INTERNAL_ASI_*)
├── classes/                 # Bestehende Tyria-Klassen & Subklassen
├── races/                   # Bestehende Tyria-Völker
├── backgrounds/             # Bestehende Tyria-Hintergründe
├── spells/                  # Bestehende Tyria-Zauber
├── feats/                   # Bestehende Talente
├── items/                   # Waffen, Rüstungen, Runen, Sigille, Ausrüstung
└── d4t-companions.xml       # Reguläre Vertraute (Familiar) & Pakt-der-Kette-Vertraute (Pact of the Chain)```

**Hinweis zu `d4t-skills.xml` (Variante A):** Die bisherige experimentelle Datei `d4t-skills.xml` entfällt vollständig und wird durch `core/core-skills.xml` ersetzt. Alle Referenzen in Klassen- und Hintergrund-XMLs verwenden direkt die Standard-IDs `ID_PROFICIENCY_SKILL_*` (ohne `D4T_`-Präfix).

### 3.2 Browser-Pfadauflösung & Caching (`XmlRepository`)

Für den fehlerfreien Betrieb der Client-Side-App sowohl lokal (XAMPP / Live-Server) als auch auf GitHub Pages (`https://jacer75.github.io/DnD4Tyria/...`) gelten folgende verbindliche Regeln:

1. **Kein `file://`-Direktstart:** Die App wird immer über HTTP(S) (lokaler Webserver oder GitHub Pages) betrieben, da Browser `fetch()` auf `file://` blockieren.
2. **Keine führenden Slashes bei Einstiegspfaden:** Einstiegspfade werden immer relativ zum HTML-Dokument angegeben (`../de/aurora/DnD4Tyria.index` aus `/tools/character-builder.html`), niemals als `/de/aurora/...`, damit GitHub-Pages-Unterpfade erhalten bleiben.
3. **Dynamische Unterpfad-Auflösung über `new URL()`:** Da in `DnD4Tyria.index` das Attribut `name` nur den flachen Dateinamen enthält (`name="core-skills.xml"`) und der Unterordner (`core/`, `classes/`, `items/`) im `url`-Attribut steht, extrahiert der Loader den relativen Pfad hinter `/aurora/` aus `url` und löst ihn per `new URL(relativePath, indexUrl)` gegen die Basis-URL der geladenen `.index`-Datei auf.
4. **Case-Sensitivity & Cache-Busting:** Alle Dateinamen werden exakt in ihrer Groß-/Kleinschreibung geladen; `fetch()` nutzt `{ cache: 'no-cache' }` (bzw. die `<update version="...">` aus dem Index), damit XML-Änderungen sofort greifen.

### 3.3 Der 5-Phasen-Regel-Resolver (Engine-Kern)

1. **Phase 1 – Indexierung (`XmlRepository`):** Lädt `DnD4Tyria.index` und alle aktiven `<file>`-Pfade parallel via `fetch()` und indiziert sämtliche `<element>`-Knoten in einer `Map<id, ElementDefinition>`.
2. **Phase 2 – Baum-Rekonstruktion (`CharacterState`):** Baut aus `<build><elements>` (beim Import) bzw. den gewählten Basis-Elementen (bei Neuerstellung) den hierarchischen Auswahlbaum auf.
3. **Phase 3 – Regel-Extraktion (`RuleCollector`):** Sammelt alle aktiven `<rules>`-Blöcke, wertet `requirements`-Ausdrücke aus (`[level:5]`, `[str:13]`, `,` = UND, `||` = ODER, `!` = NICHT) und führt rekursive `<grant>`-Ketten aus (Fixpunkt-Iteration mit Zyklusschutz). Ist ein `type="Companion"` aktiv, werden dessen `<rules>` sowie die in `<setters>` verlinkten `traits`- und `actions`-IDs getrennt vom Hauptcharakter extrahiert.
4. **Phase 4 – Stat-Aggregation (`StatEngine`):** Berechnet alle benannten Statistik-Werte (`<stat name="..." value="..." bonus="..." />`) nach Aurora-Stacking-Regeln (unbenannte Boni addieren; benannte `bonus`-Typen nehmen jeweils `Math.max`, bevor summiert wird) und wertet dynamische Referenzen aus (`strength:modifier`, `level:half`, `proficiency` etc.). Alle `companion:*`-Stats (`companion:ac`, `companion:hp:max`, `companion:speed*`, `companion:proficiency`) werden isoliert in `CharacterViewModel.companion` aufgelöst, damit keine Kollisionen mit den Charakterwerten entstehen.
5. **Phase 5 – UI-Projektion & XML-Serialisierung:** Stellt das `CharacterViewModel` bereit und serialisiert den Zustand auf Knopfdruck als `.dnd5e`-Datei (`XmlSerializer`).

### 3.4 Besonderheiten des `.dnd5e`-Exports & Checksum-Strategie

* **Checksum-Behandlung:** Bestehende `checksum`-Attribute eingelesener `.dnd5e`-Dateien bleiben unverändert erhalten. Für neu erzeugte `<element registered="..." checksum="...">`-Auswahlknoten berechnet der Serializer einen deterministischen 8-stelligen Hex-Hash (CRC32 über Eltern-ID, Typ, Name, Stufe und Auswahl-Index).
* **Struktur:** Root-Knoten `<character version="0.1.0">` mit `<information><group>DnD4Tyria</group></information>`, `<display-properties>`, `<build>` (`<input>`, `<appearance>`, `<abilities>`, `<elements>`, `<equipment>`, `<sum>`, `<magic>`) und `<sources><restricted>`.

---

## 4. Technische Architektur & Dateistruktur (Frontend)

Umsetzung als modulare Vanilla-JS-ES6-Anwendung ohne Build-Tools (100 % kompatibel mit der bestehenden Plattform):

```
/tools/
└── character-builder.html       # Einstiegsseite der Charakterverwaltung

/assets/css/
├── character-builder.css        # Tool-spezifisches Layout (auf Basis von design-system.css)
└── print-sheet.css              # Dediziertes @media print Stylesheet für DIN-A4-Bögen & 3x3-Karten

/assets/js/character-builder/
├── app.js                       # Haupt-Controller, Routing zwischen Start / Wizard / Bogen / Level-Up
├── xml-repository.js            # Laden & Caching von DnD4Tyria.index und allen XML-Dateien (new URL)
├── dnd5e-parser.js              # Einlesen & Validieren bestehender .dnd5e-Dateien
├── dnd5e-serializer.js          # Erzeugen & Downloaden Aurora-kompatibler .dnd5e-Dateien (inkl. CRC32)
├── character-engine.js          # 5-Phasen-Resolver, Requirements-Parser, Stat-Aggregation
├── level-up-manager.js          # Logik für Stufenaufstieg, editierbare rndhp-Werte, ASI/Feats & Subklassen
├── print-sheet.js               # Generierung der A4-Druckansicht, Auto-Shrink (9pt->6pt) & Überlauf-Logik
└── ui/
    ├── dashboard-view.js        # Startansicht (Neu erstellen, Datei laden, Letzter Stand)
    ├── wizard-view.js           # Schritt-für-Schritt-Erstellung (Stufe 1)
    ├── sheet-view.js            # Interaktiver Charakterbogen (inkl. Zauberbuch-, Inventar- & Druck-Dialog)
    └── levelup-modal.js         # Geführter Dialog für den Stufenaufstieg
```

---

## 5. UX- & UI-Konzept (PC & Tablet)

* **Responsive Layout (Tablet-First am Spieltisch):** Klare Touch-Ziele (mind. 44×44 px) für Buttons, Dropdowns, Stufen-HP-Stepper, Zauberplatz-Checkboxen und HP-Steuerung. Zweispaltiges Layout auf Desktop/Tablet-Querformat, einspaltig auf schmalen Viewports.
* **Kontextsensitive Hilfe & Regeltransparenz:** Jede Auswahl (Volk, Klasse, Hintergrund, Talent, Zauber, Item) zeigt die formatierte Beschreibung aus dem XML sowie die dadurch gewährten Boni/Übungen an. Ein optionaler „Regel-Inspektor“ zeigt auf Wunsch die Zusammensetzung einzelner Werte.
* **Sicherheitsnetz beim Arbeiten:** Anzeige ungespeicherter Änderungen („Ungespeicherte Änderungen – Jetzt als .dnd5e speichern“) sowie `beforeunload`-Warnung beim Verlassen der Seite.

---

## 6. Fahrplan & Umsetzungsphasen für Antigravity

* **Meilenstein 1 – Datenfundament & XML-Engine:**
  * Bereinigung eventueller Alt-Referenzen (`ID_D4T_PROFICIENCY_SKILL_*` → `ID_PROFICIENCY_SKILL_*`) in bestehenden XMLs unter `/de/aurora/` sowie Verifizierung der 4 Core-XMLs in `/de/aurora/core/` und `DnD4Tyria.index`.
  * Implementierung von `xml-repository.js`, `dnd5e-parser.js`, `character-engine.js` und `dnd5e-serializer.js`.
  * *Akzeptanzkriterium:* Eine bestehende `.dnd5e`-Datei wird eingelesen, alle Werte (Attribute, AC, HP, Fertigkeiten, Zauber-SG) stimmen mit Aurora überein, und die exportierte `.dnd5e`-Datei lässt sich wieder in Aurora öffnen.
* **Meilenstein 2 – Interaktiver Charakterbogen, Level-Up & Zauber-/Item-Manager:**
  * Implementierung von `sheet-view.js`, `level-up-manager.js` und `levelup-modal.js` (inkl. editierbarer Stufen-HP im `rndhp`-Array, Subklassen- und ASI/Feat-Auswahl sowie freiem Hinzufügen/Entfernen von Zaubern und Items).
  * *Akzeptanzkriterium:* Ein geladener Stufe-1-Charakter kann bis Stufe 20 aufsteigen, Stufen-HP anpassen, Zauber/Items frei verwalten und sauber als `.dnd5e` gespeichert werden.
* **Meilenstein 3 – Charakter-Erstellungs-Wizard (Stufe 1):**
  * Implementierung von `wizard-view.js` inklusive Attributsvergabe (Standard Array / Point Buy / Frei), rekursiver Auswahl-Slots und Startausrüstung.
  * *Akzeptanzkriterium:* Ein komplett neuer Charakter kann ohne Aurora im Browser erstellt und als gültige `.dnd5e`-Datei heruntergeladen werden.
* **Meilenstein 4 – Tyrianisierte PDF- & Druckausgabe (`@media print`):**
  * Implementierung von `print-sheet.css` und `print-sheet.js` (4-seitiger A4-Kernbogen mit Auto-Shrink `9pt → 6pt`, Überlauf-Fortsetzungsseite und optionalen 3×3-Kartenbögen für Zauber, Gegenstände und Merkmale).
  * *Akzeptanzkriterium:* Über den Druck-Button im Charakterbogen lässt sich ein sauber umgebrochenes, mehrseitiges DIN-A4-PDF ohne abgeschnittene Textrahmen erzeugen.
* **Meilenstein 5 – Vertraute & Begleiter (`d4t-companions.xml`):**
  * Einbindung von `d4t-companions.xml` in `DnD4Tyria.index` sowie Erweiterung des `RuleCollector` und der `StatEngine` um die isolierte Auswertung des `companion:*`-Namensraums (`companion:ac`, `companion:hp:max`, `companion:speed*`, `companion:proficiency`) und der verlinkten `Companion Trait`-/`Companion Action`-Elemente.
  * Ergänzung der Begleiter-Auswahl in `sheet-view.js` (gefiltert nach `<supports>Familiar</supports>` für *Vertrauten finden* bzw. `<supports>Familiar,Pact of the Chain</supports>` für den *Pakt der Kette* des Nebelrufers: *Schatten-Kobold*, *Fleischreißerin*, *Nebel-Wyrmling*, *Irrlicht*), inklusive `.dnd5e`-Serialisierung, Live-TP-Tracker im Spielmodus und optionalen 3×3-Begleiterkarten im Druck-Modul (`print-sheet.js`).
  * *Akzeptanzkriterium:* Ein Magier oder Nebelrufer kann seinen Vertrauten aus `d4t-companions.xml` auswählen, seine Werte und Fähigkeiten im Charakterbogen verwalten, den Charakter Aurora-kompatibel als `.dnd5e` exportieren und eine passende 3×3-Begleiterkarte drucken.
* **Meilenstein 6 – Vertraute, Tiergestalten & Beschwörungen (`d4t-companions.xml`):**
  * Einbindung von `d4t-companions.xml` in `DnD4Tyria.index` sowie Erweiterung des `RuleCollector` und der `StatEngine` um die isolierte Auswertung des `companion:*`-Namensraums (`companion:ac`, `companion:hp:max`, `companion:speed*`, `companion:proficiency`) und der verlinkten `Companion Trait`-/`Companion Action`-Elemente.
  * Implementierung der Vertrauten-Auswahl (`Familiar` & `Pact of the Chain`) und des **Wild-Shape-Overlay-Modus** für Druiden in `sheet-view.js` und `character-engine.js`, inklusive `.dnd5e`-Serialisierung, separatem Begleiter-/Tier-TP-Tracker und optionalen 3×3-Begleiter-/Tiergestalt-Karten im Druck-Modul (`print-sheet.js`).
  * Ergänzung eines Verbündeten-/Beschwörungs-Generators im Encounter-Viewer zur Verwaltung temporärer Mehrfach-Instanzen (z. B. *Tiere beschwören*) mit eigenen Healthbars und Touch-TP-Buttons.
  * *Akzeptanzkriterium:* Ein Magier oder Nebelrufer kann seinen Vertrauten aus `d4t-companions.xml` verwalten und als 3×3-Karte drucken; ein Druide kann per Klick in eine regelkonforme Tiergestalt wechseln (inkl. korrekter Hybrid-Berechnung von Attributen/Fertigkeiten und separaten Tier-TP); beschworene Kreaturen lassen sich im Encounter-Viewer als verbündete Instanzen tracken.
* **Meilenstein 7 – Erweiterung (Später):**
  * Ergänzung der Klassen-XMLs um Multiclassing-Regeln und Aktivierung der Mehrklassigkeit im Level-Up-Assistenten.
  