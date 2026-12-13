/**
 * DnD4Tyria Level-Up-Modal, Stufen-HP-Editor & Rekursiver Auswahl-Dialog
 *
 * Bietet:
 * 1. renderSelectSlotCardsHtml / bindSelectSlotEvents – wiederverwendbare UI für rekursive <select>-Slots
 *    (genutzt von Level-Up-Modal, Auswahl-Editor und Stufe-1-Erstellungsassistent).
 * 2. openLevelUpModal – geführter Stufenaufstieg (Stufe N -> N+1) mit HP-Stepper, 5e-Durchschnitt,
 *    Reroll-Helfer, Subklasse, ASI vs. Talent (inkl. <requirements>) und optionalem Zauber-Austausch.
 * 3. openLevelHpEditorModal – jederzeit editierbare Stufen-TP (rndhp auf ID_LEVEL_1) für alle erreichten Stufen.
 * 4. openSelectionsEditorModal – Nachbearbeiten/Ausfüllen offener oder bestehender <select>-Slots.
 */

import { escapeHtml } from '../characterRenderer.js';
import { formatMod, parseDnd5eCharacter } from '../characterParser.js';
import {
    getLevelHpRollsFromXml,
    setAllLevelHpRollsInXml
} from '../characterStorage.js';
import {
    applySelectionToXml,
    collectActiveSelectSlots,
    getCandidatesForSelect,
    synchronizeCharacterTreeAndDerivedXml
} from './selectionEngine.js';
import {
    applyLevelUpSlotChoice,
    createLevelUpSession,
    inspectLevelUpSession,
    rollHitDie,
    updateLevelUpHpRoll
} from './levelUpManager.js';

function createModalShell(title, extraClass = '') {
    const backdrop = document.createElement('div');
    backdrop.className = `char-modal-backdrop char-tool-modal-backdrop ${extraClass}`;
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.innerHTML = `
        <div class="char-modal char-modal-wide">
            <div class="char-modal-header">
                <h3 class="char-modal-title">${escapeHtml(title)}</h3>
                <button type="button" class="char-modal-close" aria-label="Schließen">✕</button>
            </div>
            <div class="char-modal-body"></div>
            <div class="char-modal-footer"></div>
        </div>
    `;
    document.body.appendChild(backdrop);

    const close = () => {
        document.removeEventListener('keydown', onKeyDown);
        backdrop.remove();
    };
    const onKeyDown = (e) => {
        if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKeyDown);
    backdrop.querySelector('.char-modal-close')?.addEventListener('click', close);
    backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) close();
    });

    return {
        backdrop,
        titleEl: backdrop.querySelector('.char-modal-title'),
        bodyEl: backdrop.querySelector('.char-modal-body'),
        footerEl: backdrop.querySelector('.char-modal-footer'),
        close
    };
}

/**
 * Erzeugt eine kompakte Vorschau für ein gewähltes Element (Beschreibung + gewährte Regeln).
 */
export function renderElementPreviewHtml(el) {
    if (!el) return '';
    const badges = [];
    if (el.prerequisite) {
        badges.push(`<span class="char-badge char-badge-slot">Voraussetzung: ${escapeHtml(el.prerequisite)}</span>`);
    }
    if (el.setters?.level !== undefined && el.type === 'Spell') {
        const lvl = el.setters.level === '0' ? 'Zaubertrick' : `${el.setters.level}. Grad`;
        badges.push(`<span class="char-badge char-badge-prepared">${escapeHtml(lvl)}${el.setters.school ? ' · ' + escapeHtml(el.setters.school) : ''}</span>`);
    }
    if (el.rules?.stats?.length) {
        const statSummary = el.rules.stats
            .filter((s) => !s.inline && s.name && s.value)
            .slice(0, 4)
            .map((s) => `${s.name} ${/^-/.test(s.value) ? '' : '+'}${s.value}`)
            .join(', ');
        if (statSummary) {
            badges.push(`<span class="char-badge char-badge-equipped">${escapeHtml(statSummary)}</span>`);
        }
    }

    const bodyHtml = el.descriptionHtml || (el.sheetText ? `<p>${escapeHtml(el.sheetText)}</p>` : '');
    if (!bodyHtml && badges.length === 0) return '';

    return `
        <details class="char-slot-preview">
            <summary>Details &amp; Regelwirkung anzeigen ${badges.join(' ')}</summary>
            <div class="char-slot-preview-body">${bodyHtml || '<p><em>Keine weitere Beschreibung hinterlegt.</em></p>'}</div>
        </details>
    `;
}

