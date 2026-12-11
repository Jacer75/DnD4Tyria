# **Konzeptdokument: DnD4Tyria Web-Plattform**

## ***1\. Projekthintergrund & Ziele***

Das Projekt **DnD4Tyria** ist eine interaktive Webpräsenz, die das Setting von *Guild Wars 2* (Tyria) in das Regelsystem von *Dungeons & Dragons 5th Edition (D\&D 5e)* übersetzt. Die Plattform dient dem Spielleiter (DM) am Spieltisch als digitale Referenz und Werkzeug via Tablet, ist für die lokale Entwicklung optimiert und synchronisiert sich über GitHub.

### **1\. Weltenbau & Lore-Erweiterung (Tyria-Kompendium)**

* **Systematische Publikation:** Strukturierte Darstellung von zusätzlichem Lore-Material, das über das offizielle Guild Wars 2-Wissen hinausgeht.  
* **Detaillierung der Spielwelt:** Veröffentlichung von selbst erstellten Regionalkarten, Stadtbeschreibungen (z. B. das Flair und die Infrastruktur von Löwenstein) und kulturellen Details, um Tyria für ein Tabletop-Rollenspiel greifbar und lebendig zu machen.

  ### **2\. Publikation von Abenteuern & Kampagnen (Community-Fokus)**

* **Modularer Aufbau:** Sortierte und übersichtliche Veröffentlichung von selbst geschriebenen Mini-Kampagnen und Abenteuern.  
* **Shareability:** Die Aufbereitung erfolgt so sauber und zugänglich, dass andere Spielleiter die Kampagnen unkompliziert für ihre eigenen Runden adaptieren und nutzen können.

  ### **3\. Spielleiter-Werkzeuge & Design-Tools (DM-Infrastruktur)**

* **Encounter-Designer:** Bereitstellung von (teil-)automatisierten Werkzeugen direkt auf der Plattform, die den Prozess des Entwerfens, Ausbalancierens und Strukturierens neuer Begegnungen spürbar erleichtern.  
* **Handout- & Content-Generatoren:** Integration kleiner Hilfsprogramme (analog zum bestehenden Item-Handout-Tool), um Spielmaterialien schnell aus den XML-Daten zu generieren.

  ### **4\. Dynamische Fraktions- & Bestiariums-Verwaltung (Daten-Flexibilität)**

* **Kontextuelle Verknüpfung:** Erstellung von thematischen Fraktionsseiten (z. B. *Die Untoten Zhaitans*, *Die Charr-Legionen*), die sowohl die Hintergrundgeschichte als auch die spielmechanischen Werte vereinen.  
* **Modulare Statblocks:** Trennung von Lore und Mechanik. Ein Monster-Statblock wird einmalig zentral angelegt und kann dynamisch sowohl auf Fraktionsseiten als auch in konkreten Encounter-Beschreibungen eingebunden werden.

  ### **5\. Frontend-Modernisierung & Interaktivität (JS-Erweiterung)**

* **Optimierte Navigation:** Einsatz von JavaScript für eine flüssige, intuitive Nutzeroberfläche auf dem Tablet am Spieltisch (z. B. durch Instant-Suche und dynamische Filter für Zauber, Monster oder Items).  
* **Live-Betrieb am Spieltisch:** Aufbereitung encounter-spezifischer Informationen für den Spielleiter während der Session (z. B. interaktive Kampfanzeigen oder Zustands-Tracker).

  ### **6\. Datentreue & Technische Stabilität**

* **Aurora-Kompatibilität:** Strikte Beibehaltung und Isolation des bestehenden XML-Formats, das für die Synchronisation mit dem *Aurora Charakter-Builder* zwingend erforderlich ist.

## ***2\. Technische Infrastruktur & Workflow***

* **Entwicklungsumgebung:** Visual Studio Code (mit lokaler Vorschau / Live Server sowie Gemini Code Assist für die Entwicklung) und GitHub Desktop für die Synchronisation.  
* **Versionsverwaltung & Deployment:** Bereitstellung und Hosting über das **GitHub-Repository (GitHub Pages)** für den performanten Live-Abruf am Spieltisch via Tablet. Ermöglicht zudem das direkte Anspringen bestimmter Encounters per URL-Parameter / Routing direkt aus den Spielleiter-Vorbereitungsnotizen in Google Docs.  
* **Architektur:** Datenhaltung in strukturierten **XML-Dateien**. Visuelle Aufbereitung über eine **JavaScript-Rendering-Engine (Vanilla JS)**. XML-Daten werden via `fetch()` asynchron geladen, mittels `DOMParser` geparst, über JS-Module aggregiert und dynamisch in semantische HTML5-Templates injiziert. 

## ***3\. Finale Verzeichnisstruktur (Ziel-Zustand)***

### **Root-Ebene (/DnD4Tyria)**

* `/css`: Globale Stylesheets für das visuelle Design.  
* `(obsolet) /xslt`: Zentrale XSLT-Transformationsdateien für das HTML-Rendering. (obsolet)  
* `/tools`: Sprachunabhängige, JavaScript-basierte Web-Werkzeuge (z. B. Encounter-Designer, XML-zu-Handout-Konverter).  
* `/de`: Zentrale Inhaltsebene für alle deutschsprachigen Projektdaten.  
* `/js`: Zentrale Ablage für JS-Komponenten

  ### **Struktur des Inhaltsordners (/de)**

* **`/aurora`**  
  *Unverändert / Geschützt.* Enthält die offiziellen sowie angepassten XML-Dateien für den Aurora-Charakterplaner (wie Items/Ausrüstung, z. B. `d4t-items-gear-*.xml`) sowie exportierte Charakterbögen (`*.dnd5e`). Diese Dateien folgen strikt dem Aurora-XML-Schema und dienen als Single Source of Truth für beide Systeme (Aurora Builder & Web-Plattform).  
* **`/rules`**  
  *Strukturierte Zusammenfassung.* Bündelt die Zusatz-XML-Dateien für das Web-Rendering von Klassen (`/classes`), Völkern (`/races`) und Zaubersprüchen/Glyphen (`/spells`).  
* **`/world`**  
  *Das Tyria-Kompendium (Lore & Weltenbau).* Enthält alle XMLs für Städte, Regionalkarten, Detailbeschreibungen sowie die **`/factions` (Fraktionsseiten)**, die Lore-Einträge mit Monster-IDs verknüpfen.  
* **`/bestiary`**  
  *Das zentrale Archiv.* Beheimatet alle Custom-Monster-Statblocks in XML, gegliedert in thematische Cluster. Eine zentrale Manifest-Datei (`bestiary_manifest.xml`) fungiert als Single Source of Truth und listet sämtliche Bestiarium-Dateien auf, sodass keine redundante ID-Pflege notwendig ist.  
* **`/campaigns`**  
  *Die Abenteuer-Zentrale.* Hier liegen fertige Mini-Kampagnen und Module für die Community. *Hinweis: Persönliche, aktuelle Encounter-Vorbereitungen fließen direkt hier ein und werden im Laufe der Entwicklung als Module strukturiert.*

  ### **Namenskonventionen**

