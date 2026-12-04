/**
 * DnD4Tyria Encounter-Renderer (Live-Ansicht für Tablet)
 *
 * Rendert ein <encounter>-Element (eigenständige Datei oder eingebettet in einer Szene)
 * inklusive Umgebungsbedingungen, Sonderregeln, Lair Actions, Taktik sowie
 * aufgelöster Statblocks (im XSLT-Stil) und clientseitigem TP-/Zustands-Tracker.
 */

import { parseBaseHp, parseStatblockElement, parseXmlString } from './bestiaryLoader.js';
import { renderSpell } from './renderers/import-spell-renderer.js';

const SPELLS_XML_URL = new URL('../de/aurora/d4t-spells.xml', import.meta.url).href;
let cachedSpellsDocPromise = null;

const STANDARD_CONDITIONS = [
    'Betäubt',
    'Liegend',
    'Vergiftet',
    'Verängstigt',
    'Gelähmt',
    'Bezaubert',
    'Blind',
    'Konz.',
    'Markiert'
];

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

/**
 * Formatiert mehrzeiligen XML-Text sauber für HTML (Absätze + Aufzählungszeilen).
 * @param {string} rawText
 * @returns {string}
 */
export function formatRichText(rawText) {
    if (!rawText) return '';
    const lines = String(rawText)
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);

    if (lines.length === 0) return '';

    let html = '';
    let inList = false;

    for (const line of lines) {
        if (line.startsWith('•') || line.startsWith('- ')) {
            if (!inList) {
                html += '<ul class="enc-list">';
                inList = true;
            }
            const cleanItem = line.replace(/^[•-]\s*/, '');
            html += `<li>${escapeHtml(cleanItem)}</li>`;
        } else {
            if (inList) {
                html += '</ul>';
                inList = false;
            }
            html += `<p>${escapeHtml(line)}</p>`;
        }
    }

    if (inList) {
        html += '</ul>';
    }
    return html;
}

function getDirectChild(parent, tagName) {
    if (!parent) return null;
    return Array.from(parent.children).find((child) => child.tagName === tagName) || null;
}

function getDirectChildren(parent, tagName) {
    if (!parent) return [];
    return Array.from(parent.children).filter((child) => child.tagName === tagName);
}

async function getSpellsDocIfNeeded(monsterRefs, inlineNpcs, statblocksMap) {
    const needsMonsterSpells = monsterRefs.some((ref) => {
        const sb = statblocksMap.get(ref.id);
        return sb && sb.spellcasting && sb.spellcasting.spells.length > 0;
    });
    const needsNpcSpells = inlineNpcs.some(
        ({ statblock }) => statblock.spellcasting && statblock.spellcasting.spells.length > 0
    );
    if (!needsMonsterSpells && !needsNpcSpells) return null;

    if (!cachedSpellsDocPromise) {
        cachedSpellsDocPromise = fetch(SPELLS_XML_URL)
            .then((res) => (res.ok ? res.text() : Promise.reject(new Error(`HTTP ${res.status}`))))
            .then((text) => parseXmlString(text, SPELLS_XML_URL))
            .catch((err) => {
                console.warn('[EncounterRenderer] Zauber-XML konnte nicht geladen werden:', err);
                return null;
            });
    }
    return cachedSpellsDocPromise;
}

/**
 * Parst die Metadaten, Taktik-Blöcke und Monster-Referenzen aus einem <encounter>-Knoten.
 * @param {Element} encounterEl
 * @returns {object}
 */