/**
 * Rendert eine Liste rekursiver <select>-Slots (inkl. Gruppierung, Kandidaten-Filterung,
 * Requirements-Begründung und Beschreibungs-Vorschau).
 * @param {Array<object>} slots
 * @param {object} catalog
 * @param {object} character
 * @param {{ showParent?: boolean }} [options]
 * @returns {string}
 */
export function renderSelectSlotCardsHtml(slots, catalog, character, { showParent = true } = {}) {
    if (!slots || slots.length === 0) {
        return '<p class="char-muted">Keine offenen Auswahl-Slots vorhanden.</p>';
    }

    // Bereits in dieser Slot-Liste belegte IDs sammeln (Duplikatschutz zwischen Geschwister-Slots)
    const selectedCounts = new Map();
    for (const s of slots) {
        if (s.registeredId && !s.isList) {
            selectedCounts.set(s.registeredId, (selectedCounts.get(s.registeredId) || 0) + 1);
        }
    }

    return slots
        .map((slot) => {
            const slotNumSuffix = slot.totalInGroup > 1 ? ` (${slot.slotIndex}/${slot.totalInGroup})` : '';
            const label = `${slot.selectRule.name || slot.selectRule.type}${slotNumSuffix}`;
            const statusClass = slot.registeredId
                ? 'is-filled'
                : slot.isOptional
                ? 'is-optional'
                : 'is-open';

            if (slot.isList) {
                const items = slot.selectRule.items || [];
                return `
                    <div class="char-select-card ${statusClass}" style="margin-left:${Math.min(slot.depth, 3) * 14}px;">
                        <div class="char-select-card-head">
                            <div>
                                <strong>${escapeHtml(label)}</strong>
                                ${showParent ? `<span class="char-select-parent">aus ${escapeHtml(slot.parentName)}</span>` : ''}
                            </div>
                            <span class="char-badge ${slot.registeredId ? 'char-badge-equipped' : 'char-badge-slot'}">
                                ${slot.registeredId ? 'Gewählt' : 'Optional'}
                            </span>
                        </div>
                        <select class="char-select-input" data-select-slot-key="${escapeHtml(slot.slotKey)}" data-is-list="true">
                            <option value="">– Nicht gewählt –</option>
                            ${items
                                .map(
                                    (it) => `
                                <option value="${escapeHtml(it.id)}" data-list-text="${escapeHtml(it.text)}" ${
                                        slot.registeredId === it.id ? 'selected' : ''
                                    }>
                                    ${escapeHtml(it.text.length > 110 ? it.text.slice(0, 107) + '…' : it.text)}
                                </option>
                            `
                                )
                                .join('')}
                        </select>
                    </div>
                `;
            }

            // Geschwister-Auswahlen außer der eigenen als extraSelectedIds übergeben
            const siblingIds = new Set();
            for (const other of slots) {
                if (other.slotKey !== slot.slotKey && other.registeredId && !other.isList) {
                    siblingIds.add(other.registeredId);
                }
            }

            const candidates = getCandidatesForSelect(slot.selectRule, catalog, character, {
                currentRegisteredId: slot.registeredId,
                spellcastingContext: slot.spellcastingContext,
                extraSelectedIds: siblingIds
            });

            const selectedEl = slot.registeredId ? catalog.elements.get(slot.registeredId) || null : null;

            const optionsHtml = candidates
                .map(({ element, eligible, reason }) => {
                    const isSelected = slot.registeredId === element.id;
                    const spellPrefix =
                        slot.selectRule.type === 'Spell'
                            ? `[${element.setters?.level === '0' ? 'Trick' : `Gr. ${element.setters?.level || '?'}`}] `
                            : '';
                    const suffix = !eligible && !isSelected && reason ? ` — (${reason})` : '';
                    return `
                        <option value="${escapeHtml(element.id)}" ${isSelected ? 'selected' : ''} ${
                        !eligible && !isSelected ? 'disabled' : ''
                    }>
                            ${escapeHtml(spellPrefix + element.name + suffix)}
                        </option>
                    `;
                })
                .join('');

            const eligibleCount = candidates.filter((c) => c.eligible || c.element.id === slot.registeredId).length;

            return `
                <div class="char-select-card ${statusClass}" style="margin-left:${Math.min(slot.depth, 3) * 14}px;">
                    <div class="char-select-card-head">
                        <div>
                            <strong>${escapeHtml(label)}</strong>
                            ${showParent ? `<span class="char-select-parent">aus ${escapeHtml(slot.parentName)}</span>` : ''}
                        </div>
                        <span class="char-badge ${
                            slot.registeredId
                                ? 'char-badge-equipped'
                                : slot.isOptional
                                ? 'char-badge-slot'
                                : 'char-badge-attunement-req'
                        }">
                            ${slot.registeredId ? '✓ Gewählt' : slot.isOptional ? 'Optional' : 'Auswahl erforderlich'}
                        </span>
                    </div>
                    ${
                        candidates.length === 0
                            ? `<p class="char-muted"><small>Keine passenden Elemente im Katalog gefunden (Filter: <code>${escapeHtml(
                                  slot.selectRule.supports || slot.selectRule.type
                              )}</code>).</small></p>`
                            : `
                        <select class="char-select-input" data-select-slot-key="${escapeHtml(slot.slotKey)}">
                            <option value="">– Bitte wählen (${eligibleCount} verfügbar) –</option>
                            ${optionsHtml}
                        </select>
                        ${selectedEl ? renderElementPreviewHtml(selectedEl) : ''}
                    `
                    }
                </div>
            `;
        })
        .join('');
}

