/**
 * Tyrianisierte DIN-A4-Druck- & PDF-Ausgabe (@media print)
 *
 * Erzeugt den kompletten 4-seitigen DIN-A4-Kernbogen (inkl. Auto-Shrink
 * und automatischer Überlauf-Fortsetzungsseite „Beiblatt: Weitere Merkmale
 * & Aktionen“) sowie optionale 3×3-DIN-A4-Kartenbögen für Zauber,
 * Gegenstände und Merkmale/Talente – rein clientseitig ohne externe PDF-Lib.
 */

import { escapeHtml } from '../characterRenderer.js';

const ABILITY_KEYS = ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma'];

const CONTAINER_ONLY_FEATURE_TYPES = new Set([
    'Class',
    'Archetype',
    'Race',
    'Background',
    'Background Variant'
]);

const RARITY_LABELS = {
    common: 'Gewöhnlich',
    uncommon: 'Ungewöhnlich',
    rare: 'Selten',
    'very-rare': 'Sehr selten',
    legendary: 'Legendär',
    artifact: 'Artefakt'
};

const MAGIC_RARITIES = new Set(['uncommon', 'rare', 'very-rare', 'legendary', 'artifact']);

function isMagicOrSpecialItem(it) {
    return (
        it?.resolved?.type === 'Magic Item' ||
        Boolean(it?.attuned) ||
        Boolean(it?.resolved?.attunement?.required) ||
        MAGIC_RARITIES.has(it?.resolved?.rarity?.key)
    );
}

/**
 * Bereinigt redundante Aurora-Einzelübungen für die kompakte Druckansicht
 * (z. B. wenn „Leichte Rüstungen“ bereits aktiv ist, müssen nicht alle 10
 * einzelnen Rüstungsübungen nochmals wiederholt werden).
 */
function compactProficiencyList(rawList, kind) {
    const cleaned = [];
    const seen = new Set();
    for (const entry of rawList || []) {
        const label = String(entry || '')
            .replace(/^(?:Rüstungsübung|Waffenübung|Werkzeugübung)\s*:\s*/i, '')
            .trim();
        if (!label) continue;
        const low = label.toLowerCase();
        if (seen.has(low)) continue;
        seen.add(low);
        cleaned.push(label);
    }

    if (kind === 'armor') {
        const hasLight = cleaned.some((x) => /^leichte rüstungen$/i.test(x));
        const hasMed = cleaned.some((x) => /^mittelschwere rüstungen$/i.test(x));
        const hasHeavy = cleaned.some((x) => /^schwere rüstungen$/i.test(x));
        const hasShield = cleaned.some((x) => /^schild(e)?$/i.test(x));
        if (hasLight || hasMed || hasHeavy) {
            const summary = [];
            if (hasLight) summary.push('Leichte Rüstungen');
            if (hasMed) summary.push('Mittelschwere Rüstungen');
            if (hasHeavy) summary.push('Schwere Rüstungen');
            if (hasShield) summary.push('Schilde');
            return summary;
        }
    }

    if (kind === 'weapons') {
        const hasSimple = cleaned.some((x) => /^einfache waffen$/i.test(x));
        const hasMartial = cleaned.some((x) => /^kriegswaffen$/i.test(x));
        if (hasSimple || hasMartial) {
            const summary = [];
            if (hasSimple) summary.push('Einfache Waffen');
            if (hasMartial) summary.push('Kriegswaffen');
            // Nur explizit einzelne Sonderwaffen behalten, falls nicht alle einfachen/Kriegswaffen abgedeckt
            if (!hasMartial) {
                const simpleSet = new Set([
                    'einfache waffen', 'einfache nahkampfwaffen', 'einfache fernkampfwaffen',
                    'knüppel', 'dolch', 'zweihandknüppel', 'beil', 'wurfspeer', 'leichter hammer',
                    'streitkolben', 'kampfstab', 'sichel', 'speer', 'unarmed strike',
                    'leichte armbrust', 'wurfpfeil', 'kurzbogen', 'schleuder'
                ]);
                for (const w of cleaned) {
                    if (!simpleSet.has(w.toLowerCase())) summary.push(w);
                }
            }
            return summary;
        }
    }

    return cleaned;
}

function formatMod(num) {
    const n = Number(num) || 0;
    return n >= 0 ? `+${n}` : `${n}`;
}

function formatFeetMetric(ft) {
    const n = Number(ft) || 0;
    const m = (n * 0.3).toFixed(1).replace('.0', '').replace('.', ',');
    return `${m} m (${n} ft)`;
}

function formatWeightCompact(lb) {
    const num = Number(lb) || 0;
    if (!num) return '–';
    const kg = (num * 0.453592).toFixed(1).replace('.0', '').replace('.', ',');
    const lbStr = Number.isInteger(num) ? String(num) : num.toFixed(1).replace('.0', '').replace('.', ',');
    return `${lbStr} lb (${kg} kg)`;
}

function getInitials(name) {
    return (
        String(name || '')
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((p) => p[0].toUpperCase())
            .join('') || 'D4T'
    );
}

function cornerOrnamentsHtml() {
    return `
        <span class="print-corner print-corner-tl" aria-hidden="true"></span>
        <span class="print-corner print-corner-tr" aria-hidden="true"></span>
        <span class="print-corner print-corner-bl" aria-hidden="true"></span>
        <span class="print-corner print-corner-br" aria-hidden="true"></span>
    `;
}

const D4T_LOGO_URL = '../media/DnD4Tyria_Logo.jpeg';

function compactHeaderHtml(titleText, subtitleText) {
    return `
        <header class="print-header-compact">
            <div class="print-header-compact-left">
                <img class="print-logo-mini" src="${D4T_LOGO_URL}" alt="DnD4Tyria" />
                <div class="print-header-compact-title">${escapeHtml(titleText)}</div>
            </div>
            <div class="print-header-compact-sub">${escapeHtml(subtitleText)}</div>
        </header>
    `;
}

function pageFooterHtml(characterName, sectionLabel) {
    return `
        <footer class="print-footer">
            <span>DnD4Tyria · ${escapeHtml(characterName)}</span>
            <span>${escapeHtml(sectionLabel)}</span>
            <span class="print-page-num"></span>
        </footer>
    `;
}

function stripUnresolvedPlaceholders(text) {
    return String(text || '')
        .replace(/\s+/g, ' ')
        .trim();
}

function makeShortExcerpt(plainText, maxLen = 220) {
    const clean = String(plainText || '').replace(/\s+/g, ' ').trim();
    if (!clean) return '';
    if (clean.length <= maxLen) return clean;
    const cut = clean.slice(0, maxLen);
    const lastSentence = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
    if (lastSentence > maxLen * 0.55) {
        return cut.slice(0, lastSentence + 1);
    }
    const lastSpace = cut.lastIndexOf(' ');
    return `${cut.slice(0, lastSpace > 0 ? lastSpace : maxLen)}…`;
}

/**
 * Liefert die kompakten Merkmale für Seite 1 (und ggf. Beiblatt).
 */
function collectCompactFeatures(character) {
    const list = [];
    const seen = new Set();

    for (const f of character.features || []) {
        if (f.sheetDisplay === false) continue;
        const sheetText = stripUnresolvedPlaceholders(f.resolvedSheetText || f.resolved?.sheetText || '');
        const plainDesc = stripUnresolvedPlaceholders(f.resolved?.plainDescription || '');

        // Reine Überkategorien (Klasse/Volk/Hintergrund) nur aufnehmen, wenn sie einen eigenen <sheet>-Text besitzen
        if (CONTAINER_ONLY_FEATURE_TYPES.has(f.type) && !sheetText) continue;

        const text = sheetText || makeShortExcerpt(plainDesc, 210);
        if (!text && !f.sheetUsage && !f.sheetAction) continue;

        const key = `${f.id || f.name}`;
        if (seen.has(key)) continue;
        seen.add(key);

        list.push({
            id: f.id || key,
            name: f.name || 'Merkmal',
            typeLabel: f.resolved?.typeLabel || f.type || '',
            action: f.sheetAction || '',
            usage: f.sheetUsage && !f.sheetUsage.includes('{{') ? f.sheetUsage : '',
            text
        });
    }

    return list;
}

/**
 * Liefert alle Merkmale mit vollständigem Regeltext für 3×3-Merkmalskarten.
 */
function collectFeatureCards(character) {
    const list = [];
    const seen = new Set();

    for (const f of character.features || []) {
        if (CONTAINER_ONLY_FEATURE_TYPES.has(f.type)) continue;
        const descHtml = f.resolved?.descriptionHtml || '';
        const sheetText = stripUnresolvedPlaceholders(f.resolvedSheetText || f.resolved?.sheetText || '');
        if (!descHtml && !sheetText) continue;

        const key = `${f.id || f.name}`;
        if (seen.has(key)) continue;
        seen.add(key);

        list.push({
            name: f.name || 'Merkmal',
            typeLabel: f.resolved?.typeLabel || f.type || 'Merkmal',
            action: f.sheetAction || '',
            usage: f.sheetUsage && !f.sheetUsage.includes('{{') ? f.sheetUsage : '',
            sheetText,
            descHtml
        });
    }

    return list;
}

/**
 * Liefert die ausgewählten Zauber für 3×3-Zauberkarten.
 */
function collectSpellCards(character, mode = 'prepared') {
    const list = [];
    const seen = new Set();

    for (const sc of character.spellcasting || []) {
        for (const sp of sc.spells || []) {
            const lvl = Number(sp.level) || 0;
            const include =
                mode === 'all' ||
                lvl === 0 ||
                !sc.requiresPreparation ||
                Boolean(sp.alwaysPrepared) ||
                Boolean(sp.prepared);
            if (!include) continue;

            const key = `${sp.id || sp.name}::${lvl}`;
            if (seen.has(key)) continue;
            seen.add(key);

            list.push({
                ...sp,
                level: lvl,
                casterName: sc.name,
                requiresPreparation: sc.requiresPreparation
            });
        }
    }

    list.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name, 'de'));
    return list;
}

/**
 * Liefert die ausgewählten Inventargegenstände für 3×3-Gegenstandskarten.
 */
function collectItemCards(character, mode = 'cardFlag') {
    const visible = (character.equipment?.flat || []).filter((it) => !it.hidden);
    if (mode === 'all') return visible;

    const explicitOrMagic = visible.filter((it) => it.cardExplicit || isMagicOrSpecialItem(it));

    if (explicitOrMagic.length > 0) return explicitOrMagic;

    // Fallback: alle sichtbaren Items mit card !== false
    return visible.filter((it) => it.card !== false);
}

/**
 * Auto-Shrink gemäß Konzeptdokument §2.6:
 * Skaliert einen Container in 0.25pt-Schritten von startPt bis minPt (6.0pt)
 * herunter, solange scrollHeight > clientHeight.
 *
 * @returns {{ finalPt: number, overflowed: boolean }}
 */
export function fitTextToBox(boxEl, { startPt = 8.5, minPt = 6.0, stepPt = 0.25 } = {}) {
    if (!boxEl) return { finalPt: startPt, overflowed: false };

    let size = startPt;
    boxEl.style.fontSize = `${size}pt`;
    boxEl.style.lineHeight = size <= 6.5 ? '1.14' : size <= 7.5 ? '1.2' : '1.25';

    while (boxEl.scrollHeight > boxEl.clientHeight + 1 && size > minPt) {
        size = Math.max(minPt, Number((size - stepPt).toFixed(2)));
        boxEl.style.fontSize = `${size}pt`;
        boxEl.style.lineHeight = size <= 6.5 ? '1.14' : size <= 7.5 ? '1.2' : '1.25';
    }

    return {
        finalPt: size,
        overflowed: boxEl.scrollHeight > boxEl.clientHeight + 1
    };
}