Datendateien folgen einer bestimmten Codierung (außer im Ordner /aurora), um Eindeutigkeit festzustellen.

de-rules-druid.xml

## ***4\. Schritt-für-Schritt-Entwicklungsplan (Meilensteine)***

Der spezialisierte Gem soll bei der Umsetzung in VS Code folgenden Phasen folgen:

### **Meilenstein 1: Ordner-Restrukturierung & Datenmigration**

1. Einrichten der neuen Verzeichnisstruktur unter `/de` (Erstellen von `/rules`, `/world`, `/bestiary`, `/campaigns`).  
2. Verschieben der bestehenden Klassen-, Rassen- und Zauber-XMLs in den neuen `/rules`\-Ordner  
3. Herauslösen der ersten Monster-Statblocks aus den alten Encountern und zentrales Abspeichern als Einzeldateien oder Sammel-XML im neuen `/bestiary`.

   ### **Meilenstein 2: Das Fraktions- und Bestiariums-System**

1. Definition des XML-Formats für Fraktionen unter `/world/factions` (Struktur für Lore \+ eine Liste von Monster-IDs aus dem Bestiarium).  
2. Schreiben oder erweitern von JavaScript-Komponenten zur Darstellung von Seiten und Statblock

   ### **Meilenstein 3: JavaScript-Injektion für Navigation & Filter**

1. Einbindung einer zentralen JavaScript-Datei für die `/rules`\- und `/bestiary`\-Seiten.  
2. Implementierung einer clientseitigen Echtzeit-Suche und Filterung (z. B. Filtern von Monstern nach CR oder Zaubern nach Level), ohne die Seite neu laden zu müssen.

   ### **Meilenstein 4: DM-Tools & Kampagnen-Strukturierung**

1. Entwicklung des *Encounter-Designers* unter `/tools`: Ein JS-Autorentool, das via `bestiary_manifest.xml` auf das gesamte Bestiarium zugreift, alle Encounter-Sektionen (Umgebung, Sonderregeln, Lair Actions, Taktik, Monster-Instanzen mit Alias/HP-Overrides) über Formulareingaben erfasst und daraus validen XML-Code zum Export/Download generiert.  
2. Ausarbeitung des Workflows, wie persönliche Spielabend-Vorbereitungen direkt im `/campaigns`\-Ordner so strukturiert werden, dass sie nahtlos als fertige Module veröffentlicht werden können.

## ***5\. Architektur der Seite***

### **Architektur-Regel (Modularität):**

UI-Komponenten (wie Zauber-Details, Item-Eigenschaften oder Statblock-Elemente) werden strikt modular aufgebaut. Teildarstellungen sind so zu gestalten, dass sie über JS-Includes/Imports oder über wiederverwendbare JavaScript-Funktionen in verschiedenen Kontexten (Listen, Detailseiten, Encounter-Tracker) deckungsgleich wiederverwendet werden können.

### **Prinzip der Modularisierten Daten-Aggregation (Thematische Cluster)**

Um eine optimale Wartbarkeit des Projekts in VS Code zu gewährleisten und gigantische, unübersichtliche XML-Dateien zu vermeiden, folgt die Plattform dem Prinzip der **thematischen Clusterung mit dynamischer Quellen-Verknüpfung**.

#### **1\. Die Datenebene (Thematische Repositories)**

Inhalte wie Monster-Statblocks werden im Verzeichnis `/bestiary` nicht in einer einzigen Mammut-Datei und auch nicht in hunderten Kleinstdateien abgelegt. Stattdessen werden sie in **thematischen Gruppendateien** (Clustern) gebündelt (z. B. `bestiary_zhaitan.xml`, `bestiary_charr.xml`). Jedes Element besitzt darin eine global eindeutige ID (z. B. `id="ID_D4T_MONSTER_RISEN_THRALL"`). Eine schlanke zentrale Verzeichnisdatei (`bestiary_manifest.xml`) verweist dabei gesammelt auf alle Cluster-Dateien (z. B. `<source href="bestiary_zhaitan.xml" />`). Die JavaScript-Engine lädt beim Start oder bei Bedarf alle gelisteten Dateien parallel via `Promise.all()` und indiziert sämtliche `<statblock id="...">`\-Knoten automatisch im Arbeitsspeicher (Single Source of Truth ohne doppelte ID-Pflege).

#### **2\. Die Präsentationsebene (Steuerungs-Dateien für Fraktionen & Encounter)**

Konsumierende Seiten – wie eine Fraktionsübersicht unter `/world` oder ein konkretes Abenteuerszenario unter `/campaigns` – fungieren als reine **Steuerungs- und Aggregationsdokumente**. Sie trennen den redaktionellen Inhalt (Lore, Raumbeschreibungen) strikt von den mechanischen Daten.

Der Aufbau dieser Steuerungs-Dateien folgt einem dreistufigen Muster:

1. **Meta/Content-Bereich:** Enthält die spezifischen Texte, Beschreibungen oder Karten-Verweise für die aktuelle Seite.  
2. **Datenquellen (`<sources>`):** Für Monster-Statblocks müssen keine manuellen Pfadangaben mehr gepflegt werden, da diese über den geladenen Bestiarium-Manifest-Cache aufgelöst werden. Für andere externe Datenquellen wie NPCs oder kampagnenspezifische Sonder-Repositories können über `<external href="..." />`\-Tags weiterhin optionale Quellen eingebunden werden.  
3. **Referenz-Liste (`<faction_monsters>` / `<encounter_monsters>`):** Listet über kompakte Referenz-Tags (z. B. `<monster_ref id="..." />`) auf, welche spezifischen IDs auf dieser Seite aktiv gerendert werden sollen. Die Auflösung der Daten erfolgt automatisch über das Bestiarium-Manifest.

### 

### **Kampagnen- & Szenenstruktur**

Die Plattform wird um ein hierarchisches Kampagnen-System erweitert, das der **Modularisierten Daten-Aggregation** folgt. Es trennt die dramaturgische Führung des Spielleiters (Lore, Atmosphäre, Struktur) strikt von den mechanischen Entitäten (Monster-Statblocks, NPC-Werten).

#### **1\. Verzeichnisstruktur und Dateitypen**

Die Organisation innerhalb des /de/campaigns/\-Verzeichnisses wird standardisiert:

* **/campaigns/\[kampagne\_name\]/campaign\_config.xml (Haupt-Steuerung):** Definiert die Metadaten der Kampagne (Stufenbereich, Kurzbeschreibung) und die strukturelle Aufteilung in Akte (\<act\>) und Kapitel (\<chapter\>) inklusive deren Dateipfade.  
* **/campaigns/\[kampagne\_name\]/chapter\_\[nummer\].xml (Kapitel-Aggregator):** Bündelt die Szenenabfolgen, injiziert die thematischen Repositories (Bestiarium, NPCs) und steuert den Story-Fluss.

#### **2\. Das dramaturgische Szenen-Konzept (nach Tschechow)**