/**
 * Bindet Change-Events für alle mit renderSelectSlotCardsHtml() gerenderten Selects.
 */
export function bindSelectSlotEvents(container, onSelectChange) {
    container.querySelectorAll('select[data-select-slot-key]').forEach((selectEl) => {
        selectEl.addEventListener('change', () => {
            const slotKey = selectEl.dataset.selectSlotKey;
            const value = selectEl.value;
            const isList = selectEl.dataset.isList === 'true';
            const selectedOption = selectEl.options[selectEl.selectedIndex];
            const listText = isList ? selectedOption?.dataset?.listText || '' : '';
            onSelectChange({ slotKey, value, isList, listText });
        });
    });
}

/**
 * Öffnet den geführten Level-Up-Dialog (Stufe N -> N+1).
 * @param {{
 *   entry: object,
 *   catalog: object,
 *   onCommit: (nextXmlDoc: XMLDocument, nextLevel: number) => void
 * }} params
 */
export function openLevelUpModal({ entry, catalog, onCommit }) {
    let session;
    try {
        session = createLevelUpSession(entry.xmlDoc, catalog);
    } catch (err) {
        window.alert(err.message);
        return;
    }

    const modal = createModalShell(
        `⬆️ Stufenaufstieg: ${session.beforeChar.meta.name} (Stufe ${session.previousLevel} → ${session.nextLevel})`,
        'char-levelup-modal'
    );

    let lastRollHint = '';
    let selectedSwapSlotKey = '';

    function render() {
        const state = inspectLevelUpSession(session, catalog);
        const charBefore = session.beforeChar;
        const charAfter = state.character;
        const conMod = charAfter.abilities.constitution.modifier;
        const hpBonusDelta = (charAfter.combat.hpBonus || 0) - (charBefore.combat.hpBonus || 0);
        const hpGain = Math.max(1, charAfter.combat.maxHp - charBefore.combat.maxHp);
        const profChanged = charAfter.combat.proficiencyBonus > charBefore.combat.proficiencyBonus;

        // Zauber-Austausch-Option (falls Klasse/Archetyp allowReplace="true" unterstützt)
        let spellSwapHtml = '';
        if (state.replaceableSpellSlots.length > 0) {
            const swapSlot = state.replaceableSpellSlots.find((s) => s.slotKey === selectedSwapSlotKey) || null;
            const swapCandidates = swapSlot
                ? getCandidatesForSelect(
                      { ...swapSlot.selectRule, level: session.nextLevel },
                      catalog,
                      charAfter,
                      {
                          currentRegisteredId: swapSlot.registeredId,
                          spellcastingContext: swapSlot.spellcastingContext
                      }
                  )
                : [];

            spellSwapHtml = `
                <section class="char-lu-section">
                    <h4>🔄 Optionaler Zauber-Austausch (Stufenaufstieg)</h4>
                    <p class="char-muted"><small>Du kannst optional einen deiner bisherigen Zauber durch einen neuen Zauber eines freigeschalteten Grades ersetzen.</small></p>
                    <div class="char-lu-swap-grid">
                        <label class="char-field">
                            <span>Bisherigen Zauber wählen:</span>
                            <select class="char-select-input" data-action="swap-slot-select">
                                <option value="">– Keinen Zauber austauschen –</option>
                                ${state.replaceableSpellSlots
                                    .map((sl) => {
                                        const sp = catalog.spells.get(sl.registeredId);
                                        const spLbl = sp
                                            ? `[Gr. ${sp.setters?.level || '?'}] ${sp.name}`
                                            : sl.registeredId;
                                        return `<option value="${escapeHtml(sl.slotKey)}" ${
                                            sl.slotKey === selectedSwapSlotKey ? 'selected' : ''
                                        }>${escapeHtml(spLbl)}</option>`;
                                    })
                                    .join('')}
                            </select>
                        </label>
                        ${
                            swapSlot
                                ? `
                            <label class="char-field">
                                <span>Ersetzen durch:</span>
                                <select class="char-select-input" data-action="swap-target-select">
                                    ${swapCandidates
                                        .map(({ element, eligible }) => {
                                            const isCur = element.id === swapSlot.registeredId;
                                            return `<option value="${escapeHtml(element.id)}" ${isCur ? 'selected' : ''} ${
                                                !eligible && !isCur ? 'disabled' : ''
                                            }>[${escapeHtml(
                                                element.setters?.level === '0' ? 'Trick' : `Gr. ${element.setters?.level || '?'}`
                                            )}] ${escapeHtml(element.name)}</option>`;
                                        })
                                        .join('')}
                                </select>
                            </label>
                        `
                                : ''
                        }
                    </div>
                </section>
            `;
        }

        modal.bodyEl.innerHTML = `
            <div class="char-lu-summary-strip">
                <div><strong>Klasse:</strong> ${escapeHtml(charAfter.meta.classDisplay)}</div>
                <div><strong>Stufe:</strong> ${session.previousLevel} → <strong>${session.nextLevel}</strong></div>
                <div><strong>Übungsbonus:</strong> +${charBefore.combat.proficiencyBonus}${
            profChanged ? ` → <strong>+${charAfter.combat.proficiencyBonus}</strong>` : ''
        }</div>
                <div><strong>Max. TP:</strong> ${charBefore.combat.maxHp} → <strong>${charAfter.combat.maxHp}</strong></div>
            </div>

            <section class="char-lu-section">
                <h4>❤️ Trefferpunkte für Stufe ${session.nextLevel} (1W${session.hdSides} + KON ${formatMod(conMod)})</h4>
                <div class="char-hp-stepper-row">
                    <div class="char-stepper">
                        <button type="button" class="char-touch-btn" data-hp-step="-1" ${
                            session.hpRoll <= 1 ? 'disabled' : ''
                        } aria-label="1 verringern">−</button>
                        <input type="number" class="char-stepper-input" data-action="lu-hp-input"
                               min="1" max="${session.hdSides}" value="${session.hpRoll}" aria-label="Trefferwürfel-Ergebnis" />
                        <button type="button" class="char-touch-btn" data-hp-step="1" ${
                            session.hpRoll >= session.hdSides ? 'disabled' : ''
                        } aria-label="1 erhöhen">+</button>
                    </div>
                    <button type="button" class="char-btn char-btn-light" data-action="lu-hp-avg">
                        📊 5e-Durchschnitt (${session.avgRoll})
                    </button>
                    <button type="button" class="char-btn char-btn-light" data-action="lu-hp-roll">
                        🎲 1W${session.hdSides} würfeln
                    </button>
                    <button type="button" class="char-btn char-btn-light" data-action="lu-hp-reroll-avg"
                            title="Würfelt 1W${session.hdSides} und wiederholt Ergebnisse unter dem 5e-Durchschnitt (${session.avgRoll})">
                        🎲 Würfeln (min. ${session.avgRoll})
                    </button>
                </div>
                <p class="char-muted" style="margin:0.45rem 0 0;">
                    Zuwachs auf Stufe ${session.nextLevel}: <strong>+${hpGain} TP</strong>
                    (Würfel ${session.hpRoll} ${formatMod(conMod)} KON${
            hpBonusDelta !== 0
                ? ` ${hpBonusDelta > 0 ? '+' : ''}${hpBonusDelta} Bonus`
                : ''
        })${lastRollHint ? ` · <em>${escapeHtml(lastRollHint)}</em>` : ''}
                </p>
            </section>

            ${
                state.newFeatures.length > 0
                    ? `
                <section class="char-lu-section">
                    <h4>✨ Neue Merkmale auf Stufe ${session.nextLevel} (${state.newFeatures.length})</h4>
                    ${state.newFeatures
                        .map(
                            (f) => `
                        <details class="char-feature-details">
                            <summary>${escapeHtml(f.name)} <small>(${escapeHtml(f.resolved?.typeLabel || f.type)})</small></summary>
                            <div>${f.resolved?.descriptionHtml || (f.resolvedSheetText ? `<p>${escapeHtml(f.resolvedSheetText)}</p>` : '<p><em>Keine Beschreibung.</em></p>')}</div>
                        </details>
                    `
                        )
                        .join('')}
                </section>
            `
                    : ''
            }

            <section class="char-lu-section">
                <h4>🎯 Entscheidungen &amp; Auswahlen (${state.levelUpSlots.length})</h4>
                ${
                    state.levelUpSlots.length === 0
                        ? '<p class="char-muted">Auf dieser Stufe sind keine zusätzlichen Auswahl-Slots erforderlich.</p>'
                        : renderSelectSlotCardsHtml(state.levelUpSlots, catalog, charAfter)
                }
            </section>

            ${spellSwapHtml}
        `;

        const openCount = state.openRequiredSlots.length;
        modal.footerEl.innerHTML = `
            <span class="char-modal-footer-hint">
                ${
                    openCount > 0
                        ? `⚠️ Noch ${openCount} offene Pflichtauswahl${openCount > 1 ? 'en' : ''}`
                        : '✓ Alle Pflichtauswahlen vollständig'
                }
            </span>
            <div class="char-modal-footer-actions">
                <button type="button" class="char-btn char-btn-light" data-action="lu-cancel">Abbrechen</button>
                <button type="button" class="char-btn char-btn-primary" data-action="lu-commit">
                    ✓ Aufstieg auf Stufe ${session.nextLevel} übernehmen
                </button>
            </div>
        `;

        bindEvents(state);
    }

    function bindEvents(state) {
        modal.bodyEl.querySelectorAll('[data-hp-step]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const delta = Number.parseInt(btn.dataset.hpStep, 10);
                lastRollHint = '';
                updateLevelUpHpRoll(session, session.hpRoll + delta, catalog);
                render();
            });
        });

        modal.bodyEl.querySelector('[data-action="lu-hp-input"]')?.addEventListener('change', (e) => {
            lastRollHint = '';
            updateLevelUpHpRoll(session, e.target.value, catalog);
            render();
        });

        modal.bodyEl.querySelector('[data-action="lu-hp-avg"]')?.addEventListener('click', () => {
            lastRollHint = `5e-Durchschnitt (${session.avgRoll}) übernommen`;
            updateLevelUpHpRoll(session, session.avgRoll, catalog);
            render();
        });

        modal.bodyEl.querySelector('[data-action="lu-hp-roll"]')?.addEventListener('click', () => {
            const res = rollHitDie(session.hdSides, { rerollBelowAvg: false });
            lastRollHint = `1W${session.hdSides} gewürfelt: ${res.value}`;
            updateLevelUpHpRoll(session, res.value, catalog);
            render();
        });

        modal.bodyEl.querySelector('[data-action="lu-hp-reroll-avg"]')?.addEventListener('click', () => {
            const res = rollHitDie(session.hdSides, { rerollBelowAvg: true });
            lastRollHint =
                res.rerolledFrom !== null
                    ? `Erster Wurf ${res.rerolledFrom} (< ${res.avg}) neu gewürfelt → ${res.value}`
                    : `1W${session.hdSides} gewürfelt: ${res.value}`;
            updateLevelUpHpRoll(session, res.value, catalog);
            render();
        });

        bindSelectSlotEvents(modal.bodyEl, ({ slotKey, value }) => {
            applyLevelUpSlotChoice(session, slotKey, value, catalog);
            render();
        });

        modal.bodyEl.querySelector('[data-action="swap-slot-select"]')?.addEventListener('change', (e) => {
            selectedSwapSlotKey = e.target.value;
            render();
        });

        modal.bodyEl.querySelector('[data-action="swap-target-select"]')?.addEventListener('change', (e) => {
            if (!selectedSwapSlotKey || !e.target.value) return;
            applyLevelUpSlotChoice(session, selectedSwapSlotKey, e.target.value, catalog);
            render();
        });

        modal.footerEl.querySelector('[data-action="lu-cancel"]')?.addEventListener('click', modal.close);
        modal.footerEl.querySelector('[data-action="lu-commit"]')?.addEventListener('click', () => {
            if (
                state.openRequiredSlots.length > 0 &&
                !window.confirm(
                    `Es sind noch ${state.openRequiredSlots.length} Pflichtauswahl(en) offen. Möchtest du den Stufenaufstieg trotzdem übernehmen? (Du kannst offene Slots später jederzeit nachpflegen.)`
                )
            ) {
                return;
            }
            synchronizeCharacterTreeAndDerivedXml(session.workingDoc, catalog);
            onCommit(session.workingDoc, session.nextLevel);
            modal.close();
        });
    }

    render();
}

