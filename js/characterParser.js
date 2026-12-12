/**
 * DnD4Tyria Charakterbogen-Parser (.dnd5e Aurora XML)
 *
 * Parst eine exportierte Aurora-.dnd5e-Datei, extrahiert Stammdaten, Attribute,
 * Klassen/Völker/Hintergrund, Kompetenzen, Zauber sowie Inventar und löst alle
 * Element-IDs gegen den geladenen Aurora-Katalog auf.
 */

import { parseXmlString } from './auroraLoader.js';

export const ABILITY_KEYS = [
    'strength',
    'dexterity',
    'constitution',
    'intelligence',
    'wisdom',
    'charisma'
];

export const ABILITY_META = {
    strength: { key: 'strength', short: 'STR', label: 'Stärke', en: 'Strength' },
    dexterity: { key: 'dexterity', short: 'GES', label: 'Geschicklichkeit', en: 'Dexterity' },
    constitution: { key: 'constitution', short: 'KON', label: 'Konstitution', en: 'Constitution' },
    intelligence: { key: 'intelligence', short: 'INT', label: 'Intelligenz', en: 'Intelligence' },
    wisdom: { key: 'wisdom', short: 'WEI', label: 'Weisheit', en: 'Wisdom' },
    charisma: { key: 'charisma', short: 'CHA', label: 'Charisma', en: 'Charisma' }
};

export const SKILLS_LIST = [
    { id: 'acrobatics', label: 'Akrobatik', en: 'Acrobatics', ability: 'dexterity' },
    { id: 'animal handling', label: 'Mit Tieren umgehen', en: 'Animal Handling', ability: 'wisdom' },
    { id: 'arcana', label: 'Arkane Kunde', en: 'Arcana', ability: 'intelligence' },
    { id: 'athletics', label: 'Athletik', en: 'Athletics', ability: 'strength' },
    { id: 'deception', label: 'Täuschen', en: 'Deception', ability: 'charisma' },
    { id: 'history', label: 'Geschichte', en: 'History', ability: 'intelligence' },
    { id: 'insight', label: 'Motiv erkennen', en: 'Insight', ability: 'wisdom' },
    { id: 'intimidation', label: 'Einschüchtern', en: 'Intimidation', ability: 'charisma' },
    { id: 'investigation', label: 'Nachforschungen', en: 'Investigation', ability: 'intelligence' },
    { id: 'medicine', label: 'Heilkunde', en: 'Medicine', ability: 'wisdom' },
    { id: 'nature', label: 'Naturkunde', en: 'Nature', ability: 'intelligence' },
    { id: 'perception', label: 'Wahrnehmung', en: 'Perception', ability: 'wisdom' },
    { id: 'performance', label: 'Auftreten', en: 'Performance', ability: 'charisma' },
    { id: 'persuasion', label: 'Überzeugen', en: 'Persuasion', ability: 'charisma' },
    { id: 'religion', label: 'Religion', en: 'Religion', ability: 'intelligence' },
    { id: 'sleight of hand', label: 'Fingerfertigkeit', en: 'Sleight of Hand', ability: 'dexterity' },
    { id: 'stealth', label: 'Heimlichkeit', en: 'Stealth', ability: 'dexterity' },
    { id: 'survival', label: 'Überleben', en: 'Survival', ability: 'wisdom' }
];

const SKILL_ID_MATCHERS = [
    { key: 'acrobatics', pattern: /SKILL_ACROBATICS$/i },
    { key: 'animal handling', pattern: /SKILL_ANIMAL_?HANDLING$/i },
    { key: 'arcana', pattern: /SKILL_ARCANA$/i },
    { key: 'athletics', pattern: /SKILL_ATHLETICS$/i },
    { key: 'deception', pattern: /SKILL_DECEPTION$/i },
    { key: 'history', pattern: /SKILL_HISTORY$/i },
    { key: 'insight', pattern: /SKILL_INSIGHT$/i },
    { key: 'intimidation', pattern: /SKILL_INTIMIDATION$/i },
    { key: 'investigation', pattern: /SKILL_INVESTIGATION$/i },
    { key: 'medicine', pattern: /SKILL_MEDICINE$/i },
    { key: 'nature', pattern: /SKILL_NATURE$/i },
    { key: 'perception', pattern: /SKILL_PERCEPTION$/i },
    { key: 'performance', pattern: /SKILL_PERFORMANCE$/i },
    { key: 'persuasion', pattern: /SKILL_PERSUASION$/i },
    { key: 'religion', pattern: /SKILL_RELIGION$/i },
    { key: 'sleight of hand', pattern: /SKILL_SLEIGHT_?OF_?HAND$/i },
    { key: 'stealth', pattern: /SKILL_STEALTH$/i },
    { key: 'survival', pattern: /SKILL_SURVIVAL$/i }
];

function getDirectChild(parent, tagName) {
    if (!parent) return null;
    return Array.from(parent.children).find((c) => c.tagName === tagName) || null;
}

function getDirectChildren(parent, tagName) {
    if (!parent) return [];
    return Array.from(parent.children).filter((c) => c.tagName === tagName);
}

function getChildText(parent, tagName) {
    const child = getDirectChild(parent, tagName);
    return child ? child.textContent.trim() : '';
}

function toInt(val, fallback = 0) {
    const parsed = Number.parseInt(String(val ?? '').trim(), 10);
    return Number.isNaN(parsed) ? fallback : parsed;
}

export function abilityModifier(score) {
    return Math.floor((score - 10) / 2);
}

export function formatMod(mod) {
    return mod >= 0 ? `+${mod}` : `${mod}`;
}

function feetToMetersLabel(feet) {
    if (!feet || Number.isNaN(feet)) return '';
    const meters = Math.round(feet * 0.3 * 2) / 2;
    return `${String(meters).replace('.', ',')} m (${feet} ft)`;
}

function sanitizePortraitUrl(rawPortrait) {
    const val = String(rawPortrait || '').trim();
    if (!val) return '';
    if (val.startsWith('data:image/') || val.startsWith('https://') || val.startsWith('http://')) {
        return val;
    }
    // Lokale Windows-/Unix-Dateipfade können im Browser nicht via HTTP geladen werden
    if (/^[a-zA-Z]:[\\/]/.test(val) || val.startsWith('file://') || val.startsWith('\\\\')) {
        return '';
    }
    return val;
}

function detectBase64ImageMime(b64) {
    if (b64.startsWith('/9j/')) return 'image/jpeg';
    if (b64.startsWith('iVBOR')) return 'image/png';
    if (b64.startsWith('R0lGOD')) return 'image/gif';
    if (b64.startsWith('UklGR')) return 'image/webp';
    return 'image/png';
}

