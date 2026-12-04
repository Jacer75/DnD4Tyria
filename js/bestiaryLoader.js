/**
 * DnD4Tyria Bestiarium-Loader (Single Source of Truth)
 *
 * Lädt /de/bestiary/bestiary_manifest.xml sowie alle darin gelisteten
 * thematischen Bestiarium-Cluster parallel via Promise.allSettled()
 * und indiziert sämtliche <statblock id="..."> im Arbeitsspeicher.
 */

const DEFAULT_MANIFEST_URL = new URL('../de/bestiary/bestiary_manifest.xml', import.meta.url).href;

let cachedIndexPromise = null;
let cachedIndex = null;

/**
 * Parst einen XML-Text sicher in ein XMLDocument.
 * @param {string} xmlText
 * @param {string} sourceLabel
 * @returns {XMLDocument}
 */
export function parseXmlString(xmlText, sourceLabel = 'XML') {
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xmlText, 'text/xml');
    const parserError = xmlDoc.querySelector('parsererror');
    if (parserError) {
        throw new Error(`XML-Parse-Fehler in ${sourceLabel}: ${parserError.textContent.trim()}`);
    }
    return xmlDoc;
}

/**
 * Extrahiert die Basis-TP als Ganzzahl aus Strings wie "110 (17d8 + 34)" oder "35 (6W8 + 6)".
 * @param {string} hpText
 * @returns {number|null}
 */
export function parseBaseHp(hpText) {
    if (!hpText) return null;
    const match = String(hpText).trim().match(/^(\d+)/);
    return match ? Number.parseInt(match[1], 10) : null;
}

function getChildText(parent, tagName) {
    if (!parent) return '';
    const el = Array.from(parent.children).find((child) => child.tagName === tagName);
    return el ? el.textContent.trim() : '';
}

function getDirectChild(parent, tagName) {
    if (!parent) return null;
    return Array.from(parent.children).find((child) => child.tagName === tagName) || null;
}

function getDirectChildren(parent, tagName) {
    if (!parent) return [];
    return Array.from(parent.children).filter((child) => child.tagName === tagName);
}

function extractDescriptionText(parent) {
    if (!parent) return '';
    const descEl = getDirectChild(parent, 'description');
    const target = descEl || parent;
    return Array.from(target.childNodes)
        .map((n) => {
            if (n.nodeType === Node.TEXT_NODE) return n.textContent;
            if (n.nodeType === Node.ELEMENT_NODE && n.tagName.toLowerCase() === 'br') return '\n';
            return n.textContent || '';
        })
        .join('')
        .trim();
}

/**
 * Überführt einen <statblock>-XML-Knoten in ein normalisiertes JS-Objekt.
 * @param {Element} node
 * @param {{ sourceFile?: string, faction?: string }} [context]
 * @returns {object}
 */
