/**
 * DnD4Tyria Familiar Renderer
 * Filtert Gefährten nach 'Familiar' und rendert sie als aufklappbare Karten.
 */

export async function renderFamiliarList(xmlDoc) {
    const allElements = Array.from(xmlDoc.querySelectorAll('element'));
    
    // Filter: Nur Elemente, die "Familiar" unterstützen
    const familiars = allElements.filter(el => {
        const supports = el.querySelector('supports')?.textContent || '';
        return supports.split(',').some(s => s.trim() === 'Familiar');
    });

    if (familiars.length === 0) {
        return '<p>Keine Vertrauten in dieser Datei gefunden.</p>';
    }

    let html = `<h1>Vertraute (Familiars)</h1>
                <p class="intro">Ein Vertrauter ist ein Geist, der die Gestalt eines Tieres annimmt. Hier sind die verfügbaren Formen:</p>
                <div class="familiar-container">`;

    familiars.forEach(fam => {
        // Für Familiars deaktivieren wir die Aktionen explizit
        html += renderCompanionEntry(fam, xmlDoc, { showActions: false });
    });

    html += `</div>`;
    return html;
}

/**
 * Kern-Funktion zum Rendern eines Begleiters (Familiar oder Companion).
 * @param {Element} node - Der XML-Knoten <element>
 * @param {XMLDocument} xmlDoc - Das Gesamtdokument zum Auflösen von IDs
 * @param {Object} options - Steuerung der Anzeige (z.B. showActions)
 */
export function renderCompanionEntry(node, xmlDoc, { showActions = true } = {}) {
    const name = node.getAttribute('name');
    const id = node.getAttribute('id');
    const mainDescription = node.querySelector(':scope > description')?.innerHTML || '';

    // Hilfsfunktion für Werte aus <setters>
    const getSet = (prop) => node.querySelector(`set[name="${prop}"]`)?.textContent || '-';

    const type = getSet('type');
    const size = getSet('size');
    const alignment = getSet('alignment');
    const ac = getSet('ac');
    const hp = getSet('hp');
    const speed = getSet('speed');
    const senses = getSet('senses');

    // Stats extrahieren
    const str = getSet('strength');
    const dex = getSet('dexterity');
    const con = getSet('constitution');
    const int = getSet('intelligence');
    const wis = getSet('wisdom');
    const cha = getSet('charisma');

    // Verknüpfte Merkmale und Aktionen auflösen
    const findElementById = (elementId) => xmlDoc.querySelector(`element[id="${elementId.trim()}"]`);
    
    const traitIds = getSet('traits').split(',').filter(id => id.trim());

    let traitsHtml = '';
    traitIds.forEach(tid => {
        const traitEl = findElementById(tid);
        if (traitEl) {
            const tName = traitEl.getAttribute('name');
            const tDesc = traitEl.querySelector('description')?.innerHTML || '';
            traitsHtml += `<div class="familiar-trait"><strong>${tName}.</strong> ${tDesc}</div>`;
        }
    });

    let actionsHtml = '';
    if (showActions) {
        const actionIds = getSet('actions').split(',').filter(id => id.trim());
        if (actionIds.length > 0) {
            actionsHtml = '<h4>Aktionen</h4>';
            actionIds.forEach(aid => {
                const actionEl = findElementById(aid);
                if (actionEl) {
                    const aName = actionEl.getAttribute('name');
                    const aDesc = actionEl.querySelector('description')?.innerHTML || '';
                    actionsHtml += `<div class="familiar-action"><strong>${aName}.</strong> ${aDesc}</div>`;
                }
            });
        }
    }

    // Modifikatoren berechnen (Standard D&D Formel)
    const mod = (val) => {
        const v = parseInt(val.split(' ')[0]); // Falls "13 (natürlich)" drin steht
        if (isNaN(v)) return '';
        const m = Math.floor((v - 10) / 2);
        return ` (${m >= 0 ? '+' : ''}${m})`;
    };

    return `
        <details class="familiar-card" data-id="${id}">
            <summary class="familiar-header">
                <span class="familiar-name">${name}</span>
            </summary>
            <div class="familiar-body">
                <p class="familiar-meta"><em>${size} ${type}, ${alignment}</em></p>
                <hr>
                <div class="familiar-stats-top">
                    <p><strong>Rüstungsklasse:</strong> ${ac}</p>
                    <p><strong>Trefferpunkte:</strong> ${hp}</p>
                    <p><strong>Geschwindigkeit:</strong> ${speed}</p>
                </div>
                <hr>
                <table class="familiar-ability-table">
                    <tr><th>STR</th><th>GES</th><th>KON</th><th>INT</th><th>WEI</th><th>CHA</th></tr>
                    <tr><td>${str}${mod(str)}</td><td>${dex}${mod(dex)}</td><td>${con}${mod(con)}</td><td>${int}${mod(int)}</td><td>${wis}${mod(wis)}</td><td>${cha}${mod(cha)}</td></tr>
                </table>
                <hr>
                <p><strong>Sinne:</strong> ${senses}</p>
                <div class="familiar-description">
                    ${traitsHtml}
                    ${actionsHtml}
                    <div class="familiar-lore">${mainDescription}</div>
                </div>
            </div>
        </details>
    `;
}