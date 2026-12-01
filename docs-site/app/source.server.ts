import { readDocsSource } from "@popcornt/mimi/content";

export const contentDir = process.env.DOCS_CONTENT_DIR || "../frontend/public/docs";
export const source = readDocsSource({ contentDir });
