/**
 * DnD4Tyria Kompendium-Picker & Charakter-Editoren
 *
 * - openAddSpellModal: Freies Hinzufügen von Zaubern aus d4t-spells.xml (Filter: Klasse, Grad, Suche)
 * - openAddItemModal: Gegenstand aus items_manifest.xml ODER Freitext-Gegenstand hinzufügen
 * - openEditItemModal: Ausrüsten/Slot, Einstimmen, Menge, Eigenname, Notizen & Entfernen
 * - openEditCharacterMetaModal: Stammdaten, Base64-Portrait, Erscheinung, Währung & Notizen
 * - openRuleInspectorModal: Regeltransparenz (Aufschlüsselung der berechneten Stats)
 */

import { escapeHtml } from '../characterRenderer.js';
import { ABILITY_KEYS, evaluateCompanionElement, formatMod } from '../characterParser.js';
import { normalizePortraitImageToPngDataUrl } from '../characterStorage.js';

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
        bodyEl: backdrop.querySelector('.char-modal-body'),
        footerEl: backdrop.querySelector('.char-modal-footer'),
        close
    };
}

const CLASS_SPELL_FILTER_OPTIONS = [
    ['all', 'Alle Zauber (Gesamtkatalog)'],
    ['Cleric', 'Kleriker (Cleric)'],
    ['Druid', 'Druide (Druid)'],
    ['Paladin', 'Wächter (Paladin)'],
    ['Ranger', 'Waldläufer (Ranger)'],
    ['Sorcerer', 'Auserwählter (Sorcerer)'],
    ['Wizard', 'Zaubergelehrter (Wizard)'],
    ['Bard', 'Barde (Bard)'],
    ['Warlock', 'Hexenmeister (Warlock)']
];

function detectDefaultClassSpellTag(character) {
    const cls = (character?.meta?.classDisplay || '').toLowerCase();
    if (cls.includes('kleriker') || cls.includes('cleric')) return 'Cleric';
    if (cls.includes('druide') || cls.includes('druid')) return 'Druid';
    if (cls.includes('wächter') || cls.includes('paladin')) return 'Paladin';
    if (cls.includes('waldläufer') || cls.includes('ranger')) return 'Ranger';
    if (cls.includes('auserwählter') || cls.includes('zauberer') || cls.includes('sorcerer')) return 'Sorcerer';
    if (cls.includes('zaubergelehrter') || cls.includes('magier') || cls.includes('wizard')) return 'Wizard';
    if (cls.includes('schurke') || cls.includes('krieger')) return 'Wizard';
    return 'all';
}

/**
 * Öffnet den Dialog „+ Zauber aus Kompendium hinzufügen“ (ohne Item-Krücke).
 */
