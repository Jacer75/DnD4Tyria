/**
 * DnD4Tyria Rekursive Auswahl- & Synchronisations-Engine (<select> / <grant> / <sum> / <magic>)
 *
 * Baut direkt auf auroraLoader.js, characterParser.js und characterStorage.js auf:
 * - Wertet <select supports="..."> (inkl. Komma-UND, |/||-ODER, Klammern, $(spellcasting:list),
 *   $(spellcasting:slots)) sowie Element-<requirements> konsistent über characterParser.js aus.
 * - Materialisiert <grant>-Kaskaden und Auswahlknoten im <build>/<elements>-Baum unter
 *   strikt verlustfreiem Erhalt bestehender checksum-Attribute (CRC32 nur für neue Slots).
 * - Hält <build>/<sum>, <build>/<magic> und <display-properties> 100 % Aurora-konform synchron.
 */

import {
    ABILITY_KEYS,
    evalBooleanExpr,
    evalRequirements,
    parseDnd5eCharacter,
    splitTopLevel
} from '../characterParser.js';
import {
    computeSelectionChecksum,
    ensureChildElement,
    setChildText,
    syncDerivedCachesToXml,
    syncEquipmentToSumAndElementsInXml,
    syncWeaponAttacksToXml
} from '../characterStorage.js';

function getDirectChild(parent, tagName) {
    if (!parent) return null;
    return Array.from(parent.children).find((c) => c.tagName === tagName) || null;
}

function getDirectChildren(parent, tagName) {
    if (!parent) return [];
    return Array.from(parent.children).filter((c) => c.tagName === tagName);
}

function toInt(val, fallback = 0) {
    const parsed = Number.parseInt(String(val ?? '').trim(), 10);
    return Number.isNaN(parsed) ? fallback : parsed;
}

/**
 * Erzeugt einen Requirements-Kontext aus dem geparsten Character-ViewModel.
 * @param {object} character
 * @param {number} [effectiveLevel]
 * @returns {object}
 */
export function buildRequirementContext(character, effectiveLevel = null) {
    const activeIds = new Set(character?.activeIds || []);
    const activeIdsUpper = new Set(Array.from(activeIds, (id) => id.toUpperCase()));
    const activeTypes = new Set();

    if (character?.spellcasting?.some((sc) => sc.spells.length > 0 || Object.keys(sc.slots).length > 0)) {
        activeTypes.add('spell');
    }
    for (const f of character?.features || []) {
        if (f.type) activeTypes.add(f.type.toLowerCase());
    }
    if (character?.meta?.race && character.meta.race !== '-') activeTypes.add('race');
    if (character?.meta?.classDisplay && character.meta.classDisplay !== '-') activeTypes.add('class');

    const eqSummary = character?.equipmentStateSummary || {};
    const equipmentState = {
        hasArmor: Boolean(eqSummary.hasArmor),
        armorWeight: eqSummary.armorWeight || 'none',
        hasShield: Boolean(eqSummary.hasShield),
        primaryItem: null,
        secondaryItem: null,
        primarySupports: [],
        secondarySupports: []
    };

    const stats = character?.stats || {};
    const abilities = character?.abilities || {};

    return {
        effectiveLevel: effectiveLevel ?? character?.meta?.level ?? 1,
        equipmentState,
        activeIds,
        activeIdsUpper,
        activeTypes,
        getAbilityScore: (abKey) => abilities[abKey]?.total ?? stats[`${abKey}:score`] ?? 10,
        getStat: (statName) => stats[statName.toLowerCase()] ?? 0
    };
}

/**
 * Ermittelt den höchsten freigeschalteten Zauberplatzgrad (1..9) für einen Zauberwirker.
 * @param {object|null} spellcastingMeta
 * @param {object} character
 * @returns {number}
 */
export function getMaxUnlockedSlotLevel(spellcastingMeta, character) {
    const stats = character?.stats || {};
    const scName = (spellcastingMeta?.name || '').toLowerCase();
    let maxLvl = 0;

    if (scName) {
        for (let lvl = 1; lvl <= 9; lvl++) {
            const v = stats[`${scName}:spellcasting:slots:${lvl}`] || 0;
            if (v > 0) maxLvl = lvl;
        }
    }

    if (maxLvl === 0 && Array.isArray(character?.spellcasting)) {
        const block =
            character.spellcasting.find((b) => (b.name || '').toLowerCase() === scName) ||
            character.spellcasting[0];
        if (block?.slots) {
            for (const [k, v] of Object.entries(block.slots)) {
                const lvl = toInt(k, 0);
                if (lvl > maxLvl && toInt(v, 0) > 0) maxLvl = lvl;
            }
        }
    }

    return maxLvl;
}

/**
 * Wertet einen Aurora-<select supports="..."> Ausdruck gegen ein Element aus.
 * Unterstützt Komma (UND), || und | (ODER), ! (NICHT), Klammern sowie
 * $(spellcasting:list) und $(spellcasting:slots).
 * @param {string} rawExpr
 * @param {object} elementDef
 * @param {{ spellcastingList?: string, maxSlotLevel?: number }} [context]
 * @returns {boolean}
 */
