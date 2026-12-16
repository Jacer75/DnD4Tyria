# **DnD4Tyria – Der Nebelrufer (Warlock)**

*Arbeitsdokument für Lore-Konzept, Begriffs-Glossar, Subklassen-Fähigkeiten und Antigravity-Spezifikation (Basis: D\&D 5e PHB 2014\)*

# **1\. Rahmenbedingungen & Zielsetzung**

* **Regelbasis:** Dungeons & Dragons 5e (2014 PHB & DMG), Aurora Builder XML-Struktur.  
* **Ziel:** Vollständige deutsche Adaption der Klasse *Warlock* (**Nebelrufer**) in die Welt von Tyria (Guild Wars / Guild Wars 2\) ohne klassische D\&D-Kosmologie (*Feywild*, *Nine Hells*, *Far Realm*, *Forgotten Realms*).  
* **Kernmotiv & Magietheorie in Tyria:** Der Charakter hat in den Nebel gerufen – und *etwas* hat geantwortet. Während Elementarmagier oder Mesmer natürliche Ley-Linien mit eigenem Verstand und eigener Kraft formen, ist ein Nebelrufer ein **lebender Riss im Gefüge**. Er öffnet einen Kanal in die Tiefen Nebel und leitet die Essenz einer übermächtigen Entität durch seinen Körper (daher Regeneration der Paktmagie bei kurzer Rast).

---

# **2\. Kosmische Verankerung: Die Drei Nebel-Schutzherren (PHB 2014\)**

| D\&D 5e Subklasse | Tyria-Subklasse | Kosmische Schicht & Pakt-Mechanik |
| :---- | :---- | :---- |
| **The Great Old One** *(Der Große Alte)* | **Das Große Alte***(Die Äußere Leere)* | Bewusstseine jenseits der Nebel (*Die Ungeschriebenen / Hungernden zwischen den Sternen*), vor denen selbst die Sechs Götter einst mit der Menschheit aus einer sterbenden Welt flohen. Kein bewusster Vertrag: Der Nebelrufer ist ein „Infizierter“, in dessen Geist sich bei einem Nebelriss oder Fraktal-Kontakt ein Splitter dieses fremdartigen Bewusstseins eingenistet hat. |
| **The Archfey** *(Der Erzfeen-Souverän)* | **Der Nebelfürst***(Die Geborenen des Widerhalls)* | Übermächtige Bewusstseine, die aus den Nebeln selbst geboren wurden, weil sich dort über Äonen kollektive Emotionen (Ekstase, Sehnsucht, Melancholie, Wandel) verdichtet haben. Unterteilt in *Strahlende Höfe* und *Schattenhöfe*. Pakte entstehen in Momenten extremer emotionaler Resonanz und fordern Erinnerungen, wahre Namen, Eide oder das Ausleben der Domäne. |
| **The Fiend** *(Der Unhold)* | **Der Gestürzte***(Die Verbannten der Unterwelt)* | Entthronte, eingekerkerte Götter und Nebel-Eroberer (z. B. Dhuum, das Echo Abaddons, Unterwelt-Tyrannen), die hinter uralten Siegeln in den Tiefen der Unterwelt oder dem Reich der Qual schmachten. Sie nutzen sterbliche Nebelrufer als Schlüsselloch in die Welt, um ihre Ketten zu schwächen und zerstörerische Essenz zu ernten. |

# **3\. Verbindliches Begriffs-Glossar (EN → DE)**

A. Kernbegriffe der Klasse

---

## 

| Eldritch Master | Meister des Schleiers | Klassenmerkmal auf Stufe 20 zur raschen Wiederherstellung der Paktmagie-Plätze. |
| :---- | :---- | :---- |

