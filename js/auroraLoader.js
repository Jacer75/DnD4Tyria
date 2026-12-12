/**
 * DnD4Tyria Aurora-Loader (Single Source of Truth für Items, Zauber & Regeln)
 *
 * Lädt /de/aurora/items/items_manifest.xml sowie die Regel- und Zauber-Dateien
 * aus /de/aurora/DnD4Tyria.index parallel via Promise.allSettled() und indiziert
 * sämtliche <element id="..."> normalisiert und duplikatsicher im Arbeitsspeicher.
 */

const ITEMS_MANIFEST_URL = new URL('../de/aurora/items/items_manifest.xml', import.meta.url).href;
const AURORA_INDEX_URL = new URL('../de/aurora/DnD4Tyria.index', import.meta.url).href;
const AURORA_BASE_URL = new URL('../de/aurora/', import.meta.url).href;

let cachedCatalogPromise = null;

const RARITY_MAP = {
    common: { key: 'common', label: 'Gewöhnlich' },
    gewöhnlich: { key: 'common', label: 'Gewöhnlich' },
    gewoehnlich: { key: 'common', label: 'Gewöhnlich' },
    uncommon: { key: 'uncommon', label: 'Ungewöhnlich' },
    ungewöhnlich: { key: 'uncommon', label: 'Ungewöhnlich' },
    ungewoehnlich: { key: 'uncommon', label: 'Ungewöhnlich' },
    rare: { key: 'rare', label: 'Selten' },
    selten: { key: 'rare', label: 'Selten' },
    'very rare': { key: 'very-rare', label: 'Sehr Selten' },
    'very-rare': { key: 'very-rare', label: 'Sehr Selten' },
    'sehr selten': { key: 'very-rare', label: 'Sehr Selten' },
    legendary: { key: 'legendary', label: 'Legendär' },
    legendär: { key: 'legendary', label: 'Legendär' },
    legendaer: { key: 'legendary', label: 'Legendär' },
    artifact: { key: 'artifact', label: 'Artefakt' },
    artefakt: { key: 'artifact', label: 'Artefakt' },
    unique: { key: 'unique', label: 'Einzigartig' },
    einzigartig: { key: 'unique', label: 'Einzigartig' }
};

const TYPE_LABELS = {
    Item: 'Ausrüstung',
    'Magic Item': 'Magischer Gegenstand',
    Weapon: 'Waffe',
    Armor: 'Rüstung',
    Spell: 'Zauber',
    Feat: 'Talent',
    Class: 'Klasse',
    'Class Feature': 'Klassenmerkmal',
    Archetype: 'Archetyp',
    'Archetype Feature': 'Archetyp-Merkmal',
    Race: 'Volk',
    'Racial Trait': 'Volksmerkmal',
    Background: 'Hintergrund',
    'Background Feature': 'Hintergrundmerkmal',
    Language: 'Sprache',
    Deity: 'Gottheit',
    Proficiency: 'Kompetenz',
    Companion: 'Begleiter'
};

/**
 * Parst einen XML-String sicher in ein XMLDocument.
 * @param {string} xmlText
 * @param {string} sourceLabel
 * @returns {XMLDocument}
 */
export function parseXmlString(xmlText, sourceLabel = 'XML') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'text/xml');
    const parserError = doc.querySelector('parsererror');
    if (parserError) {
        throw new Error(`XML-Parse-Fehler in ${sourceLabel}: ${parserError.textContent.trim()}`);
    }
    return doc;
}

/**
 * Normalisiert den Element-Typ (z. B. Item / Magic Item / Weapon).
 * @param {string} rawType
 * @param {object} setters
 * @returns {{ type: string, label: string }}
 */