export function parseEncounterElement(encounterEl) {
    const id = encounterEl.getAttribute('id') || 'encounter';
    const title = encounterEl.getAttribute('title') || 'Unbenannter Encounter';
    const difficulty = encounterEl.getAttribute('difficulty') || '';
    const recommendedLevel = encounterEl.getAttribute('recommended_level') || '';
    const adventure = encounterEl.getAttribute('adventure') || '';
    const campaign = encounterEl.getAttribute('campaign') || '';

    const introEl = getDirectChild(encounterEl, 'intro');
    const intro = introEl ? introEl.textContent.trim() : '';

    const envEl = getDirectChild(encounterEl, 'environment');
    let environment = null;
    if (envEl) {
        const terrain = getDirectChild(envEl, 'terrain')?.textContent.trim() || '';
        const lighting = getDirectChild(envEl, 'lighting')?.textContent.trim() || '';
        const hazard = getDirectChild(envEl, 'hazard')?.textContent.trim() || '';
        const plain = !terrain && !lighting && !hazard ? envEl.textContent.trim() : '';
        if (terrain || lighting || hazard || plain) {
            environment = { terrain, lighting, hazard, plain };
        }
    }

    const specialRulesEl = getDirectChild(encounterEl, 'special_rules');
    const specialRules = getDirectChildren(specialRulesEl, 'rule').map((ruleEl) => ({
        title: ruleEl.getAttribute('title') || 'Sonderregel',
        trigger: ruleEl.getAttribute('trigger') || '',
        description: ruleEl.textContent.trim()
    }));

    const lairEl = getDirectChild(encounterEl, 'lair_actions');
    const lairActions = lairEl
        ? {
              initiative: lairEl.getAttribute('initiative') || '20',
              description: lairEl.textContent.trim()
          }
        : null;

    const tacticsEl = getDirectChild(encounterEl, 'tactics');
    const tactics = tacticsEl ? tacticsEl.textContent.trim() : '';

    const monstersEl = getDirectChild(encounterEl, 'encounter_monsters');
    const monsterRefs = getDirectChildren(monstersEl, 'monster_ref').map((refEl, idx) => {
        const parsedCount = Number.parseInt(refEl.getAttribute('count') || '1', 10);
        const hpOverrideRaw = refEl.getAttribute('hp_override')?.trim() || '';
        const hpOverrideNum = hpOverrideRaw ? parseBaseHp(hpOverrideRaw) : null;
        return {
            key: `${refEl.getAttribute('id') || 'unknown'}__${idx}`,
            id: refEl.getAttribute('id')?.trim() || '',
            count: Number.isFinite(parsedCount) && parsedCount > 0 ? parsedCount : 1,
            alias: refEl.getAttribute('alias')?.trim() || '',
            hpOverrideRaw,
            hpOverride: hpOverrideNum
        };
    });

    const npcsEl = getDirectChild(encounterEl, 'encounter_npcs');
    const inlineNpcs = getDirectChildren(npcsEl, 'statblock').map((sbEl, idx) => {
        const statblock = parseStatblockElement(sbEl, { sourceFile: 'encounter_npcs' });
        const parsedCount = Number.parseInt(sbEl.getAttribute('count') || '1', 10);
        const hpOverrideRaw = sbEl.getAttribute('hp_override')?.trim() || '';
        const hpOverrideNum = hpOverrideRaw ? parseBaseHp(hpOverrideRaw) : null;
        return {
            ref: {
                key: `npc__${statblock.id || 'inline'}__${idx}`,
                id: statblock.id,
                count: Number.isFinite(parsedCount) && parsedCount > 0 ? parsedCount : 1,
                alias: sbEl.getAttribute('alias')?.trim() || '',
                hpOverrideRaw,
                hpOverride: hpOverrideNum,
                isInlineNpc: true
            },
            statblock
        };
    });

    return {
        id,
        title,
        difficulty,
        recommendedLevel,
        adventure,
        campaign,
        intro,
        environment,
        specialRules,
        lairActions,
        tactics,
        monsterRefs,
        inlineNpcs
    };
}

function renderOptionalMetaLine(label, value, cssClass = 'statblock-saves') {
    if (!value) return '';
    const itemClass = cssClass === 'statblock-skills' ? 'statblock-skill' : 'statblock-save';
    return `
        <div class="${cssClass} statblock-section">
            <div class="${itemClass}">
                <strong>${escapeHtml(label)}</strong>: ${escapeHtml(value)}
            </div>
        </div>
    `;
}

function renderSpellcastingSection(spellcasting, spellsDoc) {
    if (!spellcasting || spellcasting.spells.length === 0) return '';

    const levels = [];
    const seen = new Set();
    for (const sp of spellcasting.spells) {
        if (!seen.has(sp.level)) {
            seen.add(sp.level);
            levels.push(sp.level);
        }
    }

    const slotsByLevel = new Map(spellcasting.slots.map((s) => [s.level, s.count]));

    const levelBlocks = levels
        .map((lvl) => {
            const slotCount = slotsByLevel.get(lvl);
            const title =
                lvl === '0'
                    ? 'Zaubertricks'
                    : `Zaubergrad ${escapeHtml(lvl)}${slotCount ? ` (Plätze: ${escapeHtml(slotCount)})` : ''}`;
            const spellsInLevel = spellcasting.spells.filter((s) => s.level === lvl);

            const renderedSpells = spellsInLevel
                .map((sp) => {
                    if (spellsDoc && sp.id) {
                        const spellNode = spellsDoc.querySelector(`element[id="${CSS.escape(sp.id)}"]`);
                        if (spellNode) {
                            return renderSpell(spellNode);
                        }
                    }
                    return `<p class="statblock-spell-fallback"><strong>${escapeHtml(sp.name || sp.id)}</strong></p>`;
                })
                .join('');

            return `
                <details class="spell-level">
                    <summary>${title}</summary>
                    <div class="spell-level-list">${renderedSpells}</div>
                </details>
            `;
        })
        .join('');

    return `
        <details class="statblock-section">
            <summary>Zauber</summary>
            ${levelBlocks}
        </details>
    `;
}