export function matchSupportsExpression(rawExpr, elementDef, context = {}) {
    if (!rawExpr || !String(rawExpr).trim()) return true;
    if (!elementDef) return false;

    let expr = String(rawExpr).trim();

    // Dynamische Spellcasting-Variablen ersetzen
    if (expr.includes('$(spellcasting:list)')) {
        const scList = (context.spellcastingList || '').trim();
        expr = expr.replace(/\$\(spellcasting:list\)/gi, scList ? `(${scList})` : '');
    }
    if (expr.includes('$(spellcasting:slots)')) {
        const maxSlot = Math.max(1, context.maxSlotLevel || 1);
        const slotLevels = Array.from({ length: maxSlot }, (_, idx) => String(idx + 1)).join('||');
        expr = expr.replace(/\$\(spellcasting:slots\)/gi, `(${slotLevels})`);
    }

    // Doppelte oder hängende Kommas nach Variablen-Ersetzung bereinigen
    expr = expr.replace(/,\s*,/g, ',').replace(/^,|,$/g, '').trim();
    if (!expr) return true;

    // Vorbereitete Token-Menge des Kandidaten-Elements
    const tokens = new Set();
    if (elementDef.id) tokens.add(elementDef.id.toLowerCase());
    for (const sup of elementDef.supports || []) {
        if (sup) tokens.add(sup.toLowerCase());
    }
    if (elementDef.rawType === 'Spell' || elementDef.type === 'Spell') {
        const lvl = elementDef.setters?.level;
        if (lvl !== undefined && lvl !== '') tokens.add(String(lvl).trim().toLowerCase());
        const school = elementDef.setters?.school;
        if (school) tokens.add(school.trim().toLowerCase());
        if (elementDef.setters?.isRitual === 'true') tokens.add('ritual');
    }
    if (elementDef.rawType === 'Companion') {
        if (elementDef.setters?.size) tokens.add(elementDef.setters.size.trim().toLowerCase());
        if (elementDef.setters?.type) tokens.add(elementDef.setters.type.trim().toLowerCase());
        if (elementDef.setters?.challenge) tokens.add(elementDef.setters.challenge.trim().toLowerCase());
    }

    const evalSupportsNode = (nodeExpr) => {
        const trimmed = String(nodeExpr || '').trim();
        if (!trimmed) return true;

        // 1. Top-Level-ODER via || (nur wenn nicht durch Kommas getoppt — Aurora bindet Komma stärker als ||)
        const orDouble = splitTopLevel(trimmed, '||');
        if (orDouble.length > 1) {
            return orDouble.some((part) => evalSupportsNode(part));
        }

        // 2. Top-Level-UND via ,
        const andParts = splitTopLevel(trimmed, ',');
        if (andParts.length > 1) {
            return andParts.every((part) => evalSupportsNode(part));
        }

        // 3. Top-Level-ODER via einzelnes | (z. B. ID_D4T_FEAT_ASI_STRENGTH|ID_D4T_FEAT_ASI_DEXTERITY)
        const orSingle = splitTopLevel(trimmed, '|');
        if (orSingle.length > 1) {
            return orSingle.some((part) => evalSupportsNode(part));
        }

        // 4. Negation & Klammern
        let term = trimmed;
        let negated = false;
        while (term.startsWith('!')) {
            negated = !negated;
            term = term.slice(1).trim();
        }
        if (term.startsWith('(') && term.endsWith(')')) {
            const inner = evalSupportsNode(term.slice(1, -1));
            return negated ? !inner : inner;
        }

        const matched = tokens.has(term.toLowerCase());
        return negated ? !matched : matched;
    };

    return evalSupportsNode(expr);
}

/**
 * Sucht alle passenden Kandidaten für eine <select>-Regel aus dem Katalog,
 * prüft <requirements>, Duplikat-Regeln und ASI-Deckelung (20).
 * @param {object} selectRule
 * @param {object} catalog
 * @param {object} character
 * @param {{ currentRegisteredId?: string, spellcastingContext?: object|null, extraSelectedIds?: Set<string> }} [options]
 * @returns {Array<{ element: object, eligible: boolean, reason: string, alreadySelected: boolean }>}
 */