export function normalizeElementType(rawType, setters = {}) {
    const cleaned = String(rawType || 'Item').trim();
    const lower = cleaned.toLowerCase();

    if (lower === 'weapon' || lower === 'waffe') {
        return { type: 'Weapon', label: TYPE_LABELS.Weapon };
    }
    if (lower === 'armor' || lower === 'rüstung') {
        return { type: 'Armor', label: TYPE_LABELS.Armor };
    }
    if (lower === 'magic item' || lower === 'magischer gegenstand') {
        return { type: 'Magic Item', label: TYPE_LABELS['Magic Item'] };
    }
    if (lower === 'item') {
        if (setters.armorClass || setters.armor) {
            return { type: 'Armor', label: TYPE_LABELS.Armor };
        }
        return { type: 'Item', label: TYPE_LABELS.Item };
    }

    return {
        type: cleaned,
        label: TYPE_LABELS[cleaned] || cleaned
    };
}

/**
 * Normalisiert englische und deutsche Seltenheitsangaben.
 * @param {string} rawRarity
 * @returns {{ key: string, label: string, raw: string }}
 */
export function normalizeRarity(rawRarity) {
    const raw = String(rawRarity || '').trim();
    if (!raw) return { key: 'none', label: '', raw: '' };
    const normalized = raw.toLowerCase().replace(/\s+/g, ' ');
    const mapped = RARITY_MAP[normalized];
    if (mapped) {
        return { key: mapped.key, label: mapped.label, raw };
    }
    return { key: 'other', label: raw, raw };
}

/**
 * Bereinigt und serialisiert das HTML innerhalb von <description> oder <sheet>.
 * @param {Element|null} containerNode
 * @returns {string}
 */
export function extractInnerHtmlSafe(containerNode) {
    if (!containerNode) return '';
    const wrapper = document.createElement('div');
    const serializer = new XMLSerializer();

    for (const child of Array.from(containerNode.childNodes)) {
        if (child.nodeType === Node.TEXT_NODE) {
            wrapper.appendChild(document.createTextNode(child.textContent));
        } else if (child.nodeType === Node.ELEMENT_NODE) {
            const rawHtml = serializer.serializeToString(child);
            const temp = document.createElement('template');
            temp.innerHTML = rawHtml;
            wrapper.appendChild(temp.content);
        }
    }

    // Potenziell unsichere Tags/Event-Handler sowie leere Aurora-Embed-Platzhalter (<div element="..."/>) entfernen
    wrapper.querySelectorAll('script, iframe, object, embed').forEach((n) => n.remove());
    wrapper.querySelectorAll('div[element]').forEach((n) => {
        if (!n.textContent.trim() && n.children.length === 0) n.remove();
    });
    wrapper.querySelectorAll('*').forEach((el) => {
        for (const attr of Array.from(el.attributes)) {
            if (attr.name.toLowerCase().startsWith('on')) {
                el.removeAttribute(attr.name);
            }
        }
    });

    return wrapper.innerHTML.trim();
}

/**
 * Ermittelt Attunement-Pflicht mit Primär-Setter und sauberem Text-Fallback.
 * Berücksichtigt explizit Verneinungen wie "erfordert keine Einstimmung".
 * @param {Element} el
 * @param {string} plainDescription
 * @returns {{ required: boolean, addition: string }}
 */
export function resolveAttunement(el, plainDescription) {
    const attSet = Array.from(el.querySelectorAll('setters > set')).find(
        (s) => s.getAttribute('name') === 'attunement'
    );

    if (attSet) {
        const val = attSet.textContent.trim().toLowerCase();
        const addition = attSet.getAttribute('addition')?.trim() || '';
        if (val === 'true' || val === '1' || val === 'ja' || val === 'yes') {
            return { required: true, addition };
        }
        if (val === 'false' || val === '0' || val === 'nein' || val === 'no') {
            return { required: false, addition: '' };
        }
    }

    const text = String(plainDescription || '').replace(/\s+/g, ' ').trim();
    if (!text) return { required: false, addition: '' };

    // Negative Formulierungen explizit ausschließen
    if (
        /erfordert\s+keine\s+einstimmung/i.test(text) ||
        /keine\s+einstimmung\s+erforderlich/i.test(text) ||
        /requires\s+no\s+attunement/i.test(text) ||
        /does\s+not\s+require\s+attunement/i.test(text)
    ) {
        return { required: false, addition: '' };
    }

    const deMatch = text.match(/erfordert\s+(?:eine\s+)?einstimmung(?:\s+durch\s+([^.;]+))?/i);
    if (deMatch) {
        return {
            required: true,
            addition: deMatch[1] ? `durch ${deMatch[1].trim()}` : ''
        };
    }

    if (/einstimmung\s+erforderlich/i.test(text)) {
        return { required: true, addition: '' };
    }

    const enMatch = text.match(/requires\s+attunement(?:\s+by\s+([^.;]+))?/i);
    if (enMatch) {
        return {
            required: true,
            addition: enMatch[1] ? `by ${enMatch[1].trim()}` : ''
        };
    }

    return { required: false, addition: '' };
}