| Englisch (D\&D 5e PHB) | Deutscher Regelbegriff | Tyria-Lore-Kontext & Hinweise |
| :---- | :---- | :---- |
| **Warlock** | **Nebelrufer** | Offizieller Klassenname in DnD4Tyria (XML-ID `ID_WOTC_PHB_CLASS_WARLOCK` bleibt unverändert). |
| **Otherworldly Patron** | **Nebel-Schutzherr** | Oberbegriff für die drei Subklassen-Entitäten. |
| **Pact Magic** | **Paktmagie** | Kanalisieren fremder Nebel-Essenz durch eigene Ley-Resonanz. |
| **Eldritch Invocations** | **Nebelflüstern** | Verbotenes Wissen und Resonanz-Prägungen, die der Schutzherr dem Rufer direkt in den Geist flüstert. |
| **Pact Boon** | **Paktgabe** | • *Pact of the Chain* → **Pakt der Kette** (die Kette bindet in beide Richtungen: den Vertrauten an den Rufer und den Rufer an seinen Schutzherrn) • *Pact of the Blade* → **Pakt der Klinge** (aus kristallisierter Nebel-Essenz geformte Waffe) • *Pact of the Tome* → **Pakt des Folianten** (*Grimoire der Nebel* / *Schrifttafel der Vergessenen*) |
| **Eldritch Blast** | **Schauriger Schlag** | Fester Regelbegriff für Kompatibilität mit dem bestehenden Zauber-XML; im Flavour als roher Stoß ungezähmter Nebel- oder Leerenenergie beschrieben. |
| **Mystic Arcanum** | **Mystisches Arkanum** | Tief im Verstand eingebranntes Wissen des Schutzherren (wie ein mentales Blutstein-Fragment). |

## **B. Vollständiges Glossar: Nebelflüstern (Alle 32 Eldritch Invocations, PHB 2014\)**

### **Modifikationen für „Schauriger Schlag“ (Eldritch Blast)**

| Englisch (PHB 2014\) | Deutsch (DnD4Tyria) | Effekt-Kurzbeschreibung |
| :---- | :---- | :---- |
| **Agonizing Blast** | **Qualvoller Schlag** | Addiert Charisma-Modifikator zum Schaden von *Schauriger Schlag*. |
| **Eldritch Spear** | **Schauriger Speer** | Erhöht die Reichweite von *Schauriger Schlag* auf 90 Meter (300 Fuß). |
| **Repelling Blast** | **Zurückstoßender Schlag** | Stößt getroffene Kreaturen bis zu 3 Meter (10 Fuß) weg. |

### **Paktgaben-spezifisches Nebelflüstern**

| Englisch (PHB 2014\) | Deutsch (DnD4Tyria) | Voraussetzung & Effekt |
| :---- | :---- | :---- |
| **Voice of the Chain Master** | **Stimme des Paktmeisters** | *Pakt der Kette* – Wahrnehmung & Sprache über den Vertrauten auf derselben Existenzebene. |
| **Chains of Carceri** | **Ketten der Unterwelt** | *Stufe 15, Pakt der Kette* – Wirkt *Monster festhalten* auf Scheusale, Himmlische oder Elementare ohne Zauberplatz. |
| **Thirsting Blade** | **Durstige Klinge** | *Stufe 5, Pakt der Klinge* – Zweimal angreifen mit der Paktwaffe. |
| **Lifedrinker** | **Lebenszehrer** | *Stufe 12, Pakt der Klinge* – Zusätzlicher nekrotischer Schaden in Höhe des Charisma-Modifikators. |
| **Book of Ancient Secrets** | **Buch der Uralten Geheimnisse** | *Pakt des Folianten* – Ritualzauber jeder Klasse im Nebel-Folianten festhalten. |

### **Allgemeine Nebelflüstern (Sinne, Zauber & Kräfte)**