export function getCandidatesForSelect(selectRule, catalog, character, options = {}) {
    if (!selectRule || !catalog?.elements) return [];
    if (selectRule.type === 'List') return [];

    const currentRegisteredId = (options.currentRegisteredId || '').trim();
    const extraSelectedIds = options.extraSelectedIds || new Set();
    const scCtx = options.spellcastingContext || null;

    const matchCtx = {
        spellcastingList: scCtx?.list || '',
        maxSlotLevel: scCtx ? getMaxUnlockedSlotLevel(scCtx, character) : 1
    };

    const reqCtx = buildRequirementContext(character);
    const activeIds = reqCtx.activeIds;

    // Kandidaten nach Elementtyp sammeln
    let pool = catalog.byType?.get(selectRule.type) || [];
    if (pool.length === 0) {
        const lowerType = (selectRule.type || '').toLowerCase();
        pool = Array.from(catalog.elements.values()).filter(
            (el) => (el.rawType || '').toLowerCase() === lowerType || (el.type || '').toLowerCase() === lowerType
        );
    }

    const results = [];
    for (const el of pool) {
        if (selectRule.supports && !matchSupportsExpression(selectRule.supports, el, matchCtx)) {
            continue;
        }

        const isCurrent = Boolean(currentRegisteredId && el.id === currentRegisteredId);
        let eligible = true;
        let reason = '';

        // 1. Element-<requirements> prüfen
        if (el.requirements) {
            const reqOk = evalRequirements(el.requirements, reqCtx);
            if (!reqOk) {
                eligible = false;
                reason = el.prerequisite
                    ? `Voraussetzung nicht erfüllt: ${el.prerequisite}`
                    : `Voraussetzung nicht erfüllt (${el.requirements})`;
            }
        }

        // 2. ASI-Deckelung bei 20 (bzw. :max) prüfen
        if (eligible && (selectRule.type === 'Ability Score Improvement' || el.rawType === 'Ability Score Improvement')) {
            const asiMatch = el.id.match(/_ASI_(STRENGTH|DEXTERITY|CONSTITUTION|INTELLIGENCE|WISDOM|CHARISMA)$/i);
            if (asiMatch) {
                const abKey = asiMatch[1].toLowerCase();
                const ab = character?.abilities?.[abKey];
                const cap = ab?.maxCap || 20;
                const currentScore = ab?.total ?? 10;
                // Wenn dieser Slot aktuell dieses Attribut wählt, zählt es sich selbst nicht als Sperre
                const effectiveScore = isCurrent ? currentScore - 1 : currentScore;
                if (effectiveScore >= cap) {
                    eligible = false;
                    reason = `Attribut bereits auf Maximum (${cap})`;
                }
            }
        }

        // 3. Duplikat-Schutz (sofern nicht allowDuplicate)
        const alreadySelected =
            !isCurrent &&
            !el.allowDuplicate &&
            (activeIds.has(el.id) || extraSelectedIds.has(el.id));

        if (eligible && alreadySelected) {
            eligible = false;
            reason = 'Bereits gewählt / aktiv';
        }

        results.push({
            element: el,
            eligible,
            reason,
            alreadySelected
        });
    }

    // Sortierung: Zauber nach Grad + Name, sonst alphabetisch (wählbare zuerst bei Bedarf im UI)
    results.sort((a, b) => {
        if (selectRule.type === 'Spell') {
            const la = toInt(a.element.setters?.level, 0);
            const lb = toInt(b.element.setters?.level, 0);
            if (la !== lb) return la - lb;
        }
        return (a.element.name || '').localeCompare(b.element.name || '', 'de');
    });

    return results;
}

/**
 * Findet ein bestehendes Auswahl-Kind-Element unter `parentNode` passend zur <select>-Regel.
 */
function findMatchingSelectionNode(parentNode, selectRule, slotIndex) {
    if (!parentNode) return null;
    const children = getDirectChildren(parentNode, 'element');
    const wantNum = selectRule.number > 1 ? String(slotIndex) : null;
    const wantLevel = String(selectRule.level || 1);

    // 1. Exaktes Match inkl. requiredLevel & number
    let found = children.find((c) => {
        if (!c.hasAttribute('registered')) return false;
        if ((c.getAttribute('type') || '') !== selectRule.type) return false;
        if ((c.getAttribute('name') || '') !== selectRule.name) return false;
        const cLvl = c.getAttribute('requiredLevel') || '1';
        const cNum = c.getAttribute('number') || null;
        return cLvl === wantLevel && cNum === wantNum;
    });
    if (found) return found;

    // 2. Aurora setzt bei Archetype/Feat-Kindern oft requiredLevel="1" auch wenn Eltern-Feature > 1
    found = children.find((c) => {
        if (!c.hasAttribute('registered')) return false;
        if ((c.getAttribute('type') || '') !== selectRule.type) return false;
        if ((c.getAttribute('name') || '') !== selectRule.name) return false;
        const cNum = c.getAttribute('number') || null;
        return cNum === wantNum;
    });
    if (found) return found;

    // 3. Fallback für Einzel-Slot (number === 1) ohne number-Attribut oder number="1"
    if (selectRule.number === 1) {
        found = children.find((c) => {
            if (!c.hasAttribute('registered')) return false;
            if ((c.getAttribute('type') || '') !== selectRule.type) return false;
            if ((c.getAttribute('name') || '') !== selectRule.name) return false;
            const cLvl = c.getAttribute('requiredLevel') || '1';
            return cLvl === wantLevel;
        });
    }
    return found || null;
}

function getLevel1Node(xmlDoc) {
    const root = xmlDoc?.documentElement;
    const buildEl = getDirectChild(root, 'build');
    const elementsEl = getDirectChild(buildEl, 'elements');
    if (!elementsEl) return null;
    return (
        getDirectChildren(elementsEl, 'element').find((el) => el.getAttribute('id') === 'ID_LEVEL_1') ||
        null
    );
}

/**
 * Ermittelt alle aktiven <select>-Slots des aktuellen Charakters rekursiv entlang des
 * <build>/<elements>-Baums (inkl. Subklassen, ASI vs. Talente, Zauber, Fertigkeiten, Sprachen).
 * @param {XMLDocument} xmlDoc
 * @param {object} catalog
 * @param {object} character
 * @returns {Array<object>}
 */
