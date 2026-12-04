<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform" version="1.0">

  <!-- Haupt-Template für die HTML-Struktur -->
  <xsl:template name="master-layout">
    <xsl:param name="content"/>
    <xsl:param name="title" select="'DnD4Tyria'"/>
    
    <html lang="de">
      <head>
        <meta charset="UTF-8" />
        <meta http-equiv="Cache-Control" content="no-cache, no-store, must-revalidate" />
        <title><xsl:value-of select="$title"/></title>
        <link rel="stylesheet" href="/DnD4Tyria/css/style.css" />
        <link rel="stylesheet" href="/DnD4Tyria/css/components.css" />
        <link rel="stylesheet" href="/DnD4Tyria/css/statblock.css" />
        <script src="/DnD4Tyria/js/navigation.js" defer="defer"></script>
      </head>
      <body onload="initializeAppLayout('de')">
        <div id="app-container">
          <!-- Globale Sidebar -->
          <aside id="sidebar-nav" class="sidebar">
            <nav class="nav-tree">
              <div class="nav-item">
                <button class="nav-toggle" onclick="toggleSubMenu(this)">📜 Regeln</button>
                <div class="nav-children">
                  <a href="/DnD4Tyria/de/rules/rules.xml" class="nav-link">Grundregeln</a>
                  <a href="/DnD4Tyria/de/rules/classes/de-rules-wizard.xml" class="nav-link">Klassen</a>
                  <a href="/DnD4Tyria/de/rules/races/de-rules-asura.xml" class="nav-link">Völker</a>
                  <a href="/DnD4Tyria/de/aurora/d4t-spells.xml" class="nav-link">Zaubersprüche</a>
                </div>
              </div>
              <div class="nav-item">
                <button class="nav-toggle" onclick="toggleSubMenu(this)">🗺️ Weltenbau</button>
                <div class="nav-children">
                  <a href="/DnD4Tyria/de/world/factions/factions.xml" class="nav-link">Fraktionen</a>
                </div>
              </div>
            </nav>
          </aside>

          <!-- Dynamischer Hauptinhalt -->
          <main id="main-content">
            <xsl:copy-of select="$content"/>
          </main>
        </div>
      </body>
    </html>
  </xsl:template>

</xsl:stylesheet>