| Englisch (PHB 2014\) | Deutsch (DnD4Tyria) | Effekt-Kurzbeschreibung |
| :---- | :---- | :---- |
| **Armor of Shadows** | **Rüstung aus Schatten** | *Magierrüstung* beliebig oft auf sich selbst wirken. |
| **Ascendant Step** | **Schritt durch den Äther** | *Stufe 9* – *Schweben* beliebig oft auf sich selbst wirken. |
| **Beast Speech** | **Sprache der Wildnis** | *Mit Tieren sprechen* beliebig oft wirken. |
| **Beguiling Influence** | **Betörender Einfluss** | Übung in *Täuschen* und *Überzeugen*. |
| **Bewitching Whispers** | **Gebietendes Nebelflüstern** | *Stufe 7* – *Zwang* (*Compulsion*) einmal mit einem Pakt-Zauberplatz wirken. |
| **Devil’s Sight** | **Blick in die Finsternis** | Normale und magische Dunkelheit bis 36 Meter (120 Fuß) durchdringen. |
| **Dreadful Word** | **Wort der Verwirrung** | *Stufe 7* – *Verwirrung* (*Confusion*) einmal mit einem Pakt-Zauberplatz wirken. |
| **Eldritch Sight** | **Nebelsicht** | *Magie entdecken* beliebig oft wirken. |
| **Eyes of the Rune Keeper** | **Augen des Runenbewahrers** | Alle geschriebenen Sprachen lesen können. |
| **Fiendish Vigor** | **Zähigkeit der Qual** | *Falsches Leben* (1. Grad) beliebig oft auf sich selbst wirken. |
| **Gaze of Two Minds** | **Blick zweier Geister** | Durch die Sinne eines willigen Humanoiden wahrnehmen. |
| **Mask of Many Faces** | **Maske der vielen Gesichter** | *Selbstverkleidung* beliebig oft wirken. |
| **Master of Myriad Forms** | **Meister der tausend Gestalten** | *Stufe 15* – *Gestalt verändern* beliebig oft wirken. |
| **Minions of Chaos** | **Diener der Urgewalten** | *Stufe 9* – *Elementar beschwören* einmal mit Zauberplatz wirken. |
| **Mire the Mind** | **Verstand vernebeln** | *Stufe 5* – *Verlangsamen* einmal mit Zauberplatz wirken. |
| **Misty Visions** | **Nebelvisionen** | *Lautloses Trugbild* beliebig oft wirken. |
| **One with Shadows** | **Eins mit den Schatten** | *Stufe 5* – In dämmrigem Licht oder Dunkelheit unsichtbar werden. |
| **Otherworldly Leap** | **Überweltlicher Sprung** | *Stufe 9* – *Springen* beliebig oft auf sich selbst wirken. |
| **Sculptor of Flesh** | **Former des Fleisches** | *Stufe 7* – *Verwandlung* einmal mit Zauberplatz wirken. |
| **Sign of Ill Omen** | **Zeichen des Unheils** | *Stufe 5* – *Fluch* einmal mit Zauberplatz wirken. |
| **Thief of Five Fates** | **Dieb der fünf Schicksale** | *Verderben* einmal mit Zauberplatz wirken. |
| **Visions of Distant Realms** | **Visionen ferner Reiche** | *Stufe 15* – *Arkanes Auge* beliebig oft wirken. |
| **Whispers of the Grave** | **Flüstern der Toten** | *Stufe 9* – *Mit Toten sprechen* beliebig oft wirken. |
| **Witch Sight** | **Schleiersicht** | *Stufe 15* – Die wahre Gestalt von Gestaltwandlern und durch Illusionen verborgenen Kreaturen durchschauen. |

---

# **4\. Subklassen-Fähigkeiten: Anpassung an Tyria (Entwurf)**

## **A. Der Gestürzte (The Fiend) – Die Verbannten der Unterwelt**

* **Stufe 1 – Segen des Gestürzten *(Dark One’s Blessing)*:** Entzieht einer besiegten Kreatur ihre verbliebene Lebens- und Nebelessenz, um den eingekerkerten Schutzherren zu nähren, und gewährt temporäre Trefferpunkte.  
* **Stufe 6 – Fügung des Verbannten *(Dark One’s Own Luck)*:** Der Schutzherr greift aus seinem Nebel-Kerker in die Fäden des Schicksals ein (+1W10 auf einen Attributs- oder Rettungswurf).  
* **Stufe 10 – Zähigkeit der Unterwelt *(Fiendish Resilience)*:** Die Essenz der verbannten Reiche härtet den Körper gegen eine gewählte Schadensart ab.  
* **Stufe 14 – Sturz durch die Qual *(Hurl Through Hell)*:**  
  *Ab der 14\. Stufe kannst du eine Kreatur, die du mit einem Angriff triffst, durch einen Riss im Äther schleudern. Das Ziel verschwindet augenblicklich aus Tyria und stürzt durch die albtraumhaften Abgründe des Reichs der Qual und die finsteren Kerker der Gestürzten. Am Ende deines nächsten Zuges kehrt das Ziel auf das Feld zurück, das es zuvor besetzt hat (oder auf das nächste unbesetzte Feld). Handelt es sich bei dem Ziel nicht um einen Unhold (oder eine Kreatur der Tiefen Nebel), erleidet es 10W10 psychischen Schaden, während sein Verstand unter den Schrecken dieser verbannten Domäne zerbricht. Nach dem Einsatz musst du eine lange Rast beenden, bevor du dieses Merkmal erneut nutzen kannst.*

