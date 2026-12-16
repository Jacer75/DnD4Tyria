/**
 * DnD4Tyria Charakterbogen-Parser (.dnd5e Aurora XML)
 *
 * Implementiert die 5-Phasen-Auflösungskette gemäß AURORA_SCHEMA.md:
 * 1. Liest autoritative Charakterdaten aus <build> (<display-properties> nur als Fallback)
 * 2. Bestimmt Stufen, Klassenstufen und Ausrüstungszustand (inkl. nur eingestimmter Items)
 * 3. Löst bedingte <grant>-Kaskaden (level, requirements) auf
 * 4. Wertet <stat>-Regeln im Multi-Pass-Fixpunktverfahren aus (level, equipped, requirements,
 *    bonus-Gruppen mit max-Stacking, min/max-Funktionen, Attributs-Cap 20 + :max)
 * 5. Berechnet abgeleitete Endwerte (RK inkl. ac:calculation, Bewegung inkl. Modifikatoren,
 *    TP inkl. additional:hp:max, Rettungswürfe, Fertigkeiten, Passive Werte, Angriffe,
 *    Zauberwirken und {{stat}}-interpolierte <sheet>-Kurzregeln)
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

const ABILITY_SHORT_TO_KEY = {
    str: 'strength',
    dex: 'dexterity',
    con: 'constitution',
    int: 'intelligence',
    wis: 'wisdom',
    cha: 'charisma',
    strength: 'strength',
    dexterity: 'dexterity',
    constitution: 'constitution',
    intelligence: 'intelligence',
    wisdom: 'wisdom',
    charisma: 'charisma'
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
    if (feet === null || feet === undefined || Number.isNaN(feet)) return '';
    const clamped = Math.max(0, feet);
    const meters = Math.round(clamped * 0.3 * 2) / 2;
    return `${String(meters).replace('.', ',')} m (${clamped} ft)`;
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
        getDirectChild(inputEl, 'currency') ||
        getDirectChild(equipmentEl, 'currency') ||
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
        cp: readCoin('copper'),
        equipmentText: getChildText(currencyNode, 'equipment'),
        treasureText: getChildText(currencyNode, 'treasure')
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
    const elementClassOwnerMap = new Map(); // elementId -> classEntry
    let levelElementCount = 0;

    if (elementsRoot) {
        levelElementCount = getDirectChildren(elementsRoot, 'element').filter(
            (c) => c.getAttribute('type') === 'Level'
        ).length;
    }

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

            let nextClass = currentClass;
            if (type === 'Class') {
                const nestedLevels = child.querySelectorAll(':scope > element[type="Level"]').length;
                const explicit = levelAttr ? toInt(levelAttr, 0) : nestedLevels || 0;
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
                    nextClass = existing;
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

            if (id || name) {
                flatSelections.push({
                    type,
                    id,
                    name,
                    level: levelAttr ? toInt(levelAttr, null) : null,
                    ownerClass: nextClass
                });
                if (id && nextClass && !elementClassOwnerMap.has(id)) {
                    elementClassOwnerMap.set(id, nextClass);
                }
            }

            walk(child, nextClass);
        }
    }

    if (elementsRoot) walk(elementsRoot);
    return {
        flatSelections,
        classes,
        listSelections,
        rndHpValues,
        levelElementCount,
        elementClassOwnerMap
    };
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
            const cardAttr = detailsEl?.getAttribute('card');
            const card = cardAttr !== 'false';
            const cardExplicit = cardAttr === 'true';
            const customWeightRaw =
                itemEl.getAttribute('weight') || getChildText(detailsEl, 'weight') || '';
            const customWeightLb = customWeightRaw
                ? Number.parseFloat(String(customWeightRaw).replace(',', '.')) || 0
                : 0;
            const isCustom = !id || itemEl.getAttribute('custom') === 'true' || id.startsWith('ID_D4T_CUSTOM_ITEM_');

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
                card,
                cardExplicit,
                equipped,
                attuned,
                hidden,
                location,
                amount,
                customWeightLb,
                isCustom,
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

function isArmorItem(item) {
    const r = item?.resolved;
    const loc = (item?.location || '').toLowerCase();
    if (loc === 'armor') return true;
    if (!r) return false;
    if (
        r.supports.some((s) =>
            /^ID_INTERNAL_ARMOR_GROUP_(LIGHT|MEDIUM|HEAVY)$/i.test(s)
        )
    ) {
        return true;
    }
    return (
        r.slot === 'body' &&
        Boolean(r.armorCategory || (r.armorClass && !Number.isNaN(Number.parseInt(r.armorClass, 10))))
    );
}

function isShieldItem(item) {
    const r = item?.resolved;
    if (!r) return false;
    if (r.supports.includes('ID_INTERNAL_ARMOR_GROUP_SHIELD')) return true;
    if ((r.rules?.stats || []).some((st) => (st.name || '').toLowerCase() === 'ac:shield')) {
        return true;
    }
    return (
        (r.slot.includes('secondary') || /schild|shield/i.test(r.category)) &&
        Boolean(r.armorClass)
    );
}

function detectArmorWeight(item) {
    if (!item) return 'none';
    const r = item.resolved;
    const supports = r?.supports || [];
    if (supports.includes('ID_INTERNAL_ARMOR_GROUP_HEAVY')) return 'heavy';
    if (supports.includes('ID_INTERNAL_ARMOR_GROUP_MEDIUM')) return 'medium';
    if (supports.includes('ID_INTERNAL_ARMOR_GROUP_LIGHT')) return 'light';
    const cat = (r?.armorCategory || r?.category || '').toLowerCase();
    if (cat.includes('schwer') || cat.includes('heavy')) return 'heavy';
    if (cat.includes('mittel') || cat.includes('medium')) return 'medium';
    if (cat.includes('leicht') || cat.includes('light')) return 'light';
    return 'light';
}

function buildEquipmentState(allItemsFlat) {
    const equippedItems = allItemsFlat.filter((it) => it.equipped);
    const armorItem = equippedItems.find((it) => isArmorItem(it)) || null;
    const shieldItem = equippedItems.find((it) => isShieldItem(it)) || null;
    const primaryItem =
        equippedItems.find((it) => (it.location || '').toLowerCase() === 'primary hand') ||
        equippedItems.find(
            (it) =>
                it !== armorItem &&
                it !== shieldItem &&
                it.resolved &&
                (it.resolved.type === 'Weapon' || it.resolved.slot === 'onehand' || it.resolved.slot === 'twohand')
        ) ||
        null;
    const secondaryItem =
        equippedItems.find((it) => (it.location || '').toLowerCase() === 'secondary hand') ||
        shieldItem ||
        null;

    // Aktive Items gemäß AURORA_SCHEMA.md §1.3 Punkt 4:
    // - Rüstungen/Schilde müssen ausgerüstet sein (und bei Einstimmungspflicht auch eingestimmt)
    // - Andere magische Items wirken bereits durch Einstimmung (attuned=true), auch wenn equipped=false
    const activeItems = allItemsFlat.filter((it) => {
        if (!it.resolved) return false;
        const attRequired = Boolean(it.resolved.attunement?.required);
        if (isArmorItem(it) || isShieldItem(it)) {
            return it.equipped && (!attRequired || it.attuned);
        }
        return it.attuned || (it.equipped && !attRequired);
    });

    return {
        equippedItems,
        activeItems,
        armorItem,
        shieldItem,
        primaryItem,
        secondaryItem,
        hasArmor: Boolean(armorItem),
        armorWeight: detectArmorWeight(armorItem),
        hasShield: Boolean(shieldItem),
        primarySupports: primaryItem?.resolved?.supports || [],
        secondarySupports: secondaryItem?.resolved?.supports || []
    };
}

/* ============================================================================
 * Aurora Regel-Engine: Bedingungen (equipped / requirements) & Stat-Ausdrücke
 * ============================================================================ */

export function splitTopLevel(expr, delimiter) {
    const parts = [];
    let depth = 0;
    let current = '';
    for (let i = 0; i < expr.length; i++) {
        const ch = expr[i];
        if (ch === '(' || ch === '[') depth++;
        else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);

        if (depth === 0 && expr.slice(i, i + delimiter.length) === delimiter) {
            parts.push(current.trim());
            current = '';
            i += delimiter.length - 1;
            continue;
        }
        current += ch;
    }
    if (current.trim()) parts.push(current.trim());
    return parts;
}