function parseSetters(el) {
    const settersNode = Array.from(el.children).find((c) => c.tagName === 'setters');
    const setters = {};
    const setterAttrs = {};

    if (!settersNode) return { setters, setterAttrs };

    for (const setEl of Array.from(settersNode.children)) {
        if (setEl.tagName !== 'set') continue;
        const name = setEl.getAttribute('name')?.trim();
        if (!name) continue;
        const val = setEl.textContent.trim();

        // Bei Mehrfach-Settern (z. B. names type="male"/"female") ersten nicht-leeren behalten oder nach type merken
        if (!(name in setters)) {
            setters[name] = val;
        }
        const attrs = {};
        for (const attr of Array.from(setEl.attributes)) {
            if (attr.name !== 'name') attrs[attr.name] = attr.value;
        }
        if (Object.keys(attrs).length > 0 && !(name in setterAttrs)) {
            setterAttrs[name] = attrs;
        }
    }

    return { setters, setterAttrs };
}

function parseRules(el) {
    const rulesNode = Array.from(el.children).find((c) => c.tagName === 'rules');
    if (!rulesNode) return { stats: [], grants: [] };

    const stats = [];
    const grants = [];

    for (const child of Array.from(rulesNode.children)) {
        if (child.tagName === 'stat') {
            stats.push({
                name: child.getAttribute('name') || '',
                value: child.getAttribute('value') || '',
                bonus: child.getAttribute('bonus') || '',
                equipped: child.getAttribute('equipped') || '',
                requirements: child.getAttribute('requirements') || '',
                level: child.getAttribute('level') ? Number.parseInt(child.getAttribute('level'), 10) : null
            });
        } else if (child.tagName === 'grant') {
            grants.push({
                type: child.getAttribute('type') || '',
                id: child.getAttribute('id') || '',
                level: child.getAttribute('level') ? Number.parseInt(child.getAttribute('level'), 10) : null,
                requirements: child.getAttribute('requirements') || '',
                prepared: child.getAttribute('prepared') === 'true',
                spellcasting: child.getAttribute('spellcasting') || ''
            });
        }
    }

    return { stats, grants };
}

function parseWeightLb(setters, setterAttrs) {
    const lbAttr = setterAttrs.weight?.lb;
    if (lbAttr !== undefined) {
        const parsed = Number.parseFloat(String(lbAttr).replace(',', '.'));
        if (!Number.isNaN(parsed)) return parsed;
    }
    const raw = setters.weight || '';
    const match = raw.match(/([\d.,]+)\s*(lb|lbs|pfund|kg)?/i);
    if (!match) return 0;
    const num = Number.parseFloat(match[1].replace(',', '.'));
    if (Number.isNaN(num)) return 0;
    const unit = (match[2] || '').toLowerCase();
    if (unit === 'kg') return Number((num * 2.20462).toFixed(2));
    return num;
}

/**
 * Normalisiert ein beliebiges Aurora-<element> in ein kompaktes JS-Objekt.
 * @param {Element} el
 * @param {string} sourceFile
 * @param {boolean} isItemSource
 * @returns {object}
 */