function renderLegendarySection(legendary) {
    if (!legendary) return '';
    const blocks = [];

    if (legendary.resistances?.length) {
        blocks.push(
            legendary.resistances
                .map(
                    (res) =>
                        `<p><strong>Legendäre Resistenz${res.uses ? ` (${escapeHtml(res.uses)}/Tag)` : ''}.</strong> ${escapeHtml(res.description)}</p>`
                )
                .join('')
        );
    }

    if (legendary.actions) {
        if (legendary.actions.intro) {
            blocks.push(`<p class="statblock-legendary-intro">${escapeHtml(legendary.actions.intro)}</p>`);
        }
        if (legendary.actions.items?.length) {
            blocks.push(
                legendary.actions.items
                    .map((act) => {
                        const costLabel = act.cost && act.cost !== '1' ? ` (Kosten: ${escapeHtml(act.cost)} Aktionen)` : '';
                        return `<p><strong>${escapeHtml(act.name)}${costLabel}.</strong> ${escapeHtml(act.description)}</p>`;
                    })
                    .join('')
            );
        }
    }

    return `
        <details class="statblock-section">
            <summary>Legendäre Aktionen &amp; Resistenzen</summary>
            ${blocks.join('')}
        </details>
    `;
}

function renderInstanceTracker(ref, maxHp, storageKeyPrefix, fallbackName = 'Instanz') {
    const instancesHtml = [];
    for (let i = 1; i <= ref.count; i++) {
        const instanceId = `${storageKeyPrefix}::${ref.key}::${i}`;
        const baseLabel = ref.alias || fallbackName;
        const label = ref.count > 1 ? `${baseLabel} #${i}` : baseLabel;

        const hpKnown = Number.isFinite(maxHp) && maxHp > 0;
        const effectiveMax = hpKnown ? maxHp : 0;

        instancesHtml.push(`
            <div class="tracker-instance" data-instance-id="${escapeHtml(instanceId)}" data-max-hp="${effectiveMax}">
                <div class="tracker-instance-top">
                    <span class="tracker-instance-name">${escapeHtml(label)}</span>
                    <div class="tracker-hp-readout">
                        <input
                            type="number"
                            class="tracker-hp-input"
                            aria-label="Aktuelle TP für ${escapeHtml(label)}"
                            value="${effectiveMax}"
                            min="0"
                        />
                        <span class="tracker-hp-max">/ ${hpKnown ? effectiveMax : '?'} TP</span>
                    </div>
                </div>
                ${
                    hpKnown
                        ? `<div class="tracker-hp-bar-track" aria-hidden="true">
                               <div class="tracker-hp-bar-fill" style="width: 100%;"></div>
                           </div>`
                        : ''
                }
                <div class="tracker-controls">
                    <div class="tracker-hp-buttons">
                        <button type="button" class="hp-btn hp-dmg" data-delta="-10">-10</button>
                        <button type="button" class="hp-btn hp-dmg" data-delta="-5">-5</button>
                        <button type="button" class="hp-btn hp-dmg" data-delta="-1">-1</button>
                        <button type="button" class="hp-btn hp-heal" data-delta="1">+1</button>
                        <button type="button" class="hp-btn hp-heal" data-delta="5">+5</button>
                        <button type="button" class="hp-btn hp-heal" data-delta="10">+10</button>
                    </div>
                </div>
                <div class="tracker-conditions" role="group" aria-label="Zustände für ${escapeHtml(label)}">
                    ${STANDARD_CONDITIONS.map(
                        (cond) =>
                            `<button type="button" class="condition-chip" data-condition="${escapeHtml(cond)}" aria-pressed="false">${escapeHtml(cond)}</button>`
                    ).join('')}
                </div>
            </div>
        `);
    }

    return `
        <div class="statblock-tracker statblock-section">
            <div class="tracker-header">
                <strong>Instanz-Tracker (${ref.count}×)</strong>
                ${ref.hpOverrideRaw ? `<span class="tracker-override-badge">TP-Override: ${escapeHtml(ref.hpOverrideRaw)}</span>` : ''}
            </div>
            <div class="tracker-instances-list">
                ${instancesHtml.join('')}
            </div>
        </div>
    `;
}