/**
 * Öffnet den jederzeit nutzbaren Editor für alle erreichten Stufen-Trefferpunkte (rndhp auf ID_LEVEL_1).
 * @param {{
 *   entry: object,
 *   onApply: (rolls: number[], hdSides: number) => void
 * }} params
 */
export function openLevelHpEditorModal({ entry, onApply }) {
    const c = entry.character;
    const currentLevel = c.meta.level || 1;
    const hdSides = c.combat.hdSides || 8;
    const avg = Math.floor(hdSides / 2) + 1;
    const conMod = c.abilities.constitution.modifier;
    const hpBonus = c.combat.hpBonus || 0;

    const workingRolls = getLevelHpRollsFromXml(entry.xmlDoc, hdSides);

    const modal = createModalShell(
        `❤️ Stufen-Trefferpunkte bearbeiten (${c.meta.name} · 1W${hdSides})`,
        'char-hp-editor-modal'
    );

    function render() {
        const hitDiceSum = workingRolls.slice(0, currentLevel).reduce((a, b) => a + b, 0);
        const totalHp = Math.max(1, hitDiceSum + conMod * currentLevel + hpBonus);

        const rowsHtml = Array.from({ length: currentLevel }, (_, idx) => {
            const lvl = idx + 1;
            const val = lvl === 1 ? hdSides : workingRolls[idx];
            const lvlTotal = Math.max(1, val + conMod);
            if (lvl === 1) {
                return `
                    <div class="char-hp-lvl-row is-locked">
                        <div class="char-hp-lvl-label"><strong>Stufe 1</strong> <small>(Maximum)</small></div>
                        <div class="char-hp-lvl-controls">
                            <span class="char-hp-fixed-val">${hdSides}</span>
                            <span class="char-muted">(${hdSides} ${formatMod(conMod)} KON = <strong>${lvlTotal} TP</strong>)</span>
                        </div>
                    </div>
                `;
            }
            return `
                <div class="char-hp-lvl-row">
                    <div class="char-hp-lvl-label"><strong>Stufe ${lvl}</strong></div>
                    <div class="char-hp-lvl-controls">
                        <div class="char-stepper">
                            <button type="button" class="char-touch-btn" data-lvl-step="-1" data-lvl-idx="${idx}" ${
                val <= 1 ? 'disabled' : ''
            }>−</button>
                            <input type="number" class="char-stepper-input" data-lvl-input="${idx}"
                                   min="1" max="${hdSides}" value="${val}" aria-label="Stufe ${lvl} Trefferwürfel" />
                            <button type="button" class="char-touch-btn" data-lvl-step="1" data-lvl-idx="${idx}" ${
                val >= hdSides ? 'disabled' : ''
            }>+</button>
                        </div>
                        <button type="button" class="char-btn char-btn-light char-btn-sm" data-lvl-avg="${idx}" title="Auf 5e-Durchschnitt (${avg}) setzen">
                            Ø ${avg}
                        </button>
                        <button type="button" class="char-btn char-btn-light char-btn-sm" data-lvl-roll="${idx}" title="1W${hdSides} neu würfeln">
                            🎲
                        </button>
                        <span class="char-hp-lvl-sum">= ${lvlTotal} TP</span>
                    </div>
                </div>
            `;
        }).join('');

        modal.bodyEl.innerHTML = `
            <div class="char-lu-summary-strip">
                <div><strong>Trefferwürfel-Summe (St. 1–${currentLevel}):</strong> ${hitDiceSum}</div>
                <div><strong>KON-Anteil:</strong> ${currentLevel} × ${formatMod(conMod)} = ${formatMod(conMod * currentLevel)}</div>
                ${hpBonus !== 0 ? `<div><strong>Bonus-TP:</strong> ${formatMod(hpBonus)}</div>` : ''}
                <div><strong>Gesamt-TP:</strong> <strong style="font-size:1.15rem;">${totalHp}</strong></div>
            </div>
            <div class="char-hp-editor-toolbar">
                <button type="button" class="char-btn char-btn-light" data-action="all-avg">
                    📊 Alle Stufen (2–${currentLevel}) auf 5e-Durchschnitt (${avg}) setzen
                </button>
            </div>
            <div class="char-hp-lvl-list">
                ${rowsHtml}
            </div>
            <p class="char-muted" style="margin-top:0.75rem;"><small>Änderungen werden direkt im <code>rndhp</code>-Attribut von <code>ID_LEVEL_1</code> gespeichert und bleiben 100 % Aurora-kompatibel.</small></p>
        `;

        modal.footerEl.innerHTML = `
            <span class="char-modal-footer-hint">Neue Maximal-TP: <strong>${totalHp}</strong></span>
            <div class="char-modal-footer-actions">
                <button type="button" class="char-btn char-btn-light" data-action="hp-cancel">Abbrechen</button>
                <button type="button" class="char-btn char-btn-primary" data-action="hp-save">✓ Trefferpunkte speichern</button>
            </div>
        `;

        modal.bodyEl.querySelectorAll('[data-lvl-step]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const idx = Number.parseInt(btn.dataset.lvlIdx, 10);
                const delta = Number.parseInt(btn.dataset.lvlStep, 10);
                workingRolls[idx] = Math.max(1, Math.min(hdSides, workingRolls[idx] + delta));
                render();
            });
        });

        modal.bodyEl.querySelectorAll('[data-lvl-input]').forEach((inp) => {
            inp.addEventListener('change', () => {
                const idx = Number.parseInt(inp.dataset.lvlInput, 10);
                const v = Number.parseInt(inp.value, 10);
                workingRolls[idx] = Number.isNaN(v) ? avg : Math.max(1, Math.min(hdSides, v));
                render();
            });
        });

        modal.bodyEl.querySelectorAll('[data-lvl-avg]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const idx = Number.parseInt(btn.dataset.lvlAvg, 10);
                workingRolls[idx] = avg;
                render();
            });
        });

        modal.bodyEl.querySelectorAll('[data-lvl-roll]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const idx = Number.parseInt(btn.dataset.lvlRoll, 10);
                workingRolls[idx] = rollHitDie(hdSides).value;
                render();
            });
        });

        modal.bodyEl.querySelector('[data-action="all-avg"]')?.addEventListener('click', () => {
            for (let i = 1; i < currentLevel; i++) {
                workingRolls[i] = avg;
            }
            render();
        });

        modal.footerEl.querySelector('[data-action="hp-cancel"]')?.addEventListener('click', modal.close);
        modal.footerEl.querySelector('[data-action="hp-save"]')?.addEventListener('click', () => {
            onApply(workingRolls.slice(), hdSides);
            modal.close();
        });
    }

    render();
}

