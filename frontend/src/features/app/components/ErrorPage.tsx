import { Theme } from "@carbon/react";
import type { ReactNode } from "react";

interface ErrorPageProps {
  theme: "white" | "g10" | "g90" | "g100";
  code: number;
  symbol: string;
  color: string;
  background: string;
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function ErrorPage({
  theme, code, symbol, color, background, title, description, children, footer,
}: ErrorPageProps) {
  return (
    <Theme theme={theme}>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          minHeight: "100vh",
          padding: "2rem",
          backgroundColor: "var(--cds-background)",
        }}
      >
        <div
          style={{
            maxWidth: "480px",
            width: "100%",
            textAlign: "center",
          }}
        >
          <div
            style={{
              fontSize: "10rem",
              fontWeight: 800,
              lineHeight: 1,
              marginBottom: "2rem",
              color: color,
              fontFamily: "'IBM Plex Mono', monospace",
              letterSpacing: "-0.05em",
            }}
          >
            {code}
          </div>

          <div
            style={{
              width: "80px",
              height: "80px",
              borderRadius: "50%",
              background,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 1.5rem",
            }}
          >
            <span style={{ fontSize: "2.5rem" }}>{symbol}</span>
          </div>

          <h1
            style={{
              fontSize: "1.75rem",
              fontWeight: 600,
              marginBottom: "0.75rem",
              color: "var(--cds-text-primary)",
            }}
          >
            {title}
          </h1>

          <p
            style={{
              fontSize: "1rem",
              marginBottom: "2.5rem",
              color: "var(--cds-text-secondary)",
              lineHeight: 1.6,
            }}
          >
            {description}
          </p>

          <div
            style={{
              display: "flex",
              gap: "1rem",
              justifyContent: "center",
              flexWrap: "wrap",
            }}
          >
            {children}
          </div>
          {footer}
        </div>
      </div>
    </Theme>
  );
}
