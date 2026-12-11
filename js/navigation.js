/**
 * DnD4Tyria Navigation & Layout Logic
 */

function initializeAppLayout(lang) {
  const sidebar = document.getElementById('sidebar-nav');
  if (!sidebar) return;

  // Sidebar ist initial sichtbar (oder über lang steuerbar)
  sidebar.classList.remove('hidden');
  console.log(`UI initialized for language: ${lang}`);
}
window.initializeAppLayout = initializeAppLayout;

/**
 * Erzeugt die Menüstruktur rekursiv aus dem Manifest
 */
function initNavigation(manifest) {
    const navTree = document.querySelector('.nav-tree');
    if (!navTree) return;
    
    navTree.innerHTML = ''; // Platzhalter entfernen
    
    const rootPages = manifest.querySelectorAll('site > page');
    rootPages.forEach(page => buildNavNode(page, navTree, 0));
}

function buildNavNode(xmlNode, container, depth = 0) {
    if (xmlNode.getAttribute('showInMenu') !== 'true') return;

    let name = xmlNode.getAttribute('name');
    const id = xmlNode.getAttribute('id');
    const type = xmlNode.getAttribute('type');
    const href = xmlNode.getAttribute('href');
    const children = xmlNode.querySelectorAll(':scope > page');

    const navItem = document.createElement('div');
    navItem.className = 'nav-item';
    navItem.dataset.depth = depth; // Speichert die Ebene für CSS

    if (type === 'external' && href) {
        navItem.innerHTML = `<a href="${href}" class="nav-link">${name}</a>`;
    } else if (children.length > 0) {
        // Menüpunkt mit Untermenü: Link zur Seite + Toggle-Icon
        navItem.innerHTML = `
            <div class="nav-item-header">
                <a href="#${id}" class="nav-link" onclick="loadPage('${id}'); return false;">${name}</a>
                <button class="nav-toggle-icon" onclick="toggleSubMenu(this)">
                    <span class="icon">►</span>
                </button>
            </div>
            <div class="nav-children"></div>
        `;
        // Wichtig: Der nav-link im Header muss auch die korrekten Hover-Effekte bekommen
        const navLink = navItem.querySelector('.nav-link');
        navLink.addEventListener('mouseover', () => {
            navItem.querySelector('.nav-item-header').classList.add('is-hovered');
        });
        navLink.addEventListener('mouseout', () => {
            navItem.querySelector('.nav-item-header').classList.remove('is-hovered');
        });
        navItem.querySelector('.nav-toggle-icon').addEventListener('mouseover', () => {
            navItem.querySelector('.nav-item-header').classList.add('is-hovered');
        });
        navItem.querySelector('.nav-toggle-icon').addEventListener('mouseout', () => {
            navItem.querySelector('.nav-item-header').classList.remove('is-hovered');
        });
        const childrenContainer = navItem.querySelector('.nav-children');
        children.forEach(child => buildNavNode(child, childrenContainer, depth + 1));
    } else {
        // Direkter Link
        navItem.innerHTML = `<a href="#${id}" class="nav-link" onclick="loadPage('${id}'); return false;">${name}</a>`;
    }

    container.appendChild(navItem);
}

window.initNavigation = initNavigation;

function toggleSubMenu(button) {
  const navItem = button.closest('.nav-item');
  const parentContainer = navItem.parentElement;

  // Schließt nur Geschwister-Elemente auf derselben Ebene
  parentContainer.querySelectorAll(':scope > .nav-item').forEach(item => {
    if (item !== navItem) {
        item.classList.remove('is-expanded');
        item.querySelector('.nav-item-header')?.classList.remove('is-expanded-header'); // Auch Header-Klasse entfernen
    }
  });

  // Toggle aktuellen Zustand
  navItem.classList.toggle('is-expanded');
  navItem.querySelector('.nav-item-header')?.classList.toggle('is-expanded-header'); // Header-Klasse für Styling
}
window.toggleSubMenu = toggleSubMenu;