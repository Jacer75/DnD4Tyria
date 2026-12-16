/**
 * DnD4Tyria Charakterbogen-Renderer (Tablet-optimierte Live-Ansicht)
 *
 * Rendert ein geparstes Charakter-ViewModel inklusive interaktivem TP-/Zauberplatz-Tracker,
 * Inventarfilterung sowie Detail-Karten/Modals für aufgelöste DnD4Tyria-Items, Zauber und Merkmale.
 */

import { ABILITY_KEYS, formatMod } from './characterParser.js';

/**
 * Escaped HTML-Sonderzeichen sicher.
 * @param {string} str
 * @returns {string}
 */
export function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getInitials(name) {
    const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatSlotLabel(slot) {
    const map = {
        body: 'Körper / Rüstung',
        neck: 'Hals / Amulett',
        back: 'Rücken / Umhang',
        shoulders: 'Schultern',
        head: 'Kopf',
        ring: 'Ring',
        onehand: 'Einhändig',
        twohand: 'Zweihändig',
        'onehand,secondary': 'Nebenhand / Schild',
        'primary hand': 'Haupthand',
        'secondary hand': 'Nebenhand',
        hands: 'Hände',
        feet: 'Füße',
        waist: 'Gürtel',
        wrists: 'Handgelenke',
        none: 'Kein Slot'
    };
    const key = String(slot || '').trim().toLowerCase();
    return map[key] || slot || '';
}

function formatWeight(lb) {
    if (!lb) return '';
    const kg = Number((lb * 0.453592).toFixed(2));
    return `${String(kg).replace('.', ',')} kg (${lb} lb)`;
}

function formatCost(cost, currency) {
    if (!cost || cost === '0') return '';
    const curMap = { gp: 'GM', sp: 'SM', cp: 'KM', ep: 'EM', pp: 'PM' };
    const unit = curMap[String(currency || '').toLowerCase()] || currency || '';
    return `${cost}${unit ? ' ' + unit : ''}`;
}

function createDefaultSessionState(character) {
    return {
        currentHp: character.combat.maxHp,
        lastMaxHp: character.combat.maxHp,
        tempHp: 0,
        usedSlots: {},
        usedHitDice: {},
        preparedSpells: null,
        onlyPreparedSpells: false,
        activeTab: 'overview',
        inventoryFilter: 'all',
        inventoryQuery: ''
    };
}

function renderItemBadges(item) {
    const badges = [];
    const r = item.resolved;

    if (item.equipped) {
        badges.push(`<span class="char-badge char-badge-equipped">Ausgerüstet</span>`);
    }
    if (item.attuned) {
        badges.push(`<span class="char-badge char-badge-attuned">Eingestimmt</span>`);
    } else if (r?.attunement?.required) {
        badges.push(`<span class="char-badge char-badge-attunement-req">Einstimmung nötig</span>`);
    }

    if (r?.rarity?.label) {
        badges.push(
            `<span class="char-badge rarity-${escapeHtml(r.rarity.key)}">${escapeHtml(r.rarity.label)}</span>`
        );
    }

    const slotText = formatSlotLabel(item.location || r?.slot);
    if (slotText && slotText !== 'Kein Slot') {
        badges.push(`<span class="char-badge char-badge-slot">${escapeHtml(slotText)}</span>`);
    }

    return badges.join('');
}

function renderItemRow(item, isNested = false, { editable = false } = {}) {
    const r = item.resolved;
    const amountBadge = item.amount > 1 ? `<strong>${item.amount}×</strong> ` : '';
    const weightVal = r?.weightLb ?? item.customWeightLb ?? 0;
    const weightText = weightVal ? formatWeight(weightVal * item.amount) : '';
    const hintText = r
        ? [r.category, weightText].filter(Boolean).join(' · ')
        : [item.isCustom ? 'Benutzerdefinierter Gegenstand' : 'Externes Item', weightText]
              .filter(Boolean)
              .join(' · ');

    const quickActionsHtml = editable && item.identifier
        ? `
            <div class="char-item-quick-actions">
                <button type="button" class="char-equip-toggle-btn ${item.equipped ? 'is-active' : ''}"
                        data-quick-equip="${escapeHtml(item._uid)}"
                        title="${item.equipped ? 'Gegenstand ablegen' : 'Gegenstand ausrüsten (aktiviert RK, Angriffe & Regeln)'}">
                    ${item.equipped ? '✓ Ausgerüstet' : '🛡️ Ausrüsten'}
                </button>
                <button type="button" class="char-icon-btn"
                        data-edit-item="${escapeHtml(item._uid)}"
                        title="Gegenstand bearbeiten / Slot wählen / entfernen">
                    ✏️
                </button>
            </div>
        `
        : '';

    return `
        <div class="char-item-row ${isNested ? 'is-nested' : ''}"
             data-item-uid="${escapeHtml(item._uid)}"
             title="${escapeHtml(r?.plainDescription ? r.plainDescription.slice(0, 180) : item.notes || item.displayName)}">
            <div class="char-item-main">
                <span class="char-item-title">${amountBadge}${escapeHtml(item.displayName)}</span>
                <span class="char-spell-chip-meta">${escapeHtml(hintText)}</span>
            </div>
            <div class="char-item-badges">
                ${renderItemBadges(item)}
                ${quickActionsHtml}
            </div>
        </div>
    `;
}

function renderSpellCardContent(spell) {
    const r = spell.resolved;
    if (!r) {
        return `
            <p><em>Dieser Zauber ist nicht in <code>d4t-spells.xml</code> hinterlegt (z. B. aus einer externen Quelle).</em></p>
            ${spell.id ? `<p><small>ID: <code>${escapeHtml(spell.id)}</code></small></p>` : ''}
        `;
    }

    const s = r.setters || {};
    const level = s.level ?? spell.level ?? '0';
    const school = s.school || '';
    const isConc = s.isConcentration === 'true';
    const isRitual = s.isRitual === 'true';
    const tags = [];
    if (isRitual) tags.push('Ritual');
    if (isConc) tags.push('Konzentration');

    const levelLine =
        String(level) === '0'
            ? `${school ? school + '-' : ''}Zaubertrick`
            : `${level}. Grad ${school}`;

    const comps = [];
    if (s.hasVerbalComponent === 'true') comps.push('V');
    if (s.hasSomaticComponent === 'true') comps.push('S');
    if (s.hasMaterialComponent === 'true') {
        comps.push(`M (${s.materialComponent || 'Material'})`);
    }

    return `
        <p><em>${escapeHtml(levelLine)}${tags.length ? ` (${escapeHtml(tags.join(', '))})` : ''}</em></p>
        <div class="char-detail-meta-grid">
            <div><strong>Zeitaufwand:</strong><br>${escapeHtml(s.time || '-')}</div>
            <div><strong>Reichweite:</strong><br>${escapeHtml(s.range || '-')}</div>
            <div><strong>Dauer:</strong><br>${escapeHtml(s.duration || '-')}</div>
            <div><strong>Komponenten:</strong><br>${escapeHtml(comps.join(', ') || '-')}</div>
        </div>
        <div class="char-detail-description">${r.descriptionHtml || '<p>Keine Beschreibung.</p>'}</div>
        ${r.supports?.length ? `<p><small><strong>Klassen:</strong> ${escapeHtml(r.supports.join(', '))}</small></p>` : ''}
    `;
}

function renderItemModalContent(item) {
    const r = item.resolved;
    if (!r) {
        return `
            <p>Dieses Item stammt nicht aus dem DnD4Tyria-Item-Manifest (<code>items_manifest.xml</code>).</p>
            <div class="char-detail-meta-grid">
                <div><strong>Name:</strong><br>${escapeHtml(item.displayName)}</div>
                <div><strong>Menge:</strong><br>${item.amount}</div>
                <div><strong>Ausgerüstet:</strong><br>${item.equipped ? 'Ja' : 'Nein'}</div>
                <div><strong>Ort / Slot:</strong><br>${escapeHtml(formatSlotLabel(item.location) || '-')}</div>
            </div>
            ${item.notes ? `<p><strong>Notizen:</strong> ${escapeHtml(item.notes)}</p>` : ''}
            ${item.id ? `<p><small>ID: <code>${escapeHtml(item.id)}</code></small></p>` : ''}
        `;
    }

    const attText = r.attunement.required
        ? `Ja${r.attunement.addition ? ` (${r.attunement.addition})` : ''}`
        : 'Nein';

    const metaCells = [
        ['Typ', r.typeLabel],
        ['Kategorie', r.category || '-'],
        ['Seltenheit', r.rarity.label || 'Standard'],
        ['Slot', formatSlotLabel(item.location || r.slot) || '-'],
        ['Einstimmung', attText],
        ['Gewicht', formatWeight(r.weightLb) || '-'],
        ['Wert', formatCost(r.cost, r.costCurrency) || '-']
    ];

    if (r.damage) {
        metaCells.push([
            'Schaden',
            `${r.damage}${r.damageType ? ' ' + r.damageType : ''}${r.versatile ? ` (Vielseitig ${r.versatile})` : ''}`
        ]);
    }
    if (r.range) metaCells.push(['Reichweite', r.range]);
    if (r.armorClass) metaCells.push(['Rüstungsklasse', r.armorClass]);
    if (r.stealth) metaCells.push(['Heimlichkeit', r.stealth]);
    if (r.charges) {
        metaCells.push(['Ladungen', `${r.charges}${r.recharge ? ` (Regeneration: ${r.recharge})` : ''}`]);
    }

    return `
        <div class="char-item-badges" style="margin-bottom:0.75rem;">
            ${renderItemBadges(item)}
        </div>
        <div class="char-detail-meta-grid">
            ${metaCells
                .map(([label, val]) => `<div><strong>${escapeHtml(label)}:</strong><br>${escapeHtml(val)}</div>`)
                .join('')}
        </div>
        <div class="char-detail-description">${r.descriptionHtml || '<p>Keine Beschreibung hinterlegt.</p>'}</div>
        ${item.notes ? `<p><strong>Charakter-Notiz:</strong> ${escapeHtml(item.notes)}</p>` : ''}
        <p><small>Quelle: ${escapeHtml(r.sourceFile)} · ID: <code>${escapeHtml(r.id)}</code></small></p>
    `;
}

/**
 * Rendert den Charakterbogen interaktiv in `container`.
 * @param {HTMLElement} container
 * @param {object} character - Ergebnis von parseDnd5eCharacter()
 * @param {Map<string, object>} sessionStates - Zustandsspeicher pro Charakter-ID
 * @param {string} sessionId
 * @param {{ onPreparedSpellChange?: (detail: { spell: object, spellcastingIndex: number, prepared: boolean }) => void }} [options]
 */
export function renderCharacterSheet(container, character, sessionStates, sessionId, options = {}) {
    if (!sessionStates.has(sessionId)) {
        sessionStates.set(sessionId, createDefaultSessionState(character));
    }
    const state = sessionStates.get(sessionId);

    // Falls sich maxHp geändert hat (z. B. Stufenaufstieg oder Stufen-HP-Editor), aktuelle TP sauber anpassen
    if (typeof state.lastMaxHp === 'number' && state.lastMaxHp !== character.combat.maxHp) {
        const diff = character.combat.maxHp - state.lastMaxHp;
        state.currentHp = Math.max(0, Math.min(character.combat.maxHp * 2, state.currentHp + diff));
        state.lastMaxHp = character.combat.maxHp;
    } else if (state.lastMaxHp === undefined) {
        state.lastMaxHp = character.combat.maxHp;
    }

    // Begleiter-Session-Status synchronisieren (HP & Taschendimension)
    if (character.companion) {
        if (state.companionId !== character.companion.id) {
            state.companionId = character.companion.id;
            state.companionHp = character.companion.maxHp;
            state.companionInPocket = Boolean(character.companion.inPocketDimension);
        } else {
            if (typeof state.companionHp !== 'number') {
                state.companionHp = character.companion.maxHp;
            } else {
                state.companionHp = Math.max(0, Math.min(character.companion.maxHp * 2, state.companionHp));
            }
            if (typeof state.companionInPocket !== 'boolean') {
                state.companionInPocket = Boolean(character.companion.inPocketDimension);
            }
        }
    } else {
        state.companionId = null;
        state.companionHp = 0;
        state.companionInPocket = false;
    }

    // Flache Items mit eindeutiger UI-Referenz versehen und Parent-Kontext für Suche merken
    const itemLookup = new Map();
    const indexedFlatItems = [];
    let uidCounter = 0;

    function indexTree(items, isNested = false) {
        for (const item of items) {
            uidCounter += 1;
            item._uid = `item-${uidCounter}`;
            item._isNested = isNested;
            itemLookup.set(item._uid, item);
            indexedFlatItems.push(item);
            if (item.children?.length) {
                indexTree(item.children, true);
            }
        }
    }
    indexTree(character.equipment.tree, false);

    // Zauber-Lookup für Detail-Modal und Vorbereitungszustand initialisieren
    const spellLookup = new Map();
    const shouldSeedPrepared = state.preparedSpells === null;
    if (shouldSeedPrepared) state.preparedSpells = {};
    character.spellcasting.forEach((sc, scIdx) => {
        sc.spells.forEach((sp, spIdx) => {
            sp._uid = `spell-${scIdx}-${spIdx}`;
            sp._scIndex = scIdx;
            spellLookup.set(sp._uid, sp);
            if (shouldSeedPrepared && sc.requiresPreparation && sp.level > 0 && !sp.alwaysPrepared && sp.prepared) {
                state.preparedSpells[sp._uid] = true;
            }
        });
    });

    function openDetailModal(title, bodyHtml) {
        const backdrop = container.querySelector('.char-modal-backdrop');
        const titleEl = container.querySelector('.char-modal-title');
        const bodyEl = container.querySelector('.char-modal-body');
        if (!backdrop || !titleEl || !bodyEl) return;
        titleEl.textContent = title;
        bodyEl.innerHTML = bodyHtml;
        backdrop.classList.remove('hidden');
    }

    function closeDetailModal() {
        const backdrop = container.querySelector('.char-modal-backdrop');
        if (backdrop) backdrop.classList.add('hidden');
    }

    function getFilteredItems() {
        const q = state.inventoryQuery.trim().toLowerCase();
        return indexedFlatItems.filter((item) => {
            if (item.hidden) return false;
            const r = item.resolved;
            if (state.inventoryFilter === 'equipped' && !item.equipped) return false;
            if (state.inventoryFilter === 'magic' && r?.type !== 'Magic Item') return false;
            if (state.inventoryFilter === 'attunement' && !item.attuned && !r?.attunement?.required) {
                return false;
            }
            if (q) {
                const hay = [
                    item.displayName,
                    r?.category || '',
                    r?.plainDescription || '',
                    item.location || ''
                ]
                    .join(' ')
                    .toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }

    function render() {
        const c = character;
        const m = c.meta;
        const hpRatio = c.combat.maxHp > 0 ? Math.max(0, Math.min(100, (state.currentHp / c.combat.maxHp) * 100)) : 0;
        const hpBarClass = hpRatio <= 25 ? 'is-critical' : hpRatio <= 55 ? 'is-wounded' : '';
        const hasSpells = c.spellcasting.length > 0;

        const isVisible = (tab) => state.activeTab === 'all' || state.activeTab === tab;

        const avatarHtml = m.portraitUrl
            ? `<img src="${escapeHtml(m.portraitUrl)}" alt="${escapeHtml(m.name)}" onerror="this.remove();" />`
            : escapeHtml(getInitials(m.name));

        const metaPills = [
            `Stufe ${m.level}`,
            m.race !== '-' ? m.race : '',
            m.background !== '-' ? `Hintergrund: ${m.background}` : '',
            m.alignment,
            m.deity ? `Gottheit: ${m.deity}` : '',
            m.player ? `Spieler: ${m.player}` : '',
            m.experience ? `${m.experience} EP` : ''
        ].filter(Boolean);

        // Klassenmerkmale / Völker / Talente gruppieren
        const featureGroups = [
            { title: 'Klassen & Merkmale', types: ['Class', 'Class Feature', 'Archetype', 'Archetype Feature'] },
            { title: 'Volk & Volksmerkmale', types: ['Race', 'Racial Trait'] },
            { title: 'Hintergrund & Merkmale', types: ['Background', 'Background Variant', 'Background Feature'] },
            { title: 'Talente (Feats)', types: ['Feat', 'Feat Feature'] }
        ];

        container.innerHTML = `
            <header class="char-hero">
                <div class="char-hero-identity">
                    <div class="char-avatar">${avatarHtml}</div>
                    <div>
                        <h1 class="char-hero-title">${escapeHtml(m.name)}</h1>
                        <p class="char-hero-subtitle">${escapeHtml(m.classDisplay)}${m.archetype && !m.classDisplay.includes(m.archetype) ? ` · ${escapeHtml(m.archetype)}` : ''}</p>
                        <div class="char-hero-meta">
                            ${metaPills.map((p) => `<span class="char-hero-pill">${escapeHtml(p)}</span>`).join('')}
                        </div>
                    </div>
                </div>
                <div class="char-hero-actions">
                    ${
                        options.onLevelUp && m.level < 20
                            ? `<button type="button" class="char-btn char-btn-levelup" data-action="level-up" title="Charakter auf Stufe ${m.level + 1} aufsteigen lassen">
                                ⬆️ Stufe ${m.level + 1}
                               </button>`
                            : ''
                    }
                    ${
                        options.onOpenSelections
                            ? `<button type="button" class="char-btn ${options.openSlotsCount > 0 ? 'char-btn-warn' : ''}" data-action="open-selections" title="Auswahlen (Fertigkeiten, Talente, Subklasse, Zauber) prüfen/bearbeiten">
                                🎯 Auswahlen${options.openSlotsCount > 0 ? ` (${options.openSlotsCount} offen)` : ''}
                               </button>`
                            : ''
                    }
                    ${
                        options.onEditMeta
                            ? `<button type="button" class="char-btn" data-action="edit-meta" title="Stammdaten, Portrait, Währung & Notizen bearbeiten">
                                ✏️ Bearbeiten
                               </button>`
                            : ''
                    }
                    ${
                        options.onOpenInspector
                            ? `<button type="button" class="char-btn" data-action="open-inspector" title="Regel-Inspektor: Zusammensetzung aller Werte anzeigen">
                                🔍 Regeln
                               </button>`
                            : ''
                    }
                    ${
                        options.onPrint
                            ? `<button type="button" class="char-btn" data-action="print-sheet" title="Tyrianisiertes DIN-A4-Charakterblatt &amp; optionale 3×3-Karten drucken oder als PDF speichern">
                                🖨️ Drucken / PDF
                               </button>`
                            : ''
                    }
                    <button type="button" class="char-btn" data-action="long-rest" title="TP und Zauberplätze zurücksetzen">
                        🌙 Lange Rast
                    </button>
                </div>
            </header>

            <nav class="char-tabs" role="tablist" aria-label="Charakter-Bereiche">
                <button type="button" class="char-tab-btn ${state.activeTab === 'overview' ? 'active' : ''}" data-tab="overview">
                    ⚔️ Kampf &amp; Attribute
                </button>
                <button type="button" class="char-tab-btn ${state.activeTab === 'spells' ? 'active' : ''}" data-tab="spells">
                    ✨ Zauber ${hasSpells ? `(${c.spellcasting.reduce((sum, s) => sum + s.spells.length, 0)})` : ''}
                </button>
                <button type="button" class="char-tab-btn ${state.activeTab === 'inventory' ? 'active' : ''}" data-tab="inventory">
                    🎒 Inventar (${indexedFlatItems.filter((i) => !i.hidden).length})
                </button>
                <button type="button" class="char-tab-btn ${state.activeTab === 'features' ? 'active' : ''}" data-tab="features">
                    📜 Merkmale &amp; Story
                </button>
                <button type="button" class="char-tab-btn ${state.activeTab === 'companion' ? 'active' : ''}" data-tab="companion">
                    🦉 Vertrauter${c.companion ? ` (${escapeHtml(c.companion.customName || c.companion.name)})` : ''}
                </button>
                <button type="button" class="char-tab-btn ${state.activeTab === 'all' ? 'active' : ''}" data-tab="all">
                    📋 Alles anzeigen
                </button>
            </nav>

            <!-- 1. KAMPF & ATTRIBUTE -->
            <section class="char-section ${isVisible('overview') ? '' : 'hidden'}" data-section="overview">
                <div class="char-combat-strip">
                    <div class="char-stat-tile" title="${escapeHtml(c.combat.acBreakdown)}">
                        <div class="char-stat-tile-label">Rüstungsklasse</div>
                        <div class="char-stat-tile-val">${c.combat.ac}</div>
                        <div class="char-stat-tile-sub">${escapeHtml(c.combat.acBreakdown)}</div>
                    </div>
                    <div class="char-stat-tile" title="${escapeHtml(c.combat.initiativeBreakdown)}">
                        <div class="char-stat-tile-label">Initiative</div>
                        <div class="char-stat-tile-val">${formatMod(c.combat.initiative)}${c.combat.initiativeAdvantage ? ' <span class="char-badge char-badge-equipped" style="vertical-align:middle;">Vorteil</span>' : ''}</div>
                        <div class="char-stat-tile-sub">${escapeHtml(c.combat.initiativeBreakdown)}</div>
                    </div>
                    <div class="char-stat-tile" title="${escapeHtml(c.combat.speedBreakdown || '')}">
                        <div class="char-stat-tile-label">Bewegung</div>
                        <div class="char-stat-tile-val" style="font-size:1.1rem; padding-top:0.25rem;">${escapeHtml(c.combat.speed)}</div>
                        <div class="char-stat-tile-sub">${escapeHtml(c.combat.speedBreakdown || `Größe: ${m.size}`)}</div>
                    </div>
                    <div class="char-stat-tile">
                        <div class="char-stat-tile-label">Übungsbonus</div>
                        <div class="char-stat-tile-val">+${c.combat.proficiencyBonus}</div>
                        <div class="char-stat-tile-sub">Stufe ${m.level}</div>
                    </div>
                    <div class="char-stat-tile">
                        <div class="char-stat-tile-label">Passive Wahrn.</div>
                        <div class="char-stat-tile-val">${c.combat.passivePerception}</div>
                        <div class="char-stat-tile-sub">10 + Wahrnehmung</div>
                    </div>
                </div>

                <!-- Session-TP-Tracker -->
                <div class="char-hp-box">
                    <div class="char-hp-top">
                        <div class="char-hp-numbers">
                            <span>TP:</span>
                            <input type="number" class="char-hp-input" data-action="hp-input" value="${state.currentHp}" min="0" max="${c.combat.maxHp * 2}" aria-label="Aktuelle Trefferpunkte" />
                            <span>/ ${c.combat.maxHp}</span>
                            ${
                                options.onEditLevelHp
                                    ? `<button type="button" class="char-btn char-btn-light char-btn-sm" data-action="edit-level-hp" title="Stufen-Trefferwürfel (rndhp) für jede erreichte Stufe anpassen">
                                        ✏️ Stufen-TP
                                       </button>`
                                    : ''
                            }
                            <small style="font-size:0.75rem; font-weight:400; color:#666; margin-left:0.25rem;">(${escapeHtml(c.combat.hpSourceNote)})</small>
                        </div>
                        <label class="char-hp-temp">
                            <span>Temp. TP:</span>
                            <input type="number" data-action="temp-hp-input" value="${state.tempHp}" min="0" />
                        </label>
                    </div>
                    <div class="char-hp-bar-track">
                        <div class="char-hp-bar-fill ${hpBarClass}" style="width:${hpRatio}%;"></div>
                    </div>
                    <div class="char-hp-actions">
                        <button type="button" class="char-hp-btn dmg" data-hp-delta="-10">-10</button>
                        <button type="button" class="char-hp-btn dmg" data-hp-delta="-5">-5</button>
                        <button type="button" class="char-hp-btn dmg" data-hp-delta="-1">-1</button>
                        <button type="button" class="char-hp-btn heal" data-hp-delta="1">+1</button>
                        <button type="button" class="char-hp-btn heal" data-hp-delta="5">+5</button>
                        <button type="button" class="char-hp-btn heal" data-hp-delta="10">+10</button>
                        <button type="button" class="char-hp-btn" data-action="hp-full">Voll</button>
                    </div>

                    <!-- Trefferwürfel-Verwaltung -->
                    <div class="char-hitdice-row">
                        ${c.combat.hitDicePools
                            .map((pool) => {
                                const used = Math.min(pool.count, Math.max(0, state.usedHitDice[pool.die] || 0));
                                const remaining = pool.count - used;
                                const pips = Array.from({ length: pool.count }, (_, idx) => {
                                    const isUsed = idx < used;
                                    return `<button type="button" class="char-hd-pip ${isUsed ? 'used' : ''}" data-hd-die="${escapeHtml(pool.die)}" data-hd-index="${idx}" data-hd-max="${pool.count}" title="Trefferwürfel ${escapeHtml(pool.die)} verbrauchen/wiederherstellen">${escapeHtml(pool.die)}</button>`;
                                }).join('');
                                return `
                                    <div class="char-hitdice-pool">
                                        <div class="char-hitdice-header">
                                            <span><strong>Trefferwürfel (${escapeHtml(pool.die)}):</strong> ${remaining} / ${pool.count}</span>
                                            <div class="char-hitdice-controls">
                                                <button type="button" class="char-hp-btn" data-hd-delta="-1" data-hd-die="${escapeHtml(pool.die)}" data-hd-max="${pool.count}" title="Einen Trefferwürfel verbrauchen">-1</button>
                                                <button type="button" class="char-hp-btn" data-hd-delta="1" data-hd-die="${escapeHtml(pool.die)}" data-hd-max="${pool.count}" title="Einen Trefferwürfel wiederherstellen">+1</button>
                                                <button type="button" class="char-hp-btn" data-hd-reset="${escapeHtml(pool.die)}">Voll</button>
                                            </div>
                                        </div>
                                        <div class="char-hitdice-pips">${pips}</div>
                                    </div>
                                `;
                            })
                            .join('')}
                    </div>
                </div>

                <div class="char-grid-overview">
                    <div>
                        <div class="char-card">
                            <h2>Attribute</h2>
                            <div class="char-abilities-grid">
                                ${ABILITY_KEYS.map((k) => {
                                    const ab = c.abilities[k];
                                    const breakdown = ab.override
                                        ? `Basis ${ab.base} → ${ab.override}`
                                        : ab.bonus
                                        ? `Basis ${ab.base} ${ab.bonus >= 0 ? '+' : ''}${ab.bonus}`
                                        : `Basis ${ab.base}`;
                                    return `
                                        <div class="char-ability-box" title="${escapeHtml(ab.sources.map((s) => `${s.label}: ${s.value}`).join(', ') || breakdown)}">
                                            <div class="char-ability-label">${escapeHtml(ab.short)}</div>
                                            <div class="char-ability-names">${escapeHtml(ab.label)} <span class="char-check-en">(${escapeHtml(ab.en)})</span></div>
                                            <div class="char-ability-mod">${formatMod(ab.modifier)}</div>
                                            <div class="char-ability-score">${ab.total}</div>
                                            <div class="char-ability-breakdown">${escapeHtml(breakdown)}</div>
                                        </div>
                                    `;
                                }).join('')}
                            </div>
                        </div>

                        <div class="char-card">
                            <h2>Rettungswürfe</h2>
                            <ul class="char-check-list">
                                ${ABILITY_KEYS.map((k) => {
                                    const sv = c.savingThrows[k];
                                    return `
                                        <li class="char-check-row ${sv.proficient ? 'is-proficient' : ''}">
                                            <span class="char-check-name">
                                                <span class="char-prof-dot ${sv.proficient ? 'filled' : ''}"></span>
                                                <span>${escapeHtml(sv.label)} <span class="char-check-en">(${escapeHtml(sv.en)})</span></span>
                                            </span>
                                            <span class="char-check-bonus">${formatMod(sv.bonus)}</span>
                                        </li>
                                    `;
                                }).join('')}
                            </ul>
                        </div>

                        <div class="char-card">
                            <h2>Sinne, Sprachen &amp; Kompetenzen</h2>
                            ${c.visions.length ? `<p><strong>Sinne:</strong> ${escapeHtml(c.visions.join(', '))}</p>` : ''}
                            <p><strong>Sprachen:</strong> ${
                                c.languages.length
                                    ? c.languages.map((l) => escapeHtml(l.name)).join(', ')
                                    : 'Keine hinterlegt'
                            }</p>
                            ${
                                c.proficiencies.armor.length
                                    ? `<div class="char-prof-group"><strong>Rüstungen (Armor Proficiency):</strong><div class="char-tag-list">${c.proficiencies.armor
                                          .map((p) => `<span class="char-tag">${escapeHtml(p)}</span>`)
                                          .join('')}</div></div>`
                                    : ''
                            }
                            ${
                                c.proficiencies.weapons.length
                                    ? `<div class="char-prof-group"><strong>Waffen (Weapon Proficiency):</strong><div class="char-tag-list">${c.proficiencies.weapons
                                          .map((p) => `<span class="char-tag">${escapeHtml(p)}</span>`)
                                          .join('')}</div></div>`
                                    : ''
                            }
                            ${
                                c.proficiencies.tools.length
                                    ? `<div class="char-prof-group"><strong>Werkzeuge (Tool Proficiency):</strong><div class="char-tag-list">${c.proficiencies.tools
                                          .map((p) => `<span class="char-tag">${escapeHtml(p)}</span>`)
                                          .join('')}</div></div>`
                                    : ''
                            }
                            ${
                                c.proficiencies.other.length
                                    ? `<div class="char-prof-group"><strong>Sonstige Kompetenzen:</strong><div class="char-tag-list">${c.proficiencies.other
                                          .map((p) => `<span class="char-tag">${escapeHtml(p)}</span>`)
                                          .join('')}</div></div>`
                                    : ''
                            }
                        </div>
                    </div>

                    <div>
                        <div class="char-card">
                            <h2>Angriffe &amp; Ausgerüstete Waffen</h2>
                            ${
                                c.attacks.length > 0
                                    ? `
                                <table class="char-attack-table">
                                    <thead>
                                        <tr>
                                            <th>Waffe / Aktion</th>
                                            <th>Angriff</th>
                                            <th>Schaden</th>
                                            <th>Reichweite</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        ${c.attacks
                                            .map((atk) => {
                                                const atkMeta = [
                                                    atk.usedAb,
                                                    atk.proficient ? 'geübt' : ''
                                                ]
                                                    .filter(Boolean)
                                                    .join(', ');
                                                return `
                                            <tr>
                                                <td><strong>${escapeHtml(atk.name)}</strong>${atkMeta ? ` <small>(${escapeHtml(atkMeta)})</small>` : ''}${atk.properties ? `<br><small style="color:#666;">${escapeHtml(atk.properties)}</small>` : ''}</td>
                                                <td><strong>${escapeHtml(atk.hitBonus)}</strong></td>
                                                <td>${escapeHtml(atk.damage)} ${escapeHtml(atk.damageType)}${atk.versatile ? ` <small>(Vielseitig ${escapeHtml(atk.versatile)})</small>` : ''}</td>
                                                <td>${escapeHtml(atk.range)}</td>
                                            </tr>
                                        `;
                                            })
                                            .join('')}
                                    </tbody>
                                </table>`
                                    : '<p>Keine Waffen aus dem DnD4Tyria-Katalog ausgerüstet.</p>'
                            }
                        </div>

                        <div class="char-card">
                            <h2>Fertigkeiten</h2>
                            <ul class="char-check-list">
                                ${c.skills
                                    .map(
                                        (sk) => `
                                    <li class="char-check-row ${sk.proficient || sk.expertise ? 'is-proficient' : ''}">
                                        <span class="char-check-name">
                                            <span class="char-prof-dot ${sk.expertise ? 'expertise' : sk.proficient ? 'filled' : ''}"
                                                  title="${sk.expertise ? 'Expertise (doppelter Übungsbonus)' : sk.proficient ? 'Geübt' : 'Nicht geübt'}"></span>
                                            <span>${escapeHtml(sk.label)} <span class="char-check-en">(${escapeHtml(sk.en)})</span></span>
                                            <span class="char-check-ab">(${escapeHtml(sk.abilityShort)})</span>
                                            ${sk.expertise ? '<span class="char-badge char-badge-expertise">2× Expertise</span>' : ''}
                                            ${sk.disadvantage ? '<span class="char-badge char-badge-attunement-req" title="Nachteil (z. B. durch schwere Rüstung)">Nachteil</span>' : ''}
                                        </span>
                                        <span class="char-check-bonus">${formatMod(sk.bonus)}</span>
                                    </li>
                                `
                                    )
                                    .join('')}
                            </ul>
                        </div>
                    </div>
                </div>
            </section>

            <!-- 2. ZAUBER -->
            <section class="char-section ${isVisible('spells') ? '' : 'hidden'}" data-section="spells">
                <div class="char-card">
                    <div class="char-card-header-row">
                        <h2>Zauberwirken &amp; Zauberliste</h2>
                        ${
                            options.onAddSpell
                                ? `<button type="button" class="char-btn char-btn-primary char-btn-sm" data-action="add-spell">
                                    + Zauber aus Kompendium
                                   </button>`
                                : ''
                        }
                    </div>
                    ${
                        !hasSpells
                            ? '<p>Dieser Charakter hat keine Zauber oder Zauberplätze in der .dnd5e-Datei.</p>'
                            : c.spellcasting
                                  .map((sc, scIdx) => {
                                      const preparedCount = sc.requiresPreparation
                                          ? sc.spells.filter(
                                                (sp) =>
                                                    sp.level > 0 &&
                                                    !sp.alwaysPrepared &&
                                                    Boolean(state.preparedSpells[sp._uid])
                                            ).length
                                          : 0;
                                      const alwaysPreparedCount = sc.requiresPreparation
                                          ? sc.spells.filter((sp) => sp.level > 0 && sp.alwaysPrepared).length
                                          : 0;

                                      const byLevel = new Map();
                                      for (const sp of sc.spells) {
                                          const lvl = sp.level || 0;
                                          if (
                                              sc.requiresPreparation &&
                                              state.onlyPreparedSpells &&
                                              lvl > 0 &&
                                              !sp.alwaysPrepared &&
                                              !state.preparedSpells[sp._uid]
                                          ) {
                                              continue;
                                          }
                                          if (!byLevel.has(lvl)) byLevel.set(lvl, []);
                                          byLevel.get(lvl).push(sp);
                                      }
                                      const sortedLevels = [...byLevel.keys()].sort((a, b) => a - b);
                                      const slotLevels = Object.keys(sc.slots)
                                          .map((n) => Number.parseInt(n, 10))
                                          .sort((a, b) => a - b);

                                      const prepStatusClass =
                                          preparedCount > sc.maxPrepared
                                              ? 'is-over-limit'
                                              : preparedCount === sc.maxPrepared
                                              ? 'is-full'
                                              : '';

                                      return `
                                        <div style="margin-bottom:1.25rem;">
                                            <h3>${escapeHtml(sc.name)}</h3>
                                            <div class="char-spellcasting-bar">
                                                ${sc.ability ? `<span><strong>Zauberattribut:</strong> ${escapeHtml(sc.ability)}</span>` : ''}
                                                ${sc.attack ? `<span><strong>Zauberangriff:</strong> +${escapeHtml(sc.attack)}</span>` : ''}
                                                ${sc.dc ? `<span><strong>Rettungswurf-SG:</strong> ${escapeHtml(sc.dc)}</span>` : ''}
                                                ${
                                                    sc.requiresPreparation
                                                        ? `<span class="char-prep-counter ${prepStatusClass}" title="${escapeHtml(sc.prepareFormula)}">
                                                            <strong>Vorbereitet:</strong> ${preparedCount} / ${sc.maxPrepared}
                                                            ${alwaysPreparedCount > 0 ? `<small>(+${alwaysPreparedCount} immer vorb.)</small>` : ''}
                                                           </span>
                                                           <button type="button" class="char-filter-pill ${state.onlyPreparedSpells ? 'active' : ''}" data-action="toggle-only-prepared" style="margin-left:auto;">
                                                            ${state.onlyPreparedSpells ? '✓ Nur vorbereitete' : 'Nur vorbereitete'}
                                                           </button>`
                                                        : sc.sourceId
                                                        ? `<span class="char-prep-optional"><em>Bekannte Zauber (keine Vorbereitung nötig)</em></span>`
                                                        : ''
                                                }
                                            </div>
                                            ${
                                                slotLevels.length > 0
                                                    ? `<div class="char-slots-row">
                                                        ${slotLevels
                                                            .map((lvl) => {
                                                                const maxSlots = sc.slots[lvl];
                                                                const slotKey = `${scIdx}-${lvl}`;
                                                                const used = state.usedSlots[slotKey] || 0;
                                                                const pips = Array.from({ length: maxSlots }, (_, idx) => {
                                                                    const isUsed = idx < used;
                                                                    return `<button type="button" class="char-slot-pip ${isUsed ? 'used' : ''}" data-slot-key="${slotKey}" data-slot-index="${idx}" data-slot-max="${maxSlots}" title="Zauberplatz Grad ${lvl} umschalten"></button>`;
                                                                }).join('');
                                                                return `<div class="char-slot-group"><span class="char-slot-label">Grad ${lvl}:</span>${pips}</div>`;
                                                            })
                                                            .join('')}
                                                      </div>`
                                                    : ''
                                            }
                                            ${
                                                sortedLevels.length === 0
                                                    ? '<p><em>Keine Zauber für diesen Filter aktiv. Deaktiviere „Nur vorbereitete“, um Zauber vorzubereiten.</em></p>'
                                                    : sortedLevels
                                                          .map((lvl) => {
                                                              const header = lvl === 0 ? 'Zaubertricks (Grad 0)' : `${lvl}. Grad`;
                                                              const spells = byLevel.get(lvl);
                                                              return `
                                                        <h4>${header}</h4>
                                                        <div class="char-spell-list">
                                                            ${spells
                                                                .map((sp) => {
                                                                    const isPrep =
                                                                        sp.alwaysPrepared ||
                                                                        Boolean(state.preparedSpells[sp._uid]);
                                                                    const metaTags = [];
                                                                    if (sc.requiresPreparation && lvl > 0 && sp.alwaysPrepared) {
                                                                        metaTags.push('Immer vorb.');
                                                                    }
                                                                    if (sp.resolved?.setters?.isConcentration === 'true') metaTags.push('Konz.');
                                                                    if (sp.resolved?.setters?.isRitual === 'true') metaTags.push('Ritual');

                                                                    const removeBtnHtml =
                                                                        sp.isFreeSpell && options.onRemoveSpell
                                                                            ? `<button type="button" class="char-spell-remove-btn" data-remove-spell-uid="${escapeHtml(sp._uid)}" title="Frei hinzugefügten Zauber entfernen" aria-label="Zauber entfernen">×</button>`
                                                                            : '';

                                                                    if (sc.requiresPreparation && lvl > 0 && !sp.alwaysPrepared) {
                                                                        return `
                                                                            <div class="char-spell-item ${isPrep ? 'is-prepared' : ''}">
                                                                                <button type="button"
                                                                                        class="char-prep-toggle ${isPrep ? 'is-prepared' : ''}"
                                                                                        data-prep-uid="${escapeHtml(sp._uid)}"
                                                                                        aria-pressed="${isPrep}"
                                                                                        title="${isPrep ? 'Zauber nicht mehr vorbereiten' : 'Zauber vorbereiten'}">
                                                                                    ${isPrep ? '✓' : '○'}
                                                                                </button>
                                                                                <button type="button" class="char-spell-chip-btn" data-spell-uid="${escapeHtml(sp._uid)}">
                                                                                    <div>
                                                                                        <div class="char-spell-chip-name">${escapeHtml(sp.name)}</div>
                                                                                        <div class="char-spell-chip-meta">${escapeHtml(sp.resolved?.setters?.time || 'Details anzeigen')}</div>
                                                                                    </div>
                                                                                    <div class="char-item-badges">
                                                                                        ${metaTags.map((t) => `<span class="char-badge char-badge-prepared">${escapeHtml(t)}</span>`).join('')}
                                                                                    </div>
                                                                                </button>
                                                                                ${removeBtnHtml}
                                                                            </div>
                                                                        `;
                                                                    }

                                                                    return `
                                                                        <div class="char-spell-chip-wrap">
                                                                            <button type="button" class="char-spell-chip ${sp.alwaysPrepared ? 'is-always-prepared' : ''}" data-spell-uid="${escapeHtml(sp._uid)}">
                                                                                <div>
                                                                                    <div class="char-spell-chip-name">${escapeHtml(sp.name)}</div>
                                                                                    <div class="char-spell-chip-meta">${escapeHtml(sp.resolved?.setters?.time || 'Details anzeigen')}</div>
                                                                                </div>
                                                                                <div class="char-item-badges">
                                                                                    ${metaTags.map((t) => `<span class="char-badge ${t === 'Immer vorb.' ? 'char-badge-always-prepared' : 'char-badge-prepared'}">${escapeHtml(t)}</span>`).join('')}
                                                                                </div>
                                                                            </button>
                                                                            ${removeBtnHtml}
                                                                        </div>
                                                                    `;
                                                                })
                                                                .join('')}
                                                        </div>
                                                    `;
                                                          })
                                                          .join('')
                                            }
                                        </div>
                                      `;
                                  })
                                  .join('')
                    }
                </div>
            </section>

            <!-- 3. INVENTAR & ITEMS -->
            <section class="char-section ${isVisible('inventory') ? '' : 'hidden'}" data-section="inventory">
                <div class="char-card">
                    <div class="char-card-header-row">
                        <h2>Ausrüstung &amp; Inventar</h2>
                        <div style="display:flex; gap:0.45rem; flex-wrap:wrap;">
                            ${
                                options.onEditMeta
                                    ? `<button type="button" class="char-btn char-btn-light char-btn-sm" data-action="edit-meta">💰 Währung</button>`
                                    : ''
                            }
                            ${
                                options.onAddItem
                                    ? `<button type="button" class="char-btn char-btn-primary char-btn-sm" data-action="add-item">+ Gegenstand hinzufügen</button>`
                                    : ''
                            }
                        </div>
                    </div>
                    <div class="char-currency-bar">
                        <span class="char-coin-badge">PM: ${c.equipment.currency.pp}</span>
                        <span class="char-coin-badge">GM: ${c.equipment.currency.gp}</span>
                        <span class="char-coin-badge">EM: ${c.equipment.currency.ep}</span>
                        <span class="char-coin-badge">SM: ${c.equipment.currency.sp}</span>
                        <span class="char-coin-badge">KM: ${c.equipment.currency.cp}</span>
                        <span class="char-coin-badge" style="margin-left:auto;">Gewicht: ${String(c.equipment.totalWeightKg).replace('.', ',')} kg (${c.equipment.totalWeightLb} lb)</span>
                        <span class="char-coin-badge">Eingestimmt: ${c.equipment.attunedCount} / 3</span>
                    </div>

                    <div class="char-inventory-toolbar">
                        <input type="search" class="char-search-input" data-action="inv-search"
                               placeholder="Inventar durchsuchen (Name, Kategorie, Beschreibung)..."
                               value="${escapeHtml(state.inventoryQuery)}" />
                        <div class="char-filter-pills">
                            ${[
                                ['all', 'Alle'],
                                ['equipped', 'Ausgerüstet'],
                                ['magic', 'Magisch'],
                                ['attunement', 'Einstimmung']
                            ]
                                .map(
                                    ([key, label]) => `
                                <button type="button" class="char-filter-pill ${state.inventoryFilter === key ? 'active' : ''}" data-inv-filter="${key}">
                                    ${label}
                                </button>
                            `
                                )
                                .join('')}
                        </div>
                    </div>

                    <div class="char-item-list">
                        ${
                            getFilteredItems().length > 0
                                ? getFilteredItems()
                                      .map((item) =>
                                          renderItemRow(
                                              item,
                                              item._isNested && !state.inventoryQuery && state.inventoryFilter === 'all',
                                              { editable: Boolean(options.onEditItem) }
                                          )
                                      )
                                      .join('')
                                : '<p>Keine passenden Gegenstände gefunden. Tipp: Über „+ Gegenstand hinzufügen“ kannst du Items aus dem Kompendium oder als Freitext anlegen.</p>'
                        }
                    </div>
                </div>
            </section>

            <!-- 4. MERKMALE & STORY -->
            <section class="char-section ${isVisible('features') ? '' : 'hidden'}" data-section="features">
                <div class="char-card">
                    <h2>Merkmale, Talente &amp; Fähigkeiten</h2>
                    ${featureGroups
                        .map((grp) => {
                            const items = c.features.filter((f) => grp.types.includes(f.type));
                            if (items.length === 0) return '';
                            return `
                                <h3>${escapeHtml(grp.title)}</h3>
                                ${items
                                    .map((f) => {
                                        const sheetText = f.resolvedSheetText || f.resolved?.sheetText || '';
                                        const descHtml = f.resolved?.descriptionHtml || '';
                                        const showSheetBanner =
                                            sheetText &&
                                            !sheetText.includes('{{') &&
                                            sheetText !== (f.resolved?.plainDescription || '');
                                        const sheetBadges = [
                                            f.sheetAction ? `<span class="char-badge char-badge-slot">${escapeHtml(f.sheetAction)}</span>` : '',
                                            f.sheetUsage && !f.sheetUsage.includes('{{')
                                                ? `<span class="char-badge char-badge-prepared">${escapeHtml(f.sheetUsage)}</span>`
                                                : ''
                                        ]
                                            .filter(Boolean)
                                            .join(' ');
                                        const combined =
                                            (showSheetBanner
                                                ? `<p class="char-feature-sheet-note"><strong>Kurzregel:</strong> ${escapeHtml(sheetText)}</p>`
                                                : '') + (descHtml || (!showSheetBanner && sheetText ? `<p>${escapeHtml(sheetText)}</p>` : ''));
                                        return `
                                            <details class="char-feature-details">
                                                <summary>${escapeHtml(f.name)} <small style="font-weight:400; color:#666;">(${escapeHtml(f.resolved?.typeLabel || f.type)})</small>${sheetBadges ? ` ${sheetBadges}` : ''}</summary>
                                                <div>${combined || '<p><em>Kein Regeltext im DnD4Tyria-Katalog hinterlegt.</em></p>'}</div>
                                            </details>
                                        `;
                                    })
                                    .join('')}
                            `;
                        })
                        .join('')}
                </div>

                <div class="char-card">
                    <h2>Persönlichkeit, Erscheinung &amp; Hintergrundgeschichte</h2>
                    <div class="char-detail-meta-grid">
                        ${c.appearance.age ? `<div><strong>Alter:</strong> ${escapeHtml(c.appearance.age)}</div>` : ''}
                        ${c.appearance.height ? `<div><strong>Größe:</strong> ${escapeHtml(c.appearance.height)}</div>` : ''}
                        ${c.appearance.weight ? `<div><strong>Gewicht:</strong> ${escapeHtml(c.appearance.weight)}</div>` : ''}
                        ${c.appearance.eyes ? `<div><strong>Augen:</strong> ${escapeHtml(c.appearance.eyes)}</div>` : ''}
                        ${c.appearance.hair ? `<div><strong>Haare:</strong> ${escapeHtml(c.appearance.hair)}</div>` : ''}
                        ${c.appearance.skin ? `<div><strong>Haut:</strong> ${escapeHtml(c.appearance.skin)}</div>` : ''}
                        ${c.personality.organization ? `<div><strong>Organisation:</strong> ${escapeHtml(c.personality.organization)}</div>` : ''}
                    </div>
                    ${c.personality.traits ? `<p><strong>Persönlichkeitsmerkmale:</strong> ${escapeHtml(c.personality.traits)}</p>` : ''}
                    ${c.personality.ideals ? `<p><strong>Ideale:</strong> ${escapeHtml(c.personality.ideals)}</p>` : ''}
                    ${c.personality.bonds ? `<p><strong>Bindungen:</strong> ${escapeHtml(c.personality.bonds)}</p>` : ''}
                    ${c.personality.flaws ? `<p><strong>Makel:</strong> ${escapeHtml(c.personality.flaws)}</p>` : ''}
                    ${c.personality.trinket ? `<p><strong>Andenken:</strong> ${escapeHtml(c.personality.trinket)}</p>` : ''}
                    ${c.personality.allies ? `<p><strong>Verbündete:</strong> ${escapeHtml(c.personality.allies)}</p>` : ''}
                    ${c.personality.backstory ? `<h3>Hintergrundgeschichte</h3><p style="white-space:pre-line;">${escapeHtml(c.personality.backstory)}</p>` : ''}
                    ${c.personality.additionalFeatures ? `<h3>Zusätzliche Merkmale</h3><p style="white-space:pre-line;">${escapeHtml(c.personality.additionalFeatures)}</p>` : ''}
                    ${c.personality.quest ? `<h3>Aktuelle Quest</h3><p style="white-space:pre-line;">${escapeHtml(c.personality.quest)}</p>` : ''}
                    ${c.personality.notes ? `<h3>Notizen</h3><p style="white-space:pre-line;">${escapeHtml(c.personality.notes)}</p>` : ''}
                </div>
            </section>

            <!-- 5. VERTRAUTER / BEGLEITER -->
            <section class="char-section ${isVisible('companion') ? '' : 'hidden'}" data-section="companion">
                ${(() => {
                    const comp = c.companion;
                    if (!comp) {
                        return `
                            <div class="char-card">
                                <div class="char-card-header-row">
                                    <h2>🦉 Vertrauter / Begleiter</h2>
                                    ${
                                        options.onChooseCompanion
                                            ? `<button type="button" class="char-btn char-btn-primary" data-action="choose-companion">
                                                + Vertrauten wählen
                                               </button>`
                                            : ''
                                    }
                                </div>
                                <p style="color:#555; margin-bottom:0.5rem;">
                                    Aktuell ist kein Vertrauter oder Begleiter für <strong>${escapeHtml(m.name)}</strong> hinterlegt.
                                </p>
                                <p style="color:#666; font-size:0.88rem; margin:0;">
                                    ${
                                        c.capabilities?.hasPactOfTheChain
                                            ? '✨ <strong>Pakt der Kette erkannt:</strong> Neben allen regulären Vertrauten stehen auch <em>Schatten-Kobold</em>, <em>Fleischreißerin</em>, <em>Nebel-Wyrmling</em> und <em>Irrlicht</em> zur Auswahl.'
                                            : 'Über „+ Vertrauten wählen“ kannst du einen Vertrauten aus <code>d4t-companions.xml</code> hinzufügen, seine TP am Spieltisch verwalten und eine 3×3-Vertrautenkarte drucken.'
                                    }
                                </p>
                            </div>
                        `;
                    }

                    const compHp = typeof state.companionHp === 'number' ? state.companionHp : comp.maxHp;
                    const compHpRatio = comp.maxHp > 0 ? Math.max(0, Math.min(100, (compHp / comp.maxHp) * 100)) : 0;
                    const compHpBarClass = compHpRatio <= 25 ? 'is-critical' : compHpRatio <= 55 ? 'is-wounded' : '';
                    const inPocket = Boolean(state.companionInPocket);

                    return `
                        <div class="char-card char-companion-card ${inPocket ? 'is-pocket' : ''}">
                            <div class="char-companion-header">
                                <div class="char-companion-identity">
                                    <div class="char-companion-name-row">
                                        <h2 style="margin:0;">🦉 ${escapeHtml(comp.displayName)}</h2>
                                        <span class="char-badge char-badge-slot">${escapeHtml(comp.size)} · ${escapeHtml(comp.creatureType)}</span>
                                        <span class="char-badge">HG ${escapeHtml(comp.challenge)}</span>
                                        ${comp.isPactOfTheChain ? '<span class="char-badge char-badge-attuned">Pakt der Kette</span>' : comp.isFamiliar ? '<span class="char-badge char-badge-equipped">Vertrauter</span>' : ''}
                                    </div>
                                    <div class="char-companion-name-row" style="margin-top:0.25rem;">
                                        <label style="display:inline-flex; align-items:center; gap:0.4rem; font-size:0.85rem; color:#555;">
                                            <span>Eigenname:</span>
                                            <input type="text" class="char-companion-name-input" data-action="companion-name-input"
                                                   placeholder="Optionaler Spitzname…"
                                                   value="${escapeHtml(comp.customName || '')}" />
                                        </label>
                                    </div>
                                </div>

                                <div class="char-companion-actions-bar">
                                    <button type="button"
                                            class="char-companion-toggle-btn ${inPocket ? 'is-active' : ''}"
                                            data-action="toggle-companion-pocket"
                                            aria-pressed="${inPocket}">
                                        ${inPocket ? '✨ Aus Taschendimension rufen' : '🌀 In Taschendimension / Abwesend'}
                                    </button>
                                    ${
                                        options.onChooseCompanion
                                            ? `<button type="button" class="char-btn" data-action="choose-companion">🔄 Wechseln</button>`
                                            : ''
                                    }
                                    ${
                                        options.onRemoveCompanion
                                            ? `<button type="button" class="char-btn char-btn-danger" data-action="remove-companion" title="Vertrauten entfernen">🗑️ Entfernen</button>`
                                            : ''
                                    }
                                </div>
                            </div>

                            ${
                                inPocket
                                    ? `<div class="char-companion-pocket-banner">
                                        <span>🌀 <strong>In Taschendimension / Abwesend:</strong> ${escapeHtml(comp.customName || comp.name)} ist derzeit nicht auf dem Schlachtfeld.</span>
                                        <button type="button" class="char-btn char-btn-sm" data-action="toggle-companion-pocket">Wieder herbeirufen</button>
                                       </div>`
                                    : ''
                            }

                            <div class="char-companion-statblock">
                                <div class="char-combat-strip" style="margin-bottom:0.85rem;">
                                    <div class="char-stat-tile">
                                        <div class="char-stat-tile-label">Rüstungsklasse</div>
                                        <div class="char-stat-tile-val">${comp.ac}</div>
                                        <div class="char-stat-tile-sub">${escapeHtml(comp.acNote || 'RK')}</div>
                                    </div>
                                    <div class="char-stat-tile">
                                        <div class="char-stat-tile-label">Bewegung</div>
                                        <div class="char-stat-tile-val" style="font-size:1rem; padding-top:0.25rem;">${escapeHtml(comp.speeds.display)}</div>
                                        <div class="char-stat-tile-sub">Größe: ${escapeHtml(comp.size)}</div>
                                    </div>
                                    <div class="char-stat-tile">
                                        <div class="char-stat-tile-label">Übungsbonus</div>
                                        <div class="char-stat-tile-val">+${comp.proficiencyBonus}</div>
                                        <div class="char-stat-tile-sub">HG ${escapeHtml(comp.challenge)}</div>
                                    </div>
                                    <div class="char-stat-tile">
                                        <div class="char-stat-tile-label">Sinne</div>
                                        <div class="char-stat-tile-val" style="font-size:0.95rem; padding-top:0.28rem;">${escapeHtml(comp.senses || 'Normal')}</div>
                                        <div class="char-stat-tile-sub">Passive Wahrn. ${10 + (comp.skills.find((s) => s.id === 'perception')?.bonus ?? comp.abilities.wisdom?.modifier ?? 0)}</div>
                                    </div>
                                </div>

                                <!-- Touch-Stepper für aktuelle Begleiter-TP -->
                                <div class="char-companion-hp-strip">
                                    <div class="char-hp-numbers">
                                        <span>Begleiter-TP:</span>
                                        <input type="number" class="char-hp-input" data-action="companion-hp-input"
                                               value="${compHp}" min="0" max="${comp.maxHp * 2}" aria-label="Aktuelle Begleiter-Trefferpunkte" />
                                        <span>/ ${comp.maxHp}</span>
                                        ${comp.hpFormula ? `<small style="font-weight:400; color:#666;">(${escapeHtml(comp.hpFormula)})</small>` : ''}
                                    </div>
                                    <div class="char-companion-hp-controls">
                                        <button type="button" class="char-hp-btn dmg" data-comp-hp-delta="-5">-5</button>
                                        <button type="button" class="char-hp-btn dmg" data-comp-hp-delta="-1">-1</button>
                                        <button type="button" class="char-hp-btn heal" data-comp-hp-delta="1">+1</button>
                                        <button type="button" class="char-hp-btn heal" data-comp-hp-delta="5">+5</button>
                                        <button type="button" class="char-hp-btn" data-action="companion-hp-full">Voll</button>
                                    </div>
                                    <div class="char-hp-bar-track" style="flex:1 1 100%; margin:0.2rem 0 0;">
                                        <div class="char-hp-bar-fill ${compHpBarClass}" style="width:${compHpRatio}%;"></div>
                                    </div>
                                </div>

                                <!-- 6 Attribute des Begleiters -->
                                <div class="char-companion-abilities-mini">
                                    ${ABILITY_KEYS.map((k) => {
                                        const ab = comp.abilities?.[k];
                                        if (!ab) return '';
                                        return `
                                            <div class="char-comp-ab-chip">
                                                <span>${escapeHtml(ab.short)}</span>
                                                <strong>${ab.score}</strong>
                                                <small>${formatMod(ab.modifier)}</small>
                                            </div>
                                        `;
                                    }).join('')}
                                </div>

                                <div class="char-companion-meta-line">
                                    <span><strong>Gesinnung:</strong> ${escapeHtml(comp.alignment)}</span>
                                    <span><strong>Sprachen:</strong> ${escapeHtml(comp.languages)}</span>
                                    ${comp.skillsDisplay ? `<span><strong>Fertigkeiten:</strong> ${escapeHtml(comp.skillsDisplay)}</span>` : ''}
                                    ${comp.attackBonus ? `<span><strong>Angriffsbonus (Herr):</strong> +${comp.attackBonus}</span>` : ''}
                                    ${comp.damageBonus ? `<span><strong>Schadensbonus (Herr):</strong> +${comp.damageBonus}</span>` : ''}
                                </div>

                                <div class="char-companion-two-col">
                                    <div>
                                        <h3 style="margin-top:0;">Merkmale (${comp.traits.length})</h3>
                                        ${
                                            comp.traits.length > 0
                                                ? `<div class="char-companion-feature-list">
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
                                                   </div>`
                                                : '<p style="color:#666; font-style:italic;">Keine besonderen Merkmale.</p>'
                                        }
                                    </div>
                                    <div>
                                        <h3 style="margin-top:0;">Aktionen (${comp.actions.length})</h3>
                                        ${
                                            comp.actions.length > 0
                                                ? `<div class="char-companion-feature-list">
                                                    ${comp.actions
                                                        .map(
                                                            (a) => `
                                                        <div class="char-companion-feature-item">
                                                            <strong>${escapeHtml(a.name)}${a.sheetUsage ? ` <span class="char-badge char-badge-prepared">${escapeHtml(a.sheetUsage)}</span>` : ''}</strong>
                                                            <div>${a.descriptionHtml || `<p>${escapeHtml(a.plainDescription)}</p>`}</div>
                                                        </div>
                                                    `
                                                        )
                                                        .join('')}
                                                   </div>`
                                                : '<p style="color:#666; font-style:italic;">Keine Aktionen hinterlegt.</p>'
                                        }
                                    </div>
                                </div>

                                ${
                                    comp.descriptionHtml
                                        ? `<details class="char-feature-details" style="margin-top:0.85rem;">
                                            <summary>Hintergrund &amp; Beschreibung (${escapeHtml(comp.name)})</summary>
                                            <div>${comp.descriptionHtml}</div>
                                           </details>`
                                        : ''
                                }
                            </div>
                        </div>
                    `;
                })()}
            </section>

            <!-- Detail-Modal -->
            <div class="char-modal-backdrop hidden" role="dialog" aria-modal="true">
                <div class="char-modal">
                    <div class="char-modal-header">
                        <h3 class="char-modal-title">Details</h3>
                        <button type="button" class="char-modal-close" aria-label="Schließen">✕</button>
                    </div>
                    <div class="char-modal-body"></div>
                </div>
            </div>
        `;

        bindEvents();
    }

    function bindEvents() {
        container.querySelectorAll('[data-tab]').forEach((btn) => {
            btn.addEventListener('click', () => {
                state.activeTab = btn.dataset.tab;
                render();
            });
        });

        container.querySelector('[data-action="long-rest"]')?.addEventListener('click', () => {
            state.currentHp = character.combat.maxHp;
            state.tempHp = 0;
            state.usedSlots = {};
            // Bei einer Langen Rast werden mindestens die Hälfte der max. Trefferwürfel regeneriert
            for (const pool of character.combat.hitDicePools) {
                const used = state.usedHitDice[pool.die] || 0;
                const regain = Math.max(1, Math.floor(pool.count / 2));
                state.usedHitDice[pool.die] = Math.max(0, used - regain);
            }
            if (character.companion) {
                state.companionHp = character.companion.maxHp;
            }
            render();
        });

        container.querySelectorAll('[data-hd-index]').forEach((pip) => {
            pip.addEventListener('click', () => {
                const die = pip.dataset.hdDie;
                const idx = Number.parseInt(pip.dataset.hdIndex, 10);
                const max = Number.parseInt(pip.dataset.hdMax, 10);
                const currentUsed = state.usedHitDice[die] || 0;
                state.usedHitDice[die] = Math.min(max, idx < currentUsed ? idx : idx + 1);
                render();
            });
        });

        container.querySelectorAll('[data-hd-delta]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const die = btn.dataset.hdDie;
                const max = Number.parseInt(btn.dataset.hdMax, 10);
                const delta = Number.parseInt(btn.dataset.hdDelta, 10);
                const currentUsed = state.usedHitDice[die] || 0;
                // -1 bedeutet 1 Trefferwürfel verbrauchen (used + 1), +1 bedeutet 1 wiederherstellen (used - 1)
                state.usedHitDice[die] = Math.max(0, Math.min(max, currentUsed - delta));
                render();
            });
        });

        container.querySelectorAll('[data-hd-reset]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const die = btn.dataset.hdReset;
                state.usedHitDice[die] = 0;
                render();
            });
        });

        container.querySelectorAll('[data-hp-delta]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const delta = Number.parseInt(btn.dataset.hpDelta, 10);
                state.currentHp = Math.max(0, Math.min(character.combat.maxHp * 2, state.currentHp + delta));
                render();
            });
        });

        container.querySelector('[data-action="hp-full"]')?.addEventListener('click', () => {
            state.currentHp = character.combat.maxHp;
            render();
        });

        container.querySelector('[data-action="hp-input"]')?.addEventListener('change', (e) => {
            const val = Number.parseInt(e.target.value, 10);
            if (!Number.isNaN(val)) {
                state.currentHp = Math.max(0, val);
                render();
            }
        });

        container.querySelector('[data-action="temp-hp-input"]')?.addEventListener('change', (e) => {
            const val = Number.parseInt(e.target.value, 10);
            state.tempHp = Number.isNaN(val) ? 0 : Math.max(0, val);
        });

        container.querySelectorAll('[data-slot-key]').forEach((pip) => {
            pip.addEventListener('click', () => {
                const key = pip.dataset.slotKey;
                const idx = Number.parseInt(pip.dataset.slotIndex, 10);
                const currentUsed = state.usedSlots[key] || 0;
                state.usedSlots[key] = idx < currentUsed ? idx : idx + 1;
                render();
            });
        });

        const searchEl = container.querySelector('[data-action="inv-search"]');
        if (searchEl) {
            searchEl.addEventListener('input', (e) => {
                const pos = e.target.selectionStart;
                state.inventoryQuery = e.target.value;
                render();
                const newInput = container.querySelector('[data-action="inv-search"]');
                if (newInput) {
                    newInput.focus();
                    if (typeof pos === 'number') newInput.setSelectionRange(pos, pos);
                }
            });
        }

        container.querySelectorAll('[data-inv-filter]').forEach((btn) => {
            btn.addEventListener('click', () => {
                state.inventoryFilter = btn.dataset.invFilter;
                render();
            });
        });

        container.querySelector('[data-action="level-up"]')?.addEventListener('click', () => {
            options.onLevelUp?.();
        });
        container.querySelector('[data-action="open-selections"]')?.addEventListener('click', () => {
            options.onOpenSelections?.();
        });
        container.querySelectorAll('[data-action="edit-meta"]').forEach((btn) => {
            btn.addEventListener('click', () => options.onEditMeta?.());
        });
        container.querySelector('[data-action="open-inspector"]')?.addEventListener('click', () => {
            options.onOpenInspector?.();
        });
        container.querySelector('[data-action="print-sheet"]')?.addEventListener('click', () => {
            options.onPrint?.();
        });
        container.querySelector('[data-action="edit-level-hp"]')?.addEventListener('click', () => {
            options.onEditLevelHp?.();
        });
        container.querySelector('[data-action="add-spell"]')?.addEventListener('click', () => {
            options.onAddSpell?.();
        });
        container.querySelector('[data-action="add-item"]')?.addEventListener('click', () => {
            options.onAddItem?.();
        });

        // Vertrauter / Begleiter Events
        container.querySelectorAll('[data-action="choose-companion"]').forEach((btn) => {
            btn.addEventListener('click', () => options.onChooseCompanion?.());
        });
        container.querySelector('[data-action="remove-companion"]')?.addEventListener('click', () => {
            options.onRemoveCompanion?.();
        });
        container.querySelectorAll('[data-action="toggle-companion-pocket"]').forEach((btn) => {
            btn.addEventListener('click', () => {
                if (!character.companion) return;
                state.companionInPocket = !state.companionInPocket;
                character.companion.inPocketDimension = state.companionInPocket;
                options.onCompanionMetaChange?.({ inPocketDimension: state.companionInPocket });
                render();
            });
        });
        container.querySelector('[data-action="companion-name-input"]')?.addEventListener('change', (e) => {
            if (!character.companion) return;
            const nextName = String(e.target.value || '').trim();
            character.companion.customName = nextName;
            character.companion.displayName = nextName
                ? `${nextName} (${character.companion.name})`
                : character.companion.name;
            options.onCompanionMetaChange?.({ customName: nextName });
            render();
        });
        container.querySelectorAll('[data-comp-hp-delta]').forEach((btn) => {
            btn.addEventListener('click', () => {
                if (!character.companion) return;
                const delta = Number.parseInt(btn.dataset.compHpDelta, 10) || 0;
                state.companionHp = Math.max(0, Math.min(character.companion.maxHp * 2, (state.companionHp ?? character.companion.maxHp) + delta));
                render();
            });
        });
        container.querySelector('[data-action="companion-hp-full"]')?.addEventListener('click', () => {
            if (!character.companion) return;
            state.companionHp = character.companion.maxHp;
            render();
        });
        container.querySelector('[data-action="companion-hp-input"]')?.addEventListener('change', (e) => {
            if (!character.companion) return;
            const val = Number.parseInt(e.target.value, 10);
            state.companionHp = Number.isNaN(val) ? character.companion.maxHp : Math.max(0, Math.min(character.companion.maxHp * 2, val));
            render();
        });

        container.querySelectorAll('[data-remove-spell-uid]').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const spell = spellLookup.get(btn.dataset.removeSpellUid);
                if (spell) {
                    options.onRemoveSpell?.({ spell, spellcastingIndex: spell._scIndex });
                }
            });
        });

        container.querySelectorAll('[data-quick-equip]').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const item = itemLookup.get(btn.dataset.quickEquip);
                if (item) options.onQuickToggleEquip?.(item);
            });
        });

        container.querySelectorAll('[data-edit-item]').forEach((btn) => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const item = itemLookup.get(btn.dataset.editItem);
                if (item) options.onEditItem?.(item);
            });
        });

        container.querySelectorAll('[data-item-uid]').forEach((row) => {
            row.addEventListener('click', (e) => {
                if (e.target.closest('button')) return;
                const item = itemLookup.get(row.dataset.itemUid);
                if (item) openDetailModal(item.displayName, renderItemModalContent(item));
            });
        });

        container.querySelectorAll('[data-spell-uid]').forEach((chip) => {
            chip.addEventListener('click', () => {
                const spell = spellLookup.get(chip.dataset.spellUid);
                if (spell) openDetailModal(spell.name, renderSpellCardContent(spell));
            });
        });

        container.querySelectorAll('[data-prep-uid]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const uid = btn.dataset.prepUid;
                const nextPrepared = !state.preparedSpells[uid];
                state.preparedSpells[uid] = nextPrepared;
                const spell = spellLookup.get(uid);
                if (spell) {
                    spell.prepared = nextPrepared;
                    options.onPreparedSpellChange?.({
                        spell,
                        spellcastingIndex: spell._scIndex,
                        prepared: nextPrepared
                    });
                }
                render();
            });
        });

        container.querySelectorAll('[data-action="toggle-only-prepared"]').forEach((btn) => {
            btn.addEventListener('click', () => {
                state.onlyPreparedSpells = !state.onlyPreparedSpells;
                render();
            });
        });

        container.querySelector('.char-modal-close')?.addEventListener('click', closeDetailModal);
        container.querySelector('.char-modal-backdrop')?.addEventListener('click', (e) => {
            if (e.target === e.currentTarget) closeDetailModal();
        });
    }

    render();
}