## **B. Der Nebelfürst (The Archfey) – Die Geborenen des Widerhalls**

* **Stufe 1 – Aura des Widerhalls *(Fey Presence)*:** Entfesselt eine Welle gebündelter Nebel-Emotionen – überwältigende Ekstase (*Bezaubert*) oder lähmenden Schrecken (*Verängstigt*).  
* **Stufe 6 – Nebelflucht *(Misty Escape)*:** Löst den Körper bei erlittenem Schaden wie ein Trugbild in ätherischen Nebel auf (Unsichtbarkeit \+ Teleportation bis 18 m).  
* **Stufe 10 – Geistige Spiegelung *(Beguiling Defenses)*:** Immunität gegen Bezauberung und Zurückwerfen fremder Geistesmanipulationen durch tiefe Verankerung in den emotionalen Nebel-Strömungen.  
* **Stufe 14 – Nebel-Delirium *(Dark Delirium)*:** Hüllt ein Ziel in eine überwältigende Sinnestäuschung aus den Nebeln, welche die materielle Welt Tyrias durch eine berauschende oder albtraumhafte Illusion ersetzt.

---

## **C. Das Große Alte (The Great Old One) – Die Äußere Leere**

* **Stufe 1 – Erweckter Geist *(Awakened Mind)*:** Ein Splitter des fremdartigen Bewusstseins erlaubt telepathische Projektion innerhalb von 9 Metern.  
* **Stufe 6 – Entropischer Schutz *(Entropic Ward)*:** Krümmt die Realität mit einem Hauch der äußeren Leere, um einen Angriff zu stören und dessen verzerrte Energie für den eigenen Gegenschlag zu nutzen.  
* **Stufe 10 – Gedankenbarriere *(Thought Shield)*:** Schirmt den Verstand durch die fremdartige Präsenz der Leere ab (Gedankenlesen blockiert, Resistenz gegen psychischen Schaden, psychischer Rückschlag).  
* **Stufe 14 – Leeren-Gefäß *(Create Thrall)*:** Pflanzt einer handlungsunfähigen humanoiden Kreatur einen Resonanz-Splitter der Äußeren Leere ein und knüpft eine dauerhafte telepathische Brücke.

# **5\. Offene Ausarbeitungspunkte für die Antigravity-Spezifikation**

- [x] ~~**Erweiterte Zauberlisten & Zauber-Glossar (Erledigt):** Zauber werden dynamisch über `<supports>Warlock</supports>` in der zentralen Datei `d4t-spells.xml` gesteuert. Es erfolgen keine eigenen Umbenennungen oder Neudefinitionen von Zaubern in den Klassen- bzw. Subklassen-XMLs. Werden Bonuszauber in beschreibenden Subklassen-Merkmalen erwähnt, sind verbindlich ausschließlich die existierenden deutschen Namen aus `d4t-spells.xml` per gezieltem Lookup der jeweiligen `ID_D4T_...`\-Einträge zu übernehmen.~~  
- [x] ~~**Vertraute des *Pakts der Kette* & reguläre Tierformen (Festgelegt):**~~  
  * **Spezielle Vertraute (*Pakt der Kette* –** `<supports>Familiar,Pact of the Chain</supports>` **in** `d4t-companions.xml`**):**  
    * **Schatten-Kobold (*Imp*, HG 1):** Winziger Diener aus den Tiefen der Unterwelt (Domäne der *Gestürzten*), geformt aus geronnenem Nebel-Äther und kaltem Schattenfeuer (Gestaltwandler-Formen: Ratte, Rabe, Spinne).  
    * **Fleischreißerin (*Quasit*, HG 1):** Groteske, kauernde Ausgeburt aus den dunklen Rissen der Zittergipfel / des Lornar-Passes und den Tiefen der Nebel (Domäne der *Gestürzten* / verzerrte Leeren-Essenz; Gestaltwandler-Formen: Fledermaus, Tausendfüßler, Kröte/Frosch).  
    * **Nebel-Wyrmling (*Pseudodragon*, HG 1/4):** Katzengroße, geschuppte Kreatur aus schimmerndem Astral- und Ley-Licht aus unberührten ätherischen Strömungen der Nebel (ausdrücklich kein Diener der Alt-Drachen).  
    * **Irrlicht (*Sprite*, HG 1/4):** Winziges, schwebendes Ätherwesen aus verdichteter Emotions- und Nebelmagie (Domäne der *Nebelfürsten*), unabhängig vom Blassen Baum, bewaffnet mit einem Dornenkurzbogen und der Gabe der *Herzenssicht*.  
  * **Reguläre Formen (*Find Familiar / Vertrauten finden* –** `<supports>Familiar</supports>` **in** `d4t-companions.xml`**):** Alle 15 PHB-Standardformen (Fledermaus, Katze, Krabbe, Frosch/Kröte, Falke/Fischadler, Eidechse, Oktopus, Eule, Giftschlange, Piranha, Ratte, Rabe, Seepferdchen, Spinne, Wiesel; ergänzt um Skorpion) sind mit vollständigen deutschen Statblocks in `d4t-companions.xml` hinterlegt und auf die Tyria-Fauna gemappt.  