export function openAddSpellModal({ character, catalog, spellcastingIndex = 0, onAddSpell }) {
    const allSpells = Array.from(catalog?.spells?.values() || []).sort((a, b) => {
        const la = Number.parseInt(String(a.setters?.level ?? 0), 10) || 0;
        const lb = Number.parseInt(String(b.setters?.level ?? 0), 10) || 0;
        if (la !== lb) return la - lb;
        return (a.name || '').localeCompare(b.name || '', 'de');
    });

    const knownIds = new Set();
    for (const sc of character?.spellcasting || []) {
        for (const sp of sc.spells || []) {
            if (sp.id) knownIds.add(sp.id);
        }
    }

    let query = '';
    let classFilter = detectDefaultClassSpellTag(character);
    let levelFilter = 'all';
    let selectedSpellId = '';
    let targetScIdx = spellcastingIndex;

    const modal = createModalShell('✨ Zauber aus Kompendium hinzufügen', 'char-picker-modal');

    function getFilteredSpells() {
        const q = query.trim().toLowerCase();
        return allSpells.filter((sp) => {
            if (classFilter !== 'all') {
                const sups = (sp.supports || []).map((s) => s.toLowerCase());
                if (!sups.includes(classFilter.toLowerCase())) return false;
            }
            if (levelFilter !== 'all') {
                const lvl = String(sp.setters?.level ?? '0');
                if (lvl !== levelFilter) return false;
            }
            if (q) {
                const hay = `${sp.name} ${sp.setters?.school || ''} ${sp.plainDescription || ''}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }

    function render() {
        const filtered = getFilteredSpells();
        const previewSpell =
            (selectedSpellId && catalog.spells.get(selectedSpellId)) || filtered[0] || null;
        if (previewSpell && !selectedSpellId) selectedSpellId = previewSpell.id;

        const scBlocks = character?.spellcasting || [];

        modal.bodyEl.innerHTML = `
            <div class="char-picker-filters">
                <input type="search" class="char-search-input" data-action="spell-search"
                       placeholder="Zauber suchen (Name, Schule, Text)..." value="${escapeHtml(query)}" />
                <select class="char-select-input char-select-compact" data-action="spell-class-filter" aria-label="Klassenfilter">
                    ${CLASS_SPELL_FILTER_OPTIONS.map(
                        ([val, lbl]) =>
                            `<option value="${escapeHtml(val)}" ${classFilter === val ? 'selected' : ''}>${escapeHtml(lbl)}</option>`
                    ).join('')}
                </select>
                <select class="char-select-input char-select-compact" data-action="spell-level-filter" aria-label="Gradfilter">
                    <option value="all" ${levelFilter === 'all' ? 'selected' : ''}>Alle Grade</option>
                    <option value="0" ${levelFilter === '0' ? 'selected' : ''}>Zaubertricks (0)</option>
                    ${[1, 2, 3, 4, 5, 6, 7, 8, 9]
                        .map(
                            (l) =>
                                `<option value="${l}" ${levelFilter === String(l) ? 'selected' : ''}>${l}. Grad</option>`
                        )
                        .join('')}
                </select>
                ${
                    scBlocks.length > 1
                        ? `<select class="char-select-input char-select-compact" data-action="spell-target-sc" aria-label="Ziel-Zauberblock">
                            ${scBlocks
                                .map(
                                    (b, i) =>
                                        `<option value="${i}" ${targetScIdx === i ? 'selected' : ''}>Ziel: ${escapeHtml(b.name)}</option>`
                                )
                                .join('')}
                           </select>`
                        : ''
                }
            </div>

            <div class="char-picker-split">
                <div class="char-picker-list">
                    ${
                        filtered.length === 0
                            ? '<p class="char-muted" style="padding:0.75rem;">Keine passenden Zauber gefunden.</p>'
                            : filtered
                                  .slice(0, 160)
                                  .map((sp) => {
                                      const lvl = sp.setters?.level ?? '0';
                                      const lvlTag = lvl === '0' ? 'Trick' : `Gr. ${lvl}`;
                                      const isKnown = knownIds.has(sp.id);
                                      const isActive = previewSpell?.id === sp.id;
                                      return `
                                        <div class="char-picker-row ${isActive ? 'active' : ''}" data-pick-spell="${escapeHtml(sp.id)}">
                                            <div class="char-picker-row-main">
                                                <strong>${escapeHtml(sp.name)}</strong>
                                                <small>${escapeHtml(lvlTag)}${sp.setters?.school ? ` · ${escapeHtml(sp.setters.school)}` : ''}${sp.setters?.isRitual === 'true' ? ' · Ritual' : ''}</small>
                                            </div>
                                            <div class="char-picker-row-actions">
                                                ${
                                                    isKnown
                                                        ? '<span class="char-badge char-badge-equipped">Vorhanden</span>'
                                                        : `<button type="button" class="char-btn char-btn-primary char-btn-sm" data-add-spell-id="${escapeHtml(sp.id)}">+ Hinzufügen</button>`
                                                }
                                            </div>
                                        </div>
                                      `;
                                  })
                                  .join('')
                    }
                    ${filtered.length > 160 ? `<p class="char-muted" style="padding:0.5rem;"><small>Zeige erste 160 von ${filtered.length} Zaubern – bitte Suche verfeinern.</small></p>` : ''}
                </div>
                <div class="char-picker-preview">
                    ${
                        previewSpell
                            ? `
                        <h4>${escapeHtml(previewSpell.name)}</h4>
                        <p class="char-muted"><small>
                            ${previewSpell.setters?.level === '0' ? 'Zaubertrick' : `${previewSpell.setters?.level || '?'}. Grad`}
                            ${previewSpell.setters?.school ? ` · ${escapeHtml(previewSpell.setters.school)}` : ''}
                            ${previewSpell.setters?.time ? ` · ${escapeHtml(previewSpell.setters.time)}` : ''}
                            ${previewSpell.setters?.range ? ` · ${escapeHtml(previewSpell.setters.range)}` : ''}
                        </small></p>
                        <div class="char-detail-description">${previewSpell.descriptionHtml || '<p>Keine Beschreibung.</p>'}</div>
                        ${
                            previewSpell.supports?.length
                                ? `<p><small><strong>Klassen:</strong> ${escapeHtml(previewSpell.supports.join(', '))}</small></p>`
                                : ''
                        }
                        <div style="margin-top:0.85rem;">
                            ${
                                knownIds.has(previewSpell.id)
                                    ? '<span class="char-badge char-badge-equipped">Bereits im Zauberbuch</span>'
                                    : `<button type="button" class="char-btn char-btn-primary" data-add-spell-id="${escapeHtml(previewSpell.id)}">+ Ins Zauberbuch aufnehmen</button>`
                            }
                        </div>
                    `
                            : '<p class="char-muted">Zauber links auswählen für Vorschau.</p>'
                    }
                </div>
            </div>
        `;

        modal.footerEl.innerHTML = `
            <span class="char-modal-footer-hint">${filtered.length} Zauber im Filter</span>
            <div class="char-modal-footer-actions">
                <button type="button" class="char-btn char-btn-light" data-action="close-picker">Fertig</button>
            </div>
        `;

        const searchInput = modal.bodyEl.querySelector('[data-action="spell-search"]');
        searchInput?.addEventListener('input', (e) => {
            const pos = e.target.selectionStart;
            query = e.target.value;
            render();
            const el = modal.bodyEl.querySelector('[data-action="spell-search"]');
            if (el) {
                el.focus();
                if (typeof pos === 'number') el.setSelectionRange(pos, pos);
            }
        });

        modal.bodyEl.querySelector('[data-action="spell-class-filter"]')?.addEventListener('change', (e) => {
            classFilter = e.target.value;
            render();
        });
        modal.bodyEl.querySelector('[data-action="spell-level-filter"]')?.addEventListener('change', (e) => {
            levelFilter = e.target.value;
            render();
        });
        modal.bodyEl.querySelector('[data-action="spell-target-sc"]')?.addEventListener('change', (e) => {
            targetScIdx = Number.parseInt(e.target.value, 10) || 0;
        });

        modal.bodyEl.querySelectorAll('[data-pick-spell]').forEach((row) => {
            row.addEventListener('click', (e) => {
                if (e.target.closest('[data-add-spell-id]')) return;
                selectedSpellId = row.dataset.pickSpell;
                render();
            });
        });

        modal.bodyEl.querySelectorAll('[data-add-spell-id]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const id = btn.dataset.addSpellId;
                const sp = catalog.spells.get(id);
                if (!sp) return;
                onAddSpell(sp, targetScIdx);
                knownIds.add(id);
                render();
            });
        });

        modal.footerEl.querySelector('[data-action="close-picker"]')?.addEventListener('click', modal.close);
    }

    render();
}

/**
 * Öffnet den Dialog „+ Gegenstand hinzufügen“ (Kompendium-Katalog ODER Freitext-Item).
 */
export function openAddItemModal({ catalog, onAddItem }) {
    const allItems = Array.from(catalog?.items?.values() || []).sort((a, b) =>
        (a.name || '').localeCompare(b.name || '', 'de')
    );

    let mode = 'compendium'; // 'compendium' | 'custom'
    let query = '';
    let typeFilter = 'all';
    let selectedItemId = '';
    let amount = 1;
    let equipImmediately = true;

    const modal = createModalShell('🎒 Gegenstand hinzufügen', 'char-picker-modal');

    function getFilteredItems() {
        const q = query.trim().toLowerCase();
        return allItems.filter((it) => {
            if (typeFilter !== 'all' && it.type !== typeFilter) return false;
            if (q) {
                const hay = `${it.name} ${it.category || ''} ${it.plainDescription || ''}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }

    function guessLocation(itemDef) {
        if (!itemDef) return '';
        if (itemDef.type === 'Armor' || itemDef.slot === 'body') return 'Armor';
        if (itemDef.slot === 'twohand') return 'Two-Handed';
        if (itemDef.slot?.includes('secondary')) return 'Secondary Hand';
        if (itemDef.type === 'Weapon' || itemDef.slot === 'onehand') return 'Primary Hand';
        return '';
    }

    function render() {
        const tabsHtml = `
            <div class="char-filter-pills" style="margin-bottom:0.85rem;">
                <button type="button" class="char-filter-pill ${mode === 'compendium' ? 'active' : ''}" data-item-mode="compendium">
                    📚 Aus DnD4Tyria-Kompendium (${allItems.length})
                </button>
                <button type="button" class="char-filter-pill ${mode === 'custom' ? 'active' : ''}" data-item-mode="custom">
                    ✍️ Freitext-Gegenstand anlegen
                </button>
            </div>
        `;

        if (mode === 'custom') {
            modal.bodyEl.innerHTML = `
                ${tabsHtml}
                <form id="char-custom-item-form" class="char-form-grid">
                    <label class="char-field char-field-full">
                        <span>Name des Gegenstands *</span>
                        <input type="text" name="name" class="char-text-input" required placeholder="z. B. Brief des Grafen, Heilkräuter-Bündel..." />
                    </label>
                    <label class="char-field">
                        <span>Menge</span>
                        <input type="number" name="amount" class="char-text-input" min="1" value="1" />
                    </label>
                    <label class="char-field">
                        <span>Gewicht pro Stück (in lb, optional)</span>
                        <input type="number" name="weightLb" class="char-text-input" min="0" step="0.1" value="0" />
                    </label>
                    <label class="char-field char-field-full">
                        <span>Beschreibung / Notizen</span>
                        <textarea name="notes" class="char-textarea" rows="4" placeholder="Wirkung, Fundort, Besonderheiten..."></textarea>
                    </label>
                    <label class="char-checkbox-field char-field-full">
                        <input type="checkbox" name="equipped" />
                        <span>Direkt ausgerüstet markieren</span>
                    </label>
                </form>
            `;
            modal.footerEl.innerHTML = `
                <span class="char-modal-footer-hint">Wird als eigenes <code>&lt;item&gt;</code> mit UUID gespeichert</span>
                <div class="char-modal-footer-actions">
                    <button type="button" class="char-btn char-btn-light" data-action="close-item-modal">Abbrechen</button>
                    <button type="submit" form="char-custom-item-form" class="char-btn char-btn-primary">+ Gegenstand anlegen</button>
                </div>
            `;

            bindModeSwitch();
            modal.footerEl.querySelector('[data-action="close-item-modal"]')?.addEventListener('click', modal.close);
            modal.bodyEl.querySelector('#char-custom-item-form')?.addEventListener('submit', (e) => {
                e.preventDefault();
                const fd = new FormData(e.target);
                const name = String(fd.get('name') || '').trim();
                if (!name) return;
                onAddItem({
                    custom: true,
                    name,
                    amount: Math.max(1, Number.parseInt(String(fd.get('amount') || '1'), 10) || 1),
                    weightLb: Number.parseFloat(String(fd.get('weightLb') || '0')) || 0,
                    notes: String(fd.get('notes') || '').trim(),
                    equipped: fd.get('equipped') === 'on'
                });
                modal.close();
            });
            return;
        }

        const filtered = getFilteredItems();
        const preview = (selectedItemId && catalog.items.get(selectedItemId)) || filtered[0] || null;
        if (preview && !selectedItemId) selectedItemId = preview.id;

        modal.bodyEl.innerHTML = `
            ${tabsHtml}
            <div class="char-picker-filters">
                <input type="search" class="char-search-input" data-action="item-search"
                       placeholder="Waffen, Rüstungen, Runen, Ausrüstung durchsuchen..." value="${escapeHtml(query)}" />
                <select class="char-select-input char-select-compact" data-action="item-type-filter">
                    <option value="all" ${typeFilter === 'all' ? 'selected' : ''}>Alle Typen</option>
                    <option value="Weapon" ${typeFilter === 'Weapon' ? 'selected' : ''}>Waffen</option>
                    <option value="Armor" ${typeFilter === 'Armor' ? 'selected' : ''}>Rüstungen</option>
                    <option value="Magic Item" ${typeFilter === 'Magic Item' ? 'selected' : ''}>Magische Gegenstände</option>
                    <option value="Item" ${typeFilter === 'Item' ? 'selected' : ''}>Ausrüstung &amp; Pakete</option>
                </select>
                <label class="char-inline-number">
                    <span>Menge:</span>
                    <input type="number" class="char-stepper-input" data-action="item-amount" min="1" value="${amount}" style="width:64px;" />
                </label>
                <label class="char-checkbox-field">
                    <input type="checkbox" data-action="item-equip-now" ${equipImmediately ? 'checked' : ''} />
                    <span>Waffen/Rüstungen sofort ausrüsten</span>
                </label>
            </div>

            <div class="char-picker-split">
                <div class="char-picker-list">
                    ${
                        filtered.length === 0
                            ? '<p class="char-muted" style="padding:0.75rem;">Keine Gegenstände gefunden.</p>'
                            : filtered
                                  .slice(0, 160)
                                  .map((it) => {
                                      const isActive = preview?.id === it.id;
                                      return `
                                        <div class="char-picker-row ${isActive ? 'active' : ''}" data-pick-item="${escapeHtml(it.id)}">
                                            <div class="char-picker-row-main">
                                                <strong>${escapeHtml(it.name)}</strong>
                                                <small>${escapeHtml([it.typeLabel, it.category, it.rarity?.label].filter(Boolean).join(' · '))}</small>
                                            </div>
                                            <div class="char-picker-row-actions">
                                                <button type="button" class="char-btn char-btn-primary char-btn-sm" data-add-item-id="${escapeHtml(it.id)}">+</button>
                                            </div>
                                        </div>
                                      `;
                                  })
                                  .join('')
                    }
                </div>
                <div class="char-picker-preview">
                    ${
                        preview
                            ? `
                        <h4>${escapeHtml(preview.name)}</h4>
                        <p class="char-muted"><small>${escapeHtml([preview.typeLabel, preview.category, preview.rarity?.label, preview.weightLb ? `${preview.weightLb} lb` : ''].filter(Boolean).join(' · '))}</small></p>
                        <div class="char-detail-description">${preview.descriptionHtml || '<p>Keine Beschreibung.</p>'}</div>
                        ${
                            preview.extractItems?.length
                                ? `<p><small><strong>Ausrüstungspaket enthält:</strong> ${preview.extractItems.length} Gegenstände (werden beim Hinzufügen automatisch entpackt!)</small></p>`
                                : ''
                        }
                        <div style="margin-top:0.85rem;">
                            <button type="button" class="char-btn char-btn-primary" data-add-item-id="${escapeHtml(preview.id)}">
                                + ${amount > 1 ? `${amount}× ` : ''}Ins Inventar aufnehmen
                            </button>
                        </div>
                    `
                            : '<p class="char-muted">Gegenstand links auswählen für Vorschau.</p>'
                    }
                </div>
            </div>
        `;

        modal.footerEl.innerHTML = `
            <span class="char-modal-footer-hint">${filtered.length} Treffer im Katalog</span>
            <div class="char-modal-footer-actions">
                <button type="button" class="char-btn char-btn-light" data-action="close-item-modal">Fertig</button>
            </div>
        `;

        bindModeSwitch();
        const searchEl = modal.bodyEl.querySelector('[data-action="item-search"]');
        searchEl?.addEventListener('input', (e) => {
            const pos = e.target.selectionStart;
            query = e.target.value;
            render();
            const el = modal.bodyEl.querySelector('[data-action="item-search"]');
            if (el) {
                el.focus();
                if (typeof pos === 'number') el.setSelectionRange(pos, pos);
            }
        });

        modal.bodyEl.querySelector('[data-action="item-type-filter"]')?.addEventListener('change', (e) => {
            typeFilter = e.target.value;
            render();
        });
        modal.bodyEl.querySelector('[data-action="item-amount"]')?.addEventListener('change', (e) => {
            amount = Math.max(1, Number.parseInt(e.target.value, 10) || 1);
            render();
        });
        modal.bodyEl.querySelector('[data-action="item-equip-now"]')?.addEventListener('change', (e) => {
            equipImmediately = e.target.checked;
        });

        modal.bodyEl.querySelectorAll('[data-pick-item]').forEach((row) => {
            row.addEventListener('click', (e) => {
                if (e.target.closest('[data-add-item-id]')) return;
                selectedItemId = row.dataset.pickItem;
                render();
            });
        });

        modal.bodyEl.querySelectorAll('[data-add-item-id]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const itDef = catalog.items.get(btn.dataset.addItemId);
                if (!itDef) return;
                if (itDef.extractItems?.length > 0) {
                    // Ausrüstungspaket sauber in seine Einzelgegenstände entpacken
                    for (const sub of itDef.extractItems) {
                        const subDef = catalog.items.get(sub.id) || catalog.elements.get(sub.id);
                        onAddItem({
                            id: sub.id,
                            name: subDef?.name || sub.id,
                            amount: sub.amount * amount,
                            equipped: false
                        });
                    }
                } else {
                    const guessedLoc = guessLocation(itDef);
                    const isEquippableGear =
                        Boolean(guessedLoc) ||
                        itDef.type === 'Weapon' ||
                        itDef.type === 'Armor' ||
                        Boolean(itDef.slot && itDef.slot !== 'none');
                    const shouldEquip = equipImmediately && isEquippableGear;
                    onAddItem({
                        id: itDef.id,
                        name: itDef.name,
                        amount,
                        equipped: shouldEquip,
                        location: shouldEquip ? guessedLoc : ''
                    });
                }
            });
        });

        modal.footerEl.querySelector('[data-action="close-item-modal"]')?.addEventListener('click', modal.close);
    }

    function bindModeSwitch() {
        modal.bodyEl.querySelectorAll('[data-item-mode]').forEach((btn) => {
            btn.addEventListener('click', () => {
                mode = btn.dataset.itemMode;
                render();
            });
        });
    }

    render();
}