function renderFeatureItemHtml(feat) {
    const tags = [
        feat.action ? `<span class="print-feature-tag">${escapeHtml(feat.action)}</span>` : '',
        feat.usage ? `<span class="print-feature-tag">${escapeHtml(feat.usage)}</span>` : ''
    ]
        .filter(Boolean)
        .join('');

    return `
        <article class="print-feature-item" data-feature-id="${escapeHtml(feat.id)}">
            <div class="print-feature-head">
                <span class="print-feature-name">${escapeHtml(feat.name)}</span>
                ${tags}
            </div>
            ${feat.text ? `<div class="print-feature-text">${escapeHtml(feat.text)}</div>` : ''}
        </article>
    `;
}

/* ==========================================================================
   SEITE 1 – Kernbogen: Kampf, Attribute, Fertigkeiten, Angriffe & Merkmale
   ========================================================================== */

function buildPage1Html(character) {
    const m = character.meta;
    const c = character.combat;
    const speeds = c.speeds || { walkFt: c.speedFt || 30, flyFt: 0, climbFt: 0, swimFt: 0 };

    const extraSpeeds = [];
    if (speeds.flyFt > 0) extraSpeeds.push(`Fliegen ${formatFeetMetric(speeds.flyFt)}`);
    if (speeds.climbFt > 0) extraSpeeds.push(`Klettern ${formatFeetMetric(speeds.climbFt)}`);
    if (speeds.swimFt > 0) extraSpeeds.push(`Schwimmen ${formatFeetMetric(speeds.swimFt)}`);

    const classFull =
        m.archetype && !m.classDisplay.includes(m.archetype)
            ? `${m.classDisplay} (${m.archetype})`
            : m.classDisplay;

    const compactFeatures = collectCompactFeatures(character);

    const profLines = [];
    if (character.visions?.length) {
        profLines.push(`<p class="print-prof-line"><strong>Sinne:</strong> ${escapeHtml(character.visions.join(', '))}</p>`);
    }
    profLines.push(
        `<p class="print-prof-line"><strong>Sprachen:</strong> ${
            character.languages?.length
                ? escapeHtml(character.languages.map((l) => l.name).join(', '))
                : '–'
        }</p>`
    );
    const armorProfs = compactProficiencyList(character.proficiencies?.armor, 'armor');
    const weaponProfs = compactProficiencyList(character.proficiencies?.weapons, 'weapons');
    const toolProfs = compactProficiencyList(character.proficiencies?.tools, 'tools');
    const otherProfs = compactProficiencyList(character.proficiencies?.other, 'other');

    if (armorProfs.length) {
        profLines.push(
            `<p class="print-prof-line"><strong>Rüstungen:</strong> ${escapeHtml(armorProfs.join(', '))}</p>`
        );
    }
    if (weaponProfs.length) {
        profLines.push(
            `<p class="print-prof-line"><strong>Waffen:</strong> ${escapeHtml(weaponProfs.join(', '))}</p>`
        );
    }
    if (toolProfs.length) {
        profLines.push(
            `<p class="print-prof-line"><strong>Werkzeuge:</strong> ${escapeHtml(toolProfs.join(', '))}</p>`
        );
    }
    if (otherProfs.length) {
        profLines.push(
            `<p class="print-prof-line"><strong>Sonstiges:</strong> ${escapeHtml(otherProfs.join(', '))}</p>`
        );
    }

    const p1PortraitHtml = m.portraitUrl
        ? `<img src="${escapeHtml(m.portraitUrl)}" alt="${escapeHtml(m.name)}" />`
        : `
            <div class="p1-portrait-placeholder">
                <div class="p1-portrait-initials">${escapeHtml(getInitials(m.name))}</div>
                <div class="p1-portrait-caption">Portrait</div>
            </div>
        `;

    return `
        <section class="print-page print-page-1" data-print-page="core-1">
            ${cornerOrnamentsHtml()}

            <header class="print-header">
                <div class="print-header-brand">
                    <div class="print-logo-wrap">
                        <img class="print-logo" src="${D4T_LOGO_URL}" alt="DnD4Tyria" />
                    </div>
                    <div class="print-char-name-block">
                        <div class="print-char-name">${escapeHtml(m.name)}</div>
                        <div class="print-char-subtitle">${escapeHtml(classFull)} · Stufe ${m.level}</div>
                    </div>
                </div>
                <div class="print-meta-grid">
                    <div class="print-meta-field">
                        <div class="print-meta-val">${escapeHtml(m.race || '–')}</div>
                        <div class="print-meta-lbl">Volk &amp; Größe (${escapeHtml(m.size || 'Mittel')})</div>
                    </div>
                    <div class="print-meta-field">
                        <div class="print-meta-val">${escapeHtml(m.background || '–')}</div>
                        <div class="print-meta-lbl">Hintergrund</div>
                    </div>
                    <div class="print-meta-field">
                        <div class="print-meta-val">${escapeHtml(m.player || '')}</div>
                        <div class="print-meta-lbl">Spielername</div>
                    </div>
                    <div class="print-meta-field">
                        <div class="print-meta-val">${escapeHtml(m.alignment || '–')}</div>
                        <div class="print-meta-lbl">Gesinnung</div>
                    </div>
                    <div class="print-meta-field">
                        <div class="print-meta-val">${escapeHtml(m.deity || '–')}</div>
                        <div class="print-meta-lbl">Gottheit / Glaube</div>
                    </div>
                    <div class="print-meta-field">
                        <div class="print-meta-val">${escapeHtml(m.experience || '')}</div>
                        <div class="print-meta-lbl">Erfahrungspunkte</div>
                    </div>
                </div>
                <div class="p1-portrait-frame">${p1PortraitHtml}</div>
            </header>

            <div class="p1-body">
                <!-- Linke Spalte: Attribute, Übungsbonus, Inspiration, Rettungswürfe, Fertigkeiten, Passive -->
                <div class="p1-col p1-col-left">
                    <div class="p1-abilities-grid">
                        ${ABILITY_KEYS.map((k) => {
                            const ab = character.abilities[k];
                            return `
                                <div class="p1-ability-card">
                                    <div class="p1-ability-short">${escapeHtml(ab.short)}</div>
                                    <div class="p1-ability-mod">${formatMod(ab.modifier)}</div>
                                    <span class="p1-ability-score">${ab.total}</span>
                                </div>
                            `;
                        }).join('')}
                    </div>

                    <div class="p1-prof-insp-row">
                        <div class="p1-mini-stat">
                            <span class="p1-mini-stat-lbl">Übungsbonus</span>
                            <span class="p1-mini-stat-val">+${c.proficiencyBonus}</span>
                        </div>
                        <div class="p1-mini-stat">
                            <span class="p1-mini-stat-lbl">Inspiration</span>
                            <span class="p1-insp-box" aria-hidden="true"></span>
                        </div>
                    </div>

                    <div class="print-box">
                        <div class="print-box-title">Rettungswürfe</div>
                        <div class="print-box-body" style="flex:0 0 auto;">
                            <ul class="p1-check-list">
                                ${ABILITY_KEYS.map((k) => {
                                    const sv = character.savingThrows[k];
                                    return `
                                        <li class="p1-check-row ${sv.proficient ? 'is-prof' : ''}">
                                            <span class="p1-check-left">
                                                <span class="p1-dot ${sv.proficient ? 'filled' : ''}"></span>
                                                <span class="p1-check-name">${escapeHtml(sv.label)}</span>
                                            </span>
                                            <span class="p1-check-bonus">${formatMod(sv.bonus)}</span>
                                        </li>
                                    `;
                                }).join('')}
                            </ul>
                        </div>
                    </div>

                    <div class="print-box" style="flex:1 1 0;">
                        <div class="print-box-title">
                            <span>Fertigkeiten</span>
                            <span class="print-box-title-note">● geübt · ◉ 2×</span>
                        </div>
                        <div class="print-box-body">
                            <ul class="p1-check-list">
                                ${(character.skills || [])
                                    .map(
                                        (sk) => `
                                    <li class="p1-check-row ${sk.proficient || sk.expertise ? 'is-prof' : ''}">
                                        <span class="p1-check-left">
                                            <span class="p1-dot ${sk.expertise ? 'expertise' : sk.proficient ? 'filled' : ''}"></span>
                                            <span class="p1-check-name">${escapeHtml(sk.label)}</span>
                                            <span class="p1-check-ab">(${escapeHtml(sk.abilityShort)})</span>
                                            ${sk.disadvantage ? '<span class="p1-disadv-mark" title="Nachteil">N</span>' : ''}
                                        </span>
                                        <span class="p1-check-bonus">${formatMod(sk.bonus)}</span>
                                    </li>
                                `
                                    )
                                    .join('')}
                            </ul>
                        </div>
                    </div>

                    <div class="p1-passive-box">
                        <div class="p1-passive-main">
                            <span>Passive Wahrnehmung</span>
                            <span class="p1-passive-val">${c.passivePerception}</span>
                        </div>
                        <div class="p1-passive-sub">
                            <span>Nachforsch.: <strong>${c.passiveInvestigation}</strong></span>
                            <span>Motiv erk.: <strong>${c.passiveInsight}</strong></span>
                        </div>
                    </div>
                </div>

                <!-- Mittelspalte: RK, Initiative, Bewegung, TP-Bleistiftfelder, TW, Tod, Angriffe, Übungen -->
                <div class="p1-col p1-col-mid">
                    <div class="p1-combat-top">
                        <div class="p1-combat-tile">
                            <div class="p1-combat-tile-lbl">Rüstungskl.</div>
                            <div class="p1-combat-tile-val">${c.ac}</div>
                            <div class="p1-combat-tile-sub">${character.equipmentStateSummary?.hasShield ? 'inkl. Schild' : 'RK'}</div>
                        </div>
                        <div class="p1-combat-tile">
                            <div class="p1-combat-tile-lbl">Initiative</div>
                            <div class="p1-combat-tile-val">${formatMod(c.initiative)}</div>
                            <div class="p1-combat-tile-sub">${c.initiativeAdvantage ? 'Vorteil' : 'GES-Wurf'}</div>
                        </div>
                        <div class="p1-combat-tile">
                            <div class="p1-combat-tile-lbl">Bewegung</div>
                            <div class="p1-combat-tile-val is-speed">${escapeHtml(formatFeetMetric(speeds.walkFt))}</div>
                            <div class="p1-combat-tile-sub">${extraSpeeds.length ? escapeHtml(extraSpeeds.join(' · ')) : 'Gehen'}</div>
                        </div>
                    </div>

                    <div class="p1-hp-box">
                        <div class="p1-hp-max-row">
                            <span class="p1-hp-max-lbl">Maximale Trefferpunkte</span>
                            <span class="p1-hp-max-val">${c.maxHp}</span>
                        </div>
                        <div class="p1-pencil-grid">
                            <div class="p1-pencil-field">
                                <span class="p1-pencil-lbl">Aktuelle TP</span>
                            </div>
                            <div class="p1-pencil-field">
                                <span class="p1-pencil-lbl">Temporäre TP</span>
                            </div>
                        </div>
                    </div>

                    <div class="p1-hd-death-row">
                        <div class="p1-hd-box">
                            <div class="p1-subbox-title">Trefferwürfel</div>
                            <div class="p1-hd-val">${escapeHtml(c.hitDice || `${m.level}W${c.hdSides || 8}`)}</div>
                            <div class="p1-hd-pencil">Verbraucht:</div>
                        </div>
                        <div class="p1-death-box">
                            <div class="p1-subbox-title">Todesrettungswürfe</div>
                            <div class="p1-death-line">
                                <span>Erfolge</span>
                                <span class="p1-death-circles">
                                    <span class="p1-death-circle"></span>
                                    <span class="p1-death-circle"></span>
                                    <span class="p1-death-circle"></span>
                                </span>
                            </div>
                            <div class="p1-death-line">
                                <span>Fehlschläge</span>
                                <span class="p1-death-circles">
                                    <span class="p1-death-circle"></span>
                                    <span class="p1-death-circle"></span>
                                    <span class="p1-death-circle"></span>
                                </span>
                            </div>
                        </div>
                    </div>

                    <div class="print-box print-box-accent p1-attacks-box">
                        <div class="print-box-title">Angriffe &amp; Waffen</div>
                        <div class="print-box-body print-attacks-body" data-autoshrink="attacks">
                            ${
                                character.attacks?.length > 0
                                    ? `
                                <table class="print-attack-table">
                                    <thead>
                                        <tr>
                                            <th>Waffe / Aktion</th>
                                            <th>Angr.</th>
                                            <th>Schaden</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        ${character.attacks
                                            .map((atk) => {
                                                const subParts = [atk.range, atk.versatile ? `Viels. ${atk.versatile}` : '', atk.properties]
                                                    .filter(Boolean)
                                                    .join(' · ');
                                                return `
                                                    <tr>
                                                        <td>
                                                            <strong>${escapeHtml(atk.name)}</strong>
                                                            ${subParts ? `<span class="print-attack-sub">${escapeHtml(subParts)}</span>` : ''}
                                                        </td>
                                                        <td class="print-attack-hit">${escapeHtml(atk.hitBonus)}</td>
                                                        <td>${escapeHtml(atk.damage)} ${escapeHtml(atk.damageType || '')}</td>
                                                    </tr>
                                                `;
                                            })
                                            .join('')}
                                    </tbody>
                                </table>
                            `
                                    : '<p style="margin:0; color:#666; font-style:italic;">Keine ausgerüsteten Waffen eingetragen.</p>'
                            }
                        </div>
                    </div>

                    <div class="print-box p1-profs-box">
                        <div class="print-box-title">Übungen &amp; Sprachen</div>
                        <div class="print-box-body print-profs-body" data-autoshrink="profs">
                            ${profLines.join('')}
                        </div>
                    </div>
                </div>

                <!-- Rechte Spalte: Kompakte Merkmale & Talente (Auto-Shrink + Überlauf-Beiblatt) -->
                <div class="p1-col p1-col-right">
                    <div class="print-box print-box-accent p1-features-box">
                        <div class="print-box-title">
                            <span>Merkmale, Aktionen &amp; Talente</span>
                            <span class="print-box-title-note">${compactFeatures.length} Einträge</span>
                        </div>
                        <div class="print-box-body print-features-body" data-features-primary="true">
                            ${
                                compactFeatures.length > 0
                                    ? compactFeatures.map(renderFeatureItemHtml).join('')
                                    : '<p style="margin:0; color:#666; font-style:italic;">Keine aktiven Merkmale hinterlegt.</p>'
                            }
                        </div>
                    </div>
                </div>
            </div>

            ${pageFooterHtml(m.name, 'Kernbogen · Kampf, Attribute & Merkmale')}
        </section>
    `;
}