- [ ] *Technische Umsetzung:* Die vollständigen Statblocks, Traits und Aktionen werden zentral in `d4t-companions.xml` (mit `<supports>Familiar</supports>` bzw. `<supports>Familiar,Pact of the Chain</supports>`) gepflegt, sodass sowohl der Aurora Character Builder als auch die Charakterverwaltung der Web-Plattform sie ohne Stubs direkt auslesen können.  
- [x] ~~Ausformulierte Flavour-Einleitung für die Hauptklasse *Nebelrufer* im Stil des D\&D-5e-PHB verfassen.~~  
- [x] ~~Technische XML-Regeln für Antigravity definieren (Beibehaltung von IDs, `supports`, Mechanik-Tags).~~

# **6\. Klassen-Einleitung (Flavour-Text für Quellenbuch & XML)**

## **Der Nebelrufer**

Mit einer leisen Anrufung an den Schleier hinter der Wirklichkeit lässt eine Sylvari in den schattigen Gassen von Götterfels ihre Augen in unnatürlichem Violett aufglimmen, während um sie herum die Luft zu flimmern beginnt und ein Stoß roher Ätherenergie einen Angreifer von den Füßen reißt.  
In den verlassenen Ruinen von Orr streicht ein Charr-Gelehrter über die vergilbten Seiten eines gebundenen Folianten, dessen Schriftzeichen sich im Licht einer Blutstein-Laterne beständig winden – und flüstert einen Namen, der in keinem Archiv der Abtei Durmand verzeichnet steht.  
Hoch oben auf den vereisten Graten der Zittergipfel steht ein Norn am Rande eines schimmernden Nebelrisses. Er hebt kein Trinkhorn auf die Geister der Wildnis, sondern streckt die Hand in die bodenlose Dunkelheit jenseits der Welt – denn er hat in den Nebel gerufen, und *etwas* hat geantwortet.  
Nebelrufer sind Sucher nach verbotenem Wissen und verbotener Macht, die den Schleier zwischen der materiellen Welt Tyrias und den Tiefen Nebeln durchbrochen haben. Durch Pakte, Eide oder zufällige Resonanz mit übermächtigen Wesenheiten jenseits des sterblichen Horizonts zapfen sie Kräfte an, die selbst erfahrene Elementarmagier und Mesmer mit Misstrauen betrachten.

### **Macht aus den Tiefen Nebeln**

Während ein Gelehrter der Asura die Ley-Linien Tyrias vermisst und ihre Ströme mit akribischer Disziplin lenkt, folgt die Magie eines Nebelrufers völlig anderen Gesetzen. Er formt die magischen Ströme der Welt nicht aus eigener Kraft – sondern er hat die Kräfte unaussprechlicher Wesen aus den Nebeln nach Tyria eingeladen.  
Jeder Nebelrufer trägt ein unsichtbares Band zu einer Entität aus der Hierarchie der Nebel in sich: einem gestürzten, eingekerkerten Gott aus den Abgründen der Unterwelt, einem unberechenbaren Nebelfürsten aus den emotionalen Strömungen des Äthers oder einem unbegreiflichen Bewusstsein aus der Äußeren Leere, vor dem einst selbst die Sechs Götter flohen. Wenn der Nebelrufer einen Zauber wirkt, öffnet er für einen Wimpernschlag einen Kanal und lässt die Essenz seines Schutzherren durch seinen eigenen Körper strömen. Diese fremdartige Macht zehrt an seiner sterblichen Hülle, erneuert sich jedoch nach einer kurzen Atempause so rasch, wie der Schutzherr neue Essenz durch das Band sendet.

