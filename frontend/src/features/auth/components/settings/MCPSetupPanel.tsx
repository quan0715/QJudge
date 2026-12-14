import { useState } from "react";
import { Tabs } from "@/shared/ui/kit";
import { CodeSnippet, InlineNotification } from "@carbon/react";
import { useTranslation } from "react-i18next";
import { Section } from "@/shared/layout/SettingsPanel";

// The frontend nginx serves the MCP endpoint on the same origin as the site.
const MCP_URL = `${window.location.origin}/mcp`;
const DIRECT_CONNECT_URL = MCP_URL;

const CLAUDE_CODE_CMD = `claude mcp add --transport http qjudge ${MCP_URL}`;

const CURSOR_CONFIG = `{
  "mcpServers": {
    "qjudge": {
      "type": "http",
      "url": "${MCP_URL}"
    }
  }
}`;

const CODEX_CMD = `codex mcp add --transport http qjudge ${MCP_URL}`;

export const MCPSetupPanel: React.FC = () => {
  const { t } = useTranslation();
  const [client, setClient] = useState("directConnect");
  const clients = ["directConnect", "claudeCode", "cursor", "codex"] as const;
  const command = client === "cursor" ? CURSOR_CONFIG : client === "codex" ? CODEX_CMD : CLAUDE_CODE_CMD;

  return (
    <div>
      <Section
        title={t("mcp.setup.title")}
        description={t("mcp.setup.description")}
      >
        <Tabs
          size="sm"
          label={t("mcp.setup.title")}
          tabs={clients.map((key) => ({ key, label: t(`mcp.setup.${key}`) }))}
          current={client}
          onSelect={setClient}
        >
          <div style={{ paddingTop: "var(--qj-space-4)" }}>
            {client === "directConnect" ? (
              <>
                <p style={{ marginBottom: "0.5rem" }}>{t("mcp.setup.directConnectIntro")}</p>
                <CodeSnippet type="single" feedback={t("mcp.setup.copySuccess")}>
                  {DIRECT_CONNECT_URL}
                </CodeSnippet>
                <ol style={{ marginTop: "0.75rem", paddingInlineStart: "1.25rem" }}>
                  <li>{t("mcp.setup.directConnectStep1")}</li>
                  <li>{t("mcp.setup.directConnectStep2")}</li>
                  <li>{t("mcp.setup.directConnectStep3")}</li>
                </ol>
                <p style={{ marginTop: "0.75rem" }}>{t("mcp.setup.directConnectExamples")}</p>
              </>
            ) : (
              <>
                <p style={{ marginBottom: "0.5rem" }}>{t(client === "cursor" ? "mcp.setup.step1Cursor" : "mcp.setup.step1")}</p>
                <CodeSnippet key={client} type={client === "cursor" ? "multi" : "single"} feedback={t("mcp.setup.copySuccess")}>
                  {command}
                </CodeSnippet>
              </>
            )}
          </div>
        </Tabs>

        <InlineNotification
          kind="info"
          title={t("mcp.setup.verifyHint")}
          subtitle={t("mcp.setup.verifyHintDetail")}
          hideCloseButton
          lowContrast
          style={{ marginTop: "1rem" }}
        />
      </Section>
    </div>
  );
};