/* ==========================================================================
   BEIBLATT – Überlauf-Fortsetzungsseite für Merkmale & Aktionen
   ========================================================================== */

function createContinuationPageEl(characterName, pageIndex) {
    const section = document.createElement('section');
    section.className = 'print-page print-page-continuation';
    section.dataset.printPage = `core-1-cont-${pageIndex}`;
    section.innerHTML = `
        ${cornerOrnamentsHtml()}
        ${compactHeaderHtml(
            `Beiblatt: Weitere Merkmale & Aktionen${pageIndex > 1 ? ` (${pageIndex})` : ''}`,
            `${characterName} · Fortsetzung von Seite 1`
        )}
        <div class="pcont-body">
            <div class="pcont-col" data-cont-col="0"></div>
            <div class="pcont-col" data-cont-col="1"></div>
        </div>
        ${pageFooterHtml(characterName, 'Beiblatt · Weitere Merkmale & Aktionen')}
    `;
    return section;
}

/* ==========================================================================
   SEITE 2 – Portrait, Erscheinung, Persönlichkeit & Hintergrundgeschichte
   ========================================================================== */

function buildPage2Html(character) {
    const m = character.meta;
    const ap = character.appearance || {};
    const p = character.personality || {};

    // Fallback für Hintergrund-Merkmal aus dem Feature-Katalog, falls im XML-<input> leer
    let bgFeatureName = p.backgroundFeatureName || '';
    let bgFeatureText = p.backgroundFeatureDescription || '';
    if (!bgFeatureName && !bgFeatureText) {
        const bgFeat = (character.features || []).find((f) => f.type === 'Background Feature');
        if (bgFeat) {
            bgFeatureName = bgFeat.name || '';
            bgFeatureText = bgFeat.resolved?.plainDescription || bgFeat.resolvedSheetText || '';
        }
    }

    const rpBlock = (title, text) => `
        <div class="print-box p2-rp-box">
            <div class="print-box-title">${escapeHtml(title)}</div>
            <div class="print-box-body p2-rp-text" data-autoshrink="rp">
                ${
                    text
                        ? escapeHtml(text)
                        : '<div class="p2-empty-lines"><span></span><span></span><span></span><span></span></div>'
                }
            </div>
        </div>
    `;

    const storyParts = [];
    if (p.backstory) {
        storyParts.push(`<div class="p2-story-subhead">Hintergrundgeschichte</div><div>${escapeHtml(p.backstory)}</div>`);
    }
    if (p.additionalFeatures) {
        storyParts.push(`<div class="p2-story-subhead">Zusätzliche Merkmale &amp; Fähigkeiten</div><div>${escapeHtml(p.additionalFeatures)}</div>`);
    }
    if (p.quest) {
        storyParts.push(`<div class="p2-story-subhead">Aktuelle Quest / Ziel</div><div>${escapeHtml(p.quest)}</div>`);
    }
    if (p.notes) {
        storyParts.push(`<div class="p2-story-subhead">Notizen</div><div>${escapeHtml(p.notes)}</div>`);
    }

    const orgParts = [];
    if (p.organization) {
        orgParts.push(`<div class="p2-story-subhead">Organisation / Fraktion</div><div>${escapeHtml(p.organization)}</div>`);
    }
    if (p.allies) {
        orgParts.push(`<div class="p2-story-subhead">Verbündete &amp; Kontakte</div><div>${escapeHtml(p.allies)}</div>`);
    }
    if (p.trinket) {
        orgParts.push(`<div class="p2-story-subhead">Andenken / Kuriosität</div><div>${escapeHtml(p.trinket)}</div>`);
    }
    if (bgFeatureName || bgFeatureText) {
        orgParts.push(
            `<div class="p2-story-subhead">Hintergrund-Merkmal${bgFeatureName ? `: ${escapeHtml(bgFeatureName)}` : ''}</div><div>${escapeHtml(bgFeatureText || '–')}</div>`
        );
    }

    return `
        <section class="print-page print-page-2" data-print-page="core-2">
            ${cornerOrnamentsHtml()}

            ${compactHeaderHtml(
                `${m.name} – Persönlichkeit & Hintergrund`,
                `${m.race || ''} · ${m.background || ''} · Stufe ${m.level}`
            )}

            <div class="p2-body">
                <div class="print-box print-box-accent" style="flex:0 0 auto;">
                    <div class="print-box-title">Erscheinungsbild</div>
                    <div class="print-box-body" style="flex:0 0 auto;">
                        <div class="p2-appearance-grid">
                            <div class="p2-app-item">
                                <div class="p2-app-lbl">Alter</div>
                                <div class="p2-app-val">${escapeHtml(ap.age || '–')}</div>
                            </div>
                            <div class="p2-app-item">
                                <div class="p2-app-lbl">Größe</div>
                                <div class="p2-app-val">${escapeHtml(ap.height || '–')}</div>
                            </div>
                            <div class="p2-app-item">
                                <div class="p2-app-lbl">Gewicht</div>
                                <div class="p2-app-val">${escapeHtml(ap.weight || '–')}</div>
                            </div>
                            <div class="p2-app-item">
                                <div class="p2-app-lbl">Augen</div>
                                <div class="p2-app-val">${escapeHtml(ap.eyes || '–')}</div>
                            </div>
                            <div class="p2-app-item">
                                <div class="p2-app-lbl">Haut</div>
                                <div class="p2-app-val">${escapeHtml(ap.skin || '–')}</div>
                            </div>
                            <div class="p2-app-item">
                                <div class="p2-app-lbl">Haare</div>
                                <div class="p2-app-val">${escapeHtml(ap.hair || '–')}</div>
                            </div>
                            <div class="p2-app-item">
                                <div class="p2-app-lbl">Geschlecht</div>
                                <div class="p2-app-val">${escapeHtml(m.gender || '–')}</div>
                            </div>
                            <div class="p2-app-item">
                                <div class="p2-app-lbl">Größenkategorie</div>
                                <div class="p2-app-val">${escapeHtml(m.size || 'Mittel')}</div>
                            </div>
                            <div class="p2-app-item">
                                <div class="p2-app-lbl">Gottheit</div>
                                <div class="p2-app-val">${escapeHtml(m.deity || '–')}</div>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="p2-rp-grid">
                    ${rpBlock('Persönlichkeitsmerkmale', p.traits)}
                    ${rpBlock('Ideale', p.ideals)}
                    ${rpBlock('Bindungen', p.bonds)}
                    ${rpBlock('Makel', p.flaws)}
                </div>

                <div class="p2-bottom-grid">
                    <div class="print-box">
                        <div class="print-box-title">Hintergrund-Merkmal, Organisation &amp; Verbündete</div>
                        <div class="print-box-body p2-story-text" data-autoshrink="story">
                            ${
                                orgParts.length > 0
                                    ? orgParts.join('')
                                    : '<div class="p2-empty-lines"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>'
                            }
                        </div>
                    </div>
                    <div class="print-box print-box-accent">
                        <div class="print-box-title">Hintergrundgeschichte &amp; Notizen</div>
                        <div class="print-box-body p2-story-text" data-autoshrink="story">
                            ${
                                storyParts.length > 0
                                    ? storyParts.join('')
                                    : '<div class="p2-empty-lines"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>'
                            }
                        </div>
                    </div>
                </div>
            </div>

            ${pageFooterHtml(m.name, 'Kernbogen · Persönlichkeit, Erscheinung & Geschichte')}
        </section>
    `;
}

/* ==========================================================================
   SEITE 3 – Ausrüstung, Magische Gegenstände, Münzen & Traglast
   ========================================================================== */