/**
 * Öffnet den Auswahl-Editor für bestehende oder noch offene <select>-Slots eines Charakters.
 */
export function openSelectionsEditorModal({ entry, catalog, onlyOpen = false, onApply }) {
    const workingDoc = entry.xmlDoc.cloneNode(true);
    let filterOnlyOpen = onlyOpen;

    const modal = createModalShell(
        `🎯 Charakter-Auswahlen bearbeiten (${entry.character.meta.name})`,
        'char-selections-modal'
    );

    function render() {
        const charVm = parseDnd5eCharacter(workingDoc, entry.fileName, catalog);
        const allSlots = collectActiveSelectSlots(workingDoc, catalog, charVm).filter((s) => !s.isList);
        const openSlots = allSlots.filter((s) => !s.isOptional && !s.registeredId);
        const visibleSlots = filterOnlyOpen ? openSlots : allSlots;

        modal.bodyEl.innerHTML = `
            <div class="char-inventory-toolbar" style="margin-bottom:0.85rem;">
                <div class="char-filter-pills">
                    <button type="button" class="char-filter-pill ${filterOnlyOpen ? 'active' : ''}" data-sel-filter="open">
                        Offene Pflicht-Slots (${openSlots.length})
                    </button>
                    <button type="button" class="char-filter-pill ${!filterOnlyOpen ? 'active' : ''}" data-sel-filter="all">
                        Alle aktiven Slots (${allSlots.length})
                    </button>
                </div>
            </div>
            ${renderSelectSlotCardsHtml(visibleSlots, catalog, charVm)}
        `;

        modal.footerEl.innerHTML = `
            <span class="char-modal-footer-hint">
                ${openSlots.length > 0 ? `Offene Pflicht-Slots: ${openSlots.length}` : '✓ Alle Pflicht-Slots belegt'}
            </span>
            <div class="char-modal-footer-actions">
                <button type="button" class="char-btn char-btn-light" data-action="sel-cancel">Abbrechen</button>
                <button type="button" class="char-btn char-btn-primary" data-action="sel-save">✓ Auswahlen übernehmen</button>
            </div>
        `;

        modal.bodyEl.querySelectorAll('[data-sel-filter]').forEach((btn) => {
            btn.addEventListener('click', () => {
                filterOnlyOpen = btn.dataset.selFilter === 'open';
                render();
            });
        });

        bindSelectSlotEvents(modal.bodyEl, ({ slotKey, value, isList, listText }) => {
            const curChar = parseDnd5eCharacter(workingDoc, entry.fileName, catalog);
            const curSlots = collectActiveSelectSlots(workingDoc, catalog, curChar);
            const target = curSlots.find((s) => s.slotKey === slotKey);
            if (!target) return;
            applySelectionToXml(workingDoc, target, value, catalog, { listText, sync: true });
            render();
        });

        modal.footerEl.querySelector('[data-action="sel-cancel"]')?.addEventListener('click', modal.close);
        modal.footerEl.querySelector('[data-action="sel-save"]')?.addEventListener('click', () => {
            synchronizeCharacterTreeAndDerivedXml(workingDoc, catalog);
            onApply(workingDoc);
            modal.close();
        });
    }

    render();
}