/**
 * Öffnet den Bearbeitungs-Dialog für ein bestehendes Inventar-Item (inkl. Löschen).
 */
export function openEditItemModal({ item, onSave, onRemove }) {
    const modal = createModalShell(`🎒 Bearbeiten: ${item.displayName}`, 'char-edit-item-modal');
    const r = item.resolved;

    modal.bodyEl.innerHTML = `
        <form id="char-edit-item-form" class="char-form-grid">
            <label class="char-field char-field-full">
                <span>Anzeigename (leer = Katalogname „${escapeHtml(item.originalName || item.displayName)}“)</span>
                <input type="text" name="customName" class="char-text-input"
                       value="${escapeHtml(item.displayName !== item.originalName ? item.displayName : '')}" />
            </label>
            <label class="char-field">
                <span>Menge</span>
                <input type="number" name="amount" class="char-text-input" min="1" value="${item.amount}" />
            </label>
            <label class="char-field">
                <span>Ausrüstungs-Slot (Location)</span>
                <select name="location" class="char-select-input">
                    <option value="" ${!item.location ? 'selected' : ''}>Standard / Allgemein</option>
                    <option value="Armor" ${item.location === 'Armor' ? 'selected' : ''}>Rüstung (Armor)</option>
                    <option value="Primary Hand" ${item.location === 'Primary Hand' ? 'selected' : ''}>Haupthand (Primary Hand)</option>
                    <option value="Secondary Hand" ${item.location === 'Secondary Hand' ? 'selected' : ''}>Nebenhand / Schild (Secondary Hand)</option>
                    <option value="Two-Handed" ${item.location === 'Two-Handed' ? 'selected' : ''}>Zweihändig (Two-Handed)</option>
                </select>
            </label>
            <label class="char-checkbox-field">
                <input type="checkbox" name="equipped" ${item.equipped ? 'checked' : ''} />
                <span>Ausgerüstet (wirkt auf RK/Regeln)</span>
            </label>
            <label class="char-checkbox-field">
                <input type="checkbox" name="attuned" ${item.attuned ? 'checked' : ''} />
                <span>Eingestimmt (Attunement)${r?.attunement?.required ? ' – erforderlich' : ''}</span>
            </label>
            <label class="char-field char-field-full">
                <span>Notizen</span>
                <textarea name="notes" class="char-textarea" rows="3">${escapeHtml(item.notes || '')}</textarea>
            </label>
        </form>
        ${r?.descriptionHtml ? `<details class="char-slot-preview" style="margin-top:0.85rem;"><summary>Katalog-Beschreibung anzeigen</summary><div class="char-slot-preview-body">${r.descriptionHtml}</div></details>` : ''}
    `;

    modal.footerEl.innerHTML = `
        <button type="button" class="char-btn char-btn-danger" data-action="delete-item">🗑️ Aus Inventar entfernen</button>
        <div class="char-modal-footer-actions">
            <button type="button" class="char-btn char-btn-light" data-action="cancel-item">Abbrechen</button>
            <button type="submit" form="char-edit-item-form" class="char-btn char-btn-primary">✓ Speichern</button>
        </div>
    `;

    modal.footerEl.querySelector('[data-action="cancel-item"]')?.addEventListener('click', modal.close);
    modal.footerEl.querySelector('[data-action="delete-item"]')?.addEventListener('click', () => {
        if (!window.confirm(`Gegenstand „${item.displayName}“ wirklich aus dem Inventar entfernen?`)) return;
        onRemove(item.identifier);
        modal.close();
    });

    modal.bodyEl.querySelector('#char-edit-item-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        onSave(item.identifier, {
            customName: String(fd.get('customName') || '').trim(),
            amount: Math.max(1, Number.parseInt(String(fd.get('amount') || '1'), 10) || 1),
            equipped: fd.get('equipped') === 'on',
            attuned: fd.get('attuned') === 'on',
            location: String(fd.get('location') || '').trim(),
            notes: String(fd.get('notes') || '').trim()
        });
        modal.close();
    });
}

