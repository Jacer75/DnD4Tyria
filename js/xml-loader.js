/**
 * DnD4Tyria XML Loader
 * Lädt XML-Inhalte und rendert sie in den Hauptbereich
 */

import { renderLanding } from './renderers/landing-renderer.js';
import { renderElements } from './renderers/element-renderer.js';
import { renderClass } from './renderers/class-renderer.js';
import { renderFamiliarList } from './renderers/familiar-renderer.js';

window.siteManifest = null;

/**
 * Updates the browser's URL and history state.
 * @param {string} pageId - The ID of the page being navigated to.
 * @param {string} pageType - The type of the page (e.g., 'landing', 'class').
 * @param {boolean} replace - If true, replaces the current history entry; otherwise, pushes a new one.
 */
function updateBrowserHistory(pageId, pageType, replace = false) {
    const url = `#${pageId}`; // Using hash-based routing for simplicity
    const state = { pageId: pageId, type: pageType };
    if (replace) {
        history.replaceState(state, '', url);
    } else {
        history.pushState(state, '', url);
    }
}

/**
 * Lädt eine Seite entweder über einen Pfad oder eine ID aus dem Manifest
 * @param {string} pageIdentifier - The ID of the page from the manifest.
 * @param {boolean} isNewNavigation - If true, pushes a new history state. If false, replaces the current history state (for popstate/initial load).
 */
async function loadPage(pageIdentifier, isNewNavigation = true) {
    const contentArea = document.getElementById('main-content');
    if (!contentArea) return;
    contentArea.innerHTML = '<p>Lade Inhalte...</p>';

    let xmlPath = pageIdentifier; 
    let manifestType = null;
    let resolvedPageId = pageIdentifier;

    // 1. Pfad aus Manifest auflösen (Suche im gesamten Baum)
    if (window.siteManifest) {
        // Robuste Suche nach der ID im gesamten Manifest, egal wie tief verschachtelt
        const pageNode = window.siteManifest.querySelector(`page[id="${pageIdentifier}"]`);
        
        if (pageNode) {
            const href = pageNode.getAttribute('href');
            if (href) {
                xmlPath = href;
                manifestType = pageNode.getAttribute('type');
                resolvedPageId = pageIdentifier;
            } else {
                // Fall für Menü-Container ohne eigene Datei
                contentArea.innerHTML = `<h2>${pageNode.getAttribute('name') || pageIdentifier}</h2><p>Bitte wählen Sie einen Unterpunkt aus dem Menü.</p>`;
                return;
            }
        }
    }

    try {
        const response = await fetch(xmlPath);
        if (!response.ok) throw new Error(`Datei nicht gefunden: ${xmlPath}`);

        const xmlText = await response.text();
        const parser = new DOMParser();
        const xmlDoc = parser.parseFromString(xmlText, "text/xml");
        const rootTag = xmlDoc.documentElement.tagName;

        // Entscheide Renderer basierend auf Manifest-Typ oder Root-Tag der Datei
        const renderType = manifestType || rootTag;

        // Dispatcher: Wer rendert was?
        switch (renderType) {
            case 'landing':
            case 'structure':
            case 'page':
                contentArea.innerHTML = renderLanding(xmlDoc);
                break;
            case 'elements':
                contentArea.innerHTML = renderElements(xmlDoc);
                break;
            case 'class':
                contentArea.innerHTML = await renderClass(xmlDoc);
                break;
            case 'familiar-list':
                contentArea.innerHTML = await renderFamiliarList(xmlDoc);
                break;
            case 'bestiary':
                // Hier käme später der bestiary-renderer
                contentArea.innerHTML = `<h1>Bestiarium</h1><p>Rendering folgt...</p>`;
                break;
            default:
                contentArea.innerHTML = `<p class="error">Unbekannter Dateityp: ${renderType}</p>`;
        }

        // Update browser history AFTER successful rendering
        updateBrowserHistory(resolvedPageId, renderType, !isNewNavigation);

    } catch (error) {
        contentArea.innerHTML = `<p class="error">Fehler beim Laden der Seite: ${error.message}</p>`;
        console.error("Fehler beim Laden der Seite:", error);
    }
}

/**
 * Initialisiert die Anwendung, lädt das Manifest und die erste Seite
 */
async function bootstrap() {
    try {
        // 1. Manifest laden (als Basis für Navigation und ID-Auflösung)
        const response = await fetch('content.xml');
        const xmlText = await response.text();
        const parser = new DOMParser();
        window.siteManifest = parser.parseFromString(xmlText, "text/xml");

        // 2. Navigation und Layout initialisieren
        if (typeof window.initNavigation === 'function') window.initNavigation(window.siteManifest);
        if (typeof initializeAppLayout === 'function') initializeAppLayout('de');

        // 3. Die Startseite über die ID aus dem Manifest laden
        const hashId = window.location.hash.substring(1);
        await loadPage(hashId || 'home', false);

    } catch (error) {
        console.error("Bootstrap fehlgeschlagen:", error);
    }
}

// Event listener for browser's back/forward buttons
window.addEventListener('popstate', (event) => {
    if (event.state && event.state.pageId) {
        // Load the page based on the state, but don't push a new history entry (isNewNavigation = false)
        loadPage(event.state.pageId, false);
    } else {
        // Falls kein State vorhanden ist (z.B. Klick auf einen Hash-Link), 
        // nimm die ID aus der URL oder Fallback auf 'home'.
        const hashId = window.location.hash.substring(1);
        loadPage(hashId || 'home', false);
    }
});

// Start-Event: Wenn die Seite geladen ist
window.addEventListener('DOMContentLoaded', bootstrap);

// Export für Klicks aus dem Menü
window.loadPage = loadPage;