function buildPage3Html(character) {
    const m = character.meta;
    const eq = character.equipment || {};
    const cur = eq.currency || { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 };
    const strScore = character.abilities?.strength?.total || 10;

    const carryCapLb = strScore * 15;
    const carryCapKg = (carryCapLb * 0.453592).toFixed(1).replace('.0', '').replace('.', ',');
    const pushDragLb = strScore * 30;
    const pushDragKg = (pushDragLb * 0.453592).toFixed(1).replace('.0', '').replace('.', ',');

    const visibleItems = (eq.flat || []).filter((it) => !it.hidden);
    const magicItems = visibleItems.filter(isMagicOrSpecialItem);
    const standardItems = visibleItems.filter((it) => !isMagicOrSpecialItem(it));
    const attunedItems = visibleItems.filter((it) => it.attuned);

    const specialCandidates = visibleItems.filter((it) => isMagicOrSpecialItem(it) || Boolean(it.notes));
    const excerptLimit = specialCandidates.length > 6 ? 155 : 240;
    const specialDescriptions = specialCandidates.map((it) => {
        const rarity = it.resolved?.rarity?.label || '';
        const desc = makeShortExcerpt(it.resolved?.plainDescription || '', excerptLimit);
        const notes = it.notes ? `Notiz: ${it.notes}` : '';
        const combined = [desc, notes].filter(Boolean).join(' · ');
        return {
            name: it.displayName,
            rarity,
            attuned: it.attuned,
            text: combined || 'Besonderer Gegenstand ohne hinterlegte Beschreibung.'
        };
    });

    const renderInvRow = (it) => {
        const weightVal = (it.resolved?.weightLb ?? it.customWeightLb ?? 0) * (it.amount || 1);
        const badges = [
            it.equipped ? '<span class="print-inv-badge">Ausgerüstet</span>' : '',
            it.attuned ? '<span class="print-inv-badge is-attuned">Eingestimmt</span>' : ''
        ]
            .filter(Boolean)
            .join('');
        const sub = [it.resolved?.category, it.location].filter(Boolean).join(' · ');
        return `
            <tr class="${it.equipped ? 'is-equipped' : ''}">
                <td style="width:7mm; text-align:center; font-weight:700;">${it.amount > 1 ? `${it.amount}×` : '1×'}</td>
                <td>
                    <strong>${escapeHtml(it.displayName)}</strong>${badges}
                    ${sub ? `<span class="print-attack-sub">${escapeHtml(sub)}</span>` : ''}
                </td>
                <td style="width:17mm; text-align:right; white-space:nowrap;">${escapeHtml(formatWeightCompact(weightVal))}</td>
            </tr>
        `;
    };

    const attuneSlotsHtml = [0, 1, 2]
        .map((idx) => {
            const item = attunedItems[idx];
            return `
                <div class="p3-attune-slot">
                    <span class="p3-attune-gem ${item ? 'is-filled' : ''}"></span>
                    <span>${item ? escapeHtml(item.displayName) : '<em style="color:#777777;">Freier Einstimmungs-Slot</em>'}</span>
                </div>
            `;
        })
        .join('');

    return `
        <section class="print-page print-page-3" data-print-page="core-3">
            ${cornerOrnamentsHtml()}

            ${compactHeaderHtml(
                `${m.name} – Ausrüstung, Schätze & Traglast`,
                `${visibleItems.length} Gegenstände · Eingestimmt: ${eq.attunedCount || 0} / 3`
            )}

            <div class="p3-body">
                <div class="p3-top-strip">
                    <div class="print-box">
                        <div class="print-box-title">Münzen</div>
                        <div class="print-box-body" style="flex:0 0 auto;">
                            <div class="p3-coins-grid">
                                <div class="p3-coin-cell"><div class="p3-coin-lbl">KM</div><div class="p3-coin-val">${cur.cp || 0}</div></div>
                                <div class="p3-coin-cell"><div class="p3-coin-lbl">SM</div><div class="p3-coin-val">${cur.sp || 0}</div></div>
                                <div class="p3-coin-cell"><div class="p3-coin-lbl">EM</div><div class="p3-coin-val">${cur.ep || 0}</div></div>
                                <div class="p3-coin-cell"><div class="p3-coin-lbl">GM</div><div class="p3-coin-val">${cur.gp || 0}</div></div>
                                <div class="p3-coin-cell"><div class="p3-coin-lbl">PM</div><div class="p3-coin-val">${cur.pp || 0}</div></div>
                            </div>
                        </div>
                    </div>

                    <div class="print-box print-box-accent">
                        <div class="print-box-title">Traglast (STÄ ${strScore})</div>
                        <div class="print-box-body" style="flex:0 0 auto;">
                            <div class="p3-carry-grid">
                                <div class="p3-carry-cell">
                                    <div class="p3-carry-lbl">Getragen</div>
                                    <div class="p3-carry-val">${eq.totalWeightLb || 0} lb</div>
                                    <div class="p3-carry-sub">${String(eq.totalWeightKg || 0).replace('.', ',')} kg</div>
                                </div>
                                <div class="p3-carry-cell">
                                    <div class="p3-carry-lbl">Tragkapazität (15×)</div>
                                    <div class="p3-carry-val">${carryCapLb} lb</div>
                                    <div class="p3-carry-sub">${carryCapKg} kg</div>
                                </div>
                                <div class="p3-carry-cell">
                                    <div class="p3-carry-lbl">Schieben/Heben (30×)</div>
                                    <div class="p3-carry-val">${pushDragLb} lb</div>
                                    <div class="p3-carry-sub">${pushDragKg} kg</div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div class="print-box">
                        <div class="print-box-title">
                            <span>Einstimmung</span>
                            <span class="print-box-title-note">${eq.attunedCount || 0} / 3</span>
                        </div>
                        <div class="print-box-body" style="flex:0 0 auto;">
                            <div class="p3-attune-list">${attuneSlotsHtml}</div>
                        </div>
                    </div>
                </div>

                <div class="p3-main-grid">
                    <div class="print-box print-box-accent">
                        <div class="print-box-title">
                            <span>Abenteuerausrüstung</span>
                            <span class="print-box-title-note">${standardItems.length} Einträge</span>
                        </div>
                        <div class="print-box-body" data-autoshrink="inv-gear">
                            ${
                                standardItems.length > 0
                                    ? `
                                <table class="print-inv-table">
                                    <thead>
                                        <tr>
                                            <th style="text-align:center;">Anz.</th>
                                            <th>Gegenstand</th>
                                            <th style="text-align:right;">Gewicht</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        ${standardItems.map(renderInvRow).join('')}
                                    </tbody>
                                </table>
                            `
                                    : '<p style="margin:0; color:#666; font-style:italic;">Keine reguläre Abenteuerausrüstung im Inventar.</p>'
                            }
                        </div>
                    </div>

                    <div class="p3-right-stack">
                        <div class="print-box" style="flex:0 1 46%; min-height:28mm;">
                            <div class="print-box-title">
                                <span>Magische &amp; besondere Gegenstände</span>
                                <span class="print-box-title-note">${magicItems.length} Einträge</span>
                            </div>
                            <div class="print-box-body" data-autoshrink="inv-magic">
                                ${
                                    magicItems.length > 0
                                        ? `
                                    <table class="print-inv-table">
                                        <thead>
                                            <tr>
                                                <th style="text-align:center;">Anz.</th>
                                                <th>Gegenstand</th>
                                                <th style="text-align:right;">Gewicht</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            ${magicItems.map(renderInvRow).join('')}
                                        </tbody>
                                    </table>
                                `
                                        : '<p style="margin:0; color:#666; font-style:italic;">Keine magischen Gegenstände im Inventar.</p>'
                                }
                            </div>
                        </div>

                        <div class="print-box print-box-accent" style="flex:1 1 0;">
                            <div class="print-box-title">Kurzbeschreibungen besonderer &amp; magischer Gegenstände</div>
                            <div class="print-box-body" data-autoshrink="inv-desc">
                                ${
                                    specialDescriptions.length > 0
                                        ? specialDescriptions
                                              .map(
                                                  (d) => `
                                            <div class="print-magic-desc-item">
                                                <div class="print-magic-desc-head">
                                                    ${escapeHtml(d.name)}
                                                    ${d.rarity ? `<span class="print-feature-tag">${escapeHtml(d.rarity)}</span>` : ''}
                                                    ${d.attuned ? '<span class="print-inv-badge is-attuned">Eingestimmt</span>' : ''}
                                                </div>
                                                <div>${escapeHtml(d.text)}</div>
                                            </div>
                                        `
                                              )
                                              .join('')
                                        : '<p style="margin:0; color:#666; font-style:italic;">Keine besonderen Beschreibungen oder Notizen vorhanden.</p>'
                                }
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            ${pageFooterHtml(m.name, 'Kernbogen · Ausrüstung, Münzen & Traglast')}
        </section>
    `;
}

/* ==========================================================================
   SEITE 4 – Zauberbogen (nur für Zauberwirker)
   ========================================================================== */

function buildSpellGroupHtml(level, spells, requiresPreparation) {
    const title = level === 0 ? 'Zaubertricks (Grad 0)' : `Grad ${level}`;
    const rows = spells
        .map((sp) => {
            let mark = '•';
            if (level === 0) {
                mark = '✦';
            } else if (sp.alwaysPrepared) {
                mark = '•';
            } else if (requiresPreparation) {
                mark = sp.prepared ? '☑' : '☐';
            }

            const s = sp.resolved?.setters || {};
            const metaBits = [];
            if (s.isConcentration === 'true') metaBits.push('K');
            if (s.isRitual === 'true') metaBits.push('R');
            if (s.time) {
                const shortTime = s.time
                    .replace(/1 Aktion/i, '1 Akt.')
                    .replace(/1 Bonusaktion/i, '1 Bon.')
                    .replace(/1 Reaktion.*/i, '1 Reak.')
                    .replace(/1 Minute/i, '1 Min.');
                metaBits.push(shortTime);
            }

            return `
                <div class="p4-spell-row">
                    <span class="p4-spell-left">
                        <span class="p4-spell-mark">${mark}</span>
                        <span class="p4-spell-name">${escapeHtml(sp.name)}</span>
                    </span>
                    ${metaBits.length ? `<span class="p4-spell-meta">${escapeHtml(metaBits.join(' · '))}</span>` : ''}
                </div>
            `;
        })
        .join('');

    return `
        <div class="p4-spell-level-group" data-spell-level="${level}">
            <div class="p4-spell-level-head">
                <span>${escapeHtml(title)}</span>
                <span>${spells.length}</span>
            </div>
            ${rows}
        </div>
    `;
}