### **Verheißung und Preis**

Ein Pakt mit einer Macht der Nebel ist niemals ohne Folgen. Manche Nebelrufer haben ihren Schutzherrn gezielt gefunden – getrieben vom Hunger nach verschollenen Geheimnissen der Vergessenen, von Rachedurst nach dem Fall der Alt-Drachen oder dem Wunsch, den Fesseln ihres Schicksals zu entkommen. Andere stolpern unfreiwillig über die Schwelle: ein Paktierer der Abtei Durmand, der ein instabiles Fraktal zu tief erforschte; ein Reisender, der in einem Moment äußerster Verzweiflung die Aufmerksamkeit eines Nebelfürsten weckte; oder ein Überlebender eines Blutstein-Risses, in dessen Verstand sich ein Splitter der Äußeren Leere eingenistet hat.  
Was der Schutzherr im Gegenzug verlangt, hängt ganz von seiner Natur ab. Ein verbannter Tyrann der Unterwelt fordert blutige Tribute oder das Schwächen uralter Siegel. Ein Nebelfürst verlangt gestohlene Erinnerungen, gelebte Ekstase oder das Einhalten seltsamer Eide. Und ein Bewusstsein der Äußeren Leere bemerkt seinen sterblichen Wirt vielleicht kaum – während dessen Verstand langsam beginnt, die Welt mit fremden Augen zu sehen.

### **Einen Nebelrufer erschaffen**

Wenn du einen Nebelrufer erschaffst, verbringe etwas Zeit damit, über deinen Schutzherrn und die Umstände eures Bundes nachzudenken. Was hat dich dazu gebracht, über die Grenzen Tyrias hinauszublicken? Hast du den Ruf aus Verzweiflung, Ehrgeiz oder reiner Neugier in die Nebel gesandt? Und war deine Bindung eine bewusste Entscheidung – oder hat dich etwas in der Dunkelheit gefunden, als du am verwundbarsten warst?  
Überlege dir auch, wie euer Pakt euren Alltag prägt. Verlangt dein Schutzherr bestimmte Aufgaben von dir, flüstert er dir in Träumen Rätsel zu oder zeigt sich eure Verbindung an deinem Körper – etwa durch schimmernde Nebeladern unter der Haut, einen Schatten, der sich leicht verzögert bewegt, oder Augen, in denen das Licht der Ley-Linien widerscheint?

#### **Schnelle Erschaffung**

Du kannst schnell einen Nebelrufer erschaffen, indem du diesen Vorschlägen folgst: Wähle zunächst **Charisma** als dein höchstes Attribut, gefolgt von **Konstitution** (oder **Geschicklichkeit**, wenn du dich im Nahkampf mit dem Pakt der Klinge behaupten willst). Wähle als Nächstes einen passenden Hintergrund wie *Gelehrter* (etwa aus den Archiven der Abtei Durmand), *Scharlatan* oder *Einsiedler*. Entscheide dich schließlich für die Zaubertricks *Schauriger Schlag* und *Kalte Hand* sowie die Zauber des 1\. Grades *Person bezaubern* und *Verwünschen*.

# **7\. Technische XML-Übersetzungsregeln für Antigravity (d4t-class-warlock.xml)**

1. **Zieldatei & Header:**  
   * Erstelle `d4t-class-warlock.xml` auf Basis von `class-warlock.xml`.  
   * Setze `<info>` analog zu `d4t-class-sorcerer.xml` (`<name>Nebelrufer</name>`, `<author url="">Aurora4Tyria</author>`, leeres `url=""`).  
   * Setze bei **allen** `<element>`\-Tags `source="DnD4Tyria"`.  
