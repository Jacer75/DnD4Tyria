<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform" version="1.0">
  <xsl:import href="import-layout.xsl"/>
  <xsl:output method="html" indent="yes" encoding="UTF-8"/>

  <xsl:template match="/">
    <xsl:call-template name="master-layout">
      <xsl:with-param name="title" select="rules/meta/title"/>
      <xsl:with-param name="content">
        <header class="rules-header">
          <h1><xsl:value-of select="rules/meta/title"/></h1>
          <p class="subtitle"><em><xsl:value-of select="rules/meta/subtitle"/></em></p>
        </header>

        <section class="rules-intro">
          <xsl:copy-of select="rules/description/node()"/>
        </section>

        <xsl:for-each select="rules/section">
          <section class="rules-block">
            <h2><xsl:value-of select="@title"/></h2>
            <div class="rules-text">
              <xsl:copy-of select="node()"/>
            </div>
          </section>
        </xsl:for-each>
      </xsl:with-param>
    </xsl:call-template>
  </xsl:template>
</xsl:stylesheet>