function buildPage4Html(character) {
    if (!character.spellcasting || character.spellcasting.length === 0) return '';

    const m = character.meta;
    // Haupt-Zauberwirker-Block (und ggf. weitere Blöcke zusammengeführt mit sauberer Beschriftung)
    const primary = character.spellcasting[0];

    // Kombinierte Zauberplätze (Grad 1–9)
    const mergedSlots = {};
    for (const sc of character.spellcasting) {
        for (const [lvlStr, count] of Object.entries(sc.slots || {})) {
            const lvl = Number.parseInt(lvlStr, 10);
            if (lvl >= 1 && lvl <= 9 && count > 0) {
                mergedSlots[lvl] = Math.max(mergedSlots[lvl] || 0, count);
            }
        }
    }
    const slotLevels = Object.keys(mergedSlots)
        .map((n) => Number.parseInt(n, 10))
        .sort((a, b) => a - b);

    // Alle Zauber nach Grad gruppieren
    const byLevel = new Map();
    const seen = new Set();
    for (const sc of character.spellcasting) {
        for (const sp of sc.spells || []) {
            const lvl = Number(sp.level) || 0;
            const key = `${sp.id || sp.name}::${lvl}`;
            if (seen.has(key)) continue;
            seen.add(key);
            if (!byLevel.has(lvl)) byLevel.set(lvl, []);
            byLevel.get(lvl).push({ ...sp, level: lvl });
        }
    }

    const sortedLevels = [...byLevel.keys()].sort((a, b) => a - b);
    for (const lvl of sortedLevels) {
        byLevel.get(lvl).sort((a, b) => a.name.localeCompare(b.name, 'de'));
    }

    const requiresPrep = character.spellcasting.some((sc) => sc.requiresPreparation);
    const groupsHtml = sortedLevels.map((lvl) => ({
        level: lvl,
        weight: byLevel.get(lvl).length + 2,
        html: buildSpellGroupHtml(lvl, byLevel.get(lvl), requiresPrep)
    }));

    // Ausgeglichene Verteilung auf 2 Spalten
    const totalWeight = groupsHtml.reduce((acc, g) => acc + g.weight, 0);
    const col0 = [];
    const col1 = [];
    let w0 = 0;
    for (const g of groupsHtml) {
        if (w0 < totalWeight * 0.5 || col0.length === 0) {
            col0.push(g.html);
            w0 += g.weight;
        } else {
            col1.push(g.html);
        }
    }

    const casterNames = character.spellcasting.map((sc) => sc.name).filter(Boolean).join(' / ');
    const prepDisplay = primary.requiresPreparation
        ? `${primary.maxPrepared || '–'} Zauber`
        : 'Bekannte Zauber';

    return `
        <section class="print-page print-page-4" data-print-page="core-4">
            ${cornerOrnamentsHtml()}

            ${compactHeaderHtml(
                `${m.name} – Zauberbogen`,
                '☐ vorbereitbar · ☑ vorbereitet · • stets vorb. · ✦ Trick · K Konz. · R Ritual'
            )}

            <div class="p4-body">
                <div class="p4-caster-strip">
                    <div class="p4-caster-tile">
                        <div class="p4-caster-lbl">Zauberklasse</div>
                        <div class="p4-caster-val" style="font-size:8.4pt;">${escapeHtml(casterNames || m.classDisplay)}</div>
                    </div>
                    <div class="p4-caster-tile">
                        <div class="p4-caster-lbl">Zauberattribut</div>
                        <div class="p4-caster-val">${escapeHtml(primary.ability || '–')}</div>
                    </div>
                    <div class="p4-caster-tile">
                        <div class="p4-caster-lbl">Zauberangriff</div>
                        <div class="p4-caster-val">${primary.attack ? `+${escapeHtml(primary.attack)}` : '–'}</div>
                    </div>
                    <div class="p4-caster-tile">
                        <div class="p4-caster-lbl">Zauber-SG</div>
                        <div class="p4-caster-val">${escapeHtml(primary.dc || '–')}</div>
                    </div>
                    <div class="p4-caster-tile">
                        <div class="p4-caster-lbl">Vorbereitung</div>
                        <div class="p4-caster-val" style="font-size:8.6pt;">${escapeHtml(prepDisplay)}</div>
                    </div>
                </div>

                ${
                    slotLevels.length > 0
                        ? `
                    <div class="p4-slots-bar">
                        <strong style="font-size:7pt; color:var(--print-accent); text-transform:uppercase; margin-right:1mm;">Zauberplätze:</strong>
                        ${slotLevels
                            .map((lvl) => {
                                const count = mergedSlots[lvl];
                                const boxes = Array.from({ length: count }, () => '<span class="p4-slot-box"></span>').join('');
                                return `<span class="p4-slot-group"><span class="p4-slot-lvl">Grad ${lvl}:</span>${boxes}</span>`;
                            })
                            .join('')}
                    </div>
                `
                        : ''
                }

                <div class="p4-spells-cols">
                    <div class="p4-spells-col" data-spell-col="0">${col0.join('')}</div>
                    <div class="p4-spells-col" data-spell-col="1">${col1.join('')}</div>
                </div>
            </div>

            ${pageFooterHtml(m.name, 'Kernbogen · Zauberwirken & Zauberliste')}
        </section>
    `;
}

/* ==========================================================================
   OPTIONALE 3×3-DIN-A4-KARTENBÖGEN (Zauber, Gegenstände, Merkmale/Talente)
   ========================================================================== */

function chunkArray(arr, size) {
    const out = [];
    for (let i = 0; i < arr.length; i += size) {
        out.push(arr.slice(i, i + size));
    }
    return out;
}

function renderSpellCardHtml(sp, characterName) {
    const r = sp.resolved;
    const s = r?.setters || {};
    const lvlLabel = sp.level === 0 ? 'Zaubertrick' : `Zauber · Grad ${sp.level}`;
    const school = s.school || '';
    const flags = [
        s.isConcentration === 'true' ? 'Konzentration' : '',
        s.isRitual === 'true' ? 'Ritual' : '',
        sp.alwaysPrepared ? 'Immer vorb.' : ''
    ]
        .filter(Boolean)
        .join(' · ');

    const compParts = [];
    if (s.hasVerbalComponent === 'true') compParts.push('V');
    if (s.hasSomaticComponent === 'true') compParts.push('G');
    if (s.hasMaterialComponent === 'true') {
        compParts.push(s.materialComponent ? `M (${s.materialComponent})` : 'M');
    }

    const bodyHtml = r?.descriptionHtml
        ? r.descriptionHtml
        : '<p><em>Kein Regeltext im DnD4Tyria-Katalog hinterlegt.</em></p>';

    return `
        <article class="print-card">
            <div class="print-card-inner">
                <div class="print-card-head">
                    <div class="print-card-kicker">
                        <span>${escapeHtml(lvlLabel)}</span>
                        <span>${escapeHtml(school)}</span>
                    </div>
                    <div class="print-card-title">${escapeHtml(sp.name)}</div>
                </div>
                <div class="print-card-meta">
                    <div><strong>Zeit:</strong> ${escapeHtml(s.time || '–')}</div>
                    <div><strong>Reichw.:</strong> ${escapeHtml(s.range || '–')}</div>
                    <div><strong>Dauer:</strong> ${escapeHtml(s.duration || '–')}</div>
                    <div><strong>Komp.:</strong> ${escapeHtml(compParts.join(', ') || '–')}</div>
                </div>
                <div class="print-card-body" data-autoshrink="card">${bodyHtml}</div>
                <div class="print-card-foot">
                    <span>${escapeHtml(characterName)}</span>
                    <span>${escapeHtml(flags || sp.casterName || 'Zauber')}</span>
                </div>
            </div>
        </article>
    `;
}

function renderItemCardHtml(item, characterName) {
    const r = item.resolved;
    const rarityLabel = r?.rarity?.label || RARITY_LABELS[r?.rarity?.key] || '';
    const category = r?.category || (item.isCustom ? 'Eigener Gegenstand' : 'Gegenstand');
    const weightVal = (r?.weightLb ?? item.customWeightLb ?? 0) * (item.amount || 1);
    const statusParts = [];
    if (item.equipped) statusParts.push('Ausgerüstet');
    if (item.attuned) statusParts.push('Eingestimmt');
    else if (r?.attunement?.required) statusParts.push('Einstimmung nötig');

    const bodyParts = [];
    if (r?.descriptionHtml) {
        bodyParts.push(r.descriptionHtml);
    } else if (r?.plainDescription) {
        bodyParts.push(`<p>${escapeHtml(r.plainDescription)}</p>`);
    }
    if (item.notes) {
        bodyParts.push(`<p><strong>Notiz:</strong> ${escapeHtml(item.notes)}</p>`);
    }
    if (bodyParts.length === 0) {
        bodyParts.push('<p><em>Keine weitere Beschreibung hinterlegt.</em></p>');
    }

    return `
        <article class="print-card">
            <div class="print-card-inner">
                <div class="print-card-head">
                    <div class="print-card-kicker">
                        <span>${escapeHtml(category)}</span>
                        <span>${escapeHtml(rarityLabel)}</span>
                    </div>
                    <div class="print-card-title">${item.amount > 1 ? `${item.amount}× ` : ''}${escapeHtml(item.displayName)}</div>
                </div>
                <div class="print-card-meta">
                    <div><strong>Gewicht:</strong> ${escapeHtml(formatWeightCompact(weightVal))}</div>
                    <div><strong>Ort/Slot:</strong> ${escapeHtml(item.location || r?.slot || 'Inventar')}</div>
                    ${statusParts.length ? `<div class="print-card-meta-full"><strong>Status:</strong> ${escapeHtml(statusParts.join(' · '))}</div>` : ''}
                </div>
                <div class="print-card-body" data-autoshrink="card">${bodyParts.join('')}</div>
                <div class="print-card-foot">
                    <span>${escapeHtml(characterName)}</span>
                    <span>Gegenstandskarte</span>
                </div>
            </div>
        </article>
    `;
}

function renderFeatureCardHtml(feat, characterName) {
    const metaBadges = [feat.action, feat.usage].filter(Boolean);
    const bodyParts = [];
    if (feat.descHtml) {
        bodyParts.push(feat.descHtml);
    } else if (feat.sheetText) {
        bodyParts.push(`<p>${escapeHtml(feat.sheetText)}</p>`);
    }

    return `
        <article class="print-card">
            <div class="print-card-inner">
                <div class="print-card-head">
                    <div class="print-card-kicker">
                        <span>${escapeHtml(feat.typeLabel)}</span>
                        <span>${escapeHtml(feat.action || '')}</span>
                    </div>
                    <div class="print-card-title">${escapeHtml(feat.name)}</div>
                </div>
                ${
                    metaBadges.length > 0
                        ? `<div class="print-card-meta"><div class="print-card-meta-full"><strong>Einsatz:</strong> ${escapeHtml(metaBadges.join(' · '))}</div></div>`
                        : ''
                }
                <div class="print-card-body" data-autoshrink="card">${bodyParts.join('')}</div>
                <div class="print-card-foot">
                    <span>${escapeHtml(characterName)}</span>
                    <span>Merkmalskarte</span>
                </div>
            </div>
        </article>
    `;
}