/**
 * Öffnet den Dialog zum Bearbeiten von Stammdaten, Portrait (Base64), Erscheinung, Währung & Notizen.
 */
export function openEditCharacterMetaModal({ character, onSave }) {
    const m = character.meta;
    const ap = character.appearance;
    const cur = character.equipment.currency;
    const p = character.personality;

    let pendingPortraitDataUrl = null;

    const modal = createModalShell(`✏️ Stammdaten, Portrait & Notizen – ${m.name}`, 'char-meta-modal');

    modal.bodyEl.innerHTML = `
        <form id="char-meta-form" class="char-form-grid">
            <label class="char-field">
                <span>Charaktername *</span>
                <input type="text" name="name" class="char-text-input" required value="${escapeHtml(m.name)}" />
            </label>
            <label class="char-field">
                <span>Spielername</span>
                <input type="text" name="player" class="char-text-input" value="${escapeHtml(m.player || '')}" />
            </label>
            <label class="char-field">
                <span>Geschlecht</span>
                <input type="text" name="gender" class="char-text-input" value="${escapeHtml(m.gender || '')}" />
            </label>
            <label class="char-field">
                <span>Erfahrungspunkte (EP)</span>
                <input type="number" name="experience" class="char-text-input" min="0" value="${escapeHtml(m.experience || '0')}" />
            </label>

            <div class="char-field char-field-full">
                <span>Portrait (wird als Base64 in <code>&lt;display-properties&gt;&lt;portrait&gt;</code> eingebettet)</span>
                <div class="char-portrait-upload-row">
                    <div class="char-portrait-mini" id="char-meta-portrait-preview">
                        ${m.portraitUrl ? `<img src="${escapeHtml(m.portraitUrl)}" alt="Portrait" />` : '<span>Kein Bild</span>'}
                    </div>
                    <input type="file" accept="image/*" id="char-meta-portrait-input" />
                    <button type="button" class="char-btn char-btn-light char-btn-sm" id="char-meta-portrait-clear">Entfernen</button>
                </div>
            </div>

            <div class="char-field char-field-full"><h4 style="margin:0.4rem 0 0;">💰 Währungsbeutel</h4></div>
            <label class="char-field"><span>Platin (PM)</span><input type="number" name="pp" class="char-text-input" min="0" value="${cur.pp}" /></label>
            <label class="char-field"><span>Gold (GM)</span><input type="number" name="gp" class="char-text-input" min="0" value="${cur.gp}" /></label>
            <label class="char-field"><span>Elektrum (EM)</span><input type="number" name="ep" class="char-text-input" min="0" value="${cur.ep}" /></label>
            <label class="char-field"><span>Silber (SM)</span><input type="number" name="sp" class="char-text-input" min="0" value="${cur.sp}" /></label>
            <label class="char-field"><span>Kupfer (KM)</span><input type="number" name="cp" class="char-text-input" min="0" value="${cur.cp}" /></label>

            <div class="char-field char-field-full"><h4 style="margin:0.4rem 0 0;">🪞 Erscheinung</h4></div>
            <label class="char-field"><span>Alter</span><input type="text" name="age" class="char-text-input" value="${escapeHtml(ap.age || '')}" /></label>
            <label class="char-field"><span>Größe</span><input type="text" name="height" class="char-text-input" value="${escapeHtml(ap.height || '')}" /></label>
            <label class="char-field"><span>Gewicht</span><input type="text" name="weight" class="char-text-input" value="${escapeHtml(ap.weight || '')}" /></label>
            <label class="char-field"><span>Augen</span><input type="text" name="eyes" class="char-text-input" value="${escapeHtml(ap.eyes || '')}" /></label>
            <label class="char-field"><span>Haut</span><input type="text" name="skin" class="char-text-input" value="${escapeHtml(ap.skin || '')}" /></label>
            <label class="char-field"><span>Haare</span><input type="text" name="hair" class="char-text-input" value="${escapeHtml(ap.hair || '')}" /></label>

            <div class="char-field char-field-full"><h4 style="margin:0.4rem 0 0;">📜 Hintergrundgeschichte &amp; Notizen</h4></div>
            <label class="char-field char-field-full">
                <span>Hintergrundgeschichte</span>
                <textarea name="backstory" class="char-textarea" rows="4">${escapeHtml(p.backstory || '')}</textarea>
            </label>
            <label class="char-field char-field-full">
                <span>Notizen</span>
                <textarea name="notes" class="char-textarea" rows="3">${escapeHtml(p.notes || '')}</textarea>
            </label>
        </form>
    `;

    modal.footerEl.innerHTML = `
        <span class="char-modal-footer-hint">Änderungen werden direkt im Charakter-XML gespeichert</span>
        <div class="char-modal-footer-actions">
            <button type="button" class="char-btn char-btn-light" data-action="cancel-meta">Abbrechen</button>
            <button type="submit" form="char-meta-form" class="char-btn char-btn-primary">✓ Änderungen übernehmen</button>
        </div>
    `;

    const fileInput = modal.bodyEl.querySelector('#char-meta-portrait-input');
    const previewBox = modal.bodyEl.querySelector('#char-meta-portrait-preview');
    fileInput?.addEventListener('change', async () => {
        const file = fileInput.files?.[0];
        if (!file) return;
        try {
            pendingPortraitDataUrl = await normalizePortraitImageToPngDataUrl(file, 512);
            if (previewBox) {
                previewBox.innerHTML = `<img src="${escapeHtml(pendingPortraitDataUrl)}" alt="Portrait Vorschau" />`;
            }
        } catch (err) {
            window.alert(`Portrait konnte nicht verarbeitet werden: ${err.message}`);
        }
    });

    modal.bodyEl.querySelector('#char-meta-portrait-clear')?.addEventListener('click', () => {
        pendingPortraitDataUrl = '';
        if (previewBox) previewBox.innerHTML = '<span>Kein Bild</span>';
        if (fileInput) fileInput.value = '';
    });

    modal.footerEl.querySelector('[data-action="cancel-meta"]')?.addEventListener('click', modal.close);
    modal.bodyEl.querySelector('#char-meta-form')?.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        onSave({
            meta: {
                name: String(fd.get('name') || '').trim(),
                player: String(fd.get('player') || '').trim(),
                gender: String(fd.get('gender') || '').trim(),
                experience: String(fd.get('experience') || '0').trim()
            },
            currency: {
                pp: Number.parseInt(String(fd.get('pp') || '0'), 10) || 0,
                gp: Number.parseInt(String(fd.get('gp') || '0'), 10) || 0,
                ep: Number.parseInt(String(fd.get('ep') || '0'), 10) || 0,
                sp: Number.parseInt(String(fd.get('sp') || '0'), 10) || 0,
                cp: Number.parseInt(String(fd.get('cp') || '0'), 10) || 0
            },
            appearance: {
                age: String(fd.get('age') || '').trim(),
                height: String(fd.get('height') || '').trim(),
                weight: String(fd.get('weight') || '').trim(),
                eyes: String(fd.get('eyes') || '').trim(),
                skin: String(fd.get('skin') || '').trim(),
                hair: String(fd.get('hair') || '').trim()
            },
            personality: {
                backstory: String(fd.get('backstory') || ''),
                notes: String(fd.get('notes') || '')
            },
            portraitDataUrl: pendingPortraitDataUrl
        });
        modal.close();
    });
}

