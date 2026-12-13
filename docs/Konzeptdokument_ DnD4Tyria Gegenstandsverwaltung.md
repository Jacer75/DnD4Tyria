# **DnD4Tyria Item-Bereinigung & Harmonisierung**

Dieses Dokument beschreibt die verbindliche Konzeption und Umsetzungsstrategie zur Bereinigung, Konsolidierung und Fehlerbehebung des XML-Item-Bestands im Verzeichnis de/aurora/items/ basierend auf dem items\_manifest.xml.

Ziel ist eine einheitliche Datenbasis („Single Source of Truth"), die sowohl im nativen Aurora Character Builder als auch auf der synchronisierten GitHub-Pages-Webplattform fehlerfrei interpretiert wird.

# **1\. Zielsetzung & Leitplanken (Aurora- & Web-Kompatibilität)**

## **Aurora Character Builder Architektur**

* **Trennung von Routing und Anzeige:** In der Engine des Aurora Character Builders dient das Tag `<set name="category">Wert</set>` ausschließlich der Gruppierung und Filterung innerhalb der grafischen Benutzeroberfläche (Dropdown-Menüs im Reiter *Equipment*). Eine semantische Glättung oder Umbenennung dieses Textwerts verändert keine Spielwerte und gefährdet die funktionale Zuordnung im Programm nicht.  
* **Schutz der XML-Attribute (`type` und `id`):**  
  * Das Attribut `type` (z. B. `type="Item"`, `type="Weapon"`, `type="Armor"`, `type="Magic Item"`) steuert die Berechnungslogik der Engine (Gewichtsberechnung, AC-Boni, Angriffs- und Schadenswürfe, Slot-Zuordnung).  
  * Das Attribut `id` (z. B. `id="ID_D4T_ITEM_..."`) ist die elementare Datenbank-Referenz in gespeicherten Charakterbögen (`.dnd5app`\-Dateien). Jede Änderung an bestehenden IDs führt zu Datenverlust oder ungültigen Verweisen bei bestehenden Spielercharakteren.  
  * **Regel:** Attribute (`id`, `type`) bleiben strikt unverändert (ausgenommen das Entfernen identischer Dubletten). Nur der Textinhalt von `<set name="category">` wird harmonisiert.

## **Anforderungen der GitHub-Pages-Webplattform**

* **Eindeutige Schlüssel für Lookups:** Die Webplattform parst die XML-Struktur zu JSON bzw. indizierten JavaScript-Objekten. Doppelte IDs führen im Document Object Model (DOM) oder in Schlüssel-Wert-Maps (z. B. `Map<id, Item>`) zu Kollisionen, Überschreibungen und unvorhersehbarem Rendering.  
* **Konsistente Nomenklatur:** Tippfehler (wie `Rüstung. leicht` mit Punkt statt Komma) oder Mischformen (wie `Potions` statt `Tränke und Elixiere`) erzeugen im Webfrontend fragmentierte Filterchips und fehlerhafte Routen.  
* **Automatisierbarkeit:** Strukturierte XML-Dateien müssen standardkonform geschlossen sein und UTF-8 ohne BOM nutzen.

# **2\. Kategorien-Mapping (Alt → Neu)**

Die bisherige Zersplitterung über 20 verschiedene Bezeichnungen wird auf 15 bis 16 saubere, D\&D-5e-konforme Standardkategorien zusammengeführt:

| Bisherige Kategorie(n) | Neue Zielkategorie | Status / Regel | Begründung & Detailanweisungen |
| :---- | :---- | :---- | :---- |
| `Abenteuerausrüstung` | `Abenteuerausrüstung` | Bereinigt | Beibehalten; 4 Kleidungsstücke werden nach Kleidung ausgelagert, der generische Heiltrank wird mit Tränke und Elixiere konsolidiert. |
| `Ausrüstungspakete` | `Ausrüstungspakete` | Beibehalten | 7 Standardpakete bleiben unangetastet. |
| `Bücher und Dokumente` | `Bücher und Dokumente` | Beibehalten | 1 Eintrag; bleibt als eigenständige Kategorie erhalten (optional in Abenteuerausrüstung integrierbar, falls UI-Straffung gewünscht). |
| `Grundnahrungsmittel` | `Grundnahrungsmittel` | Bereinigt | Beibehalten; Dublette Portobellopilz bereinigen. |
| `Rüstung, Kleidung`, `Abenteuerausrüstung` (Kleidungsteile) | `Kleidung` | Zusammengeführt | Führt ID\_D4T\_ITEM\_CLOTH\_\* und vergleichbare Textil-Ausrüstung in einer dedizierten Standardkategorie zusammen. |
| `Magische Gegenstände`, `Wundergegenstände` | `Wundergegenstände & Magie` | Zusammengeführt | 33 Einträge; Aurora filtert ohnehin intern über type="Magic Item". Vereinheitlichung verhindert Verwirrung im UI. |
| `Munition` | `Munition` | Beibehalten | 4 Einträge bleiben unverändert. |
| `Musikinstrumente` | `Musikinstrumente` | Beibehalten | 10 Einträge bleiben unverändert. |
| `Reittiere und Fahrzeuge` | `Reittiere und Fahrzeuge` | Bereinigt | Beibehalten; 4 identische In-File-Dubletten werden entfernt. |
| `Rüstung. leicht` | `Rüstung, leicht` | Korrigiert | Behebung des Syntaxfehlers (Punkt ersetzt durch Komma); 3 Einträge. |
| `Rüstung, mittel` | `Rüstung, mittel` | Beibehalten | 5 Einträge bleiben unverändert. |
| `Rüstung, schwer` | `Rüstung, schwer` | Beibehalten | 5 Einträge bleiben unverändert. |
| `Schild` | `Schild` | Beibehalten | 2 Einträge bleiben unverändert. |
| `Potions` | `Tränke und Elixiere` | Umbenannt & Bereinigt | Eindeutschung des Denglisch-Begriffs. Bereinigung um die Doppelung Trank der Vitalität und den doppelten Heiltrank. |
| `Waffen`, `Magische Waffen` | `Waffen` | Zusammengeführt | 43 Einträge; Aurora filtert Waffen rein über type="Weapon", weshalb die Unterscheidung im Kategorienamen obsolet ist. |
| `Werkzeuge`, `Spiele` | `Werkzeuge und Spiele` | Zusammengeführt | 26 Einträge; folgt der offiziellen 5e-Systematik der Handwerks- und Spielsets. |
| `Zauberfokus` | `Zauberfokus` | Beibehalten | 12 Einträge bleiben unverändert. |

# **3\. Dubletten- & Konfliktbereinigung (Konkrete XML-Funde)**

## **A. Identische IDs innerhalb derselben Datei (`d4t-items-mounts.xml`)**

In dieser Datei existieren vier Elemente exakt doppelt mit identischen Attributen und Werten. Jeweils die zweite Instanz des XML-Elements `<element ...>...</element>` ist ersatzlos zu löschen:

* `ID_D4T_ITEM_ASURA_KONSTRUKT` (Asura-Konstrukt)  
* `ID_D4T_ITEM_DOLYAK` (Dolyak)  
* `ID_D4T_ITEM_LINDWURM` (Lindwurm)  
* `ID_D4T_ITEM_PACKSKRITT` (Packskritt)

## **B. ID-Kollision in `d4t-items-gear-mycampaign01.xml`**

In dieser Datei ist die ID `ID_D4T_ITEM_MEDAILLON_KRYTA` zweimal mit unterschiedlichem Inhalt vergeben:

* **Eintrag 1:** Name `Königliches Medaillon von Kryta` (vollständige Kampagnen-Lore).  
* **Eintrag 2:** Name `Medaillon` (generische Kurzfassung).  
* **Auflösung:** Der verkürzte Eintrag `Medaillon` wird entfernt. Das `Königliches Medaillon von Kryta` bleibt als kanonischer Eintrag erhalten.

## **C. Dateiübergreifende Dubletten**

### **1\. Heiltrank**

* **Fundstellen:**  
  * `ID_D4T_ITEM_POTIONOFHEALING` in `d4t-items-gear.xml` (deklariert als normales Item unter `Abenteuerausrüstung`).  
  * `ID_D4T_MAGIC_ITEM_POTION_OF_HEALING` in `d4t-items-potions.xml` (deklariert als `type="Magic Item"`).  
* **Auflösung:** In D\&D 5e ist der Heiltrank ein magischer Gegenstand. Das Element `ID_D4T_ITEM_POTIONOFHEALING` wird aus `d4t-items-gear.xml` entfernt. Der Eintrag in `d4t-items-potions.xml` bleibt mit Kategorie `Tränke und Elixiere` bestehen.

### **2\. Trank der Vitalität**

* **Fundstellen:**  
  * `ID_D4T_MAGIC_ITEM_POTION_OF_VITALITY` in `d4t-items-gear-mycampaign01.xml`.  
  * `ID_D4T_MAGIC_ITEM_POTION_OF_VITALITY` in `d4t-items-potions.xml`.  
* **Auflösung:** Der Eintrag in der allgemeinen Datei `d4t-items-potions.xml` ist maßgebend. Die Duplikat-Deklaration in `d4t-items-gear-mycampaign01.xml` wird gelöscht.

### **3\. Portobellopilz**

* **Fundstellen:**  
  * `ID_D4T_ITEM_FOOD_STAPLE_PORTOBELLO` in `d4t-items-food-staple.xml`.  
  * `ID_D4T_ITEM_FOOD_STAPLE_PORTOBELLO_G3` in `d4t-items-food-staple.xml`.  
* **Auflösung:** Es handelt sich um ein Artefakt aus einer vorangegangenen Tier-Klassifizierung. Die Basis-ID `ID_D4T_ITEM_FOOD_STAPLE_PORTOBELLO` bleibt bestehen, die redundante Version `*_G3` wird gelöscht.

### **4\. Kleidungssätze**

* **Fundstellen:**  
  * Vier Einträge `ID_D4T_ITEM_CLOTHES_*` in `d4t-items-gear.xml` (Kategorie `Abenteuerausrüstung`).  
  * Vier Einträge `ID_D4T_ITEM_CLOTH_*` in `d4t-items-gear-clothing.xml` (Kategorie `Rüstung, Kleidung`).  
* **Auflösung:** Zur Vermeidung von doppelten Einträgen im Ausrüstungs-Picker wird der Satz in `d4t-items-gear.xml` entfernt. Die Einträge in `d4t-items-gear-clothing.xml` erhalten die neue Zielkategorie `Kleidung`.

# **4\. Migrations-Checkliste & Antigravity-Arbeitsauftrag**

## **Schritt-für-Schritt Ablauf**

- [ ] **Schritt 1 (Sicherung):** Erstellen eines Git-Feature-Branches (z. B. `refactor/items-cleanup-categories`).  
- [ ] **Schritt 2 (Dubletten entfernen):**  
  * In `d4t-items-mounts.xml` die 4 doppelten Blöcke entfernen.  
  * In `d4t-items-gear-mycampaign01.xml` das doppelte `Medaillon` und den `Trank der Vitalität` löschen.  
  * In `d4t-items-gear.xml` den `Heiltrank` sowie die 4 `CLOTHES_*`\-Einträge entfernen.  
  * In `d4t-items-food-staple.xml` den `PORTOBELLO_G3` entfernen.  
- [ ] **Schritt 3 (Kategorien-Harmonisierung):** Suchen & Ersetzen aller `<set name="category">`\-Werte gemäß Abschnitt 2\.  
- [ ] **Schritt 4 (d4t:\*-Keys & Rules-Bereinigung):** Auskommentierte `<!--<rules>-->`\-Blöcke entfernen und magische Boni bzw. Item-Mechaniken gemäß dem `d4t:*`\-Key-Katalog in `<setters>` überführen.  
- [ ] **Schritt 5 (Integritätsprüfung):** Sicherstellen, dass kein `type=""`\-Attribut verändert wurde.  
- [ ] **Schritt 6 (Validierung):**  
  * XML-Linter gegen alle Dateien ausführen.  
  * Start von Aurora Character Builder (Prüfung auf Startfehler oder Duplikat-Warnungen).  
  * Build-Pipeline der GitHub-Pages-Webplattform ausführen.

## **Antigravity Prompt-Vorlage**

```
Führe als Software Engineer und Aurora-XML-Experte die Bereinigung der Gegenstandskataloge im Pfad `de/aurora/items/` gemäß den folgenden strikten Vorgaben aus:


1. DUBLETTEN BEREINIGEN:
   - Lösche in `d4t-items-mounts.xml` die vier exakt doppelten zweiten Elementblöcke für: ID_D4T_ITEM_ASURA_KONSTRUKT, ID_D4T_ITEM_DOLYAK, ID_D4T_ITEM_LINDWURM, ID_D4T_ITEM_PACKSKRITT.
   - Lösche in `d4t-items-gear-mycampaign01.xml` den verkürzten Eintrag `ID_D4T_ITEM_MEDAILLON_KRYTA` (Name "Medaillon") und behalte nur die Version "Königliches Medaillon von Kryta".
   - Lösche in `d4t-items-gear-mycampaign01.xml` die Dublette `ID_D4T_MAGIC_ITEM_POTION_OF_VITALITY`.
   - Lösche in `d4t-items-gear.xml` das Element `ID_D4T_ITEM_POTIONOFHEALING` sowie die vier Kleidungselemente mit den IDs `ID_D4T_ITEM_CLOTHES_*`.
   - Lösche in `d4t-items-food-staple.xml` den Eintrag `ID_D4T_ITEM_FOOD_STAPLE_PORTOBELLO_G3`.

2. KATEGORIEN AKTUALISIEREN (<set name="category">):
   Passe in allen XML-Dateien ausschließlich den Textwert innerhalb von `<set name="category">...</set>` nach folgendem Schema an:
   - "Rüstung. leicht" -> "Rüstung, leicht"
   - "Potions" -> "Tränke und Elixiere"
   - "Rüstung, Kleidung" -> "Kleidung"
   - "Magische Waffen" -> "Waffen"
   - "Magische Gegenstände" & "Wundergegenstände" -> "Wundergegenstände & Magie"
   - "Werkzeuge" & "Spiele" -> "Werkzeuge und Spiele"
   - "Runen und Sigille" für die Upgrade-Items in `d4t-items-runes-sigills.xml`
   - Belasse "Abenteuerausrüstung", "Ausrüstungspakete", "Bücher und Dokumente", "Grundnahrungsmittel", "Munition", "Musikinstrumente", "Reittiere und Fahrzeuge", "Rüstung, mittel", "Rüstung, schwer", "Schild" sowie "Zauberfokus" identisch.

3. ERWEITERTE MECHANIKEN (`d4t:*` in <setters>):
   - Entferne alle auskommentierten `<!--<rules>...</rules>-->`-Blöcke ersatzlos.
   - Führe Boni, Item-Eigenschaften und Sockel-Verknüpfungen in strukturierte `<set name="d4t:...">`-Einträge im `<setters>`-Block gemäß dem vollständigen Key-Katalog aus Kapitel 5 über (inkl. Basis-/Sockel-Keys wie `d4t:material`, `d4t:socket_slots`, `d4t:socket` sowie Upgrade-Metadaten wie `d4t:rarity`, `d4t:upgrade_type`, `d4t:compatible_with`, `d4t:binding_cost_gp`, `d4t:extract_dc`).
   - Behalte bei Standardwaffen/+X-Gegenständen das Tag `<set name="enhancement">X</set>` optional als Aurora-Fallback bei.

4. LEITPLANKEN:
   - Ändere unter keinen Umständen bestehende `id="..."`-Attribute verbleibender Items.
   - Ändere unter keinen Umständen `type="..."`-Attribute (z. B. Weapon, Armor, Item, Magic Item).
   - Behalte UTF-8-Encoding (ohne BOM) und XML-Wohlgeformtheit exakt bei.
```

# **5\. Erweiterte Item-Mechaniken (Option B: Strukturierte \<set\>-Keys in \<setters\>)**

## **Architektur-Entscheidung (Aurora-Nähe & Single Source of Truth)**

Statt des einschränkenden Aurora-Standard-Tags `<set name="enhancement">` (das nur pauschale \+X-Boni auf Angriff/Schaden oder RK abbildet) und statt auskommentierter `<!--<rules>-->`\-Blöcke werden strukturierte Custom-Keys innerhalb des regulären `<setters>`\-Blocks genutzt.

* **Aurora-Verhalten:** Der Aurora-Parser arbeitet nach dem Whitelist-Prinzip und ignoriert unbekannte `<set name="d4t:...">`\-Einträge klaglos, ohne Abstürze oder Fehlermeldungen zu erzeugen. Bestehende `<set name="enhancement">`\-Tags können bei simplen \+1/+2/+3-Items optional als Aurora-Fallback stehen bleiben, während komplexe Items sauber über `d4t:*` gesteuert werden.  
* **Web-Plattform-Vorteil:** Der JavaScript-Loader parst ohnehin alle `<set>`\-Tags in ein Key-Value-Objekt und kann Keys mit dem Präfix `d4t:` direkt für Berechnungen auf der Webplattform auswerten.

## **Verbindlicher Key-Katalog (d4t:\*-Präfix)**

Der verbindliche Key-Katalog konsolidiert alle technischen Setters für Träger-Gegenstände, Aufwertungen sowie System- und Kampfmechaniken:

### **5.2.1 Basis- & Sockel-Setter (Träger-Gegenstände: Waffen, Rüstungen, Schilde)**

| Key | Datentyp | Beispiel | Beschreibung & Semantik |
| :---- | :---- | :---- | :---- |
| `d4t:material` | String | `<set name="d4t:material">mithril</set>` | Besondere Werkstoffe des Rohlings (z. B. `mithril`, `orichalcum`, `dragonbone`) unabhängig vom magischen Verzauberungsgrad. |
| `d4t:socket_slots` | Integer | `<set name="d4t:socket_slots">1</set>` | Anzahl verfügbarer Aufwertungs-Sockel für Runen oder Sigille (z. B. 1 oder 2). |
| `d4t:socket` | String (Item-ID) | `<set name="d4t:socket">ID_D4T_SIGIL_WIEDERKEHR</set>` | Verknüpft die aktuell eingesetzte Rune oder das Sigill per eindeutiger ID. Bei mehreren Sockeln kommasepariert (z. B. `ID_1,ID_2`). |

### **5.2.2 Upgrade-Metadaten (Runen & Sigille in d4t-items-runes-sigills.xml)**

| Key | Datentyp | Beispiel | Beschreibung & Semantik |
| :---- | :---- | :---- | :---- |
| `d4t:rarity` | Enum | `<set name="d4t:rarity">Rare</set>` | Standardisierte Seltenheitsstufe (`Common`, `Uncommon`, `Rare`, `Very Rare`, `Legendary`) für Filter, Preise und Bindung. |
| `d4t:upgrade_type` | Enum | `<set name="d4t:upgrade_type">sigil</set>` | Unterscheidet technisch zwischen Rüstungs-/Schild-Runen (`rune`) und Waffen-/Schild-Sigillen (`sigil`). |
| `d4t:compatible_with` | String (CSV) | `<set name="d4t:compatible_with">weapon,shield</set>` | Validierungsregel für kompatible Träger-Typen (`weapon`, `armor`, `shield`). |
| `d4t:binding_cost_gp` | Integer | `<set name="d4t:binding_cost_gp">100</set>` | Goldkosten in GM für arkane Materialien beim Einsetzen oder Extrahieren während einer langen Rast. |
| `d4t:extract_dc` | Integer | `<set name="d4t:extract_dc">16</set>` | Schwierigkeitsgrad (SG) der Werkzeugprobe für eine zerstörungsfreie Extraktion des Upgrades. |

### **5.2.3 Kampf-, Zauber- & Zustands-Mechaniken**

| Key | Datentyp | Beispiel | Beschreibung & Semantik |
| :---- | :---- | :---- | :---- |
| `d4t:attack_bonus` | Integer | `<set name="d4t:attack_bonus">1</set>` | Numerischer Bonus ausschließlich auf Angriffswürfe mit diesem Gegenstand. |
| `d4t:damage_bonus` | Integer | `<set name="d4t:damage_bonus">1</set>` | Numerischer Bonus ausschließlich auf Schadenswürfe mit diesem Gegenstand. |
| `d4t:extra_damage` | Würfelstring | `<set name="d4t:extra_damage" type="fire" condition="bei Treffer">1d6</set>` | Zusätzlicher Würfelschaden inkl. englischer Schadensart (`type`) und optionaler Bedingung (`condition`). |
| `d4t:ac_bonus` | Integer | `<set name="d4t:ac_bonus">1</set>` | Bonus auf die Rüstungsklasse (für Rüstungen, Schilde oder Schutzgegenstände). |
| `d4t:save_bonus` | Integer | `<set name="d4t:save_bonus" ability="all">1</set>` | Bonus auf Rettungswürfe (optional eingegrenzt über Attribut `ability`, z. B. `all`, `dex`, `wis`). |
| `d4t:save_advantage` | Boolean | `<set name="d4t:save_advantage" condition="prone,forced_movement">true</set>` | Vorteil auf Rettungswürfe gegen bestimmte Effekte oder Zustände (über `condition` spezifiziert). |
| `d4t:condition_immunity` | String (CSV) | `<set name="d4t:condition_immunity">frightened,charmed</set>` | Immunität gegen spezifizierte D\&D-5e-Zustände. |
| `d4t:crit_immunity` | Boolean | `<set name="d4t:crit_immunity">true</set>` | Wandelt kritische Treffer gegen den Träger in reguläre Treffer um. |
| `d4t:crit_range` | Integer | `<set name="d4t:crit_range">19</set>` | Senkt den benötigten W20-Wurf für kritische Treffer mit dieser Waffe (z. B. auf 19 oder 18). |
| `d4t:crit_extra_dice` | Integer | `<set name="d4t:crit_extra_dice">1</set>` | Anzahl zusätzlicher Waffenschadenswürfel bei einem kritischen Treffer. |
| `d4t:spell_attack_bonus` | Integer | `<set name="d4t:spell_attack_bonus">1</set>` | Bonus auf Zauber-Angriffswürfe (für magische Fokusse und Stäbe). |
| `d4t:spell_dc_bonus` | Integer | `<set name="d4t:spell_dc_bonus">1</set>` | Bonus auf den Zauberrettungswurf-SG. |

### **5.2.4 Ladungen, Einstimmung & UI-Hinweise**

| Key | Datentyp | Beispiel | Beschreibung & Semantik |
| :---- | :---- | :---- | :---- |
| `d4t:charges_max` | Integer | `<set name="d4t:charges_max">3</set>` | Maximale Ladungen oder Stacks eines Gegenstands. |
| `d4t:charges_recharge` | Enum | `<set name="d4t:charges_recharge">dawn</set>` | Intervall/Bedingung der Aufladung (`dawn`, `short-rest`, `long-rest`, `combat-stack`). |
| `d4t:attunement` | Boolean | `<set name="d4t:attunement" requirement="">true</set>` | Einstimmung erforderlich (`true`/`false`), optional mit Voraussetzung (`requirement`). |
| `d4t:effect_note` | String | `<set name="d4t:effect_note">+2 Angriff gegen Drachen</set>` | Strukturierter Kurztext für konditionale oder besondere Effekte im Web-Interface. |

## **5.3 Referenzbeispiele**

### **A. Träger-Gegenstand (Gesockelter Mithril-Dolch der Wiederkehr)**

```xml
<element name="Mithril-Dolch der Wiederkehr" type="Weapon" id="ID_D4T_WEAPON_DAGGER_MITHRIL_WIEDERKEHR">
    <supports>Waffe, Nahkampf, Finesse, Leicht, Geworfen</supports>
    <description>
        <p>Ein meisterhaft geschmiedeter Dolch aus schimmerndem Mithril-Erz, veredelt mit einem Sigill der Wiederkehr. Er verleiht +1 auf Angriffs- und Schadensw&uuml;rfe und kehrt nach dem Werfen zur&uuml;ck.</p>
    </description>
    <setters>
        <set name="category">Waffen</set>
        <set name="cost" currency="gp">750</set>
        <set name="weight" lb="1">1</set>
        <set name="damage" type="piercing">1d4</set>
        <set name="range" value="20/60">20/60</set>
        <set name="enhancement">1</set>
        <set name="d4t:material">mithril</set>
        <set name="d4t:attack_bonus">1</set>
        <set name="d4t:damage_bonus">1</set>
        <set name="d4t:socket_slots">1</set>
        <set name="d4t:socket">ID_D4T_SIGIL_WIEDERKEHR</set>
    </setters>
</element>
```

### **B. Upgrade-Gegenstand (Sigill der Wiederkehr)**

```xml
<element name="Sigill der Wiederkehr" type="Magic Item" id="ID_D4T_SIGIL_WIEDERKEHR">
    <supports>Sigill, Upgrade</supports>
    <description>
        <p>Ein graviertes Sigill, das in eine Wurfwaffe oder einen Schild eingesetzt werden kann. Nach einem Fernkampfangriff kehrt die Waffe sofort in die Hand des Tr&auml;gers zur&uuml;ck.</p>
    </description>
    <setters>
        <set name="category">Runen und Sigille</set>
        <set name="cost" currency="gp">250</set>
        <set name="weight" lb="0">0</set>
        <set name="d4t:rarity">Uncommon</set>
        <set name="d4t:upgrade_type">sigil</set>
        <set name="d4t:compatible_with">weapon,shield</set>
        <set name="d4t:binding_cost_gp">50</set>
        <set name="d4t:extract_dc">14</set>
        <set name="d4t:effect_note">Kehrt nach Fernkampfangriff sofort in die Hand zur&uuml;ck.</set>
    </setters>
</element>
```

