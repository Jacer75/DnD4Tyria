<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform" version="1.0">
  <xsl:import href="import-layout.xsl"/>
  <xsl:output method="html" indent="yes" encoding="UTF-8"/>

  <xsl:template match="/">
    <!-- Wir greifen uns das erste Element unter dem Root, egal wie es heißt (rules, lore, etc.) -->
    <xsl:variable name="root" select="*[1]"/>
    <xsl:call-template name="master-layout">
      <xsl:with-param name="title" select="$root/meta/title"/>
      <xsl:with-param name="content">
        <header class="article-header">
          <h1><xsl:value-of select="$root/meta/title"/></h1>
          <p class="subtitle"><em><xsl:value-of select="$root/meta/subtitle"/></em></p>
        </header>

        <section class="article-intro">
          <xsl:copy-of select="$root/description/node()"/>
        </section>

        <xsl:for-each select="$root/section">
          <section class="article-block">
            <h2><xsl:value-of select="@title"/></h2>
            <div class="article-text">
              <xsl:copy-of select="node()"/>
            </div>
          </section>
        </xsl:for-each>
      </xsl:with-param>
    </xsl:call-template>
  </xsl:template>
</xsl:stylesheet>