function parsePortraitUrl(displayEl, appearanceEl) {
    const portraitNode =
        getDirectChild(displayEl, 'portrait') || getDirectChild(appearanceEl, 'portrait');
    if (!portraitNode) {
        const fallbackText = getChildText(appearanceEl, 'portrait');
        return sanitizePortraitUrl(fallbackText);
    }

    const base64Text = getChildText(portraitNode, 'base64').replace(/\s+/g, '');
    if (base64Text) {
        if (base64Text.startsWith('data:image/')) return base64Text;
        const mime = detectBase64ImageMime(base64Text);
        return `data:${mime};base64,${base64Text}`;
    }

    const urlText = getChildText(portraitNode, 'url');
    if (urlText) return sanitizePortraitUrl(urlText);

    if (portraitNode.children.length === 0) {
        return sanitizePortraitUrl(portraitNode.textContent);
    }
    return '';
}

function parseCurrency(buildEl, inputEl, equipmentEl) {
    const currencyNode =
        getDirectChild(equipmentEl, 'currency') ||
        getDirectChild(inputEl, 'currency') ||
        getDirectChild(buildEl, 'currency');

    const readCoin = (tag) => {
        if (!currencyNode) return 0;
        const el = getDirectChild(currencyNode, tag);
        if (el) return toInt(el.textContent, 0);
        const attr = currencyNode.getAttribute(tag);
        return toInt(attr, 0);
    };

    return {
        pp: readCoin('platinum'),
        gp: readCoin('gold'),
        ep: readCoin('electrum'),
        sp: readCoin('silver'),
        cp: readCoin('copper')
    };
}

function parseBuildElementsTree(elementsRoot) {
    const flatSelections = [];
    const classes = [];
    const listSelections = {
        personality: [],
        ideals: [],
        bonds: [],
        flaws: []
    };
    const rndHpValues = [];

    function walk(node, currentClass = null) {
        for (const child of Array.from(node.children)) {
            if (child.tagName !== 'element') continue;

            const type = child.getAttribute('type') || '';
            const id = (child.getAttribute('id') || child.getAttribute('registered') || '').trim();
            const name = child.getAttribute('name')?.trim() || '';
            const levelAttr = child.getAttribute('level');
            const rndhpAttr = child.getAttribute('rndhp');

            if (rndhpAttr) {
                rndhpAttr
                    .split(',')
                    .map((v) => Number.parseInt(v.trim(), 10))
                    .filter((n) => !Number.isNaN(n))
                    .forEach((n) => rndHpValues.push(n));
            }

            if (type === 'List') {
                const lowerName = name.toLowerCase();
                const val = child.textContent.trim();
                if (val) {
                    if (lowerName.includes('personality')) listSelections.personality.push(val);
                    else if (lowerName.includes('ideal')) listSelections.ideals.push(val);
                    else if (lowerName.includes('bond')) listSelections.bonds.push(val);
                    else if (lowerName.includes('flaw')) listSelections.flaws.push(val);
                }
            }

            if (id || name) {
                flatSelections.push({
                    type,
                    id,
                    name,
                    level: levelAttr ? toInt(levelAttr, null) : null
                });
            }

            let nextClass = currentClass;
            if (type === 'Class') {
                const levelCount = child.querySelectorAll(':scope > element[type="Level"]').length;
                const explicit = levelAttr ? toInt(levelAttr, 0) : levelCount || 0;
                const clsEntry = {
                    id,
                    name,
                    level: explicit || 1,
                    hasExplicitLevel: explicit > 0,
                    archetype: ''
                };
                classes.push(clsEntry);
                nextClass = clsEntry;
            } else if (type === 'Multiclass') {
                const existing = classes.find((c) => c.id === id);
                if (existing) {
                    existing.level += 1;
                    existing.hasExplicitLevel = true;
                } else {
                    const clsEntry = {
                        id,
                        name,
                        level: 1,
                        hasExplicitLevel: true,
                        archetype: ''
                    };
                    classes.push(clsEntry);
                    nextClass = clsEntry;
                }
            } else if (type === 'Archetype' && nextClass) {
                nextClass.archetype = name;
            }

            walk(child, nextClass);
        }
    }

    if (elementsRoot) walk(elementsRoot);
    return { flatSelections, classes, listSelections, rndHpValues };
}

function parseEquipmentNode(equipmentEl, itemsMap) {
    if (!equipmentEl) return [];

    function parseItemList(container) {
        const result = [];
        for (const itemEl of getDirectChildren(container, 'item')) {
            const id = itemEl.getAttribute('id')?.trim() || '';
            const identifier = itemEl.getAttribute('identifier')?.trim() || '';
            const attrName = itemEl.getAttribute('name')?.trim() || '';

            const equippedNode = getDirectChild(itemEl, 'equipped');
            const attunementNode = getDirectChild(itemEl, 'attunement') || getDirectChild(itemEl, 'attuned');

            const equipped = equippedNode
                ? equippedNode.textContent.trim().toLowerCase() === 'true'
                : itemEl.getAttribute('equipped') === 'true';
            const attuned = attunementNode
                ? attunementNode.textContent.trim().toLowerCase() === 'true'
                : itemEl.getAttribute('attuned') === 'true' ||
                  itemEl.getAttribute('attunement') === 'true';
            const hidden = itemEl.getAttribute('hidden') === 'true';
            const location =
                equippedNode?.getAttribute('location')?.trim() ||
                itemEl.getAttribute('location')?.trim() ||
                '';
            const amount = Math.max(1, toInt(itemEl.getAttribute('amount'), 1));

            const detailsEl = getDirectChild(itemEl, 'details');
            const detailName = getChildText(detailsEl, 'name');
            const notes = getChildText(detailsEl, 'notes');

            const nestedContainer = getDirectChild(itemEl, 'items');
            const children = nestedContainer ? parseItemList(nestedContainer) : [];

            const resolved = id ? itemsMap.get(id) || null : null;
            const displayName = detailName || resolved?.name || attrName || id || 'Unbekannter Gegenstand';

            result.push({
                identifier,
                id,
                displayName,
                originalName: resolved?.name || attrName || '',
                notes,
                equipped,
                attuned,
                hidden,
                location,
                amount,
                children,
                resolved
            });
        }
        return result;
    }

    return parseItemList(equipmentEl);
}

function flattenItems(items) {
    const out = [];
    for (const item of items) {
        out.push(item);
        if (item.children.length > 0) {
            out.push(...flattenItems(item.children));
        }
    }
    return out;
}

