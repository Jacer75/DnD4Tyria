/**
 * Spezialist für Aurora-Daten (<elements>)
 */
export function renderElements(xmlDoc) {
    const elements = xmlDoc.getElementsByTagName("element");
    let html = "";
    
    for (let el of elements) {
        const type = el.getAttribute("type") || "Eintrag";
        const name = el.getAttribute("name") || "Unbenannt";
        const descriptionNode = el.getElementsByTagName("description")[0];
        const descHtml = descriptionNode ? descriptionNode.innerHTML : "Keine Beschreibung verfügbar.";
        
        html += `
            <article class="dnd-element" style="margin-bottom: 2em; border-bottom: 1px solid #ccc; padding-bottom: 1em;">
                <span class="element-type" style="font-size: 0.8em; text-transform: uppercase; color: #666;">${type}</span>
                <h2 style="margin-top: 0.2em;">${name}</h2>
                <div class="description">${descHtml}</div>
            </article>`;
    }
    
    return html || "<p>Keine Elemente zum Anzeigen gefunden.</p>";
}