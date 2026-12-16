/**
 * DnD4Tyria Charakter-Speicher- & XML-Dokument-Modul (.dnd5e Aurora XML)
 *
 * Bildet das Fundament für das verlustfreie Laden, Bearbeiten und Speichern von
 * Aurora-.dnd5e-Dateien direkt im Browser:
 * - Behält das ursprüngliche XMLDocument (inkl. UTF-8-BOM, XML-Deklaration, Kommentaren,
 *   CDATA-Abschnitten & Zeilenumbrüchen) als Single Source of Truth.
 * - Unterstützt direktes Überschreiben / „Speichern unter…“ via File System Access API
 *   (Chrome/Edge auf Desktop) sowie automatischen Datei-Download-Fallback (Firefox, Safari, Tablets).
 * - Stellt Aurora-konforme XML-Mutations-Helfer bereit, um künftige Verwaltungsfunktionen
 *   (z. B. Zaubervorbereitung, Währung, Inventar, Notizen, Stammdaten) verlustfrei zu schreiben.
 */

import { parseXmlString } from './auroraLoader.js';
import { parseDnd5eCharacter, ABILITY_KEYS } from './characterParser.js';

const DEFAULT_XML_DECLARATION = '<?xml version="1.0" encoding="utf-8"?>';
const AUTOSAVE_STORAGE_KEY = 'dnd4tyria_char_builder_autosave_v1';

// Deterministische CRC32-Tabelle (IEEE 802.3) für neue <element checksum="..."> Slots
const CRC32_TABLE = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
        let c = i;
        for (let k = 0; k < 8; k++) {
            c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        }
        table[i] = c >>> 0;
    }
    return table;
})();

/**
 * Berechnet die exakte 8-stellige Aurora-Builder-Hex-Checksum (IEEE-802.3 CRC32) für
 * <element registered="..." checksum="..."> Auswahl-Slots:
 *   CRC32_UTF8( parentId + name + type + requiredLevel + slotNumber + (type === 'Spell' ? supports : '') )
 * Bestehende checksum-Attribute eingelesener Dateien werden niemals überschrieben.
 * @param {string} parentId
 * @param {string} type
 * @param {string} name
 * @param {number|string} [requiredLevel=1]
 * @param {number|string} [number=1]
 * @param {string} [supports='']
 * @returns {string}
 */
export function computeSelectionChecksum(
    parentId,
    type,
    name,
    requiredLevel = 1,
    number = 1,
    supports = ''
) {
    const lvlStr = String(requiredLevel || 1);
    const numStr = String(number || 1);
    const suffix = type === 'Spell' ? String(supports || '') : '';
    const payload = `${parentId || ''}${name || ''}${type || ''}${lvlStr}${numStr}${suffix}`;
    const bytes = new TextEncoder().encode(payload);
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
        crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
}

/**
 * Erzeugt einen Standard-Dateinamen gemäß Konzeptdokument: <Charaktername>_Lvl<Stufe>.dnd5e
 * @param {object} character
 * @returns {string}
 */
export function buildDefaultExportFileName(character) {
    const name = String(character?.meta?.name || 'Neuer_Charakter')
        .trim()
        .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '')
        .replace(/\s+/g, '_');
    const level = Math.max(1, Number.parseInt(String(character?.meta?.level || 1), 10) || 1);
    return ensureDnd5eFileName(`${name || 'Charakter'}_Lvl${level}.dnd5e`);
}

const DND5E_FILE_PICKER_TYPES = [
    {
        description: 'Aurora Charakter (.dnd5e, .xml)',
        accept: {
            'application/xml': ['.dnd5e', '.xml'],
            'text/xml': ['.dnd5e', '.xml']
        }
    }
];

const CURRENCY_KEY_MAP = {
    pp: 'platinum',
    gp: 'gold',
    ep: 'electrum',
    sp: 'silver',
    cp: 'copper'
};

function getDirectChild(parent, tagName) {
    if (!parent) return null;
    return Array.from(parent.children).find((c) => c.tagName === tagName) || null;
}

function getDirectChildren(parent, tagName) {
    if (!parent) return [];
    return Array.from(parent.children).filter((c) => c.tagName === tagName);
}

function hasCdataChild(el) {
    if (!el) return false;
    return Array.from(el.childNodes).some((n) => n.nodeType === Node.CDATA_SECTION_NODE);
}

/**
 * Findet ein direktes Kind-Element oder legt es neu an.
 * @param {XMLDocument} xmlDoc
 * @param {Element} parent
 * @param {string} tagName
 * @returns {Element}
 */
export function ensureChildElement(xmlDoc, parent, tagName) {
    const existing = getDirectChild(parent, tagName);
    if (existing) return existing;

    const child = xmlDoc.createElement(tagName);
    parent.appendChild(child);
    return child;
}

/**
 * Setzt den Text- oder CDATA-Inhalt eines direkten Kind-Elements (legt es bei Bedarf an).
 * Bewahrt bestehende CDATA-Abschnitte (wie Aurora sie z. B. für <backstory> nutzt).
 * @param {XMLDocument} xmlDoc
 * @param {Element} parent
 * @param {string} tagName
 * @param {string|number} value
 * @param {{ preserveCdata?: boolean, preferCdata?: boolean }} [options]
 * @returns {boolean} true, falls sich der Wert geändert hat
 */
export function setChildText(xmlDoc, parent, tagName, value, { preserveCdata = true, preferCdata = false } = {}) {
    const nextText = String(value ?? '');
    const existing = getDirectChild(parent, tagName);
    if (existing && existing.textContent === nextText) {
        return false;
    }

    const useCdata = preferCdata || (preserveCdata && hasCdataChild(existing));
    const target = existing || ensureChildElement(xmlDoc, parent, tagName);

    if (useCdata) {
        while (target.firstChild) target.removeChild(target.firstChild);
        // CDATA darf kein "]]>" enthalten – ggf. sauber aufteilen
        const parts = nextText.split(']]>');
        parts.forEach((part, idx) => {
            if (idx > 0) {
                target.appendChild(xmlDoc.createCDATASection(']'));
                target.appendChild(xmlDoc.createCDATASection(']>' + part));
            } else {
                target.appendChild(xmlDoc.createCDATASection(part));
            }
        });
    } else {
        target.textContent = nextText;
    }
    return true;
}

/**
 * Liest eine lokale Datei als UTF-8-Text und erkennt zuverlässig ein vorhandenes UTF-8-BOM
 * (da File.prototype.text() das BOM standardmäßig entfernt).
 * @param {File} file
 * @returns {Promise<{ xmlText: string, hasBom: boolean }>}
 */
export async function readCharacterFile(file) {
    if (typeof file.arrayBuffer === 'function') {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const hasBom =
            bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
        const decoder = new TextDecoder('utf-8');
        const xmlText = decoder.decode(bytes);
        return { xmlText, hasBom };
    }
    const raw = await file.text();
    return {
        xmlText: raw.replace(/^\uFEFF/, ''),
        hasBom: raw.startsWith('\uFEFF')
    };
}

/**
 * Extrahiert Format-Metadaten (BOM, XML-Deklaration, Zeilenumbruch-Stil) aus dem Rohtext.
 * @param {string} rawXmlText
 * @param {{ hasBom?: boolean }} [overrides]
 * @returns {{ declaration: string, lineEnding: string, hasBom: boolean, hasTrailingNewline: boolean }}
 */
export function extractXmlMeta(rawXmlText, overrides = {}) {
    const raw = String(rawXmlText || '');
    const detectedBom = raw.startsWith('\uFEFF');
    const hasBom = typeof overrides.hasBom === 'boolean' ? overrides.hasBom : detectedBom;
    const withoutBom = detectedBom ? raw.slice(1) : raw;
    const declMatch = withoutBom.match(/^\s*(<\?xml[^?]*\?>)/i);
    const declaration = declMatch ? declMatch[1] : DEFAULT_XML_DECLARATION;
    const lineEnding = withoutBom.includes('\r\n') ? '\r\n' : '\n';
    const hasTrailingNewline = /\r?\n$/.test(withoutBom);

    return {
        declaration,
        lineEnding,
        hasBom,
        hasTrailingNewline
    };
}

/**
 * Prüft, ob ein XML-String wohlgeformt ist und ein <character>-Root-Element besitzt.
 * @param {string} xmlString
 * @param {string} [label]
 * @returns {XMLDocument}
 */
export function validateCharacterXml(xmlString, label = 'character.dnd5e') {
    const clean = String(xmlString || '').replace(/^\uFEFF/, '');
    const doc = parseXmlString(clean, label);
    if (!doc.documentElement || doc.documentElement.tagName !== 'character') {
        throw new Error('Ungültiges Charakter-XML: Root-Element <character> fehlt.');
    }
    return doc;
}

/**
 * Prüft, ob ein XMLDocument die für Aurora Builder zwingenden Strukturknoten enthält
 * (z. B. <information>, <display-properties><portrait><local>, <build><appearance><portrait>).
 * Hilft, unvollständige Test- oder Drittanbieter-Dateien frühzeitig zu erkennen.
 * @param {XMLDocument} xmlDoc
 * @returns {{ compatible: boolean, missing: string[] }}
 */
export function checkAuroraCompatibility(xmlDoc) {
    const root = xmlDoc?.documentElement;
    if (!root || root.tagName !== 'character') {
        return { compatible: false, missing: ['<character>'] };
    }

    const missing = [];
    const infoEl = getDirectChild(root, 'information');
    const displayEl = getDirectChild(root, 'display-properties');
    const portraitEl = getDirectChild(displayEl, 'portrait');
    const buildEl = getDirectChild(root, 'build');
    const appearanceEl = getDirectChild(buildEl, 'appearance');

    if (!infoEl) missing.push('<information>');
    if (!displayEl) missing.push('<display-properties>');
    if (!portraitEl || !getDirectChild(portraitEl, 'local')) {
        missing.push('<display-properties><portrait><local>');
    }
    if (!getDirectChild(buildEl, 'input')) missing.push('<build><input>');
    if (!getDirectChild(buildEl, 'abilities')) missing.push('<build><abilities>');
    if (!appearanceEl || !getDirectChild(appearanceEl, 'portrait')) {
        missing.push('<build><appearance><portrait>');
    }
    if (!getDirectChild(buildEl, 'elements')) missing.push('<build><elements>');
    if (!getDirectChild(buildEl, 'sum')) missing.push('<build><sum>');

    return {
        compatible: missing.length === 0,
        missing
    };
}

/**
 * Serialisiert das XMLDocument verlustfrei zurück in einen gültigen Aurora-.dnd5e-XML-String.
 * @param {XMLDocument} xmlDoc
 * @param {{ declaration?: string, lineEnding?: string, hasBom?: boolean, hasTrailingNewline?: boolean }} [xmlMeta]
 * @returns {string}
 */
export function serializeCharacterXml(xmlDoc, xmlMeta = {}) {
    if (!xmlDoc || !xmlDoc.documentElement) {
        throw new Error('Kein gültiges XML-Dokument zum Speichern vorhanden.');
    }

    const serializer = new XMLSerializer();
    let serialized = serializer.serializeToString(xmlDoc);

    const declaration = xmlMeta.declaration || DEFAULT_XML_DECLARATION;
    const lineEnding = xmlMeta.lineEnding || '\n';

    if (/^\s*<\?xml[^?]*\?>/i.test(serialized)) {
        serialized = serialized.replace(/^\s*(<\?xml[^?]*\?>)\s*/i, `${declaration}\n`);
    } else {
        serialized = `${declaration}\n${serialized}`;
    }

    // Einheitliche Zeilenumbrüche passend zur Ausgangsdatei wiederherstellen
    serialized = serialized.replace(/\r\n/g, '\n');
    if (xmlMeta.hasTrailingNewline && !serialized.endsWith('\n')) {
        serialized += '\n';
    } else if (xmlMeta.hasTrailingNewline === false) {
        serialized = serialized.replace(/\n+$/, '');
    }

    if (lineEnding === '\r\n') {
        serialized = serialized.replace(/\n/g, '\r\n');
    }

    // Sicherheitsprüfung: Nur wohlgeformtes Charakter-XML ausgeben
    validateCharacterXml(serialized);

    return xmlMeta.hasBom ? `\uFEFF${serialized}` : serialized;
}

/**
 * Kodiert den serialisierten XML-String exakt als UTF-8-Bytes (inkl. optionalem BOM).
 * @param {string} xmlString
 * @returns {Uint8Array}
 */
export function encodeCharacterXmlBytes(xmlString) {
    return new TextEncoder().encode(xmlString);
}

/**
 * Erzeugt einen sicheren Dateinamen mit .dnd5e- oder .xml-Endung.
 * @param {string} preferredName
 * @param {string} [fallbackCharacterName]
 * @returns {string}
 */
export function ensureDnd5eFileName(preferredName, fallbackCharacterName = 'character') {
    let base = String(preferredName || '').trim();
    if (!base) {
        base = String(fallbackCharacterName || 'character').trim() || 'character';
    }
    base = base.replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_').trim();
    if (!base) base = 'character';

    if (!/\.(dnd5e|xml)$/i.test(base)) {
        base += '.dnd5e';
    }
    return base;
}