Jedes Kapitel organisiert seinen Ablauf in einer sequentiellen Liste von Szenen (\<scene\>). Eine Szene kombiniert narrative Elemente mit dynamischen Markern:

* **Atmosphäre (\<atmosphere\>):** Ein bis zwei prägnante Schlagworte zur Definition der emotionalen Tonalität der Szene.  
* **Beschreibung (\<description\>):** Ein kompakter, spielleiterorientierter Überblick über das Setting und den Kernkonflikt der Szene.  
* **Charaktere (\<characters\>):** Übergang zu einer relationalen Struktur. NPCs werden nicht mehr statisch beschrieben, sondern analog zum Bestiarium über eine externe Datenquelle (/de/npcs/) mittels \<npc\_ref id="..." /\> referenziert. Die situative Haltung (mood) wird als Attribut übergeben.  
* **Verschiebungen (\<shifts\>):** Definition von subtilen, bedingten Veränderungen innerhalb der Szene (z. B. Reaktionen auf Spieleraktionen, verändertes NPC-Verhalten).  
* **Brüche (\<disruptions\>):** Radikale Wendepunkte, die das Szenen-Setup komplett verändern (z. B. plötzliche Hinterhalte, Umweltkatastrophen), oft als Trigger für einen gekoppelten Encounter.

#### **3\. Gestaffelte Würfelproben (\<skill\_checks\>)**

Zur Erhöhung der Übersichtlichkeit am Spieltisch werden Würfelproben strukturiert erfasst. Sie erlauben eine feingranulare Staffelung von Ergebnissen basierend auf dem erreichten Mindestwert (Difficulty Class / DC):

* Ein \<check\>\-Element definiert das geforderte Attribut oder die Fertigkeit (skill).  
* Untergeordnete \<tier dc="..." \>\-Knoten enthalten die exakten Informationen, die dem Spielleiter ab der entsprechenden Erfolgsschwelle zur Verfügung stehen (z. B. DC 10, DC 15, DC 20).

#### **4\. Encounter- & Sonderregel-Konzept (Steuerungs-Dateien mit externer Referenzierung)**

Begegnungen folgen dem Prinzip der **thematischen Entkopplung**. Ein Encounter kann entweder direkt eingebettet innerhalb einer Szene (\<encounter\> in `chapter_X.xml`) definiert werden oder als eigenständige Encounter-Steuerungsdatei (z. B. unter `/de/campaigns/[kampagne]/encounters/enc_[name].xml`) vorliegen. Über URL-Parameter (z. B. `?page=encounter&file=...`) können diese Begegnungen am Tablet blitzschnell über Verlinkungen direkt aus den Google-Docs-Session-Notizen aufgerufen werden.

Zur strukturierten Erfassung komplexer Kampfsituationen und Sonderregeln im XML gliedert sich ein Encounter in folgende Blöcke:

* **Umgebung (`<environment>`):** Beschreibt Terrain-Modifikatoren, Sichtverhältnisse, Deckung und Gefahrenzonen (z. B. schwieriges Gelände, dichter Nebel, giftige Dämpfe).  
* **Sonderregeln & Dynamiken (`<special_rules>`):** Spezifische Kampfmechaniken über `<rule title="..." trigger="...">` wie Runden-Timer, Ritual-Fortschrittsbalken, moralische Schwellenwerte für die Flucht oder eintreffende Verstärkungswellen.  
* **Lair Actions (`<lair_actions initiative="20">`):** Umgebungs- oder Boss-Effekte, die auf Initiative-Zählwert 20 automatisch ausgelöst werden.  
* **Taktik (`<tactics>`):** Verhaltensmuster, Zielpriorisierung und Rollenverteilung der feindlichen Einheiten.  
* **Beteiligte Monster (`<encounter_monsters>`):** Modulare Einbindung via `<monster_ref id="..." count="..." alias="..." hp_override="..." />` aus den thematischen Bestiarium-Dateien (`/de/bestiary/`). Ermöglicht individuelle Anpassungen für den spezifischen Kampf (z. B. benannte Anführer oder abweichende Trefferpunkte), ohne den Basis-Statblock zu verändern.  
* **Kampagnenspezifische NPCs (`<encounter_npcs>`):** Ermöglicht die direkte Einbettung vollständiger `<statblock>`\-Definitionen unmittelbar im Encounter-XML für einzigartige, kampagnenspezifische NPCs oder Bosse, die nicht in das globale Bestiarium (`/de/bestiary/`) aufgenommen werden sollen.

**Zwei Anwendungsmodi (Read-Only Live-Ansicht vs. Write/Export-Builder):**

* **Anwendungsmodus A: Encounter-Viewer (Live-Betrieb am Spieltisch):** Konsumiert eine fertige Encounter-XML-Datei (eingebettet in einer Szene oder eigenständig per URL-Parameter). Stellt Umgebung, Sonderregeln, Taktik und die referenzierten Monster-Statblocks (aufgelöst über das Bestiarium-Manifest) sowie eingebettete NPCs kompakt und übersichtlich für das Tablet dar – ergänzt um reine Client-Side-Sitzungshelfer (Initiativeliste, TP- und Zustands-Tracker pro Instanz). Der Tracker stellt pro individueller Monster-/NPC-Instanz (dynamisch erzeugt aus `count`) eine visuelle Lebenspunkte-Anzeige (**Healthbar**) sowie **Quick-Action-Buttons** für schnelle TP-Anpassungen (`-10`, `-5`, `-1`, `+1`, `+5`, `+10`) bereit, um eine fehlerfreie, tastaturfreie Einhand-/Touch-Bedienung am Tablet während des Gefechts zu gewährleisten. Verändert keine XML-Quelldateien.  
* **Anwendungsmodus B: Encounter-Builder (Vorbereitungs-Werkzeug unter `/tools`):** Ein eigenständiges Autoren- und Planungstool zur Vorbereitung vor dem Spielabend. Lädt den gesamten Bestiarium-Bestand über `bestiary_manifest.xml` (mit Suche/Filter nach Name, CR, Fraktion/Typ), stellt Eingabefelder für Metadaten (Titel, Schwierigkeit, Stufe), Umgebung, Sonderregeln (`<rule>`), Lair Actions, Taktik sowie Monster-Zuweisungen (`count`, `alias`, `hp_override`) bereit und generiert daraus validen Encounter-XML-Code zum Kopieren oder Herunterladen als `.xml`\-Datei (da GitHub Pages statisch gehostet ist und nicht direkt ins Repository schreiben kann). Optional kann bestehendes Encounter-XML zum Bearbeiten importiert werden.

**Vorteile dieser Entkopplung:**

* **Wiederverwendbarkeit:** Die Encounter- und Proben-Darstellung kann identisch auf Fraktionsseiten, in Weltbeschreibungen oder im eigenständigen *Encounter-Designer* verwendet werden.  
* **Wartbarkeit:** Änderungen am Design oder der Struktur von Kampfbegegnungen müssen nur an einer zentralen JS-Datei durchgeführt werden.  
* **JavaScript-Schnittstellen:** Im generierten HTML entstehen klare, isolierte UI-Komponenten. Dadurch können Vanilla-JS-Skripte (z. B. für interaktive DC-Dropdowns oder HP-Tracker auf dem Tablet) präzise und performant auf die entsprechenden CSS-Klassen zugreifen.