export function collectActiveSelectSlots(xmlDoc, catalog, character) {
    const lvl1Node = getLevel1Node(xmlDoc);
    if (!lvl1Node || !catalog?.elements) return [];

    const currentLevel = character?.meta?.level || 1;
    const reqCtx = buildRequirementContext(character, currentLevel);
    const slots = [];
    const visitedNodes = new Set();

    function walk(node, depth = 0, inheritedScMeta = null) {
        if (!node || visitedNodes.has(node)) return;
        visitedNodes.add(node);

        const elId = (node.getAttribute('id') || node.getAttribute('registered') || '').trim();
        const elDef = elId ? catalog.elements.get(elId) || null : null;
        const scMeta = elDef?.spellcastingMeta || inheritedScMeta;

        if (elDef?.rules?.selects?.length > 0) {
            for (const sel of elDef.rules.selects) {
                const reqLvl = sel.level || 1;
                if (reqLvl > currentLevel) continue;
                if (sel.requirements && !evalRequirements(sel.requirements, reqCtx)) continue;

                // Passenden Spellcasting-Kontext auflösen (falls select.spellcasting gesetzt ist)
                let slotScMeta = scMeta;
                if (sel.spellcasting && (!slotScMeta || slotScMeta.name !== sel.spellcasting)) {
                    for (const cand of catalog.elements.values()) {
                        if (cand.spellcastingMeta?.name === sel.spellcasting) {
                            slotScMeta = cand.spellcastingMeta;
                            break;
                        }
                    }
                }

                for (let idx = 1; idx <= sel.number; idx++) {
                    const existingNode = findMatchingSelectionNode(node, sel, idx);
                    const registeredId = (existingNode?.getAttribute('registered') || '').trim();
                    const listText = existingNode?.getAttribute('isList') === 'true' ? existingNode.textContent.trim() : '';
                    const checksum =
                        existingNode?.getAttribute('checksum') ||
                        computeSelectionChecksum(elId, sel.type, sel.name, reqLvl, idx, sel.supports);

                    slots.push({
                        slotKey: `${elId}::${sel.type}::${sel.name}::${reqLvl}::${idx}`,
                        parentNode: node,
                        parentId: elId,
                        parentName: elDef.name || elId,
                        selectRule: sel,
                        slotIndex: idx,
                        totalInGroup: sel.number,
                        existingNode,
                        registeredId,
                        listText,
                        checksum,
                        requiredLevel: reqLvl,
                        isOptional: Boolean(sel.optional),
                        isList: sel.type === 'List',
                        spellcastingContext: slotScMeta,
                        depth
                    });
                }
            }
        }

        // Rekursiv in alle Kind-<element>-Knoten absteigen
        for (const child of getDirectChildren(node, 'element')) {
            walk(child, depth + 1, scMeta);
        }
    }

    walk(lvl1Node, 0, null);
    return slots;
}

/**
 * Materialisiert fehlende <grant>-Kindknoten für ein Element im <build>/<elements>-Baum rekursiv
 * (z. B. beim Stufenaufstieg oder nach dem Auswählen einer Rasse/Klasse/Subklasse/Talent).
 */
function materializeGrantsRecursive(xmlDoc, elementNode, elementId, currentLevel, reqCtx, catalog, depth = 0) {
    if (!elementNode || !elementId || depth > 10) return false;
    const elDef = catalog?.elements?.get(elementId);
    if (!elDef) return false;

    let changed = false;

    // 1. Alle fälligen <grant>-Kinder prüfen und anlegen
    for (const gr of elDef.rules?.grants || []) {
        if (!gr.id) continue;
        if (gr.level && gr.level > currentLevel) continue;
        if (gr.requirements && !evalRequirements(gr.requirements, reqCtx)) continue;

        let childNode = getDirectChildren(elementNode, 'element').find(
            (c) => !c.hasAttribute('registered') && (c.getAttribute('id') || '').trim() === gr.id
        );
        if (!childNode) {
            const grDef = catalog.elements.get(gr.id);
            childNode = xmlDoc.createElement('element');
            childNode.setAttribute('type', gr.type || grDef?.rawType || 'Grants');
            childNode.setAttribute('name', grDef?.name || gr.id);
            childNode.setAttribute('id', gr.id);
            elementNode.appendChild(childNode);
            changed = true;
        }
        reqCtx.activeIds.add(gr.id);
        reqCtx.activeIdsUpper.add(gr.id.toUpperCase());

        changed =
            materializeGrantsRecursive(xmlDoc, childNode, gr.id, currentLevel, reqCtx, catalog, depth + 1) ||
            changed;
    }

    // 2. Bei bereits bestehenden Auswahl-Kindern ebenfalls deren Grants materialisieren
    // sowie bei <select default="..." default-behaviour="force"> den Default automatisch eintragen
    for (const sel of elDef.rules?.selects || []) {
        const reqLvl = sel.level || 1;
        if (reqLvl > currentLevel) continue;
        if (sel.requirements && !evalRequirements(sel.requirements, reqCtx)) continue;

        for (let idx = 1; idx <= sel.number; idx++) {
            let selNode = findMatchingSelectionNode(elementNode, sel, idx);
            if (!selNode && sel.defaultId && sel.defaultBehaviour === 'force') {
                const numAttr = sel.number > 1 ? String(idx) : '';
                selNode = xmlDoc.createElement('element');
                selNode.setAttribute('type', sel.type);
                selNode.setAttribute('name', sel.name);
                selNode.setAttribute('requiredLevel', String(reqLvl));
                if (numAttr) selNode.setAttribute('number', numAttr);
                selNode.setAttribute(
                    'checksum',
                    computeSelectionChecksum(elementId, sel.type, sel.name, reqLvl, idx, sel.supports)
                );
                selNode.setAttribute('registered', sel.defaultId);
                elementNode.appendChild(selNode);
                changed = true;
            }
            if (selNode) {
                const regId = (selNode.getAttribute('registered') || '').trim();
                if (regId && sel.type !== 'List') {
                    reqCtx.activeIds.add(regId);
                    reqCtx.activeIdsUpper.add(regId.toUpperCase());
                    changed =
                        materializeGrantsRecursive(
                            xmlDoc,
                            selNode,
                            regId,
                            currentLevel,
                            reqCtx,
                            catalog,
                            depth + 1
                        ) || changed;
                }
            }
        }
    }

    return changed;
}

