import matter from "gray-matter";
import { readSource } from "../../frontend/docs-source";
export const contentDir =
  process.env.DOCS_CONTENT_DIR || "../frontend/public/docs";
export const { index: source } = readSource(contentDir, matter);