### **Item- & Charakter-Architektur (Aurora-XML-Integration)**

Zur vollständigen Verzahnung zwischen dem Charakter-Builder und der Web-Plattform integriert das System native Aurora-XML-Dateien für Ausrüstungsgegenstände und Charakterbögen. Die JavaScript-Engine bindet diese Datenbestände direkt ein und stellt sie für Compendien, Kampagnen-Module und Live-Sitzungsansichten bereit.

#### **A. Item-Datenmodell (Aurora \<elements\>-Schema)**

Das Datenformat für Items und Ausrüstung basiert auf dem etablierten Aurora-Schema:

* **Knotenstruktur:** Ein Root-Knoten `<elements>` umfasst Metadaten im `<info>`\-Block sowie beliebig viele `<element>`\-Definitionen.  
* **Element-Typen & IDs:** Relevante Typen umfassen `type="Item"`, `type="Magic Item"` und `type="Weapon"` mit standardisierten Präfixen (`ID_D4T_ITEM_*`, `ID_D4T_MAGIC_ITEM_*`, `ID_D4T_WEAPON_*`).  
* **Element-Aufbau:** Jedes Element führt Attribute (`name`, `type`, `source`, `id`), optionale `<supports>` (z. B. Wondrous Items, Rüstungsgruppen, Waffeneigenschaften), HTML-formatierte `<description>`\-Blöcke (Absätze für Lore und Spielmechanik/Funktion), strukturierte `<setters>` (`category`, `rarity`, `cost` mit `currency`, `weight` mit `lb`, Ausrüstungsslot wie `body`/`neck`/`ring`/`head`/`back`/`onehand`/`twohand`/`none`, `attunement="true"`, Ladungen/Recharge, Waffen-Schadensdaten) sowie optionale mechanische Regeln in `<rules>` (`<stat>`, `<grant>`).

**Parser-Anforderungen & Edge-Cases für die Implementierung:**

4. **Fehlertoleranz bei Typen & Seltenheit:** Normalisierung aller Gegenstandstypen (`Item`, `Magic Item`, `Weapon`) und Vereinheitlichung zweisprachiger Seltenheitsangaben (z. B. "Uncommon" / "Ungewöhnlich").  
5. **Attunement-Fallback:** Primäre Auswertung des Setters `<set name="attunement">true</set>`, mit Text-Fallback-Prüfung auf Formulierungen wie „Erfordert Einstimmung“ in Altbeständen.  
6. **ID-Eindeutigkeit & Duplikat-Schutz:** Bei identischen Element-IDs (z. B. `ID_D4T_ITEM_MEDAILLON_KRYTA`) fängt die Engine Duplikate ab, loggt eine Warnung und priorisiert den ersten gültigen Eintrag.  
7. **Item-Manifest (items\_manifest.xml):** Analoge Bündelung mehrerer Item-Dateien über eine zentrale Manifest-Datei zur performanten Initialisierung im Arbeitsspeicher.

#### **B. Charakterbogen-Integration (.dnd5e-Schema)**

Charakterbögen liegen als strukturierte XML-Dateien (`<character version="...">`) vor:

* **Metadaten & Darstellung:** Der Knoten `<display-properties>` liefert Kopfdaten (Name, Level, Klasse, Volk, Hintergrund, Porträt-Pfad).  
* **Charakter-Build (\<build\>):** Beinhaltet Stammdaten (`<input>`), Attributwerte (`<abilities>`), gewählte Spielelemente (`<elements>`), Zauberkonfigurationen (`<magic>`) sowie die Ausrüstung (`<equipment>`).  
* **Inventar-Verknüpfung:** In `<build><equipment>` ist jedes Item als `<item identifier="[UUID]" id="[ITEM_ID]" ... />` hinterlegt (mit Attributen wie `equipped="true"`, `location` und `amount`).  
* **Gesamtreferenz-Index (\<sum\>):** Führt alle aktiven Element-IDs des Charakters als flache Referenzliste (`<element type="..." id="..." />`) für eine effiziente Zustandsprüfung auf.  
* **Anforderungen für den Web-Renderer (Charakter-Viewer / Party-Übersicht):** Die Rendering-Engine liest die `.dnd5e`\-Datei ein, extrahiert Stammdaten, Attribute, Zauber und das Inventar und löst Item- und Zauber-IDs gegen den Manifest-Cache auf, um interaktive Tooltips und Detailkarten (Lore, Seltenheit, Slots, Boni) verzögerungsfrei am Spieltisch anzuzeigen.

## ***Spezifische Seiten-Renderer***

### **1\. Landing (Bereits definiert)**

* **Zweck:** Index- und Navigationsebene für Hauptkapitel (z. B. Startseite, Regeleinstieg, Kampagnenübersicht).  
* **Inhalt:** Teaser-Texte, Kategorie-Namen und Routing-Ziele.

  ### **2\. LoreRef (Vorschlag für deinen unbenannten Typ)**

* **Zweck:** Kombinierte Inhaltsseiten für Fraktionen, Regionen, Städte oder wichtige NSC-Profile.  
* **Inhalt:** Fließtext (Hintergrundgeschichte, Geografie, Kultur) gekoppelt mit einer Aggregationsschicht, die relevante Monster-Statblocks, Gegenstände oder Zaubersprüche über IDs aus den Repositories zieht.

  ### **3\. Scene (Erweiterung deiner "Szene")**

* **Zweck:** Narrativer Leitfaden für den Spielleiter während eines spezifischen Abenteuerabschnitts (z. B. "Der Hinterhalt im Finsterwald").  
* **Inhalt:** Raum- und Stimmungsbeschreibungen, Trigger-Ereignisse, Fertigkeitsüberprüfungen (Skill Checks) für die Spieler und direkte Querverweise zu Folgeszenen.

  ### **4\. Encounter (Live-Ansicht / Viewer)**

* **Zweck:** Taktische Live-Ansicht für den Kampf am Spieltisch.  
* **Inhalt:** Prominente Info-Boxen und Status-Banner oberhalb der Statblocks zur Anzeige von Umgebungsbedingungen, Sonderregeln, Timern und Lair-Action-Remindern (Initiative 20); eine interaktive Initiativeliste; dynamische Tracker für Trefferpunkte und Zustände pro individueller Monster- oder NPC-Instanz mit visueller **Healthbar** und **Quick-Action-Buttons** (`-10`, `-5`, `-1`, `+1`, `+5`, `+10`) für eine komfortable, tastaturfreie Touch-Bedienung am Tablet; sowie die vollständige Darstellung sowohl zentral referenzierter Bestiariums-Monster (`<encounter_monsters>`) als auch lokal eingebetteter NPC-Statblocks (`<encounter_npcs>`).

  ### **5\. Compendium (Ergänzung)**