/**
 * Schreibt eine einzelne Auswahlentscheidung (Race, Class, Archetype, ASI, Feat, Spell, Language, List, ...)
 * Aurora-konform in das XMLDocument und erhält dabei bestehende checksum-Attribute.
 * @param {XMLDocument} xmlDoc
 * @param {object} slotInfo - Eintrag aus collectActiveSelectSlots() oder Basis-Slot-Deskriptor
 * @param {string} newRegisteredId - Gewählte Element-ID (oder "" zum Leeren, bei List die item-id)
 * @param {object} catalog
 * @param {{ listText?: string, sync?: boolean }} [options]
 * @returns {boolean}
 */
export function applySelectionToXml(xmlDoc, slotInfo, newRegisteredId, catalog, options = {}) {
    const { listText = '', sync = true } = options;
    if (!xmlDoc || !slotInfo?.parentNode) return false;

    const sel = slotInfo.selectRule;
    const reqLvl = slotInfo.requiredLevel || sel?.level || 1;
    const slotNum = slotInfo.slotIndex || 1;
    const numAttr = (slotInfo.totalInGroup || sel?.number || 1) > 1 ? String(slotNum) : '';
    const nextReg = String(newRegisteredId || '').trim();

    let selNode =
        slotInfo.existingNode ||
        (sel ? findMatchingSelectionNode(slotInfo.parentNode, sel, slotNum) : null);

    if (!selNode) {
        selNode = xmlDoc.createElement('element');
        selNode.setAttribute('type', sel.type);
        selNode.setAttribute('name', sel.name);
        selNode.setAttribute('requiredLevel', String(reqLvl));
        if (numAttr) selNode.setAttribute('number', numAttr);
        selNode.setAttribute(
            'checksum',
            slotInfo.checksum ||
                computeSelectionChecksum(slotInfo.parentId, sel.type, sel.name, reqLvl, slotNum, sel.supports)
        );
        if (sel.type === 'List') selNode.setAttribute('isList', 'true');
        slotInfo.parentNode.appendChild(selNode);
    }

    const prevReg = (selNode.getAttribute('registered') || '').trim();
    if (sel?.type === 'List' || selNode.getAttribute('isList') === 'true') {
        selNode.setAttribute('isList', 'true');
        selNode.setAttribute('registered', nextReg);
        selNode.textContent = nextReg ? listText : '';
    } else {
        if (prevReg !== nextReg) {
            // Alte kaskadierte Kinder entfernen, wenn Auswahl wechselt
            while (selNode.firstChild) selNode.removeChild(selNode.firstChild);
            selNode.setAttribute('registered', nextReg);
        }
    }

    if (sync) {
        synchronizeCharacterTreeAndDerivedXml(xmlDoc, catalog);
    }
    return true;
}

/**
 * Setzt ein Top-Level-Basis-Auswahlelement unter ID_LEVEL_1 (Race, Class, Background, Alignment, Deity).
 * @param {XMLDocument} xmlDoc
 * @param {'Race'|'Class'|'Background'|'Alignment'|'Deity'} slotType
 * @param {string} registeredId
 * @param {object} catalog
 * @param {{ sync?: boolean }} [options]
 * @returns {boolean}
 */
export function setCoreBuildChoiceInXml(xmlDoc, slotType, registeredId, catalog, { sync = true } = {}) {
    const lvl1 = getLevel1Node(xmlDoc);
    if (!lvl1) return false;

    const defaultChecksums = {
        Race: '1597ef76',
        Class: '33a7b15b',
        Background: '6a621392',
        Alignment: 'c9ac49d5',
        Deity: '989cce4c'
    };

    let node = getDirectChildren(lvl1, 'element').find(
        (c) => c.getAttribute('type') === slotType && c.hasAttribute('registered')
    );
    if (!node) {
        node = xmlDoc.createElement('element');
        node.setAttribute('type', slotType);
        node.setAttribute('name', slotType);
        node.setAttribute('requiredLevel', '1');
        node.setAttribute(
            'checksum',
            defaultChecksums[slotType] || computeSelectionChecksum('ID_LEVEL_1', slotType, slotType, 1, 1, '')
        );
        node.setAttribute('registered', '');
        const firstGrant = getDirectChildren(lvl1, 'element').find((c) => !c.hasAttribute('registered'));
        if (firstGrant) lvl1.insertBefore(node, firstGrant);
        else lvl1.appendChild(node);
    }

    const nextReg = String(registeredId || '').trim();
    const prevReg = (node.getAttribute('registered') || '').trim();
    if (prevReg !== nextReg) {
        while (node.firstChild) node.removeChild(node.firstChild);
        node.setAttribute('registered', nextReg);
    }

    if (sync) {
        synchronizeCharacterTreeAndDerivedXml(xmlDoc, catalog);
    }
    return true;
}