/**
 * Erstellt einen vollständigen Sitzungs-Eintrag aus Rohtext, Dateiname und optionalem FileHandle.
 * @param {{
 *   id: string,
 *   xmlText: string,
 *   fileName: string,
 *   catalog: object,
 *   fileHandle?: FileSystemFileHandle|null,
 *   hasBom?: boolean
 * }} params
 * @returns {object}
 */
export function createCharacterEntry({ id, xmlText, fileName, catalog, fileHandle = null, hasBom }) {
    const xmlMeta = extractXmlMeta(xmlText, typeof hasBom === 'boolean' ? { hasBom } : {});
    const xmlDoc = validateCharacterXml(xmlText, fileName || 'character.dnd5e');
    const auroraCheck = checkAuroraCompatibility(xmlDoc);
    const character = parseDnd5eCharacter(xmlDoc, fileName, catalog);

    return {
        id,
        fileName,
        fileHandle,
        xmlDoc,
        xmlMeta,
        auroraCheck,
        character,
        isDirty: false,
        lastSavedAt: null
    };
}

/**
 * Führt eine XML-Änderung auf einem Charakter-Eintrag aus, markiert ihn als geändert
 * und berechnet bei Bedarf das gesamte ViewModel aus dem XMLDocument neu.
 *
 * Zentrale Schnittstelle für künftige Bearbeitungsfunktionen der Charakterverwaltung.
 *
 * @param {object} entry - Charakter-Eintrag aus createCharacterEntry()
 * @param {(xmlDoc: XMLDocument, entry: object) => boolean|void} mutatorFn
 * @param {object|null} [catalog] - Wenn übergeben, wird entry.character neu geparst
 * @returns {boolean} true, falls Änderungen vorgenommen wurden
 */
export function applyCharacterXmlUpdate(entry, mutatorFn, catalog = null, { syncCaches = false } = {}) {
    if (!entry?.xmlDoc || typeof mutatorFn !== 'function') return false;

    const changed = mutatorFn(entry.xmlDoc, entry);
    if (changed === false) return false;

    entry.isDirty = true;
    if (catalog) {
        entry.character = parseDnd5eCharacter(entry.xmlDoc, entry.fileName, catalog);
        if (syncCaches) {
            syncDerivedCachesToXml(entry.xmlDoc, entry.character);
        }
    }
    return true;
}

/* ============================================================================
 * Aurora-kompatible XML-Mutations-Helfer (Vorbereitung Charakterverwaltung)
 * ============================================================================ */

/**
 * Synchronisiert den Vorbereitungsstatus eines einzelnen Zaubers direkt ins XMLDocument.
 * Bewahrt alle übrigen Aurora-Attribute (name, level, id, always-prepared, known).
 * @param {XMLDocument} xmlDoc
 * @param {{ spellcastingIndex?: number, spellId?: string, spellName?: string, prepared: boolean }} params
 * @returns {boolean}
 */
export function setSpellPreparedInXml(xmlDoc, { spellcastingIndex = -1, spellId = '', spellName = '', prepared }) {
    const root = xmlDoc?.documentElement;
    const buildEl = getDirectChild(root, 'build');
    const magicEl = getDirectChild(buildEl, 'magic');
    if (!magicEl) return false;

    const scNodes = getDirectChildren(magicEl, 'spellcasting');
    if (scNodes.length === 0) return false;

    const targetBlocks =
        spellcastingIndex >= 0 && spellcastingIndex < scNodes.length
            ? [scNodes[spellcastingIndex]]
            : scNodes;

    let updated = false;
    for (const sc of targetBlocks) {
        const containers = [getDirectChild(sc, 'spells'), getDirectChild(sc, 'cantrips')].filter(Boolean);
        for (const container of containers) {
            for (const spNode of getDirectChildren(container, 'spell')) {
                const nodeId = spNode.getAttribute('id')?.trim() || '';
                const nodeName = spNode.getAttribute('name')?.trim() || '';
                const matches =
                    (spellId && nodeId === spellId) ||
                    (!spellId && spellName && nodeName === spellName);
                if (!matches) continue;

                const currentlyPrepared = spNode.getAttribute('prepared') === 'true';
                if (prepared && !currentlyPrepared) {
                    spNode.setAttribute('prepared', 'true');
                    updated = true;
                } else if (!prepared && spNode.hasAttribute('prepared')) {
                    spNode.removeAttribute('prepared');
                    updated = true;
                }
            }
        }
    }

    return updated;
}

/**
 * Aktualisiert Stammdaten (Name, Spieler, EP, Geschlecht) Aurora-konform:
 * - <display-properties> enthält in Aurora <name> (kein eigenes <player>/<experience>)
 * - <build><input> enthält <name>, <player-name>, <experience>, <gender>
 * @param {XMLDocument} xmlDoc
 * @param {{ name?: string, player?: string, experience?: string|number, gender?: string }} patch
 * @returns {boolean}
 */
export function updateCharacterMetaInXml(xmlDoc, patch = {}) {
    const root = xmlDoc?.documentElement;
    if (!root) return false;

    const displayEl = ensureChildElement(xmlDoc, root, 'display-properties');
    const buildEl = ensureChildElement(xmlDoc, root, 'build');
    const inputEl = ensureChildElement(xmlDoc, buildEl, 'input');

    let changed = false;

    if (patch.name !== undefined) {
        changed = setChildText(xmlDoc, displayEl, 'name', patch.name) || changed;
        changed = setChildText(xmlDoc, inputEl, 'name', patch.name) || changed;
    }
    if (patch.player !== undefined) {
        if (getDirectChild(displayEl, 'player')) {
            changed = setChildText(xmlDoc, displayEl, 'player', patch.player) || changed;
        }
        changed = setChildText(xmlDoc, inputEl, 'player-name', patch.player) || changed;
    }
    if (patch.experience !== undefined) {
        if (getDirectChild(displayEl, 'experience')) {
            changed = setChildText(xmlDoc, displayEl, 'experience', patch.experience) || changed;
        }
        changed = setChildText(xmlDoc, inputEl, 'experience', patch.experience) || changed;
    }
    if (patch.gender !== undefined) {
        changed = setChildText(xmlDoc, inputEl, 'gender', patch.gender) || changed;
    }

    return changed;
}

/**
 * Aktualisiert Währungsbestände (pp, gp, ep, sp, cp) im Aurora-<currency>-Knoten
 * (Standardort in Aurora: <build><input><currency>). Bestehende CDATA-Knoten
 * (<equipment>, <treasure>) bleiben unberührt.
 * @param {XMLDocument} xmlDoc
 * @param {{ pp?: number, gp?: number, ep?: number, sp?: number, cp?: number }} currencyPatch
 * @returns {boolean}
 */
export function updateCurrencyInXml(xmlDoc, currencyPatch = {}) {
    const root = xmlDoc?.documentElement;
    if (!root) return false;

    const buildEl = ensureChildElement(xmlDoc, root, 'build');
    const inputEl = ensureChildElement(xmlDoc, buildEl, 'input');
    const equipmentEl = getDirectChild(buildEl, 'equipment');

    let currencyNode =
        getDirectChild(inputEl, 'currency') ||
        getDirectChild(equipmentEl, 'currency') ||
        getDirectChild(buildEl, 'currency');

    if (!currencyNode) {
        currencyNode = ensureChildElement(xmlDoc, inputEl, 'currency');
    }

    const usesAttributes =
        currencyNode.children.length === 0 &&
        Object.values(CURRENCY_KEY_MAP).some((tag) => currencyNode.hasAttribute(tag));

    let changed = false;
    for (const [shortKey, xmlTag] of Object.entries(CURRENCY_KEY_MAP)) {
        if (currencyPatch[shortKey] === undefined) continue;
        const val = Math.max(0, Number.parseInt(String(currencyPatch[shortKey]), 10) || 0);
        const valStr = String(val);

        if (usesAttributes) {
            if (currencyNode.getAttribute(xmlTag) !== valStr) {
                currencyNode.setAttribute(xmlTag, valStr);
                changed = true;
            }
        } else {
            changed = setChildText(xmlDoc, currencyNode, xmlTag, valStr) || changed;
        }
    }

    return changed;
}

/**
 * Aktualisiert einen Basis-Attributswert unter <build><abilities>.
 * @param {XMLDocument} xmlDoc
 * @param {string} abilityKey - strength|dexterity|constitution|intelligence|wisdom|charisma
 * @param {number} baseScore
 * @returns {boolean}
 */
export function updateAbilityBaseScoreInXml(xmlDoc, abilityKey, baseScore) {
    if (!ABILITY_KEYS.includes(abilityKey)) return false;
    const root = xmlDoc?.documentElement;
    if (!root) return false;

    const buildEl = ensureChildElement(xmlDoc, root, 'build');
    const abilitiesEl = ensureChildElement(xmlDoc, buildEl, 'abilities');
    const score = Math.max(1, Math.min(30, Number.parseInt(String(baseScore), 10) || 10));
    return setChildText(xmlDoc, abilitiesEl, abilityKey, score);
}

const ITEM_ELEMENT_TYPES = new Set(['Item', 'Magic Item', 'Weapon', 'Armor']);

function collectEquipmentItemNodes(container, out = []) {
    if (!container) return out;
    for (const itemEl of getDirectChildren(container, 'item')) {
        out.push(itemEl);
        const nested = getDirectChild(itemEl, 'items');
        if (nested) collectEquipmentItemNodes(nested, out);
    }
    return out;
}

function isItemNodeEquipped(itemEl) {
    const eqNode = getDirectChild(itemEl, 'equipped');
    if (eqNode) return eqNode.textContent.trim().toLowerCase() === 'true';
    return itemEl.getAttribute('equipped') === 'true';
}

function isItemNodeAttuned(itemEl) {
    const attNode = getDirectChild(itemEl, 'attunement') || getDirectChild(itemEl, 'attuned');
    if (attNode) return attNode.textContent.trim().toLowerCase() === 'true';
    return itemEl.getAttribute('attuned') === 'true' || itemEl.getAttribute('attunement') === 'true';
}

/**
 * Synchronisiert aktive Gegenstände zwischen <build>/<equipment>, <build>/<sum>
 * (inkl. element-count) und <build>/<elements> gemäß AURORA_SCHEMA.md §1.3 Punkt 4:
 * - <sum> enthält alle ausgerüsteten oder eingestimmten Items (+ deren ausgelöste Grants).
 * - <elements> enthält auf Top-Level ausgerüstete Items, die eigene <rules> besitzen.
 * - Weder ausgerüstete noch eingestimmte Items werden aus beiden wieder entfernt.
 *
 * @param {XMLDocument} xmlDoc
 * @param {object|null} [catalog]
 * @returns {boolean}
 */