function evaluatePrepareMax(scSourceEl, scName, scAbility, abilities, classes, totalLevel) {
    const clsMatch = classes.find((c) => {
        const scLower = scName.toLowerCase();
        const cLower = (c.name || '').toLowerCase();
        const idLower = (c.id || '').toLowerCase();
        return (cLower && scLower.includes(cLower)) || (idLower && idLower.includes(scLower));
    });
    const classLevel = clsMatch ? clsMatch.level : totalLevel;

    const prepareStats = (scSourceEl?.rules?.stats || []).filter((st) =>
        /:spellcasting:prepare$/i.test(st.name || '')
    );

    let sum = 0;
    const parts = [];

    if (prepareStats.length > 0) {
        for (const st of prepareStats) {
            const val = String(st.value || '').trim().toLowerCase();
            if (val.endsWith(':modifier')) {
                const abKey = val.replace(/:modifier$/i, '');
                const mod = abilities[abKey]?.modifier ?? 0;
                const abShort = ABILITY_META[abKey]?.short || abKey.toUpperCase();
                sum += mod;
                parts.push(`${abShort}-Mod (${formatMod(mod)})`);
            } else if (/^level:.*:half$/i.test(val)) {
                const half = Math.floor(classLevel / 2);
                sum += half;
                parts.push(`½ Klassenstufe (${half})`);
            } else if (/^level(?::|$)/i.test(val)) {
                sum += classLevel;
                parts.push(`Klassenstufe (${classLevel})`);
            } else {
                const num = Number.parseInt(val, 10);
                if (!Number.isNaN(num)) {
                    sum += num;
                    parts.push(String(num));
                }
            }
        }
    } else {
        const abKey = String(scAbility || '').toLowerCase();
        const mod = abilities[abKey]?.modifier ?? 0;
        const abShort = ABILITY_META[abKey]?.short || abKey.toUpperCase();
        const isHalfCaster = /wächter|paladin|waldläufer|ranger/i.test(scName);
        const lvlContrib = isHalfCaster ? Math.floor(classLevel / 2) : classLevel;
        sum = mod + lvlContrib;
        parts.push(`${abShort}-Mod (${formatMod(mod)})`);
        parts.push(`${isHalfCaster ? '½ ' : ''}Klassenstufe (${lvlContrib})`);
    }

    const maxPrepared = Math.max(1, sum);
    return {
        maxPrepared,
        prepareFormula: `${parts.join(' + ')} = ${maxPrepared}`
    };
}

function parseMagicBlocks(magicEl, spellsMap, elementsMap, sumElements, context = {}) {
    const {
        abilities = {},
        classes = [],
        totalLevel = 1,
        alwaysPreparedSpellIds = new Set()
    } = context;
    const blocks = [];
    const seenSpellIds = new Set();

    if (magicEl) {
        const scNodes = getDirectChildren(magicEl, 'spellcasting');
        for (const sc of scNodes) {
            const name = sc.getAttribute('name')?.trim() || 'Zauberwirken';
            const ability = sc.getAttribute('ability')?.trim() || '';
            const attack = sc.getAttribute('attack')?.trim() || '';
            const dc = sc.getAttribute('dc')?.trim() || '';
            const sourceId = sc.getAttribute('source')?.trim() || '';
            const scSourceEl = sourceId ? elementsMap.get(sourceId) || null : null;

            const requiresPreparation = Boolean(
                scSourceEl?.spellcastingMeta?.prepare || sc.getAttribute('prepare') === 'true'
            );
            const { maxPrepared, prepareFormula } = requiresPreparation
                ? evaluatePrepareMax(scSourceEl, name, ability, abilities, classes, totalLevel)
                : { maxPrepared: 0, prepareFormula: '' };

            const slots = {};
            const slotsEl = getDirectChild(sc, 'slots');
            if (slotsEl) {
                for (let lvl = 1; lvl <= 9; lvl++) {
                    const attrVal = slotsEl.getAttribute(`s${lvl}`);
                    if (attrVal !== null && toInt(attrVal, 0) > 0) {
                        slots[lvl] = toInt(attrVal, 0);
                    }
                }
                for (const slotChild of getDirectChildren(slotsEl, 'slot')) {
                    const lvl = toInt(slotChild.getAttribute('level'), 0);
                    const count = toInt(slotChild.getAttribute('count'), 0);
                    if (lvl >= 1 && lvl <= 9 && count > 0) slots[lvl] = count;
                }
            }

            const cantripsEl = getDirectChild(sc, 'cantrips');
            const spellsEl = getDirectChild(sc, 'spells');
            const spellNodes = [
                ...(cantripsEl ? getDirectChildren(cantripsEl, 'spell') : []),
                ...(spellsEl ? getDirectChildren(spellsEl, 'spell') : [])
            ];
            const spells = spellNodes.map((sp) => {
                const id = sp.getAttribute('id')?.trim() || '';
                const spName = sp.getAttribute('name')?.trim() || id;
                const rawLevel = toInt(sp.getAttribute('level'), 0);
                const resolved = id ? spellsMap.get(id) || elementsMap.get(id) || null : null;
                const level =
                    resolved?.setters?.level !== undefined
                        ? toInt(resolved.setters.level, rawLevel)
                        : rawLevel;

                const xmlPrepared = sp.getAttribute('prepared') === 'true';
                const xmlAlways = sp.getAttribute('always-prepared') === 'true';
                const isGrantedAlways = id ? alwaysPreparedSpellIds.has(id) : false;

                // Zaubertricks (Grad 0) müssen nicht vorbereitet werden.
                // Bei Klassen mit prepare="true" (z. B. Zaubergelehrter) exportiert Aurora Zauberbuch-Einträge
                // teils mit always-prepared="true" + known="true" ohne prepared="true" – diese bleiben frei vorbereitbar.
                const alwaysPrepared =
                    level > 0 &&
                    requiresPreparation &&
                    (isGrantedAlways || (xmlAlways && xmlPrepared));
                const prepared =
                    level > 0 && requiresPreparation ? alwaysPrepared || xmlPrepared : false;

                if (id) seenSpellIds.add(id);

                return {
                    id,
                    name: resolved?.name || spName,
                    level,
                    prepared,
                    alwaysPrepared,
                    resolved
                };
            });

            blocks.push({
                name,
                ability,
                attack,
                dc,
                sourceId,
                requiresPreparation,
                maxPrepared,
                prepareFormula,
                slots,
                spells
            });
        }
    }

    // Immer vorbereitete Domänen-/Eid-Zauber aus <sum> in den Haupt-Zauberblock einfügen,
    // falls Aurora sie wegen abweichendem spellcasting-Namen (z. B. "Paladin" vs. "Wächter") nicht zugeordnet hat
    const primaryPrepBlock = blocks.find((b) => b.requiresPreparation) || blocks[0];
    if (primaryPrepBlock) {
        for (const el of sumElements) {
            if (el.type !== 'Spell' || !el.id || seenSpellIds.has(el.id)) continue;
            if (!alwaysPreparedSpellIds.has(el.id)) continue;
            seenSpellIds.add(el.id);
            const resolved = spellsMap.get(el.id) || elementsMap.get(el.id) || null;
            const lvl = resolved?.setters?.level !== undefined ? toInt(resolved.setters.level, 0) : 0;
            primaryPrepBlock.spells.push({
                id: el.id,
                name: resolved?.name || el.name || el.id,
                level: lvl,
                prepared: lvl > 0,
                alwaysPrepared: lvl > 0,
                resolved
            });
        }
    }

    // Zusätzliche Zauber aus <sum> (z. B. durch Rasse, Talent oder Gegenstand gewährt)
    const extraSpells = [];
    for (const el of sumElements) {
        if (el.type !== 'Spell' || !el.id || seenSpellIds.has(el.id)) continue;
        seenSpellIds.add(el.id);
        const resolved = spellsMap.get(el.id) || elementsMap.get(el.id) || null;
        extraSpells.push({
            id: el.id,
            name: resolved?.name || el.name || el.id,
            level: resolved?.setters?.level !== undefined ? toInt(resolved.setters.level, 0) : 0,
            prepared: false,
            alwaysPrepared: false,
            resolved
        });
    }

    if (extraSpells.length > 0) {
        blocks.push({
            name: blocks.length > 0 ? 'Weitere Zauber (Volk / Talente / Items)' : 'Zauber',
            ability: '',
            attack: '',
            dc: '',
            requiresPreparation: false,
            maxPrepared: 0,
            prepareFormula: '',
            slots: {},
            spells: extraSpells
        });
    }

    return blocks;
}