function renderCompanionCardHtml(comp, characterName) {
    if (!comp) return '';

    const abilitiesRow = ABILITY_KEYS.map((k) => {
        const ab = comp.abilities?.[k];
        if (!ab) return '';
        return `<div class="print-comp-ab-cell"><span>${escapeHtml(ab.short)}</span><strong>${ab.score} (${formatMod(ab.modifier)})</strong></div>`;
    }).join('');

    const traitsAndActions = [];
    for (const t of comp.traits || []) {
        traitsAndActions.push(
            `<p><strong>${escapeHtml(t.name)}:</strong> ${escapeHtml(t.sheetText || t.plainDescription || '')}</p>`
        );
    }
    if ((comp.actions || []).length > 0) {
        traitsAndActions.push(`<p class="print-comp-section-lbl">Aktionen</p>`);
        for (const a of comp.actions) {
            const usageTxt = a.sheetUsage ? ` (${a.sheetUsage})` : '';
            traitsAndActions.push(
                `<p><strong>${escapeHtml(a.name)}${escapeHtml(usageTxt)}:</strong> ${escapeHtml(a.sheetText || a.plainDescription || '')}</p>`
            );
        }
    }

    const kickerLeft = comp.isPactOfTheChain
        ? 'Vertrauter · Pakt der Kette'
        : comp.isFamiliar
        ? 'Vertrauter'
        : 'Begleiter';

    const titleText = comp.customName ? `${comp.customName} (${comp.name})` : comp.name;

    return `
        <article class="print-card print-card-companion">
            <div class="print-card-inner">
                <div class="print-card-head">
                    <div class="print-card-kicker">
                        <span>${escapeHtml(kickerLeft)}</span>
                        <span>${escapeHtml(comp.size)} · ${escapeHtml(comp.creatureType)} · HG ${escapeHtml(comp.challenge)}</span>
                    </div>
                    <div class="print-card-title">${escapeHtml(titleText)}</div>
                </div>
                <div class="print-card-meta">
                    <div><strong>RK:</strong> ${escapeHtml(comp.acDisplay)}</div>
                    <div><strong>Max-TP:</strong> ${comp.maxHp}${comp.hpFormula ? ` (${escapeHtml(comp.hpFormula)})` : ''}</div>
                    <div class="print-card-meta-full"><strong>Bewegung:</strong> ${escapeHtml(comp.speeds?.display || '–')}</div>
                    ${comp.senses ? `<div class="print-card-meta-full"><strong>Sinne:</strong> ${escapeHtml(comp.senses)}</div>` : ''}
                    ${comp.skillsDisplay ? `<div class="print-card-meta-full"><strong>Fertigkeiten:</strong> ${escapeHtml(comp.skillsDisplay)}</div>` : ''}
                </div>
                <div class="print-comp-ab-row">${abilitiesRow}</div>
                <div class="print-comp-hp-pencil">
                    <span class="print-comp-hp-box">Aktuelle TP:</span>
                    <span class="print-comp-hp-box">Temp. TP:</span>
                    <span class="print-comp-pocket-chk">☐ Taschendim.</span>
                </div>
                <div class="print-card-body" data-autoshrink="card">
                    ${traitsAndActions.length > 0 ? traitsAndActions.join('') : '<p><em>Keine besonderen Merkmale oder Aktionen.</em></p>'}
                </div>
                <div class="print-card-foot">
                    <span>${escapeHtml(characterName)}</span>
                    <span>Begleiterkarte · ÜB +${comp.proficiencyBonus}</span>
                </div>
            </div>
        </article>
    `;
}

function buildCardPagesHtml(title, cardsHtmlList, characterName, pageTypeKey) {
    if (!cardsHtmlList.length) return '';
    const chunks = chunkArray(cardsHtmlList, 9);
    return chunks
        .map((chunk, idx) => {
            const fillers = Array.from({ length: Math.max(0, 9 - chunk.length) }, () => '<div class="print-card-empty"></div>').join('');
            return `
                <section class="print-page print-page-cards" data-print-page="cards-${escapeHtml(pageTypeKey)}-${idx + 1}" data-card-group="${escapeHtml(pageTypeKey)}" data-card-group-title="${escapeHtml(title)}">
                    <div class="print-cards-sheet-header">
                        <span class="print-cards-sheet-title">${escapeHtml(title)} (${idx + 1} / ${chunks.length})</span>
                        <span>${escapeHtml(characterName)} · 3×3 DIN A4 · Zum Ausschneiden</span>
                    </div>
                    <div class="print-card-grid">
                        ${chunk.join('')}
                        ${fillers}
                    </div>
                </section>
            `;
        })
        .join('');
}

/* ==========================================================================
   LAYOUT-SICHERUNG: Auto-Shrink + Überlauf-Fortsetzungsseite(n)
   ========================================================================== */

function handleFeaturesOverflow(stackEl, character) {
    const page1 = stackEl.querySelector('[data-print-page="core-1"]');
    const primaryBox = page1?.querySelector('[data-features-primary="true"]');
    if (!page1 || !primaryBox) return;

    // 1. Erst auf Seite 1 von 8.5pt bis min. 6.0pt herunterskalieren
    const result = fitTextToBox(primaryBox, { startPt: 8.5, minPt: 6.0, stepPt: 0.25 });
    if (!result.overflowed) return;

    // 2. Reicht 6.0pt nicht aus: überstehende Einträge von hinten entfernen
    const poppedNodes = [];
    const overflowNotice = document.createElement('div');
    overflowNotice.className = 'print-overflow-note';
    overflowNotice.textContent = '↳ Weitere Merkmale & Aktionen siehe nachfolgendes Beiblatt.';
    primaryBox.appendChild(overflowNotice);

    while (primaryBox.scrollHeight > primaryBox.clientHeight + 1) {
        const items = primaryBox.querySelectorAll('.print-feature-item');
        if (items.length <= 1) break;
        const lastItem = items[items.length - 1];
        poppedNodes.unshift(lastItem);
        lastItem.remove();
    }

    if (poppedNodes.length === 0) {
        overflowNotice.remove();
        return;
    }

    // 3. Überlaufende Einträge sauber auf eine (oder mehrere) Beiblatt-Seiten verteilen
    let insertAfter = page1;
    let contPageNum = 1;
    const remaining = poppedNodes.slice();

    while (remaining.length > 0) {
        const contPage = createContinuationPageEl(character.meta.name, contPageNum++);
        insertAfter.insertAdjacentElement('afterend', contPage);
        insertAfter = contPage;

        const cols = [
            contPage.querySelector('[data-cont-col="0"]'),
            contPage.querySelector('[data-cont-col="1"]')
        ];

        for (const col of cols) {
            col.style.fontSize = '8pt';
            col.style.lineHeight = '1.24';
            while (remaining.length > 0) {
                const nextNode = remaining[0];
                col.appendChild(nextNode);
                if (col.scrollHeight > col.clientHeight + 1) {
                    // Versuche die Spalte erst bis 6.0pt zu schrumpfen
                    const shrinkRes = fitTextToBox(col, { startPt: 8.0, minPt: 6.0, stepPt: 0.25 });
                    if (shrinkRes.overflowed && col.children.length > 1) {
                        nextNode.remove();
                        break;
                    }
                }
                remaining.shift();
            }
        }
    }
}

function handleSpellsOverflow(stackEl, character) {
    const page4 = stackEl.querySelector('[data-print-page="core-4"]');
    if (!page4) return;
    const cols = Array.from(page4.querySelectorAll('.p4-spells-col'));
    if (cols.length < 2) return;

    // Erst beide Spalten einheitlich von 8.25pt bis 6.0pt schrumpfen
    let fontPt = 8.25;
    const applyFont = (pt) => {
        for (const col of cols) {
            col.style.fontSize = `${pt}pt`;
            col.style.lineHeight = pt <= 6.5 ? '1.13' : pt <= 7.25 ? '1.18' : '1.23';
        }
    };
    applyFont(fontPt);

    const anyOverflow = () => cols.some((c) => c.scrollHeight > c.clientHeight + 1);
    while (anyOverflow() && fontPt > 6.0) {
        fontPt = Math.max(6.0, Number((fontPt - 0.25).toFixed(2)));
        applyFont(fontPt);
    }

    if (!anyOverflow()) return;

    // Falls selbst bei 6.0pt noch zu viele Zauber (z. B. hochstufiger Kleriker/Magier):
    // Alle Zaubergruppen sauber über Spalten + ggf. Zusatzseite „Beiblatt: Weitere Zauber“ verteilen
    const allGroups = [];
    for (const col of cols) {
        while (col.firstElementChild) {
            allGroups.push(col.firstElementChild);
            col.firstElementChild.remove();
        }
    }

    const overflowGroups = [];
    for (const col of cols) {
        col.style.fontSize = '6.5pt';
        col.style.lineHeight = '1.15';
        while (allGroups.length > 0) {
            const grp = allGroups[0];
            col.appendChild(grp);
            if (col.scrollHeight > col.clientHeight + 1 && col.children.length > 1) {
                grp.remove();
                break;
            }
            allGroups.shift();
        }
    }
    overflowGroups.push(...allGroups);

    let insertAfter = page4;
    let extraIdx = 1;
    while (overflowGroups.length > 0) {
        const contPage = document.createElement('section');
        contPage.className = 'print-page print-page-continuation';
        contPage.dataset.printPage = `core-4-cont-${extraIdx}`;
        contPage.innerHTML = `
            ${cornerOrnamentsHtml()}
            ${compactHeaderHtml(
                `${character.meta.name} – Zauberbogen (Fortsetzung${extraIdx > 1 ? ` ${extraIdx}` : ''})`,
                '☐ vorbereitbar · ☑ vorbereitet · • stets vorb. · ✦ Zaubertrick'
            )}
            <div class="p4-spells-cols">
                <div class="p4-spells-col" data-spell-cont-col="0"></div>
                <div class="p4-spells-col" data-spell-cont-col="1"></div>
            </div>
            ${pageFooterHtml(character.meta.name, 'Kernbogen · Zauberliste (Fortsetzung)')}
        `;
        insertAfter.insertAdjacentElement('afterend', contPage);
        insertAfter = contPage;
        extraIdx++;

        const extraCols = Array.from(contPage.querySelectorAll('.p4-spells-col'));
        for (const col of extraCols) {
            col.style.fontSize = '7.5pt';
            col.style.lineHeight = '1.2';
            while (overflowGroups.length > 0) {
                const grp = overflowGroups[0];
                col.appendChild(grp);
                if (col.scrollHeight > col.clientHeight + 1) {
                    const res = fitTextToBox(col, { startPt: 7.5, minPt: 6.0, stepPt: 0.25 });
                    if (res.overflowed && col.children.length > 1) {
                        grp.remove();
                        break;
                    }
                }
                overflowGroups.shift();
            }
        }
    }
}

/**
 * Falls eine einzelne 3×3-Karte selbst bei 6.0pt noch überläuft (z. B. lange
 * Klassenmerkmale wie „Zauberwirken“ oder komplexe magische Artefakte), wird
 * der überstehende Teil sauber auf eine direkt folgende „(Fortsetzung)“-Karte
 * aufgeteilt und die jeweilige Kartengruppe wieder sauber in 3×3-Bögen umbrochen.
 */