2. **ID- & Namensschema:**  
   * Hauptklasse: `id="ID_D4T_CLASS_WARLOCK"`, `name="Nebelrufer"`, Multiclass `id="ID_D4T_MULTICLASS_WARLOCK"`.  
   * Klassenmerkmale, Subklassen (Archetypes), Subklassen-Merkmale und *Nebelflüstern* (Eldritch Invocations):  
     * IDs: Ersetze `ID_WOTC_PHB_` durch `ID_D4T_` (bzw. bei Anrufungen `ID_D4T_CLASS_FEATURE_ELDRITCH_INVOCATION_...`) und korrigiere inkonsistente Schreibweisen aus dem Original (z. B. `Eldritch_Spear` → `ELDRITCH_SPEAR`, `AWAKEND_MIND` → `AWAKENED_MIND` bzw. konsistent zu den `<div element="...">`\- und `<grant>`\-Referenzen).  
     * `name`\-Attribut: Verwende das Format `"Deutscher Name (Englischer Originalname)"` (z. B. `name="Paktmagie (Pact Magic)"`, `name="Der Gestürzte (The Fiend)"`, `name="Qualvoller Schlag (Agonizing Blast)"`).  
   * `supports`\-Tags: Die internen Verknüpfungs-Tags (`Otherworldly Patron`, `Eldritch Invocation`, `Pact Boon`, `Pact of the Chain`, `Pact of the Blade`, `Pact of the Tome`) bleiben im `<supports>`\-Tag **englisch**, damit bestehende oder künftige Erweiterungen kompatibel bleiben.  
3. **Spellcasting, Zauber-IDs & Stat-Variablen:**  
   * Im `<spellcasting>`\-Block: Setze `name="Nebelrufer"`, belasse aber `<list>Warlock</list>` zwingend auf Englisch (Verknüpfung zu `d4t-spells.xml`).  
   * Passe alle `spellcasting="Warlock"`\-Attribute in `<select>`\- und `<grant>`\-Tags auf `spellcasting="Nebelrufer"` an.  
   * Passe alle `warlock:spellcasting:...`\-Variablen auf `nebelrufer:spellcasting:...` an und ersetze `level:warlock` (z. B. bei *Segen des Gestürzten* / *Dark One’s Blessing*) durch `level:nebelrufer`.  
   * **Zauber-IDs:** Ersetze ausnahmslos jedes `ID_PHB_SPELL_` (in `<grant type="Spell">`, `<extend>`, `<requirements>` und `<div element="...">`) durch `ID_D4T_SPELL_` (gemäß `d4t-spells.xml`).  
4. **Fertigkeiten & Verbesserungsauswahl (ASI) nach Sorcerer-Vorbild:**  
   * Implementiere die Fertigkeitsauswahl auf Stufe 1 analog zu `d4t-class-sorcerer.xml` über eigene `<element>`\-Definitionen (`ID_D4T_CLASS_WARLOCK_PROFICIENCIES` und `ID_D4T_WARLOCK_PROFICIENCY_...` mit `supports="Warlock-Proficiency"`) für die 7 Warlock-Fertigkeiten: *Arkane Kunde (Arcana)*, *Täuschen (Deception)*, *Geschichte (History)*, *Einschüchtern (Intimidation)*, *Nachforschung (Investigation)*, *Naturkunde (Nature)*, *Religion (Religion)*.  
   * Implementiere alle 10 Verbesserungsoptionen (`ID_D4T_IMPROVEMENT_OPTION_ABILITY_SCORE_WARLOCK_4` bis `_19` und `ID_D4T_IMPROVEMENT_OPTION_FEAT_WARLOCK_4` bis `_19`) mit den Attributs-IDs `ID_D4T_FEAT_ASI_...` direkt in `d4t-class-warlock.xml`.  
5. **Unveränderliche System-IDs & Mechanik:**  
   * Behalte sämtliche `ID_PROFICIENCY_...`, `ID_INTERNAL_...` (inklusive `ID_INTERNAL_GRANT_MULTICLASS_SPELLCASTING_SLOTS_SOLO` und `ID_INTERNAL_CONDITION_DAMAGE_RESISTANCE_PSYCHIC`) sowie alle Würfelwerte, Reichweiten (metrisch \+ Fuß in Klammern, z. B. `9m (30 feet)`), Aktionsarten (`action="Bonus Action"`, `action="Reaction"`) und Nutzungsbeschränkungen (`usage="1/Short Rest"`, `usage="1/Long Rest"`) exakt bei.  
6. **Vertraute (*Pakt der Kette*):**  
   * Verweise in `Pact of the Chain` auf die in `d4t-companions.xml` gepflegten deutschen Namen (**Schatten-Kobold**, **Fleischreißerin**, **Nebel-Wyrmling**, **Irrlicht**) und filtere über `<supports>Familiar,Pact of the Chain</supports>`.