function humanizeId(id) {
    return String(id || '')
        .replace(
            /^ID_(?:(?:D4T|WOTC|SCAG|ERLW|PHB|INTERNAL|PROFICIENCY|LANGUAGE|ARMOR_PROFICIENCY|WEAPON_PROFICIENCY|TOOL_PROFICIENCY)_)+/i,
            ''
        )
        .replace(/_/g, ' ')
        .toLowerCase()
        .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Parst eine .dnd5e-XML-Zeichenkette in ein vollständiges Charakter-ViewModel.
 * @param {string} xmlText
 * @param {string} fileName
 * @param {object} catalog - Ergebnis von loadAuroraCatalog()
 * @returns {object}
 */
export function parseDnd5eCharacter(xmlText, fileName, catalog) {
    const doc = parseXmlString(xmlText, fileName || 'character.dnd5e');
    const root = doc.documentElement;
    if (!root || root.tagName !== 'character') {
        throw new Error('Ungültige .dnd5e-Datei: Root-Element <character> fehlt.');
    }

    const elementsMap = catalog?.elements || new Map();
    const itemsMap = catalog?.items || new Map();
    const spellsMap = catalog?.spells || new Map();

    const displayEl = getDirectChild(root, 'display-properties');
    const buildEl = getDirectChild(root, 'build');
    const inputEl = getDirectChild(buildEl, 'input');
    const appearanceEl = getDirectChild(buildEl, 'appearance') || getDirectChild(inputEl, 'appearance');
    const abilitiesEl = getDirectChild(buildEl, 'abilities');
    const buildElementsEl = getDirectChild(buildEl, 'elements');
    const magicEl = getDirectChild(buildEl, 'magic');
    const equipmentEl = getDirectChild(buildEl, 'equipment');
    const sumEl = getDirectChild(buildEl, 'sum') || getDirectChild(root, 'sum');

    const { flatSelections, classes: treeClasses, listSelections, rndHpValues } =
        parseBuildElementsTree(buildElementsEl);

    // <sum>-Elemente einlesen und mit <build><elements> Namen anreichern
    const nameFallbackById = new Map();
    for (const sel of flatSelections) {
        if (sel.id && sel.name && !nameFallbackById.has(sel.id)) {
            nameFallbackById.set(sel.id, sel.name);
        }
    }

    const sumElements = getDirectChildren(sumEl, 'element').map((el) => {
        const id = el.getAttribute('id')?.trim() || '';
        const type = el.getAttribute('type')?.trim() || '';
        const attrName = el.getAttribute('name')?.trim() || '';
        const resolved = id ? elementsMap.get(id) || null : null;
        return {
            type,
            id,
            name: resolved?.name || attrName || nameFallbackById.get(id) || humanizeId(id),
            resolved
        };
    });

    const activeSourceElements = sumElements.length > 0
        ? sumElements
        : flatSelections.map((s) => ({
              ...s,
              resolved: s.id ? elementsMap.get(s.id) || null : null
          }));

    // Stammdaten
    const level = Math.max(
        1,
        toInt(getChildText(displayEl, 'level'), 0) ||
            treeClasses.reduce((acc, c) => acc + c.level, 0) ||
            1
    );
    const proficiencyBonus = Math.ceil(level / 4) + 1;

    const charName =
        getChildText(displayEl, 'name') ||
        getChildText(inputEl, 'name') ||
        fileName.replace(/\.dnd5e$/i, '');

    const portraitUrl = parsePortraitUrl(displayEl, appearanceEl);

    const raceText =
        getChildText(displayEl, 'race') ||
        activeSourceElements.find((e) => e.type === 'Race')?.name ||
        '-';
    const classText =
        getChildText(displayEl, 'class') ||
        (treeClasses.length > 0
            ? treeClasses.map((c) => (c.archetype ? `${c.name} (${c.archetype})` : c.name)).join(' / ')
            : activeSourceElements.filter((e) => e.type === 'Class').map((e) => e.name).join(' / ')) ||
        '-';
    const archetypeText =
        getChildText(displayEl, 'archetype') ||
        activeSourceElements
            .filter((e) => e.type === 'Archetype')
            .map((e) => e.name)
            .filter(Boolean)
            .join(' / ') ||
        treeClasses.map((c) => c.archetype).filter(Boolean).join(' / ');
    const backgroundText =
        getChildText(displayEl, 'background') ||
        activeSourceElements.find((e) => e.type === 'Background')?.name ||
        '-';

    const alignmentEl = activeSourceElements.find((e) => e.type === 'Alignment');
    const deityEl = activeSourceElements.find((e) => e.type === 'Deity');
    const sizeEl = activeSourceElements.find((e) => e.type === 'Size');

    // Ausrüstung parsen (wird für abgeleitete Stats wie RK, Rettungswürfe, Kon-Set-Items benötigt)
    const equipmentTree = parseEquipmentNode(equipmentEl, itemsMap);
    const allItemsFlat = flattenItems(equipmentTree);
    const equippedItems = allItemsFlat.filter((it) => it.equipped);

    // Regeln aus aktiven Elementen und ausgerüsteten Items einsammeln
    const statBonuses = new Map();
    const statSymbolicBonuses = new Map();
    const doubleProficiencyTargets = new Set();

    const addStatBonus = (statName, value, label) => {
        if (!statName || Number.isNaN(value)) return;
        const key = statName.toLowerCase();
        if (!statBonuses.has(key)) statBonuses.set(key, []);
        statBonuses.get(key).push({ value, label });
    };

    const collectedGrants = [];

    const processRules = (resolvedEl, sourceLabel) => {
        if (!resolvedEl?.rules) return;
        for (const st of resolvedEl.rules.stats) {
            const lowerName = (st.name || '').toLowerCase();
            if (st.bonus === 'double' && lowerName.endsWith(':proficiency')) {
                doubleProficiencyTargets.add(lowerName.replace(/:proficiency$/i, '').trim());
            }
            const num = Number.parseInt(st.value, 10);
            if (!Number.isNaN(num) && String(num) === String(st.value).trim()) {
                addStatBonus(st.name, num, sourceLabel);
            } else if (st.value) {
                if (!statSymbolicBonuses.has(lowerName)) statSymbolicBonuses.set(lowerName, []);
                statSymbolicBonuses.get(lowerName).push({ value: st.value.trim(), label: sourceLabel });
            }
        }
        for (const gr of resolvedEl.rules.grants) {
            collectedGrants.push(gr);
        }
    };

    for (const el of activeSourceElements) {
        if (
            el.resolved &&
            el.type !== 'Ability Score Improvement' &&
            !['Item', 'Magic Item', 'Weapon', 'Armor'].includes(el.type)
        ) {
            processRules(el.resolved, el.name);
        }
    }

    // Attributssteigerungen (ASIs) aus <build><elements> (erlaubt Duplikate) oder Fallback <sum>
    const asiSelectionSource = flatSelections.length > 0 ? flatSelections : activeSourceElements;
    for (const sel of asiSelectionSource) {
        const isAsi =
            sel.type === 'Ability Score Improvement' || /_ASI_(STRENGTH|DEXTERITY|CONSTITUTION|INTELLIGENCE|WISDOM|CHARISMA)$/i.test(sel.id);
        if (!isAsi) continue;

        const resolvedAsi = sel.id ? elementsMap.get(sel.id) : null;
        if (resolvedAsi) {
            processRules(resolvedAsi, resolvedAsi.name || 'Attributssteigerung');
        } else if (/ASI_STRENGTH$/i.test(sel.id)) {
            addStatBonus('strength', 1, 'Attributssteigerung');
        } else if (/ASI_DEXTERITY$/i.test(sel.id)) {
            addStatBonus('dexterity', 1, 'Attributssteigerung');
        } else if (/ASI_CONSTITUTION$/i.test(sel.id)) {
            addStatBonus('constitution', 1, 'Attributssteigerung');
        } else if (/ASI_INTELLIGENCE$/i.test(sel.id)) {
            addStatBonus('intelligence', 1, 'Attributssteigerung');
        } else if (/ASI_WISDOM$/i.test(sel.id)) {
            addStatBonus('wisdom', 1, 'Attributssteigerung');
        } else if (/ASI_CHARISMA$/i.test(sel.id)) {
            addStatBonus('charisma', 1, 'Attributssteigerung');
        }
    }

    for (const eqItem of equippedItems) {
        if (eqItem.resolved) {
            // Wenn Item Einstimmung erfordert: falls im Bogen explizit attuned=false, keine passiven Boni erzwingen;
            // wenn attuned=true ODER keine Einstimmung nötig, Regeln anwenden
            const attRequired = eqItem.resolved.attunement?.required;
            if (!attRequired || eqItem.attuned) {
                processRules(eqItem.resolved, eqItem.displayName);
            }
        }
    }

    // Attribute berechnen
    const abilities = {};
    for (const key of ABILITY_KEYS) {
        const base = toInt(getChildText(abilitiesEl, key), 10);
        const bonuses = statBonuses.get(key) || [];
        const bonusSum = bonuses.reduce((sum, b) => sum + b.value, 0);
        const setOverrides = statBonuses.get(`${key}:score:set`) || [];
        const calculated = base + bonusSum;
        const maxOverride =
            setOverrides.length > 0 ? Math.max(...setOverrides.map((o) => o.value)) : null;
        const total = maxOverride !== null && maxOverride > calculated ? maxOverride : calculated;
        const modifier = abilityModifier(total);

        abilities[key] = {
            ...ABILITY_META[key],
            base,
            bonus: bonusSum,
            override: maxOverride !== null && maxOverride > calculated ? maxOverride : null,
            sources: [
                ...bonuses,
                ...(maxOverride !== null && maxOverride > calculated ? setOverrides : [])
            ],
            total,
            modifier
        };
    }

    // Kompetenzen (Saves, Skills, Armor, Weapons, Tools) & Sprachen
    const allIdsSet = new Set(activeSourceElements.map((e) => e.id).filter(Boolean));
    for (const gr of collectedGrants) {
        if (gr.id) allIdsSet.add(gr.id);
    }

    const proficientSaves = new Set();
    const savePatterns = {
        strength: /SAVINGTHROW_STRENGTH$/i,
        dexterity: /SAVINGTHROW_DEXTERITY$/i,
        constitution: /SAVINGTHROW_CONSTITUTION$/i,
        intelligence: /SAVINGTHROW_INTELLIGENCE$/i,
        wisdom: /SAVINGTHROW_WISDOM$/i,
        charisma: /SAVINGTHROW_CHARISMA$/i
    };
    for (const id of allIdsSet) {
        for (const [abKey, regex] of Object.entries(savePatterns)) {
            if (regex.test(id)) proficientSaves.add(abKey);
        }
    }

    const saveAllBonus = (statBonuses.get('save:all') || []).reduce((s, b) => s + b.value, 0);
    const savingThrows = {};
    for (const key of ABILITY_KEYS) {
        const miscBonus = (statBonuses.get(`${key}:save:misc`) || []).reduce((s, b) => s + b.value, 0);
        const proficient = proficientSaves.has(key);
        const total =
            abilities[key].modifier + (proficient ? proficiencyBonus : 0) + saveAllBonus + miscBonus;
        savingThrows[key] = {
            ...ABILITY_META[key],
            proficient,
            bonus: total
        };
    }

    const proficientSkills = new Set();
    const expertiseSkills = new Set();

    // 1. Aus aufgelösten <stat bonus="double" name="...:proficiency" /> Regeln
    for (const target of doubleProficiencyTargets) {
        const matchedSkill = SKILLS_LIST.find((s) => s.id === target);
        if (matchedSkill) {
            expertiseSkills.add(matchedSkill.id);
            proficientSkills.add(matchedSkill.id);
        }
    }

    // 2. Aus Element-IDs in <sum> / <rules> (inkl. Varianten ohne Unterstrich wie SLEIGHTOFHAND)
    for (const id of allIdsSet) {
        for (const matcher of SKILL_ID_MATCHERS) {
            if (matcher.pattern.test(id)) proficientSkills.add(matcher.key);
        }
        if (/EXPERTISE/i.test(id)) {
            const compactId = id.toUpperCase().replace(/[^A-Z]/g, '');
            for (const s of SKILLS_LIST) {
                const compactToken = s.id.toUpperCase().replace(/[^A-Z]/g, '');
                if (compactId.endsWith(compactToken) || compactId.includes(`SKILL${compactToken}`)) {
                    expertiseSkills.add(s.id);
                    proficientSkills.add(s.id);
                }
            }
        }
    }

    const skills = SKILLS_LIST.map((skill) => {
        const proficient = proficientSkills.has(skill.id);
        const expertise = expertiseSkills.has(skill.id);
        const abMod = abilities[skill.ability].modifier;
        const profPart = expertise ? proficiencyBonus * 2 : proficient ? proficiencyBonus : 0;
        const bonus = abMod + profPart;
        return {
            ...skill,
            abilityShort: ABILITY_META[skill.ability].short,
            proficient,
            expertise,
            bonus
        };
    });

    const perceptionSkill = skills.find((s) => s.id === 'perception');
    const passivePerception = 10 + (perceptionSkill ? perceptionSkill.bonus : abilities.wisdom.modifier);

    // Initiative
    const initBonuses = statBonuses.get('initiative') || [];
    const initiative = abilities.dexterity.modifier + initBonuses.reduce((s, b) => s + b.value, 0);
    const initiativeBreakdown = [
        `GES ${formatMod(abilities.dexterity.modifier)}`,
        ...initBonuses.map((b) => `${b.value >= 0 ? '+' : ''}${b.value} (${b.label})`)
    ].join(', ');

    // Bewegungsrate
    const innateSpeedBonuses = statBonuses.get('innate speed') || [];
    const baseSpeedFt =
        innateSpeedBonuses.length > 0
            ? Math.max(...innateSpeedBonuses.map((b) => b.value))
            : 30;
    const speedDisplay = feetToMetersLabel(baseSpeedFt);

    // RK berechnen
    let acBase = 10 + abilities.dexterity.modifier;
    let acFormulaParts = [`10 (Basis) + ${abilities.dexterity.modifier} (GES)`];
    const armorItem = equippedItems.find(
        (it) =>
            it.resolved &&
            it.resolved.slot === 'body' &&
            it.resolved.armorClass &&
            !Number.isNaN(Number.parseInt(it.resolved.armorClass, 10))
    );
    const shieldItem = equippedItems.find(
        (it) =>
            it.resolved &&
            (it.resolved.supports.includes('ID_INTERNAL_ARMOR_GROUP_SHIELD') ||
                it.resolved.slot.includes('secondary') ||
                /schild/i.test(it.resolved.category)) &&
            it.resolved.armorClass
    );

    if (armorItem) {
        const armorAc = Number.parseInt(armorItem.resolved.armorClass, 10);
        const cat = (armorItem.resolved.armorCategory || armorItem.resolved.category || '').toLowerCase();
        const dexMod = abilities.dexterity.modifier;
        let appliedDex = 0;
        if (cat.includes('schwer') || cat.includes('heavy')) {
            appliedDex = 0;
        } else if (cat.includes('mittel') || cat.includes('medium')) {
            appliedDex = Math.min(2, dexMod);
        } else {
            appliedDex = dexMod;
        }
        acBase = armorAc + appliedDex;
        acFormulaParts = [
            `${armorAc} (${armorItem.displayName})` +
                (appliedDex !== 0 ? ` ${appliedDex >= 0 ? '+' : ''}${appliedDex} (GES)` : '')
        ];
    }

    if (shieldItem) {
        const shieldAc = Number.parseInt(shieldItem.resolved.armorClass.replace('+', ''), 10) || 2;
        acBase += shieldAc;
        acFormulaParts.push(`+${shieldAc} (${shieldItem.displayName})`);
    }

    const acMisc = (statBonuses.get('ac:misc') || []).reduce((s, b) => s + b.value, 0);
    if (acMisc !== 0) {
        acBase += acMisc;
        acFormulaParts.push(`${acMisc >= 0 ? '+' : ''}${acMisc} (Magie/Sonst.)`);
    }

    // Trefferpunkte & Trefferwürfel-Pools (unterstützt auch Multiclassing)
    const primaryClassEl = activeSourceElements.find((e) => e.type === 'Class');
    const hdText = primaryClassEl?.resolved?.setters?.hd || 'd8';
    const hdSides = toInt(hdText.replace(/^[dw]/i, ''), 8);
    const avgPerLevel = Math.floor(hdSides / 2) + 1;

    const hitDicePoolMap = new Map();
    if (treeClasses.length === 1 && !treeClasses[0].hasExplicitLevel) {
        treeClasses[0].level = level;
    } else if (treeClasses.length > 1) {
        const assignedTotal = treeClasses.reduce((s, c) => s + c.level, 0);
        if (assignedTotal < level && !treeClasses[0].hasExplicitLevel) {
            treeClasses[0].level += level - assignedTotal;
        }
    }

    if (treeClasses.length > 0) {
        for (const cls of treeClasses) {
            const clsEl = cls.id ? elementsMap.get(cls.id) : null;
            const rawHd = clsEl?.setters?.hd || hdText;
            const die = rawHd.replace(/^d/i, 'W').toUpperCase();
            hitDicePoolMap.set(die, (hitDicePoolMap.get(die) || 0) + Math.max(1, cls.level || 1));
        }
    }
    if (hitDicePoolMap.size === 0) {
        hitDicePoolMap.set(hdText.replace(/^d/i, 'W').toUpperCase(), level);
    }
    const hitDicePools = Array.from(hitDicePoolMap.entries()).map(([die, count]) => ({
        die,
        count
    }));
    const hitDiceSummary = hitDicePools.map((p) => `${p.count}${p.die}`).join(' + ');
    const conMod = abilities.constitution.modifier;
    let maxHp = 0;
    let hpSourceNote = '';

    // Symbolische HP-Boni auswerten (z. B. Zäh / Tough: tough:hp = level * 2)
    function resolveSymbolicValue(expr, depth = 0) {
        if (depth > 4 || !expr) return 0;
        const lower = String(expr).trim().toLowerCase();
        if (lower === 'level') return level;
        const num = Number.parseInt(lower, 10);
        if (!Number.isNaN(num) && String(num) === lower) return num;
        const referenced = statSymbolicBonuses.get(lower) || [];
        return referenced.reduce((sum, entry) => sum + resolveSymbolicValue(entry.value, depth + 1), 0);
    }

    const hpNumericBonus = (statBonuses.get('hp') || []).reduce((s, b) => s + b.value, 0);
    const hpSymbolicList = statSymbolicBonuses.get('hp') || [];
    const hpSymbolicBonus = hpSymbolicList.reduce((s, b) => s + resolveSymbolicValue(b.value), 0);
    const totalHpBonus = hpNumericBonus + hpSymbolicBonus;
    const hpBonusLabels = [
        ...(statBonuses.get('hp') || []).map((b) => b.label),
        ...hpSymbolicList.map((b) => b.label)
    ];

    if (rndHpValues.length >= level) {
        const rolledSum = rndHpValues.slice(0, level).reduce((a, b) => a + b, 0);
        maxHp = Math.max(1, rolledSum + conMod * level + totalHpBonus);
        hpSourceNote = 'Aus Charakter-Stufenwürfen + KON';
    } else {
        const baseLvl1 = hdSides + conMod;
        const restLvls = Math.max(0, level - 1) * (avgPerLevel + conMod);
        maxHp = Math.max(1, baseLvl1 + restLvls + totalHpBonus);
        hpSourceNote = `Durchschnitt (${level}${hdText.replace('d', 'W')} + KON)`;
    }
    if (totalHpBonus !== 0) {
        hpSourceNote += ` ${totalHpBonus >= 0 ? '+' : ''}${totalHpBonus} (${[...new Set(hpBonusLabels)].join(', ') || 'Bonus'})`;
    }

    // Angriffe primär aus <input><attacks> übernehmen (enthält exakt berechnete Aurora-Werte),
    // ansonsten aus ausgerüsteten Waffen ableiten
    const inputAttacksEl = getDirectChild(inputEl, 'attacks');
    const parsedInputAttacks = inputAttacksEl
        ? getDirectChildren(inputAttacksEl, 'attack')
              .filter((a) => a.getAttribute('displayed') !== 'false')
              .map((a) => {
                  const abRaw = (a.getAttribute('ability') || '').toLowerCase();
                  const abShort = ABILITY_META[abRaw]?.short || a.getAttribute('ability') || '';
                  const hitRaw = (a.getAttribute('attack') || '').replace(/\s*vs\s*AC/i, '').trim();
                  return {
                      id: a.getAttribute('identifier') || '',
                      name: a.getAttribute('name') || 'Angriff',
                      hitBonus: hitRaw || '-',
                      damage: a.getAttribute('damage') || '-',
                      damageType: '',
                      versatile: '',
                      range: a.getAttribute('range') || '1,5 m (Nahkampf)',
                      usedAb: abShort,
                      proficient: true,
                      properties: a.textContent.trim()
                  };
              })
        : [];

    const weaponProficiencies = new Set(
        Array.from(allIdsSet).filter((id) => /WEAPON_PROFICIENCY/i.test(id))
    );
    const hasAllSimple = weaponProficiencies.has('ID_PROFICIENCY_WEAPON_PROFICIENCY_SIMPLE_WEAPONS');
    const hasAllMartial = weaponProficiencies.has('ID_PROFICIENCY_WEAPON_PROFICIENCY_MARTIAL_WEAPONS');

    const calculatedAttacks = equippedItems
        .filter((it) => it.resolved && it.resolved.type === 'Weapon')
        .map((it) => {
            const w = it.resolved;
            const supportsStr = w.supports.join(',');
            const isFinesse = supportsStr.includes('ID_INTERNAL_WEAPON_PROPERTY_FINESSE');
            const isRanged =
                supportsStr.includes('RANGED') && !supportsStr.includes('MELEE');

            let abMod = abilities.strength.modifier;
            let usedAb = 'STR';
            if (isRanged) {
                abMod = abilities.dexterity.modifier;
                usedAb = 'GES';
            } else if (isFinesse && abilities.dexterity.modifier > abilities.strength.modifier) {
                abMod = abilities.dexterity.modifier;
                usedAb = 'GES';
            }

            const enhancement = toInt(w.enhancement, 0);
            const proficient =
                (supportsStr.includes('SIMPLE') && hasAllSimple) ||
                (supportsStr.includes('MARTIAL') && hasAllMartial) ||
                (w.proficiencyId && weaponProficiencies.has(w.proficiencyId));

            const hitBonus = abMod + (proficient ? proficiencyBonus : 0) + enhancement;
            const dmgBonus = abMod + enhancement;
            const damageDice = w.damage || '-';
            const damageFormula =
                damageDice !== '-' && dmgBonus !== 0
                    ? `${damageDice} ${dmgBonus > 0 ? '+' : '-'} ${Math.abs(dmgBonus)}`
                    : damageDice;

            return {
                id: w.id,
                name: it.displayName,
                hitBonus: formatMod(hitBonus),
                damage: damageFormula,
                damageType: w.damageType,
                versatile: w.versatile,
                range: w.range || '1,5 m (Nahkampf)',
                usedAb,
                proficient,
                enhancement,
                properties: ''
            };
        });

    const attacks = parsedInputAttacks.length > 0 ? parsedInputAttacks : calculatedAttacks;

    // Merkmale, Sprachen, Kompetenzen gruppieren
    const languages = activeSourceElements
        .filter((e) => e.type === 'Language')
        .map((e) => ({ id: e.id, name: e.name, resolved: e.resolved }));

    const FEATURE_TYPES = new Set([
        'Class',
        'Class Feature',
        'Archetype',
        'Archetype Feature',
        'Race',
        'Racial Trait',
        'Background',
        'Background Variant',
        'Background Feature',
        'Feat',
        'Feat Feature'
    ]);
    const seenFeatureIds = new Set();
    const features = activeSourceElements.filter((e) => {
        if (!FEATURE_TYPES.has(e.type)) return false;
        // Interne Auswahl-Slots und reine Gesinnungs-/Skill-Pick-Wrapper ausfiltern
        if (/IMPROVEMENT_OPTION_/i.test(e.id)) return false;
        if (/_ALIGNMENT_/i.test(e.id)) return false;
        if (/_PROFICIENCY_/i.test(e.id) && !/_CLASS_FEATURE_/i.test(e.id)) return false;
        if (e.id && seenFeatureIds.has(e.id)) return false;
        if (e.id) seenFeatureIds.add(e.id);
        return true;
    });

    function cleanProficiencyLabel(rawName) {
        const str = String(rawName || '').trim();
        const match = str.match(/^(?:Armor|Weapon|Tool)\s+Proficiency\s*\((.+)\)$/i);
        return match ? match[1].trim() : str;
    }

    const seenProficiencyIds = new Set();
    const proficiencies = {
        armor: [],
        weapons: [],
        tools: [],
        other: []
    };

    for (const e of activeSourceElements) {
        if (e.type !== 'Proficiency') continue;
        if (/SKILL_/i.test(e.id) || /SAVINGTHROW_/i.test(e.id)) continue;
        if (e.id && seenProficiencyIds.has(e.id)) continue;
        if (e.id) seenProficiencyIds.add(e.id);

        const isThievesTools = /THIEVES_TOOLS$/i.test(e.id);
        let label = cleanProficiencyLabel(e.name);
        if (isThievesTools && doubleProficiencyTargets.has('thieves tools')) {
            label = `${label} (2× Expertise)`;
        }

        if (/ARMOR_PROFICIENCY/i.test(e.id) || /^Armor Proficiency/i.test(e.name)) {
            proficiencies.armor.push(label);
        } else if (/WEAPON_PROFICIENCY/i.test(e.id) || /^Weapon Proficiency/i.test(e.name)) {
            proficiencies.weapons.push(label);
        } else if (
            /TOOL_PROFICIENCY|GAMING|MUSICAL|INSTRUMENT/i.test(e.id) ||
            /^Tool Proficiency/i.test(e.name)
        ) {
            proficiencies.tools.push(label);
        } else {
            proficiencies.other.push(label);
        }
    }

    const otherProficiencies = [
        ...proficiencies.armor,
        ...proficiencies.weapons,
        ...proficiencies.tools,
        ...proficiencies.other
    ];

    const visions = activeSourceElements
        .filter((e) => e.type === 'Vision')
        .map((e) => e.name);

    const companions = activeSourceElements
        .filter((e) => e.type === 'Companion')
        .map((e) => ({ id: e.id, name: e.name, resolved: e.resolved }));

    // Zauberwirken (inkl. Vorbereitungspflicht, Maximum & immer vorbereiteten Domänen-/Eid-Zaubern)
    const alwaysPreparedSpellIds = new Set();
    for (const gr of collectedGrants) {
        if (gr.type === 'Spell' && gr.prepared && gr.id && (!gr.level || gr.level <= level)) {
            alwaysPreparedSpellIds.add(gr.id);
        }
    }
    const spellcasting = parseMagicBlocks(magicEl, spellsMap, elementsMap, activeSourceElements, {
        abilities,
        classes: treeClasses,
        totalLevel: level,
        alwaysPreparedSpellIds
    });

    // Gesamtgewicht & Attunement (ohne interne hidden Spell-Proxy-Items)
    const visibleItemsFlat = allItemsFlat.filter((it) => !it.hidden);
    const totalWeightLb = visibleItemsFlat.reduce((sum, it) => {
        const w = it.resolved?.weightLb || 0;
        return sum + w * it.amount;
    }, 0);
    const attunedCount =
        visibleItemsFlat.filter((it) => it.equipped && it.attuned).length ||
        visibleItemsFlat.filter((it) => it.attuned).length;

    const currency = parseCurrency(buildEl, inputEl, equipmentEl);

    const backstory = getChildText(inputEl, 'backstory');
    const notesEl = getDirectChild(inputEl, 'notes');
    const noteChildren = notesEl
        ? getDirectChildren(notesEl, 'note')
              .map((n) => n.textContent.trim())
              .filter(Boolean)
        : [];
    const notes = noteChildren.length > 0 ? noteChildren.join('\n\n') : getChildText(inputEl, 'notes');

    const orgEl = getDirectChild(inputEl, 'organization');
    const organization =
        getChildText(orgEl, 'name') || orgEl?.getAttribute('name')?.trim() || getChildText(inputEl, 'organization');
    const allies = getChildText(orgEl, 'allies') || getChildText(inputEl, 'allies');

    return {
        fileName,
        version: root.getAttribute('version') || '',
        meta: {
            name: charName,
            race: raceText,
            classDisplay: classText,
            archetype: archetypeText,
            background: backgroundText,
            level,
            experience: getChildText(displayEl, 'experience') || getChildText(inputEl, 'experience'),
            player: getChildText(displayEl, 'player') || getChildText(inputEl, 'player-name'),
            gender: getChildText(inputEl, 'gender'),
            alignment: alignmentEl?.name || '',
            deity: deityEl?.name || '',
            size: sizeEl?.name || 'Mittel',
            portraitUrl,
            classes: treeClasses
        },
        appearance: {
            age: getChildText(appearanceEl, 'age'),
            height: getChildText(appearanceEl, 'height'),
            weight: getChildText(appearanceEl, 'weight'),
            eyes: getChildText(appearanceEl, 'eyes'),
            skin: getChildText(appearanceEl, 'skin'),
            hair: getChildText(appearanceEl, 'hair')
        },
        combat: {
            proficiencyBonus,
            ac: acBase,
            acBreakdown: acFormulaParts.join(' '),
            maxHp,
            hpSourceNote,
            hitDice: hitDiceSummary,
            hitDicePools,
            initiative,
            initiativeBreakdown,
            speed: speedDisplay,
            passivePerception
        },
        abilities,
        savingThrows,
        skills,
        attacks,
        spellcasting,
        equipment: {
            tree: equipmentTree,
            flat: allItemsFlat,
            currency,
            totalWeightLb: Number(totalWeightLb.toFixed(2)),
            totalWeightKg: Number((totalWeightLb * 0.453592).toFixed(2)),
            attunedCount
        },
        features,
        languages,
        proficiencies,
        otherProficiencies,
        visions,
        companions,
        personality: {
            traits: getChildText(inputEl, 'background-traits') || listSelections.personality.join(' / '),
            ideals: getChildText(inputEl, 'background-ideals') || listSelections.ideals.join(' / '),
            bonds: getChildText(inputEl, 'background-bonds') || listSelections.bonds.join(' / '),
            flaws: getChildText(inputEl, 'background-flaws') || listSelections.flaws.join(' / '),
            trinket: getChildText(inputEl, 'background-trinket') || getChildText(inputEl, 'trinket'),
            organization,
            allies,
            backstory,
            notes
        }
    };
}