function splitAndFitCardGroups(stackEl, characterName) {
    const groupOrder = [];
    const groupPages = new Map();
    for (const page of stackEl.querySelectorAll('.print-page-cards[data-card-group]')) {
        const key = page.dataset.cardGroup;
        if (!groupPages.has(key)) {
            groupOrder.push(key);
            groupPages.set(key, []);
        }
        groupPages.get(key).push(page);
    }

    const splitSingleParagraphIfNeeded = (bodyEl) => {
        // Wenn nur 1 Block-Kind überläuft, an Satzgrenzen in zwei <p> aufteilen
        if (bodyEl.children.length === 1 && bodyEl.firstElementChild.tagName === 'P') {
            const p = bodyEl.firstElementChild;
            const text = p.textContent || '';
            // Deutsche Ordinalzahlen (z. B. „18. Stufe“) nicht als Satzende trennen
            const sentences = text.match(/(?:[^.!?]|\d\.)+[.!?]+(?:\s+|$)|(?:[^.!?]|\d\.)+$/g);
            if (sentences && sentences.length >= 2) {
                const mid = Math.ceil(sentences.length / 2);
                p.textContent = sentences.slice(0, mid).join('').trim();
                const p2 = document.createElement('p');
                p2.textContent = sentences.slice(mid).join('').trim();
                bodyEl.appendChild(p2);
            }
        }
    };

    const createContinuationCard = (sourceCard, overflowNodes, partNum) => {
        const clone = sourceCard.cloneNode(true);
        const titleEl = clone.querySelector('.print-card-title');
        if (titleEl) {
            const baseTitle = titleEl.dataset.baseTitle || titleEl.textContent.replace(/\s*\(Teil\s+\d+\)\s*$/i, '').trim();
            titleEl.dataset.baseTitle = baseTitle;
            titleEl.textContent = `${baseTitle} (Teil ${partNum})`;
        }
        // Meta-Leiste / Begleiter-Header-Zeilen auf Fortsetzungskarte entfernen für maximalen Regeltext-Platz
        clone.querySelector('.print-card-meta')?.remove();
        clone.querySelector('.print-comp-ab-row')?.remove();
        clone.querySelector('.print-comp-hp-pencil')?.remove();
        const body = clone.querySelector('.print-card-body');
        if (body) {
            body.innerHTML = '';
            body.style.fontSize = '7.5pt';
            body.style.lineHeight = '1.2';
            for (const n of overflowNodes) {
                body.appendChild(n);
            }
        }
        return clone;
    };

    for (const groupKey of groupOrder) {
        const pages = groupPages.get(groupKey);
        const groupTitle = pages[0]?.dataset.cardGroupTitle || 'Karten';
        const anchorNext = pages[pages.length - 1].nextElementSibling;

        // Alle Karten dieser Gruppe sammeln (noch im DOM für exakte 3×3-Geometrie)
        const expandedCards = [];
        let needsRepagination = false;

        for (const page of pages) {
            const cards = Array.from(page.querySelectorAll('.print-card'));
            for (const card of cards) {
                const body = card.querySelector('[data-autoshrink="card"]');
                const res = fitTextToBox(body, { startPt: 8.0, minPt: 6.0, stepPt: 0.25 });
                expandedCards.push(card);

                if (res.overflowed && body) {
                    let currentCard = card;
                    let currentBody = body;
                    let partNum = 2;
                    let safety = 0;

                    while (currentBody.scrollHeight > currentBody.clientHeight + 1 && safety < 4) {
                        safety++;
                        splitSingleParagraphIfNeeded(currentBody);
                        if (currentBody.children.length <= 1) break;

                        const popped = [];
                        while (currentBody.scrollHeight > currentBody.clientHeight + 1 && currentBody.children.length > 1) {
                            const lastChild = currentBody.lastElementChild;
                            popped.unshift(lastChild);
                            lastChild.remove();
                        }
                        if (popped.length === 0) break;

                        // Original-Titel beim ersten Split als (Teil 1) kennzeichnen
                        if (partNum === 2) {
                            const origTitle = card.querySelector('.print-card-title');
                            if (origTitle && !origTitle.dataset.baseTitle) {
                                origTitle.dataset.baseTitle = origTitle.textContent.trim();
                                origTitle.textContent = `${origTitle.dataset.baseTitle} (Teil 1)`;
                            }
                        }

                        const contCard = createContinuationCard(card, popped, partNum++);
                        // Temporär in das Grid hängen, damit clientHeight/scrollHeight real messbar sind
                        currentCard.insertAdjacentElement('afterend', contCard);
                        const contBody = contCard.querySelector('[data-autoshrink="card"]');
                        fitTextToBox(contBody, { startPt: 7.75, minPt: 6.0, stepPt: 0.25 });

                        expandedCards.push(contCard);
                        needsRepagination = true;
                        currentCard = contCard;
                        currentBody = contBody;
                    }
                }
            }
        }

        if (!needsRepagination) continue;

        // Alte Seiten dieser Kartengruppe entfernen und sauber in 3×3-Seiten neu aufbauen
        for (const oldPage of pages) oldPage.remove();

        const chunks = chunkArray(expandedCards, 9);
        chunks.forEach((chunk, idx) => {
            const newPage = document.createElement('section');
            newPage.className = 'print-page print-page-cards';
            newPage.dataset.printPage = `cards-${groupKey}-${idx + 1}`;
            newPage.dataset.cardGroup = groupKey;
            newPage.dataset.cardGroupTitle = groupTitle;
            newPage.innerHTML = `
                <div class="print-cards-sheet-header">
                    <span class="print-cards-sheet-title">${escapeHtml(groupTitle)} (${idx + 1} / ${chunks.length})</span>
                    <span>${escapeHtml(characterName)} · 3×3 DIN A4 · Zum Ausschneiden</span>
                </div>
                <div class="print-card-grid"></div>
            `;
            const grid = newPage.querySelector('.print-card-grid');
            for (const cardEl of chunk) grid.appendChild(cardEl);
            for (let f = chunk.length; f < 9; f++) {
                const empty = document.createElement('div');
                empty.className = 'print-card-empty';
                grid.appendChild(empty);
            }

            if (anchorNext) {
                stackEl.insertBefore(newPage, anchorNext);
            } else {
                stackEl.appendChild(newPage);
            }
        });

        // Finaler Fit-Check im finalen 3×3-Grid
        stackEl.querySelectorAll(`[data-card-group="${groupKey}"] [data-autoshrink="card"]`).forEach((el) => {
            fitTextToBox(el, { startPt: 8.0, minPt: 6.0, stepPt: 0.25 });
        });
    }
}

function runAllLayoutFits(stackEl, character) {
    // Seite 1: Angriffe & Übungen/Sprachen
    stackEl.querySelectorAll('[data-autoshrink="attacks"]').forEach((el) => {
        fitTextToBox(el, { startPt: 8.5, minPt: 6.0, stepPt: 0.25 });
    });
    stackEl.querySelectorAll('[data-autoshrink="profs"]').forEach((el) => {
        fitTextToBox(el, { startPt: 8.0, minPt: 6.0, stepPt: 0.25 });
    });

    // Seite 1: Merkmale & Talente (inkl. Beiblatt-Überlauf)
    handleFeaturesOverflow(stackEl, character);

    // Seite 2: RP-Boxen & Hintergrundgeschichte
    stackEl.querySelectorAll('[data-autoshrink="rp"]').forEach((el) => {
        fitTextToBox(el, { startPt: 8.5, minPt: 6.0, stepPt: 0.25 });
    });
    stackEl.querySelectorAll('[data-autoshrink="story"]').forEach((el) => {
        fitTextToBox(el, { startPt: 8.5, minPt: 6.0, stepPt: 0.25 });
    });

    // Seite 3: Inventar-Tabellen & Magische Kurzbeschreibungen
    stackEl.querySelectorAll('[data-autoshrink="inv-gear"], [data-autoshrink="inv-magic"], [data-autoshrink="inv-desc"]').forEach((el) => {
        fitTextToBox(el, { startPt: 8.25, minPt: 6.0, stepPt: 0.25 });
    });

    // Seite 4: Zauberliste (inkl. Fortsetzung bei sehr großen Zauberbüchern)
    handleSpellsOverflow(stackEl, character);

    // 3×3-Kartenbögen: Auto-Shrink bis 6.0pt + automatische Fortsetzungskarte bei Überlänge
    splitAndFitCardGroups(stackEl, character.meta.name);

    // Einheitliche Seitennummerierung nach allen dynamischen Überlaufseiten
    const allPages = Array.from(stackEl.querySelectorAll('.print-page'));
    const total = allPages.length;
    allPages.forEach((pageEl, idx) => {
        const numEl = pageEl.querySelector('.print-page-num');
        if (numEl) {
            numEl.textContent = `Seite ${idx + 1} / ${total}`;
        }
    });

    return total;
}

/* ==========================================================================
   RENDERING IN #char-print-root (Vorschau oder direkter window.print())
   ========================================================================== */

function getOrCreatePrintRoot() {
    let root = document.getElementById('char-print-root');
    if (!root) {
        root = document.createElement('div');
        root.id = 'char-print-root';
        root.className = 'char-print-root';
        document.body.appendChild(root);
    }
    return root;
}

function buildPrintDocumentIntoRoot(character, config, { preview = false } = {}) {
    const printRoot = getOrCreatePrintRoot();
    const pagesHtml = [];

    if (config.coreSheet) {
        pagesHtml.push(buildPage1Html(character));
        pagesHtml.push(buildPage2Html(character));
        pagesHtml.push(buildPage3Html(character));
        if (character.spellcasting?.length > 0) {
            pagesHtml.push(buildPage4Html(character));
        }
    }

    if (config.spellCards) {
        const spells = collectSpellCards(character, config.spellCardsMode);
        const cards = spells.map((sp) => renderSpellCardHtml(sp, character.meta.name));
        pagesHtml.push(buildCardPagesHtml('Zauberkarten', cards, character.meta.name, 'spells'));
    }

    if (config.itemCards) {
        const items = collectItemCards(character, config.itemCardsMode);
        const cards = items.map((it) => renderItemCardHtml(it, character.meta.name));
        pagesHtml.push(buildCardPagesHtml('Gegenstandskarten', cards, character.meta.name, 'items'));
    }

    if (config.featureCards) {
        const features = collectFeatureCards(character);
        const cards = features.map((f) => renderFeatureCardHtml(f, character.meta.name));
        pagesHtml.push(buildCardPagesHtml('Merkmals- & Talentkarten', cards, character.meta.name, 'features'));
    }

    if (config.companionCard && character.companion) {
        const cards = (character.companions?.length ? character.companions : [character.companion])
            .map((comp) => renderCompanionCardHtml(comp, character.meta.name))
            .filter(Boolean);
        pagesHtml.push(buildCardPagesHtml('Vertrauten- & Begleiterkarte', cards, character.meta.name, 'companion'));
    }

    const previewBarHtml = preview
        ? `
            <div class="print-preview-bar">
                <div class="print-preview-bar-title">
                    <span>🖨️ DIN-A4-Druckvorschau – ${escapeHtml(character.meta.name)}</span>
                    <span class="print-preview-bar-meta" id="print-preview-page-count"></span>
                </div>
                <div class="print-preview-bar-actions">
                    <button type="button" class="char-btn char-btn-primary" data-print-preview-go>
                        🖨️ Jetzt drucken / Als PDF speichern
                    </button>
                    <button type="button" class="char-btn" data-print-preview-close>
                        ✕ Schließen
                    </button>
                </div>
            </div>
        `
        : '';

    printRoot.innerHTML = `
        ${previewBarHtml}
        <div class="print-pages-stack">${pagesHtml.join('')}</div>
    `;

    // Zum exakten Messen in 190mm × 277mm Druckgeometrie mounten
    printRoot.classList.remove('is-preview', 'is-measuring');
    printRoot.classList.add(preview ? 'is-preview' : 'is-measuring');
    printRoot.setAttribute('aria-hidden', preview ? 'false' : 'true');

    const stackEl = printRoot.querySelector('.print-pages-stack');
    const totalPages = runAllLayoutFits(stackEl, character);

    if (preview) {
        const countEl = printRoot.querySelector('#print-preview-page-count');
        if (countEl) {
            const hasCont = Boolean(stackEl.querySelector('.print-page-continuation'));
            countEl.textContent = `${totalPages} DIN-A4-Seite${totalPages === 1 ? '' : 'n'}${hasCont ? ' (inkl. Beiblatt)' : ''}`;
        }

        const closePreview = () => {
            printRoot.classList.remove('is-preview', 'is-measuring');
            printRoot.setAttribute('aria-hidden', 'true');
            printRoot.innerHTML = '';
            document.removeEventListener('keydown', onEsc);
        };

        const onEsc = (e) => {
            if (e.key === 'Escape') closePreview();
        };
        document.addEventListener('keydown', onEsc);

        printRoot.querySelector('[data-print-preview-close]')?.addEventListener('click', closePreview);
        printRoot.querySelector('[data-print-preview-go]')?.addEventListener('click', () => {
            window.print();
        });
    }

    return { printRoot, totalPages };
}

