<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform" version="1.0">
  <xsl:import href="import-layout.xsl"/>
  <xsl:import href="import-statblock.xsl"/>
  <xsl:import href="import-gallery.xsl"/>
  <xsl:output method="html" indent="yes" encoding="UTF-8"/>

  <xsl:template match="/">
    <xsl:call-template name="master-layout">
      <xsl:with-param name="title" select="entry/@title"/>
      <xsl:with-param name="content">
        <h1><xsl:value-of select="entry/@title"/></h1>
        <!-- Public -->
        <div>
          <xsl:copy-of select="entry/public/*"/>
        </div>

        <!-- GM: nur anzeigen, wenn es Inhalt gibt -->
        <xsl:if test="entry/gm/*">
          <details>
            <summary><strong>Spielleiterinformationen</strong></summary>
            <div>
              <xsl:copy-of select="entry/gm/*"/>
            </div>
          </details>
        </xsl:if>

        <!-- Bilder: nur wenn vorhanden -->
        <xsl:if test="entry/images/*">
          <h2>Bilder</h2>
          <xsl:apply-templates select="entry/images"/>
        </xsl:if>

        <!-- Statblocks: nur wenn vorhanden -->
        <xsl:if test="entry/statblocks/*">
          <h2>Statblocks</h2>
          <xsl:apply-templates select="entry/statblocks/*"/>
        </xsl:if>

        <xsl:if test="entry/pages/page">
          <h2>Inhalte</h2>
          <ul>
            <xsl:for-each select="entry/pages/page">
              <li>
                <a>
                  <xsl:attribute name="href"><xsl:value-of select="@file"/></xsl:attribute>
                  <xsl:value-of select="title"/>
                </a>
                <xsl:if test="summary">
                  <div><xsl:value-of select="summary"/></div>
                </xsl:if>
              </li>
            </xsl:for-each>
          </ul>
        </xsl:if>
      </xsl:with-param>
    </xsl:call-template>
  </xsl:template>
</xsl:stylesheet>