* **Zweck:** Reine, filterbare Tabellen- oder Listendarstellungen für Nachschlagewerke.  
* **Inhalt:** Komplette Sammlungen von Zaubersprüchen, magischen Glyphen oder Ausrüstungsgegenständen. Dieser Typ steuert die clientseitige Echtzeit-Suche und Filterung, ohne Fließtext-Inhalte.

  ### **6\. Dashboard (Ergänzung)**

* **Zweck:** Die zentrale "DM-Zentrale" während der laufenden Spielsitzung.  
* **Inhalt:** Widgets für den schnellen Zugriff: Ein globaler Würfelgenerator, Kurzinformationen zum aktuellen Ruf-System der Spieler oder eine Schnellnotiz-Funktion.

  ### **7\. Klassen**

* Zweck: Anzeige und Navigation innerhalb einer Klasse.  
* Inhalt: Aufbereitete Daten aus der Aurora-Datei, sowie die spezifische Zauberliste der Klasse, damit man eine schnelle Referenz hat.

## **6\. Die Inhalts- und Navigationssteuerung (`content.xml`)**

Um eine strikte Trennung von Navigation, Seitenstruktur und den eigentlichen Inhalten zu gewährleisten, wird auf der Root-Ebene der jeweiligen Sprache (z. B. `/de`) eine zentrale Steuerungsdatei namens `content.xml` eingesetzt. Diese Datei fungiert als das „Skelett“ der Web-Plattform. Sie dient der JavaScript-Rendering-Engine als primäre Datenquelle, um sowohl das globale Navigationsmenü dynamisch aufzubauen als auch das clientseitige Routing der Anwendung zu steuern.

### **6.1 Funktion und Einsatzzwecke**

1. **Dynamischer Menü- und Navigationsaufbau:** Das Frontend liest die Datei beim Initialisieren der Seite ein und generiert automatisch die Navigationsleisten und Dropdown-Menüs. Über Steuerungs-Attribute wird entschieden, welche Seiten für den Nutzer sichtbar im Menü erscheinen sollen.  
2. **Clientseitiges Routing & Struktur-Überblick:** Die `content.xml` definiert die hierarchische Topologie der gesamten Website. Wenn ein Benutzer eine Seite aufruft, nutzt die JavaScript-Engine dieses Dokument, um den relativen Pfad (`href`) der echten Inhalts-XML-Datei zu ermitteln und diese asynchron via `fetch()` zu laden.  
3. **Klassifizierung des Seiten-Typs:** Jeder Eintrag deklariert einen spezifischen System-Typ. Dadurch weiß die Rendering-Engine bereits vor dem Laden der eigentlichen Inhaltsdaten, welcher spezialisierte Seiten-Renderer (z. B. `Landing`, `Compendium` oder `Scene`) für die Darstellung initialisiert werden muss.

### **6.2 Aufbau und Element-Struktur**

Die Datei verwendet eine intuitive, hierarchisch verschachtelte Baumstruktur. Das Root-Element `<site>` umschließt alle verfügbaren Routen. Die einzelnen Seiten werden durch `<page>`\-Knoten repräsentiert.

#### **Das `<page>`\-Element und seine Attribute:**

* **`id` (Eindeutiger Identifikator):** Ein systemweit einzigartiger String (z. B. `id="rules"`), der von JavaScript für das interne Routing, Zustandstracking und die Verknüpfung von Event-Handlern verwendet wird.  
* **`name` (Anzeigename):** Der im Frontend sichtbare Text (z. B. für den Menüeintrag oder den Seitentitel im Browser-Tab).  
* **`type` (Renderer-Klassifizierung):** Steuert die visuelle und funktionale Logik im Frontend. Er verweist direkt auf die im Konzept definierten *Spezifischen Seiten-Renderer* (wie `landing`, `compendium` oder `scene`).  
* **`href` (Dateipfad):** Der relative Pfad zur tatsächlichen XML-Datei, die die redaktionellen Inhalte, Story-Flows oder Regeldaten enthält.  
* **`showInMenu` (Sichtbarkeits-Flag):** Ein Boot-Wert (`true`/`false`), der festlegt, ob die Seite als anklickbarer Punkt im Hauptmenü generiert werden soll oder ob es sich um eine versteckte Unterseite handelt (z. B. eine spezifische Kampagnen-Szene), die nur über Verlinkungen innerhalb der App erreichbar ist.

### **6.3 Hierarchie und Verschachtelung**

Die physische Verschachtelung der `<page>`\-Elemente in der XML-Datei bildet direkt die logische Struktur der Website ab:

* **Hauptmenü-Ebenen (Root-Ebene):** Knoten direkt unterhalb von `<site>` (z. B. *Home*, *Regeländerungen*, *Welt (Lore)*) bilden die Hauptkategorien der Plattform.  
* **Untermenüs / Sub-Routen:** Wird ein `<page>`\-Knoten innerhalb eines anderen `<page>`\-Knotens platziert (wie *Klassen* innerhalb von *Regeländerungen*), erkennt die JavaScript-Engine diese Verwandtschaft. Sie rendert den Kind-Knoten automatisch als Dropdown-Element im Menü oder als hierarchischen Unterpunkt im jeweiligen Sektions-Überblick.

## ***Anhang: Codebeispiele und Datentemplates***

### **XML-Beispiel: Statblock**