/**
 * Rendert einen Statblock im klassischen DnD4Tyria-XSLT-Layout plus Encounter-Tracker.
 */
function renderEncounterStatblockCard(ref, statblock, spellsDoc, storageKeyPrefix) {
    if (!statblock) {
        return `
            <article class="statblock statblock-missing">
                <div class="statblock-header">Fehlender Statblock</div>
                <div class="statblock-section">
                    <p>Die Monster-ID <code>${escapeHtml(ref.id)}</code> wurde in keinem im Bestiarium-Manifest gelisteten Cluster gefunden.</p>
                </div>
            </article>
        `;
    }

    const displayName = ref.alias || statblock.name;
    const showOriginalName = ref.alias && ref.alias !== statblock.name;
    const maxHp = ref.hpOverride ?? statblock.meta.hpBase;
    const hpDisplay = ref.hpOverrideRaw
        ? `${ref.hpOverrideRaw} (Basis: ${statblock.meta.hp})`
        : statblock.meta.hp;

    const savesText = statblock.saves.map((s) => `${s.ability} ${s.bonus}`).join(', ');
    const skillsText = statblock.skills.map((s) => `${s.name} ${s.bonus}`).join(', ');

    const abilitiesHtml = statblock.abilities
        .map(
            (ab) => `
            <div class="statblock-ability">
                <strong>${escapeHtml(ab.name)}</strong><br/>
                ${escapeHtml(ab.score)} (${escapeHtml(ab.bonus)})
            </div>`
        )
        .join('');

    const traitsHtml =
        statblock.traits.length > 0
            ? `<details class="statblock-section">
                   <summary>Eigenschaften</summary>
                   ${statblock.traits
                       .map((t) => `<p><strong>${escapeHtml(t.name)}.</strong> ${formatRichTextInline(t.description)}</p>`)
                       .join('')}
               </details>`
            : '';

    const attacksHtml =
        statblock.attacks.length > 0
            ? `<details class="statblock-section">
                   <summary>Angriffe</summary>
                   ${statblock.attacks
                       .map(
                           (atk) => `
                       <p>
                           <strong>${escapeHtml(atk.name)}.</strong>
                           ${escapeHtml(atk.type)}, ${escapeHtml(atk.bonus)}, Reichweite ${escapeHtml(atk.range)},
                           ${escapeHtml(atk.target)}, ${escapeHtml(atk.damage)}
                       </p>`
                       )
                       .join('')}
               </details>`
            : '';

    const actionsHtml =
        statblock.actions.length > 0
            ? `<details class="statblock-section">
                   <summary>Aktionen</summary>
                   ${statblock.actions
                       .map((act) => `<p><strong>${escapeHtml(act.name)}.</strong> ${formatRichTextInline(act.description)}</p>`)
                       .join('')}
               </details>`
            : '';

    const reactionsHtml =
        statblock.reactions.length > 0
            ? `<details class="statblock-section">
                   <summary>Reaktionen</summary>
                   ${statblock.reactions
                       .map((r) => `<p><strong>${escapeHtml(r.name)}.</strong> ${formatRichTextInline(r.description)}</p>`)
                       .join('')}
               </details>`
            : '';

    return `
        <article class="statblock encounter-statblock${ref.isInlineNpc ? ' encounter-statblock-npc' : ''}" data-monster-id="${escapeHtml(statblock.id)}">
            <div class="statblock-header">
                <div class="statblock-header-main">
                    <span class="statblock-title">${escapeHtml(displayName)}</span>
                    ${showOriginalName ? `<span class="statblock-subtitle">Basis: ${escapeHtml(statblock.name)}</span>` : ''}
                </div>
                <div class="statblock-header-badges">
                    ${ref.isInlineNpc ? '<span class="statblock-badge">NPC</span>' : ''}
                    ${ref.count > 1 ? `<span class="statblock-badge">${ref.count}×</span>` : ''}
                    ${statblock.meta.challenge ? `<span class="statblock-badge">HG ${escapeHtml(statblock.meta.challenge)}</span>` : ''}
                    ${statblock.meta.initiative ? `<span class="statblock-badge">Ini ${escapeHtml(statblock.meta.initiative)}</span>` : ''}
                </div>
            </div>

            ${renderInstanceTracker(ref, maxHp, storageKeyPrefix, statblock.name)}

            <details class="statblock-section">
                <summary>Allgemeines</summary>
                <div><strong>Größe</strong>: ${escapeHtml(statblock.meta.size)}</div>
                <div><strong>Typ</strong>: ${escapeHtml(statblock.meta.type)}</div>
                <div><strong>Ausrichtung</strong>: ${escapeHtml(statblock.meta.alignment)}</div>
                <div><strong>Sprachen</strong>: ${escapeHtml(statblock.meta.languages)}</div>
                <div><strong>HG</strong>: ${escapeHtml(statblock.meta.challenge)}</div>
                ${statblock.meta.initiative ? `<div><strong>Initiative</strong>: ${escapeHtml(statblock.meta.initiative)}</div>` : ''}
            </details>

            <div class="statblock-meta statblock-section">
                <div class="statblock-meta-item"><strong>RK</strong>: ${escapeHtml(statblock.meta.ac)}</div>
                <div class="statblock-meta-item"><strong>TP</strong>: ${escapeHtml(hpDisplay)}</div>
                <div class="statblock-meta-item"><strong>Bewegung</strong>: ${escapeHtml(statblock.meta.speed)}</div>
                ${
                    statblock.spellcasting
                        ? `
                    <div class="statblock-meta-item"><strong>Zauberattr</strong>: ${escapeHtml(statblock.spellcasting.stat)}</div>
                    <div class="statblock-meta-item"><strong>Zauber-SG</strong>: ${escapeHtml(statblock.spellcasting.saveDC)}</div>
                    <div class="statblock-meta-item"><strong>Zauberbonus</strong>: ${escapeHtml(statblock.spellcasting.attackBonus)}</div>`
                        : ''
                }
            </div>

            <div class="statblock-abilities statblock-section">
                ${abilitiesHtml}
            </div>

            ${renderOptionalMetaLine('Sinne', statblock.meta.senses)}
            ${renderOptionalMetaLine('Empfindlichkeiten', statblock.meta.vulnerabilities)}
            ${renderOptionalMetaLine('Resistent', statblock.meta.resistances)}
            ${renderOptionalMetaLine('Immun (Schaden)', statblock.meta.immunities)}
            ${renderOptionalMetaLine('Immun (Zustand)', statblock.meta.conditionImmunities)}
            ${renderOptionalMetaLine('Rettungswürfe', savesText)}
            ${renderOptionalMetaLine('Fertigkeiten', skillsText, 'statblock-skills')}

            ${traitsHtml}
            ${attacksHtml}
            ${renderSpellcastingSection(statblock.spellcasting, spellsDoc)}
            ${actionsHtml}
            ${reactionsHtml}
            ${renderLegendarySection(statblock.legendary)}
        </article>
    `;
}

