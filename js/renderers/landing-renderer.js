/**
 * Spezialist für Landing-Pages (<page> oder Typ 'landing')
 * Erzeugt Kachel-Menüs für die Navigation.
 */
export function renderLanding(xmlDoc) {
    const title = xmlDoc.getElementsByTagName("title")[0]?.textContent || "Kein Titel";
    const descriptionNode = xmlDoc.getElementsByTagName("description")[0];
    const description = descriptionNode ? descriptionNode.innerHTML : "";
    
    let html = `<h1>${title}</h1><div class="intro">${description}</div>`;
    
    // Sucht nur nach direkten Kind-Elementen vom Typ <page> oder <section>
    const sections = xmlDoc.documentElement.querySelectorAll(":scope > section, :scope > page");
    
    if (sections.length > 0) {
        html += `<div class="home-grid">`;
        for (let section of sections) {
            const name = section.getAttribute("name");
            const targetId = section.getAttribute("id");
            const subDesc = section.querySelector("description")?.textContent || "";
            
            html += `
                <div class="nav-card" onclick="loadPage('${targetId}')">
                    <h3>${name}</h3>
                    ${subDesc ? `<p>${subDesc}</p>` : ""}
                </div>`;
        }
        html += `</div>`;
    }
    return html;
}