| \<statblock name="NAME" id="ID\_D4T\_\[TYPE\]"\>  \<meta\>    \<size\>Mittel\</size\>    \<type\>Humanoid\</type\>    \<alignment\>neutral\</alignment\>    \<ac\>15\</ac\>    \<\!-- Rüstungsklasse des NSC \--\>    \<hp\>35 (6W8 \+ 6\)\</hp\>    \<\!-- Trefferpunkte inklusive Würfelangabe \--\>    \<speed\>9 m\</speed\>    \<\!-- Bewegungsrate in Metern \--\>    \<initiative\>\+2\</initiative\>    \<\!-- Finaler Initiativbonus, der direkt gewürfelt wird \--\>    \<senses\>Passive Wahrnehmung 10\</senses\>    \<\!-- Passive Sinne wie Wahrnehmung, ggf. ergänzt um Dunkelsicht etc. \--\>    \<languages\>Tyrianisch\</languages\>    \<\!-- Gesprochene Sprachen \--\>    \<challenge\>1\</challenge\>    \<\!-- Herausforderungsgrad \--\>    \<vulnerabilities\>Schlag\</vulnerabilities\>    \<\!-- Schadensempfindlichkeiten als Klartext \--\>        \<resistances\>Nekrotisch\</resistances\>    \<\!-- Schadensresistenzen als Klartext \--\>    \<immunities\>Gift\</immunities\>    \<\!-- Schadensimmunitäten \--\>    \<conditionImmunities\>Erschöpfung, Vergiftet\</conditionImmunities\>    \<\!-- Zustandsimmunitäten \--\>  \</meta\>  \<abilities\>    \<ability name="Str" score="12" bonus="+1"/\>    \<ability name="Dex" score="14" bonus="+2"/\>    \<ability name="Con" score="13" bonus="+1"/\>    \<ability name="Int" score="10" bonus="+0"/\>    \<ability name="Wis" score="11" bonus="+0"/\>    \<ability name="Cha" score="8" bonus="-1"/\>    \<\!-- Attributswerte mit explizitem Modifikator \--\>  \</abilities\>  \<\!-- Optional, wenn Saves vorhanden sind \--\>  \<saves\>    \<\!-- Rettungswürfe, falls der NSC darin geübt ist \--\>    \<\!-- Optional: \<save ability="Dex" bonus="+4"/\> \--\>  \</saves\>  \<\!-- Optional, wenn Skills vorhanden sind \--\>  \<skills\>    \<\!-- Fertigkeiten mit Bonus, z. B. Heimlichkeit, Wahrnehmung \--\>    \<\!-- Optional: \<skill name="Heimlichkeit" bonus="+4"/\> \--\>  \</skills\>  \<\!-- Optional, wenn Traits vorhanden sind \--\>  \<traits\>    \<\!-- Passive Eigenschaften oder dauerhafte Sonderregeln \--\>    \<\!-- Optional: \<trait name="Sonnenlichtempfindlichkeit"\>        \<description\>Solange sich der Wächter im Sonnenlicht befindet, hat er Nachteil bei Angriffswürfen sowie bei Weisheitswürfen (Wahrnehmung), die auf Sicht basieren.\</description\>    \</trait\> \--\>  \</traits\>  \<\!-- Optional, wenn Actions vorhanden sind. Nicht mit Attacks doppeln \--\>  \<actions\>    \<\!-- Normale Aktionen, die der NSC in seinem Zug ausführen kann \--\>    \<\!-- Optional: \<action name="Mehrfachangriff"\>      \<description\>Der NSC führt zwei Angriffe mit seiner Hauptwaffe aus.\</description\>    \</action\> \--\>  \</actions\>  \<attacks\>    \<\!-- Einzelne Angriffe mit Trefferbonus, Reichweite und Schaden \--\>    \<\!-- Optional: \<attack name="Kurzschwert"\>      \<type\>Nahkampf\</type\>      \<bonus\>+4\</bonus\>      \<range\>1,50m\</range\>      \<target\>ein Ziel\</target\>      \<damage\>5 (1W6 \+ 2\) Stichschaden\</damage\>    \</attack\> \--\>  \</attacks\>  \<\!-- Optional, wenn Reactions vorhanden sind \--\>  \<reactions\>    \<\!-- Reaktionen, die durch einen klaren Trigger ausgelöst werden \--\>    \<\!-- Optional: \<reaction name="Parieren"\>      \<description\>Der NSC addiert 2 zu seiner RK gegen einen Nahkampfangriff, den er sehen kann.\</description\>    \</reaction\> \--\>  \</reactions\>  \<\!-- Optional, wenn Legendäre Aktionen/Resistenzen vorhanden sind \--\>  \<legendary\>    \<resistances\>      \<resistance uses="3"\>        \<description\>          \<\!-- Regeltext der legendären Resistenz (z. B. automatisches Bestehen eines Rettungswurfs) \--\>        \</description\>      \</resistance\>    \</resistances\>    \<actions perRound="3"\>      \<intro\>        \<\!-- Allgemeine Erklärung, wie viele legendäre Aktionen der NSC hat             und wann sie eingesetzt werden dürfen \--\>      \</intro\>      \<action name="NAME DER AKTION" cost="1"\>        \<description\>          \<\!-- Effekt dieser legendären Aktion \--\>        \</description\>      \</action\>      \<\!-- Weitere legendäre Aktionen mit ggf. höheren Kosten \--\>    \</actions\>  \</legendary\>  \<\!-- Optional, wenn Zaubersprüche vorhanden sind \--\>  \<spellcasting\>    \<stat\>Cha\</stat\>    \<\!-- Zauberattribut \--\>    \<saveDC\>12\</saveDC\>    \<\!-- Rettungswurf-SG für Zauber \--\>    \<attackBonus\>\+4\</attackBonus\>    \<\!-- Angriffsbonus für Zauberangriffe \--\>    \<spelllist\>      \<\!-- Zauberliste mit ID, Zaubergrad und angezeigtem Namen \--\>      \<\!-- Optional: \<spell id="ID\_D4T\_SPELL\_FIRE\_BOLT" level="0"\>Feuerpfeil\</spell\> \--\>    \</spelllist\>    \<slots\>      \<\!-- Zauberplätze nach Grad, bsp \--\>      \<\!--       \<slot level="1" count="4"/\>      \<slot level="2" count="3"/\> \--\>    \</slots\>  \</spellcasting\>\</statblock\> |
| :---- |

### **XML-Beispiel: Zauberspruch**

| \<element name="NAME DES ZAUBERS (ENGLISCHER NAME)" type="Spell" source="DnD4Tyria" id="ID\_D4T\_SPELL\_\[ZAUBERNAME\_IN\_UPPERCASE\]"\>    \<supports\>        \<\!-- Kommagetrennte Liste der Klassen, die diesen Zauber nutzen können \--\>        \<\!-- z. B. Cleric, Wizard, Artificer, Druid \--\>    \</supports\>    \<description\>        \<p\>\<\!-- Der vollständige deutsche Beschreibungstext des Zaubers \--\>\</p\>        \<\!-- Optionale zusätzliche Absätze bei komplexeren Effekten \--\>        \<\!-- \<p\>Weiterer Text...\</p\> \--\>    \</description\>    \<setters\>        \<set name="keywords"\>\<\!-- Optionale Schlüsselwörter \--\>\</set\>        \<set name="level"\>\<\!-- Zaubergrad als Zahl, z. B. 0 für Zaubertricks, 1, 2, 3... \--\>\</set\>        \<set name="school"\>\<\!-- Magieschule auf Englisch: Abjuration, Conjuration, Divination, Enchantment, Evocation, Illusion, Necromancy, Transmutation \--\>\</set\>        \<set name="time"\>\<\!-- Zeitaufwand: 1 Aktion, 1 Bonusaktion, 1 Reaktion, 10 Minuten etc. \--\>\</set\>        \<set name="duration"\>\<\!-- Wirkungsdauer: Sofort, 1 Minute, Konzentration bis zu 10 Minuten, Bis aufgelöst etc. \--\>\</set\>        \<set name="range"\>\<\!-- Reichweite: Selbst (Self), Berührung (Touch), 9 m (30 feet), 18 m (60 feet) etc. \--\>\</set\>                \<\!-- Komponenten (true / false) \--\>        \<set name="hasVerbalComponent"\>\<\!-- true oder false \--\>\</set\>        \<set name="hasSomaticComponent"\>\<\!-- true oder false \--\>\</set\>        \<set name="hasMaterialComponent"\>\<\!-- true oder false \--\>\</set\>                \<\!-- Materialkomponenten-Klartext (nur ausfüllen, wenn hasMaterialComponent true ist) \--\>        \<set name="materialComponent"\>\<\!-- Beschreibung der Materialien, ggf. mit Goldwert und Verbrauchshinweis \--\>\</set\>                \<\!-- Zusätzliche Zauber-Eigenschaften (true / false) \--\>        \<set name="isConcentration"\>\<\!-- true oder false \--\>\</set\>        \<set name="isRitual"\>\<\!-- true oder false \--\>\</set\>    \</setters\>\</element\> |
| :---- |