function formatRichTextInline(rawText) {
    return escapeHtml(rawText || '').replace(/\r?\n/g, '<br/>');
}

function renderEnvironmentCard(env) {
    if (!env) return '';
    let body = '';
    if (env.plain) {
        body = formatRichText(env.plain);
    } else {
        const parts = [];
        if (env.terrain) {
            parts.push(`<div class="env-item"><strong>Gelände &amp; Deckung:</strong> ${formatRichText(env.terrain)}</div>`);
        }
        if (env.lighting) {
            parts.push(`<div class="env-item"><strong>Beleuchtung &amp; Sicht:</strong> ${formatRichText(env.lighting)}</div>`);
        }
        if (env.hazard) {
            parts.push(`<div class="env-item env-hazard"><strong>Gefahrenzone:</strong> ${formatRichText(env.hazard)}</div>`);
        }
        body = parts.join('');
    }

    return `
        <details class="enc-card enc-card-environment enc-collapsible">
            <summary class="enc-card-summary">
                <span class="enc-card-title">Umgebung</span>
            </summary>
            <div class="enc-card-body">${body}</div>
        </details>
    `;
}

function renderSpecialRulesCard(rules) {
    if (!rules || rules.length === 0) return '';
    const items = rules
        .map(
            (rule) => `
            <div class="enc-rule-item">
                <div class="enc-rule-header">
                    <h3 class="enc-rule-title">${escapeHtml(rule.title)}</h3>
                    ${rule.trigger ? `<span class="enc-trigger-badge">${escapeHtml(rule.trigger)}</span>` : ''}
                </div>
                <div class="enc-rule-body">${formatRichText(rule.description)}</div>
            </div>`
        )
        .join('');

    return `
        <details class="enc-card enc-card-rules enc-collapsible">
            <summary class="enc-card-summary">
                <span class="enc-card-title">Sonderregeln &amp; Dynamiken (${rules.length})</span>
            </summary>
            <div class="enc-card-body enc-rules-list">${items}</div>
        </details>
    `;
}