/**
 * Öffnet den Regel-Inspektor zur transparenten Darstellung der Wert-Zusammensetzung.
 */
export function openRuleInspectorModal({ character }) {
    const modal = createModalShell(`🔍 Regel-Inspektor – ${character.meta.name}`, 'char-inspector-modal');
    const sources = character.statSources || {};
    const statEntries = Object.entries(sources)
        .filter(([, list]) => Array.isArray(list) && list.length > 0)
        .sort(([a], [b]) => a.localeCompare(b));

    modal.bodyEl.innerHTML = `
        <div class="char-detail-meta-grid" style="margin-bottom:1rem;">
            <div><strong>Rüstungsklasse (${character.combat.ac}):</strong><br>${escapeHtml(character.combat.acBreakdown)}</div>
            <div><strong>Max. TP (${character.combat.maxHp}):</strong><br>${escapeHtml(character.combat.hpSourceNote)}</div>
            <div><strong>Initiative (${formatMod(character.combat.initiative)}):</strong><br>${escapeHtml(character.combat.initiativeBreakdown)}</div>
            <div><strong>Bewegung (${escapeHtml(character.combat.speed)}):</strong><br>${escapeHtml(character.combat.speedBreakdown)}</div>
        </div>

        <h4>Attribute (Basis + XML-Modifikatoren)</h4>
        <table class="char-attack-table" style="margin-bottom:1rem;">
            <thead><tr><th>Attribut</th><th>Basis</th><th>Quellen</th><th>Gesamt (Mod)</th></tr></thead>
            <tbody>
                ${ABILITY_KEYS.map((k) => {
                    const ab = character.abilities[k];
                    const srcTxt = ab.sources.length
                        ? ab.sources.map((s) => `${s.label} (${s.value >= 0 ? '+' : ''}${s.value})`).join(', ')
                        : '–';
                    return `<tr>
                        <td><strong>${escapeHtml(ab.label)}</strong></td>
                        <td>${ab.base}</td>
                        <td>${escapeHtml(srcTxt)}</td>
                        <td><strong>${ab.total}</strong> (${formatMod(ab.modifier)})</td>
                    </tr>`;
                }).join('')}
            </tbody>
        </table>

        <h4>Aktive XML-Stat-Aggregationen (${statEntries.length})</h4>
        <div class="char-inspector-scroll">
            <table class="char-attack-table">
                <thead><tr><th>Stat-Name</th><th>Wert</th><th>Aktive Quellen (nach Stacking)</th></tr></thead>
                <tbody>
                    ${statEntries
                        .map(([name, list]) => {
                            const val = character.stats?.[name] ?? '';
                            const detail = list
                                .map((item) => `${item.label}: ${item.value}${item.bonus ? ` [${item.bonus}]` : ''}`)
                                .join(' · ');
                            return `<tr>
                                <td><code>${escapeHtml(name)}</code></td>
                                <td><strong>${escapeHtml(String(val))}</strong></td>
                                <td><small>${escapeHtml(detail)}</small></td>
                            </tr>`;
                        })
                        .join('')}
                </tbody>
            </table>
        </div>
    `;

    modal.footerEl.innerHTML = `
        <span class="char-modal-footer-hint">Aktive Element-IDs: ${(character.activeIds || []).length}</span>
        <div class="char-modal-footer-actions">
            <button type="button" class="char-btn char-btn-primary" data-action="close-insp">Schließen</button>
        </div>
    `;
    modal.footerEl.querySelector('[data-action="close-insp"]')?.addEventListener('click', modal.close);
}

