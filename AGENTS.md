# ds_site

Common project rules — see `../AGENTS.md` (root). Issues → board https://github.com/users/Ssazurov/projects/4.
Repo docs: create `docs/adr/`, `docs/decisions.md` on the first architectural decision; `CURRENT_STATUS.md` is already maintained.
Role: this repo is the old site / «Библиотека» (github.io/ds_site_next), content frozen; main site is ds_app_site (github.io/ds_site). See Ssazurov/ds docs/adr/0030-site-roles.md.

- Публикация Pages: `npm run publish:pages` (только релиз — `npm run publish:release`), запускать из `ds_site/`. В `_ds_app_site` не должно быть `.pages-cache`; скрипт исключает кэши/`.git` и падает на вложенных git-репозиториях.
- После задач и публикации чистить runtime-артефакты: `npm run clean:artifacts` (`.pages-cache`, `.next`, `.next-static`, `.next-check`).

<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->