### **XML-Beispiel: Kampagne**

| \<?xml version="1.0" encoding="UTF-8"?\>\<campaign id="ID\_D4T\_CAMPAIGN\_ASCALON" name="Schatten über Ascalon"\>    \<meta\>        \<description\>Eine Kampagne im von Geistern geplagten Ascalon, optimiert für Charaktere der Stufen 5-7.\</description\>        \<level\_range\>5-7\</level\_range\>    \</meta\>    \<\!-- Strukturierung in Akte und Kapitel \--\>    \<structure\>        \<act number="1" title="Das Erbe der Flammen-Legion"\>            \<chapter number="1" title="Ankunft in den Ruinen" href="act1\_chapter1.xml" /\>            \<chapter number="2" title="Das Flüstern der Statuen" href="act1\_chapter2.xml" /\>        \</act\>    \</structure\>\</campaign\> |
| :---- |

### **XML-Beispiel: Szene**

| \<?xml version="1.0" encoding="UTF-8"?\>\<chapter\_content id="ID\_D4T\_CAMP\_ASC\_A1C1"\>    \<sources\>        \<\!-- Datenquelle für NPCs analog zum Bestiary \--\>        \<external href="../../npcs/npcs\_ascalon.xml" /\>    \</sources\>    \<story\_flow\>        \<\!-- Neu: Allgemeiner, übergeordneter Text für die Kampagnenübersicht \--\>        \<summary\>            In diesem Kapitel untersuchen die Charaktere die Geisteraktivitäten am zerbrochenen Altar. Sie stoßen auf den rücksichtslosen Magier Vaelis und müssen entscheiden, ob sie sein riskantes Ritual unterstützen oder den drohenden Geistersturm abgewehrt wissen wollen.        \</summary\>        \<scene id="scene\_01" number="01" title="Der zerbrochene Altar"\>            \<atmosphere\>Melancholisch, Bedrohlich\</atmosphere\>            \<description\>Die Helden erreichen die Ruinen des Altars von Alten-Ascalon...\</description\>            \<characters\>                \<\!-- Neu: NPC-Referenzierung analog zu Monstern \--\>                \<npc\_ref id="ID\_D4T\_NPC\_VAELIS" mood="Rastlos, Arrogant" /\>            \</characters\>            \<\!-- Neu: Modulare Sektion für gestaffelte Würfelproben \--\>            \<skill\_checks\>                \<check skill="Investigation" dc\_primary="10"\>                    \<tier dc="10"\>Man bemerkt, dass die Runen am Altarboden absichtlich manipuliert und mit frischem Blut nachgezogen wurden.\</tier\>                    \<tier dc="15"\>Zusätzlich wird ersichtlich, dass die Frequenz der magischen Pulsation zunimmt \- das Konstrukt ist instabil.\</tier\>                    \<tier dc="20"\>Man erkennt die exakte Signatur von Vaelis' Amethyst-Fokus im Kern des Altars; er steuert die Überladung.\</tier\>                \</check\>            \</skill\_checks\>            \<shifts\>                \<shift title="Magische Resonanz"\>Wenn ein Charakter Vaelis mit der Manipulation konfrontiert...\</shift\>            \</shifts\>            \<disruptions\>                \<disruption title="Der Geistersturm"\>Sollten die Spieler versuchen...\</disruption\>            \</disruptions\>            \<encounter id="enc\_altar\_defense" title="Zorn der Ascalon-Geister" difficulty="Medium"\>                \<environment\>                    Trümmerfelder gelten als schwieriges Gelände. Dichter Geisternebel sorgt ab 18m für leichte Verschleierung. Der Altarbereich (3m Radius) strahlt nekrotische Kälte ab (1W4 Kälteschaden zu Rundenbeginn).                \</environment\>                \<special\_rules\>                    \<rule title="Ritual-Kollaps (Timer)" trigger="Ende Runde 4"\>                        Wurde der Fokus nicht deaktiviert, detoniert der Altar (3W6 Wucht \+ 3W6 Nekrotisch, DC 14 Dex save für halben Schaden).                    \</rule\>                    \<rule title="Verstärkungswelle" trigger="Hauptmann fällt"\>                        2x Risen Thrall erscheinen am Rand des Schreins als Nachzügler.                    \</rule\>                \</special\_rules\>                \<lair\_actions initiative="20"\>                    Auf Initiative 20 (verliert Gleichstände) löst der Schrein eine Schockwelle aus: Alle Kreaturen innerhalb von 6m müssen einen DC 12 Stärke-Rettungswurf bestehen oder werden 3m zurückgestoßen und fallen zu Boden.                \</lair\_actions\>                \<tactics\>Die Schnitter binden Nahkämpfer am Altar, während der geisterhafte Hauptmann gezielt Zauberwirker attackiert.\</tactics\>                \<encounter\_monsters\>                    \<monster\_ref id="ID\_D4T\_MONSTER\_ASCALON\_GHOST\_REAPER" count="2" alias="Ruinenwächter" /\>                    \<monster\_ref id="ID\_D4T\_MONSTER\_ASCALON\_GHOST\_CAPTAIN" count="1" alias="Hauptmann Althea (Elite)" hp\_override="58" /\>                \</encounter\_monsters\>            \</encounter\>        \</scene\>    \</story\_flow\>\</chapter\_content\> |
| :---- |

### **XML-Beispiel: Eigenständiger Encounter**