function renderLairActionsCard(lairActions) {
    if (!lairActions || !lairActions.description) return '';
    return `
        <section class="enc-card enc-card-lair" role="region" aria-label="Lair Actions">
            <div class="enc-lair-header">
                <h2 class="enc-card-title">Lair Actions</h2>
                <span class="enc-init-badge">Initiative ${escapeHtml(lairActions.initiative)}</span>
            </div>
            <div class="enc-card-body">${formatRichText(lairActions.description)}</div>
        </section>
    `;
}

function renderTacticsCard(tactics) {
    if (!tactics) return '';
    return `
        <details class="enc-card enc-card-tactics enc-collapsible">
            <summary class="enc-card-summary">
                <span class="enc-card-title">Taktik &amp; Zielpriorisierung</span>
            </summary>
            <div class="enc-card-body">${formatRichText(tactics)}</div>
        </details>
    `;
}

/**
 * Erzeugt das vollständige HTML eines Encounters und liefert ein Setup-Objekt für Interaktivität.
 * @param {Element} encounterEl
 * @param {Map<string, object>} statblocksMap
 * @param {{ fileLabel?: string }} [options]
 * @returns {Promise<{ html: string, encounter: object, storageKey: string }>}
 */
export async function buildEncounterMarkup(encounterEl, statblocksMap, options = {}) {
    const encounter = parseEncounterElement(encounterEl);
    const spellsDoc = await getSpellsDocIfNeeded(encounter.monsterRefs, encounter.inlineNpcs, statblocksMap);
    const storageKey = `d4t_enc_${encounter.id}_${options.fileLabel || 'inline'}`;

    const metaBadges = [
        encounter.difficulty ? `<span class="enc-badge enc-badge-diff">${escapeHtml(encounter.difficulty)}</span>` : '',
        encounter.recommendedLevel ? `<span class="enc-badge">Stufe ${escapeHtml(encounter.recommendedLevel)}</span>` : '',
        encounter.adventure ? `<span class="enc-badge">${escapeHtml(encounter.adventure)}</span>` : '',
        encounter.campaign ? `<span class="enc-badge">${escapeHtml(encounter.campaign)}</span>` : ''
    ]
        .filter(Boolean)
        .join('');

    const monsterCardsHtml = encounter.monsterRefs
        .map((ref) => renderEncounterStatblockCard(ref, statblocksMap.get(ref.id), spellsDoc, storageKey))
        .join('');

    const npcCardsHtml = encounter.inlineNpcs
        .map((npc) => renderEncounterStatblockCard(npc.ref, npc.statblock, spellsDoc, storageKey))
        .join('');

    const html = `
        <div class="encounter-view" data-encounter-id="${escapeHtml(encounter.id)}">
            <header class="enc-header">
                <div class="enc-header-top">
                    <div>
                        <h1 class="enc-title">${escapeHtml(encounter.title)}</h1>
                        ${metaBadges ? `<div class="enc-badges">${metaBadges}</div>` : ''}
                    </div>
                    <div class="enc-toolbar">
                        ${
                            encounter.lairActions
                                ? `<span class="enc-lair-pill" title="Auf Initiative ${escapeHtml(encounter.lairActions.initiative)} auslösen">⚡ Lair Action: Ini ${escapeHtml(encounter.lairActions.initiative)}</span>`
                                : ''
                        }
                        <button type="button" class="enc-btn" data-action="toggle-details">Alle Statblock-Details</button>
                        <button type="button" class="enc-btn enc-btn-danger" data-action="reset-tracker">Tracker zurücksetzen</button>
                    </div>
                </div>
                ${
                    encounter.intro
                        ? `<details class="enc-intro">
                               <summary>Szenen-Kontext (Intro)</summary>
                               <div class="enc-intro-body">${formatRichText(encounter.intro)}</div>
                           </details>`
                        : ''
                }
            </header>

            <section class="enc-briefing-grid" aria-label="Encounter-Sonderregeln und Umgebung">
                ${renderLairActionsCard(encounter.lairActions)}
                ${renderSpecialRulesCard(encounter.specialRules)}
                ${renderEnvironmentCard(encounter.environment)}
                ${renderTacticsCard(encounter.tactics)}
            </section>

            <section class="enc-monsters-section" aria-label="Beteiligte Kreaturen und Tracker">
                <h2 class="enc-section-heading">Beteiligte Einheiten &amp; Kampf-Tracker</h2>
                <div class="enc-statblocks-grid">
                    ${monsterCardsHtml || '<p>Keine Monster in diesem Encounter hinterlegt.</p>'}
                </div>
            </section>

            ${
                npcCardsHtml
                    ? `<section class="enc-npcs-section" aria-label="Kampagnenspezifische Encounter-NPCs">
                           <h2 class="enc-section-heading">Encounter-NPCs (${encounter.inlineNpcs.length})</h2>
                           <div class="enc-statblocks-grid">
                               ${npcCardsHtml}
                           </div>
                       </section>`
                    : ''
            }
        </div>
    `;

    return { html, encounter, storageKey };
}