/**
 * Öffnet den Auswahl-Dialog („+ Vertrauten wählen“) für Begleiter & Vertraute aus d4t-companions.xml.
 * - Standardmäßig werden alle Companion-Einträge mit <supports>Familiar</supports> angeboten.
 * - Besitzt der Charakter „Pakt der Kette“ (Pact of the Chain), werden zusätzlich die 4 speziellen
 *   Nebelrufer-Vertrauten (Schatten-Kobold, Fleischreißerin, Nebel-Wyrmling, Irrlicht) freigeschaltet.
 */
export function openCompanionPickerModal({ character, catalog, onSelectCompanion }) {
    const hasPactOfTheChain = Boolean(character?.capabilities?.hasPactOfTheChain);
    const allRawCompanions = Array.from(catalog?.companions?.values() || catalog?.byType?.get('Companion') || []);

    const evaluatedAll = allRawCompanions
        .map((def) =>
            evaluateCompanionElement(def, {
                elementsMap: catalog?.elements || new Map(),
                catalogSkills: catalog?.skills || []
            })
        )
        .filter(Boolean)
        .sort((a, b) => {
            if (a.isPactOfTheChain !== b.isPactOfTheChain) return a.isPactOfTheChain ? -1 : 1;
            return a.name.localeCompare(b.name, 'de');
        });

    const regularFamiliars = evaluatedAll.filter((c) => c.isFamiliar && !c.isPactOfTheChain);
    const pactFamiliars = evaluatedAll.filter((c) => c.isFamiliar && c.isPactOfTheChain);
    const availableFamiliars = hasPactOfTheChain ? [...pactFamiliars, ...regularFamiliars] : regularFamiliars;

    const modal = createModalShell(
        `🦉 Vertrauten / Begleiter wählen – ${character?.meta?.name || 'Charakter'}`,
        'char-companion-picker-modal'
    );

    let scope = 'familiar'; // 'familiar' | 'all'
    let query = '';
    let selectedId = character?.companion?.id || availableFamiliars[0]?.id || evaluatedAll[0]?.id || '';
    let customName = character?.companion?.customName || '';

    const getVisibleList = () => {
        const base = scope === 'familiar' ? availableFamiliars : evaluatedAll;
        const q = query.trim().toLowerCase();
        if (!q) return base;
        return base.filter((c) => {
            const hay = [
                c.name,
                c.creatureType,
                c.size,
                c.speeds.display,
                c.senses,
                c.plainDescription,
                ...c.traits.map((t) => `${t.name} ${t.plainDescription}`),
                ...c.actions.map((a) => `${a.name} ${a.plainDescription}`)
            ]
                .join(' ')
                .toLowerCase();
            return hay.includes(q);
        });
    };

    const renderPreviewHtml = (comp) => {
        if (!comp) {
            return '<p style="color:#666;"><em>Wähle links einen Vertrauten oder Begleiter aus, um seine Spielwerte anzuzeigen.</em></p>';
        }
        return `
            <div class="char-companion-preview">
                <div class="char-companion-preview-head">
                    <h4>${escapeHtml(comp.name)}</h4>
                    <div class="char-item-badges">
                        <span class="char-badge char-badge-slot">${escapeHtml(comp.size)} · ${escapeHtml(comp.creatureType)}</span>
                        <span class="char-badge">HG ${escapeHtml(comp.challenge)}</span>
                        ${comp.isPactOfTheChain ? '<span class="char-badge char-badge-attuned">Pakt der Kette</span>' : comp.isFamiliar ? '<span class="char-badge char-badge-equipped">Vertrauter</span>' : ''}
                    </div>
                </div>
                <div class="char-companion-mini-stats">
                    <span><strong>RK:</strong> ${escapeHtml(comp.acDisplay)}</span>
                    <span><strong>Max-TP:</strong> ${comp.maxHp}${comp.hpFormula ? ` (${escapeHtml(comp.hpFormula)})` : ''}</span>
                    <span><strong>Bewegung:</strong> ${escapeHtml(comp.speeds.display)}</span>
                    ${comp.senses ? `<span><strong>Sinne:</strong> ${escapeHtml(comp.senses)}</span>` : ''}
                    ${comp.skillsDisplay ? `<span><strong>Fertigkeiten:</strong> ${escapeHtml(comp.skillsDisplay)}</span>` : ''}
                    <span><strong>Sprachen:</strong> ${escapeHtml(comp.languages)}</span>
                </div>
                <div class="char-companion-abilities-mini">
                    ${ABILITY_KEYS.map((k) => {
                        const ab = comp.abilities[k];
                        return `<div class="char-comp-ab-chip"><span>${escapeHtml(ab.short)}</span><strong>${ab.score}</strong><small>${formatMod(ab.modifier)}</small></div>`;
                    }).join('')}
                </div>
                ${comp.descriptionHtml ? `<div class="char-companion-lore">${comp.descriptionHtml}</div>` : ''}
                ${
                    comp.traits.length > 0
                        ? `
                    <h5>Merkmale</h5>
                    <div class="char-companion-feature-list">
                        ${comp.traits
                            .map(
                                (t) => `
                            <div class="char-companion-feature-item">
                                <strong>${escapeHtml(t.name)}</strong>
                                <div>${t.descriptionHtml || `<p>${escapeHtml(t.plainDescription)}</p>`}</div>
                            </div>
                        `
                            )
                            .join('')}
                    </div>
                `
                        : ''
                }
                ${
                    comp.actions.length > 0
                        ? `
                    <h5>Aktionen</h5>
                    <div class="char-companion-feature-list">
                        ${comp.actions
                            .map(
                                (a) => `
                            <div class="char-companion-feature-item">
                                <strong>${escapeHtml(a.name)}</strong>
                                <div>${a.descriptionHtml || `<p>${escapeHtml(a.plainDescription)}</p>`}</div>
                            </div>
                        `
                            )
                            .join('')}
                    </div>
                `
                        : ''
                }
            </div>
        `;
    };

    const renderBody = () => {
        const list = getVisibleList();
        if (!list.some((c) => c.id === selectedId)) {
            selectedId = list[0]?.id || '';
        }
        const selectedComp = list.find((c) => c.id === selectedId) || evaluatedAll.find((c) => c.id === selectedId) || null;

        modal.bodyEl.innerHTML = `
            <div class="char-picker-toolbar" style="margin-bottom:0.65rem;">
                <input type="search" id="comp-picker-search" class="char-search-input"
                       placeholder="Vertrauten suchen (Name, Fliegen, Dunkelsicht, Telepathie…)"
                       value="${escapeHtml(query)}" />
                <div class="char-filter-pills">
                    <button type="button" class="char-filter-pill ${scope === 'familiar' ? 'active' : ''}" data-comp-scope="familiar">
                        Vertraute (${availableFamiliars.length})
                    </button>
                    <button type="button" class="char-filter-pill ${scope === 'all' ? 'active' : ''}" data-comp-scope="all">
                        Alle Begleiter (${evaluatedAll.length})
                    </button>
                </div>
            </div>

            <div class="char-companion-picker-notice ${hasPactOfTheChain ? 'is-unlocked' : ''}">
                ${
                    hasPactOfTheChain
                        ? '✨ <strong>Pakt der Kette aktiv:</strong> Die speziellen Nebelrufer-Vertrauten (Schatten-Kobold, Fleischreißerin, Nebel-Wyrmling, Irrlicht) sind freigeschaltet.'
                        : 'ℹ️ Standardmäßig sind alle regulären Vertrauten (<em>Vertrauten finden</em>) verfügbar. Mit dem Merkmal <strong>Pakt der Kette</strong> werden zusätzlich Schatten-Kobold, Fleischreißerin, Nebel-Wyrmling und Irrlicht freigeschaltet.'
                }
            </div>

            <div class="char-form-row" style="margin:0.65rem 0;">
                <label class="char-form-field" style="flex:1;">
                    <span>Optionaler Eigenname / Spitzname</span>
                    <input type="text" id="comp-picker-custom-name" class="char-input"
                           placeholder="z. B. Pip, Federkiel, Schattenfunken…"
                           value="${escapeHtml(customName)}" />
                </label>
            </div>

            <div class="char-companion-picker-split">
                <div class="char-companion-picker-list">
                    ${
                        list.length > 0
                            ? list
                                  .map(
                                      (c) => `
                                <button type="button" class="char-choice-card ${c.id === selectedId ? 'is-selected' : ''}"
                                        data-comp-pick-id="${escapeHtml(c.id)}">
                                    <div style="display:flex; justify-content:space-between; align-items:center; gap:0.4rem;">
                                        <strong>${escapeHtml(c.name)}</strong>
                                        ${c.isPactOfTheChain ? '<span class="char-badge char-badge-attuned">Pakt der Kette</span>' : ''}
                                    </div>
                                    <small>RK ${c.ac} · ${c.maxHp} TP · ${escapeHtml(c.speeds.display)}</small>
                                </button>
                            `
                                  )
                                  .join('')
                            : '<p style="padding:0.75rem; color:#666;">Keine passenden Begleiter gefunden.</p>'
                    }
                </div>
                <div class="char-choice-detail">
                    ${renderPreviewHtml(selectedComp)}
                </div>
            </div>
        `;

        modal.footerEl.innerHTML = `
            <span class="char-modal-footer-hint">${selectedComp ? `Ausgewählt: ${escapeHtml(selectedComp.name)}` : 'Bitte Begleiter wählen'}</span>
            <div class="char-modal-footer-actions">
                <button type="button" class="char-btn" data-action="cancel-comp">Abbrechen</button>
                <button type="button" class="char-btn char-btn-primary" data-action="confirm-comp" ${selectedComp ? '' : 'disabled'}>
                    ✓ Als Vertrauten wählen
                </button>
            </div>
        `;

        const searchEl = modal.bodyEl.querySelector('#comp-picker-search');
        searchEl?.addEventListener('input', (e) => {
            const pos = e.target.selectionStart;
            query = e.target.value;
            renderBody();
            const nextInput = modal.bodyEl.querySelector('#comp-picker-search');
            if (nextInput) {
                nextInput.focus();
                if (typeof pos === 'number') nextInput.setSelectionRange(pos, pos);
            }
        });

        modal.bodyEl.querySelector('#comp-picker-custom-name')?.addEventListener('input', (e) => {
            customName = e.target.value;
        });

        modal.bodyEl.querySelectorAll('[data-comp-scope]').forEach((btn) => {
            btn.addEventListener('click', () => {
                scope = btn.dataset.compScope;
                renderBody();
            });
        });

        modal.bodyEl.querySelectorAll('[data-comp-pick-id]').forEach((btn) => {
            btn.addEventListener('click', () => {
                selectedId = btn.dataset.compPickId;
                renderBody();
            });
        });

        modal.footerEl.querySelector('[data-action="cancel-comp"]')?.addEventListener('click', modal.close);
        modal.footerEl.querySelector('[data-action="confirm-comp"]')?.addEventListener('click', () => {
            const chosen = evaluatedAll.find((c) => c.id === selectedId);
            if (!chosen?.resolved) return;
            onSelectCompanion?.(chosen.resolved, { customName: customName.trim() });
            modal.close();
        });
    };

    renderBody();
}
