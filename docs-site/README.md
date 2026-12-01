# QJudge standalone documentation

Run `npm ci` and `npm run check` in this directory to typecheck, build and
verify the generated article pages and links. The deployment workflow publishes
`build/client` to Cloudflare Pages with the canonical-host worker and 404 page.

The standalone site and the embedded application share the Mimi package and
`frontend/public/docs/config.json`. Article URLs use `/<locale>/docs/<slug>/`.
The root document also handles legacy `/#/docs/...` links. Published articles
outside the sidebar have their own URLs. Drafts are excluded from generated
pages and raw Markdown.

To preview a different set of articles, set `DOCS_CONTENT_DIR` to a directory
containing the Mimi config, locale directories and optional images. Site
branding still comes from `frontend/public/brand`.
