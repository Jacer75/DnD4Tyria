/**
 * DnD4Tyria Spell Renderer
 * Erzeugt HTML für Zaubersprüche unter Verwendung von <details> und <summary>
 */

/**
 * Sucht einen Zauber nach ID in der übergebenen XML-Liste und rendert ihn.
 * @param {XMLDocument|Element} xmlSource - Die XML-Quelle (z.B. d4t-spells.xml)
 * @param {string} spellId - Die ID des anzuzeigenden Zaubers
 * @returns {string} HTML-String des Zaubers
 */
export function renderSpellById(xmlSource, spellId) {
    const spellNode = xmlSource.querySelector(`element[id="${spellId}"]`);
    if (!spellNode) {
        return `<p class="error">Zauber mit ID "${spellId}" nicht gefunden.</p>`;
    }
    return renderSpell(spellNode);
}

/**
 * Rendert einen einzelnen Zauber-Knoten in das gewünschte HTML-Format.
 * @param {Element} spellNode - Der XML-Knoten des Zaubers (<element>)
 * @returns {string} HTML-String
 */
export function renderSpell(spellNode) {
    const name = spellNode.getAttribute('name') || 'Unbekannter Zauber';
    const supports = spellNode.querySelector('supports')?.textContent || '';
    const descriptionNode = spellNode.querySelector('description');
    
    // Extrahiert den Inhalt der Beschreibung inklusive HTML-Tags (p, ul, etc.)
    let description = '';
    if (descriptionNode) {
        description = Array.from(descriptionNode.childNodes)
            .map(node => node.nodeType === 3 ? node.textContent : (node.outerHTML || ''))
            .join('');
    }

    // Hilfsfunktion zum Abrufen von Setter-Werten aus <set name="...">
    const getSet = (prop) => {
        const node = spellNode.querySelector(`set[name="${prop}"]`);
        return node ? node.textContent : '';
    };

    const level = getSet('level');
    const school = getSet('school');
    const time = getSet('time');
    const range = getSet('range');
    const duration = getSet('duration');
    const materialComp = getSet('materialComponent');
    
    const isConcentration = getSet('isConcentration') === 'true';
    const isRitual = getSet('isRitual') === 'true';
    const hasV = getSet('hasVerbalComponent') === 'true';
    const hasS = getSet('hasSomaticComponent') === 'true';
    const hasM = getSet('hasMaterialComponent') === 'true';

    // Formatierung des Typs (z.B. "2. Grad Illusion (Ritual, Konzentration)")
    let levelText = level === '0' ? `${school}-Zaubertrick` : `${level}. Grad ${school}`;
    const tags = [];
    if (isRitual) tags.push('Ritual');
    if (isConcentration) tags.push('Konzentration');
    if (tags.length > 0) levelText += ` (${tags.join(', ')})`;

    // Komponenten-String zusammenbauen (V, S, M)
    const components = [];
    if (hasV) components.push('V');
    if (hasS) components.push('S');
    if (hasM) components.push(`M (${materialComp || 'Materialkomponenten'})`);

    return `
        <details class="spell-card" data-spell-id="${spellNode.getAttribute('id')}">
            <summary class="spell-header">
                <span class="spell-name">${name}</span>
                <span class="spell-meta-info">${level === '0' ? 'Trick' : 'Grad ' + level}</span>
            </summary>
            <div class="spell-details-body">
                <p class="spell-type"><em>${levelText}</em></p>
                <div class="spell-stats-grid">
                    <p><strong>Zeit:</strong> ${time}</p>
                    <p><strong>Reichweite:</strong> ${range}</p>
                    <p><strong>Komponenten:</strong> ${components.join(', ') || '-'}</p>
                    <p><strong>Dauer:</strong> ${duration}</p>
                </div>
                <hr class="spell-divider">
                <div class="spell-description-text">
                    ${description}
                </div>
                ${supports ? `<p class="spell-classes-list"><small><strong>Verfügbar für:</strong> ${supports}</small></p>` : ''}
            </div>
        </details>
    `;
}