function loadTrackerState(storageKey) {
    try {
        const raw = sessionStorage.getItem(storageKey);
        return raw ? JSON.parse(raw) : {};
    } catch {
        return {};
    }
}

function saveTrackerState(storageKey, state) {
    try {
        sessionStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
        // Ignorieren, falls sessionStorage blockiert ist
    }
}

const containerAbortControllers = new WeakMap();

/**
 * Bindet Event-Listener für TP-Buttons, Direkteingabe, Zustände und Persistenz.
 * @param {HTMLElement} container
 * @param {string} storageKey
 */
export function attachEncounterInteractions(container, storageKey) {
    const previousController = containerAbortControllers.get(container);
    if (previousController) {
        previousController.abort();
    }
    const controller = new AbortController();
    containerAbortControllers.set(container, controller);
    const { signal } = controller;

    const state = loadTrackerState(storageKey);

    const updateInstanceVisuals = (instanceEl, hpValue, activeConditions) => {
        const maxHp = Number.parseInt(instanceEl.dataset.maxHp || '0', 10);
        const input = instanceEl.querySelector('.tracker-hp-input');
        const barFill = instanceEl.querySelector('.tracker-hp-bar-fill');

        const clampedHp = Math.max(0, Number.isFinite(hpValue) ? hpValue : 0);
        if (input) input.value = String(clampedHp);

        instanceEl.classList.toggle('is-defeated', clampedHp <= 0 && maxHp > 0);

        if (barFill && maxHp > 0) {
            const pct = Math.max(0, Math.min(100, Math.round((clampedHp / maxHp) * 100)));
            barFill.style.width = `${pct}%`;
            barFill.classList.toggle('is-bloodied', pct > 0 && pct <= 50);
            barFill.classList.toggle('is-critical', pct > 0 && pct <= 25);
        }

        const condSet = new Set(activeConditions || []);
        instanceEl.querySelectorAll('.condition-chip').forEach((chip) => {
            const active = condSet.has(chip.dataset.condition);
            chip.classList.toggle('is-active', active);
            chip.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
    };

    // Gespeicherten Zustand wiederherstellen
    container.querySelectorAll('.tracker-instance').forEach((instanceEl) => {
        const id = instanceEl.dataset.instanceId;
        const maxHp = Number.parseInt(instanceEl.dataset.maxHp || '0', 10);
        const saved = state[id];
        if (saved) {
            updateInstanceVisuals(instanceEl, saved.hp ?? maxHp, saved.conditions || []);
        } else {
            updateInstanceVisuals(instanceEl, maxHp, []);
        }
    });

    const persistInstance = (instanceEl) => {
        const id = instanceEl.dataset.instanceId;
        const input = instanceEl.querySelector('.tracker-hp-input');
        const hp = Number.parseInt(input?.value || '0', 10);
        const conditions = Array.from(instanceEl.querySelectorAll('.condition-chip.is-active')).map(
            (btn) => btn.dataset.condition
        );
        state[id] = { hp: Number.isFinite(hp) ? hp : 0, conditions };
        saveTrackerState(storageKey, state);
    };

    container.addEventListener('click', (event) => {
        const hpBtn = event.target.closest('.hp-btn');
        if (hpBtn) {
            const instanceEl = hpBtn.closest('.tracker-instance');
            const input = instanceEl?.querySelector('.tracker-hp-input');
            if (!instanceEl || !input) return;

            const delta = Number.parseInt(hpBtn.dataset.delta || '0', 10);
            const current = Number.parseInt(input.value || '0', 10);
            const next = Math.max(0, (Number.isFinite(current) ? current : 0) + delta);
            const activeConds = Array.from(instanceEl.querySelectorAll('.condition-chip.is-active')).map(
                (c) => c.dataset.condition
            );
            updateInstanceVisuals(instanceEl, next, activeConds);
            persistInstance(instanceEl);
            return;
        }

        const condBtn = event.target.closest('.condition-chip');
        if (condBtn) {
            const instanceEl = condBtn.closest('.tracker-instance');
            if (!instanceEl) return;
            const willActivate = !condBtn.classList.contains('is-active');
            condBtn.classList.toggle('is-active', willActivate);
            condBtn.setAttribute('aria-pressed', willActivate ? 'true' : 'false');
            persistInstance(instanceEl);
            return;
        }

        const toolbarBtn = event.target.closest('.enc-btn');
        if (toolbarBtn) {
            const action = toolbarBtn.dataset.action;
            if (action === 'reset-tracker') {
                sessionStorage.removeItem(storageKey);
                Object.keys(state).forEach((k) => delete state[k]);
                container.querySelectorAll('.tracker-instance').forEach((instanceEl) => {
                    const maxHp = Number.parseInt(instanceEl.dataset.maxHp || '0', 10);
                    updateInstanceVisuals(instanceEl, maxHp, []);
                });
            } else if (action === 'toggle-details') {
                const detailsEls = Array.from(container.querySelectorAll('.encounter-statblock > details.statblock-section'));
                const anyClosed = detailsEls.some((d) => !d.open);
                detailsEls.forEach((d) => {
                    d.open = anyClosed;
                });
            }
        }
    }, { signal });

    container.addEventListener('change', (event) => {
        const hpInput = event.target.closest('.tracker-hp-input');
        if (!hpInput) return;
        const instanceEl = hpInput.closest('.tracker-instance');
        if (!instanceEl) return;

        const val = Number.parseInt(hpInput.value || '0', 10);
        const activeConds = Array.from(instanceEl.querySelectorAll('.condition-chip.is-active')).map(
            (c) => c.dataset.condition
        );
        updateInstanceVisuals(instanceEl, val, activeConds);
        persistInstance(instanceEl);
    }, { signal });
}

/**
 * Komfortfunktion: Rendert ein <encounter>-Element in einen DOM-Container und aktiviert den Tracker.
 * @param {HTMLElement} container
 * @param {Element} encounterEl
 * @param {Map<string, object>} statblocksMap
 * @param {{ fileLabel?: string }} [options]
 */
export async function renderEncounterInto(container, encounterEl, statblocksMap, options = {}) {
    const { html, encounter, storageKey } = await buildEncounterMarkup(encounterEl, statblocksMap, options);
    container.innerHTML = html;
    attachEncounterInteractions(container, storageKey);
    return encounter;
}

/**
 * Lädt eine eigenständige Encounter-XML-Datei und rendert sie in den Ziel-Container.
 * @param {HTMLElement} container
 * @param {string} encounterUrl
 * @param {Map<string, object>} statblocksMap
 */
export async function loadAndRenderEncounter(container, encounterUrl, statblocksMap) {
    const response = await fetch(encounterUrl, { cache: 'no-cache' });
    if (!response.ok) {
        throw new Error(`Encounter-Datei nicht gefunden (${response.status}): ${encounterUrl}`);
    }
    const xmlText = await response.text();
    const xmlDoc = parseXmlString(xmlText, encounterUrl);
    const encounterEl =
        xmlDoc.documentElement.tagName === 'encounter'
            ? xmlDoc.documentElement
            : xmlDoc.querySelector('encounter');

    if (!encounterEl) {
        throw new Error(`Kein <encounter>-Wurzelelement in ${encounterUrl} gefunden.`);
    }

    return renderEncounterInto(container, encounterEl, statblocksMap, {
        fileLabel: encounterUrl
    });
}
