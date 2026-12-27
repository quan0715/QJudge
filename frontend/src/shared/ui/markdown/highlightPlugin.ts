import rehypeHighlight from "rehype-highlight";
import type { Options } from "react-markdown";

// Import highlight.js languages (wired directly into rehype-highlight via HIGHLIGHT_LANGUAGES)
import type { LanguageFn } from "highlight.js";
import cpp from "highlight.js/lib/languages/cpp";
import c from "highlight.js/lib/languages/c";
import python from "highlight.js/lib/languages/python";
import java from "highlight.js/lib/languages/java";
import javascript from "highlight.js/lib/languages/javascript";
import typescript from "highlight.js/lib/languages/typescript";
import bash from "highlight.js/lib/languages/bash";
import yaml from "highlight.js/lib/languages/yaml";
import json from "highlight.js/lib/languages/json";
import sql from "highlight.js/lib/languages/sql";
import cssLang from "highlight.js/lib/languages/css";
import xml from "highlight.js/lib/languages/xml";
import ini from "highlight.js/lib/languages/ini";
import dockerfile from "highlight.js/lib/languages/dockerfile";
import diff from "highlight.js/lib/languages/diff";

// Extend highlight.js bash grammar with CLI tools, subcommands, flags, env assignments, and URLs
const enhancedBash: LanguageFn = (hljs) => {
  const lang = bash(hljs);
  lang.contains.push(
    {
      className: "string",
      begin: /https?:\/\/[^\s"'`\\]+/,
      relevance: 0,
    },
    {
      className: "attr",
      begin: /\b[A-Z_][A-Z0-9_]*(?==)/,
      relevance: 0,
    },
    {
      className: "params",
      begin: /(?:^|\s)--?[a-zA-Z0-9][\w-]*/,
      relevance: 0,
    },
    {
      className: "keyword",
      begin:
        /\b(?:git|docker|compose|npm|npx|pnpm|yarn|node|python3?|pip3?|pytest|uv|uvicorn|celery|alembic|curl|wget|ssh|scp|sudo|apt(?:-get)?|systemctl|journalctl|nginx|certbot|ufw|chmod|chown|mkdir|rm|cp|mv|ls|cat|grep|rg|sed|awk|tar|openssl|wrangler)\b|(?:\.\/)?deploy\/qjudge\b/,
      relevance: 0,
    },
    {
      className: "title",
      begin:
        /\b(?:init|up|down|start|stop|restart|status|logs|ps|exec|build|pull|push|clone|checkout|branch|merge|commit|install|uninstall|run|test|check|upgrade|rollback|addon|ingress|storage|media|create|deploy)\b/,
      relevance: 0,
    },
  );
  return lang;
};

const HIGHLIGHT_LANGUAGES: Record<string, LanguageFn> = {
  cpp,
  c,
  python,
  java,
  javascript,
  typescript,
  bash: enhancedBash,
  yaml,
  json,
  sql,
  css: cssLang,
  xml,
  ini,
  dockerfile,
  diff,
};

const HIGHLIGHT_ALIASES: Record<string, string[]> = {
  python: ["py"],
  javascript: ["js", "jsx"],
  typescript: ["ts", "tsx"],
  bash: ["sh", "shell", "zsh"],
  yaml: ["yml"],
  xml: ["html"],
  ini: ["env", "dotenv", "properties", "toml"],
  dockerfile: ["docker"],
};

const PLAIN_TEXT_LANGUAGES = ["text", "txt", "plaintext", "csv", "mermaid"];

export const highlightPlugin: NonNullable<Options["rehypePlugins"]>[number] = [
  rehypeHighlight,
  {
    languages: HIGHLIGHT_LANGUAGES,
    aliases: HIGHLIGHT_ALIASES,
    plainText: PLAIN_TEXT_LANGUAGES,
    detect: true,
    ignoreMissing: true,
  },
];