export function evalBooleanExpr(expr, evalAtomFn) {
    const raw = String(expr || '').trim();
    if (!raw) return true;

    // Komma = logisches UND (höchste Ebene in Aurora-Regeln)
    const andTerms = splitTopLevel(raw, ',');
    if (andTerms.length > 1) {
        return andTerms.every((term) => evalBooleanExpr(term, evalAtomFn));
    }

    // Pipe || = logisches ODER
    const orTerms = splitTopLevel(raw, '||');
    if (orTerms.length > 1) {
        return orTerms.some((term) => evalBooleanExpr(term, evalAtomFn));
    }

    let term = raw;
    let negated = false;
    while (term.startsWith('!')) {
        negated = !negated;
        term = term.slice(1).trim();
    }

    if (term.startsWith('(') && term.endsWith(')')) {
        const inner = evalBooleanExpr(term.slice(1, -1), evalAtomFn);
        return negated ? !inner : inner;
    }

    const result = evalAtomFn(term);
    return negated ? !result : result;
}

function evalEquippedAtom(atom, eqState) {
    const match = atom.match(/^\[([^:\]]+):([^\]]+)\]$/);
    if (!match) return true;
    const slot = match[1].trim().toLowerCase();
    const cond = match[2].trim().toLowerCase();

    if (slot === 'armor') {
        if (cond === 'none') return !eqState.hasArmor;
        if (cond === 'any') return eqState.hasArmor;
        return eqState.armorWeight === cond;
    }
    if (slot === 'shield') {
        if (cond === 'none') return !eqState.hasShield;
        if (cond === 'any') return eqState.hasShield;
        return eqState.hasShield;
    }
    if (slot === 'primary') {
        if (cond === 'none') return !eqState.primaryItem;
        if (cond === 'any') return Boolean(eqState.primaryItem);
        if (!eqState.primaryItem) return false;
        const supStr = eqState.primarySupports.join(',').toLowerCase();
        return supStr.includes(cond);
    }
    if (slot === 'secondary') {
        if (cond === 'none') return !eqState.secondaryItem;
        if (cond === 'any') return Boolean(eqState.secondaryItem);
        if (!eqState.secondaryItem) return false;
        const supStr = eqState.secondarySupports.join(',').toLowerCase();
        return supStr.includes(cond);
    }
    return true;
}

export function evalEquipped(expr, eqState) {
    if (!expr || !String(expr).trim()) return true;
    return evalBooleanExpr(expr, (atom) => evalEquippedAtom(atom, eqState));
}

function evalRequirementAtom(atom, ctx) {
    if (!atom) return true;

    const bracketMatch = atom.match(/^\[(.+)\]$/);
    if (bracketMatch) {
        const inner = bracketMatch[1].trim();
        const lastColon = inner.lastIndexOf(':');
        if (lastColon !== -1) {
            const left = inner.slice(0, lastColon).trim().toLowerCase();
            const right = inner.slice(lastColon + 1).trim();
            const rightLower = right.toLowerCase();

            // Ausrüstungs-Prädikat innerhalb von requirements
            if (['armor', 'shield', 'primary', 'secondary'].includes(left)) {
                return evalEquippedAtom(atom, ctx.equipmentState);
            }

            // Elementtyp-Prüfung z. B. [type:spell]
            if (left === 'type') {
                return ctx.activeTypes.has(rightLower);
            }

            const threshold = Number.parseFloat(right);
            if (!Number.isNaN(threshold)) {
                // Stufe z. B. [level:6]
                if (left === 'level') {
                    return ctx.effectiveLevel >= threshold;
                }
                // Attributs-Mindestwert z. B. [str:13]
                if (left in ABILITY_SHORT_TO_KEY) {
                    const abKey = ABILITY_SHORT_TO_KEY[left];
                    return ctx.getAbilityScore(abKey) >= threshold;
                }
                // Allgemeiner Stat-Mindestwert z. B. [innate speed:1], [innate speed:fly:1]
                return ctx.getStat(left) >= threshold;
            }
        }
        return false;
    }

    // Element-ID-Prüfung (z. B. ID_D4T_MULTICLASS_CLERIC)
    return ctx.activeIds.has(atom) || ctx.activeIdsUpper.has(atom.toUpperCase());
}

export function evalRequirements(expr, ctx) {
    if (!expr || !String(expr).trim()) return true;
    return evalBooleanExpr(expr, (atom) => evalRequirementAtom(atom, ctx));
}

/**
 * Parst einen Herausforderungsgrad ("0", "1/8", "1/4", "1/2", "1", "3", ...) in eine Zahl.
 * @param {string|number} rawCr
 * @returns {number}
 */
function parseChallengeRating(rawCr) {
    const str = String(rawCr ?? '0').trim().replace(',', '.');
    if (!str) return 0;
    if (str.includes('/')) {
        const [a, b] = str.split('/').map((n) => Number.parseFloat(n));
        if (!Number.isNaN(a) && !Number.isNaN(b) && b > 0) return a / b;
    }
    const parsed = Number.parseFloat(str);
    return Number.isNaN(parsed) ? 0 : parsed;
}

function formatMeterValue(val) {
    const num = Number(val) || 0;
    const str = Number.isInteger(num)
        ? String(num)
        : num.toFixed(2).replace(/0+$/, '').replace(/\.$/, '').replace('.', ',');
    return `${str} m`;
}

/**
 * Isolierte Regel- & Stat-Auswertung für einen Begleiter / Vertrauten (`companion:*`-Namensraum).
 * Kollidiert niemals mit den Stats des Hauptcharakters und löst verlinkte `Companion Trait`-
 * sowie `Companion Action`-IDs inkl. `<description>` (Web-UI) und `<sheet><description>` (Druck) auf.
 *
 * @param {object} companionDef Normalisiertes Companion-Element aus auroraLoader.js
 * @param {object} [options]
 * @returns {object|null}
 */