export function normalizeAuroraElement(el, sourceFile, isItemSource = false) {
    const id = el.getAttribute('id')?.trim() || '';
    const name = el.getAttribute('name')?.trim() || id || 'Unbenannt';
    const rawType = el.getAttribute('type')?.trim() || 'Element';
    const source = el.getAttribute('source')?.trim() || '';

    const supportsNode = Array.from(el.children).find((c) => c.tagName === 'supports');
    const supports = supportsNode
        ? supportsNode.textContent
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
        : [];

    const descNode = Array.from(el.children).find((c) => c.tagName === 'description');
    const descriptionHtml = extractInnerHtmlSafe(descNode);
    const plainDescription = descNode ? descNode.textContent.trim() : '';

    const sheetNode = Array.from(el.children).find((c) => c.tagName === 'sheet');
    const sheetDescNode = sheetNode
        ? Array.from(sheetNode.children).find((c) => c.tagName === 'description') || sheetNode
        : null;
    const sheetText = sheetDescNode ? sheetDescNode.textContent.trim() : '';

    const scNode = Array.from(el.children).find((c) => c.tagName === 'spellcasting');
    const spellcastingMeta = scNode
        ? {
              name: scNode.getAttribute('name')?.trim() || '',
              ability: scNode.getAttribute('ability')?.trim() || '',
              prepare: scNode.getAttribute('prepare') === 'true',
              allowReplace: scNode.getAttribute('allowReplace') === 'true'
          }
        : null;

    const { setters, setterAttrs } = parseSetters(el);
    const rules = parseRules(el);
    const { type, label: typeLabel } = normalizeElementType(rawType, setters);
    const rarity = normalizeRarity(setters.rarity);
    const attunement = isItemSource || ['Item', 'Magic Item', 'Weapon', 'Armor'].includes(type)
        ? resolveAttunement(el, plainDescription)
        : { required: false, addition: '' };

    const weightLb = parseWeightLb(setters, setterAttrs);
    const costCurrency = setterAttrs.cost?.currency || '';
    const damageType = setterAttrs.damage?.type || '';

    return {
        id,
        name,
        rawType,
        type,
        typeLabel,
        source,
        sourceFile,
        supports,
        descriptionHtml,
        plainDescription,
        sheetText,
        setters,
        setterAttrs,
        rarity,
        attunement,
        weightLb,
        cost: setters.cost || '',
        costCurrency,
        damage: setters.damage || '',
        damageType,
        versatile: setters.versatile || '',
        range: setters.range || '',
        armorClass: setters.armorClass || '',
        armorCategory: setters.armor || '',
        strengthReq: setters.strength || '',
        stealth: setters.stealth || '',
        slot: (setters.slot || '').toLowerCase(),
        category: setters.category || '',
        charges: setters.charges || '',
        recharge: setters.recharge || '',
        enhancement: setters.enhancement || '',
        stackable: setters.stackable === 'true',
        proficiencyId: setters.proficiency || '',
        spellcastingMeta,
        rules,
        xmlNode: el
    };
}

function mapIndexUrlToLocalPath(urlAttr) {
    const raw = String(urlAttr || '').trim();
    if (!raw) return null;
    const marker = '/de/aurora/';
    const idx = raw.indexOf(marker);
    if (idx !== -1) {
        return raw.slice(idx + marker.length);
    }
    return raw;
}

async function fetchXmlFile(url, label) {
    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`HTTP ${response.status} beim Laden von ${label}`);
    }
    const text = await response.text();
    return parseXmlString(text, label);
}

/**
 * Lädt und indiziert das gesamte DnD4Tyria Aurora-Repository (Items-Manifest + DnD4Tyria.index).
 * Nutzt einen In-Memory-Cache nach einmaligem Laden.
 * @param {{ forceReload?: boolean }} [options]
 * @returns {Promise<object>}
 */
