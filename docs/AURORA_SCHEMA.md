# Technische Spezifikation: Aurora Builder XML-Schema & Regel-Engine (`DnD4Tyria`)

Diese Spezifikation dokumentiert das Reverse-Engineering der internen Datenstruktur und Berechnungslogik des D&D-5e-Charakterplaners **Aurora Builder** auf Basis der im Workspace vorliegenden Dateien:

- **Charakter-Instanz (Referenzfall):** `Salvus_Ohnsarg_Lvl8.dnd5e` (Salvus Ohnsarg, Mensch, Kleriker Stufe 8, Domäne des Lebens, Akolyth)
- **Quell-Definitionen:** `de/aurora/` (insbesondere `DnD4Tyria.index`, `d4t-source.xml`, `races/d4t-race-human.xml`, `classes/d4t-class-cleric.xml`, `backgrounds/d4t-background-acolyte.xml`, `d4t-feats.xml`, `d4t-languages.xml`, `d4t-spells.xml`, `d4t-skills.xml` sowie `items/d4t-items-*.xml`)

Stellen, deren exakte Semantik sich aus dem vorliegenden Beispiel-Charakter und den lokalen Quell-XMLs nicht abschließend belegen lässt, sind explizit mit `[OFFEN / EDGE-CASE]` gekennzeichnet.

---

## 1. Anatomie der `.dnd5e`-Charakterdatei

Eine `.dnd5e`-Datei ist eine UTF-8-kodierte XML-Datei mit dem Wurzelknoten `<character>`. Sie speichert sowohl die Benutzereingaben und getroffenen Regel-Entscheidungen als auch abgeleitete/gecachte Ansichtsdaten (Vorschau-Metadaten, flache Element-Summe, vorberechnete Angriffe und Zauberlisten).

### 1.1 Exakter XML-Baum (Überblick)

```text
<character version="1.0.3" preview="false">
├── <information>                    # Datei-/Verwaltungsmetadaten (Gruppe, Attribut-Generierungsmodus)
├── <display-properties>             # Gecachte Vorschau-Metadaten für die Charakter-Übersicht + Portrait (Base64)
├── <build>                          # Autoritative Charakter-Daten
│   ├── <input>                      # Manuelle Texte, Erfahrung, Angriffs-Einträge, Währung, Notizen
│   │   ├── <name>, <gender>, <player-name>, <experience>
│   │   ├── <attacks>                # Vorkalkulierte bzw. manuelle Angriffseinträge
│   │   ├── <backstory>, <background-trinket>, <background-traits|ideals|bonds|flaws>
│   │   ├── <background><feature>    # Kopierter Text des Hintergrund-Merkmals
│   │   ├── <organization>           # Name, Symbol, Verbündete
│   │   ├── <additional-features>
│   │   ├── <currency>               # Münzen (cp/sp/ep/gp/pp), Freitext-Ausrüstung & Schätze
│   │   ├── <notes>                  # Zweispaltige Notizen (column="left"|"right")
│   │   └── <quest>
│   ├── <appearance>                 # Physische Beschreibung & lokaler Portrait-Pfad
│   ├── <abilities>                  # Rohe Basis-Attributswerte (VOR Rassen-/ASI-Boni)
│   ├── <elements>                   # Hierarchischer Entscheidungs- & Kaskadenbaum (Stufen, Optionen, aktive Items)
│   ├── <defenses>                   # Bedingte Verteidigungen (<conditional>)
│   ├── <companion>                  # Begleiter-Daten (Attribute, Rettungswürfe, Fertigkeiten, Portrait)
│   ├── <equipment>                  # Vollständiges Inventar inkl. Lagerorte (<storage>), Ausrüstungs-/Einstimmungsstatus
│   ├── <sum>                        # Flache Liste aller aktuell aktiven Element-IDs (Deduplizierungs-/Schnellzugriffsebene)
│   └── <magic>                      # Aufgelöste Spellcasting-Blöcke (Zauberplätze, Zaubertricks, Zauberliste, DC, Angriff)
└── <sources>
    └── <restricted>                 # Gesperrte Quellen (<source>) und deaktivierte Element-IDs (<element>)
```

> **Architektur-Hinweis zu `<display-properties>`:** Die Knoten unter `<display-properties>` dienen in Aurora nur als Cache für die Charakterliste. Bei `Salvus_Ohnsarg_Lvl8.dnd5e` ist `<display-properties><archetype>` beispielsweise **leer**, obwohl der Charakter im `<build>` eindeutig `ID_D4T_ARCHETYPE_LIFEDOMAIN` gewählt hat. Ein Parser muss sich daher immer auf `<build>` stützen, niemals auf `<display-properties>`.

---

### 1.2 Vollständige Übersicht aller XML-Tags & Attribute in `Salvus_Ohnsarg_Lvl8.dnd5e`

#### Wurzel, Metadaten & Vorschau

| XML-Pfad | Attribute | Inhalt / Beispielwert | Bedeutung |
| :--- | :--- | :--- | :--- |
| `<character>` | `version` (`"1.0.3"`), `preview` (`"false"`) | Kindelemente | Wurzelknoten; Dateiformat-Version und Vorschau-Flag (`[OFFEN / EDGE-CASE]`: genaue Bedeutung von `preview="true"`). |
| `<information>/<group>` | – | `"SC Level 8"` | Ordner-/Gruppenname im Aurora-Charakterbrowser. |
| `<information>/<generationOption>` | – | `"2"` | Gewählte Methode zur Attributs-Generierung. Salvus' Basiswerte (`15, 14, 13, 12, 10, 8`) entsprechen exakt dem 5e Standard Array (`2` = Standard Array). `[OFFEN / EDGE-CASE]`: Vollständige Enum-Zuordnung der übrigen Integer-Werte (z. B. Roll/Point-Buy) steht nicht in der XML. |
| `<display-properties>` | `favorite` (`"false"`) | `<name>`, `<race>`, `<class>`, `<archetype>`, `<background>`, `<level>`, `<portrait>` | Gecachte Übersichtsdaten für das GUI. |
| `<display-properties>/<portrait>` | – | `<companion>`, `<local>`, `<base64>` | Lokaler Dateipfad und eingebettetes PNG-Portrait als CDATA-Base64-String. |

#### Benutzereingaben, Aussehen & Basis-Attribute (`<build>`)

| XML-Pfad | Attribute | Inhalt / Beispielwert | Bedeutung |
| :--- | :--- | :--- | :--- |
| `<build>/<input>` | – | `<name>`, `<gender>`, `<player-name>`, `<experience>` (`34000`) | Grundlegende Charakter-Stammdaten. |
| `<input>/<attacks>/<attack>` | `identifier`, `name`, `range`, `attack`, `damage`, `displayed`, `ability` | `<description>` (CDATA) | Gespeicherte Angriffskarten für den Charakterbogen. Wenn `identifier` einer Item-UUID aus `<equipment>` entspricht (z. B. `492c7000-...` für `Sylvari-Streitkolben`), wird der Angriff aus der Waffe abgeleitet; bei `identifier=""` (z. B. `Streitkolben (Mace)` mit `+3 vs AC`) handelt es sich um einen manuellen bzw. verwaisten Eintrag ohne Live-Neuberechnung. |
| `<input>/<backstory>`, `<background-trinket>`, `<background-traits\|ideals\|bonds\|flaws>` | – | Freitext / CDATA | Charakter-Hintergrundgeschichte und ausgewählte/editierte Rollenspiel-Eigenschaften. |
| `<input>/<background>/<feature>` | `name` (`"Schutz der Gläubigen"`) | `<description>` (CDATA) | Auf den Bogen kopierte Beschreibung des Hintergrund-Merkmals. |
| `<input>/<organization>` | – | `<name>`, `<symbol>`, `<allies>` | Zugehörige Organisation und Verbündete. |
| `<input>/<additional-features>` | – | CDATA | Manuell ergänzte Sondermerkmale. |
| `<input>/<currency>` | – | `<copper>`, `<silver>`, `<electrum>`, `<gold>`, `<platinum>`, `<equipment>`, `<treasure>` | Geldbeutel (jeweils Ganzzahlen) sowie Freitext-Felder für zusätzliche Ausrüstung/Schätze. |
| `<input>/<notes>/<note>` | `column` (`"left"` \| `"right"`) | Text | Zweispaltige Charakter-Notizen. |
| `<input>/<quest>` | – | Text | Aktuelle Quest-Notiz. |
| `<build>/<appearance>` | – | `<portrait>`, `<age>` (`19`), `<height>` (`1,70m`), `<weight>` (`90kg`), `<eyes>`, `<skin>` (`hell`), `<hair>` (`Glatze`) | Äußeres Erscheinungsbild. |
| `<build>/<abilities>` | `available-points` (`"15"`) | `<strength>` (`12`), `<dexterity>` (`8`), `<constitution>` (`14`), `<intelligence>` (`10`), `<wisdom>` (`15`), `<charisma>` (`13`) | **Rohe Basis-Attribute** vor Anwendung von Rassen- und ASI-`<stat>`-Regeln. `[OFFEN / EDGE-CASE]`: Bedeutung des Attributs `available-points="15"` bei Standard Array (vermutlich ungenutzter Point-Buy-Rest/Default). |

#### Element-Baum (`<elements>`), Verteidigung, Begleiter, Ausrüstung, Summe & Magie

