/**
 * DnD4Tyria Charakter-Erstellungsassistent (Stufe 1 – alle Klassen, Völker & Hintergründe generisch aus XML)
 *
 * Geführter 7-Schritte-Ablauf direkt auf einem echten Aurora-.dnd5e-XMLDocument:
 * 1. Stammdaten & Darstellung (inkl. Base64-Portrait, Gesinnung, Gottheit)
 * 2. Volk (Race)
 * 3. Klasse (Class – Stufe 1, setzt Hit-Die & rndhp[0])
 * 4. Hintergrund (Background)
 * 5. Attribute (Standard Array / Point Buy 27 / Frei & 4W6-Würfler mit Live-Vorschau inkl. Volksboni)
 * 6. Rekursive <select>-Auswahlen auf Stufe 1 (Fertigkeiten, Sprachen, Subklasse, Zauber, Persönlichkeit)
 * 7. Startausrüstung & Startgold (Ausrüstungspakete mit automatischem Entpacken + Katalog/Freitext-Items)
 */

import { loadDefaultRestrictedSourcesXml } from '../auroraLoader.js';
import { escapeHtml } from '../characterRenderer.js';
import { ABILITY_KEYS, ABILITY_META, formatMod, parseDnd5eCharacter } from '../characterParser.js';
import {
    addItemToXml,
    applyRestrictedSourcesToXml,
    buildDefaultExportFileName,
    createBlankCharacterXml,
    normalizePortraitImageToPngDataUrl,
    removeItemFromXml,
    setAllLevelHpRollsInXml,
    setPortraitBase64InXml,
    updateAbilityBaseScoreInXml,
    updateAppearanceInXml,
    updateCharacterMetaInXml,
    updateCurrencyInXml,
    updateItemStateInXml,
    updatePersonalityInXml
} from '../characterStorage.js';
import {
    applySelectionToXml,
    collectActiveSelectSlots,
    setCoreBuildChoiceInXml,
    synchronizeCharacterTreeAndDerivedXml
} from './selectionEngine.js';
import { bindSelectSlotEvents, renderSelectSlotCardsHtml } from './levelUpModal.js';
import { openAddItemModal } from './catalogPickers.js';

const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];
const POINT_BUY_COSTS = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
const POINT_BUY_BUDGET = 27;

const STEPS = [
    { id: 'basics', label: '1. Stammdaten' },
    { id: 'race', label: '2. Volk' },
    { id: 'class', label: '3. Klasse' },
    { id: 'background', label: '4. Hintergrund' },
    { id: 'abilities', label: '5. Attribute' },
    { id: 'selections', label: '6. Auswahlen' },
    { id: 'equipment', label: '7. Ausrüstung' }
];

function calcPointBuySpent(scores) {
    let sum = 0;
    for (const k of ABILITY_KEYS) {
        const v = Math.max(8, Math.min(15, Number(scores[k]) || 8));
        sum += POINT_BUY_COSTS[v] ?? 0;
    }
    return sum;
}

function roll4d6DropLowest() {
    const rolls = Array.from({ length: 4 }, () => Math.floor(Math.random() * 6) + 1);
    rolls.sort((a, b) => a - b);
    return rolls[1] + rolls[2] + rolls[3];
}

/**
 * Rendert den geführten Stufe-1-Charakter-Erstellungsassistenten in `container`.
 * @param {{
 *   container: HTMLElement,
 *   catalog: object,
 *   onComplete: (result: { xmlDoc: XMLDocument, fileName: string }) => void,
 *   onCancel: () => void
 * }} params
 */
