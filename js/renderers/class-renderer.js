import { renderSpell } from './import-spell-renderer.js';

/**
 * Rendert eine Klasse inklusive ihrer Merkmale und der zugehörigen Zauberliste.
 * @param {XMLDocument} xmlDoc - Das XML-Dokument der Klasse
 * @returns {string} HTML-String
 */
export async function renderClass(xmlDoc) {
    const classElement = xmlDoc.querySelector('element[type="Class"]');
    if (!classElement) return '<p class="error">Klassendaten nicht gefunden.</p>';

    const name = classElement.getAttribute('name');
    const descriptionNode = classElement.querySelector('description');
    
    let html = `<div class="class-detail">
        <h1>${name}</h1>`;
    
    if (descriptionNode) {
        html += `<div class="class-description">
            ${renderNodeContent(descriptionNode)}
        </div>`;
    }

    // 1. Zauberliste identifizieren: In <spellcasting><list>Paladin</list></spellcasting>
    const listNode = xmlDoc.querySelector('spellcasting list');
    if (listNode) {
        const className = listNode.textContent.trim();
        html += await renderClassSpellList(className);
    }

    html += `</div>`;
    return html;
}

/**
 * Hilfsfunktion zum Rendern von XML-Inhalten (behält HTML-Tags wie <p>, <h4>, <table> bei)
 */
function renderNodeContent(node) {
    return Array.from(node.childNodes)
        .map(child => child.nodeType === 3 ? child.textContent : (child.outerHTML || ''))
        .join('');
}

/**
 * Lädt die d4t-spells.xml, filtert Zauber nach Klasse und gruppiert sie nach Level
 */
async function renderClassSpellList(className) {
    try {
        // Pfad zur zentralen Zauber-Datei
        const response = await fetch('aurora/d4t-spells.xml');
        const text = await response.text();
        const parser = new DOMParser();
        const spellsDoc = parser.parseFromString(text, "text/xml");
        
        // Überprüfe auf XML-Parsing-Fehler
        const errorNode = spellsDoc.querySelector('parsererror');
        if (errorNode) {
            console.error("XML-Parsing-Fehler in d4t-spells.xml:", errorNode.textContent);
            return `<p class="error">Fehler beim Parsen der Zauberliste: ${errorNode.textContent}</p>`;
        }

        // Optional: Überprüfe den Content-Type, falls der Server HTML statt XML liefert
        if (!response.headers.get('Content-Type')?.includes('text/xml')) {
            console.warn("Unerwarteter Content-Type für d4t-spells.xml. Erwartet: text/xml, Erhalten:", response.headers.get('Content-Type'));
        }
        
        const allSpells = Array.from(spellsDoc.querySelectorAll('element[type="Spell"]'));
        
        // Filter: Prüfen, ob der Klassenname in <supports> vorkommt
        const filteredSpells = allSpells.filter(spell => {
            const supports = spell.querySelector('supports')?.textContent || '';
            return supports.split(',').map(s => s.trim()).includes(className);
        });

        if (filteredSpells.length === 0) return '';

        // Gruppierung nach Level (aus <set name="level">)
        const spellsByLevel = {};
        filteredSpells.forEach(spell => {
            const level = spell.querySelector('set[name="level"]')?.textContent || '0';
            if (!spellsByLevel[level]) spellsByLevel[level] = [];
            spellsByLevel[level].push(spell);
        });

        let spellHtml = `<hr class="section-divider"><h1>Zauberliste</h1>`;
        
        const sortedLevels = Object.keys(spellsByLevel).sort((a, b) => parseInt(a) - parseInt(b));
        
        sortedLevels.forEach(level => {
            const levelHeader = level === '0' ? 'Zaubertricks (Grad 0)' : `${level}. Grad`;
            spellHtml += `<h2>${levelHeader}</h2>`;
            spellsByLevel[level].forEach(spellNode => {
                spellHtml += renderSpell(spellNode);
            });
        });

        return spellHtml;
    } catch (error) {
        console.error("Fehler beim Rendern der Zauberliste:", error);
        return `<p class="error">Zauberliste konnte nicht geladen werden.</p>`;
    }
}