export function parseStatblockElement(node, context = {}) {
    const id = node.getAttribute('id')?.trim() || '';
    const name = node.getAttribute('name')?.trim() || id || 'Unbenannt';

    const metaEl = getDirectChild(node, 'meta');
    const hpRaw = getChildText(metaEl, 'hp');

    const meta = {
        size: getChildText(metaEl, 'size'),
        type: getChildText(metaEl, 'type'),
        alignment: getChildText(metaEl, 'alignment'),
        ac: getChildText(metaEl, 'ac'),
        hp: hpRaw,
        hpBase: parseBaseHp(hpRaw),
        speed: getChildText(metaEl, 'speed'),
        initiative: getChildText(metaEl, 'initiative'),
        senses: getChildText(metaEl, 'senses'),
        languages: getChildText(metaEl, 'languages'),
        challenge: getChildText(metaEl, 'challenge'),
        vulnerabilities: getChildText(metaEl, 'vulnerabilities'),
        resistances: getChildText(metaEl, 'resistances'),
        immunities: getChildText(metaEl, 'immunities'),
        conditionImmunities: getChildText(metaEl, 'conditionImmunities')
    };

    const abilitiesEl = getDirectChild(node, 'abilities');
    const abilities = getDirectChildren(abilitiesEl, 'ability').map((el) => ({
        name: el.getAttribute('name') || '',
        score: el.getAttribute('score') || '',
        bonus: el.getAttribute('bonus') || ''
    }));

    const savesEl = getDirectChild(node, 'saves');
    const saves = getDirectChildren(savesEl, 'save').map((el) => ({
        ability: el.getAttribute('ability') || '',
        bonus: el.getAttribute('bonus') || ''
    }));

    const skillsEl = getDirectChild(node, 'skills');
    const skills = getDirectChildren(skillsEl, 'skill').map((el) => ({
        name: el.getAttribute('name') || '',
        bonus: el.getAttribute('bonus') || ''
    }));

    const parseNamedEntries = (containerTag, itemTag) => {
        const container = getDirectChild(node, containerTag);
        return getDirectChildren(container, itemTag).map((el) => ({
            name: el.getAttribute('name') || '',
            description: extractDescriptionText(el)
        }));
    };

    const traits = parseNamedEntries('traits', 'trait');
    const actions = parseNamedEntries('actions', 'action');
    const reactions = parseNamedEntries('reactions', 'reaction');

    const attacksEl = getDirectChild(node, 'attacks');
    const attackNodes = [
        ...getDirectChildren(attacksEl, 'attack'),
        ...getDirectChildren(node, 'attack')
    ];
    const attacks = attackNodes.map((el) => ({
        name: el.getAttribute('name') || '',
        type: getChildText(el, 'type'),
        bonus: getChildText(el, 'bonus'),
        range: getChildText(el, 'range'),
        target: getChildText(el, 'target'),
        damage: getChildText(el, 'damage')
    }));

    const legendaryEl = getDirectChild(node, 'legendary');
    let legendary = null;
    if (legendaryEl) {
        const resContainer = getDirectChild(legendaryEl, 'resistances');
        const resistances = getDirectChildren(resContainer, 'resistance').map((el) => ({
            uses: el.getAttribute('uses') || '',
            description: getChildText(el, 'description') || el.textContent.trim()
        }));

        const legActionsEl = getDirectChild(legendaryEl, 'actions');
        const legActions = legActionsEl
            ? {
                  perRound: legActionsEl.getAttribute('perRound') || '',
                  intro: getChildText(legActionsEl, 'intro'),
                  items: getDirectChildren(legActionsEl, 'action').map((el) => ({
                      name: el.getAttribute('name') || '',
                      cost: el.getAttribute('cost') || '1',
                      description: getChildText(el, 'description') || el.textContent.trim()
                  }))
              }
            : null;

        if (resistances.length > 0 || (legActions && (legActions.intro || legActions.items.length > 0))) {
            legendary = { resistances, actions: legActions };
        }
    }

    const spellcastingEl = getDirectChild(node, 'spellcasting');
    let spellcasting = null;
    if (spellcastingEl) {
        const spellListEl = getDirectChild(spellcastingEl, 'spelllist');
        const slotsEl = getDirectChild(spellcastingEl, 'slots');
        spellcasting = {
            stat: getChildText(spellcastingEl, 'stat'),
            saveDC: getChildText(spellcastingEl, 'saveDC'),
            attackBonus: getChildText(spellcastingEl, 'attackBonus'),
            spells: getDirectChildren(spellListEl, 'spell').map((el) => ({
                id: el.getAttribute('id') || '',
                level: el.getAttribute('level') || '0',
                name: el.textContent.trim()
            })),
            slots: getDirectChildren(slotsEl, 'slot').map((el) => ({
                level: el.getAttribute('level') || '',
                count: el.getAttribute('count') || ''
            }))
        };
    }

    return {
        id,
        name,
        faction: context.faction || '',
        sourceFile: context.sourceFile || '',
        meta,
        abilities,
        saves,
        skills,
        traits,
        actions,
        attacks,
        reactions,
        legendary,
        spellcasting
    };
}

