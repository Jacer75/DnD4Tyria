/**
 * Spezialist für Landing-Pages (<page>)
 */
export function renderPage(xmlDoc) {
    const title = xmlDoc.getElementsByTagName("title")[0]?.textContent || "Kein Titel";
    const descriptionNode = xmlDoc.getElementsByTagName("description")[0];
    // innerHTML erhält die Formatierung (p, strong etc.) innerhalb der Beschreibung
    const description = descriptionNode ? descriptionNode.innerHTML : "";
    
    let html = `<h1>${title}</h1><div class="intro">${description}</div>`;
    
    // Sucht nach <section> (alt) oder <page> (neu/verschachtelt)
    const sections = xmlDoc.querySelectorAll("section, page");
    if (sections.length > 0) {
        html += `<div class="home-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 20px; margin-top: 30px;">`;
        for (let section of sections) {
            const name = section.getAttribute("name");
            const targetId = section.getAttribute("id");
            html += `
                <div class="nav-card" onclick="loadPage('${targetId}')" 
                     style="padding: 20px; border: 2px solid var(--accent-color); border-radius: 8px; text-align: center; cursor: pointer;">
                    <h3 style="margin: 0;">${name}</h3>
                </div>`;
        }
        html += `</div>`;
    }
    return html;
}