export function syncEquipmentToSumAndElementsInXml(xmlDoc, catalog = null, { removedItemIds = [] } = {}) {
    const root = xmlDoc?.documentElement;
    const buildEl = getDirectChild(root, 'build');
    const equipmentEl = getDirectChild(buildEl, 'equipment');
    const sumEl = getDirectChild(buildEl, 'sum');
    const elementsEl = getDirectChild(buildEl, 'elements');
    if (!equipmentEl || (!sumEl && !elementsEl)) return false;

    const itemsMap = catalog?.items || catalog?.elements || new Map();
    const allItemNodes = collectEquipmentItemNodes(equipmentEl);

    const allInventoryIds = new Set(removedItemIds.filter(Boolean));
    const activeItemMap = new Map(); // id -> { id, name, rawType, resolved }
    const equippedRuleItems = new Map(); // id -> { id, name, rawType, resolved }
    const activeItemGrantIds = new Map(); // grantId -> grantType
    const inactiveItemGrantIds = new Set();

    for (const removedId of removedItemIds) {
        const resolved = itemsMap.get(removedId);
        for (const gr of resolved?.rules?.grants || []) {
            if (gr.id) inactiveItemGrantIds.add(gr.id);
        }
    }

    for (const itemEl of allItemNodes) {
        const id = (itemEl.getAttribute('id') || '').trim();
        if (!id) continue;
        allInventoryIds.add(id);

        const equipped = isItemNodeEquipped(itemEl);
        const attuned = isItemNodeAttuned(itemEl);
        const resolved = itemsMap.get(id) || null;
        const name = (itemEl.getAttribute('name') || resolved?.name || id).trim();
        const rawType = resolved?.rawType || resolved?.type || 'Item';
        const grants = resolved?.rules?.grants || [];
        const hasRules =
            Boolean(resolved?.rules?.stats?.length) || Boolean(resolved?.rules?.grants?.length);

        if (equipped || attuned) {
            if (!activeItemMap.has(id)) {
                activeItemMap.set(id, { id, name, rawType, resolved });
            }
            if (equipped && hasRules && !equippedRuleItems.has(id)) {
                equippedRuleItems.set(id, { id, name, rawType, resolved });
            }
            for (const gr of grants) {
                if (gr.id) activeItemGrantIds.set(gr.id, gr.type || 'Grants');
            }
        } else {
            for (const gr of grants) {
                if (gr.id) inactiveItemGrantIds.add(gr.id);
            }
        }
    }

    let changed = false;

    // 1. <build>/<elements>: Top-Level-Item-Knoten abgleichen
    if (elementsEl) {
        const existingTopItems = new Map();
        for (const el of getDirectChildren(elementsEl, 'element')) {
            const type = el.getAttribute('type') || '';
            const id = (el.getAttribute('id') || '').trim();
            if (!id) continue;
            if (ITEM_ELEMENT_TYPES.has(type) && allInventoryIds.has(id)) {
                const isExternalActiveWithChildren =
                    activeItemMap.has(id) &&
                    !activeItemMap.get(id)?.resolved &&
                    getDirectChildren(el, 'element').length > 0;
                if (!equippedRuleItems.has(id) && !isExternalActiveWithChildren) {
                    elementsEl.removeChild(el);
                    changed = true;
                } else {
                    existingTopItems.set(id, el);
                    if (isExternalActiveWithChildren) {
                        for (const childEl of getDirectChildren(el, 'element')) {
                            const cid = (childEl.getAttribute('id') || '').trim();
                            if (cid) activeItemGrantIds.set(cid, childEl.getAttribute('type') || 'Grants');
                        }
                    }
                }
            }
        }

        for (const [id, info] of equippedRuleItems.entries()) {
            if (existingTopItems.has(id)) continue;
            const node = xmlDoc.createElement('element');
            node.setAttribute('type', info.rawType);
            node.setAttribute('name', info.name);
            node.setAttribute('id', id);
            for (const gr of info.resolved?.rules?.grants || []) {
                if (!gr.id) continue;
                const grNode = xmlDoc.createElement('element');
                grNode.setAttribute('type', gr.type || 'Grants');
                const grResolved = catalog?.elements?.get(gr.id);
                if (grResolved?.name) grNode.setAttribute('name', grResolved.name);
                grNode.setAttribute('id', gr.id);
                node.appendChild(grNode);
            }
            elementsEl.appendChild(node);
            changed = true;
        }
    }

    // 2. <build>/<sum>: Aktive Items & deren Grants abgleichen + element-count pflegen
    if (sumEl) {
        const existingSumIds = new Set();
        for (const el of getDirectChildren(sumEl, 'element')) {
            const type = el.getAttribute('type') || '';
            const id = (el.getAttribute('id') || '').trim();
            if (!id) continue;

            if (ITEM_ELEMENT_TYPES.has(type) && allInventoryIds.has(id) && !activeItemMap.has(id)) {
                sumEl.removeChild(el);
                changed = true;
                continue;
            }
            if (inactiveItemGrantIds.has(id) && !activeItemGrantIds.has(id)) {
                sumEl.removeChild(el);
                changed = true;
                continue;
            }
            existingSumIds.add(id);
        }

        for (const [id, info] of activeItemMap.entries()) {
            if (existingSumIds.has(id)) continue;
            const node = xmlDoc.createElement('element');
            node.setAttribute('type', info.rawType);
            node.setAttribute('id', id);
            sumEl.appendChild(node);
            existingSumIds.add(id);
            changed = true;
        }

        for (const [grId, grType] of activeItemGrantIds.entries()) {
            if (existingSumIds.has(grId)) continue;
            const node = xmlDoc.createElement('element');
            node.setAttribute('type', grType);
            node.setAttribute('id', grId);
            sumEl.appendChild(node);
            existingSumIds.add(grId);
            changed = true;
        }

        const totalCount = String(getDirectChildren(sumEl, 'element').length);
        if (sumEl.getAttribute('element-count') !== totalCount) {
            sumEl.setAttribute('element-count', totalCount);
            changed = true;
        }
    }

    return changed;
}

/**
 * Synchronisiert abgeleitete Aurora-Cache-Knoten (<display-properties>,
 * <magic>/<spellcasting attack|dc>, <sum element-count>) anhand des berechneten ViewModels.
 * @param {XMLDocument} xmlDoc
 * @param {object} character - Ergebnis von parseDnd5eCharacter()
 * @returns {boolean}
 */
export function syncDerivedCachesToXml(xmlDoc, character) {
    const root = xmlDoc?.documentElement;
    if (!root || !character) return false;

    let changed = false;
    const displayEl = getDirectChild(root, 'display-properties');
    if (displayEl) {
        if (character.meta?.name) {
            changed = setChildText(xmlDoc, displayEl, 'name', character.meta.name) || changed;
        }
        if (character.meta?.race && character.meta.race !== '-') {
            changed = setChildText(xmlDoc, displayEl, 'race', character.meta.race) || changed;
        }
        if (character.meta?.classDisplay && character.meta.classDisplay !== '-') {
            changed = setChildText(xmlDoc, displayEl, 'class', character.meta.classDisplay) || changed;
        }
        if (character.meta?.archetype !== undefined) {
            changed = setChildText(xmlDoc, displayEl, 'archetype', character.meta.archetype || '') || changed;
        }
        if (character.meta?.background && character.meta.background !== '-') {
            changed = setChildText(xmlDoc, displayEl, 'background', character.meta.background) || changed;
        }
        if (character.meta?.level) {
            changed = setChildText(xmlDoc, displayEl, 'level', character.meta.level) || changed;
        }
    }

    const buildEl = getDirectChild(root, 'build');
    const sumEl = getDirectChild(buildEl, 'sum');
    if (sumEl) {
        const countStr = String(getDirectChildren(sumEl, 'element').length);
        if (sumEl.getAttribute('element-count') !== countStr) {
            sumEl.setAttribute('element-count', countStr);
            changed = true;
        }
    }

    const magicEl = getDirectChild(buildEl, 'magic');
    if (magicEl && Array.isArray(character.spellcasting)) {
        const scNodes = getDirectChildren(magicEl, 'spellcasting');
        scNodes.forEach((scNode, idx) => {
            const scVm = character.spellcasting[idx];
            if (!scVm) return;
            if (scVm.attack && scNode.getAttribute('attack') !== String(scVm.attack)) {
                scNode.setAttribute('attack', String(scVm.attack));
                changed = true;
            }
            if (scVm.dc && scNode.getAttribute('dc') !== String(scVm.dc)) {
                scNode.setAttribute('dc', String(scVm.dc));
                changed = true;
            }
        });
    }

    if (character.companion) {
        changed = syncCompanionBlockToXml(xmlDoc, character.companion) || changed;
    }

    return changed;
}

/**
 * Aktualisiert Zustand/Notizen eines Gegenstands (per identifier) unter <build><equipment>
 * entsprechend dem Aurora-Schema (<equipped location="...">true</equipped>, <details card="true">).
 * Entfernt beim Ablegen/Entstimmen sauber die entsprechenden Kind-Elemente und
 * synchronisiert bei Bedarf <build>/<sum> & <build>/<elements>.
 * @param {XMLDocument} xmlDoc
 * @param {string} identifier
 * @param {{ equipped?: boolean, attuned?: boolean, location?: string, amount?: number, customName?: string, notes?: string }} patch
 * @param {object|null} [catalog]
 * @returns {boolean}
 */
export function updateItemStateInXml(xmlDoc, identifier, patch = {}, catalog = null) {
    if (!identifier) return false;
    const root = xmlDoc?.documentElement;
    const buildEl = getDirectChild(root, 'build');
    const equipmentEl = getDirectChild(buildEl, 'equipment');
    if (!equipmentEl) return false;

    function findItemNode(container) {
        for (const itemEl of getDirectChildren(container, 'item')) {
            if ((itemEl.getAttribute('identifier') || '').trim() === identifier) {
                return itemEl;
            }
            const nested = getDirectChild(itemEl, 'items');
            if (nested) {
                const found = findItemNode(nested);
                if (found) return found;
            }
        }
        return null;
    }

    const itemEl = findItemNode(equipmentEl);
    if (!itemEl) return false;

    let changed = false;
    let equipOrAttuneChanged = false;

    if (patch.amount !== undefined) {
        const nextAmount = Math.max(1, Number.parseInt(String(patch.amount), 10) || 1);
        const amountStr = String(nextAmount);
        if (itemEl.getAttribute('amount') !== amountStr) {
            itemEl.setAttribute('amount', amountStr);
            changed = true;
        }
    }

    if (patch.equipped !== undefined || patch.location !== undefined) {
        let equippedNode = getDirectChild(itemEl, 'equipped');
        const usesLegacyAttr = !equippedNode && itemEl.hasAttribute('equipped');

        if (usesLegacyAttr) {
            if (patch.equipped === false) {
                itemEl.removeAttribute('equipped');
                itemEl.removeAttribute('location');
                changed = true;
                equipOrAttuneChanged = true;
            } else {
                if (patch.equipped === true && itemEl.getAttribute('equipped') !== 'true') {
                    itemEl.setAttribute('equipped', 'true');
                    changed = true;
                    equipOrAttuneChanged = true;
                }
                if (patch.location !== undefined) {
                    if (patch.location) {
                        if (itemEl.getAttribute('location') !== patch.location) {
                            itemEl.setAttribute('location', patch.location);
                            changed = true;
                        }
                    } else if (itemEl.hasAttribute('location')) {
                        itemEl.removeAttribute('location');
                        changed = true;
                    }
                }
            }
        } else if (patch.equipped === false) {
            // In Aurora besitzen nicht ausgerüstete Items kein <equipped>-Kindelement
            if (equippedNode) {
                itemEl.removeChild(equippedNode);
                changed = true;
                equipOrAttuneChanged = true;
            }
        } else {
            if (!equippedNode && (patch.equipped === true || patch.location)) {
                equippedNode = xmlDoc.createElement('equipped');
                const detailsEl = getDirectChild(itemEl, 'details');
                if (detailsEl) itemEl.insertBefore(equippedNode, detailsEl);
                else itemEl.appendChild(equippedNode);
                changed = true;
                equipOrAttuneChanged = true;
            }
            if (equippedNode) {
                if (patch.equipped === true && equippedNode.textContent.trim().toLowerCase() !== 'true') {
                    equippedNode.textContent = 'true';
                    changed = true;
                    equipOrAttuneChanged = true;
                }
                if (patch.location !== undefined) {
                    if (patch.location) {
                        if (equippedNode.getAttribute('location') !== patch.location) {
                            equippedNode.setAttribute('location', patch.location);
                            changed = true;
                        }
                    } else if (equippedNode.hasAttribute('location')) {
                        equippedNode.removeAttribute('location');
                        changed = true;
                    }
                }
            }
        }
    }

    if (patch.attuned !== undefined) {
        const attNode = getDirectChild(itemEl, 'attunement') || getDirectChild(itemEl, 'attuned');
        if (patch.attuned === false) {
            if (attNode) {
                itemEl.removeChild(attNode);
                changed = true;
                equipOrAttuneChanged = true;
            }
            if (itemEl.hasAttribute('attuned') || itemEl.hasAttribute('attunement')) {
                itemEl.removeAttribute('attuned');
                itemEl.removeAttribute('attunement');
                changed = true;
                equipOrAttuneChanged = true;
            }
        } else if (patch.attuned === true) {
            if (attNode) {
                if (attNode.textContent.trim().toLowerCase() !== 'true') {
                    attNode.textContent = 'true';
                    changed = true;
                    equipOrAttuneChanged = true;
                }
            } else {
                const newAtt = xmlDoc.createElement('attunement');
                newAtt.textContent = 'true';
                const detailsEl = getDirectChild(itemEl, 'details');
                if (detailsEl) itemEl.insertBefore(newAtt, detailsEl);
                else itemEl.appendChild(newAtt);
                changed = true;
                equipOrAttuneChanged = true;
            }
        }
    }

    if (patch.customName !== undefined || patch.notes !== undefined) {
        const detailsEl = ensureChildElement(xmlDoc, itemEl, 'details');
        if (!detailsEl.hasAttribute('card')) detailsEl.setAttribute('card', 'true');
        if (patch.customName !== undefined) {
            changed = setChildText(xmlDoc, detailsEl, 'name', patch.customName) || changed;
        }
        if (patch.notes !== undefined) {
            changed = setChildText(xmlDoc, detailsEl, 'notes', patch.notes) || changed;
        }
    }

    if (equipOrAttuneChanged) {
        syncEquipmentToSumAndElementsInXml(xmlDoc, catalog);
    }

    return changed;
}

/**
 * Fügt dem Inventar (<build>/<equipment>) ein neues Aurora-<item> mit eigener UUID hinzu
 * und synchronisiert bei Bedarf <sum> & <elements>.
 * @param {XMLDocument} xmlDoc
 * @param {{ id: string, name: string, amount?: number, equipped?: boolean, location?: string, attuned?: boolean, sidebar?: boolean, notes?: string }} itemSpec
 * @param {object|null} [catalog]
 * @returns {string} Die erzeugte Instanz-UUID (identifier)
 */