export function evaluateCompanionElement(
    companionDef,
    {
        elementsMap = new Map(),
        catalogSkills = [],
        masterCompanionStats = [],
        customName = '',
        inPocketDimension = false
    } = {}
) {
    if (!companionDef) return null;
    const s = companionDef.setters || {};

    // 1. Verlinkte Traits & Actions aus <setters> auflösen
    const resolveLinkedList = (rawCsv) => {
        if (!rawCsv) return [];
        const ids = String(rawCsv)
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean);
        const out = [];
        const seen = new Set();
        for (const id of ids) {
            if (seen.has(id)) continue;
            seen.add(id);
            const el = elementsMap.get(id);
            if (!el) continue;
            out.push({
                id: el.id,
                name: el.name,
                type: el.type,
                descriptionHtml: el.descriptionHtml || '',
                plainDescription: el.plainDescription || '',
                sheetText: el.sheetText || el.plainDescription || '',
                sheetUsage: el.sheetMeta?.usage || '',
                sheetAction: el.sheetMeta?.action || '',
                resolved: el
            });
        }
        return out;
    };

    const traits = resolveLinkedList(s.traits);
    const actions = resolveLinkedList(s.actions);

    // 2. Attribute & Grund-Übungsbonus aus CR berechnen
    const crNumeric = parseChallengeRating(s.challenge);
    const baseProf = crNumeric >= 5 ? Math.floor((crNumeric - 1) / 4) + 2 : 2;

    const abilities = {};
    for (const key of ABILITY_KEYS) {
        const meta = ABILITY_META[key];
        const score = toInt(s[key], 10);
        abilities[key] = {
            key,
            label: meta.label,
            short: meta.short,
            en: meta.en,
            score,
            modifier: abilityModifier(score)
        };
    }

    // 3. Isolierte 2-Pass-Stat-Aggregation im `companion:*`-Namensraum
    const ownStatRules = [];
    const ruleSources = [companionDef, ...traits.map((t) => t.resolved), ...actions.map((a) => a.resolved)];
    for (const src of ruleSources) {
        for (const st of src?.rules?.stats || []) {
            if (!st?.name) continue;
            const lowerName = st.name.toLowerCase();
            if (!lowerName.startsWith('companion:')) continue;
            ownStatRules.push({
                name: lowerName,
                value: st.value,
                bonus: (st.bonus || '').toLowerCase(),
                label: st.alt || src.name || companionDef.name
            });
        }
    }

    const createInitCompanionStats = () => {
        const m = new Map();
        m.set('companion:proficiency', baseProf);
        for (const key of ABILITY_KEYS) {
            m.set(`companion:${key}:score`, abilities[key].score);
            m.set(`companion:${key}:modifier`, abilities[key].modifier);
        }
        return m;
    };

    let cStats = createInitCompanionStats();
    let expertiseSkills = new Set();

    for (let pass = 0; pass < 3; pass++) {
        const buckets = new Map();
        const nextExpertise = new Set();

        const pushStat = (statName, bonusKey, val) => {
            if (!statName || val === null || Number.isNaN(val)) return;
            if (!buckets.has(statName)) {
                buckets.set(statName, { unbonused: [], byBonus: new Map() });
            }
            const b = buckets.get(statName);
            if (!bonusKey) {
                b.unbonused.push(val);
            } else {
                if (!b.byBonus.has(bonusKey)) b.byBonus.set(bonusKey, []);
                b.byBonus.get(bonusKey).push(val);
            }
        };

        // Basis-Übungsbonus vorlegen
        pushStat('companion:proficiency', 'base', baseProf);

        // Eigene companion:*-Regeln auswerten
        for (const st of ownStatRules) {
            const evaluated = evalStatExpr(st.value, cStats);
            if (evaluated === null || Number.isNaN(evaluated)) continue;
            const isSkillProf = /^companion:[^:]+:proficiency$/i.test(st.name);
            if (isSkillProf && st.bonus === 'double') {
                const skillKey = st.name.replace(/^companion:/i, '').replace(/:proficiency$/i, '').trim();
                nextExpertise.add(skillKey);
                // Expertise ersetzt/überbietet einfachen base-Bonus als 2× proficiency
                pushStat(st.name, 'base', evaluated * 2);
            } else {
                pushStat(st.name, st.bonus, evaluated);
            }
        }

        // Vom Hauptcharakter gewährte companion:*-Boni (z. B. Waldläufer Tiergefährte) einmischen
        for (const mst of masterCompanionStats) {
            if (!mst?.name || mst.value === null || Number.isNaN(mst.value)) continue;
            pushStat(mst.name.toLowerCase(), (mst.bonus || '').toLowerCase(), mst.value);
        }

        const nextStats = createInitCompanionStats();
        for (const [statName, bucket] of buckets.entries()) {
            let total = 0;
            for (const v of bucket.unbonused) total += v;
            for (const vals of bucket.byBonus.values()) {
                if (vals.length > 0) total += Math.max(...vals);
            }
            nextStats.set(statName, total);
        }

        cStats = nextStats;
        expertiseSkills = nextExpertise;
    }

    // 4. Endwerte projizieren
    const proficiencyBonus = cStats.get('companion:proficiency') || baseProf;
    const rawAcStr = String(s.ac || '').trim();
    const fallbackAc = toInt(rawAcStr, 10 + abilities.dexterity.modifier);
    const ac = cStats.has('companion:ac') ? Math.round(cStats.get('companion:ac')) : fallbackAc;
    const acParenMatch = rawAcStr.match(/\(([^)]+)\)/);
    const acNote = acParenMatch ? acParenMatch[1].trim() : '';
    const acDisplay = acNote ? `${ac} (${acNote})` : String(ac);

    const rawHpStr = String(s.hp || '').trim();
    const fallbackHp = Math.max(1, toInt(rawHpStr, 1));
    const maxHp = Math.max(1, Math.round(cStats.get('companion:hp:max') || fallbackHp));
    const hpParenMatch = rawHpStr.match(/\(([^)]+)\)/);
    const hpFormula = hpParenMatch ? hpParenMatch[1].trim() : '';

    const walkM = cStats.get('companion:speed') || 0;
    const flyM = cStats.get('companion:speed:fly') || 0;
    const climbM = cStats.get('companion:speed:climb') || 0;
    const swimM = cStats.get('companion:speed:swim') || 0;
    const burrowM = cStats.get('companion:speed:burrow') || 0;

    const speedParts = [];
    if (walkM > 0) speedParts.push(formatMeterValue(walkM));
    if (flyM > 0) speedParts.push(`Fliegen ${formatMeterValue(flyM)}`);
    if (climbM > 0) speedParts.push(`Klettern ${formatMeterValue(climbM)}`);
    if (swimM > 0) speedParts.push(`Schwimmen ${formatMeterValue(swimM)}`);
    if (burrowM > 0) speedParts.push(`Graben ${formatMeterValue(burrowM)}`);
    const speedDisplay = speedParts.length > 0 ? speedParts.join(', ') : s.speed || '–';

    // 5. Fertigkeiten des Begleiters isoliert berechnen
    const skillCatalog = catalogSkills.length > 0 ? catalogSkills : SKILLS_META;
    const computedSkills = [];
    for (const sk of skillCatalog) {
        const statKey = `companion:${sk.id}:proficiency`;
        if (!cStats.has(statKey)) continue;
        const profVal = cStats.get(statKey) || 0;
        if (profVal <= 0) continue;
        const abMod = abilities[sk.ability]?.modifier ?? 0;
        const totalBonus = abMod + profVal;
        computedSkills.push({
            id: sk.id,
            label: sk.label,
            en: sk.en || sk.id,
            ability: sk.ability,
            bonus: totalBonus,
            expertise: expertiseSkills.has(sk.id)
        });
    }
    const skillsDisplay =
        computedSkills.length > 0
            ? computedSkills.map((sk) => `${sk.label} ${formatMod(sk.bonus)}`).join(', ')
            : s.skills || '';

    const supports = Array.isArray(companionDef.supports) ? companionDef.supports.slice() : [];
    const supportsLower = supports.map((x) => x.toLowerCase());
    const cleanCustomName = String(customName || '').trim();

    return {
        id: companionDef.id,
        name: companionDef.name,
        customName: cleanCustomName,
        displayName: cleanCustomName ? `${cleanCustomName} (${companionDef.name})` : companionDef.name,
        inPocketDimension: Boolean(inPocketDimension),
        creatureType: s.type || 'Kreatur',
        size: s.size || 'Winzig',
        alignment: s.alignment || 'neutral',
        challenge: s.challenge || '0',
        ac,
        acNote,
        acDisplay,
        maxHp,
        hpFormula,
        hpRaw: rawHpStr || String(maxHp),
        proficiencyBonus,
        attackBonus: cStats.get('companion:attack') || 0,
        damageBonus: cStats.get('companion:damage') || 0,
        speeds: {
            walkM,
            flyM,
            climbM,
            swimM,
            burrowM,
            display: speedDisplay
        },
        senses: s.senses || '',
        languages: s.languages && s.languages !== '—' && s.languages !== '-' ? s.languages : '–',
        abilities,
        skills: computedSkills,
        skillsDisplay,
        traits,
        actions,
        descriptionHtml: companionDef.descriptionHtml || '',
        plainDescription: companionDef.plainDescription || '',
        supports,
        isFamiliar: supportsLower.includes('familiar'),
        isPactOfTheChain: supportsLower.includes('pact of the chain'),
        stats: Object.fromEntries(cStats.entries()),
        resolved: companionDef
    };
}

function evalStatExpr(rawExpr, statsMap) {
    const expr = String(rawExpr || '').trim();
    if (!expr) return null;

    // Direktzahl (ganzzahlig oder dezimal, inkl. negativ)
    if (/^[+-]?\d+(?:\.\d+)?$/.test(expr)) {
        return Number.parseFloat(expr);
    }

    // Funktionen min(a,b) / max(a,b)
    const fnMatch = expr.match(/^(min|max)\((.+)\)$/i);
    if (fnMatch) {
        const fnName = fnMatch[1].toLowerCase();
        const args = splitTopLevel(fnMatch[2], ',');
        const vals = args
            .map((arg) => evalStatExpr(arg, statsMap))
            .filter((v) => v !== null && !Number.isNaN(v));
        if (vals.length === 0) return 0;
        return fnName === 'min' ? Math.min(...vals) : Math.max(...vals);
    }

    // Stat-Referenz (z. B. level, level:kleriker, wisdom:modifier, tough:hp)
    const key = expr.toLowerCase();
    if (statsMap.has(key)) {
        return statsMap.get(key);
    }

    // Fallback für level:<klasse>:half(:up), falls Klasse noch nicht explizit gemappt wurde
    if (/^level:[^:]+:half:up$/i.test(key)) {
        const clsKey = key.replace(/:half:up$/i, '');
        if (statsMap.has(clsKey)) return Math.ceil(statsMap.get(clsKey) / 2);
        return Math.ceil((statsMap.get('level') || 1) / 2);
    }
    if (/^level:[^:]+:half$/i.test(key)) {
        const clsKey = key.replace(/:half$/i, '');
        if (statsMap.has(clsKey)) return Math.floor(statsMap.get(clsKey) / 2);
        return Math.floor((statsMap.get('level') || 1) / 2);
    }
    if (/^level:[^:]+$/i.test(key)) {
        return statsMap.get('level') || 1;
    }

    return 0;
}

function interpolateSheetTemplate(text, statsMap, inlineStatsMap) {
    if (!text) return '';
    return String(text).replace(/\{\{([^}]+)\}\}/g, (full, rawKey) => {
        const key = rawKey.trim().toLowerCase();
        if (inlineStatsMap.has(key)) return inlineStatsMap.get(key);
        if (statsMap.has(key)) return String(statsMap.get(key));
        return full;
    });
}

