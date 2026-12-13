/**
 * DnD4Tyria Level-Up-Manager (Phase 1: Einklassige Charaktere, Stufe 1–20)
 *
 * Verwaltet den Stufenaufstieg auf einer sicheren XML-Arbeitskopie:
 * - Fügt ID_LEVEL_<n> an Aurora-konformer Position im <build>/<elements>-Baum ein.
 * - Verwalten & Würfeln von Stufen-Trefferpunkten (rndhp auf ID_LEVEL_1, inkl. 5e-Durchschnitt & Reroll-Helfer).
 * - Erkennt rekursiv neu freigeschaltete <select>-Slots (Subklassen, ASI vs. Talent inkl. <requirements>, Zauber).
 * - Unterstützt optionalen Zauber-Austausch für Klassen/Archetypen mit allowReplace="true".
 */

import { parseDnd5eCharacter } from '../characterParser.js';
import {
    ensureChildElement,
    getLevelHpRollsFromXml,
    setLevelHpInXml
} from '../characterStorage.js';
import {
    applySelectionToXml,
    collectActiveSelectSlots,
    getCandidatesForSelect,
    synchronizeCharacterTreeAndDerivedXml
} from './selectionEngine.js';

function getDirectChild(parent, tagName) {
    if (!parent) return null;
    return Array.from(parent.children).find((c) => c.tagName === tagName) || null;
}

function getDirectChildren(parent, tagName) {
    if (!parent) return [];
    return Array.from(parent.children).filter((c) => c.tagName === tagName);
}

/**
 * Würfelt einen einzelnen Trefferwürfel (1..hdSides).
 * Optional mit Reroll-Helfer für Würfe unter dem aufgerundeten 5e-Durchschnitt.
 * @param {number} hdSides
 * @param {{ rerollBelowAvg?: boolean }} [options]
 * @returns {{ value: number, rerolledFrom: number|null, avg: number }}
 */
export function rollHitDie(hdSides = 8, { rerollBelowAvg = false } = {}) {
    const sides = Math.max(4, Number.parseInt(String(hdSides), 10) || 8);
    const avg = Math.floor(sides / 2) + 1;
    let first = Math.floor(Math.random() * sides) + 1;
    let rerolledFrom = null;

    if (rerollBelowAvg && first < avg) {
        rerolledFrom = first;
        let guard = 0;
        while (first < avg && guard < 20) {
            first = Math.floor(Math.random() * sides) + 1;
            guard += 1;
        }
        if (first < avg) first = avg;
    }

    return { value: first, rerolledFrom, avg };
}

/**
 * Fügt ID_LEVEL_<targetLevel> (bzw. fehlende Zwischenstufen) direkt nach dem letzten Level-Knoten
 * in <build>/<elements> ein und synchronisiert alle fälligen Grants, <sum> und <magic>.
 * @param {XMLDocument} xmlDoc
 * @param {number} targetLevel - Zielstufe (2..20)
 * @param {object} catalog
 * @returns {object} Aktualisiertes Character-ViewModel
 */
export function setCharacterLevelInXml(xmlDoc, targetLevel, catalog) {
    const root = xmlDoc?.documentElement;
    if (!root) return null;

    const clampedTarget = Math.max(1, Math.min(20, Number.parseInt(String(targetLevel), 10) || 1));
    const buildEl = ensureChildElement(xmlDoc, root, 'build');
    const elementsEl = ensureChildElement(xmlDoc, buildEl, 'elements');

    const existingLevels = getDirectChildren(elementsEl, 'element').filter(
        (el) => el.getAttribute('type') === 'Level'
    );
    const existingIds = new Set(existingLevels.map((el) => (el.getAttribute('id') || '').trim()));
    let anchorNode = existingLevels[existingLevels.length - 1] || null;

    for (let lvl = 1; lvl <= clampedTarget; lvl++) {
        const lvlId = `ID_LEVEL_${lvl}`;
        if (existingIds.has(lvlId)) continue;
        const node = xmlDoc.createElement('element');
        node.setAttribute('type', 'Level');
        node.setAttribute('name', String(lvl));
        node.setAttribute('id', lvlId);
        if (anchorNode && anchorNode.nextSibling) {
            elementsEl.insertBefore(node, anchorNode.nextSibling);
        } else {
            elementsEl.appendChild(node);
        }
        anchorNode = node;
    }

    return synchronizeCharacterTreeAndDerivedXml(xmlDoc, catalog);
}

/**
 * Erstellt eine isolierte Level-Up-Arbeitskopie für den Aufstieg von currentLevel -> currentLevel + 1.
 * Erst beim expliziten Bestätigen wird die Arbeitskopie in den aktiven Charakter übernommen.
 * @param {XMLDocument} sourceXmlDoc
 * @param {object} catalog
 * @returns {object}
 */