export function addItemToXml(xmlDoc, itemSpec, catalog = null) {
    const root = xmlDoc?.documentElement;
    if (!root || (!itemSpec?.id && !itemSpec?.name)) return '';

    const buildEl = ensureChildElement(xmlDoc, root, 'build');
    const equipmentEl = ensureChildElement(xmlDoc, buildEl, 'equipment');

    const identifier =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `item-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;

    const isCustom = Boolean(itemSpec.custom || !itemSpec.id);
    const resolvedId =
        itemSpec.id ||
        `ID_D4T_CUSTOM_ITEM_${String(itemSpec.name || 'ITEM')
            .toUpperCase()
            .replace(/[^A-Z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '')
            .slice(0, 32)}_${identifier.slice(0, 6).toUpperCase()}`;

    const itemEl = xmlDoc.createElement('item');
    itemEl.setAttribute('identifier', identifier);
    itemEl.setAttribute('name', itemSpec.name || resolvedId);
    itemEl.setAttribute('id', resolvedId);
    if (isCustom) {
        itemEl.setAttribute('custom', 'true');
        if (itemSpec.weightLb !== undefined && itemSpec.weightLb !== '' && !Number.isNaN(Number(itemSpec.weightLb))) {
            itemEl.setAttribute('weight', String(Math.max(0, Number(itemSpec.weightLb))));
        }
    }
    if (itemSpec.amount && itemSpec.amount > 1) {
        itemEl.setAttribute('amount', String(Math.max(1, Number.parseInt(String(itemSpec.amount), 10) || 1)));
    }
    if (itemSpec.sidebar) {
        itemEl.setAttribute('sidebar', 'true');
    }

    if (itemSpec.equipped) {
        const eqEl = xmlDoc.createElement('equipped');
        if (itemSpec.location) eqEl.setAttribute('location', itemSpec.location);
        eqEl.textContent = 'true';
        itemEl.appendChild(eqEl);
    }
    if (itemSpec.attuned) {
        const attEl = xmlDoc.createElement('attunement');
        attEl.textContent = 'true';
        itemEl.appendChild(attEl);
    }

    const detailsEl = xmlDoc.createElement('details');
    detailsEl.setAttribute('card', 'true');
    const nameEl = xmlDoc.createElement('name');
    if (itemSpec.customName) nameEl.textContent = String(itemSpec.customName);
    const notesEl = xmlDoc.createElement('notes');
    if (itemSpec.notes) notesEl.textContent = String(itemSpec.notes);
    detailsEl.appendChild(nameEl);
    detailsEl.appendChild(notesEl);
    itemEl.appendChild(detailsEl);

    equipmentEl.appendChild(itemEl);

    if (itemSpec.equipped || itemSpec.attuned) {
        syncEquipmentToSumAndElementsInXml(xmlDoc, catalog);
    }
    return identifier;
}

/**
 * Entfernt ein Item (per identifier) aus <build>/<equipment>, bereinigt verknüpfte
 * <build>/<input>/<attacks>/<attack identifier="..."> und synchronisiert <sum> & <elements>.
 * @param {XMLDocument} xmlDoc
 * @param {string} identifier
 * @param {object|null} [catalog]
 * @returns {boolean}
 */
export function removeItemFromXml(xmlDoc, identifier, catalog = null) {
    if (!identifier) return false;
    const root = xmlDoc?.documentElement;
    const buildEl = getDirectChild(root, 'build');
    const equipmentEl = getDirectChild(buildEl, 'equipment');
    if (!equipmentEl) return false;

    let removedId = '';
    function removeFrom(container) {
        for (const itemEl of getDirectChildren(container, 'item')) {
            if ((itemEl.getAttribute('identifier') || '').trim() === identifier) {
                removedId = (itemEl.getAttribute('id') || '').trim();
                container.removeChild(itemEl);
                return true;
            }
            const nested = getDirectChild(itemEl, 'items');
            if (nested && removeFrom(nested)) return true;
        }
        return false;
    }

    const removed = removeFrom(equipmentEl);
    if (removed) {
        // Verknüpfte Angriffseinträge unter <build>/<input>/<attacks> bereinigen
        const inputEl = getDirectChild(buildEl, 'input');
        const attacksEl = getDirectChild(inputEl, 'attacks');
        if (attacksEl) {
            for (const atkEl of getDirectChildren(attacksEl, 'attack')) {
                if ((atkEl.getAttribute('identifier') || '').trim() === identifier) {
                    attacksEl.removeChild(atkEl);
                }
            }
        }
        syncEquipmentToSumAndElementsInXml(xmlDoc, catalog, {
            removedItemIds: removedId ? [removedId] : []
        });
    }
    return removed;
}

/**
 * Aktualisiert physische Erscheinungsdaten unter <build>/<appearance>.
 * @param {XMLDocument} xmlDoc
 * @param {{ age?: string, height?: string, weight?: string, eyes?: string, skin?: string, hair?: string }} patch
 * @returns {boolean}
 */
export function updateAppearanceInXml(xmlDoc, patch = {}) {
    const root = xmlDoc?.documentElement;
    if (!root) return false;

    const buildEl = ensureChildElement(xmlDoc, root, 'build');
    const appearanceEl = ensureChildElement(xmlDoc, buildEl, 'appearance');
    let changed = false;

    for (const field of ['age', 'height', 'weight', 'eyes', 'skin', 'hair']) {
        if (patch[field] !== undefined) {
            changed = setChildText(xmlDoc, appearanceEl, field, patch[field]) || changed;
        }
    }
    return changed;
}

/**
 * Aktualisiert Organisation, Symbol und Verbündete (CDATA) unter <build>/<input>/<organization>.
 * @param {XMLDocument} xmlDoc
 * @param {{ name?: string, symbol?: string, allies?: string }} patch
 * @returns {boolean}
 */
export function updateOrganizationInXml(xmlDoc, patch = {}) {
    const root = xmlDoc?.documentElement;
    if (!root) return false;

    const buildEl = ensureChildElement(xmlDoc, root, 'build');
    const inputEl = ensureChildElement(xmlDoc, buildEl, 'input');
    const orgEl = ensureChildElement(xmlDoc, inputEl, 'organization');

    let changed = false;
    if (patch.name !== undefined) {
        changed = setChildText(xmlDoc, orgEl, 'name', patch.name) || changed;
    }
    if (patch.symbol !== undefined) {
        changed = setChildText(xmlDoc, orgEl, 'symbol', patch.symbol) || changed;
    }
    if (patch.allies !== undefined) {
        changed =
            setChildText(xmlDoc, orgEl, 'allies', patch.allies, {
                preserveCdata: true,
                preferCdata: true
            }) || changed;
    }
    return changed;
}

/**
 * Konvertiert eine beliebige Bilddatei (PNG, JPG, WebP, GIF etc.) über ein Offscreen-Canvas
 * in ein sauberes, GDI+-kompatibles Standard-PNG (max. 512×512 px), damit Aurora Builder
 * beim Laden keinen „Allgemeiner Fehler in GDI+“ wirft.
 * @param {File|Blob} file
 * @param {number} [maxSize=512]
 * @returns {Promise<string>} data:image/png;base64,...
 */
export function normalizePortraitImageToPngDataUrl(file, maxSize = 512) {
    return new Promise((resolve, reject) => {
        if (!file) {
            resolve('');
            return;
        }
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Bilddatei konnte nicht gelesen werden.'));
        reader.onload = () => {
            const rawDataUrl = String(reader.result || '');
            if (typeof document === 'undefined' || typeof Image === 'undefined') {
                resolve(rawDataUrl);
                return;
            }
            const img = new Image();
            img.onerror = () => reject(new Error('Bildformat wird vom Browser nicht unterstützt.'));
            img.onload = () => {
                try {
                    const srcW = img.naturalWidth || img.width || 1;
                    const srcH = img.naturalHeight || img.height || 1;
                    const scale = Math.min(1, maxSize / Math.max(srcW, srcH));
                    const dstW = Math.max(1, Math.round(srcW * scale));
                    const dstH = Math.max(1, Math.round(srcH * scale));
                    const canvas = document.createElement('canvas');
                    canvas.width = dstW;
                    canvas.height = dstH;
                    const ctx = canvas.getContext('2d');
                    ctx.clearRect(0, 0, dstW, dstH);
                    ctx.drawImage(img, 0, 0, dstW, dstH);
                    resolve(canvas.toDataURL('image/png'));
                } catch {
                    resolve(rawDataUrl);
                }
            };
            img.src = rawDataUrl;
        };
        reader.readAsDataURL(file);
    });
}

/**
 * Speichert ein eingebettetes Portrait als Base64-CDATA unter <display-properties>/<portrait>/<base64>
 * (gemäß AURORA_SCHEMA.md §1.2) und setzt einen gültigen .png-Dateinamen in <local> sowie
 * <build>/<appearance>/<portrait>, damit Aurora Builder beim Cachen über .NET GDI+ nicht
 * versucht, auf einen leeren Dateipfad (Verzeichnis) zu schreiben („Allgemeiner Fehler in GDI+“).
 * @param {XMLDocument} xmlDoc
 * @param {string} base64OrDataUrl
 * @param {{ fileNameHint?: string }} [options]
 * @returns {boolean}
 */
export function setPortraitBase64InXml(xmlDoc, base64OrDataUrl, { fileNameHint = '' } = {}) {
    const root = xmlDoc?.documentElement;
    if (!root) return false;

    const displayEl = ensureChildElement(xmlDoc, root, 'display-properties');
    const portraitEl = ensureChildElement(xmlDoc, displayEl, 'portrait');
    const buildEl = ensureChildElement(xmlDoc, root, 'build');
    const appearanceEl = ensureChildElement(xmlDoc, buildEl, 'appearance');

    const cleanB64 = String(base64OrDataUrl || '')
        .trim()
        .replace(/^data:image\/[^;]+;base64,/i, '')
        .replace(/\s+/g, '');

    let changed = false;

    if (!cleanB64) {
        // Portrait vollständig entfernen: kein leeres CDATA und kein ungültiger <local>-Pfad
        changed = setChildText(xmlDoc, portraitEl, 'base64', '', { preserveCdata: false, preferCdata: false }) || changed;
        changed = setChildText(xmlDoc, portraitEl, 'local', '', { preserveCdata: false, preferCdata: false }) || changed;
        changed = setChildText(xmlDoc, appearanceEl, 'portrait', '', { preserveCdata: false, preferCdata: false }) || changed;
        return changed;
    }

    changed =
        setChildText(xmlDoc, portraitEl, 'base64', cleanB64, {
            preserveCdata: true,
            preferCdata: true
        }) || changed;

    const existingLocal = getDirectChild(portraitEl, 'local')?.textContent?.trim() || '';
    if (!existingLocal || !/\.(png|jpe?g|bmp|gif)$/i.test(existingLocal)) {
        const charName =
            fileNameHint ||
            getDirectChild(displayEl, 'name')?.textContent?.trim() ||
            getDirectChild(getDirectChild(buildEl, 'input'), 'name')?.textContent?.trim() ||
            'character';
        const safeSlug =
            charName
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '_')
                .replace(/^_+|_+$/g, '')
                .slice(0, 40) || 'character';
        const safeFileName = `dnd4tyria_${safeSlug}_portrait.png`;
        changed = setChildText(xmlDoc, portraitEl, 'local', safeFileName, { preserveCdata: false }) || changed;
        changed = setChildText(xmlDoc, appearanceEl, 'portrait', safeFileName, { preserveCdata: false }) || changed;
    }

    return changed;
}

/**
 * Aktualisiert Persönlichkeitsfelder, Hintergrundgeschichte (CDATA-sicher) und
 * Notizen (erhält Auroras Zwei-Spalten-Struktur <note column="left|right">) unter <build><input>.
 * @param {XMLDocument} xmlDoc
 * @param {{
 *   traits?: string,
 *   ideals?: string,
 *   bonds?: string,
 *   flaws?: string,
 *   trinket?: string,
 *   backstory?: string,
 *   notes?: string,
 *   notesLeft?: string,
 *   notesRight?: string
 * }} patch
 * @returns {boolean}
 */
export function updatePersonalityInXml(xmlDoc, patch = {}) {
    const root = xmlDoc?.documentElement;
    if (!root) return false;

    const buildEl = ensureChildElement(xmlDoc, root, 'build');
    const inputEl = ensureChildElement(xmlDoc, buildEl, 'input');

    const plainFieldMap = {
        traits: 'background-traits',
        ideals: 'background-ideals',
        bonds: 'background-bonds',
        flaws: 'background-flaws',
        trinket: 'background-trinket'
    };

    let changed = false;
    for (const [key, tag] of Object.entries(plainFieldMap)) {
        if (patch[key] !== undefined) {
            changed = setChildText(xmlDoc, inputEl, tag, patch[key]) || changed;
        }
    }

    if (patch.backstory !== undefined) {
        changed =
            setChildText(xmlDoc, inputEl, 'backstory', patch.backstory, {
                preserveCdata: true,
                preferCdata: true
            }) || changed;
    }

    if (patch.additionalFeatures !== undefined) {
        changed =
            setChildText(xmlDoc, inputEl, 'additional-features', patch.additionalFeatures, {
                preserveCdata: true,
                preferCdata: true
            }) || changed;
    }

    if (patch.quest !== undefined) {
        changed = setChildText(xmlDoc, inputEl, 'quest', patch.quest) || changed;
    }

    if (patch.notesLeft !== undefined || patch.notesRight !== undefined) {
        const notesEl = ensureChildElement(xmlDoc, inputEl, 'notes');
        const noteChildren = getDirectChildren(notesEl, 'note');
        const setColumnNote = (col, val) => {
            if (val === undefined) return;
            let node = noteChildren.find((n) => n.getAttribute('column') === col);
            if (!node) {
                node = xmlDoc.createElement('note');
                node.setAttribute('column', col);
                notesEl.appendChild(node);
            }
            const nextText = String(val ?? '');
            if (node.textContent !== nextText) {
                node.textContent = nextText;
                changed = true;
            }
        };
        setColumnNote('left', patch.notesLeft);
        setColumnNote('right', patch.notesRight);
    } else if (patch.notes !== undefined) {
        const notesEl = ensureChildElement(xmlDoc, inputEl, 'notes');
        const noteChildren = getDirectChildren(notesEl, 'note');
        const leftCol = noteChildren.find((n) => n.getAttribute('column') === 'left');

        if (leftCol) {
            const nextText = String(patch.notes ?? '');
            if (leftCol.textContent !== nextText) {
                leftCol.textContent = nextText;
                changed = true;
            }
        } else if (noteChildren.length > 0) {
            const nextText = String(patch.notes ?? '');
            if (noteChildren[0].textContent !== nextText) {
                noteChildren[0].textContent = nextText;
                changed = true;
            }
        } else {
            changed = setChildText(xmlDoc, inputEl, 'notes', patch.notes) || changed;
        }
    }

    return changed;
}

/* ============================================================================
 * Stufen-TP (rndhp), Freie Zauber (ohne Item-Krücke) & neues .dnd5e-Grundgerüst
 * ============================================================================ */

function findLevel1Element(xmlDoc) {
    const root = xmlDoc?.documentElement;
    const buildEl = getDirectChild(root, 'build');
    const elementsEl = getDirectChild(buildEl, 'elements');
    if (!elementsEl) return null;
    return (
        getDirectChildren(elementsEl, 'element').find(
            (el) => el.getAttribute('id') === 'ID_LEVEL_1'
        ) || null
    );
}

/**
 * Liest das 20-stellige rndhp-Array von ID_LEVEL_1 (füllt fehlende Stufen mit 5e-Durchschnitt auf).
 * @param {XMLDocument} xmlDoc
 * @param {number} [hdSides=8]
 * @returns {number[]}
 */
export function getLevelHpRollsFromXml(xmlDoc, hdSides = 8) {
    const avg = Math.floor(hdSides / 2) + 1;
    const lvl1 = findLevel1Element(xmlDoc);
    const raw = (lvl1?.getAttribute('rndhp') || '').trim();
    const parsed = raw
        ? raw
              .split(',')
              .map((v) => Number.parseInt(v.trim(), 10))
              .filter((n) => !Number.isNaN(n) && n >= 1)
        : [];

    const out = [];
    for (let i = 0; i < 20; i++) {
        if (i === 0) {
            out.push(parsed[0] || hdSides);
        } else {
            out.push(parsed[i] ?? avg);
        }
    }
    return out;
}

/**
 * Schreibt das komplette 20-stellige rndhp-Array direkt in das rndhp-Attribut von ID_LEVEL_1.
 * @param {XMLDocument} xmlDoc
 * @param {number[]} rolls
 * @param {number} [hdSides=8]
 * @returns {boolean}
 */
export function setAllLevelHpRollsInXml(xmlDoc, rolls, hdSides = 8) {
    const lvl1 = findLevel1Element(xmlDoc);
    if (!lvl1 || !Array.isArray(rolls)) return false;
    const avg = Math.floor(hdSides / 2) + 1;
    const normalized = [];
    for (let i = 0; i < 20; i++) {
        const fallback = i === 0 ? hdSides : avg;
        const val = Number.parseInt(String(rolls[i] ?? fallback), 10);
        const clamped = Number.isNaN(val) ? fallback : Math.max(1, Math.min(hdSides, val));
        normalized.push(i === 0 ? hdSides : clamped);
    }
    const nextStr = normalized.join(',');
    if (lvl1.getAttribute('rndhp') === nextStr) return false;
    lvl1.setAttribute('rndhp', nextStr);
    return true;
}

/**
 * Aktualisiert das Trefferwürfel-Ergebnis einer einzelnen Stufe (1-basiert, z. B. Stufe 2..20)
 * direkt an Index `level - 1` des rndhp-Attributs von ID_LEVEL_1.
 * @param {XMLDocument} xmlDoc
 * @param {number} level1Based
 * @param {number} value
 * @param {number} [hdSides=8]
 * @returns {boolean}
 */
export function setLevelHpInXml(xmlDoc, level1Based, value, hdSides = 8) {
    const idx = Number.parseInt(String(level1Based), 10) - 1;
    if (Number.isNaN(idx) || idx < 0 || idx >= 20) return false;
    const rolls = getLevelHpRollsFromXml(xmlDoc, hdSides);
    const clamped = Math.max(1, Math.min(hdSides, Number.parseInt(String(value), 10) || 1));
    const targetVal = idx === 0 ? hdSides : clamped;
    if (rolls[idx] === targetVal) return false;
    rolls[idx] = targetVal;
    return setAllLevelHpRollsInXml(xmlDoc, rolls, hdSides);
}

/**
 * Fügt einen beliebigen Zauber aus dem Kompendium frei dem Charakter hinzu – ohne Aurora-Item-Krücke.
 * Serialisiert sauber in <build>/<magic>/<spellcasting>/<spells|cantrips> (bzw. <additional>),
 * als Top-Level <element type="Spell" id="..."/> in <build>/<elements> sowie in <build>/<sum>.
 * @param {XMLDocument} xmlDoc
 * @param {object} spellDef - normalisiertes Spell-Element aus dem Katalog
 * @param {{ spellcastingIndex?: number }} [options]
 * @returns {boolean}
 */
export function addFreeSpellToXml(xmlDoc, spellDef, { spellcastingIndex = 0 } = {}) {
    const root = xmlDoc?.documentElement;
    if (!root || !spellDef?.id) return false;

    const spellId = spellDef.id;
    const spellName = spellDef.name || spellId;
    const spellLevel = Math.max(0, Number.parseInt(String(spellDef.setters?.level ?? 0), 10) || 0);

    const buildEl = ensureChildElement(xmlDoc, root, 'build');
    const elementsEl = ensureChildElement(xmlDoc, buildEl, 'elements');
    const sumEl = ensureChildElement(xmlDoc, buildEl, 'sum');
    const magicEl = ensureChildElement(xmlDoc, buildEl, 'magic');

    let changed = false;

    // 1. In <build>/<magic> eintragen
    const scNodes = getDirectChildren(magicEl, 'spellcasting');
    const targetSc =
        scNodes.length > 0
            ? scNodes[Math.max(0, Math.min(spellcastingIndex, scNodes.length - 1))]
            : null;

    if (targetSc) {
        const containerTag = spellLevel === 0 ? 'cantrips' : 'spells';
        const containerEl = ensureChildElement(xmlDoc, targetSc, containerTag);
        const alreadyInBlock = getDirectChildren(containerEl, 'spell').some(
            (n) => (n.getAttribute('id') || '').trim() === spellId
        );
        if (!alreadyInBlock) {
            const spNode = xmlDoc.createElement('spell');
            spNode.setAttribute('name', spellName);
            spNode.setAttribute('level', String(spellLevel));
            spNode.setAttribute('id', spellId);
            if (spellLevel > 0) {
                const scName = (targetSc.getAttribute('name') || '').toLowerCase();
                const scSource = (targetSc.getAttribute('source') || '').toUpperCase();
                const isWizardBook = /wizard|zaubergelehrter/i.test(scName) || scSource.includes('WIZARD');
                if (isWizardBook) {
                    spNode.setAttribute('always-prepared', 'true');
                }
                spNode.setAttribute('known', 'true');
            }
            spNode.setAttribute('source', 'free');
            containerEl.appendChild(spNode);
            changed = true;
        }
    } else {
        const additionalEl = ensureChildElement(xmlDoc, magicEl, 'additional');
        const alreadyInAdd = getDirectChildren(additionalEl, 'spell').some(
            (n) => (n.getAttribute('id') || '').trim() === spellId
        );
        if (!alreadyInAdd) {
            const spNode = xmlDoc.createElement('spell');
            spNode.setAttribute('name', spellName);
            spNode.setAttribute('level', String(spellLevel));
            spNode.setAttribute('id', spellId);
            spNode.setAttribute('source', 'free');
            additionalEl.appendChild(spNode);
            changed = true;
        }
    }

    // 2. Als <element type="Spell" id="..."/> in <build>/<elements>
    const existsInElements = getDirectChildren(elementsEl, 'element').some(
        (el) => el.getAttribute('type') === 'Spell' && (el.getAttribute('id') || '').trim() === spellId
    );
    if (!existsInElements) {
        const elNode = xmlDoc.createElement('element');
        elNode.setAttribute('type', 'Spell');
        elNode.setAttribute('name', spellName);
        elNode.setAttribute('id', spellId);
        elementsEl.appendChild(elNode);
        changed = true;
    }

    // 3. In <build>/<sum> aufnehmen & element-count aktualisieren
    const existsInSum = getDirectChildren(sumEl, 'element').some(
        (el) => (el.getAttribute('id') || '').trim() === spellId
    );
    if (!existsInSum) {
        const sumNode = xmlDoc.createElement('element');
        sumNode.setAttribute('type', 'Spell');
        sumNode.setAttribute('id', spellId);
        sumEl.appendChild(sumNode);
        changed = true;
    }
    const countStr = String(getDirectChildren(sumEl, 'element').length);
    if (sumEl.getAttribute('element-count') !== countStr) {
        sumEl.setAttribute('element-count', countStr);
    }

    return changed;
}

/**
 * Entfernt einen frei hinzugefügten (oder Proxy-)Zauber sauber aus <magic>, <elements> und <sum>.
 * @param {XMLDocument} xmlDoc
 * @param {string} spellId
 * @param {{ spellcastingIndex?: number }} [options]
 * @returns {boolean}
 */
export function removeSpellFromXml(xmlDoc, spellId, { spellcastingIndex = -1 } = {}) {
    if (!spellId) return false;
    const root = xmlDoc?.documentElement;
    const buildEl = getDirectChild(root, 'build');
    if (!buildEl) return false;

    let changed = false;

    // 1. Aus <magic>/<spellcasting> und <magic>/<additional> entfernen
    const magicEl = getDirectChild(buildEl, 'magic');
    if (magicEl) {
        const scNodes = getDirectChildren(magicEl, 'spellcasting');
        const targetBlocks =
            spellcastingIndex >= 0 && spellcastingIndex < scNodes.length
                ? [scNodes[spellcastingIndex]]
                : scNodes;
        for (const sc of targetBlocks) {
            for (const tag of ['cantrips', 'spells']) {
                const cont = getDirectChild(sc, tag);
                if (!cont) continue;
                for (const sp of getDirectChildren(cont, 'spell')) {
                    if ((sp.getAttribute('id') || '').trim() === spellId) {
                        cont.removeChild(sp);
                        changed = true;
                    }
                }
            }
        }
        const additionalEl = getDirectChild(magicEl, 'additional');
        if (additionalEl) {
            for (const sp of getDirectChildren(additionalEl, 'spell')) {
                if ((sp.getAttribute('id') || '').trim() === spellId) {
                    additionalEl.removeChild(sp);
                    changed = true;
                }
            }
        }
    }

    // 2. Top-Level <element type="Spell" id="..."/> aus <build>/<elements> entfernen
    const elementsEl = getDirectChild(buildEl, 'elements');
    if (elementsEl) {
        for (const el of getDirectChildren(elementsEl, 'element')) {
            if (el.getAttribute('type') === 'Spell' && (el.getAttribute('id') || '').trim() === spellId) {
                elementsEl.removeChild(el);
                changed = true;
            }
        }
    }

    // 3. Aus <build>/<sum> entfernen (falls nicht noch irgendwo anders im <elements>-Baum referenziert)
    const sumEl = getDirectChild(buildEl, 'sum');
    if (sumEl) {
        const stillReferenced = elementsEl
            ? Array.from(elementsEl.querySelectorAll('element')).some(
                  (el) =>
                      (el.getAttribute('id') || '').trim() === spellId ||
                      (el.getAttribute('registered') || '').trim() === spellId
              )
            : false;
        if (!stillReferenced) {
            for (const el of getDirectChildren(sumEl, 'element')) {
                if ((el.getAttribute('id') || '').trim() === spellId) {
                    sumEl.removeChild(el);
                    changed = true;
                }
            }
            const countStr = String(getDirectChildren(sumEl, 'element').length);
            if (sumEl.getAttribute('element-count') !== countStr) {
                sumEl.setAttribute('element-count', countStr);
            }
        }
    }

    return changed;
}

const AURORA_COMPANION_SKILLS = [
    ['Acrobatics', 'acrobatics', 'dexterity'],
    ['Animal Handling', 'animal handling', 'wisdom'],
    ['Arcana', 'arcana', 'intelligence'],
    ['Athletics', 'athletics', 'strength'],
    ['Deception', 'deception', 'charisma'],
    ['History', 'history', 'intelligence'],
    ['Insight', 'insight', 'wisdom'],
    ['Intimidation', 'intimidation', 'charisma'],
    ['Investigation', 'investigation', 'intelligence'],
    ['Medicine', 'medicine', 'wisdom'],
    ['Nature', 'nature', 'intelligence'],
    ['Perception', 'perception', 'wisdom'],
    ['Performance', 'performance', 'charisma'],
    ['Persuasion', 'persuasion', 'charisma'],
    ['Religion', 'religion', 'intelligence'],
    ['Sleight of Hand', 'sleight of hand', 'dexterity'],
    ['Stealth', 'stealth', 'dexterity'],
    ['Survival', 'survival', 'wisdom']
];

/**
 * Synchronisiert den Aurora-nativen <build>/<companion>-Block (Name, Attribute,
 * Rettungswürfe, Fertigkeiten) mit dem berechneten Companion-ViewModel.
 * @param {XMLDocument} xmlDoc
 * @param {object|null} companionVm
 * @returns {boolean}
 */
export function syncCompanionBlockToXml(xmlDoc, companionVm) {
    const root = xmlDoc?.documentElement;
    if (!root) return false;

    const buildEl = ensureChildElement(xmlDoc, root, 'build');
    const compEl = ensureChildElement(xmlDoc, buildEl, 'companion');
    let changed = false;

    if (!companionVm) {
        if ((compEl.getAttribute('name') || '') !== '') {
            compEl.setAttribute('name', '');
            changed = true;
        }
        if (compEl.hasAttribute('pocket')) {
            compEl.removeAttribute('pocket');
            changed = true;
        }
        return changed;
    }

    const desiredName = String(companionVm.customName || '').trim();
    if ((compEl.getAttribute('name') || '') !== desiredName) {
        compEl.setAttribute('name', desiredName);
        changed = true;
    }

    const attrsEl = ensureChildElement(xmlDoc, compEl, 'attributes');
    const savesEl = ensureChildElement(xmlDoc, compEl, 'saves');
    const skillsEl = ensureChildElement(xmlDoc, compEl, 'skills');

    const abKeys = ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'];
    for (const key of abKeys) {
        const ab = companionVm.abilities?.[key];
        const score = ab?.score ?? 10;
        const mod = ab?.modifier ?? 0;
        changed = setChildText(xmlDoc, attrsEl, key, String(score), { preserveCdata: false }) || changed;

        let saveNode = getDirectChildren(savesEl, 'save').find(
            (n) => (n.getAttribute('ability') || '').toLowerCase() === key
        );
        if (!saveNode) {
            saveNode = xmlDoc.createElement('save');
            saveNode.setAttribute('ability', key);
            savesEl.appendChild(saveNode);
            changed = true;
        }
        if (saveNode.textContent.trim() !== String(mod)) {
            saveNode.textContent = String(mod);
            changed = true;
        }
    }

    const skillBonusById = new Map((companionVm.skills || []).map((s) => [s.id, s.bonus]));
    for (const [auroraName, skillId, abKey] of AURORA_COMPANION_SKILLS) {
        const bonus = skillBonusById.has(skillId)
            ? skillBonusById.get(skillId)
            : companionVm.abilities?.[abKey]?.modifier ?? 0;
        let skNode = getDirectChildren(skillsEl, 'skill').find(
            (n) => (n.getAttribute('name') || '').toLowerCase() === auroraName.toLowerCase()
        );
        if (!skNode) {
            skNode = xmlDoc.createElement('skill');
            skNode.setAttribute('name', auroraName);
            skillsEl.appendChild(skNode);
            changed = true;
        }
        if (skNode.textContent.trim() !== String(bonus)) {
            skNode.textContent = String(bonus);
            changed = true;
        }
    }

    ensureChildElement(xmlDoc, compEl, 'portrait');
    return changed;
}

/**
 * Speichert oder entfernt den gewählten Vertrauten / Begleiter Aurora-konform
 * als <element type="Companion" id="..." /> in <build>/<elements> sowie in <build>/<sum>
 * und pflegt <build>/<companion name="...">.
 *
 * @param {XMLDocument} xmlDoc
 * @param {object|null} companionDef - ElementDefinition aus auroraLoader.js oder null zum Entfernen
 * @param {{ customName?: string, inPocketDimension?: boolean }} [options]
 * @returns {boolean}
 */
export function setCompanionInXml(xmlDoc, companionDef, { customName = undefined, inPocketDimension = false } = {}) {
    const root = xmlDoc?.documentElement;
    if (!root) return false;

    const buildEl = ensureChildElement(xmlDoc, root, 'build');
    const elementsEl = ensureChildElement(xmlDoc, buildEl, 'elements');
    const sumEl = ensureChildElement(xmlDoc, buildEl, 'sum');
    const compEl = ensureChildElement(xmlDoc, buildEl, 'companion');

    let changed = false;
    const removedIds = new Set();

    // Bestehende Top-Level <element type="Companion"/> unter <build>/<elements> entfernen
    for (const el of getDirectChildren(elementsEl, 'element')) {
        if (el.getAttribute('type') === 'Companion') {
            const oldId = (el.getAttribute('id') || el.getAttribute('registered') || '').trim();
            if (oldId) removedIds.add(oldId);
            elementsEl.removeChild(el);
            changed = true;
        }
    }

    // Entfernte Top-Level-Begleiter-IDs auch aus <sum> bereinigen (sofern nicht mehr in <elements> referenziert)
    if (removedIds.size > 0) {
        const stillInElements = new Set(
            Array.from(elementsEl.querySelectorAll('element'))
                .map((n) => (n.getAttribute('id') || n.getAttribute('registered') || '').trim())
                .filter(Boolean)
        );
        for (const sumNode of getDirectChildren(sumEl, 'element')) {
            const sId = (sumNode.getAttribute('id') || '').trim();
            if (sumNode.getAttribute('type') === 'Companion' && removedIds.has(sId) && !stillInElements.has(sId)) {
                sumEl.removeChild(sumNode);
                changed = true;
            }
        }
    }

    if (companionDef?.id) {
        const newEl = xmlDoc.createElement('element');
        newEl.setAttribute('type', 'Companion');
        newEl.setAttribute('name', companionDef.name || companionDef.id);
        newEl.setAttribute('id', companionDef.id);
        elementsEl.appendChild(newEl);
        changed = true;

        const alreadyInSum = getDirectChildren(sumEl, 'element').some(
            (n) => (n.getAttribute('id') || '').trim() === companionDef.id
        );
        if (!alreadyInSum) {
            const sumNode = xmlDoc.createElement('element');
            sumNode.setAttribute('type', 'Companion');
            sumNode.setAttribute('id', companionDef.id);
            sumEl.appendChild(sumNode);
            changed = true;
        }

        if (customName !== undefined) {
            compEl.setAttribute('name', String(customName || '').trim());
            changed = true;
        }
        if (inPocketDimension) {
            compEl.setAttribute('pocket', 'true');
        } else if (compEl.hasAttribute('pocket')) {
            compEl.removeAttribute('pocket');
        }
    } else {
        compEl.setAttribute('name', '');
        if (compEl.hasAttribute('pocket')) compEl.removeAttribute('pocket');
    }

    const countStr = String(getDirectChildren(sumEl, 'element').length);
    if (sumEl.getAttribute('element-count') !== countStr) {
        sumEl.setAttribute('element-count', countStr);
    }

    return changed;
}

/**
 * Aktualisiert optionalen Namen und Taschendimension-Status eines Begleiters unter <build>/<companion>.
 * @param {XMLDocument} xmlDoc
 * @param {{ customName?: string, inPocketDimension?: boolean }} patch
 * @returns {boolean}
 */
export function updateCompanionMetaInXml(xmlDoc, { customName, inPocketDimension } = {}) {
    const root = xmlDoc?.documentElement;
    if (!root) return false;

    const buildEl = ensureChildElement(xmlDoc, root, 'build');
    const compEl = ensureChildElement(xmlDoc, buildEl, 'companion');
    let changed = false;

    if (customName !== undefined) {
        const clean = String(customName || '').trim();
        if ((compEl.getAttribute('name') || '') !== clean) {
            compEl.setAttribute('name', clean);
            changed = true;
        }
    }

    if (inPocketDimension !== undefined) {
        const current = compEl.getAttribute('pocket') === 'true';
        if (Boolean(inPocketDimension) !== current) {
            if (inPocketDimension) {
                compEl.setAttribute('pocket', 'true');
            } else {
                compEl.removeAttribute('pocket');
            }
            changed = true;
        }
    }

    return changed;
}

const DEFAULT_RESTRICTED_WOTC_SOURCES = [
    ['ID_WOTC_SOURCE_PLAYERS_HANDBOOK', 'Player’s Handbook'],
    ['ID_WOTC_SOURCE_DUNGEON_MASTERS_GUIDE', 'Dungeon Master’s Guide'],
    ['ID_WOTC_SOURCE_MONSTER_MANUAL', 'Monster Manual'],
    ['ID_WOTC_SOURCE_LOST_MINE_OF_PHANDELVER', 'Lost Mine of Phandelver'],
    ['ID_WOTC_SOURCE_HOARD_OF_THE_DRAGON_QUEEN', 'Hoard of the Dragon Queen'],
    ['ID_WOTC_SOURCE_RISE_OF_TIAMAT', 'Rise of Tiamat'],
    ['ID_WOTC_SOURCE_PRINCES_OF_THE_APOCALYPSE', 'Princes of the Apocalypse'],
    ['ID_WOTC_SOURCE_OUT_OF_THE_ABYSS', 'Out of the Abyss'],
    ['ID_WOTC_SOURCE_SWORD_COAST_ADVENTURERS_GUIDE', 'Sword Coast Adventurer’s Guide'],
    ['ID_WOTC_SOURCE_CURSE_OF_STRAHD', 'Curse of Strahd'],
    ['ID_WOTC_SOURCE_STORM_KINGS_THUNDER', 'Storm King’s Thunder'],
    ['ID_WOTC_SOURCE_VOLOS_GUIDE_TO_MONSTERS', 'Volo’s Guide to Monsters'],
    ['ID_WOTC_SOURCE_TALES_FROM_THE_YAWNING_PORTAL', 'Tales from the Yawning Portal'],
    ['ID_SOURCE_THE_TORTLE_PACKAGE', 'The Tortle Package'],
    ['ID_WOTC_SOURCE_TOMB_OF_ANNIHILATION', 'Tomb of Annihilation'],
    ['ID_WOTC_SOURCE_ONE_GRUNG_ABOVE', 'One Grung Above'],
    ['ID_WOTC_SOURCE_XANATHARS_GUIDE_TO_EVERYTHING', 'Xanathar’s Guide to Everything'],
    ['ID_WOTC_SOURCE_MORDENKAINENS_TOME_OF_FOES', 'Mordenkainen’s Tome of Foes'],
    ['ID_WOTC_SOURCE_WATERDEEP_DRAGON_HEIST', 'Waterdeep: Dragon Heist'],
    ['ID_WOTC_SOURCE_LOST_LABORATORY_OF_KWALISH', 'Lost Laboratory of Kwalish'],
    ['ID_WOTC_SOURCE_GUILDMASTERS_GUIDE_TO_RAVNICA', 'Guildmasters’ Guide to Ravnica'],
    ['ID_WOTC_SOURCE_WATERDEEP_DUNGEON_OF_THE_MAD_MAGE', 'Waterdeep: Dungeon of the Mad Mage'],
    ['ID_WOTC_SOURCE_GHOSTS_OF_SALTMARSH', 'Ghosts of Saltmarsh'],
    ['ID_WOTC_SOURCE_ACQUISITIONS_INCORPORATED', 'Acquisitions Incorporated'],
    ['ID_SOURCE_LOCATHAH_RISING', 'Locathah Rising'],
    ['ID_WOTC_SOURCE_BALDURS_GATE_DESCENT_INTO_AVERNUS', 'Baldur’s Gate: Descent into Avernus'],
    ['ID_WOTC_SOURCE_EBERRON_RISING_FROM_THE_LAST_WAR', 'Eberron: Rising from the Last War'],
    ['ID_WOTC_SOURCE_EXPLORERS_GUIDE_TO_WILDEMOUNT', 'Explorer’s Guide to Wildemount'],
    ['ID_WOTC_SOURCE_MYTHIC_ODYSSEYS_OF_THEROS', 'Mythic Odysseys of Theros'],
    ['ID_WOTC_SOURCE_ICEWIND_DALE_RIME_OF_THE_FROSTMAIDEN', 'Icewind Dale: Rime of the Frostmaiden'],
    ['ID_WOTC_SOURCE_AL_TYRANNY_OF_DRAGONS', 'Adventurers League: Tyranny of Dragons'],
    ['ID_WOTC_SOURCE_AL_ELEMENTAL_EVIL', 'Adventurers League: Elemental Evil'],
    ['ID_WOTC_SOURCE_AL_RAGE_OF_DEMONS', 'Adventurers League: Rage of Demons'],
    ['ID_WOTC_SOURCE_AL_CURSE_OF_STRAHD', 'Adventurers League: Curse of Strahd'],
    ['ID_WOTC_SOURCE_AL_STORM_KINGS_THUNDER', 'Adventurers League: Storm King’s Thunder'],
    ['ID_WOTC_SOURCE_AL_TALES_FROM_THE_YAWNING_PORTAL', 'Adventurers League: Tales from the Yawning Portal'],
    ['ID_WOTC_SOURCE_AL_TOMB_OF_ANNIHILATION', 'Adventurers League: Tomb of Annihilation'],
    ['ID_WOTC_SOURCE_AL_WATERDEEP', 'Adventurers League: Waterdeep']
];

/**
 * Überträgt die vollständige DnD4Tyria-Quellensperrliste (38 <source> + gesperrte WotC-<element>-IDs
 * aus core/core-restricted-sources.xml) in <character>/<sources>/<restricted>, sofern das Dokument
 * noch keine vollständige Element-Sperrliste besitzt.
 * @param {XMLDocument} xmlDoc
 * @param {XMLDocument|null} restrictedSourcesDoc
 * @returns {boolean}
 */
export function applyRestrictedSourcesToXml(xmlDoc, restrictedSourcesDoc) {
    const root = xmlDoc?.documentElement;
    if (!root || !restrictedSourcesDoc?.documentElement) return false;

    const srcRestricted =
        getDirectChild(restrictedSourcesDoc.documentElement, 'restricted') ||
        (restrictedSourcesDoc.documentElement.tagName === 'restricted'
            ? restrictedSourcesDoc.documentElement
            : null);
    if (!srcRestricted) return false;

    const sourcesEl = ensureChildElement(xmlDoc, root, 'sources');
    const existingRestricted = getDirectChild(sourcesEl, 'restricted');
    if (existingRestricted && getDirectChildren(existingRestricted, 'element').length > 0) {
        return false; // Bestehende Sperrliste nicht überschreiben
    }

    const imported = xmlDoc.importNode(srcRestricted, true);
    if (existingRestricted) {
        sourcesEl.replaceChild(imported, existingRestricted);
    } else {
        sourcesEl.appendChild(imported);
    }
    return true;
}

const WEAPON_PROP_LABELS = {
    ID_INTERNAL_WEAPON_PROPERTY_AMMUNITION: 'Ammunition',
    ID_INTERNAL_WEAPON_PROPERTY_FINESSE: 'Finesse',
    ID_INTERNAL_WEAPON_PROPERTY_HEAVY: 'Heavy',
    ID_INTERNAL_WEAPON_PROPERTY_LIGHT: 'Light',
    ID_INTERNAL_WEAPON_PROPERTY_LOADING: 'Loading',
    ID_INTERNAL_WEAPON_PROPERTY_REACH: 'Reach',
    ID_INTERNAL_WEAPON_PROPERTY_SPECIAL: 'Special',
    ID_INTERNAL_WEAPON_PROPERTY_THROWN: 'Thrown',
    ID_INTERNAL_WEAPON_PROPERTY_TWOHANDED: 'Two-Handed',
    ID_INTERNAL_WEAPON_PROPERTY_VERSATILE: 'Versatile'
};

/**
 * Synchronisiert ausgerüstete Waffen in <build>/<input>/<attacks>, sodass sowohl Aurora Builder
 * als auch der Charakterbogen aktuelle Angriffsboni, Schadensformeln und Waffeneigenschaften anzeigen.
 * Bestehende manuelle Angriffe (identifier="") bleiben unberührt.
 * @param {XMLDocument} xmlDoc
 * @param {object} character - Ergebnis von parseDnd5eCharacter()
 * @param {object|null} [catalog]
 * @returns {boolean}
 */
export function syncWeaponAttacksToXml(xmlDoc, character, catalog = null) {
    const root = xmlDoc?.documentElement;
    if (!root || !character) return false;

    const buildEl = ensureChildElement(xmlDoc, root, 'build');
    const inputEl = ensureChildElement(xmlDoc, buildEl, 'input');
    const attacksEl = ensureChildElement(xmlDoc, inputEl, 'attacks');
    if (!getDirectChild(attacksEl, 'description')) {
        setChildText(xmlDoc, attacksEl, 'description', '', { preferCdata: true });
    }

    const activeIds = new Set(character.activeIds || []);
    const weaponProfs = new Set(Array.from(activeIds).filter((id) => /WEAPON_PROFICIENCY/i.test(id)));
    const hasSimple = weaponProfs.has('ID_PROFICIENCY_WEAPON_PROFICIENCY_SIMPLE_WEAPONS');
    const hasMartial = weaponProfs.has('ID_PROFICIENCY_WEAPON_PROFICIENCY_MARTIAL_WEAPONS');
    const profBonus = character.combat?.proficiencyBonus ?? 2;
    const rangedBonus = character.stats?.['ranged:attack'] || 0;
    const strMod = character.abilities?.strength?.modifier ?? 0;
    const dexMod = character.abilities?.dexterity?.modifier ?? 0;

    const allItems = character.equipment?.flat || [];
    const itemByIdentifier = new Map();
    for (const it of allItems) {
        if (it.identifier) itemByIdentifier.set(it.identifier, it);
    }

    const existingAttacksById = new Map();
    for (const atkEl of getDirectChildren(attacksEl, 'attack')) {
        const idf = (atkEl.getAttribute('identifier') || '').trim();
        if (idf) existingAttacksById.set(idf, atkEl);
    }

    let changed = false;

    // 1. Verwaiste / nicht mehr vorhandene Waffen-Angriffe entfernen; abgelegte Waffen auf displayed="false" setzen
    for (const [idf, atkEl] of existingAttacksById.entries()) {
        const item = itemByIdentifier.get(idf);
        if (!item) {
            attacksEl.removeChild(atkEl);
            existingAttacksById.delete(idf);
            changed = true;
        } else if (!item.equipped && atkEl.getAttribute('displayed') !== 'false') {
            atkEl.setAttribute('displayed', 'false');
            changed = true;
        }
    }

    // 2. Alle ausgerüsteten Waffen berechnen und in <attacks> anlegen/aktualisieren
    for (const item of allItems) {
        if (!item.identifier || !item.equipped) continue;
        const w = item.resolved || (item.id ? catalog?.items?.get(item.id) : null);
        if (!w || (w.type !== 'Weapon' && !w.damage)) continue;

        const supports = w.supports || [];
        const supportsStr = supports.join(',');
        const isFinesse = supportsStr.includes('ID_INTERNAL_WEAPON_PROPERTY_FINESSE');
        const isRanged = supportsStr.includes('RANGED') && !supportsStr.includes('MELEE');

        let abMod = strMod;
        let abilityName = 'Strength';
        if (isRanged) {
            abMod = dexMod;
            abilityName = 'Dexterity';
        } else if (isFinesse && dexMod > strMod) {
            abMod = dexMod;
            abilityName = 'Dexterity';
        }

        const enhancement = Number.parseInt(String(w.enhancement || '0'), 10) || 0;
        const proficient =
            (supportsStr.includes('SIMPLE') && hasSimple) ||
            (supportsStr.includes('MARTIAL') && hasMartial) ||
            Boolean(w.proficiencyId && weaponProfs.has(w.proficiencyId));

        const hitVal = abMod + (proficient ? profBonus : 0) + enhancement + (isRanged ? rangedBonus : 0);
        const hitStr = `${hitVal >= 0 ? '+' : ''}${hitVal} vs AC`;
        const dmgBonus = abMod + enhancement;
        const dmgBase = w.damage || '1W4';
        const dmgCore =
            dmgBonus !== 0 ? `${dmgBase}${dmgBonus > 0 ? '+' : ''}${dmgBonus}` : dmgBase;
        const dmgStr = w.damageType ? `${dmgCore} ${w.damageType}` : dmgCore;
        const rangeStr = w.range || '5 ft';
        const propList = supports.map((s) => WEAPON_PROP_LABELS[s]).filter(Boolean).join(', ');

        let atkEl = existingAttacksById.get(item.identifier);
        if (!atkEl) {
            atkEl = xmlDoc.createElement('attack');
            atkEl.setAttribute('identifier', item.identifier);
            attacksEl.appendChild(atkEl);
            existingAttacksById.set(item.identifier, atkEl);
            changed = true;
        }

        const attrs = {
            name: item.displayName || w.name,
            range: rangeStr,
            attack: hitStr,
            damage: dmgStr,
            displayed: 'true',
            ability: abilityName
        };
        for (const [k, v] of Object.entries(attrs)) {
            if (atkEl.getAttribute(k) !== v) {
                atkEl.setAttribute(k, v);
                changed = true;
            }
        }
        changed =
            setChildText(xmlDoc, atkEl, 'description', propList, {
                preserveCdata: true,
                preferCdata: true
            }) || changed;
    }

    return changed;
}

/**
 * Erzeugt ein neues, wohlgeformtes und Aurora-kompatibles .dnd5e-Basis-XMLDocument (Stufe 1).
 * @param {{
 *   name?: string,
 *   player?: string,
 *   gender?: string,
 *   generationOption?: number,
 *   hdSides?: number,
 *   restrictedSourcesDoc?: XMLDocument|null
 * }} [init]
 * @returns {XMLDocument}
 */
export function createBlankCharacterXml(init = {}) {
    const charName = init.name || 'Neuer Charakter';
    const player = init.player || '';
    const gender = init.gender || '';
    const genOption = init.generationOption ?? 2;
    const hdSides = init.hdSides || 8;
    const avg = Math.floor(hdSides / 2) + 1;
    const defaultRndHp = [hdSides, ...Array(19).fill(avg)].join(',');

    const restrictedSourcesXml = DEFAULT_RESTRICTED_WOTC_SOURCES.map(
        ([id, label]) => `\t\t\t<source id="${id}">${label}</source>`
    ).join('\n');

    const template = `${DEFAULT_XML_DECLARATION}
<character version="1.0.3" preview="false">
\t<information>
\t\t<group>DnD4Tyria</group>
\t\t<generationOption>${genOption}</generationOption>
\t</information>
\t<display-properties favorite="false">
\t\t<name></name>
\t\t<race></race>
\t\t<class></class>
\t\t<archetype></archetype>
\t\t<background></background>
\t\t<level>1</level>
\t\t<portrait>
\t\t\t<companion></companion>
\t\t\t<local></local>
\t\t\t<base64></base64>
\t\t</portrait>
\t</display-properties>
\t<build>
\t\t<input>
\t\t\t<name></name>
\t\t\t<gender></gender>
\t\t\t<player-name></player-name>
\t\t\t<experience>0</experience>
\t\t\t<attacks>
\t\t\t\t<description><![CDATA[]]></description>
\t\t\t</attacks>
\t\t\t<backstory><![CDATA[]]></backstory>
\t\t\t<background-trinket></background-trinket>
\t\t\t<background-traits></background-traits>
\t\t\t<background-ideals></background-ideals>
\t\t\t<background-bonds></background-bonds>
\t\t\t<background-flaws></background-flaws>
\t\t\t<background>
\t\t\t\t<feature name="">
\t\t\t\t\t<description><![CDATA[]]></description>
\t\t\t\t</feature>
\t\t\t</background>
\t\t\t<organization>
\t\t\t\t<name></name>
\t\t\t\t<symbol></symbol>
\t\t\t\t<allies><![CDATA[]]></allies>
\t\t\t</organization>
\t\t\t<additional-features><![CDATA[]]></additional-features>
\t\t\t<currency>
\t\t\t\t<copper>0</copper>
\t\t\t\t<silver>0</silver>
\t\t\t\t<electrum>0</electrum>
\t\t\t\t<gold>0</gold>
\t\t\t\t<platinum>0</platinum>
\t\t\t\t<equipment><![CDATA[]]></equipment>
\t\t\t\t<treasure><![CDATA[]]></treasure>
\t\t\t</currency>
\t\t\t<notes>
\t\t\t\t<note column="left"></note>
\t\t\t\t<note column="right"></note>
\t\t\t</notes>
\t\t\t<quest></quest>
\t\t</input>
\t\t<appearance>
\t\t\t<portrait></portrait>
\t\t\t<age></age>
\t\t\t<height></height>
\t\t\t<weight></weight>
\t\t\t<eyes></eyes>
\t\t\t<skin></skin>
\t\t\t<hair></hair>
\t\t</appearance>
\t\t<abilities available-points="0">
\t\t\t<strength>10</strength>
\t\t\t<dexterity>10</dexterity>
\t\t\t<constitution>10</constitution>
\t\t\t<intelligence>10</intelligence>
\t\t\t<wisdom>10</wisdom>
\t\t\t<charisma>10</charisma>
\t\t</abilities>
\t\t<elements level-count="1" registered-count="0">
\t\t\t<element type="Option" name="Feats" id="ID_INTERNAL_OPTION_ALLOW_FEATS" />
\t\t\t<element type="Option" name="Multiclassing" id="ID_INTERNAL_OPTION_ALLOW_MULTICLASSING">
\t\t\t\t<element type="Grants" name="Multiclass Spellcasting" id="ID_INTERNAL_GRANTS_MULTICLASS_SPELLCASTING" />
\t\t\t</element>
\t\t\t<element type="Level" name="1" id="ID_LEVEL_1" rndhp="${defaultRndHp}">
\t\t\t\t<element type="Race" name="Race" requiredLevel="1" checksum="1597ef76" registered="" />
\t\t\t\t<element type="Class" name="Class" requiredLevel="1" checksum="33a7b15b" registered="" />
\t\t\t\t<element type="Background" name="Background" requiredLevel="1" checksum="6a621392" registered="" />
\t\t\t\t<element type="Alignment" name="Alignment" requiredLevel="1" checksum="c9ac49d5" registered="" />
\t\t\t\t<element type="Deity" name="Deity" requiredLevel="1" checksum="989cce4c" registered="" />
\t\t\t\t<element type="Grants" name="Base" id="ID_INTERNAL_GRANTS_CHARACTER_BASE" />
\t\t\t\t<element type="Grants" name="Spellcasting Base" id="ID_INTERNAL_GRANTS_SPELLCASTING_BASE" />
\t\t\t\t<element type="Grants" name="Base Armor Class" id="ID_INTERNAL_GRANTS_ARMOR_CLASS_BASE" />
\t\t\t\t<element type="Grants" name="Dexterity Modifier" id="ID_INTERNAL_GRANTS_ARMOR_CLASS_DEXTERITY_MODIFIER" />
\t\t\t\t<element type="Grants" name="Constitution Modifier" id="ID_INTERNAL_GRANTS_HP_CONSTITUTION_MODIFIER" />
\t\t\t</element>
\t\t</elements>
\t\t<defenses>
\t\t\t<conditional></conditional>
\t\t</defenses>
\t\t<companion name="">
\t\t\t<attributes>
\t\t\t\t<strength>10</strength>
\t\t\t\t<dexterity>10</dexterity>
\t\t\t\t<constitution>10</constitution>
\t\t\t\t<intelligence>10</intelligence>
\t\t\t\t<wisdom>10</wisdom>
\t\t\t\t<charisma>10</charisma>
\t\t\t</attributes>
\t\t\t<saves>
\t\t\t\t<save ability="strength">0</save>
\t\t\t\t<save ability="dexterity">0</save>
\t\t\t\t<save ability="constitution">0</save>
\t\t\t\t<save ability="intelligence">0</save>
\t\t\t\t<save ability="wisdom">0</save>
\t\t\t\t<save ability="charisma">0</save>
\t\t\t</saves>
\t\t\t<skills>
\t\t\t\t<skill name="Acrobatics">0</skill>
\t\t\t\t<skill name="Animal Handling">0</skill>
\t\t\t\t<skill name="Arcana">0</skill>
\t\t\t\t<skill name="Athletics">0</skill>
\t\t\t\t<skill name="Deception">0</skill>
\t\t\t\t<skill name="History">0</skill>
\t\t\t\t<skill name="Insight">0</skill>
\t\t\t\t<skill name="Intimidation">0</skill>
\t\t\t\t<skill name="Investigation">0</skill>
\t\t\t\t<skill name="Medicine">0</skill>
\t\t\t\t<skill name="Nature">0</skill>
\t\t\t\t<skill name="Perception">0</skill>
\t\t\t\t<skill name="Performance">0</skill>
\t\t\t\t<skill name="Persuasion">0</skill>
\t\t\t\t<skill name="Religion">0</skill>
\t\t\t\t<skill name="Sleight of Hand">0</skill>
\t\t\t\t<skill name="Stealth">0</skill>
\t\t\t\t<skill name="Survival">0</skill>
\t\t\t</skills>
\t\t\t<portrait location="local"></portrait>
\t\t</companion>
\t\t<equipment>
\t\t\t<storage name="#1" />
\t\t\t<storage name="#2" />
\t\t</equipment>
\t\t<sum element-count="0" />
\t\t<magic />
\t</build>
\t<sources>
\t\t<restricted>
${restrictedSourcesXml}
\t\t</restricted>
\t</sources>
</character>`;

    const doc = validateCharacterXml(template, 'new-character.dnd5e');
    updateCharacterMetaInXml(doc, { name: charName, player, gender });
    if (init.restrictedSourcesDoc) {
        applyRestrictedSourcesToXml(doc, init.restrictedSourcesDoc);
    }
    return doc;
}

/* ============================================================================
 * Automatische Browser-Zwischenspeicherung (localStorage)
 * ============================================================================ */

/**
 * Speichert den aktuellen Arbeitsstand des aktiven Charakters im localStorage.
 * @param {object|null} activeEntry
 */
export function saveAutosaveSnapshot(activeEntry) {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (!activeEntry?.xmlDoc) return;
    try {
        const xmlText = serializeCharacterXml(activeEntry.xmlDoc, activeEntry.xmlMeta);
        const payload = {
            savedAt: new Date().toISOString(),
            fileName: activeEntry.fileName || buildDefaultExportFileName(activeEntry.character),
            charName: activeEntry.character?.meta?.name || 'Charakter',
            level: activeEntry.character?.meta?.level || 1,
            classDisplay: activeEntry.character?.meta?.classDisplay || '',
            race: activeEntry.character?.meta?.race || '',
            isDirty: Boolean(activeEntry.isDirty),
            xmlText
        };
        window.localStorage.setItem(AUTOSAVE_STORAGE_KEY, JSON.stringify(payload));
    } catch (err) {
        // Bei sehr großen Base64-Portraits kann localStorage-Quota erreicht werden – still abfangen
        console.warn('[CharacterStorage] Autosave übersprungen:', err.message);
    }
}

/**
 * Lädt den zuletzt zwischengespeicherten Arbeitsstand aus dem localStorage.
 * @returns {{ savedAt: string, fileName: string, charName: string, level: number, classDisplay: string, race: string, isDirty: boolean, xmlText: string }|null}
 */
export function loadAutosaveSnapshot() {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    try {
        const raw = window.localStorage.getItem(AUTOSAVE_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed?.xmlText) return null;
        return parsed;
    } catch {
        return null;
    }
}

/**
 * Löscht den zwischengespeicherten Arbeitsstand aus dem localStorage.
 */
export function clearAutosaveSnapshot() {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
        window.localStorage.removeItem(AUTOSAVE_STORAGE_KEY);
    } catch {
        // ignorieren
    }
}

/**
 * Prüft, ob der Browser die File System Access API zum Speichern unterstützt.
 * @returns {boolean}
 */
export function supportsFileSystemAccess() {
    return typeof window !== 'undefined' && typeof window.showSaveFilePicker === 'function';
}

/**
 * Prüft, ob der Browser die File System Access API zum Öffnen unterstützt.
 * @returns {boolean}
 */
export function supportsOpenFilePicker() {
    return typeof window !== 'undefined' && typeof window.showOpenFilePicker === 'function';
}

/**
 * Öffnet .dnd5e/.xml-Dateien über die File System Access API und liefert
 * sowohl File als auch FileSystemFileHandle für späteres direktes Speichern zurück.
 * @returns {Promise<{ supported: boolean, cancelled: boolean, files: Array<{ file: File, fileHandle: FileSystemFileHandle|null }> }>}
 */
export async function openCharacterFilesWithPicker() {
    if (!supportsOpenFilePicker()) {
        return { supported: false, cancelled: false, files: [] };
    }

    try {
        const handles = await window.showOpenFilePicker({
            multiple: true,
            excludeAcceptAllOption: false,
            types: DND5E_FILE_PICKER_TYPES
        });
        const files = await Promise.all(
            handles.map(async (fileHandle) => ({
                file: await fileHandle.getFile(),
                fileHandle
            }))
        );
        return { supported: true, cancelled: false, files };
    } catch (err) {
        if (err?.name === 'AbortError') {
            return { supported: true, cancelled: true, files: [] };
        }
        console.warn('[CharacterStorage] showOpenFilePicker nicht verfügbar, nutze Fallback:', err);
        return { supported: false, cancelled: false, files: [] };
    }
}

/**
 * Extrahiert abgelegte Dateien aus einem Drag&Drop-Event und versucht dabei,
 * FileSystemFileHandles mitzunehmen (ermöglicht späteres direktes Überschreiben in Chrome/Edge).
 * WICHTIG: Muss synchron im drop-Event-Handler aufgerufen werden!
 * @param {DataTransfer|null} dataTransfer
 * @returns {Promise<Array<{ file: File, fileHandle: FileSystemFileHandle|null }>>}
 */
export function extractDroppedFilesWithHandles(dataTransfer) {
    if (!dataTransfer) return Promise.resolve([]);

    const items = Array.from(dataTransfer.items || []).filter((item) => item.kind === 'file');
    if (items.length > 0 && typeof items[0].getAsFileSystemHandle === 'function') {
        const tasks = items.map((item) => {
            const fallbackFile = item.getAsFile();
            const handlePromise = item.getAsFileSystemHandle().catch(() => null);
            return handlePromise.then(async (handle) => {
                if (handle && handle.kind === 'file') {
                    try {
                        const file = await handle.getFile();
                        return { file, fileHandle: handle };
                    } catch {
                        // Fallback auf synchrones File-Objekt
                    }
                }
                return fallbackFile ? { file: fallbackFile, fileHandle: null } : null;
            });
        });

        return Promise.all(tasks).then((results) => results.filter(Boolean));
    }

    const fallbackFiles = Array.from(dataTransfer.files || []).map((file) => ({
        file,
        fileHandle: null
    }));
    return Promise.resolve(fallbackFiles);
}

async function verifyWritePermission(fileHandle) {
    if (!fileHandle) return false;
    const opts = { mode: 'readwrite' };
    if (typeof fileHandle.queryPermission === 'function') {
        const state = await fileHandle.queryPermission(opts);
        if (state === 'granted') return true;
    }
    if (typeof fileHandle.requestPermission === 'function') {
        const state = await fileHandle.requestPermission(opts);
        return state === 'granted';
    }
    return true;
}

/**
 * Schreibt einen XML-String (exakt UTF-8-kodiert, inkl. BOM falls vorhanden)
 * direkt in ein bestehendes FileSystemFileHandle.
 * @param {FileSystemFileHandle} fileHandle
 * @param {string} xmlString
 */
export async function saveCharacterToHandle(fileHandle, xmlString) {
    const granted = await verifyWritePermission(fileHandle);
    if (!granted) {
        const err = new Error('Schreibberechtigung für die Datei wurde nicht erteilt.');
        err.code = 'PERMISSION_DENIED';
        throw err;
    }

    const bytes = encodeCharacterXmlBytes(xmlString);
    const writable = await fileHandle.createWritable();
    try {
        await writable.write(bytes);
        await writable.close();
    } catch (err) {
        try {
            await writable.abort();
        } catch {
            // ignorieren
        }
        throw err;
    }
}

/**
 * Löst einen klassischen Browser-Download für die .dnd5e-Datei aus (Fallback für Firefox/Safari/Tablets).
 * @param {string} xmlString
 * @param {string} fileName
 */
export function downloadCharacterXml(xmlString, fileName) {
    const safeName = ensureDnd5eFileName(fileName);
    const bytes = encodeCharacterXmlBytes(xmlString);
    const blob = new Blob([bytes], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = safeName;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Speichert einen Charakter-Eintrag als .dnd5e-Datei.
 * - Bei vorhandenem FileHandle (und saveAs=false): schreibt direkt zurück in die Quelldatei.
 * - Bei unterstütztem showSaveFilePicker: öffnet nativen „Speichern unter…“-Dialog und merkt sich das Handle.
 * - Sonst: startet einen .dnd5e-Download (bei saveAs optional mit Dateinamen-Dialog).
 *
 * @param {object} entry - Charakter-Eintrag aus createCharacterEntry()
 * @param {{ saveAs?: boolean, promptOnDownloadSaveAs?: boolean }} [options]
 * @returns {Promise<{ saved: boolean, cancelled?: boolean, method?: 'handle'|'save-as'|'download', fileName?: string, fileHandle?: FileSystemFileHandle|null }>}
 */
export async function saveCharacterEntry(entry, { saveAs = false, promptOnDownloadSaveAs = true } = {}) {
    if (!entry?.xmlDoc) {
        throw new Error('Kein geladener Charakter zum Speichern vorhanden.');
    }

    const xmlString = serializeCharacterXml(entry.xmlDoc, entry.xmlMeta);
    const suggestedName = ensureDnd5eFileName(entry.fileName, entry.character?.meta?.name);

    // 1. Direktes Überschreiben über bekanntes FileHandle
    if (!saveAs && entry.fileHandle) {
        try {
            await saveCharacterToHandle(entry.fileHandle, xmlString);
            entry.isDirty = false;
            entry.lastSavedAt = new Date();
            return {
                saved: true,
                method: 'handle',
                fileName: entry.fileName,
                fileHandle: entry.fileHandle
            };
        } catch (err) {
            if (err?.name === 'AbortError') {
                return { saved: false, cancelled: true };
            }
            if (err?.code !== 'PERMISSION_DENIED') {
                throw err;
            }
        }
    }

    // 2. Nativer „Speichern unter…“-Dialog (Chrome / Edge Desktop)
    if (supportsFileSystemAccess()) {
        try {
            const newHandle = await window.showSaveFilePicker({
                suggestedName,
                excludeAcceptAllOption: false,
                types: DND5E_FILE_PICKER_TYPES
            });
            await saveCharacterToHandle(newHandle, xmlString);

            entry.fileHandle = newHandle;
            entry.fileName = newHandle.name || suggestedName;
            if (entry.character) {
                entry.character.fileName = entry.fileName;
            }
            entry.isDirty = false;
            entry.lastSavedAt = new Date();

            return {
                saved: true,
                method: 'save-as',
                fileName: entry.fileName,
                fileHandle: newHandle
            };
        } catch (err) {
            if (err?.name === 'AbortError') {
                return { saved: false, cancelled: true };
            }
            console.warn('[CharacterStorage] showSaveFilePicker fehlgeschlagen, nutze Download-Fallback:', err);
        }
    }

    // 3. Universeller Download-Fallback (Safari, Firefox, iPad/Android-Tablets)
    let targetName = suggestedName;
    if (saveAs && promptOnDownloadSaveAs && typeof window !== 'undefined' && typeof window.prompt === 'function') {
        const entered = window.prompt('Dateiname für den Export (.dnd5e):', suggestedName);
        if (entered === null) {
            return { saved: false, cancelled: true };
        }
        targetName = ensureDnd5eFileName(entered, entry.character?.meta?.name);
    }

    downloadCharacterXml(xmlString, targetName);
    entry.fileName = targetName;
    if (entry.character) {
        entry.character.fileName = targetName;
    }
    entry.isDirty = false;
    entry.lastSavedAt = new Date();

    return {
        saved: true,
        method: 'download',
        fileName: targetName,
        fileHandle: null
    };
}