function triggerDirectPrint(character, config) {
    const { printRoot } = buildPrintDocumentIntoRoot(character, config, { preview: false });

    const cleanup = () => {
        printRoot.classList.remove('is-measuring');
        window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);

    // Kurzer Frame-Puffer, damit Bilder/Layout komplett gezeichnet sind
    window.requestAnimationFrame(() => {
        window.print();
        // Fallback, falls Browser kein afterprint feuert
        window.setTimeout(cleanup, 1500);
    });
}

/* ==========================================================================
   DRUCK-KONFIGURATIONSDIALOG
   ========================================================================== */

export function openPrintConfigModal({ character }) {
    if (!character) return;

    const existing = document.getElementById('char-print-config-backdrop');
    if (existing) existing.remove();

    const hasSpells = (character.spellcasting || []).length > 0;
    const preparedSpellsCount = collectSpellCards(character, 'prepared').length;
    const allSpellsCount = collectSpellCards(character, 'all').length;
    const cardItemsCount = collectItemCards(character, 'cardFlag').length;
    const allItemsCount = collectItemCards(character, 'all').length;
    const featureCardsCount = collectFeatureCards(character).length;
    const companionCount = character.companion ? (character.companions?.length || 1) : 0;

    const corePagesLabel = hasSpells ? 'Seiten 1–4' : 'Seiten 1–3 (kein Zauberwirker)';
    const pagesOf = (n) => (n > 0 ? `${n} Karte${n === 1 ? '' : 'n'} · ${Math.ceil(n / 9)} Seite${Math.ceil(n / 9) === 1 ? '' : 'n'}` : '0 Karten');

    const backdrop = document.createElement('div');
    backdrop.id = 'char-print-config-backdrop';
    backdrop.className = 'char-modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Charakterblatt drucken oder als PDF speichern');

    backdrop.innerHTML = `
        <div class="char-modal" style="max-width:600px;">
            <div class="char-modal-header">
                <h3 class="char-modal-title">🖨️ Charakterblatt drucken / PDF – ${escapeHtml(character.meta.name)}</h3>
                <button type="button" class="char-modal-close" data-print-modal-close aria-label="Schließen">✕</button>
            </div>
            <div class="char-modal-body">
                <div class="print-config-grid">
                    <label class="print-config-option">
                        <input type="checkbox" id="pc-core" checked />
                        <div class="print-config-option-body">
                            <div class="print-config-option-title">
                                <span>Kernbogen (${escapeHtml(corePagesLabel)})</span>
                                <span class="print-config-count-badge">DIN A4 · S/W-Graustufen</span>
                            </div>
                            <div class="print-config-option-desc">
                                Seite 1: DnD4Tyria-Logo, Porträt, Kampf, Attribute, Fertigkeiten, Angriffe &amp; Kurzmerkmale (bei Überlauf inkl. Beiblatt) ·
                                Seite 2: Erscheinung, Persönlichkeit &amp; Geschichte ·
                                Seite 3: Inventar, Münzen &amp; Traglast${hasSpells ? ' · Seite 4: Zauberbogen &amp; Zauberplätze' : ''}.
                            </div>
                        </div>
                    </label>

                    <div class="print-config-option">
                        <input type="checkbox" id="pc-spell-cards" ${hasSpells && allSpellsCount > 0 ? '' : 'disabled'} />
                        <div class="print-config-option-body">
                            <label for="pc-spell-cards" class="print-config-option-title" style="cursor:pointer;">
                                <span>Zauberkarten (3×3 DIN A4)</span>
                                <span class="print-config-count-badge" id="pc-spell-badge">${pagesOf(preparedSpellsCount)}</span>
                            </label>
                            <div class="print-config-option-desc">
                                Ausschneidbare Spieltisch-Karten mit Grad, Schule, Zeit, Reichweite, Dauer, Komponenten &amp; Volltext.
                            </div>
                            ${
                                hasSpells && allSpellsCount > 0
                                    ? `
                                <div class="print-config-suboptions">
                                    <label>
                                        <input type="radio" name="pc-spell-mode" value="prepared" checked />
                                        Zaubertricks &amp; vorbereitete (${preparedSpellsCount})
                                    </label>
                                    <label>
                                        <input type="radio" name="pc-spell-mode" value="all" />
                                        Alle Zauber (${allSpellsCount})
                                    </label>
                                </div>
                            `
                                    : ''
                            }
                        </div>
                    </div>

                    <div class="print-config-option">
                        <input type="checkbox" id="pc-item-cards" ${allItemsCount > 0 ? '' : 'disabled'} />
                        <div class="print-config-option-body">
                            <label for="pc-item-cards" class="print-config-option-title" style="cursor:pointer;">
                                <span>Gegenstandskarten (3×3 DIN A4)</span>
                                <span class="print-config-count-badge" id="pc-item-badge">${pagesOf(cardItemsCount)}</span>
                            </label>
                            <div class="print-config-option-desc">
                                Handout-Karten für magische/besondere Items oder das gesamte Inventar inkl. Kategorie, Gewicht &amp; Regeln.
                            </div>
                            ${
                                allItemsCount > 0
                                    ? `
                                <div class="print-config-suboptions">
                                    <label>
                                        <input type="radio" name="pc-item-mode" value="cardFlag" checked />
                                        Magische &amp; markierte Items (${cardItemsCount})
                                    </label>
                                    <label>
                                        <input type="radio" name="pc-item-mode" value="all" />
                                        Alle Inventar-Items (${allItemsCount})
                                    </label>
                                </div>
                            `
                                    : ''
                            }
                        </div>
                    </div>

                    <label class="print-config-option">
                        <input type="checkbox" id="pc-feature-cards" ${featureCardsCount > 0 ? '' : 'disabled'} />
                        <div class="print-config-option-body">
                            <div class="print-config-option-title">
                                <span>Merkmals- &amp; Talentkarten (3×3 DIN A4)</span>
                                <span class="print-config-count-badge">${pagesOf(featureCardsCount)}</span>
                            </div>
                            <div class="print-config-option-desc">
                                Vollständige Regeltexte aller aktiven Völker-, Klassen-, Subklassen- und Talent-Merkmale.
                            </div>
                        </div>
                    </label>

                    <label class="print-config-option">
                        <input type="checkbox" id="pc-companion-card" ${companionCount > 0 ? '' : 'disabled'} />
                        <div class="print-config-option-body">
                            <div class="print-config-option-title">
                                <span>Vertrauten- / Begleiterkarte (3×3)</span>
                                <span class="print-config-count-badge" id="pc-companion-badge">${
                                    companionCount > 0
                                        ? `${escapeHtml(character.companion.displayName)} · ${pagesOf(companionCount)}`
                                        : 'Kein Vertrauter aktiv'
                                }</span>
                            </div>
                            <div class="print-config-option-desc">
                                Kompakter 3×3-Statblock mit Attributen, RK, Max-TP, Bleistift-TP-Kästchen sowie Kurztexten aller Merkmale &amp; Aktionen.
                            </div>
                        </div>
                    </label>
                </div>

                <div class="print-config-hint">
                    <strong>Tipp für den PDF-Export:</strong> Im Browser-Druckdialog „Als PDF speichern“ wählen, Papierformat <strong>DIN A4</strong> (Hochformat) und <em>Hintergrundgrafiken</em> aktivieren.
                </div>

                <div class="print-config-actions">
                    <button type="button" class="char-btn" data-print-modal-close>Abbrechen</button>
                    <button type="button" class="char-btn" id="pc-btn-preview">👁️ Vorschau anzeigen</button>
                    <button type="button" class="char-btn char-btn-primary" id="pc-btn-print">🖨️ Drucken / PDF</button>
                </div>
            </div>
        </div>
    `;

    document.body.appendChild(backdrop);

    const closeModal = () => {
        backdrop.remove();
        document.removeEventListener('keydown', onKeyDown);
    };

    const onKeyDown = (e) => {
        if (e.key === 'Escape') closeModal();
    };
    document.addEventListener('keydown', onKeyDown);

    const readConfig = () => {
        const spellMode = backdrop.querySelector('input[name="pc-spell-mode"]:checked')?.value || 'prepared';
        const itemMode = backdrop.querySelector('input[name="pc-item-mode"]:checked')?.value || 'cardFlag';
        return {
            coreSheet: Boolean(backdrop.querySelector('#pc-core')?.checked),
            spellCards: Boolean(backdrop.querySelector('#pc-spell-cards')?.checked),
            spellCardsMode: spellMode,
            itemCards: Boolean(backdrop.querySelector('#pc-item-cards')?.checked),
            itemCardsMode: itemMode,
            featureCards: Boolean(backdrop.querySelector('#pc-feature-cards')?.checked),
            companionCard: Boolean(backdrop.querySelector('#pc-companion-card')?.checked)
        };
    };

    const updateButtonsState = () => {
        const cfg = readConfig();
        const nothingSelected =
            !cfg.coreSheet && !cfg.spellCards && !cfg.itemCards && !cfg.featureCards && !cfg.companionCard;
        const previewBtn = backdrop.querySelector('#pc-btn-preview');
        const printBtn = backdrop.querySelector('#pc-btn-print');
        if (previewBtn) previewBtn.disabled = nothingSelected;
        if (printBtn) printBtn.disabled = nothingSelected;
    };

    backdrop.querySelectorAll('input[name="pc-spell-mode"]').forEach((radio) => {
        radio.addEventListener('change', () => {
            const badge = backdrop.querySelector('#pc-spell-badge');
            if (badge) {
                badge.textContent = pagesOf(radio.value === 'all' ? allSpellsCount : preparedSpellsCount);
            }
            const cb = backdrop.querySelector('#pc-spell-cards');
            if (cb && !cb.disabled) cb.checked = true;
            updateButtonsState();
        });
    });

    backdrop.querySelectorAll('input[name="pc-item-mode"]').forEach((radio) => {
        radio.addEventListener('change', () => {
            const badge = backdrop.querySelector('#pc-item-badge');
            if (badge) {
                badge.textContent = pagesOf(radio.value === 'all' ? allItemsCount : cardItemsCount);
            }
            const cb = backdrop.querySelector('#pc-item-cards');
            if (cb && !cb.disabled) cb.checked = true;
            updateButtonsState();
        });
    });

    backdrop.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
        cb.addEventListener('change', updateButtonsState);
    });

    backdrop.querySelectorAll('[data-print-modal-close]').forEach((btn) => {
        btn.addEventListener('click', closeModal);
    });

    backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeModal();
    });

    backdrop.querySelector('#pc-btn-preview')?.addEventListener('click', () => {
        const cfg = readConfig();
        closeModal();
        buildPrintDocumentIntoRoot(character, cfg, { preview: true });
    });

    backdrop.querySelector('#pc-btn-print')?.addEventListener('click', () => {
        const cfg = readConfig();
        closeModal();
        triggerDirectPrint(character, cfg);
    });

    updateButtonsState();
}