/**
 * Synchronisiert den gesamten <build>/<elements>-Baum (Stufen-Grants), <build>/<sum>,
 * <build>/<magic>, <build>/<input>/<background>/<feature> und <display-properties>.
 * Gibt das frisch berechnete Character-ViewModel zurück.
 * @param {XMLDocument} xmlDoc
 * @param {object} catalog
 * @returns {object}
 */
export function synchronizeCharacterTreeAndDerivedXml(xmlDoc, catalog) {
    const root = xmlDoc?.documentElement;
    if (!root) return null;

    const buildEl = ensureChildElement(xmlDoc, root, 'build');
    const elementsEl = ensureChildElement(xmlDoc, buildEl, 'elements');
    const lvl1 = getLevel1Node(xmlDoc);

    // 1. Gesamtstufe bestimmen
    const levelNodes = getDirectChildren(elementsEl, 'element').filter(
        (el) => el.getAttribute('type') === 'Level'
    );
    const currentLevel = Math.max(1, levelNodes.length);
    elementsEl.setAttribute('level-count', String(currentLevel));

    // 2. Erstpass parsen für aktuellen Requirements-Kontext, dann fehlende Grants materialisieren (Fixpunkt max 3 Runden)
    let character = parseDnd5eCharacter(xmlDoc, '', catalog);
    if (lvl1 && catalog?.elements) {
        for (let pass = 0; pass < 3; pass++) {
            const reqCtx = buildRequirementContext(character, currentLevel);
            let anyChanged = false;
            for (const child of getDirectChildren(lvl1, 'element')) {
                const cId = (child.getAttribute('id') || child.getAttribute('registered') || '').trim();
                if (!cId) continue;
                anyChanged =
                    materializeGrantsRecursive(xmlDoc, child, cId, currentLevel, reqCtx, catalog, 0) ||
                    anyChanged;
            }
            if (!anyChanged) break;
            character = parseDnd5eCharacter(xmlDoc, '', catalog);
        }
    }

    // registered-count pflegen
    const regCount = elementsEl.querySelectorAll('element[registered]').length;
    elementsEl.setAttribute('registered-count', String(regCount));

    // 3. <build>/<sum> vollständig & dedupliziert aus <build>/<elements> neu aufbauen
    const sumEl = ensureChildElement(xmlDoc, buildEl, 'sum');
    while (sumEl.firstChild) sumEl.removeChild(sumEl.firstChild);

    const seenSumIds = new Set();
    const pushToSum = (type, id) => {
        if (!id || seenSumIds.has(id)) return;
        seenSumIds.add(id);
        const node = xmlDoc.createElement('element');
        node.setAttribute('type', type || catalog?.elements?.get(id)?.rawType || 'Element');
        node.setAttribute('id', id);
        sumEl.appendChild(node);
    };

    function walkElementsForSum(container) {
        for (const el of getDirectChildren(container, 'element')) {
            const isList = el.getAttribute('isList') === 'true' || el.getAttribute('type') === 'List';
            if (!isList) {
                const id = (el.getAttribute('id') || el.getAttribute('registered') || '').trim();
                const type = el.getAttribute('type') || '';
                if (id) pushToSum(type, id);
            }
            walkElementsForSum(el);
        }
    }
    walkElementsForSum(elementsEl);

    // Aktive (ausgerüstete / eingestimmte) Items + deren Grants ebenfalls in <sum> & <elements> synchronisieren
    syncEquipmentToSumAndElementsInXml(xmlDoc, catalog);
    sumEl.setAttribute('element-count', String(getDirectChildren(sumEl, 'element').length));

    // 4. Mit vollständigem <sum> neu parsen (liefert exakte Stats, Zauberplätze, Attack/DC)
    character = parseDnd5eCharacter(xmlDoc, '', catalog);

    // 5. <build>/<magic> synchronisieren (Zauberplätze, Zaubertricks, Zauberliste, Vorbereitungsstatus erhalten)
    syncMagicBlockToXml(xmlDoc, catalog, character);

    // 6. Hintergrund-Merkmal in <build>/<input>/<background>/<feature> synchronisieren, falls noch leer
    const bgFeatureEl = character.features.find((f) => f.type === 'Background Feature');
    if (bgFeatureEl?.resolved) {
        const inputEl = ensureChildElement(xmlDoc, buildEl, 'input');
        const bgInputEl = ensureChildElement(xmlDoc, inputEl, 'background');
        const featNode = ensureChildElement(xmlDoc, bgInputEl, 'feature');
        if (!featNode.getAttribute('name')) {
            featNode.setAttribute('name', bgFeatureEl.resolved.sheetMeta?.alt || bgFeatureEl.name);
        }
        const existingDesc = getDirectChild(featNode, 'description');
        if (!existingDesc || !existingDesc.textContent.trim()) {
            setChildText(xmlDoc, featNode, 'description', bgFeatureEl.resolved.plainDescription || '', {
                preferCdata: true
            });
        }
    }

    // 7. Ausgerüstete Waffen in <build>/<input>/<attacks> synchronisieren (für Aurora & Charakterbogen)
    syncWeaponAttacksToXml(xmlDoc, character, catalog);

    // 8. Finale Synchronisation der abgeleiteten Caches (<display-properties>, <magic attack/dc>, <sum count>)
    character = parseDnd5eCharacter(xmlDoc, '', catalog);
    syncDerivedCachesToXml(xmlDoc, character);

    return character;
}