async function fetchXmlDocument(url) {
    const response = await fetch(url, { cache: 'no-cache' });
    if (!response.ok) {
        throw new Error(`HTTP ${response.status} beim Laden von ${url}`);
    }
    const text = await response.text();
    return parseXmlString(text, url);
}

/**
 * Lädt das Bestiarium-Manifest und alle referenzierten Cluster-Dateien parallel.
 * Nutzt einen In-Memory-Cache, sofern forceReload nicht true ist.
 *
 * @param {{ manifestUrl?: string, forceReload?: boolean }} [options]
 * @returns {Promise<{ statblocks: Map<string, object>, clusters: Array<object>, errors: Array<object>, loadedAt: string }>}
 */
export async function loadBestiary(options = {}) {
    const manifestUrl = options.manifestUrl || DEFAULT_MANIFEST_URL;
    const forceReload = Boolean(options.forceReload);

    if (!forceReload && cachedIndex && cachedIndex.manifestUrl === manifestUrl) {
        return cachedIndex;
    }
    if (!forceReload && cachedIndexPromise && cachedIndexPromise.manifestUrl === manifestUrl) {
        return cachedIndexPromise.promise;
    }

    const loadPromise = (async () => {
        const manifestDoc = await fetchXmlDocument(manifestUrl);
        const sourceNodes = Array.from(manifestDoc.querySelectorAll('bestiary_manifest > source'));
        const hrefs = sourceNodes
            .map((node) => node.getAttribute('href')?.trim())
            .filter(Boolean);

        const settled = await Promise.allSettled(
            hrefs.map(async (href) => {
                const resolvedUrl = new URL(href, manifestUrl).href;
                const doc = await fetchXmlDocument(resolvedUrl);
                return { href, resolvedUrl, doc };
            })
        );

        const statblocks = new Map();
        const clusters = [];
        const errors = [];

        for (let i = 0; i < settled.length; i++) {
            const result = settled[i];
            const href = hrefs[i];

            if (result.status === 'rejected') {
                const reason = result.reason?.message || String(result.reason);
                errors.push({ href, reason });
                console.warn(`[BestiaryLoader] Cluster konnte nicht geladen werden (${href}):`, reason);
                continue;
            }

            const { doc, resolvedUrl } = result.value;
            const root = doc.documentElement;
            const faction = root.getAttribute('faction') || root.getAttribute('name') || '';
            const statblockNodes = Array.from(doc.querySelectorAll('statblock[id]'));

            let count = 0;
            for (const sbNode of statblockNodes) {
                const parsed = parseStatblockElement(sbNode, {
                    sourceFile: href,
                    faction
                });
                if (!parsed.id) continue;

                if (statblocks.has(parsed.id)) {
                    console.warn(`[BestiaryLoader] Doppelte Statblock-ID überschrieben: ${parsed.id} (${href})`);
                }
                statblocks.set(parsed.id, parsed);
                count++;
            }

            clusters.push({
                href,
                url: resolvedUrl,
                faction,
                count
            });
        }

        const index = {
            manifestUrl,
            statblocks,
            clusters,
            errors,
            loadedAt: new Date().toISOString()
        };
        cachedIndex = index;
        return index;
    })();

    cachedIndexPromise = { manifestUrl, promise: loadPromise };
    try {
        return await loadPromise;
    } catch (err) {
        cachedIndexPromise = null;
        throw err;
    }
}

/**
 * Hilfsfunktion für direkten Lookup nach vorherigem loadBestiary().
 * @param {string} id
 * @returns {object|null}
 */
export function getCachedStatblock(id) {
    if (!cachedIndex || !id) return null;
    return cachedIndex.statblocks.get(id) || null;
}

/**
 * Setzt den In-Memory-Cache zurück (z. B. für Tests oder manuelles Neuladen).
 */
export function clearBestiaryCache() {
    cachedIndex = null;
    cachedIndexPromise = null;
}
