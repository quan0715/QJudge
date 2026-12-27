# QJudge standalone documentation

Run `npm ci` and `npm run check` in this directory to typecheck, build and
verify the generated article pages and links. The self-hosted build is in `build/client`. The public help center is maintained separately in the website repository.

The standalone site and the embedded application share the reader in `frontend/src/features/docs/reader` and
`frontend/public/docs/config.json`. Article URLs use `/<locale>/docs/<slug>/`.
The root document also handles legacy `/#/docs/...` links. Published articles
outside the sidebar have their own URLs. Drafts are excluded from generated
pages and raw Markdown.

To preview a different set of articles, set `DOCS_CONTENT_DIR` to a directory
containing config.json, locale directories and optional images. Site
branding still comes from `frontend/public/brand`.