export function createLevelUpSession(sourceXmlDoc, catalog) {
    const beforeChar = parseDnd5eCharacter(sourceXmlDoc, '', catalog);
    const previousLevel = beforeChar.meta.level;
    if (previousLevel >= 20) {
        throw new Error('Dieser Charakter hat bereits die Maximalstufe 20 erreicht.');
    }

    const nextLevel = previousLevel + 1;
    const hdSides = beforeChar.combat.hdSides || 8;
    const avgRoll = Math.floor(hdSides / 2) + 1;

    // Vorherige Slots & Features merken, um genau die neu freigeschalteten Elemente hervorzuheben
    const prevSlots = collectActiveSelectSlots(sourceXmlDoc, catalog, beforeChar);
    const prevSlotKeys = new Set(prevSlots.map((s) => s.slotKey));
    const prevFeatureIds = new Set(beforeChar.features.map((f) => f.id).filter(Boolean));

    // Arbeitskopie klonen und auf nextLevel anheben
    const workingDoc = sourceXmlDoc.cloneNode(true);
    const existingRolls = getLevelHpRollsFromXml(workingDoc, hdSides);
    const initialRoll = existingRolls[nextLevel - 1] || avgRoll;
    setLevelHpInXml(workingDoc, nextLevel, initialRoll, hdSides);

    const afterChar = setCharacterLevelInXml(workingDoc, nextLevel, catalog);

    return {
        workingDoc,
        previousLevel,
        nextLevel,
        hdSides,
        avgRoll,
        prevSlotKeys,
        prevFeatureIds,
        beforeChar,
        afterChar,
        hpRoll: initialRoll,
        replacedSpellSlotKey: ''
    };
}

/**
 * Ermittelt den aktuellen Stand der Level-Up-Arbeitskopie:
 * - frisch geparstes ViewModel
 * - neu freigeschaltete Merkmale
 * - alle im Level-Up zu treffenden (rekursiv nachgeladenen) <select>-Slots
 * - optional austauschbare Zauber-Slots (bei allowReplace="true")
 * @param {object} session
 * @param {object} catalog
 * @returns {object}
 */
export function inspectLevelUpSession(session, catalog) {
    const character = parseDnd5eCharacter(session.workingDoc, '', catalog);
    session.afterChar = character;

    const allSlots = collectActiveSelectSlots(session.workingDoc, catalog, character);

    // Neue Slots: alle Slots, die es vor dem Level-Up noch nicht gab (inkl. rekursiver Kind-Slots
    // nach Wahl von Subklasse, ASI-Option oder Talent!)
    const levelUpSlots = allSlots.filter(
        (slot) => !session.prevSlotKeys.has(slot.slotKey) && !slot.isList
    );

    const newFeatures = character.features.filter(
        (f) => f.id && !session.prevFeatureIds.has(f.id) && f.sheetDisplay !== false
    );

    // Prüfen, ob eine aktive Zauberwirker-Quelle allowReplace="true" unterstützt
    const allowReplaceSources = new Set();
    for (const activeId of character.activeIds || []) {
        const def = catalog.elements.get(activeId);
        if (def?.spellcastingMeta?.allowReplace && def.spellcastingMeta.name) {
            allowReplaceSources.add(def.spellcastingMeta.name.toLowerCase());
        }
    }

    const replaceableSpellSlots = allSlots.filter((slot) => {
        if (slot.selectRule.type !== 'Spell') return false;
        if (!session.prevSlotKeys.has(slot.slotKey)) return false;
        if (!slot.registeredId) return false;
        const spDef = catalog.spells.get(slot.registeredId);
        const spLvl = Number.parseInt(String(spDef?.setters?.level ?? 0), 10) || 0;
        if (spLvl < 1) return false; // Zaubertricks werden in 5e i. d. R. nicht getauscht
        const scName = (slot.spellcastingContext?.name || slot.selectRule.spellcasting || '').toLowerCase();
        return slot.selectRule.allowReplace || (scName && allowReplaceSources.has(scName));
    });

    const openRequiredSlots = levelUpSlots.filter((s) => !s.isOptional && !s.registeredId);

    return {
        character,
        newFeatures,
        levelUpSlots,
        openRequiredSlots,
        replaceableSpellSlots
    };
}

/**
 * Aktualisiert den HP-Wurf der neuen Stufe in der Level-Up-Arbeitskopie.
 */
export function updateLevelUpHpRoll(session, rollValue, catalog) {
    const clamped = Math.max(1, Math.min(session.hdSides, Number.parseInt(String(rollValue), 10) || 1));
    session.hpRoll = clamped;
    setLevelHpInXml(session.workingDoc, session.nextLevel, clamped, session.hdSides);
    session.afterChar = parseDnd5eCharacter(session.workingDoc, '', catalog);
    return session.afterChar;
}

/**
 * Wendet eine Slot-Auswahl innerhalb der Level-Up-Arbeitskopie an (inkl. Rekursion & Sync).
 */
export function applyLevelUpSlotChoice(session, slotKey, registeredId, catalog) {
    const character = parseDnd5eCharacter(session.workingDoc, '', catalog);
    const allSlots = collectActiveSelectSlots(session.workingDoc, catalog, character);
    const targetSlot = allSlots.find((s) => s.slotKey === slotKey);
    if (!targetSlot) return false;

    applySelectionToXml(session.workingDoc, targetSlot, registeredId, catalog, { sync: true });
    session.afterChar = parseDnd5eCharacter(session.workingDoc, '', catalog);
    return true;
}

/**
 * Ermittelt alle offenen Pflicht-Auswahl-Slots eines bestehenden Charakters (für Hinweis-Banner im Bogen).
 * @param {XMLDocument} xmlDoc
 * @param {object} catalog
 * @param {object} character
 * @returns {Array<object>}
 */
export function getOpenRequiredSlots(xmlDoc, catalog, character) {
    const allSlots = collectActiveSelectSlots(xmlDoc, catalog, character);
    return allSlots.filter((s) => {
        if (s.isOptional || s.isList || s.registeredId) return false;
        const candidates = getCandidatesForSelect(s.selectRule, catalog, character, {
            spellcastingContext: s.spellcastingContext
        });
        return candidates.some((c) => c.eligible);
    });
}