function resolveFeatureSheet(resolvedEl, effectiveLevel, statsMap, inlineStatsMap) {
    if (!resolvedEl) {
        return { text: '', usage: '', action: '', display: true };
    }
    const meta = resolvedEl.sheetMeta;
    let rawText = resolvedEl.sheetText || '';

    if (meta?.descriptions?.length > 0) {
        const eligible = meta.descriptions
            .filter((d) => (d.level || 0) <= effectiveLevel)
            .sort((a, b) => (a.level || 0) - (b.level || 0));
        if (eligible.length > 0) {
            rawText = eligible[eligible.length - 1].text;
        }
    }

    return {
        text: interpolateSheetTemplate(rawText, statsMap, inlineStatsMap),
        usage: meta?.usage ? interpolateSheetTemplate(meta.usage, statsMap, inlineStatsMap) : '',
        action: meta?.action || '',
        display: meta ? meta.display !== false : true
    };
}

function evaluatePrepareMax(scSourceEl, scName, scAbility, abilities, classes, totalLevel, statsMap) {
    const statKey = `${String(scName || '').toLowerCase()}:spellcasting:prepare`;
    const computedFromStats = statsMap?.get(statKey);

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

    const baseVal =
        typeof computedFromStats === 'number' && !Number.isNaN(computedFromStats) && computedFromStats > 0
            ? computedFromStats
            : sum;
    const maxPrepared = Math.max(1, baseVal);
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
        proficiencyBonus = 2,
        statsMap = new Map(),
        alwaysPreparedSpellIds = new Set()
    } = context;
    const blocks = [];
    const seenSpellIds = new Set();

    const globalSpellAtkBonus = statsMap.get('spellcasting:attack') || 0;
    const globalSpellDcBonus = statsMap.get('spellcasting:dc') || 0;

    if (magicEl) {
        const scNodes = getDirectChildren(magicEl, 'spellcasting');
        for (const sc of scNodes) {
            const name = sc.getAttribute('name')?.trim() || 'Zauberwirken';
            const ability = sc.getAttribute('ability')?.trim() || '';
            const xmlAttack = sc.getAttribute('attack')?.trim() || '';
            const xmlDc = sc.getAttribute('dc')?.trim() || '';
            const sourceId = sc.getAttribute('source')?.trim() || '';
            const scSourceEl = sourceId ? elementsMap.get(sourceId) || null : null;

            const abKey = ability.toLowerCase();
            const scMod = abilities[abKey]?.modifier;
            const computedAttack =
                typeof scMod === 'number'
                    ? String(proficiencyBonus + scMod + globalSpellAtkBonus)
                    : xmlAttack;
            const computedDc =
                typeof scMod === 'number'
                    ? String(8 + proficiencyBonus + scMod + globalSpellDcBonus)
                    : xmlDc;

            const attack = computedAttack || xmlAttack;
            const dc = computedDc || xmlDc;

            const requiresPreparation = Boolean(
                scSourceEl?.spellcastingMeta?.prepare || sc.getAttribute('prepare') === 'true'
            );
            const { maxPrepared, prepareFormula } = requiresPreparation
                ? evaluatePrepareMax(scSourceEl, name, ability, abilities, classes, totalLevel, statsMap)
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
            // Fallback auf berechnete <stat>-Zauberplätze, falls <slots> fehlt/leer
            if (Object.keys(slots).length === 0) {
                const lowerSc = name.toLowerCase();
                for (let lvl = 1; lvl <= 9; lvl++) {
                    const stVal = statsMap.get(`${lowerSc}:spellcasting:slots:${lvl}`) || 0;
                    if (stVal > 0) slots[lvl] = stVal;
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
                const isSpellbookClass =
                    /wizard|zaubergelehrter/i.test(name) || /WIZARD/i.test(sourceId);

                // Zaubertricks (Grad 0) müssen nicht vorbereitet werden.
                // Bei Kleriker/Paladin/Druide tragen Domänen-/Eid-Zauber prepared="true" + always-prepared="true" + known="true".
                // Bei Zaubergelehrten (Zauberbuch) bleiben Zauberbuch-Einträge frei vorbereitbar,
                // sofern sie nicht per <grant prepared="true"> gewährt wurden.
                const alwaysPrepared =
                    level > 0 &&
                    requiresPreparation &&
                    (isGrantedAlways || (!isSpellbookClass && xmlAlways && xmlPrepared));
                const prepared =
                    level > 0 && requiresPreparation ? alwaysPrepared || xmlPrepared : false;

                const isFreeSpell =
                    sp.getAttribute('source') === 'free' ||
                    sp.getAttribute('free') === 'true' ||
                    context.freeSpellIds?.has(id) ||
                    false;

                if (id) seenSpellIds.add(id);

                return {
                    id,
                    name: resolved?.name || spName,
                    level,
                    prepared,
                    alwaysPrepared,
                    isFreeSpell,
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

    // Zusätzliche Zauber aus <magic>/<additional> sowie aus <sum> (z. B. durch Rasse, Talent, Item oder frei hinzugefügt)
    const extraSpells = [];
    const additionalEl = magicEl ? getDirectChild(magicEl, 'additional') : null;
    if (additionalEl) {
        for (const sp of getDirectChildren(additionalEl, 'spell')) {
            const id = sp.getAttribute('id')?.trim() || '';
            if (id && seenSpellIds.has(id)) continue;
            if (id) seenSpellIds.add(id);
            const resolved = id ? spellsMap.get(id) || elementsMap.get(id) || null : null;
            const rawLevel = toInt(sp.getAttribute('level'), 0);
            const lvl =
                resolved?.setters?.level !== undefined
                    ? toInt(resolved.setters.level, rawLevel)
                    : rawLevel;
            extraSpells.push({
                id,
                name: resolved?.name || sp.getAttribute('name')?.trim() || id,
                level: lvl,
                prepared: false,
                alwaysPrepared: false,
                isFreeSpell:
                    sp.getAttribute('source') === 'free' ||
                    sp.getAttribute('free') === 'true' ||
                    context.freeSpellIds?.has(id) ||
                    false,
                resolved
            });
        }
    }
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
            isFreeSpell: context.freeSpellIds?.has(el.id) || false,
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
 * Parst eine .dnd5e-XML-Zeichenkette oder ein bereits geparstes XMLDocument
 * in ein vollständiges Charakter-ViewModel.
 * @param {string|XMLDocument} xmlInput
 * @param {string} fileName
 * @param {object} catalog - Ergebnis von loadAuroraCatalog()
 * @returns {object}
 */
export function parseDnd5eCharacter(xmlInput, fileName, catalog) {
    const doc =
        typeof xmlInput === 'string'
            ? parseXmlString(xmlInput, fileName || 'character.dnd5e')
            : xmlInput;
    const root = doc?.documentElement;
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

    // Phase 2: Entscheidungsbaum, Stufen & Ausrüstung einlesen
    const {
        flatSelections,
        classes: treeClasses,
        listSelections,
        rndHpValues,
        levelElementCount,
        elementClassOwnerMap
    } = parseBuildElementsTree(buildElementsEl);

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
        const fallbackName = nameFallbackById.get(id);
        return {
            type,
            id,
            name:
                resolved?.name ||
                (attrName && attrName !== id ? attrName : '') ||
                (fallbackName && fallbackName !== id ? fallbackName : '') ||
                humanizeId(id),
            resolved
        };
    });

    const activeSourceElements =
        sumElements.length > 0
            ? sumElements
            : flatSelections.map((s) => ({
                  ...s,
                  resolved: s.id ? elementsMap.get(s.id) || null : null
              }));

    // Gesamtstufe autoritativ aus <build>/<elements> (AURORA_SCHEMA.md §1.1 & §4 Phase 2)
    const buildLevelCountAttr = toInt(buildElementsEl?.getAttribute('level-count'), 0);
    const sumLevelCount = sumElements.filter((e) => e.type === 'Level').length;
    const treeClassLevelSum = treeClasses.reduce((acc, c) => acc + (c.hasExplicitLevel ? c.level : 0), 0);
    const level = Math.max(
        1,
        levelElementCount ||
            buildLevelCountAttr ||
            sumLevelCount ||
            treeClassLevelSum ||
            toInt(getChildText(displayEl, 'level'), 0) ||
            1
    );
    const proficiencyBonus = Math.floor((level - 1) / 4) + 2;

    // Klassenstufen & Namen auflösen (vor der Regel-Engine, damit level:<klasse> verfügbar ist)
    for (const cls of treeClasses) {
        const clsEl = cls.id ? elementsMap.get(cls.id) : null;
        if (clsEl?.name) cls.name = clsEl.name;
        if (cls.archetype) {
            const archEl = activeSourceElements.find((e) => e.type === 'Archetype');
            if (archEl?.name) cls.archetype = archEl.name;
        }
    }
    if (treeClasses.length === 1 && !treeClasses[0].hasExplicitLevel) {
        treeClasses[0].level = level;
    } else if (treeClasses.length > 1) {
        const assignedTotal = treeClasses.reduce((s, c) => s + c.level, 0);
        if (assignedTotal < level && !treeClasses[0].hasExplicitLevel) {
            treeClasses[0].level += level - assignedTotal;
        }
    }

    // Stammdaten autoritativ aus <build>, <display-properties> nur als Fallback
    const charName =
        getChildText(inputEl, 'name') ||
        getChildText(displayEl, 'name') ||
        fileName.replace(/\.(dnd5e|xml)$/i, '');

    const portraitUrl = parsePortraitUrl(displayEl, appearanceEl);

    const raceText =
        activeSourceElements.find((e) => e.type === 'Race')?.name ||
        getChildText(displayEl, 'race') ||
        '-';
    const classText =
        (treeClasses.length > 0
            ? treeClasses.map((c) => c.name).filter(Boolean).join(' / ')
            : activeSourceElements
                  .filter((e) => e.type === 'Class')
                  .map((e) => e.name)
                  .join(' / ')) ||
        getChildText(displayEl, 'class') ||
        '-';
    const archetypeText =
        activeSourceElements
            .filter((e) => e.type === 'Archetype')
            .map((e) => e.name)
            .filter(Boolean)
            .join(' / ') ||
        treeClasses
            .map((c) => c.archetype)
            .filter(Boolean)
            .join(' / ') ||
        getChildText(displayEl, 'archetype');
    const backgroundText =
        activeSourceElements.find((e) => e.type === 'Background')?.name ||
        getChildText(displayEl, 'background') ||
        '-';

    const alignmentEl = activeSourceElements.find((e) => e.type === 'Alignment');
    const deityEl = activeSourceElements.find((e) => e.type === 'Deity');
    const sizeEl = activeSourceElements.find((e) => e.type === 'Size');

    // Ausrüstung & Equipment-Zustand bestimmen
    const equipmentTree = parseEquipmentNode(equipmentEl, itemsMap);
    const allItemsFlat = flattenItems(equipmentTree);
    const equipmentState = buildEquipmentState(allItemsFlat);
    const { equippedItems, activeItems } = equipmentState;

    // Basis-Attribute einlesen
    const baseAbilities = {};
    for (const key of ABILITY_KEYS) {
        baseAbilities[key] = toInt(getChildText(abilitiesEl, key), 10);
    }

    // Hilfsfunktion: relevante Stufe für ein Element (Klassenstufe oder Gesamtstufe)
    const getEffectiveLevel = (elId, fallbackType = '') => {
        const owner = elId ? elementClassOwnerMap.get(elId) : null;
        if (owner?.level) return owner.level;
        if (['Class', 'Class Feature', 'Archetype', 'Archetype Feature'].includes(fallbackType) && treeClasses.length === 1) {
            return treeClasses[0].level;
        }
        return level;
    };

    // Aktive Regelquellen zusammenstellen (Nicht-Items + ASIs mit Duplikaten + aktive Items)
    const baseRuleSources = [];
    const seenBaseSourceIds = new Set();

    for (const el of activeSourceElements) {
        if (
            el.resolved &&
            el.type !== 'Ability Score Improvement' &&
            !['Item', 'Magic Item', 'Weapon', 'Armor', 'Companion', 'Companion Trait', 'Companion Action'].includes(
                el.type
            )
        ) {
            baseRuleSources.push({
                id: el.id,
                type: el.type,
                label: el.name,
                resolved: el.resolved,
                effectiveLevel: getEffectiveLevel(el.id, el.type)
            });
            if (el.id) seenBaseSourceIds.add(el.id);
        }
    }

    // Attributssteigerungen (ASIs) aus <build><elements> (erlaubt Duplikate) oder Fallback <sum>
    const asiSelectionSource = flatSelections.length > 0 ? flatSelections : activeSourceElements;
    const fallbackAsiBonuses = [];
    for (const sel of asiSelectionSource) {
        const isAsi =
            sel.type === 'Ability Score Improvement' ||
            /_ASI_(STRENGTH|DEXTERITY|CONSTITUTION|INTELLIGENCE|WISDOM|CHARISMA)$/i.test(sel.id);
        if (!isAsi) continue;

        const resolvedAsi = sel.id ? elementsMap.get(sel.id) : null;
        if (resolvedAsi) {
            baseRuleSources.push({
                id: sel.id,
                type: 'Ability Score Improvement',
                label: resolvedAsi.name || 'Attributssteigerung',
                resolved: resolvedAsi,
                effectiveLevel: level
            });
        } else {
            const match = sel.id.match(/_ASI_(STRENGTH|DEXTERITY|CONSTITUTION|INTELLIGENCE|WISDOM|CHARISMA)$/i);
            if (match) {
                fallbackAsiBonuses.push({
                    stat: match[1].toLowerCase(),
                    value: 1,
                    label: 'Attributssteigerung'
                });
            }
        }
    }

    for (const actItem of activeItems) {
        baseRuleSources.push({
            id: actItem.id,
            type: actItem.resolved.type,
            label: actItem.displayName,
            resolved: actItem.resolved,
            effectiveLevel: level
        });
    }

    // Phase 3 & 4: Multi-Pass Fixpunkt-Auswertung für <grant> und <stat>
    const activeIds = new Set(activeSourceElements.map((e) => e.id).filter(Boolean));
    const activeIdsUpper = new Set(Array.from(activeIds, (id) => id.toUpperCase()));
    const activeTypes = new Set(activeSourceElements.map((e) => (e.type || '').toLowerCase()).filter(Boolean));
    for (const it of activeItems) {
        if (it.id) {
            activeIds.add(it.id);
            activeIdsUpper.add(it.id.toUpperCase());
        }
        if (it.resolved?.type) activeTypes.add(it.resolved.type.toLowerCase());
    }
    if (magicEl && magicEl.querySelector('spell')) {
        activeTypes.add('spell');
    }

    const cascadedRuleSources = [];
    const cascadedIds = new Set(seenBaseSourceIds);
    const alwaysPreparedSpellIds = new Set();

    // Start-Stats initialisieren
    const createInitialStatsMap = () => {
        const m = new Map();
        m.set('level', level);
        m.set('proficiency', proficiencyBonus);
        for (const cls of treeClasses) {
            const names = new Set();
            if (cls.name) names.add(cls.name.toLowerCase());
            const idMatch = (cls.id || '').match(/CLASS_([A-Z_]+)$/i);
            if (idMatch) names.add(idMatch[1].toLowerCase().replace(/_/g, ' '));
            for (const n of names) {
                m.set(`level:${n}`, cls.level);
                m.set(`level:${n}:half`, Math.floor(cls.level / 2));
                m.set(`level:${n}:half:up`, Math.ceil(cls.level / 2));
            }
        }
        for (const key of ABILITY_KEYS) {
            const base = baseAbilities[key];
            m.set(`${key}:score`, base);
            m.set(`${key}:modifier`, abilityModifier(base));
            m.set(`${key}:max`, 20);
        }
        return m;
    };

    let statsMap = createInitialStatsMap();
    let inlineStatsMap = new Map();
    let statSourcesMap = new Map();
    let doubleProficiencyTargets = new Set();
    let masterCompanionStats = [];

    for (let pass = 0; pass < 6; pass++) {
        let grantsChanged = false;
        const allRuleSources = [...baseRuleSources, ...cascadedRuleSources];

        const makeReqCtx = (effLevel) => ({
            effectiveLevel: effLevel,
            equipmentState,
            activeIds,
            activeIdsUpper,
            activeTypes,
            getAbilityScore: (abKey) => statsMap.get(`${abKey}:score`) ?? baseAbilities[abKey] ?? 10,
            getStat: (statName) => statsMap.get(statName.toLowerCase()) ?? 0
        });

        // Schritt A: Bedingte <grant>-Regeln prüfen und kaskadieren
        for (const src of allRuleSources) {
            const grants = src.resolved?.rules?.grants || [];
            if (grants.length === 0) continue;
            const reqCtx = makeReqCtx(src.effectiveLevel);

            for (const gr of grants) {
                if (!gr.id) continue;
                if (gr.level && gr.level > src.effectiveLevel) continue;
                if (!evalRequirements(gr.requirements, reqCtx)) continue;

                if (gr.type === 'Spell' && gr.prepared) {
                    alwaysPreparedSpellIds.add(gr.id);
                }
                if (gr.type) activeTypes.add(gr.type.toLowerCase());

                if (!activeIds.has(gr.id)) {
                    activeIds.add(gr.id);
                    activeIdsUpper.add(gr.id.toUpperCase());
                    grantsChanged = true;
                }
                if (!cascadedIds.has(gr.id)) {
                    cascadedIds.add(gr.id);
                    const grResolved = elementsMap.get(gr.id);
                    if (
                        grResolved &&
                        !['Item', 'Magic Item', 'Weapon', 'Armor', 'Companion', 'Companion Trait', 'Companion Action'].includes(
                            grResolved.type
                        )
                    ) {
                        cascadedRuleSources.push({
                            id: gr.id,
                            type: gr.type || grResolved.type,
                            label: grResolved.name || gr.id,
                            resolved: grResolved,
                            effectiveLevel: src.effectiveLevel
                        });
                        grantsChanged = true;
                    }
                }
            }
        }

        // Schritt B: Alle aktiven <stat>-Regeln sammeln und nach bonus-Gruppen aggregieren
        const evalSources = [...baseRuleSources, ...cascadedRuleSources];
        const bucketMap = new Map(); // statName -> { unbonused: [{value,label}], byBonus: Map<bonusKey, [{value,label}]> }
        const nextInlineStats = new Map();
        const nextDoubleTargets = new Set();
        const nextMasterCompanionStats = [];

        const pushContribution = (statName, bonusKey, value, label) => {
            if (!statName || value === null || Number.isNaN(value)) return;
            const key = statName.toLowerCase();
            if (!bucketMap.has(key)) {
                bucketMap.set(key, { unbonused: [], byBonus: new Map() });
            }
            const bucket = bucketMap.get(key);
            if (!bonusKey) {
                bucket.unbonused.push({ value, label });
            } else {
                const bKey = bonusKey.toLowerCase();
                if (!bucket.byBonus.has(bKey)) bucket.byBonus.set(bKey, []);
                bucket.byBonus.get(bKey).push({ value, label });
            }
        };

        // Basis-Cap 20 für jedes Attribut als bonus="base" vorlegen (z. B. Barbar L20 addiert +4 unbonused -> 24)
        for (const key of ABILITY_KEYS) {
            pushContribution(`${key}:max`, 'base', 20, 'Basis');
        }
        // Fallback-ASIs (falls nicht im Katalog)
        for (const fb of fallbackAsiBonuses) {
            pushContribution(fb.stat, '', fb.value, fb.label);
        }

        for (const src of evalSources) {
            const stats = src.resolved?.rules?.stats || [];
            if (stats.length === 0) continue;
            const reqCtx = makeReqCtx(src.effectiveLevel);

            for (const st of stats) {
                if (!st.name) continue;
                if (st.level && st.level > src.effectiveLevel) continue;
                if (!evalEquipped(st.equipped, equipmentState)) continue;
                if (!evalRequirements(st.requirements, reqCtx)) continue;

                const lowerName = st.name.toLowerCase();
                const label = st.alt || src.label;

                if (st.inline) {
                    nextInlineStats.set(lowerName, st.value);
                    continue;
                }

                // Isolierter companion:*-Namensraum: vom Charakter gewährte Begleiter-Boni
                // getrennt sammeln, damit niemals Kollisionen mit Hauptcharakter-Stats entstehen.
                if (lowerName.startsWith('companion:')) {
                    const evaluatedComp = evalStatExpr(st.value, statsMap);
                    if (evaluatedComp !== null && !Number.isNaN(evaluatedComp)) {
                        nextMasterCompanionStats.push({
                            name: lowerName,
                            bonus: (st.bonus || '').toLowerCase(),
                            value: evaluatedComp,
                            label
                        });
                    }
                    continue;
                }

                if (st.bonus === 'double' && lowerName.endsWith(':proficiency')) {
                    nextDoubleTargets.add(lowerName.replace(/:proficiency$/i, '').trim());
                }

                const evaluated = evalStatExpr(st.value, statsMap);
                if (evaluated === null || Number.isNaN(evaluated)) continue;
                pushContribution(lowerName, st.bonus || '', evaluated, label);
            }
        }

        // Schritt C: Neue Stat-Map berechnen (Summe unbonused + Summe der Maxima pro bonus-Gruppe)
        const nextStats = createInitialStatsMap();
        const nextSources = new Map();

        for (const [statName, bucket] of bucketMap.entries()) {
            let totalVal = 0;
            const activeEntries = [];

            for (const item of bucket.unbonused) {
                totalVal += item.value;
                activeEntries.push(item);
            }
            for (const [bKey, entries] of bucket.byBonus.entries()) {
                if (entries.length === 0) continue;
                let winner = entries[0];
                for (let i = 1; i < entries.length; i++) {
                    if (entries[i].value > winner.value) winner = entries[i];
                }
                totalVal += winner.value;
                activeEntries.push({ ...winner, bonus: bKey });
            }

            nextStats.set(statName, totalVal);
            nextSources.set(statName, activeEntries);
        }

        // Abgeleitete Attributswerte (inkl. Cap 20 + :max und :score:set) aktualisieren
        for (const key of ABILITY_KEYS) {
            const base = baseAbilities[key];
            const bonusSum = nextStats.get(key) || 0;
            const maxCap = Math.max(base, nextStats.get(`${key}:max`) || 20);
            const capped = Math.min(base + bonusSum, maxCap);
            const scoreSet = nextStats.has(`${key}:score:set`) ? nextStats.get(`${key}:score:set`) : null;
            const total = scoreSet !== null && scoreSet > capped ? scoreSet : capped;

            nextStats.set(`${key}:score`, total);
            nextStats.set(`${key}:modifier`, abilityModifier(total));
        }

        // Konvergenz prüfen
        let statsChanged = nextStats.size !== statsMap.size;
        if (!statsChanged) {
            for (const [k, v] of nextStats.entries()) {
                if (statsMap.get(k) !== v) {
                    statsChanged = true;
                    break;
                }
            }
        }

        statsMap = nextStats;
        inlineStatsMap = nextInlineStats;
        statSourcesMap = nextSources;
        doubleProficiencyTargets = nextDoubleTargets;
        masterCompanionStats = nextMasterCompanionStats;

        if (!grantsChanged && !statsChanged) break;
    }

    // Phase 5: Endwerte für das ViewModel zusammenstellen

    // 1. Attribute
    const abilities = {};
    for (const key of ABILITY_KEYS) {
        const base = baseAbilities[key];
        const bonuses = statSourcesMap.get(key) || [];
        const bonusSum = statsMap.get(key) || 0;
        const maxCap = Math.max(base, statsMap.get(`${key}:max`) || 20);
        const capped = Math.min(base + bonusSum, maxCap);
        const setSources = statSourcesMap.get(`${key}:score:set`) || [];
        const scoreSet = statsMap.has(`${key}:score:set`) ? statsMap.get(`${key}:score:set`) : null;
        const overrideApplied = scoreSet !== null && scoreSet > capped ? scoreSet : null;
        const total = statsMap.get(`${key}:score`) ?? (overrideApplied ?? capped);
        const modifier = statsMap.get(`${key}:modifier`) ?? abilityModifier(total);

        abilities[key] = {
            ...ABILITY_META[key],
            base,
            bonus: bonusSum,
            maxCap,
            override: overrideApplied,
            sources: [...bonuses, ...(overrideApplied !== null ? setSources : [])],
            total,
            modifier
        };
    }

    // 2. Rettungswürfe
    const proficientSaves = new Set();
    const savePatterns = {
        strength: /SAVINGTHROW_STRENGTH$/i,
        dexterity: /SAVINGTHROW_DEXTERITY$/i,
        constitution: /SAVINGTHROW_CONSTITUTION$/i,
        intelligence: /SAVINGTHROW_INTELLIGENCE$/i,
        wisdom: /SAVINGTHROW_WISDOM$/i,
        charisma: /SAVINGTHROW_CHARISMA$/i
    };
    for (const id of activeIds) {
        for (const [abKey, regex] of Object.entries(savePatterns)) {
            if (regex.test(id)) proficientSaves.add(abKey);
        }
    }

    const saveAllBonus = statsMap.get('save:all') || 0;
    const savingThrows = {};
    for (const key of ABILITY_KEYS) {
        const miscBonus = statsMap.get(`${key}:save:misc`) || 0;
        const proficient = proficientSaves.has(key);
        const total =
            abilities[key].modifier + (proficient ? proficiencyBonus : 0) + saveAllBonus + miscBonus;
        savingThrows[key] = {
            ...ABILITY_META[key],
            proficient,
            bonus: total
        };
    }

    // 3. Fertigkeiten & Passive Werte (dynamisch aus core/core-skills.xml via catalog.skills, Fallback SKILLS_LIST)
    const activeSkillsList =
        Array.isArray(catalog?.skills) && catalog.skills.length > 0 ? catalog.skills : SKILLS_LIST;
    const proficientSkills = new Set();
    const expertiseSkills = new Set();

    for (const target of doubleProficiencyTargets) {
        const matchedSkill = activeSkillsList.find((s) => s.id === target);
        if (matchedSkill) {
            expertiseSkills.add(matchedSkill.id);
            proficientSkills.add(matchedSkill.id);
        }
    }

    for (const id of activeIds) {
        for (const matcher of SKILL_ID_MATCHERS) {
            if (matcher.pattern.test(id)) proficientSkills.add(matcher.key);
        }
        if (/EXPERTISE/i.test(id)) {
            const compactId = id.toUpperCase().replace(/[^A-Z]/g, '');
            for (const s of activeSkillsList) {
                const compactToken = s.id.toUpperCase().replace(/[^A-Z]/g, '');
                if (compactId.endsWith(compactToken) || compactId.includes(`SKILL${compactToken}`)) {
                    expertiseSkills.add(s.id);
                    proficientSkills.add(s.id);
                }
            }
        }
    }

    const stealthDisadvantage = activeIdsUpper.has('ID_INTERNAL_GRANTS_STEALTH_DISADVANTAGE');
    const initiativeAdvantage = activeIdsUpper.has('ID_INTERNAL_GRANTS_INITIATIVE_ADVANTAGE');

    const skills = activeSkillsList.map((skill) => {
        const proficient = proficientSkills.has(skill.id);
        const expertise = expertiseSkills.has(skill.id);
        const abKey = ABILITY_KEYS.includes(skill.ability) ? skill.ability : 'dexterity';
        const abMod = abilities[abKey].modifier;
        const profPart = expertise ? proficiencyBonus * 2 : proficient ? proficiencyBonus : 0;
        const miscBonus = statsMap.get(`${skill.id}:misc`) || 0;
        const bonus = abMod + profPart + miscBonus;
        return {
            ...skill,
            ability: abKey,
            abilityShort: ABILITY_META[abKey].short,
            proficient,
            expertise,
            disadvantage: skill.id === 'stealth' && stealthDisadvantage,
            bonus
        };
    });

    const getSkillBonus = (skillId, fallbackAbility) =>
        skills.find((s) => s.id === skillId)?.bonus ?? abilities[fallbackAbility].modifier;

    const passivePerception =
        10 + getSkillBonus('perception', 'wisdom') + (statsMap.get('perception:passive') || 0);
    const passiveInvestigation =
        10 + getSkillBonus('investigation', 'intelligence') + (statsMap.get('investigation:passive') || 0);
    const passiveInsight =
        10 + getSkillBonus('insight', 'wisdom') + (statsMap.get('insight:passive') || 0);

    // 4. Initiative
    const initSources = statSourcesMap.get('initiative') || [];
    const initBonus = statsMap.get('initiative') || 0;
    const initiative = abilities.dexterity.modifier + initBonus;
    const initiativeBreakdown = [
        `GES ${formatMod(abilities.dexterity.modifier)}`,
        ...initSources.map((b) => `${b.value >= 0 ? '+' : ''}${b.value} (${b.label})`),
        ...(initiativeAdvantage ? ['Vorteil'] : [])
    ].join(', ');

    // 5. Bewegungsrate (AURORA_SCHEMA.md §4 Phase 5: innate speed + innate speed:misc + speed + speed:misc)
    const innateSpeed = statsMap.has('innate speed') ? statsMap.get('innate speed') : 30;
    const innateSpeedMisc = statsMap.get('innate speed:misc') || 0;
    const speedBonus = statsMap.get('speed') || 0;
    const speedMisc = statsMap.get('speed:misc') || 0;
    const totalSpeedFt = Math.max(0, innateSpeed + innateSpeedMisc + speedBonus + speedMisc);
    const speedDisplay = feetToMetersLabel(totalSpeedFt);

    const calcAltSpeedFt = (kind) => {
        const base = statsMap.get(`innate speed:${kind}`) || 0;
        const misc = (statsMap.get(`innate speed:${kind}:misc`) || 0) + (statsMap.get(`speed:${kind}`) || 0) + (statsMap.get(`speed:${kind}:misc`) || 0);
        const total = base + misc;
        return total > 0 ? total : 0;
    };
    const speeds = {
        walkFt: totalSpeedFt,
        flyFt: calcAltSpeedFt('fly'),
        climbFt: calcAltSpeedFt('climb'),
        swimFt: calcAltSpeedFt('swim')
    };

    const speedParts = [`Basis ${innateSpeed} ft`];
    for (const key of ['innate speed:misc', 'speed', 'speed:misc']) {
        for (const s of statSourcesMap.get(key) || []) {
            if (s.value !== 0) {
                speedParts.push(`${s.value >= 0 ? '+' : ''}${s.value} ft (${s.label})`);
            }
        }
    }
    const speedBreakdown = speedParts.join(', ');

    // 6. Rüstungsklasse (RK) über <rules><stat> (AURORA_SCHEMA.md §4 Phase 5) + Setter-Fallback für externe Items
    const { armorItem, shieldItem } = equipmentState;
    let acBase = 10 + abilities.dexterity.modifier;
    let acFormulaParts = [`10 (Basis) ${formatMod(abilities.dexterity.modifier)} (GES)`];

    if (equipmentState.hasArmor) {
        const statArmorAc = statsMap.get('ac:armored:armor');
        if (statArmorAc !== undefined && statArmorAc > 0) {
            let statArmorDex = statsMap.has('ac:armored:dexterity') ? statsMap.get('ac:armored:dexterity') : 0;
            // Mittlere Rüstung + Talent Mittelschwere Rüstungsmeisterschaft (ac:armored:dexterity:cap)
            const dexCapOverride = statsMap.get('ac:armored:dexterity:cap');
            if (equipmentState.armorWeight === 'medium' && dexCapOverride && dexCapOverride > 2) {
                statArmorDex = Math.min(abilities.dexterity.modifier, dexCapOverride);
            }
            acBase = statArmorAc + statArmorDex;
            acFormulaParts = [
                `${statArmorAc} (${armorItem?.displayName || 'Rüstung'})` +
                    (statArmorDex !== 0 ? ` ${formatMod(statArmorDex)} (GES)` : '')
            ];
        } else if (armorItem?.resolved?.armorClass) {
            // Fallback für externe Rüstungen ohne <rules><stat>
            const armorAc = Number.parseInt(armorItem.resolved.armorClass, 10) || 10;
            const dexMod = abilities.dexterity.modifier;
            const cap = Math.max(2, statsMap.get('ac:armored:dexterity:cap') || 2);
            const appliedDex =
                equipmentState.armorWeight === 'heavy'
                    ? 0
                    : equipmentState.armorWeight === 'medium'
                    ? Math.min(cap, dexMod)
                    : dexMod;
            acBase = armorAc + appliedDex;
            acFormulaParts = [
                `${armorAc} (${armorItem.displayName})` +
                    (appliedDex !== 0 ? ` ${formatMod(appliedDex)} (GES)` : '')
            ];
        }
    } else {
        // Ungerüstet: Standard (10 + GES) vs. alternative RK-Berechnungen (ac:calculation, z. B. Barbar/Mönch)
        const unarmoredStandard = 10 + abilities.dexterity.modifier;
        const calcAc = statsMap.has('ac:calculation') ? statsMap.get('ac:calculation') : null;
        if (calcAc !== null && calcAc > unarmoredStandard) {
            acBase = calcAc;
            const calcWinner = (statSourcesMap.get('ac:calculation') || [])[0];
            acFormulaParts = [`${calcAc} (${calcWinner?.label || 'Ungerüstete Verteidigung'})`];
        }
    }

    const statShieldAc = statsMap.get('ac:shield') || 0;
    if (statShieldAc > 0) {
        acBase += statShieldAc;
        const shieldWinner = (statSourcesMap.get('ac:shield') || [])[0];
        acFormulaParts.push(`+${statShieldAc} (${shieldWinner?.label || shieldItem?.displayName || 'Schild'})`);
    } else if (shieldItem?.resolved?.armorClass) {
        const shieldAc = Number.parseInt(shieldItem.resolved.armorClass.replace('+', ''), 10) || 2;
        acBase += shieldAc;
        acFormulaParts.push(`+${shieldAc} (${shieldItem.displayName})`);
    }

    const acMisc = statsMap.get('ac:misc') || 0;
    if (acMisc !== 0) {
        acBase += acMisc;
        const miscLabels = (statSourcesMap.get('ac:misc') || []).map((s) => s.label).filter(Boolean);
        acFormulaParts.push(
            `${acMisc >= 0 ? '+' : ''}${acMisc} (${[...new Set(miscLabels)].join(', ') || 'Magie/Sonst.'})`
        );
    }

    // 7. Trefferpunkte & Trefferwürfel-Pools
    const primaryClassEl = activeSourceElements.find((e) => e.type === 'Class');
    const hdText = primaryClassEl?.resolved?.setters?.hd || 'd8';
    const hdSides = toInt(hdText.replace(/^[dw]/i, ''), 8);
    const avgPerLevel = Math.floor(hdSides / 2) + 1;

    const hitDicePoolMap = new Map();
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
    const hpBonus = (statsMap.get('hp') || 0) + (statsMap.get('additional:hp:max') || 0);
    const hpBonusLabels = [
        ...(statSourcesMap.get('hp') || []).map((b) => b.label),
        ...(statSourcesMap.get('additional:hp:max') || []).map((b) => b.label)
    ];

    const avgBase = hdSides + conMod + Math.max(0, level - 1) * (avgPerLevel + conMod);
    const maxHpAverage = Math.max(1, avgBase + hpBonus);
    const maxHpRolled =
        rndHpValues.length >= level
            ? Math.max(1, rndHpValues.slice(0, level).reduce((a, b) => a + b, 0) + conMod * level + hpBonus)
            : null;

    let maxHp = maxHpRolled ?? maxHpAverage;
    let hpSourceNote =
        maxHpRolled !== null
            ? 'Aus Charakter-Stufenwürfen + KON'
            : `Durchschnitt (${level}${hdText.replace('d', 'W')} + KON)`;
    if (hpBonus !== 0) {
        hpSourceNote += ` ${hpBonus >= 0 ? '+' : ''}${hpBonus} (${[...new Set(hpBonusLabels)].join(', ') || 'Bonus'})`;
    }

    // 8. Angriffe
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
        Array.from(activeIds).filter((id) => /WEAPON_PROFICIENCY/i.test(id))
    );
    const hasAllSimple = weaponProficiencies.has('ID_PROFICIENCY_WEAPON_PROFICIENCY_SIMPLE_WEAPONS');
    const hasAllMartial = weaponProficiencies.has('ID_PROFICIENCY_WEAPON_PROFICIENCY_MARTIAL_WEAPONS');
    const rangedAttackBonus = statsMap.get('ranged:attack') || 0;

    const calculatedAttacks = equippedItems
        .filter((it) => it.resolved && it.resolved.type === 'Weapon')
        .map((it) => {
            const w = it.resolved;
            const supportsStr = w.supports.join(',');
            const isFinesse = supportsStr.includes('ID_INTERNAL_WEAPON_PROPERTY_FINESSE');
            const isRanged = supportsStr.includes('RANGED') && !supportsStr.includes('MELEE');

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

            const hitBonus =
                abMod +
                (proficient ? proficiencyBonus : 0) +
                enhancement +
                (isRanged ? rangedAttackBonus : 0);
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

    // 9. Merkmale (inkl. interpolierter <sheet>-Kurzregeln), Sprachen, Kompetenzen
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
    const features = activeSourceElements
        .filter((e) => {
            if (!FEATURE_TYPES.has(e.type)) return false;
            if (/IMPROVEMENT_OPTION_/i.test(e.id)) return false;
            if (/_ALIGNMENT_/i.test(e.id)) return false;
            if (/_PROFICIENCY_/i.test(e.id) && !/_CLASS_FEATURE_/i.test(e.id)) return false;
            if (e.id && seenFeatureIds.has(e.id)) return false;
            if (e.id) seenFeatureIds.add(e.id);
            return true;
        })
        .map((f) => {
            const effLevel = getEffectiveLevel(f.id, f.type);
            const sheet = resolveFeatureSheet(f.resolved, effLevel, statsMap, inlineStatsMap);
            return {
                ...f,
                resolvedSheetText: sheet.text,
                sheetUsage: sheet.usage,
                sheetAction: sheet.action,
                sheetDisplay: sheet.display
            };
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

    const companionXmlEl = getDirectChild(buildEl, 'companion');
    const companionCustomName = companionXmlEl?.getAttribute('name')?.trim() || '';
    const companionInPocket = companionXmlEl?.getAttribute('pocket') === 'true';

    const rawCompanions = activeSourceElements.filter((e) => e.type === 'Companion');
    const companions = rawCompanions
        .map((e, idx) => {
            if (!e.resolved) {
                return {
                    id: e.id,
                    name: e.name,
                    customName: idx === 0 ? companionCustomName : '',
                    displayName: idx === 0 && companionCustomName ? `${companionCustomName} (${e.name})` : e.name,
                    inPocketDimension: idx === 0 ? companionInPocket : false,
                    resolved: null,
                    traits: [],
                    actions: [],
                    abilities: {},
                    skills: [],
                    speeds: { walkM: 0, flyM: 0, climbM: 0, swimM: 0, burrowM: 0, display: '–' }
                };
            }
            return evaluateCompanionElement(e.resolved, {
                elementsMap,
                catalogSkills: catalog?.skills || [],
                masterCompanionStats,
                customName: idx === 0 ? companionCustomName : '',
                inPocketDimension: idx === 0 ? companionInPocket : false
            });
        })
        .filter(Boolean);

    const companion = companions[0] || null;

    const hasPactOfTheChain =
        activeSourceElements.some(
            (e) =>
                /PACT_OF_THE_CHAIN|PAKT_DER_KETTE/i.test(e.id || '') ||
                /pakt\s+der\s+kette|pact\s+of\s+the\s+chain/i.test(e.name || '')
        ) ||
        Array.from(activeIds).some((id) => /PACT_OF_THE_CHAIN|PAKT_DER_KETTE/i.test(id));

    // 10. Zauberwirken (inkl. Erkennung frei hinzugefügter Zauber unter <build>/<elements>)
    const freeSpellIds = new Set();
    if (buildElementsEl) {
        for (const topEl of getDirectChildren(buildElementsEl, 'element')) {
            if (topEl.getAttribute('type') === 'Spell') {
                const spId = (topEl.getAttribute('id') || '').trim();
                if (spId) freeSpellIds.add(spId);
            }
        }
    }
    const spellcasting = parseMagicBlocks(magicEl, spellsMap, elementsMap, activeSourceElements, {
        abilities,
        classes: treeClasses,
        totalLevel: level,
        proficiencyBonus,
        statsMap,
        alwaysPreparedSpellIds,
        freeSpellIds
    });

    // 11. Inventar-Kennzahlen & Textfelder
    const visibleItemsFlat = allItemsFlat.filter((it) => !it.hidden);
    const totalWeightLb = visibleItemsFlat.reduce((sum, it) => {
        const w = it.resolved?.weightLb ?? it.customWeightLb ?? 0;
        return sum + w * it.amount;
    }, 0);
    const attunedCount = visibleItemsFlat.filter((it) => it.attuned).length;

    const currency = parseCurrency(buildEl, inputEl, equipmentEl);

    const backstory = getChildText(inputEl, 'backstory');
    const additionalFeatures = getChildText(inputEl, 'additional-features');
    const quest = getChildText(inputEl, 'quest');

    const bgInputEl = getDirectChild(inputEl, 'background');
    const bgFeatureEl = getDirectChild(bgInputEl, 'feature');
    const backgroundFeatureName = bgFeatureEl?.getAttribute('name')?.trim() || '';
    const backgroundFeatureDescription = getChildText(bgFeatureEl, 'description');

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
            experience: getChildText(inputEl, 'experience') || getChildText(displayEl, 'experience'),
            player: getChildText(inputEl, 'player-name') || getChildText(displayEl, 'player'),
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
            maxHpRolled,
            maxHpAverage,
            hpSourceNote,
            hpBonus,
            hpBonusLabels: [...new Set(hpBonusLabels)],
            conMod,
            hdSides,
            avgPerLevel,
            rndHpValues: rndHpValues.slice(),
            hitDice: hitDiceSummary,
            hitDicePools,
            initiative,
            initiativeBreakdown,
            initiativeAdvantage,
            stealthDisadvantage,
            speed: speedDisplay,
            speedFt: totalSpeedFt,
            speeds,
            speedBreakdown,
            passivePerception,
            passiveInvestigation,
            passiveInsight
        },
        stats: Object.fromEntries(statsMap.entries()),
        statSources: Object.fromEntries(statSourcesMap.entries()),
        activeIds: Array.from(activeIds),
        equipmentStateSummary: {
            hasArmor: equipmentState.hasArmor,
            armorWeight: equipmentState.armorWeight,
            hasShield: equipmentState.hasShield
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
        companion,
        companions,
        capabilities: {
            hasPactOfTheChain
        },
        personality: {
            traits: getChildText(inputEl, 'background-traits') || listSelections.personality.join(' / '),
            ideals: getChildText(inputEl, 'background-ideals') || listSelections.ideals.join(' / '),
            bonds: getChildText(inputEl, 'background-bonds') || listSelections.bonds.join(' / '),
            flaws: getChildText(inputEl, 'background-flaws') || listSelections.flaws.join(' / '),
            trinket: getChildText(inputEl, 'background-trinket') || getChildText(inputEl, 'trinket'),
            organization,
            allies,
            backstory,
            additionalFeatures,
            quest,
            backgroundFeatureName,
            backgroundFeatureDescription,
            notes
        }
    };
}