| \<?xml version="1.0" encoding="UTF-8"?\>\<encounter id="ID\_D4T\_ENC\_FLAMMEN\_HINTERHALT" title="Hinterhalt an der Geschmolzenen Brücke" difficulty="Hard" recommended\_level="6"\>        \<\!-- 1\. Optionaler Kurz-Kontext für den Spielleiter vor Kampfbeginn \--\>    \<intro\>        Die schmale Steinbrücke überspannt einen reißenden Magmastrom in den Ruinen von Diessa.         Sobald die Vorhut der Gruppe die Brückenmitte erreicht, brechen Schamanen der Flammen-Legion aus der Deckung hinter den verkohlten Säulen hervor.    \</intro\>    \<\!-- 2\. Umgebungsbedingungen & Terrain-Modifikatoren \--\>    \<environment\>        \<terrain\>            Die Brücke ist 3 Meter breit und gilt durch Geröll als schwieriges Gelände.             Verkohlte Säulen an den Brückenköpfen bieten halbe Deckung (+2 RK und Geschicklichkeits-Rettungswürfe).        \</terrain\>        \<lighting\>            Helles Licht im Radius von 9 Metern um den Magmastrom, dahinter dämmriges Licht durch aufsteigenden Ruß und Rauch.        \</lighting\>        \<hazard\>            Magmastrom: Jede Kreatur, die in die Lava gestoßen wird oder ihren Zug dort beginnt, erleidet 6W10 Feuerschaden.        \</hazard\>    \</environment\>    \<\!-- 3\. Encounter-spezifische Sonderregeln & Dynamiken \--\>    \<special\_rules\>        \<rule title="Instabile Brückenpfeiler" trigger="Runde 2 \&amp; Runde 4 (Rundenende)"\>            Die Hitze lässt den alten Stein bersten. Ein 3-Meter-Abschnitt der Brücke stürzt ein (vom Spielleiter markiert).             Kreaturen auf diesem Feld müssen einen Geschicklichkeits-Rettungswurf (SG 14\) bestehen, um sich an die Kante zu retten, oder sie stürzen in die Lava.        \</rule\>        \<rule title="Verstärkung aus den Tunneln" trigger="Sobald Ignis (Schamane) unter 50% TP fällt"\>            Am südlichen Brückenkopf erscheinen zu Beginn der nächsten Runde 2x Niederer Feuerelementar als Verstärkung.        \</rule\>        \<rule title="Rückzugs-Moral" trigger="Ignis fällt und max. 1 Gegner übrig"\>            Die überlebenden Legionäre versuchen sofort, sich durch die Rauchschwaden in die nördlichen Katakomben zurückzuziehen.        \</rule\>    \</special\_rules\>    \<\!-- 4\. Lair Actions (Umgebungs- oder Boss-Effekte auf Initiative 20\) \--\>    \<lair\_actions initiative="20"\>        Auf Initiative 20 (verliert Gleichstände) schießt eine Eruptionsfontäne aus dem Magmastrom hoch:         Bis zu zwei Kreaturen auf der Brücke müssen einen Konstitutions-Rettungswurf (SG 13\) ablegen.         Bei Misserfolg erleiden sie 2W6 Feuerschaden und sind bis zum Ende ihres nächsten Zuges durch Asche geblendet.    \</lair\_actions\>    \<\!-- 5\. Taktik & Zielpriorisierung \--\>    \<tactics\>        Die Legionäre blockieren die Brückenenden mit Schildwall-Formationen, um die Gruppe auf der bröckelnden Brücke einzukesseln.         Ignis bleibt hinter den Säulen in Deckung und nutzt Stoß-Effekte, um schwer gerüstete Nahkämpfer an den Brückenrand zu drängen.    \</tactics\>    \<\!-- 6\. Modulare Monster-Referenzen aus den eingebundenen Bestiarien \--\>    \<encounter\_monsters\>        \<\!-- Standard-Gegner mit Instanz-Zähler (für den Multi-TP-Tracker auf dem Tablet) \--\>        \<monster\_ref id="ID\_D4T\_MONSTER\_FLAME\_LEGION\_WARRIOR" count="3" alias="Flammen-Schildwache" /\>                \<\!-- Benannter Anführer mit angepassten Trefferpunkten \--\>        \<monster\_ref id="ID\_D4T\_MONSTER\_FLAME\_LEGION\_SHAMAN" count="1" alias="Flammensprecher Ignis (Anführer)" hp\_override="68" /\>                \<\!-- Verstärkung (optional vorab mit loaded="false" oder als Reserve markierbar) \--\>        \<monster\_ref id="ID\_D4T\_MONSTER\_LESSER\_FIRE\_ELEMENTAL" count="2" alias="Magma-Funke (Verstärkung)" /\>    \</encounter\_monsters\>    \<\!-- 7\. Optionale kampagnenspezifische NPCs (direkt eingebettete Statblocks, nicht im globalen Bestiarium) \--\>    \<encounter\_npcs\>        \<\!-- \<statblock name="Kampagnen-NPC" id="ID\_D4T\_NPC\_CUSTOM"\>...\</statblock\> \--\>    \</encounter\_npcs\>\</encounter\> |
| :---- |

### **XML-Beispiel: Bestiarium-Manifest (bestiary\_manifest.xml)**

| \<?xml version="1.0" encoding="UTF-8"?\>\<bestiary\_manifest\>    \<source href="bestiary\_flame\_legion.xml" /\>    \<source href="bestiary\_elementals.xml" /\>    \<source href="bestiary\_ghosts.xml" /\>    \<source href="bestiary\_inquest.xml" /\>\</bestiary\_manifest\> |
| :---- |

### **XML-Beispiel: Item / Magischer Gegenstand (Aurora-Schema)**

| \<?xml version="1.0" encoding="UTF-8"?\>\<elements\>    \<info\>        \<name\>DnD4Tyria Items \&amp; Ausrüstung\</name\>        \<author\>DnD4Tyria Team\</author\>        \<update version="1.0.0"\>            \<file name="d4t-items-gear.xml" url="https\://raw.githubusercontent.com/dnd4tyria/de/aurora/d4t-items-gear.xml" /\>        \</update\>    \</info\>    \<element name="Medaillon von Kryta" type="Magic Item" source="DnD4Tyria" id="ID\_D4T\_MAGIC\_ITEM\_MEDAILLON\_KRYTA"\>        \<supports\>ID\_INTERNAL\_ITEM\_TYPE\_WONDEROUS\_ITEM\</supports\>        \<description\>            \<p\>Ein filigran gearbeitetes Amulett aus königlichem Kryta-Silber, besetzt mit einem blauen Saphir.\</p\>            \<p\>Solange du dieses Medaillon trägst und eingestimmt bist, erhältst du einen Bonus von \+1 auf Rettungswürfe gegen Zauber.\</p\>        \</description\>        \<setters\>            \<set name="category"\>Wondrous Items\</set\>            \<set name="rarity"\>Rare\</set\>            \<set name="cost" currency="gp"\>2500\</set\>            \<set name="weight" lb="1"\>1 lb.\</set\>            \<set name="slot"\>neck\</set\>            \<set name="attunement"\>true\</set\>        \</setters\>        \<rules\>            \<stat name="saving-throw:magic" value="1" bonus="bonus" equipped="true" /\>        \</rules\>    \</element\>\</elements\> |
| :---- |

### **XML-Beispiel: Charakter-Inventar & Element-Referenz (.dnd5e-Auszug)**

| \<?xml version="1.0" encoding="UTF-8"?\>\<character version="5"\>    \<build\>        \<\!-- Ausrüstungsliste mit Standort und UUIDs \--\>        \<equipment\>            \<item identifier="a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d" id="ID\_D4T\_MAGIC\_ITEM\_MEDAILLON\_KRYTA" equipped="true" location="Neck" amount="1" /\>            \<item identifier="b2c3d4e5-f6a7-8b9c-0d1e-2f3a4b5c6d7e" id="ID\_INTERNAL\_WEAPON\_LONGSWORD" equipped="true" location="Primary Hand" amount="1" /\>        \</equipment\>    \</build\>    \<\!-- Flache Liste aller aktiven Element-Referenzen des Charakters \--\>    \<sum\>        \<element type="Magic Item" id="ID\_D4T\_MAGIC\_ITEM\_MEDAILLON\_KRYTA" /\>        \<element type="Proficiency" id="ID\_INTERNAL\_PROFICIENCY\_WEAPON\_MARTIAL" /\>    \</sum\>\</character\> |
| :---- |