| XML-Pfad | Attribute | Inhalt / Beispielwert | Bedeutung |
| :--- | :--- | :--- | :--- |
| `<build>/<elements>` | `level-count` (`"8"`), `registered-count` (`"34"`) | Hierarchie aus `<element>`-Knoten | Vollständiger Entscheidungs- und Grant-Baum. `level-count` = Gesamtstufe, `registered-count` = Anzahl der `<element>`-Knoten mit `registered`-Attribut (inkl. leerer/unbelegter Slots; in Salvus' Datei exakt 25 Knoten mit `registered`-Attribut – `[OFFEN / EDGE-CASE]`: Differenz zwischen `registered-count="34"` und 25 `registered`-Attributen im Baum deutet darauf hin, dass Aurora ggf. auch interne/indirekte Registrierungen oder verdeckte Slots zählt). |
| `<elements>//<element>` (Grant-Knoten) | `type`, `name`, `id`, optional `rndhp` | Kind-`<element>`-Knoten | Automatisch gewährtes Element (z. B. `ID_LEVEL_1`, `ID_INTERNAL_OPTION_ALLOW_FEATS`, `ID_D4T_FEATURE_HUMAN_INDOMITABLE_WILL`, `ID_D4T_ITEM_ARMOR_HEAVY_CHAIN_MAIL`). Das Attribut `rndhp="8,5,6,..."` auf `ID_LEVEL_1` enthält 20 vorab gewürfelte Trefferwürfel-Ergebnisse für Stufe 1–20. |
| `<elements>//<element>` (Selection-Knoten) | `type`, `name`, `requiredLevel`, `checksum`, `registered`, optional `number`, optional `isList` | Kind-`<element>`-Knoten oder Listentext | Repräsentiert einen `<select>`-Slot und die darin getroffene Nutzerentscheidung (siehe Abschnitt 1.3). |
| `<build>/<defenses>/<conditional>` | – | Leer bei Salvus | `[OFFEN / EDGE-CASE]`: Container für manuelle oder bedingte Resistenzen/Immunitäten; in der Beispieldatei leer. |
| `<build>/<companion>` | `name` (`""`) | `<attributes>`, `<saves>/<save ability="...">`, `<skills>/<skill name="...">`, `<portrait location="local">` | Standard-Datenblock für Begleiter/Vertraute (bei Salvus unbenutzt, mit Defaultwerten `10` bzw. `0`). |
| `<build>/<equipment>/<storage>` | `name` (`"#1"`, `"#2"`) | – | Definierte Lagerorte/Container. `[OFFEN / EDGE-CASE]`: Zuordnung eines `<item>` zu einem `<storage>` (z. B. via Attribut `storage`) tritt bei Salvus nicht auf. |
| `<build>/<equipment>/<item>` | `identifier` (UUID), `name`, `id`, optional `amount`, optional `sidebar` (`"true"`) | `<equipped [location="..."]>`, `<attunement>`, `<details card="true">(<name>, <notes>)</details>` | Inventareintrag. `identifier` ist eine eindeutige Instanz-UUID (referenziert von `<attacks>/<attack>`). `<equipped location="Armor\|Primary Hand\|Secondary Hand">true</equipped>` bzw. `<equipped>true</equipped>` steuert das Ausgerüstet-Sein; `<attunement>true</attunement>` die Einstimmung. `sidebar="true"` blendet das Item in Auroras Schnellzugriff ein; `card="true"` aktiviert den Druck als Item-Karte. |
| `<build>/<sum>` | `element-count` (`"112"`) | 112 flache `<element type="..." id="..."/>`-Knoten | Flache Gesamtmenge aller aktuell aktiven Elemente (Optionen, Levels, System-Grants, Rasse, Klasse, Domäne, Features, Proficiencies, bekannte Zaubertricks/Domänenzauber sowie **nur** ausgerüstete oder eingestimmte Items). |
| `<build>/<magic>/<spellcasting>` | `name` (`"Kleriker"`), `ability` (`"Wisdom"`), `attack` (`"6"`), `dc` (`"14"`), `source` (`"ID_D4T_CLASS_FEATURE_CLERIC_SPELLCASTING"`) | `<slots>`, `<cantrips>`, `<spells>` | Aufgelöster Zauberwirker-Block pro Klasse/Quelle. |
| `<spellcasting>/<slots>` | `s1`..`s9` (`s1="4" s2="3" s3="3" s4="2" s5="0"...`) | – | Verfügbare Zauberplätze pro Zaubergrad 1–9. |
| `<spellcasting>/<cantrips>/<spell>` | `name`, `level` (`"0"`), `id` | – | Bekannte Zaubertricks. |
| `<spellcasting>/<spells>/<spell>` | `name`, `level`, `id`, optional `prepared`, `always-prepared`, `known` | – | Alle für den Kleriker auf Stufe 8 zugänglichen Zauber der Grade 1–4. Domänenzauber tragen `prepared="true" always-prepared="true" known="true"`; regulär verfügbare Klerikerzauber der Grade 1–4 stehen ohne `prepared`-Attribut darin (weil Salvus im Beispiel noch keine tägliche Auswahl angehakt hat). |
| `<sources>/<restricted>` | – | 38 `<source id="...">Name</source>` + 16.341 `<element>ID_...</element>` | Blacklist deaktivierter Regelbücher (WotC/PHB/AL etc.) und aller darin enthaltenen Element-IDs, damit bei der Charaktererstellung in DnD4Tyria nur die eigenen `ID_D4T_*`-Inhalte angeboten werden. |

---

### 1.3 Speicherung von Nutzerentscheidungen & Level-Verlauf

Aurora Builder unterscheidet in `<build>/<elements>` strikt zwischen **automatisch gewährten Elementen** (besitzen `id="..."`) und **Auswahl-Slots** (besitzen `registered="..."` und `checksum="..."`):

1. **Verknüpfung einer Auswahl (`<select>` → `<element registered="...">`):**
   - `name`: Entspricht dem `name`-Attribut des auslösenden `<select>`-Tags (z. B. `"Göttliche Domäne"`).
   - `type`: Der erlaubte Elementtyp (z. B. `"Archetype"`, `"Feat"`, `"Spell"`, `"Language"`, `"Class Feature"`).
   - `requiredLevel`: Die Stufe, ab der diese Auswahl freigeschaltet wird (z. B. `requiredLevel="4"` für den 4. Zaubertrick oder die Stufe-4-Verbesserungsauswahl).
   - `number`: Bei Mehrfachauswahlen (`number="2"` oder `number="3"` im `<select>`) wird für jeden einzelnen Slot ein eigener `<element>`-Knoten mit laufendem 1-basiertem Index (`number="1"`, `number="2"`, ...) erzeugt.
   - `checksum`: 8-stelliger Hex-Hash (z. B. `checksum="da6c988e"`), der den Auswahl-Slot eindeutig an die Ursprungs-Regel bindet. `[OFFEN / EDGE-CASE]`: Der exakte Hash-Algorithmus (vermutlich CRC32 über Regel-Signatur/Pfad) lässt sich aus den XML-Dateien allein nicht rekonstruieren; für einen eigenen Parser reicht jedoch die Kombination aus Eltern-Element + `type` + `name` + `requiredLevel` + `number`.
   - `registered`: Enthält die gewählte Element-ID (z. B. `registered="ID_D4T_ARCHETYPE_LIFEDOMAIN"`) oder `""`, falls ein (optionaler) Slot leer gelassen wurde (z. B. `Variantes Merkmal`, `Alignment`, `Deity`).

2. **Verschachtelte Entscheidungsketten (Beispiel Subklasse, Skills & ASI/Talente):**
   - **Subklasse (Domäne):** Unter `ID_D4T_CLASS_CLERIC` liegt `ID_D4T_CLASS_FEATURE_CLERIC_DIVINEDOMAIN`, darin `<element type="Archetype" name="Göttliche Domäne" requiredLevel="1" checksum="da6c988e" registered="ID_D4T_ARCHETYPE_LIFEDOMAIN">`. Alle von der Domäne gewährten Zauber und Merkmale (Stufe 1–8) hängen direkt als Kindknoten darin.
   - **Klassen-Fertigkeiten:** `ID_D4T_CLASS_FEATURE_CLERIC_PROFICIENCIES` öffnet zwei Slots (`number="1"` → `ID_D4T_CLERIC_PROFICIENCY_MEDICINE`, `number="2"` → `ID_D4T_CLERIC_PROFICIENCY_PERSUASION`), die ihrerseits die System-Proficiencies `ID_PROFICIENCY_SKILL_MEDICINE` und `ID_PROFICIENCY_SKILL_PERSUASION` als Kindknoten gewähren.
   - **Ability Score Improvements (ASI) & Talente:** In DnD4Tyria implementiert `ID_D4T_CLASS_FEATURE_CLERIC_ABILITYSCOREIMPROVEMENT` eine zweistufige Auswahl:
     - Stufe 4 (`requiredLevel="4"`): Wahl zwischen `ID_D4T_IMPROVEMENT_OPTION_ABILITY_SCORE_CLERIC_4` und `ID_D4T_IMPROVEMENT_OPTION_FEAT_CLERIC_4`. Salvus wählte Letzteres → Kindknoten `<element type="Feat" name="Ausgewähltes Talent (Kleriker 4)" requiredLevel="1" registered="ID_D4T_FEAT_TOUGH"/>`.
     - Stufe 8 (`requiredLevel="8"`): `ID_D4T_IMPROVEMENT_OPTION_FEAT_CLERIC_8` → Kindknoten `registered="ID_D4T_FEAT_SHIELDMASTER"`.
     - Bei Wahl einer Attributssteigerung würden stattdessen zwei Slots `type="Ability Score Improvement"` (`number="1"` und `number="2"`) mit z. B. `ID_D4T_FEAT_ASI_WISDOM` registriert.
   - **Textlisten (`isList="true"`):** Bei `<select type="List">` (z. B. `Personality Trait`, `Ideal`, `Bond`, `Flaw` im Hintergrund Akolyth) trägt der Knoten `isList="true"`, `registered` enthält die numerische `<item id="...">` (z. B. `registered="3"`), und der Textinhalt des Elements speichert den ausgewählten Satz direkt im XML.

3. **Level-Verlauf (Einklassig vs. Multiclass):**
   - Alle 8 Stufen erscheinen als Top-Level-Knoten unter `<elements>`: `ID_LEVEL_1` bis `ID_LEVEL_8`.
   - Bei einem **einklassigen Charakter** wie Salvus hängen Rasse, Klasse (inkl. **aller** erst auf Stufe 2–8 freigeschalteten Features/Selects wie `Verbesserungsauswahl (Kleriker 8)`), Hintergrund und System-Grants vollständig unter `ID_LEVEL_1`. Die Knoten `ID_LEVEL_2` bis `ID_LEVEL_8` sind leere selbstschließende Tags (`<element type="Level" name="2" id="ID_LEVEL_2" />`) und definieren die Gesamtstufe (`level = 8`).
   - `[OFFEN / EDGE-CASE]`: Bei einem **Multiclass-Charakter** enthalten `ID_LEVEL_2`..`ID_LEVEL_N` eigene `<element type="Multiclass" ...>`- bzw. Klassen-Stufen-Zuordnungen; da Salvus reinrassiger Kleriker Stufe 8 ist, liegt dafür kein Instanz-Beispiel in der `.dnd5e`-Datei vor.

4. **Verhältnis `<equipment>` vs. `<elements>` vs. `<sum>`:**
   - `<equipment>` listet alle **15** Inventar-Einträge (inkl. Mengen wie `amount="10"` Kerzen).
   - `<elements>` enthält am Ende (Zeilen 241–246) nur die **2 ausgerüsteten Items, die eigene `<rules>` besitzen** (`Kettenrüstung` und `Schild mit Sigill des wachsamen Blicks`) inklusive ihrer daraus ausgelösten `<grant>`-Kinder (`Stealth Disadvantage`, `Initiative Advantage`).
   - `<sum>` enthält alle **6 ausgerüsteten oder eingestimmten Items** (`equipped="true"` oder `attunement="true"`): Kettenrüstung, Schild, Sylvari-Streitkolben, Symbol der Dwayna-Priesterschaft, Stab der Verdorrung (eingestimmt, nicht ausgerüstet) und Ring der Botschaft. Nicht ausgerüstete, nicht eingestimmte Items (z. B. Leichte Armbrust, Rucksack, Wanderbeutel) tauchen **weder** in `<elements>` **noch** in `<sum>` auf.

---

## 2. Aufbau der Quell-XMLs (`<element>`)

Alle Regeldefinitionen liegen als XML-Dateien unter `de/aurora/` und werden über das Index-Manifest `de/aurora/DnD4Tyria.index` (`<index><info>...<files><file name="..." url="..."/>...</files></index>`) von Aurora geladen. Jede Quelldatei hat den Wurzelknoten `<elements>` mit einem `<info>`-Metadatenblock (`<name>`, `<description>`, `<author>`, `<update version="..."><file .../></update>`) gefolgt von beliebig vielen `<element>`-Knoten.

### 2.1 Standardstruktur eines `<element>`-Knotens

```xml
<element name="Anzeigename" type="Elementtyp" source="DnD4Tyria" id="ID_D4T_...">
    <compendium display="false" />      <!-- Optional: Blendet Hilfselemente im Kompendium aus -->
    <supports>Tag1, Tag2</supports>     <!-- Optional: Kategorien/Tags für <select supports="..."> -->
    <prerequisite>Text</prerequisite>   <!-- Optional: Menschenlesbare Voraussetzung -->
    <requirements>...</requirements>    <!-- Optional: Maschinenlesbare Voraussetzung -->
    <description>...</description>      <!-- HTML-ähnliche Vollbeschreibung -->
    <sheet ...>...</sheet>              <!-- Kompakte Darstellung für den Charakterbogen -->
    <setters>...</setters>              <!-- Strukturierte Schlüssel-Wert-Metadaten -->
    <spellcasting ...>...</spellcasting><!-- Optional: Nur bei Zauberwirken-Features -->
    <rules>...</rules>                  <!-- Deklarative Regel-Engine-Direktiven -->
    <multiclass id="...">...</multiclass><!-- Optional: Nur bei type="Class" -->
    <extract>...</extract>              <!-- Optional: Nur bei Ausrüstungspaketen (d4t-items-packs.xml) -->
</element>
```

**Pflichtattribute von `<element>`:**
- `id`: Global eindeutiger Primärschlüssel im Großbuchstaben-Format (`ID_<QUELLE>_<KATEGORIE>_<NAME>`, z. B. `ID_D4T_CLASS_CLERIC`, `ID_D4T_SPELL_GUIDING_BOLT`).
- `name`: Anzeigename (in DnD4Tyria häufig zweisprachig, z. B. `"Wunden heilen (Cure Wounds)"`).
- `type`: Typklassifikation. In `de/aurora/` treten folgende Typen auf: `Source`, `Race`, `Racial Trait`, `Class`, `Class Feature`, `Archetype`, `Archetype Feature`, `Background`, `Background Feature`, `Background Variant`, `Feat`, `Feat Feature`, `Ability Score Improvement`, `Proficiency`, `Language`, `Spell`, `Weapon`, `Item`, `Magic Item`, `Deity`, `Companion`, `Companion Trait`, `Companion Action`.
- `source`: Quellenname (hier `"DnD4Tyria"`, verweist auf `d4t-source.xml`).

> **Datenqualitäts-Beobachtung (Duplikat-IDs):** Die 9 Gesinnungs-Traits (`ID_D4T_ALIGNMENT_LAWFUL_GOOD` etc.) sind in mehreren Rassendateien (`d4t-race-human.xml`, `d4t-race-asura.xml`, `d4t-race-sylvari.xml` etc.) identisch definiert. Ein Parser sollte beim Indexieren Mehrfachdefinitionen derselben `id` deterministisch behandeln (z. B. Last-Write-Wins oder First-Write-Wins mit Warnung).

---

### 2.2 Rolle der Kind-Tags

1. **`<description>`**
   - Enthält reich formatierten HTML-Fließtext (`<p>`, `<p class="indent">`, `<h4>`, `<h5>`, `<ul>`, `<table>`, `<strong>`, `<em>`, `<i>`, `<b>`).
   - Kann mit `<div element="ID_..."/>` auf andere Elemente verweisen, damit deren Beschreibung in der Kompendium-Ansicht eingebettet gerendert wird (z. B. bindet `ID_D4T_CLASS_CLERIC` alle Klassenmerkmale per `<div element="..."/>` ein).

2. **`<sheet>`**
   - Steuert die kompakte Ausgabe auf dem Charakterbogen.
   - **Attribute auf `<sheet>`:**
     - `display="false"`: Unterdrückt den Eintrag auf dem Charakterbogen (z. B. bei rein strukturellen Container-Elementen wie `Verbesserungsauswahl` oder `Zusätzliche Übung`).
     - `alt="..."`: Alternativer Kurztitel für den Charakterbogen (z. B. `alt="Untote vertreiben (Turn Undead)"`).
     - `action="..."`: Aktionsökonomie (z. B. `"Aktion"`, `"Bonusaktion"`, `"Reaktion"`).
     - `usage="..."`: Einsatzhäufigkeit, oft mit Stat-Interpolation (z. B. `usage="{{channel divinity:count}}/Kurze Rast"`, `usage="1/Lange Rast"`, `usage="Göttliche Macht fokussieren"`).
   - **Kind-Tags `<description>` innerhalb von `<sheet>`:**
     - Unterstützen `{{stat-name}}`-Platzhalter, die zur Laufzeit aus dem berechneten Stat-Speicher ersetzt werden (z. B. `{{kleriker:spellcasting:prepare}}`, `{{tough:hp}}`, `{{preserve life:hp}}`).
     - Unterstützen Stufen-Überschreibungen via `level="..."` (z. B. bei `ID_D4T_CLASS_FEATURE_CLERIC_DESTROYUNDEAD`: Basis-`<description>` ab Stufe 5, überschrieben durch `<description level="8">`, `level="11"`, `level="14"`, `level="17"` – es gilt jeweils der höchste Eintrag mit `level <= Klassenstufe`).
     - `[OFFEN / EDGE-CASE]`: In `d4t-skills.xml` existiert vereinzelt `<sheet><proficiency type="Skill" name="athletics"/></sheet>`, dessen exakte Auswertung in Aurora gegenüber `<grant type="Proficiency" id="ID_PROFICIENCY_SKILL_..."/>` nicht durch den Beispiel-Charakter verifiziert ist.

3. **`<setters>` (`<set name="..." ...>Wert</set>`)**
   - Strukturierte Metadaten, die direkt von UI, Inventar-, Waffen-, Rüstungs- und Zaubersystem gelesen werden:
     - **Klassen (`Class`):** `hd` (`"d8"` – Trefferwürfel), `short` (Kurzbeschreibung).
     - **Rassen (`Race`):** `names` (`type="male|female|surname"`), `names-format`, `height` (`modifier="2d10"`), `weight` (`modifier="2d4"`).
     - **Rüstungen & Schilde (`Item`):** `category` (`"Rüstung, schwer"`, `"Schild"`), `cost` (`currency="gp|sp|cp"`), `weight` (`lb="55"`), `slot` (`"body"`, `"onehand,secondary"`), `armor` (`"Leicht|Mittel|Schwer"`), `armorClass` (`"16"`, `"+2"` – **nur Anzeigetext**, die tatsächliche Berechnung erfolgt über `<rules><stat>`!), `strength` (`"13"`), `stealth` (`"Nachteil"`), `proficiency` (`"ID_PROFICIENCY_ARMOR_PROFICIENCY_CHAIN_MAIL"`).
     - **Waffen (`Weapon` / waffenfähige `Magic Item`):** `category`, `cost`, `weight` (`lb="4"`), `slot` (`"onehand"`, `"twohand"`), `damage` (`type="Wucht|Stich|..."`, Wert z. B. `"1W6"`, `"1W8"`), `versatile` (`"1W8"`), `range` (`"24/96 m"`), `proficiency` (`"ID_PROFICIENCY_WEAPON_PROFICIENCY_MACE"`). Die Waffenkategorie und Eigenschaften (`Ammunition`, `Loading`, `Two-Handed`, `Versatile`, `Finesse`) stehen dagegen in `<supports>` als `ID_INTERNAL_WEAPON_*`-Tags!
     - **Zauber (`Spell`):** `level` (`"0"`..`"9"`), `school` (`"Evocation"`, `"Abjuration"`, ...), `time` (`"1 Aktion"`, `"1 Bonusaktion"`, `"Reaktion"`, ...), `duration`, `range`, `hasVerbalComponent`, `hasSomaticComponent`, `hasMaterialComponent`, `materialComponent` (vereinzelt Tippfehler `material` in `d4t-spells.xml`), `isConcentration`, `isRitual`, `keywords`.
     - **Magische & besondere Items:** `rarity`, `type` (`"Staff"`, `"Wondrous Item"`), `attunement` (`addition="..."`), `charges`, `recharge`, `stackable`, `stash` (`lb="500" weightless="true"`).
     - **Feats / ASI:** `allow duplicate` (`"true"`, erlaubt mehrfache Auswahl desselben Elements wie z. B. zweimal `+1 Weisheit`).
     - **DnD4Tyria-spezifische Erweiterungen (`d4t:*`):** In `d4t-items-gear-mycampaign01.xml` und `d4t-items-runes-sigills.xml` existieren projektspezifische Custom-Setter (`d4t:socket_slots`, `d4t:socket`, `d4t:charges_max`, `d4t:charges_recharge`, `d4t:attunement`, `d4t:extra_damage`, `d4t:effect_note`, `d4t:binding_cost_gp`, `d4t:extract_dc`). Diese werden von Aurora Builder ignoriert und dienen der DnD4Tyria-Webplattform.

4. **`<supports>`**
   - Komma-separierte Liste von Filter-Tags oder IDs (z. B. `<supports>Cleric, Paladin</supports>` bei Zaubern, `<supports>Divine Domain</supports>` bei Domänen, `<supports>ID_INTERNAL_ARMOR_GROUP_HEAVY</supports>` bei schwerer Rüstung, `<supports>ID_INTERNAL_WEAPON_CATEGORY_SIMPLE_RANGED, ID_INTERNAL_WEAPON_PROPERTY_AMMUNITION, ...</supports>` bei Waffen).
   - Dient als Gegenstück zu `<select supports="...">` sowie zur Klassifizierung von Waffen-/Rüstungseigenschaften.

5. **`<spellcasting>`** (in `ID_D4T_CLASS_FEATURE_CLERIC_SPELLCASTING`)
   ```xml
   <spellcasting name="Kleriker" ability="Wisdom" prepare="true">
       <list known="true">Cleric</list>
   </spellcasting>
   ```
   - Registriert einen Zauberwirker-Block mit Namen `name`, Zauberattribut `ability`, Vorbereitungsmodus `prepare="true"` (und optional `allowReplace="true"` bei anderen Klassen).
   - `<list known="true">Cleric</list>` definiert die Zauberliste: Alle `<element type="Spell">` mit `Cleric` in `<supports>` sind automatisch bekannt/vorbereitbar (`known="true"`).

6. **`<rules>`**
   - Enthält die ausführbare Geschäftslogik (`<stat>`, `<grant>`, `<select>`), detailliert in Kapitel 3.

---

### 2.3 Konkretes Referenzbeispiel: Verknüpfung `.dnd5e` ↔ Quell-XMLs

Das folgende Beispiel zeigt den realen Referenzpfad aus `Salvus_Ohnsarg_Lvl8.dnd5e` bis in die Quell-XMLs:

1. **In `Salvus_Ohnsarg_Lvl8.dnd5e` (Zeilen 121, 175–186):**
   - `<element type="Class" name="Class" registered="ID_D4T_CLASS_CLERIC">`
   - darin `<element type="Class Feature" id="ID_D4T_CLASS_FEATURE_CLERIC_DIVINEDOMAIN">`
   - darin `<element type="Archetype" name="Göttliche Domäne" registered="ID_D4T_ARCHETYPE_LIFEDOMAIN">`
   - darin `<element type="Archetype Feature" id="ID_D4T_ARCHETYPE_FEATURE_LIFE_BONUSPROFICIENCY">`
   - darin `<element type="Proficiency" id="ID_PROFICIENCY_ARMOR_PROFICIENCY_HEAVY_ARMOR">` → 4 Einzel-Rüstungs-Proficiencies (`Ring Mail`, `Chain Mail`, `Splint`, `Plate`).
2. **Auflösung in `de/aurora/classes/d4t-class-cleric.xml`:**
   - `ID_D4T_CLASS_CLERIC` enthält `<grant type="Class Feature" id="ID_D4T_CLASS_FEATURE_CLERIC_DIVINEDOMAIN" level="1"/>`.
   - `ID_D4T_CLASS_FEATURE_CLERIC_DIVINEDOMAIN` enthält `<select type="Archetype" name="Göttliche Domäne" supports="Divine Domain"/>`.
   - Die Nutzerwahl `registered="ID_D4T_ARCHETYPE_LIFEDOMAIN"` matcht `<element id="ID_D4T_ARCHETYPE_LIFEDOMAIN">` (welches `<supports>Divine Domain</supports>` deklariert).
   - `ID_D4T_ARCHETYPE_LIFEDOMAIN` enthält `<grant type="Archetype Feature" id="ID_D4T_ARCHETYPE_FEATURE_LIFE_BONUSPROFICIENCY" level="1"/>` sowie die Domänenzauber (`<grant type="Spell" id="ID_D4T_SPELL_BLESS" level="1" spellcasting="Kleriker" prepared="true"/>` etc., die in `de/aurora/d4t-spells.xml` nachgeschlagen werden).
   - `ID_D4T_ARCHETYPE_FEATURE_LIFE_BONUSPROFICIENCY` enthält `<grant type="Proficiency" id="ID_PROFICIENCY_ARMOR_PROFICIENCY_HEAVY_ARMOR"/>`.
3. **Verbindung zur Ausrüstung (`Salvus_Ohnsarg_Lvl8.dnd5e` Zeile 295 → `de/aurora/items/d4t-items-gear-heavyarmor.xml`):**
   - `<item ... id="ID_D4T_ITEM_ARMOR_HEAVY_CHAIN_MAIL"><equipped location="Armor">true</equipped>` verweist auf `ID_D4T_ITEM_ARMOR_HEAVY_CHAIN_MAIL`.
   - Dessen `<set name="proficiency">ID_PROFICIENCY_ARMOR_PROFICIENCY_CHAIN_MAIL</set>` wird gegen die durch die Kaskade erhaltene Proficiency geprüft, und seine `<rules>` (`ac:armored:armor = 16`, `Stealth Disadvantage`, bedingter Speed-Malus `![str:13]`) werden aktiviert.

**Wichtige Beobachtung zu Core-/Built-in-Elementen:**
Von den **173** eindeutigen `ID_*`-Referenzen im `<build>` von `Salvus_Ohnsarg_Lvl8.dnd5e` sind **109** (`ID_D4T_*`) in `de/aurora/` definiert und **64** sind **Aurora-interne Core-Elemente**, die nicht in `de/aurora/` liegen, sondern fest zur Basis-Installation von Aurora Builder gehören:
- `ID_LEVEL_1`..`ID_LEVEL_8`, `ID_SIZE_MEDIUM`, `ID_ALIGNMENT_LAWFUL_GOOD`
- `ID_INTERNAL_OPTION_ALLOW_FEATS`, `ID_INTERNAL_OPTION_ALLOW_MULTICLASSING`
- `ID_INTERNAL_GRANTS_CHARACTER_BASE`, `ID_INTERNAL_GRANTS_SPELLCASTING_BASE`, `ID_INTERNAL_GRANTS_ARMOR_CLASS_BASE`, `ID_INTERNAL_GRANTS_ARMOR_CLASS_DEXTERITY_MODIFIER`, `ID_INTERNAL_GRANTS_HP_CONSTITUTION_MODIFIER`, `ID_INTERNAL_GRANTS_MULTICLASS_SPELLCASTING`, `ID_INTERNAL_GRANTS_MULTICLASSING_PREREQUISITE`, `ID_INTERNAL_RITUAL_CASTING`, `ID_INTERNAL_GRANTS_STEALTH_DISADVANTAGE`, `ID_INTERNAL_GRANTS_INITIATIVE_ADVANTAGE`
- `ID_INTERNAL_PROFICIENCY_SPELLFOCUS_GROUP_HOLY_SYMBOL`
- `ID_PROFICIENCY_ARMOR_PROFICIENCY_*`, `ID_PROFICIENCY_WEAPON_PROFICIENCY_*`, `ID_PROFICIENCY_SAVINGTHROW_*`, `ID_PROFICIENCY_SKILL_*`, `ID_SCAG_PROFICIENCY_ARMOR_PROFICIENCY_SPIKED_ARMOR`

Ein eigenständiger Parser muss für diese Core-Elemente eigene Basis-Definitionen bzw. Built-in-Regeln bereitstellen.

---

## 3. Die Regel-Engine (`<rules>`) & Berechnungslogik

In sämtlichen Quell-XMLs unter `de/aurora/` kennt `<rules>` genau **drei** Kind-Tags: `<stat>`, `<grant>` und `<select>`.

### 3.1 `<stat>` – Numerische Werte, Stacking & System-Stats

**Beobachtete Attribute:** `name` (Pflicht), `value` (Pflicht), `bonus`, `level`, `equipped`, `requirements`, `alt`, `inline`.

#### Funktionsweise & Stacking-Regeln
1. **Unbenannte / ungetaggte Stats (ohne `bonus`-Attribut):** Werden **additiv summiert**.
   - Beispiel (`ID_D4T_RACE_HUMAN`): `<stat name="wisdom" value="1"/>` addiert `+1` auf `wisdom`.
   - Mehrfache identische `<stat>`-Einträge dienen in Aurora als **Multiplikation** (da keine `*`-Operatoren in `value` existieren):
     - `ID_D4T_FEAT_TOUGH`: zweimal `<stat name="tough:hp" value="level"/>` ergibt `2 × level`; danach `<stat name="hp" value="tough:hp"/>`.
     - `ID_D4T_ARCHETYPE_FEATURE_LIFE_CHANNELDIVINITY_PRESERVELIFE`: fünfmal `<stat name="preserve life:hp" value="level:kleriker"/>` ergibt `5 × level:kleriker`.
   - Auch Zauberplätze in `ID_D4T_CLASS_FEATURE_CLERIC_SPELLCASTING` sind kumulativ-additiv nach Stufen aufgebaut:
     ```xml
     <stat name="kleriker:spellcasting:slots:1" value="2" level="1"/>
     <stat name="kleriker:spellcasting:slots:1" value="1" level="2"/>
     <stat name="kleriker:spellcasting:slots:1" value="1" level="3"/>
     <!-- Summe ab Stufe 3: 2 + 1 + 1 = 4 -->
     ```
2. **Benannte Bonus-Gruppen (`bonus="..."`):** Werte mit **demselben `name` UND demselben `bonus`-Bezeichner** stacken **nicht**, sondern es gewinnt der **höchste Wert** (`max`), während unterschiedliche `bonus`-Gruppen (und ungetaggte Werte) zueinander addiert werden.
   - Beispiel (`ID_D4T_CLASS_FEATURE_CLERIC_CHANNELDIVINITY`):
     ```xml
     <stat name="channel divinity:count" value="1" bonus="base"/>
     <stat name="channel divinity:count" value="2" level="6" bonus="base"/>
     <stat name="channel divinity:count" value="3" level="18" bonus="base"/>
     ```
     Auf Stufe 8 sind die ersten beiden aktiv; da beide `bonus="base"` tragen, gilt `max(1, 2) = 2` (nicht `1 + 2 = 3`).
   - Beispiel (`ID_D4T_ARCHETYPE_FEATURE_WAR_DOMAIN_WAR_PRIEST` / `WARDING_FLARE`): `value="1" bonus="base"` und `value="wisdom:modifier" bonus="base"` implementieren `max(1, wisdom:modifier)` („mindestens einmal“).
   - Beispiel (`ID_D4T_ITEM_MAGIC_SHIELD_WACHSAMER_BLICK`): `<stat name="ac:shield" value="2" bonus="shield"/>` verhindert, dass zwei Schilde gleichzeitig addiert werden.
   - Weitere beobachtete `bonus`-Gruppen im Workspace: `base`, `armor`, `shield`, `calculation`, `double`, `fighting style`, `ability`, `die`, `extra attack`, `martial arts`, `size`, `unarmored movement`, `war priest`.
3. **Sonderfall `bonus="double"` (Expertise):**
   - Beispiel (`ID_D4T_ARCHETYPE_FEATURE_KNOWLEDGE_DOMAIN_BLESSINGS_OF_KNOWLEDGE_ARCANA`): `<stat name="arcana:proficiency" value="proficiency" bonus="double"/>` verdoppelt den Übungsbonus für die Fertigkeit (entspricht dem zusätzlichen `+proficiency` bzw. `2 × proficiency` als nicht-stackende Expertise-Gruppe).
4. **Sonderfall `bonus="calculation"` (Alternative RK-Berechnung):**
   - Beispiel (Barbar/Mönch/Zauberer im Workspace): `<stat name="ac:calculation" value="ac:unarmored defense barbarian" bonus="calculation" equipped="[armor:none]"/>`. Mehrere alternative RK-Formeln konkurrieren per `max(...)` miteinander und mit der Standard-RK (`10 + GES`).
5. **Wert-Ausdrücke in `value`:**
   - Ganzzahlen & Dezimalzahlen (auch negativ, z. B. `value="16"`, `value="-10"`, `value="1.5"`).
   - Stat-Referenzen (z. B. `value="level"`, `value="level:kleriker"`, `value="wisdom:modifier"`, `value="tough:hp"`, `value="level:wächter:half"`).
   - Funktionen: `min(a,b)` – im Workspace konkret belegt durch mittlere Rüstungen (`value="min(dexterity:modifier,2)"`). `[OFFEN / EDGE-CASE]`: Weitere Funktionsnamen (z. B. `max(...)`) oder arithmetische Ausdrücke treten in den Workspace-XMLs nicht auf.
   - String-Werte bei `inline="true"`: `<stat inline="true" name="dragon ancestor damage type" value="Fire"/>` speichert Text für `{{...}}`-Platzhalter statt numerischer Arithmetik.
6. **Bedingungs- & Kontextattribute auf `<stat>`:**
   - `level="N"`: Regel greift nur, wenn die relevante Stufe (Klassenstufe bei Klassen-/Archetyp-Elementen, sonst Gesamtstufe) `>= N` ist.
   - `equipped="..."`: Regel greift nur, wenn der Ausrüstungszustand des Charakters dem Prädikat entspricht (z. B. `equipped="[armor:none]"`, `equipped="![armor:heavy]"`).
   - `requirements="..."`: Regel greift nur, wenn die Bedingung erfüllt ist (z. B. `requirements="![str:13]"` bei Kettenrüstung).
   - `alt="..."`: Optionale Quellenbezeichnung für Tooltip/Breakdown auf dem Charakterbogen.

#### Interne System-Stat-Namen (beobachtet in den Workspace-XMLs & Core-Grants)

| Kategorie | Stat-Name(n) | Bedeutung / Formel |
| :--- | :--- | :--- |
| **Attribute** | `strength`, `dexterity`, `constitution`, `intelligence`, `wisdom`, `charisma` | Addierte Boni auf den Basis-Attributswert (Obergrenze standardmäßig `20`, erhöhbar über `<ability>:max`). |
| **Abgeleitete Attribute** | `<ability>:score`, `<ability>:modifier`, `<ability>:max`, `<ability>:score:set` | Endwert (`min(base + bonuses, max)` bzw. `max(..., score:set)`), Modifikator `floor((score - 10) / 2)`. |
| **Stufe & Übung** | `level`, `level:<klassenname>` (kleingeschrieben, z. B. `level:kleriker`), `level:<klasse>:half`, `proficiency` | Gesamtstufe, Klassenstufe, abgerundete halbe Klassenstufe, Übungsbonus (`floor((level - 1) / 4) + 2`). |
| **Trefferpunkte** | `hp`, `additional:hp:max`, `tough:hp` | Additive Boni auf das TP-Maximum (zusätzlich zu Hit-Dice + `level × constitution:modifier`). |
| **Rüstungsklasse (AC)** | `ac:armored:armor`, `ac:armored:dexterity`, `ac:armored:dexterity:cap`, `ac:shield`, `ac:misc`, `ac:calculation` | Komponenten der RK-Berechnung (Rüstungs-Basis, gerüsteter GES-Anteil, Schild-Bonus, sonstige Boni, alternative RK-Formeln). `[OFFEN / EDGE-CASE]`: Exakter interner Name der ungerüsteten Basis-RK aus `ID_INTERNAL_GRANTS_ARMOR_CLASS_BASE` (standardmäßig `10 + dexterity:modifier`, in Aurora typischerweise `ac:base` / `ac:dexterity`). |
| **Initiative & Bewegung** | `initiative`, `innate speed`, `innate speed:misc`, `innate speed:climb\|fly\|swim\|burrow:misc`, `speed`, `speed:misc` | Initiative-Bonus (zusätzlich zu `dexterity:modifier`); Bewegungsrate (`innate speed` + `:misc` + `speed` + `speed:misc`). |
| **Rettungswürfe** | `save:all`, `<ability>:save:misc` (z. B. `wisdom:save:misc`) | Globale bzw. attributsspezifische Boni auf Rettungswürfe (zusätzlich zu `<ability>:modifier` + optional `proficiency`). |
| **Fertigkeiten** | `<skill>:proficiency`, `<skill>:misc`, `perception:passive`, `investigation:passive` | Übungs-/Expertise-Boni, sonstige Fertigkeitsboni und Boni auf passive Werte (`10 + Skill-Bonus`). |
| **Zauberwirken** | `<caster>:spellcasting:slots:1`..`9`, `<caster>:spellcasting:prepare`, `spellcasting:attack`, `spellcasting:dc` | Zauberplätze pro Grad, Anzahl vorbereitbarer Zauber sowie globale Item-Boni auf Zauberangriff und Zauber-SG. |
| **Kampf & Klassenressourcen** | `ranged:attack`, `extra attack:count`, `channel divinity:count`, `preserve life:hp`, `warding flare:count`, `war priest:count`, `ki:points`, `sorcery-points`, `sneak-attack:count`, `sneak-attack:die` | Spezialisierte Angriffsboni und benutzerdefinierte Feature-Variablen für `{{...}}`-Template-Substitution. |

---

### 3.2 `<grant>` – Automatisches Nachladen & Kaskaden

**Beobachtete Attribute:** `type`, `id`, `level`, `requirements`, `spellcasting`, `prepared`.

Ein `<grant>`-Tag fügt das durch `id` referenzierte Element automatisch dem Charakter hinzu, sobald das Eltern-Element aktiv ist und sowohl `level` (falls angegeben) als auch `requirements` (falls angegeben) erfüllt sind. Dessen eigene `<rules>` werden **rekursiv** ausgewertet (Kaskade).

**Kaskaden-Beispiele aus `Salvus_Ohnsarg_Lvl8.dnd5e`:**
1. **Klasse → Feature → Subklasse → Feature → Proficiency-Baum:**
   - `ID_D4T_CLASS_CLERIC` gewährt auf Stufe 1 (`level="1"`) `ID_D4T_CLASS_FEATURE_CLERIC_DIVINEDOMAIN`.
   - Nach Auswahl von `ID_D4T_ARCHETYPE_LIFEDOMAIN` gewährt diese automatisch:
     - 8 Domänenzauber für Stufe ≤ 8 (`level="1"`, `"3"`, `"5"`, `"7"`), alle mit `spellcasting="Kleriker" prepared="true"` (die Stufe-9-Zauber `Mass Cure Wounds` und `Raise Dead` werden bei Stufe 8 **nicht** ausgelöst!).
     - 5 Archetyp-Features für Stufe ≤ 8 (`Bonus Proficiency`, `Disciple of Life`, `Preserve Life`, `Blessed Healer`, `Divine Strike`; `Supreme Healing` mit `level="17"` bleibt inaktiv).
   - `Bonus Proficiency` gewährt `ID_PROFICIENCY_ARMOR_PROFICIENCY_HEAVY_ARMOR`, welches (Aurora-Core-Kaskade) automatisch die 4 Einzel-Proficiencies (`Ring Mail`, `Chain Mail`, `Splint`, `Plate`) nachlädt.
2. **Ausgerüstetes Item → System-Grant:**
   - `ID_D4T_ITEM_ARMOR_HEAVY_CHAIN_MAIL` (ausgerüstet) gewährt `ID_INTERNAL_GRANTS_STEALTH_DISADVANTAGE`.
   - `ID_D4T_ITEM_MAGIC_SHIELD_WACHSAMER_BLICK` (ausgerüstet) gewährt `ID_INTERNAL_GRANTS_INITIATIVE_ADVANTAGE`.
3. **Bedingtes `<grant>` mit Negation (Multiclass-Schutz):**
   - `ID_D4T_CLASS_CLERIC` gewährt Start-Proficiencies (z. B. `Saving Throw Proficiency (Wisdom)`) nur mit `requirements="!ID_D4T_MULTICLASS_CLERIC"`. Bei einer Erstklasse greift die Regel; beim späteren Multiclassing in den Kleriker existiert `ID_D4T_MULTICLASS_CLERIC` und verhindert doppelte/unzulässige Start-Rettungswürfe.

---

### 3.3 `<select>` – Auswahl-Slots, Filterung & Rückverknüpfung

**Beobachtete Attribute:** `type`, `name`, `supports`, `number` (Default `1`), `level` (Default `1`), `optional` (`"true"`), `requirements`, `spellcasting`, `default`, `default-behaviour` (`"force"`).

1. **Standard-Elementauswahl:**
   - Das `<select>`-Tag öffnet `number` Auswahl-Slots für Elemente des Typs `type`, deren `<supports>`-Tags (oder eigene `id`) den Ausdruck in `supports` erfüllen.
   - **Syntax von `supports`:**
     - **Komma `,` = logisches UND:** `supports="Improvement Option,Cleric,4"` verlangt alle drei Tags; `supports="$(spellcasting:list), 0"` verlangt die Klasse aus `<spellcasting><list>` **und** Zaubergrad `0` (Zaubertrick).
     - **Pipe `|` bzw. `||` = logisches ODER:** `supports="Standard||Exotic"` erlaubt Standard- oder exotische Sprachen; `supports="ID_D4T_FEAT_ASI_STRENGTH|ID_D4T_FEAT_ASI_DEXTERITY|..."` erlaubt jede der gelisteten IDs.
     - **Variable `$(spellcasting:list)`:** Wird dynamisch durch den Inhalt von `<spellcasting><list>` des aktuellen Zauberwirker-Kontexts ersetzt (bei `ID_D4T_CLASS_FEATURE_CLERIC_SPELLCASTING` also `"Cleric"`).
   - **Verknüpfung mit der `.dnd5e`-Datei:**
     - In `Salvus_Ohnsarg_Lvl8.dnd5e` entspricht jedes `<select>` einem (oder bei `number > 1` genau `number`) `<element>`-Kindknoten unter demselben Eltern-Element mit passendem `type`, `name`, `requiredLevel`, optionalem 1-basiertem `number` und `registered="<GEWÄHLTE_ID>"`.
     - Beispiel: `<select type="Spell" name="Zaubertrick (Kleriker)" supports="$(spellcasting:list), 0" level="1" number="3" spellcasting="Kleriker"/>` erzeugt drei Knoten mit `requiredLevel="1"`, `number="1"|"2"|"3"` (`ID_D4T_SPELL_SPARE_THE_DYING`, `ID_D4T_SPELL_GUIDANCE`, `ID_D4T_SPELL_SACRED_FLAME`); das nachfolgende `<select ... level="4" number="1"/>` erzeugt einen weiteren Knoten mit `requiredLevel="4"` (`ID_D4T_SPELL_THAUMATURGY`).
2. **Inline-Listenauswahl (`type="List"`):**
   - Enthält direkte `<item id="1">Text</item>`-Kindknoten statt auf externe `<element>`-IDs zu verweisen (z. B. `Personality Trait`, `Ideal`, `Bond`, `Flaw` in `d4t-background-acolyte.xml`).
   - In der `.dnd5e`-Datei markiert `isList="true"` diesen Knoten, `registered` speichert die `item/@id` (z. B. `"6"`), und der Textinhalt speichert den gewählten Text.
3. **Optionale & erzwungene Defaults:**
   - `optional="true"`: Slot darf `registered=""` bleiben, ohne als fehlend zu gelten (z. B. `Variantes Merkmal` im Akolyth-Hintergrund).
   - `default="ID_..."` + `default-behaviour="force"`: Belegt den Slot automatisch mit der Default-ID (beobachtet bei `Improved Minor Illusion` in `d4t-class-wizard.xml`). `[OFFEN / EDGE-CASE]`: Weitere Werte für `default-behaviour` neben `"force"` treten im Workspace nicht auf.

---

### 3.4 Bedingungen (`requirements` & `equipped`)

Bedingungen erscheinen entweder als Kind-Tag `<requirements>...</requirements>` auf einem `<element>` (Zulässigkeit einer Auswahl) oder als Attribute `requirements="..."` / `equipped="..."` auf `<stat>`, `<grant>` und `<select>`.

**Beobachtete Grammatik:**

| Konstrukt | Beispiel aus Workspace | Semantik |
| :--- | :--- | :--- |
| **Element-ID** | `ID_INTERNAL_GRANT_MULTICLASS`, `ID_PROFICIENCY_ARMOR_PROFICIENCY_HEAVY_ARMOR` | Wahr, wenn die ID in der aktiven Elementmenge (`<sum>`) vorhanden ist. |
| **Negation (`!`)** | `!ID_D4T_MULTICLASS_CLERIC`, `![str:13]`, `![armor:heavy]` | Logisches NICHT auf das unmittelbar folgende Prädikat. |
| **Konjunktion (`,`)** | `ID_D4T_FEAT_ELEMENTAL_ADEPT,[type:spell]`, `[armor:none],[shield:none]` | Logisches UND – alle kommagetrennten Terme müssen wahr sein. |
| **Disjunktion (`\|\|`)** | `[int:13]\|\|[wis:13]` | Logisches ODER – mindestens ein Term muss wahr sein. |
| **Attributs-Mindestwert** | `[str:13]`, `[str:15]`, `[dex:13]`, `[cha:13]`, `[int:13]`, `[wis:13]` | Wahr, wenn der **finale** Attributswert (Basis + Stat-Boni) `>= N` ist. |
| **Stufen-Mindestwert** | `[level:6]`, `[level:11]`, `[level:17]` | Wahr, wenn die Charakterstufe `>= N` ist. |
| **Stat-Mindestwert** | `[innate speed:1]`, `[innate speed:fly:1]` | Wahr, wenn der genannte Stat `>= N` ist (hier: prüft, ob die Bewegungsart überhaupt vorhanden ist). |
| **Elementtyp-Prüfung** | `[type:spell]` | Wahr, wenn der Charakter mindestens ein aktives Element vom Typ `Spell` besitzt (Zauberwirker-Voraussetzung für Talente). |
| **Ausrüstungs-Prädikat (`equipped`)** | `[armor:none]`, `[armor:any]`, `![armor:heavy]`, `[shield:none]`, `[primary:any]`, `[secondary:any]`, `![primary:versatile]` | Prüft den aktuellen Status ausgerüsteter Items im `<equipment>`-Block anhand von `location` (`Armor`, `Primary Hand`, `Secondary Hand`), `<supports>` (`ID_INTERNAL_ARMOR_GROUP_HEAVY`, `ID_INTERNAL_WEAPON_PROPERTY_VERSATILE`, `ID_INTERNAL_ARMOR_GROUP_SHIELD`) bzw. `slot`. |

`[OFFEN / EDGE-CASE]`: Operator-Präzedenz bei gemischtem `,` (UND) und `||` (ODER) sowie geklammerte Ausdrücke `(...)` kommen in den vorliegenden DnD4Tyria-XMLs nicht in gemischter Form vor (Standard-Konvention in Aurora: `,` bindet stärker oder ODER-Gruppen werden per `(...)` geklammert).

---

## 4. Auflösungskette (Resolution Pipeline)

Um aus den Quell-XMLs und einer `.dnd5e`-Datei exakt dieselben Charakterwerte wie Aurora Builder zu berechnen, muss ein Parser die folgende **5-Phasen-Pipeline** abarbeiten:

### Phase 1: Indexierung aller Quell-XMLs nach `id`
1. Lese das Manifest (`DnD4Tyria.index`) bzw. alle `.xml`-Dateien im Quellverzeichnis.
2. Parse jedes `<element id="...">` in eine Map `elementIndex[id] = ElementDefinition`.
   - Bei ID-Kollisionen (z. B. `ID_D4T_ALIGNMENT_*` in mehreren Rassendateien): deterministisch überschreiben/ignorieren und protokollieren.
   - Registriere optional `<append id="...">`-Knoten (in DnD4Tyria aktuell `0` Vorkommen, aber Teil des allgemeinen Aurora-Formats).
3. Registriere ein **Core-Built-in-Verzeichnis** für Aurora-interne IDs (`ID_LEVEL_1..20`, `ID_SIZE_*`, `ID_ALIGNMENT_*`, `ID_PROFICIENCY_*`, `ID_INTERNAL_GRANTS_*`), die nicht in den Custom-XMLs liegen.
4. Erzeuge einen Sekundärindex für `<supports>`-Tags und `type` (für schnelle `<select>`- und Spell-Listen-Abfragen).

### Phase 2: Einlesen der Basiswerte & Nutzerentscheidungen aus der `.dnd5e`-Datei
1. Parse `<build>/<abilities>` → `baseAbilities = { strength, dexterity, constitution, intelligence, wisdom, charisma }`.
2. Ermittle die Gesamtstufe `charLevel` aus der Anzahl der `<element type="Level">` in `<build>/<elements>` (verifizierbar gegen `level-count`).
3. Extrahiere `rndhp` vom `ID_LEVEL_1`-Knoten (Array von bis zu 20 Ganzzahlen) sowie ggf. Multiclass-Stufenverteilung → `classLevels[className]`.
4. Extrahiere die Baumstruktur der getroffenen Auswahlentscheidungen aus `<build>/<elements>`:
   - Schlüssel pro Auswahl: `(parentId, type, name, requiredLevel, number)` (bzw. `checksum`) → `registeredId` (oder bei `isList="true"`: `(itemId, text)`).
5. Parse `<build>/<equipment>/<item>` → Inventarliste mit `uuid`, `id`, `amount`, `equipped`, `location`, `attuned`.
6. Bestimme daraus den **Ausrüstungszustand** (`equipmentState`):
   - `hasArmor`, `armorWeight` (`none|light|medium|heavy`), `hasShield`, `primaryWeapon`, `secondaryItem`, `equippedOrAttunedIds`.

### Phase 3: Auflösen der gewählten Elemente und ihrer `<grant>`-Kaskaden
1. Initialisiere die aktive Elementmenge `activeElements` mit:
   - den Basis-/Options-/Level-Elementen aus `<elements>`,
   - allen ausgerüsteten Items (`<equipped>true</equipped>`) sowie eingestimmten magischen Items (`<attunement>true</attunement>`).
2. Führe eine **Fixpunkt-Schleife** aus, bis keine neuen Elemente mehr hinzukommen:
   - Durchlaufe jedes aktive Element `el` (mit seinem zugehörigen Kontext `classLevel`, falls es aus einer Klasse/Domäne stammt, sonst `charLevel`):
     - Für jedes `<grant>` in `el.rules`:
       - Prüfe `grant.level <= effectiveLevel` und `evalRequirements(grant.requirements, activeElements, stats, equipmentState)`.
       - Wenn erfüllt: füge `grant.id` zu `activeElements` hinzu (falls `type="Spell"` mit `prepared="true"`, markiere als stets vorbereiteten Zauber für `grant.spellcasting`).
     - Für jedes `<select>` in `el.rules`:
       - Prüfe `select.level <= effectiveLevel` und `evalRequirements(select.requirements, ...)`.
       - Schlage die zugehörige Nutzerentscheidung `registeredId` aus Phase 2 nach (bei `number > 1` für `i = 1..number`).
       - Wenn `registeredId` nicht leer (und kein `type="List"`): füge `registeredId` zu `activeElements` hinzu.
3. Ergebnis entspricht exakt der flachen Elementmenge in `<build>/<sum>` (für Salvus: 112 Elemente).

### Phase 4: Auswertung aller aktiven `<stat>`-Modifikatoren (Multi-Pass)
Da Bedingungen wie `requirements="![str:13]"` von bereits berechneten Stats (`strength`) abhängen und Stats andere Stats referenzieren können (`hp` ← `tough:hp` ← `level`), erfolgt die Auswertung in einem **Mehrpass-Verfahren**:
1. **Initial-Stats setzen:**
   - `level = charLevel`
   - `level:<classname_lower> = classLevels[classname]` und `level:<classname_lower>:half = floor(classLevel / 2)`
   - `proficiency = floor((level - 1) / 4) + 2`
   - Basis-Attribute aus `<abilities>` als Startwert von `strength`..`charisma`.
2. **Sammeln & Evaluieren aller aktiven `<stat>`-Regeln** aus `activeElements` (gefiltert nach `level <= effectiveLevel`, `equipped`, `requirements`):
   - Gruppiere pro `statName` alle anwendbaren Beiträge nach `bonus`:
     - Beiträge **ohne `bonus`** (oder `bonus=""`) → aufsummieren (`sumUnbonused`).
     - Beiträge **mit identischem `bonus`-Key** (z. B. `"base"`, `"shield"`, `"armor"`, `"calculation"`) → pro Bonus-Key das Maximum bilden (`max(values)`).
     - Sonderfall `bonus="double"`: als separater nicht-stackender Profi-Verdopplungsbeitrag vermerken.
   - Gesamtwert: `statValue[statName] = sumUnbonused + sum(maxByBonusKey)`.
3. **Abgeleitete Attributswerte aktualisieren:**
   - Für jedes Attribut `a` ∈ `{strength, dexterity, constitution, intelligence, wisdom, charisma}`:
     - `maxCap = statValue[a + ":max"] || 20`
     - `score = min(baseAbilities[a] + statBonus[a], maxCap)`
     - Falls `statValue[a + ":score:set"]` existiert: `score = max(score, statValue[a + ":score:set"])`
     - `statValue[a + ":score"] = score`
     - `statValue[a + ":modifier"] = floor((score - 10) / 2)`
4. Wiederhole Schritte 2–3, bis sich kein Stat-Wert mehr ändert (Fixpunkt – löst Ketten wie `strength` → `![str:13]` → `speed` oder `level` → `tough:hp` → `hp` sauber auf).

### Phase 5: Berechnung der abgeleiteten Endwerte

```text
// 1. Trefferpunkte (HP)
// Hinweis: HP-Modus (Rolled via rndhp vs. Fixed Average) ist in .dnd5e nicht als Flag gespeichert [OFFEN / EDGE-CASE]
hdSize = parseDie(primaryClass.setters["hd"])          // z. B. "d8" -> 8
if mode == "rolled" and rndhp.length >= charLevel:
    hitDiceHP = sum(rndhp[0 .. charLevel - 1])
else: // Standard 5e Average
    hitDiceHP = hdSize + (charLevel - 1) * (floor(hdSize / 2) + 1)

conHP = charLevel * stat["constitution:modifier"]       // via ID_INTERNAL_GRANTS_HP_CONSTITUTION_MODIFIER
bonusHP = stat["hp"] + stat["additional:hp:max"]        // z. B. Tough (+2*level)
maxHP = hitDiceHP + conHP + bonusHP

// 2. Rüstungsklasse (AC)
if equipmentState.hasArmor:
    baseAC = stat["ac:armored:armor"] + stat["ac:armored:dexterity"]
else:
    unarmoredStandard = 10 + stat["dexterity:modifier"] // via ID_INTERNAL_GRANTS_ARMOR_CLASS_BASE + _DEXTERITY_MODIFIER
    baseAC = max(unarmoredStandard, stat["ac:calculation"])

totalAC = baseAC + stat["ac:shield"] + stat["ac:misc"]

// 3. Initiative & Bewegung
initiative = stat["dexterity:modifier"] + stat["initiative"]
initiativeAdvantage = hasElement("ID_INTERNAL_GRANTS_INITIATIVE_ADVANTAGE")
speed = stat["innate speed"] + stat["innate speed:misc"] + stat["speed"] + stat["speed:misc"]

// 4. Rettungswürfe & Fertigkeiten
for each ability a:
    proficient = hasElement("ID_PROFICIENCY_SAVINGTHROW_" + UPPER(a))
    save[a] = stat[a + ":modifier"] + (proficient ? proficiency : 0) + stat[a + ":save:misc"] + stat["save:all"]

for each skill s with governing ability a:
    proficient = hasElement("ID_PROFICIENCY_SKILL_" + SKILL_KEY(s))
    profPart = (proficient ? proficiency : 0) + stat[s + ":proficiency"]   // inkl. bonus="double"
    skillBonus[s] = stat[a + ":modifier"] + profPart + stat[s + ":misc"]
    passive[s] = 10 + skillBonus[s] + stat[s + ":passive"]

// 5. Waffenangriffe (pro Waffe w im Inventar)
isRanged = w.supports.contains("ID_INTERNAL_WEAPON_CATEGORY_SIMPLE_RANGED" or "..._MARTIAL_RANGED")
isFinesse = w.supports.contains("ID_INTERNAL_WEAPON_PROPERTY_FINESSE")
abilityMod = isRanged ? dexMod : (isFinesse ? max(strMod, dexMod) : strMod)
isProficient = hasElement(w.setters["proficiency"])
attackBonus = abilityMod + (isProficient ? proficiency : 0) + (isRanged ? stat["ranged:attack"] : 0)
damageString = w.setters["damage"] + formatSigned(abilityMod) + " " + w.setters["damage@type"]

// 6. Zauberwirken (pro <spellcasting>-Definition sc)
scMod = stat[lower(sc.ability) + ":modifier"]
spellAttackBonus = proficiency + scMod + stat["spellcasting:attack"]
spellSaveDC = 8 + proficiency + scMod + stat["spellcasting:dc"]
for lvl in 1..9:
    slots[lvl] = stat[lower(sc.name) + ":spellcasting:slots:" + lvl]
preparedLimit = max(1, stat[lower(sc.name) + ":spellcasting:prepare"])
```

---

## 5. Verifizierung anhand des Beispiel-Charakters (Ground Truth)

Die gesamte Auflösungskette wird im Folgenden für **Salvus Ohnsarg** (`Salvus_Ohnsarg_Lvl8.dnd5e`: Mensch, Kleriker Stufe 8, Domäne des Lebens, Akolyth) durchgerechnet und – soweit in der `.dnd5e`-Datei hinterlegt – gegen Auroras gespeicherte Ergebnisse verifiziert.

### 5.1 Basis-Attribute, aktive Boni & finale Modifikatoren

Aktive Attributs-`<stat>`-Quellen:
- `ID_D4T_RACE_HUMAN` (`d4t-race-human.xml`): je `+1` auf alle sechs Attribute.
- Stufe-4- und Stufe-8-Verbesserungsauswahl: beide wurden in Talente investiert (`ID_D4T_FEAT_TOUGH`, `ID_D4T_FEAT_SHIELDMASTER`) → **keine** ASI-Attributsboni.

| Attribut | Basis (`<abilities>`) | Rassenbonus (`Mensch`) | ASI / Talente | Finaler Wert (`:score`) | Modifikator (`:modifier`) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Stärke (STÄ)** | `12` | `+1` | `0` | **`13`** | **`+1`** |
| **Geschicklichkeit (GES)** | `8` | `+1` | `0` | **`9`** | **`-1`** |
| **Konstitution (KON)** | `14` | `+1` | `0` | **`15`** | **`+2`** |
| **Intelligenz (INT)** | `10` | `+1` | `0` | **`11`** | **`+0`** |
| **Weisheit (WEI)** | `15` | `+1` | `0` | **`16`** | **`+3`** |
| **Charisma (CHA)** | `13` | `+1` | `0` | **`14`** | **`+2`** |

> **Verifikation bedingter `requirements`:** Die angelegte `Kettenrüstung (Chain Mail)` besitzt `<stat name="speed" value="-10" bonus="armor" requirements="![str:13]"/>`. Da der finale Stärkewert exakt **`13`** beträgt, ist `[str:13]` wahr und `![str:13]` **falsch**. Der Bewegungs-Malus greift **nicht** → Bewegungsrate bleibt **`30 ft` (9 m)** (`innate speed = 30`).

---

### 5.2 Proficiency Bonus (Übungsbonus)

- Gesamtstufe (`level`): **`8`** (`ID_LEVEL_1` bis `ID_LEVEL_8`, `level-count="8"`).
- Berechnung: `floor((8 - 1) / 4) + 2` = **`+3`**.

---

### 5.3 Rüstungsklasse (AC) inkl. Quellen-Aufschlüsselung

| Quelle (Element-ID) | Status in `.dnd5e` | Regel / `<stat>` | Beitrag |
| :--- | :--- | :--- | :---: |
| `ID_INTERNAL_GRANTS_ARMOR_CLASS_BASE` | aktiv (`<sum>`) | Basis ungerüstet (`10`) | *(ersetzt durch Rüstung)* |
| `ID_INTERNAL_GRANTS_ARMOR_CLASS_DEXTERITY_MODIFIER` | aktiv (`<sum>`) | `dexterity:modifier` (`-1`) ungerüstet | *(ersetzt durch Rüstung)* |
| `ID_D4T_ITEM_ARMOR_HEAVY_CHAIN_MAIL` (`Kettenrüstung`) | `equipped="true"`, `location="Armor"` | `<stat name="ac:armored:armor" value="16"/>` *(kein `ac:armored:dexterity` bei schwerer Rüstung → GES `-1` wird nicht addiert!)* | **`16`** |
| `ID_D4T_ITEM_MAGIC_SHIELD_WACHSAMER_BLICK` (`Schild mit Sigill des wachsamen Blicks`) | `equipped="true"`, `location="Secondary Hand"` | `<stat name="ac:shield" value="2" bonus="shield"/>` | **`+2`** |
| `ID_D4T_SIGIL_WACHSAMER_BLICK` (gesockelt via `d4t:socket`) | kein `<stat>` | Nur situative Reaktion (`+2 RK` gegen 1 Angriff) | `0` *(situativ)* |
| `ac:misc` | keine aktiven Quellen | – | `0` |
| **Gesamt-Rüstungsklasse (AC)** | | `16 + 0 + 2 + 0` | **`18`** |

*(Hinweis: Ungerüstet ohne Schild hätte Salvus AC `10 + (-1) = 9`; mit Rüstung ohne Schild AC `16`; mit Rüstung und Schild **AC `18`**.)*

---

### 5.4 Trefferpunkte (HP)

- **Klasse & Trefferwürfel:** Kleriker Stufe 8 (`level:kleriker = 8`), `<set name="hd">d8</set>` (`d4t-class-cleric.xml`).
- **Konstitutions-Beitrag (`ID_INTERNAL_GRANTS_HP_CONSTITUTION_MODIFIER`):** `8 × constitution:modifier (+2)` = **`+16`**.
- **Talent `Zäh (Tough)` (`ID_D4T_FEAT_TOUGH`):**
  - `<stat name="tough:hp" value="level"/>` (`+8`)
  - `<stat name="tough:hp" value="level"/>` (`+8`) → `tough:hp = 16`
  - `<stat name="hp" value="tough:hp"/>` → **`+16`**.
- **Trefferwürfel-Anteil (`[OFFEN / EDGE-CASE]` – HP-Modus ist eine globale Aurora-Einstellung und steht nicht als Flag in der `.dnd5e`-Datei):**
  1. **Variante A – Gewürfelt via `rndhp` auf `ID_LEVEL_1`:**
     - `rndhp="8,5,6,5,8,7,7,5,..."` (erste 8 Einträge für Stufe 1–8):
     - `8 + 5 + 6 + 5 + 8 + 7 + 7 + 5` = **`51`**
     - **Gesamt-HP (Rolled):** `51 + 16 (KON) + 16 (Zäh)` = **`83 HP`**
  2. **Variante B – Fester 5e-Durchschnitt (Fixed Average):**
     - Stufe 1 (`8`) + 7 × Durchschnitt (`5`) = `8 + 35` = **`43`**
     - **Gesamt-HP (Average):** `43 + 16 (KON) + 16 (Zäh)` = **`75 HP`**

---

### 5.5 Konkrete Waffenangriffe

#### Beispiel 1: Sylvari-Streitkolben (`ID_D4T_WEAPON_SIMPLE_MELEE_SYLVARI_MACE`)
- **Status:** Ausgerüstet in `Primary Hand` (`identifier="492c7000-9825-4a76-b6bb-6daf9e60a9b0"`).
- **Quell-Definition (`d4t-items-gear-mycampaign01.xml`):**
  - `<supports>ID_INTERNAL_WEAPON_CATEGORY_SIMPLE_MELEE, ID_INTERNAL_DAMAGE_TYPE_BLUDGEONING, ID_INTERNAL_WEAPON_GROUP_MACES</supports>`
  - `<set name="damage" type="Wucht">1W6</set>`
  - `<set name="proficiency">ID_PROFICIENCY_WEAPON_PROFICIENCY_MACE</set>`
- **Auflösung:**
  - Nahkampfwaffe ohne `Finesse` → Attribut: **Stärke (`+1`)**.
  - Übung: `ID_PROFICIENCY_WEAPON_PROFICIENCY_MACE` vorhanden (über Kleriker → `Simple Weapons` → `Simple Melee Weapons`) → **`+3`**.
  - **Angriffsbonus:** `+1 (STÄ) + 3 (Prof)` = **`+4`** *(exakte Übereinstimmung mit `<attack ... attack="+4 vs AC">` in der `.dnd5e`-Datei!)*.
  - **Schaden:** **`1W6+1 Wucht`** *(exakte Übereinstimmung mit `damage="1W6+1 Wucht"`)*.
  - **Situativer Klassenbonus (Stufe 8):** Durch `ID_D4T_ARCHETYPE_FEATURE_LIFE_DIVINESTRIKE` (`Göttlicher Schlag`) einmal pro Runde zusätzlich **`+1W8 Strahlungsschaden`** bei Treffer (als Beschreibungstext, nicht im statischen Waffen-`<stat>`).

#### Beispiel 2 (Gegenprobe Fernkampf): Leichte Armbrust (`ID_D4T_WEAPON_SIMPLE_RANGED_CROSSBOW_LIGHT`)
- **Status:** Im Inventar (`identifier="bd34f012-d3ff-4079-99f7-f844ebc7a9d6"`), nicht ausgerüstet.
- **Auflösung:** Fernkampfwaffe (`SIMPLE_RANGED`) → Attribut **Geschicklichkeit (`-1`)**, geübt (`ID_PROFICIENCY_WEAPON_PROFICIENCY_CROSSBOW_LIGHT`, `+3`).
  - **Angriffsbonus:** `-1 (GES) + 3 (Prof)` = **`+2`** *(verifiziert gegen `attack="+2 vs AC"`)*.
  - **Schaden:** **`1W8-1 Stich`** *(verifiziert gegen `damage="1W8-1 Stich"`, Reichweite `24/96 m`)*.

> **Auffälligkeit in `<attacks>`:** Der erste Eintrag `<attack identifier="" name="Streitkolben (Mace)" attack="+3 vs AC" damage="1W6+1 Wucht"/>` hat eine leere `identifier`-UUID und stammt sichtbar noch aus Stufe 1–4 (Übungsbonus `+2` + STÄ `+1` = `+3`), da er ohne UUID-Bindung nicht automatisch beim Level-Up auf Stufe 8 aktualisiert wurde.

---

### 5.6 Zauberwirken & Konkrete Beispielzauber

#### Globale Kleriker-Zauberwerte (`ID_D4T_CLASS_FEATURE_CLERIC_SPELLCASTING`)
- **Zauberattribut:** `Wisdom` (`wisdom:modifier = +3`)
- **Übungsbonus:** `+3`
- **Globale Item-Boni (`spellcasting:attack`, `spellcasting:dc`):** `0`
- **Zauber-Angriffsbonus:** `proficiency (+3) + wisdom:modifier (+3)` = **`+6`** *(exakte Übereinstimmung mit `<spellcasting ... attack="6">` in `.dnd5e`!)*.
- **Zauber-Rettungswurf-SG (Spell Save DC):** `8 + proficiency (+3) + wisdom:modifier (+3)` = **`14`** *(exakte Übereinstimmung mit `<spellcasting ... dc="14">` in `.dnd5e`!)*.
- **Vorbereitbare Zauber (`kleriker:spellcasting:prepare`):** `wisdom:modifier (3) + level:kleriker (8)` = **`11`** (zuzüglich der **8** stets vorbereiteten Domänenzauber der Domäne des Lebens).
- **Zauberplätze (kumulierte `<stat>`-Regeln bis Stufe 8):**
  - Grad 1 (`kleriker:spellcasting:slots:1`): `2 (L1) + 1 (L2) + 1 (L3)` = **`4`**
  - Grad 2 (`kleriker:spellcasting:slots:2`): `2 (L3) + 1 (L4)` = **`3`**
  - Grad 3 (`kleriker:spellcasting:slots:3`): `2 (L5) + 1 (L6)` = **`3`**
  - Grad 4 (`kleriker:spellcasting:slots:4`): `1 (L7) + 1 (L8)` = **`2`**
  - Grad 5–9: **`0`** *(alle Werte stimmen exakt mit `<slots s1="4" s2="3" s3="3" s4="2" s5="0" s6="0" s7="0" s8="0" s9="0" />` überein!)*.

#### Konkrete Beispielzauber aus Salvus' Repertoire
1. **Heilige Flamme (`ID_D4T_SPELL_SACRED_FLAME`, bekannter Zaubertrick, Grad 0):**
   - Quelle: `d4t-spells.xml` (`school="Evocation"`, `time="1 Aktion"`, `range="18m (60 feet)"`, V/S, keine Konzentration).
   - **Rettungswurf-SG:** Geschicklichkeitsrettungswurf gegen **SG `14`** (Ziel ignoriert Deckung).
   - **Schaden auf Stufe 8:** **`2W8 Strahlenschaden`** (Zaubertrick-Skalierung ab Gesamtstufe 5).
2. **Lenkendes Geschoss (`ID_D4T_SPELL_GUIDING_BOLT`, Klerikerzauber Grad 1):**
   - Quelle: `d4t-spells.xml` (`school="Evocation"`, `time="1 Aktion"`, `range="36m (120 feet)"`, V/S).
   - **Fernkampf-Zauberangriff:** **`+6`** gegen RK; bei Treffer **`4W6 Strahlenschaden`** (+ Vorteil für nächsten Angriff gegen das Ziel).
3. **Wunden heilen (`ID_D4T_SPELL_CURE_WOUNDS`, Domänenzauber Grad 1, `always-prepared="true"`):**
   - Heilung auf Grad 1: `1W8 + 3 (WEI)` + **`3`** (`2 + Zaubergrad 1` durch `Jünger des Lebens`) = **`1W8 + 6 TP`**.

---

### 5.7 Zusammenfassung weiterer abgeleiteter Charakterwerte (Referenz-Checkliste)

| Kategorie | Endwert | Herleitung / Quellen |
| :--- | :--- | :--- |
| **Initiative** | **`-1` (mit Vorteil)** | `GES (-1)` + Vorteil durch `ID_INTERNAL_GRANTS_INITIATIVE_ADVANTAGE` (Schild mit Sigill des wachsamen Blicks) |
| **Bewegungsrate** | **`30 ft` (9 m)** | `innate speed = 30` (Mensch); kein Kettenrüstungs-Malus wegen `STÄ 13 >= 13` |
| **Rettungswürfe** | STÄ `+1`, GES `-1`*, KON `+2`, INT `+0`, **WEI `+6`**, **CHA `+5`** | Übung in WEI & CHA (Kleriker); *Schildmeister gewährt situativ `+2` auf GES-RW gegen Einzelziel-Effekte |
| **Geübte Fertigkeiten** | **Motiv erkennen `+6`**, **Heilkunde `+6`**, **Überzeugen `+5`**, **Religion `+3`** | Akolyth (Motiv erkennen, Religion) + Kleriker (Heilkunde, Überzeugen); Heimlichkeit `-1` mit **Nachteil** (Kettenrüstung) |
| **Passive Wahrnehmung / Motiv erkennen** | **`13`** / **`16`** | `10 + 3 (WEI)` bzw. `10 + 6 (Motiv erkennen)` |
| **Göttliche Macht fokussieren** | **`2 / Kurze Rast`** | `channel divinity:count`: `max(1 [L2], 2 [L6]) = 2` (`bonus="base"`) |
| **Leben erhalten (HP-Pool)** | **`40 TP`** | `preserve life:hp`: `5 × level:kleriker (8) = 40` |
| **Sprachen** | Tyrianisch, Elonisch, Canthanisch, Nornisch | Mensch (Tyrianisch + Schmelztiegel: Elonisch) + Akolyth (Canthanisch, Nornisch) |