export async function loadAuroraCatalog({ forceReload = false } = {}) {
    if (cachedCatalogPromise && !forceReload) {
        return cachedCatalogPromise;
    }

    cachedCatalogPromise = (async () => {
        const itemsMap = new Map();
        const spellsMap = new Map();
        const elementsMap = new Map();
        const warnings = [];
        const loadedFiles = [];

        // 1. Item-Manifest und Aurora-Index parallel abrufen
        const [itemManifestRes, indexRes] = await Promise.allSettled([
            fetchXmlFile(ITEMS_MANIFEST_URL, 'items_manifest.xml'),
            fetchXmlFile(AURORA_INDEX_URL, 'DnD4Tyria.index')
        ]);

        const itemSourceHrefs = [];
        if (itemManifestRes.status === 'fulfilled') {
            const sources = Array.from(itemManifestRes.value.querySelectorAll('items_manifest > source'));
            for (const src of sources) {
                const href = src.getAttribute('href')?.trim();
                if (href) itemSourceHrefs.push(href);
            }
        } else {
            warnings.push(`Item-Manifest konnte nicht geladen werden: ${itemManifestRes.reason.message}`);
        }

        const ruleSourcePaths = new Set();
        if (indexRes.status === 'fulfilled') {
            const files = Array.from(indexRes.value.querySelectorAll('index > files > file'));
            for (const f of files) {
                const relPath = mapIndexUrlToLocalPath(f.getAttribute('url'));
                if (!relPath) continue;
                // Items werden primär über items_manifest.xml geladen (Single Source of Truth)
                if (relPath.startsWith('items/')) continue;
                ruleSourcePaths.add(relPath);
            }
        } else {
            warnings.push(`DnD4Tyria.index konnte nicht geladen werden: ${indexRes.reason.message}`);
        }

        // Fallback, falls Index nicht verfügbar war
        if (ruleSourcePaths.size === 0) {
            ['d4t-spells.xml', 'd4t-feats.xml', 'd4t-skills.xml', 'd4t-languages.xml', 'd4t-deities.xml', 'd4t-companions.xml'].forEach(
                (p) => ruleSourcePaths.add(p)
            );
        }

        // 2. Alle Item-Cluster parallel laden
        const itemTasks = itemSourceHrefs.map((href) => {
            const fullUrl = new URL(`items/${href}`, AURORA_BASE_URL).href;
            return fetchXmlFile(fullUrl, `items/${href}`).then((doc) => ({
                file: `items/${href}`,
                doc,
                isItemSource: true
            }));
        });

        // 3. Alle Regel-, Zauber-, Klassen-, Völker- und Hintergrund-Dateien parallel laden
        const ruleTasks = Array.from(ruleSourcePaths).map((relPath) => {
            const fullUrl = new URL(relPath, AURORA_BASE_URL).href;
            return fetchXmlFile(fullUrl, relPath).then((doc) => ({
                file: relPath,
                doc,
                isItemSource: false
            }));
        });

        const settled = await Promise.allSettled([...itemTasks, ...ruleTasks]);

        for (const result of settled) {
            if (result.status !== 'fulfilled') {
                const msg = result.reason?.message || String(result.reason);
                warnings.push(msg);
                console.warn('[AuroraLoader]', msg);
                continue;
            }

            const { file, doc, isItemSource } = result.value;
            loadedFiles.push(file);

            const elements = Array.from(doc.querySelectorAll('elements > element'));
            for (const el of elements) {
                const id = el.getAttribute('id')?.trim();
                if (!id) continue;

                const normalized = normalizeAuroraElement(el, file, isItemSource);

                if (elementsMap.has(id)) {
                    const first = elementsMap.get(id);
                    const warnMsg = `Doppelte Element-ID "${id}" in ${file} ignoriert (bereits aus ${first.sourceFile} geladen).`;
                    warnings.push(warnMsg);
                    console.warn(`[AuroraLoader] ${warnMsg}`);
                    continue;
                }

                elementsMap.set(id, normalized);

                if (
                    isItemSource ||
                    ['Item', 'Magic Item', 'Weapon', 'Armor'].includes(normalized.type)
                ) {
                    itemsMap.set(id, normalized);
                }

                if (normalized.type === 'Spell') {
                    spellsMap.set(id, normalized);
                }
            }
        }

        return {
            items: itemsMap,
            spells: spellsMap,
            elements: elementsMap,
            loadedFiles,
            itemFilesCount: itemSourceHrefs.length,
            warnings
        };
    })().catch((err) => {
        cachedCatalogPromise = null;
        throw err;
    });

    return cachedCatalogPromise;
}