/**
 * Synchronisiert <build>/<magic>/<spellcasting> aus allen aktiven Spellcasting-Quellen des Charakters.
 * Erhält bestehende prepared="true"-Markierungen und frei hinzugefügte Zauber (source="free").
 */
function syncMagicBlockToXml(xmlDoc, catalog, character) {
    const root = xmlDoc?.documentElement;
    const buildEl = getDirectChild(root, 'build');
    if (!buildEl || !catalog?.elements) return;

    const magicEl = ensureChildElement(xmlDoc, buildEl, 'magic');
    const elementsEl = getDirectChild(buildEl, 'elements');

    // Bestehende prepared-Flags und freie Zauber je Spellcasting-Block merken
    const existingPreparedBySc = new Map(); // scNameLower -> Set<spellId>
    const existingFreeBySc = new Map(); // scNameLower -> Array<spellId>

    for (const scNode of getDirectChildren(magicEl, 'spellcasting')) {
        const scKey = (scNode.getAttribute('name') || '').trim().toLowerCase();
        const prepSet = new Set();
        const freeList = [];
        for (const tag of ['cantrips', 'spells']) {
            const cont = getDirectChild(scNode, tag);
            if (!cont) continue;
            for (const sp of getDirectChildren(cont, 'spell')) {
                const spId = (sp.getAttribute('id') || '').trim();
                if (!spId) continue;
                if (sp.getAttribute('prepared') === 'true') prepSet.add(spId);
                if (sp.getAttribute('source') === 'free' || sp.getAttribute('free') === 'true') {
                    freeList.push(spId);
                }
            }
        }
        existingPreparedBySc.set(scKey, prepSet);
        existingFreeBySc.set(scKey, freeList);
    }

    // Auch Top-Level <element type="Spell" id="..."/> unter <build>/<elements> als freie Zauber erfassen
    const topLevelFreeSpellIds = [];
    if (elementsEl) {
        for (const el of getDirectChildren(elementsEl, 'element')) {
            if (el.getAttribute('type') === 'Spell') {
                const id = (el.getAttribute('id') || '').trim();
                if (id) topLevelFreeSpellIds.push(id);
            }
        }
    }

    // Alle aktiven Elemente mit <spellcasting>-Definition finden
    const activeScSources = [];
    for (const activeId of character.activeIds || []) {
        const elDef = catalog.elements.get(activeId);
        if (elDef?.spellcastingMeta?.name) {
            activeScSources.push(elDef);
        }
    }

    if (activeScSources.length === 0) return;

    // Alle gewählten/gewährten Zauber aus <elements> sammeln (mit optionaler Zuordnung zum Spellcasting-Block)
    const selectedSpellsBySc = new Map(); // scNameLower -> Set<spellId>
    const alwaysPreparedBySc = new Map(); // scNameLower -> Set<spellId>

    const ensureSet = (map, key) => {
        if (!map.has(key)) map.set(key, new Set());
        return map.get(key);
    };

    const defaultScKey = activeScSources[0].spellcastingMeta.name.toLowerCase();
    const currentLevel = character.meta?.level || 1;
    const reqCtx = buildRequirementContext(character, currentLevel);

    // Grants mit type="Spell" (z. B. Domänenzauber, Schwurzauber, Arkaner Betrüger Magierhand)
    for (const activeId of character.activeIds || []) {
        const elDef = catalog.elements.get(activeId);
        if (!elDef?.rules?.grants) continue;
        for (const gr of elDef.rules.grants) {
            if (gr.type !== 'Spell' || !gr.id) continue;
            if (gr.level && gr.level > currentLevel) continue;
            if (gr.requirements && !evalRequirements(gr.requirements, reqCtx)) continue;
            const scKey = (gr.spellcasting || defaultScKey).toLowerCase();
            const targetKey = activeScSources.some((s) => s.spellcastingMeta.name.toLowerCase() === scKey)
                ? scKey
                : defaultScKey;
            ensureSet(selectedSpellsBySc, targetKey).add(gr.id);
            if (gr.prepared) {
                ensureSet(alwaysPreparedBySc, targetKey).add(gr.id);
            }
        }
    }

    // <select type="Spell">-Auswahlen aus <build>/<elements>
    if (elementsEl) {
        for (const node of Array.from(elementsEl.querySelectorAll('element[type="Spell"]'))) {
            const spId = (node.getAttribute('registered') || node.getAttribute('id') || '').trim();
            if (!spId) continue;
            // Prüfen, ob ein Vorfahre eine Spellcasting-Quelle ist
            let scKey = defaultScKey;
            let cursor = node.parentElement;
            while (cursor && cursor !== elementsEl) {
                const pid = (cursor.getAttribute('id') || cursor.getAttribute('registered') || '').trim();
                const pDef = pid ? catalog.elements.get(pid) : null;
                if (pDef?.spellcastingMeta?.name) {
                    scKey = pDef.spellcastingMeta.name.toLowerCase();
                    break;
                }
                cursor = cursor.parentElement;
            }
            ensureSet(selectedSpellsBySc, scKey).add(spId);
        }
    }

    const stats = character.stats || {};
    const prof = character.combat?.proficiencyBonus || 2;
    const globalAtk = stats['spellcasting:attack'] || 0;
    const globalDc = stats['spellcasting:dc'] || 0;

    // Alte <spellcasting>-Knoten ersetzen (etwaige <additional>-Knoten bleiben erhalten)
    for (const oldSc of getDirectChildren(magicEl, 'spellcasting')) {
        magicEl.removeChild(oldSc);
    }

    const additionalEl = getDirectChild(magicEl, 'additional');

    for (let scIdx = 0; scIdx < activeScSources.length; scIdx++) {
        const scDef = activeScSources[scIdx];
        const meta = scDef.spellcastingMeta;
        const scKey = meta.name.toLowerCase();
        const abKey = (meta.ability || '').toLowerCase();
        const abMod = character.abilities?.[abKey]?.modifier ?? 0;
        const attack = prof + abMod + globalAtk;
        const dc = 8 + prof + abMod + globalDc;

        const scNode = xmlDoc.createElement('spellcasting');
        scNode.setAttribute('name', meta.name);
        scNode.setAttribute('ability', meta.ability || 'Intelligence');
        scNode.setAttribute('attack', String(attack));
        scNode.setAttribute('dc', String(dc));
        scNode.setAttribute('source', scDef.id);

        // Slots berechnen
        const slotsNode = xmlDoc.createElement('slots');
        let maxSlotLevel = 0;
        for (let lvl = 1; lvl <= 9; lvl++) {
            const count = Math.max(0, toInt(stats[`${scKey}:spellcasting:slots:${lvl}`], 0));
            slotsNode.setAttribute(`s${lvl}`, String(count));
            if (count > 0) maxSlotLevel = lvl;
        }
        scNode.appendChild(slotsNode);

        const cantripsNode = xmlDoc.createElement('cantrips');
        const spellsNode = xmlDoc.createElement('spells');

        const prepSet = existingPreparedBySc.get(scKey) || new Set();
        const freeSet = new Set([
            ...(existingFreeBySc.get(scKey) || []),
            ...(scIdx === 0 ? topLevelFreeSpellIds : [])
        ]);
        const alwaysSet = alwaysPreparedBySc.get(scKey) || new Set();
        const knownSpellIds = new Set([...(selectedSpellsBySc.get(scKey) || []), ...freeSet]);

        const isWizardBook = /wizard|zaubergelehrter/i.test(meta.name) || scDef.id.includes('WIZARD');

        // Wenn listKnown="true" (Kleriker, Druide, Wächter): alle Klassen-Zauber bis maxSlotLevel automatisch ergänzen
        if (meta.listKnown && meta.list && maxSlotLevel > 0) {
            for (const spDef of catalog.spells.values()) {
                const spLvl = toInt(spDef.setters?.level, 0);
                if (spLvl < 1 || spLvl > maxSlotLevel) continue;
                if (matchSupportsExpression(meta.list, spDef)) {
                    knownSpellIds.add(spDef.id);
                }
            }
        }

        const cantripDefs = [];
        const leveledDefs = [];
        for (const spId of knownSpellIds) {
            const spDef = catalog.spells.get(spId) || catalog.elements.get(spId);
            if (!spDef) continue;
            const lvl = toInt(spDef.setters?.level, 0);
            if (lvl === 0) cantripDefs.push(spDef);
            else leveledDefs.push({ spDef, lvl });
        }

        cantripDefs.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'de'));
        leveledDefs.sort((a, b) => a.lvl - b.lvl || (a.spDef.name || '').localeCompare(b.spDef.name || '', 'de'));

        for (const cDef of cantripDefs) {
            const n = xmlDoc.createElement('spell');
            n.setAttribute('name', cDef.name || cDef.id);
            n.setAttribute('level', '0');
            n.setAttribute('id', cDef.id);
            if (freeSet.has(cDef.id)) n.setAttribute('source', 'free');
            cantripsNode.appendChild(n);
        }

        for (const { spDef, lvl } of leveledDefs) {
            const n = xmlDoc.createElement('spell');
            n.setAttribute('name', spDef.name || spDef.id);
            n.setAttribute('level', String(lvl));
            n.setAttribute('id', spDef.id);
            const isAlways = alwaysSet.has(spDef.id);
            const isPrep = isAlways || prepSet.has(spDef.id);

            if (isAlways) {
                n.setAttribute('prepared', 'true');
                n.setAttribute('always-prepared', 'true');
                n.setAttribute('known', 'true');
            } else if (isWizardBook) {
                if (isPrep) n.setAttribute('prepared', 'true');
                n.setAttribute('always-prepared', 'true');
                n.setAttribute('known', 'true');
            } else if (meta.prepare) {
                if (isPrep) n.setAttribute('prepared', 'true');
                if (freeSet.has(spDef.id)) n.setAttribute('known', 'true');
            } else {
                n.setAttribute('known', 'true');
            }

            if (freeSet.has(spDef.id)) n.setAttribute('source', 'free');
            spellsNode.appendChild(n);
        }

        scNode.appendChild(cantripsNode);
        scNode.appendChild(spellsNode);

        if (additionalEl) magicEl.insertBefore(scNode, additionalEl);
        else magicEl.appendChild(scNode);
    }
}