export function renderCharacterCreator({ container, catalog, onComplete, onCancel }) {
    const races = (catalog.byType?.get('Race') || []).slice().sort((a, b) => a.name.localeCompare(b.name, 'de'));
    const classes = (catalog.byType?.get('Class') || []).slice().sort((a, b) => a.name.localeCompare(b.name, 'de'));
    const backgrounds = (catalog.byType?.get('Background') || []).slice().sort((a, b) => a.name.localeCompare(b.name, 'de'));
    const alignments = (catalog.byType?.get('Alignment') || []).slice();
    const deities = (catalog.byType?.get('Deity') || []).slice().sort((a, b) => a.name.localeCompare(b.name, 'de'));
    const equipmentPacks = Array.from(catalog.items?.values() || [])
        .filter((it) => it.extractItems?.length > 0)
        .sort((a, b) => a.name.localeCompare(b.name, 'de'));

    const workingDoc = createBlankCharacterXml({ name: 'Neuer Charakter' });

    // Vollständige DnD4Tyria-Quellensperrliste (<sources><restricted>) im Hintergrund nachladen & einbinden
    const restrictedSourcesPromise = loadDefaultRestrictedSourcesXml().then((restrictedDoc) => {
        if (restrictedDoc) {
            applyRestrictedSourcesToXml(workingDoc, restrictedDoc);
        }
        return restrictedDoc;
    });

    const draft = {
        stepIndex: 0,
        name: '',
        player: '',
        gender: '',
        alignmentId: '',
        deityId: '',
        age: '',
        height: '',
        weight: '',
        notes: '',
        portraitDataUrl: '',
        raceId: races[0]?.id || '',
        classId: classes[0]?.id || '',
        backgroundId: backgrounds[0]?.id || '',
        abilityMode: 'standard', // 'standard' | 'pointbuy' | 'free'
        baseAbilities: {
            strength: 15,
            dexterity: 14,
            constitution: 13,
            intelligence: 12,
            wisdom: 10,
            charisma: 8
        },
        gold: 0
    };

    function applyDraftCoreToXml() {
        updateCharacterMetaInXml(workingDoc, {
            name: draft.name.trim() || 'Neuer Charakter',
            player: draft.player.trim(),
            gender: draft.gender.trim()
        });
        updateAppearanceInXml(workingDoc, {
            age: draft.age.trim(),
            height: draft.height.trim(),
            weight: draft.weight.trim()
        });
        updatePersonalityInXml(workingDoc, { notes: draft.notes });
        if (draft.portraitDataUrl) {
            setPortraitBase64InXml(workingDoc, draft.portraitDataUrl, {
                fileNameHint: draft.name.trim() || 'Neuer Charakter'
            });
        }

        // GenerationOption in <information> synchronisieren (2=Standard Array, 1=Point Buy, 0=Frei/Rolled)
        const genOptNode = workingDoc.querySelector('character > information > generationOption');
        if (genOptNode) {
            genOptNode.textContent =
                draft.abilityMode === 'standard' ? '2' : draft.abilityMode === 'pointbuy' ? '1' : '0';
        }

        for (const k of ABILITY_KEYS) {
            updateAbilityBaseScoreInXml(workingDoc, k, draft.baseAbilities[k]);
        }

        setCoreBuildChoiceInXml(workingDoc, 'Race', draft.raceId, catalog, { sync: false });
        setCoreBuildChoiceInXml(workingDoc, 'Class', draft.classId, catalog, { sync: false });
        setCoreBuildChoiceInXml(workingDoc, 'Background', draft.backgroundId, catalog, { sync: false });
        setCoreBuildChoiceInXml(workingDoc, 'Alignment', draft.alignmentId, catalog, { sync: false });
        setCoreBuildChoiceInXml(workingDoc, 'Deity', draft.deityId, catalog, { sync: false });

        // Trefferwürfel der gewählten Klasse in rndhp setzen (Stufe 1 = Max, Rest = 5e-Durchschnitt)
        const clsDef = catalog.elements.get(draft.classId);
        const hdSides = Number.parseInt(String(clsDef?.setters?.hd || 'd8').replace(/^[dw]/i, ''), 10) || 8;
        const avg = Math.floor(hdSides / 2) + 1;
        setAllLevelHpRollsInXml(workingDoc, [hdSides, ...Array(19).fill(avg)], hdSides);

        updateCurrencyInXml(workingDoc, { gp: Math.max(0, Number.parseInt(String(draft.gold), 10) || 0) });

        return synchronizeCharacterTreeAndDerivedXml(workingDoc, catalog);
    }

    // Initiale Auswahl direkt einmal ins Arbeits-XML schreiben
    applyDraftCoreToXml();

    function renderStepBody(stepId, charVm) {
        if (stepId === 'basics') {
            return `
                <div class="char-card">
                    <h2>1. Stammdaten &amp; Darstellung</h2>
                    <div class="char-form-grid">
                        <label class="char-field">
                            <span>Charaktername *</span>
                            <input type="text" class="char-text-input" data-draft="name" value="${escapeHtml(draft.name)}" placeholder="z. B. Logan Thackeray, Eir Stegalkin..." />
                        </label>
                        <label class="char-field">
                            <span>Spielername</span>
                            <input type="text" class="char-text-input" data-draft="player" value="${escapeHtml(draft.player)}" placeholder="Dein Name" />
                        </label>
                        <label class="char-field">
                            <span>Geschlecht</span>
                            <input type="text" class="char-text-input" data-draft="gender" value="${escapeHtml(draft.gender)}" placeholder="z. B. Weiblich, Männlich, Divers" />
                        </label>
                        <label class="char-field">
                            <span>Gesinnung (optional)</span>
                            <select class="char-select-input" data-draft="alignmentId">
                                <option value="">– Später / über Volk wählen –</option>
                                ${alignments
                                    .map(
                                        (al) =>
                                            `<option value="${escapeHtml(al.id)}" ${draft.alignmentId === al.id ? 'selected' : ''}>${escapeHtml(al.name)}</option>`
                                    )
                                    .join('')}
                            </select>
                        </label>
                        <label class="char-field">
                            <span>Gottheit / Schutzgeist (optional)</span>
                            <select class="char-select-input" data-draft="deityId">
                                <option value="">– Keine gewählt –</option>
                                ${deities
                                    .map(
                                        (d) =>
                                            `<option value="${escapeHtml(d.id)}" ${draft.deityId === d.id ? 'selected' : ''}>${escapeHtml(d.name)}</option>`
                                    )
                                    .join('')}
                            </select>
                        </label>
                        <label class="char-field">
                            <span>Alter / Größe / Gewicht (optional)</span>
                            <div style="display:grid; grid-template-columns:1fr 1fr 1fr; gap:0.4rem;">
                                <input type="text" class="char-text-input" data-draft="age" value="${escapeHtml(draft.age)}" placeholder="Alter" />
                                <input type="text" class="char-text-input" data-draft="height" value="${escapeHtml(draft.height)}" placeholder="Größe" />
                                <input type="text" class="char-text-input" data-draft="weight" value="${escapeHtml(draft.weight)}" placeholder="Gewicht" />
                            </div>
                        </label>
                        <div class="char-field char-field-full">
                            <span>Portrait (optional – wird als Base64 Aurora-kompatibel eingebettet)</span>
                            <div class="char-portrait-upload-row">
                                <div class="char-portrait-mini">
                                    ${draft.portraitDataUrl ? `<img src="${escapeHtml(draft.portraitDataUrl)}" alt="Portrait" />` : '<span>Kein Bild</span>'}
                                </div>
                                <input type="file" accept="image/*" id="creator-portrait-input" />
                                ${draft.portraitDataUrl ? '<button type="button" class="char-btn char-btn-light char-btn-sm" data-action="clear-portrait">Entfernen</button>' : ''}
                            </div>
                        </div>
                        <label class="char-field char-field-full">
                            <span>Erste Notizen / Charakteridee</span>
                            <textarea class="char-textarea" rows="3" data-draft="notes" placeholder="Kurze Beschreibung, Herkunft, Motivation...">${escapeHtml(draft.notes)}</textarea>
                        </label>
                    </div>
                </div>
            `;
        }

        if (stepId === 'race') {
            const activeRace = catalog.elements.get(draft.raceId) || races[0];
            return `
                <div class="char-card">
                    <h2>2. Volk wählen (Tyria-Völker)</h2>
                    <div class="char-creator-split">
                        <div class="char-choice-list">
                            ${races
                                .map((r) => {
                                    const active = r.id === draft.raceId;
                                    const bonuses = (r.rules?.stats || [])
                                        .filter((s) => ABILITY_KEYS.includes(s.name?.toLowerCase()))
                                        .map((s) => `${ABILITY_META[s.name.toLowerCase()].short} +${s.value}`)
                                        .join(', ');
                                    return `
                                        <button type="button" class="char-choice-card ${active ? 'active' : ''}" data-pick-race="${escapeHtml(r.id)}">
                                            <strong>${escapeHtml(r.name)}</strong>
                                            ${bonuses ? `<small>${escapeHtml(bonuses)}</small>` : ''}
                                        </button>
                                    `;
                                })
                                .join('')}
                        </div>
                        <div class="char-choice-detail">
                            ${
                                activeRace
                                    ? `<h3>${escapeHtml(activeRace.name)}</h3>
                                       <div class="char-detail-description">${activeRace.descriptionHtml || '<p>Keine Beschreibung.</p>'}</div>`
                                    : '<p>Bitte ein Volk wählen.</p>'
                            }
                        </div>
                    </div>
                </div>
            `;
        }

        if (stepId === 'class') {
            const activeClass = catalog.elements.get(draft.classId) || classes[0];
            return `
                <div class="char-card">
                    <h2>3. Startklasse wählen (Stufe 1)</h2>
                    <div class="char-creator-split">
                        <div class="char-choice-list">
                            ${classes
                                .map((cls) => {
                                    const active = cls.id === draft.classId;
                                    const hd = (cls.setters?.hd || 'd8').replace(/^d/i, 'W').toUpperCase();
                                    return `
                                        <button type="button" class="char-choice-card ${active ? 'active' : ''}" data-pick-class="${escapeHtml(cls.id)}">
                                            <strong>${escapeHtml(cls.name)}</strong>
                                            <small>Trefferwürfel: 1${escapeHtml(hd)}${cls.setters?.short ? ' · ' + escapeHtml(cls.setters.short.slice(0, 68)) : ''}</small>
                                        </button>
                                    `;
                                })
                                .join('')}
                        </div>
                        <div class="char-choice-detail">
                            ${
                                activeClass
                                    ? `<h3>${escapeHtml(activeClass.name)} <small>(1${escapeHtml((activeClass.setters?.hd || 'd8').replace(/^d/i, 'W').toUpperCase())})</small></h3>
                                       <div class="char-detail-description">${activeClass.descriptionHtml || '<p>Keine Beschreibung.</p>'}</div>`
                                    : '<p>Bitte eine Klasse wählen.</p>'
                            }
                        </div>
                    </div>
                </div>
            `;
        }

        if (stepId === 'background') {
            const activeBg = catalog.elements.get(draft.backgroundId) || backgrounds[0];
            return `
                <div class="char-card">
                    <h2>4. Hintergrund wählen</h2>
                    <div class="char-creator-split">
                        <div class="char-choice-list">
                            ${backgrounds
                                .map((bg) => {
                                    const active = bg.id === draft.backgroundId;
                                    return `
                                        <button type="button" class="char-choice-card ${active ? 'active' : ''}" data-pick-bg="${escapeHtml(bg.id)}">
                                            <strong>${escapeHtml(bg.name)}</strong>
                                            ${bg.setters?.short ? `<small>${escapeHtml(bg.setters.short)}</small>` : ''}
                                        </button>
                                    `;
                                })
                                .join('')}
                        </div>
                        <div class="char-choice-detail">
                            ${
                                activeBg
                                    ? `<h3>${escapeHtml(activeBg.name)}</h3>
                                       <div class="char-detail-description">${activeBg.descriptionHtml || '<p>Keine Beschreibung.</p>'}</div>`
                                    : '<p>Bitte einen Hintergrund wählen.</p>'
                            }
                        </div>
                    </div>
                </div>
            `;
        }

        if (stepId === 'abilities') {
            const spent = calcPointBuySpent(draft.baseAbilities);
            const remaining = POINT_BUY_BUDGET - spent;

            return `
                <div class="char-card">
                    <h2>5. Attributswerte festlegen</h2>
                    <div class="char-filter-pills" style="margin-bottom:0.9rem;">
                        <button type="button" class="char-filter-pill ${draft.abilityMode === 'standard' ? 'active' : ''}" data-ab-mode="standard">
                            Standard Array (15, 14, 13, 12, 10, 8)
                        </button>
                        <button type="button" class="char-filter-pill ${draft.abilityMode === 'pointbuy' ? 'active' : ''}" data-ab-mode="pointbuy">
                            Point Buy (27 Punkte)
                        </button>
                        <button type="button" class="char-filter-pill ${draft.abilityMode === 'free' ? 'active' : ''}" data-ab-mode="free">
                            Freie Eingabe / Gewürfelt
                        </button>
                    </div>

                    ${
                        draft.abilityMode === 'pointbuy'
                            ? `<div class="char-lu-summary-strip">
                                <div><strong>Verfügbare Punkte:</strong> <span class="${remaining < 0 ? 'char-text-danger' : ''}">${remaining}</span> / ${POINT_BUY_BUDGET}</div>
                                <div><small>Kosten: 8→0 · 9→1 · 10→2 · 11→3 · 12→4 · 13→5 · 14→7 · 15→9</small></div>
                               </div>`
                            : draft.abilityMode === 'free'
                            ? `<div style="margin-bottom:0.8rem;">
                                <button type="button" class="char-btn char-btn-light" data-action="roll-4d6">🎲 Alle 6 Attribute würfeln (4W6, niedrigsten streichen)</button>
                               </div>`
                            : ''
                    }

                    <div class="char-creator-abilities-grid">
                        ${ABILITY_KEYS.map((key) => {
                            const meta = ABILITY_META[key];
                            const ab = charVm.abilities[key];
                            const base = draft.baseAbilities[key];
                            const bonus = ab.bonus || 0;

                            let controlHtml = '';
                            if (draft.abilityMode === 'standard') {
                                controlHtml = `
                                    <select class="char-select-input" data-ab-standard="${key}">
                                        ${STANDARD_ARRAY.map(
                                            (val) => `<option value="${val}" ${base === val ? 'selected' : ''}>${val}</option>`
                                        ).join('')}
                                    </select>
                                `;
                            } else if (draft.abilityMode === 'pointbuy') {
                                const nextCost = base < 15 ? (POINT_BUY_COSTS[base + 1] - POINT_BUY_COSTS[base]) : 99;
                                controlHtml = `
                                    <div class="char-stepper" style="justify-content:center;">
                                        <button type="button" class="char-touch-btn" data-ab-pb="-1" data-ab-key="${key}" ${base <= 8 ? 'disabled' : ''}>−</button>
                                        <span class="char-hp-fixed-val">${base}</span>
                                        <button type="button" class="char-touch-btn" data-ab-pb="1" data-ab-key="${key}" ${base >= 15 || remaining < nextCost ? 'disabled' : ''}>+</button>
                                    </div>
                                `;
                            } else {
                                controlHtml = `
                                    <input type="number" class="char-stepper-input" data-ab-free="${key}" min="3" max="20" value="${base}" />
                                `;
                            }

                            return `
                                <div class="char-creator-ability-card">
                                    <div class="char-ability-label">${escapeHtml(meta.short)}</div>
                                    <div class="char-ability-names"><strong>${escapeHtml(meta.label)}</strong></div>
                                    <div style="margin:0.45rem 0;">${controlHtml}</div>
                                    <div class="char-creator-ab-preview">
                                        <span>Basis ${base}${bonus ? ` ${bonus > 0 ? '+' : ''}${bonus} Volk` : ''}</span>
                                        <strong>Gesamt ${ab.total} (${formatMod(ab.modifier)})</strong>
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            `;
        }

        if (stepId === 'selections') {
            const allSlots = collectActiveSelectSlots(workingDoc, catalog, charVm);
            const coreSlots = allSlots.filter((s) => !s.isList);
            const listSlots = allSlots.filter((s) => s.isList);
            const openReq = coreSlots.filter((s) => !s.isOptional && !s.registeredId).length;

            return `
                <div class="char-card">
                    <h2>6. Auswahlen auf Stufe 1 (${openReq > 0 ? `${openReq} Pflichtauswahl${openReq > 1 ? 'en' : ''} offen` : '✓ Alle Pflichtauswahlen vollständig'})</h2>
                    <p class="char-muted">Wähle Klassenfertigkeiten, Sprachen, Werkzeuge, ggf. Subklasse (z. B. Domäne), Zaubertricks und Startzauber. Abhängige Folge-Slots öffnen sich automatisch.</p>
                    ${renderSelectSlotCardsHtml(coreSlots, catalog, charVm)}

                    ${
                        listSlots.length > 0
                            ? `
                        <details class="char-feature-details" style="margin-top:1rem;">
                            <summary>Persönlichkeitsmerkmale aus Hintergrund (${listSlots.length} Listen – optional)</summary>
                            <div style="padding-top:0.5rem;">
                                ${renderSelectSlotCardsHtml(listSlots, catalog, charVm, { showParent: false })}
                            </div>
                        </details>
                    `
                            : ''
                    }
                </div>
            `;
        }

        // stepId === 'equipment'
        const items = charVm.equipment.flat.filter((i) => !i.hidden);
        return `
            <div class="char-card">
                <h2>7. Startausrüstung &amp; Startgold</h2>
                <div class="char-form-grid" style="margin-bottom:1rem;">
                    <label class="char-field">
                        <span>Startgold (GM)</span>
                        <input type="number" class="char-text-input" data-draft="gold" min="0" value="${draft.gold}" />
                    </label>
                    <div class="char-field">
                        <span>Ausrüstungspaket schnell hinzufügen (wird automatisch entpackt)</span>
                        <div style="display:flex; gap:0.45rem;">
                            <select class="char-select-input" id="creator-pack-select">
                                <option value="">– Paket auswählen –</option>
                                ${equipmentPacks
                                    .map((pk) => `<option value="${escapeHtml(pk.id)}">${escapeHtml(pk.name)}</option>`)
                                    .join('')}
                            </select>
                            <button type="button" class="char-btn char-btn-light" data-action="add-pack">+ Paket</button>
                        </div>
                    </div>
                </div>

                <div style="display:flex; flex-wrap:wrap; gap:0.5rem; margin-bottom:1rem;">
                    <button type="button" class="char-btn char-btn-primary" data-action="open-item-picker">
                        + Waffe / Rüstung / Gegenstand hinzufügen
                    </button>
                </div>

                <h3>Aktuelles Startinventar (${items.length})</h3>
                ${
                    items.length === 0
                        ? '<p class="char-muted">Noch keine Gegenstände hinzugefügt. Du kannst Ausrüstung auch jederzeit später im Charakterbogen ergänzen.</p>'
                        : `
                    <div class="char-item-list">
                        ${items
                            .map(
                                (it) => `
                            <div class="char-item-row">
                                <div class="char-item-main">
                                    <span class="char-item-title">${it.amount > 1 ? `<strong>${it.amount}×</strong> ` : ''}${escapeHtml(it.displayName)}</span>
                                    <span class="char-spell-chip-meta">${escapeHtml(
                                        [
                                            it.resolved?.category || (it.isCustom ? 'Freitext' : 'Ausrüstung'),
                                            it.equipped && it.location ? `Slot: ${it.location}` : ''
                                        ]
                                            .filter(Boolean)
                                            .join(' · ')
                                    )}</span>
                                </div>
                                <div class="char-item-badges">
                                    <button type="button" class="char-btn ${it.equipped ? 'char-btn-save' : 'char-btn-light'} char-btn-sm" data-toggle-eq="${escapeHtml(it.identifier)}">
                                        ${it.equipped ? '✓ Ausgerüstet' : '🛡️ Ausrüsten'}
                                    </button>
                                    <button type="button" class="char-btn char-btn-light char-btn-sm" data-rm-item="${escapeHtml(it.identifier)}" aria-label="Entfernen">🗑️</button>
                                </div>
                            </div>
                        `
                            )
                            .join('')}
                    </div>
                `
                }
            </div>
        `;
    }

    function render() {
        const charVm = parseDnd5eCharacter(workingDoc, 'new-character.dnd5e', catalog);
        const currentStep = STEPS[draft.stepIndex];
        const openReqCount = collectActiveSelectSlots(workingDoc, catalog, charVm).filter(
            (s) => !s.isOptional && !s.isList && !s.registeredId
        ).length;

        container.innerHTML = `
            <div class="char-creator-wrap">
                <header class="char-creator-header">
                    <div>
                        <h1>✨ Neuen Charakter erstellen (Stufe 1)</h1>
                        <p class="char-muted" style="margin:0.2rem 0 0;">
                            ${escapeHtml(charVm.meta.name)} · ${escapeHtml(charVm.meta.race)} · ${escapeHtml(charVm.meta.classDisplay)} ·
                            RK ${charVm.combat.ac} · TP ${charVm.combat.maxHp}
                        </p>
                    </div>
                    <button type="button" class="char-btn char-btn-light" data-action="creator-cancel">✕ Abbrechen</button>
                </header>

                <nav class="char-creator-steps" aria-label="Erstellungsschritte">
                    ${STEPS.map(
                        (st, idx) => `
                        <button type="button" class="char-creator-step-btn ${idx === draft.stepIndex ? 'active' : idx < draft.stepIndex ? 'done' : ''}" data-goto-step="${idx}">
                            ${escapeHtml(st.label)}
                        </button>
                    `
                    ).join('')}
                </nav>

                <div class="char-creator-body">
                    ${renderStepBody(currentStep.id, charVm)}
                </div>

                <footer class="char-creator-footer">
                    <button type="button" class="char-btn char-btn-light" data-action="prev-step" ${draft.stepIndex === 0 ? 'disabled' : ''}>
                        ← Zurück
                    </button>
                    <div style="display:flex; gap:0.6rem; align-items:center; flex-wrap:wrap;">
                        ${
                            openReqCount > 0 && draft.stepIndex === STEPS.length - 1
                                ? `<span class="char-save-pill is-dirty">Hinweis: ${openReqCount} offene Auswahl(en) in Schritt 6</span>`
                                : ''
                        }
                        ${
                            draft.stepIndex < STEPS.length - 1
                                ? `<button type="button" class="char-btn char-btn-primary" data-action="next-step">Weiter →</button>`
                                : `<button type="button" class="char-btn char-btn-save" data-action="finish-creator">✓ Charakter erstellen &amp; öffnen</button>`
                        }
                    </div>
                </footer>
            </div>
        `;

        bindEvents();
    }

    function bindEvents() {
        container.querySelector('[data-action="creator-cancel"]')?.addEventListener('click', () => {
            if (window.confirm('Charaktererstellung wirklich abbrechen?')) onCancel();
        });

        container.querySelectorAll('[data-goto-step]').forEach((btn) => {
            btn.addEventListener('click', () => {
                draft.stepIndex = Number.parseInt(btn.dataset.gotoStep, 10) || 0;
                applyDraftCoreToXml();
                render();
            });
        });

        container.querySelector('[data-action="prev-step"]')?.addEventListener('click', () => {
            if (draft.stepIndex > 0) {
                draft.stepIndex -= 1;
                applyDraftCoreToXml();
                render();
            }
        });

        container.querySelector('[data-action="next-step"]')?.addEventListener('click', () => {
            if (draft.stepIndex < STEPS.length - 1) {
                draft.stepIndex += 1;
                applyDraftCoreToXml();
                render();
            }
        });

        container.querySelector('[data-action="finish-creator"]')?.addEventListener('click', async () => {
            const restrictedDoc = await restrictedSourcesPromise;
            if (restrictedDoc) {
                applyRestrictedSourcesToXml(workingDoc, restrictedDoc);
            }
            const finalChar = applyDraftCoreToXml();
            // Auch List-Auswahlen (Personality/Ideal/Bond/Flaw) sauber in <input> spiegeln, falls gesetzt
            const listSlots = collectActiveSelectSlots(workingDoc, catalog, finalChar).filter((s) => s.isList && s.listText);
            const pPatch = {};
            for (const sl of listSlots) {
                const nm = (sl.selectRule.name || '').toLowerCase();
                if (nm.includes('personality')) pPatch.traits = pPatch.traits ? `${pPatch.traits}\n${sl.listText}` : sl.listText;
                else if (nm.includes('ideal')) pPatch.ideals = sl.listText;
                else if (nm.includes('bond')) pPatch.bonds = sl.listText;
                else if (nm.includes('flaw')) pPatch.flaws = sl.listText;
            }
            if (Object.keys(pPatch).length > 0) {
                updatePersonalityInXml(workingDoc, pPatch);
            }
            const synced = synchronizeCharacterTreeAndDerivedXml(workingDoc, catalog);
            const fileName = buildDefaultExportFileName(synced);
            onComplete({ xmlDoc: workingDoc, fileName });
        });

        // Schritt 1 Inputs
        container.querySelectorAll('[data-draft]').forEach((el) => {
            const key = el.dataset.draft;
            const evt = el.tagName === 'SELECT' ? 'change' : 'input';
            el.addEventListener(evt, () => {
                draft[key] = el.value;
                if (key === 'alignmentId' || key === 'deityId' || key === 'gold') {
                    applyDraftCoreToXml();
                } else {
                    updateCharacterMetaInXml(workingDoc, {
                        name: draft.name.trim() || 'Neuer Charakter',
                        player: draft.player.trim(),
                        gender: draft.gender.trim()
                    });
                }
            });
        });

        container.querySelector('#creator-portrait-input')?.addEventListener('change', async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try {
                draft.portraitDataUrl = await normalizePortraitImageToPngDataUrl(file, 512);
                setPortraitBase64InXml(workingDoc, draft.portraitDataUrl, {
                    fileNameHint: draft.name.trim() || 'Neuer Charakter'
                });
                render();
            } catch (err) {
                window.alert(`Portrait konnte nicht verarbeitet werden: ${err.message}`);
            }
        });

        container.querySelector('[data-action="clear-portrait"]')?.addEventListener('click', () => {
            draft.portraitDataUrl = '';
            setPortraitBase64InXml(workingDoc, '');
            render();
        });

        // Schritt 2–4 Auswahlen
        container.querySelectorAll('[data-pick-race]').forEach((btn) => {
            btn.addEventListener('click', () => {
                draft.raceId = btn.dataset.pickRace;
                applyDraftCoreToXml();
                render();
            });
        });
        container.querySelectorAll('[data-pick-class]').forEach((btn) => {
            btn.addEventListener('click', () => {
                draft.classId = btn.dataset.pickClass;
                applyDraftCoreToXml();
                render();
            });
        });
        container.querySelectorAll('[data-pick-bg]').forEach((btn) => {
            btn.addEventListener('click', () => {
                draft.backgroundId = btn.dataset.pickBg;
                applyDraftCoreToXml();
                render();
            });
        });

        // Schritt 5 Attribute
        container.querySelectorAll('[data-ab-mode]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const nextMode = btn.dataset.abMode;
                draft.abilityMode = nextMode;
                if (nextMode === 'standard') {
                    ABILITY_KEYS.forEach((k, i) => {
                        draft.baseAbilities[k] = STANDARD_ARRAY[i];
                    });
                } else if (nextMode === 'pointbuy') {
                    ABILITY_KEYS.forEach((k) => {
                        draft.baseAbilities[k] = Math.max(8, Math.min(15, draft.baseAbilities[k] || 8));
                    });
                    if (calcPointBuySpent(draft.baseAbilities) > POINT_BUY_BUDGET) {
                        ABILITY_KEYS.forEach((k) => {
                            draft.baseAbilities[k] = 8;
                        });
                    }
                }
                applyDraftCoreToXml();
                render();
            });
        });

        container.querySelectorAll('[data-ab-standard]').forEach((sel) => {
            sel.addEventListener('change', () => {
                const key = sel.dataset.abStandard;
                const newVal = Number.parseInt(sel.value, 10);
                const oldVal = draft.baseAbilities[key];
                // Wert mit dem Attribut tauschen, das newVal bisher hielt (Standard Array bleibt immer gültig)
                const swapKey = ABILITY_KEYS.find((k) => k !== key && draft.baseAbilities[k] === newVal);
                if (swapKey) draft.baseAbilities[swapKey] = oldVal;
                draft.baseAbilities[key] = newVal;
                applyDraftCoreToXml();
                render();
            });
        });

        container.querySelectorAll('[data-ab-pb]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const key = btn.dataset.abKey;
                const delta = Number.parseInt(btn.dataset.abPb, 10);
                const nextVal = Math.max(8, Math.min(15, draft.baseAbilities[key] + delta));
                const nextScores = { ...draft.baseAbilities, [key]: nextVal };
                if (calcPointBuySpent(nextScores) <= POINT_BUY_BUDGET) {
                    draft.baseAbilities[key] = nextVal;
                    applyDraftCoreToXml();
                    render();
                }
            });
        });

        container.querySelectorAll('[data-ab-free]').forEach((inp) => {
            inp.addEventListener('change', () => {
                const key = inp.dataset.abFree;
                const val = Math.max(3, Math.min(20, Number.parseInt(inp.value, 10) || 10));
                draft.baseAbilities[key] = val;
                applyDraftCoreToXml();
                render();
            });
        });

        container.querySelector('[data-action="roll-4d6"]')?.addEventListener('click', () => {
            ABILITY_KEYS.forEach((k) => {
                draft.baseAbilities[k] = roll4d6DropLowest();
            });
            applyDraftCoreToXml();
            render();
        });

        // Schritt 6 Rekursive <select>-Slots
        bindSelectSlotEvents(container, ({ slotKey, value, isList, listText }) => {
            const curChar = parseDnd5eCharacter(workingDoc, 'new-character.dnd5e', catalog);
            const curSlots = collectActiveSelectSlots(workingDoc, catalog, curChar);
            const target = curSlots.find((s) => s.slotKey === slotKey);
            if (!target) return;
            applySelectionToXml(workingDoc, target, value, catalog, { listText, sync: true });
            render();
        });

        // Schritt 7 Ausrüstung
        container.querySelector('[data-action="add-pack"]')?.addEventListener('click', () => {
            const packId = container.querySelector('#creator-pack-select')?.value;
            const packDef = packId ? catalog.items.get(packId) : null;
            if (!packDef?.extractItems?.length) return;
            for (const sub of packDef.extractItems) {
                const subDef = catalog.items.get(sub.id) || catalog.elements.get(sub.id);
                addItemToXml(workingDoc, { id: sub.id, name: subDef?.name || sub.id, amount: sub.amount }, catalog);
            }
            synchronizeCharacterTreeAndDerivedXml(workingDoc, catalog);
            render();
        });

        container.querySelector('[data-action="open-item-picker"]')?.addEventListener('click', () => {
            openAddItemModal({
                catalog,
                onAddItem: (spec) => {
                    addItemToXml(workingDoc, spec, catalog);
                    synchronizeCharacterTreeAndDerivedXml(workingDoc, catalog);
                    render();
                }
            });
        });

        container.querySelectorAll('[data-toggle-eq]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const id = btn.dataset.toggleEq;
                const charVm = parseDnd5eCharacter(workingDoc, 'new-character.dnd5e', catalog);
                const item = charVm.equipment.flat.find((i) => i.identifier === id);
                if (!item) return;
                const nextEq = !item.equipped;
                let loc = item.location || '';
                if (nextEq && !loc && item.resolved) {
                    if (item.resolved.type === 'Armor' || item.resolved.slot === 'body') loc = 'Armor';
                    else if (item.resolved.slot === 'twohand') loc = 'Two-Handed';
                    else if (item.resolved.slot?.includes('secondary')) loc = 'Secondary Hand';
                    else if (item.resolved.type === 'Weapon') loc = 'Primary Hand';
                }
                updateItemStateInXml(workingDoc, id, { equipped: nextEq, location: nextEq ? loc : '' }, catalog);
                synchronizeCharacterTreeAndDerivedXml(workingDoc, catalog);
                render();
            });
        });

        container.querySelectorAll('[data-rm-item]').forEach((btn) => {
            btn.addEventListener('click', () => {
                removeItemFromXml(workingDoc, btn.dataset.rmItem, catalog);
                synchronizeCharacterTreeAndDerivedXml(workingDoc, catalog);
                render();
            });
        });
    }

    render();
}
