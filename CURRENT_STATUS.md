## Архив

## 2026-10-20 — Issue #225: страница «Скачать»
- Меню: «Скачать» после «Документации»; `/download` (актуальная версия, APK, sha256, описание, список прошлых) и `/download/[version]` (только описание). Данные: `content/releases/releases.json` (пишет ds_app/tools/release.py), `lib/releases.ts`, стиль `.dl-btn` в globals.css.
- APK лежит в GitHub Release `Ssazurov/ds_app_site` (ADR-0002 в ds_app). Выпуск — блок «Управление релизом» в ds_search «Пересборка»; ds-site пересобирается воркером.
- Проверка: tsc чистый; PR #226 смержен.

## 2026-10-22 — Issue #230: релиз на Pages без пересборки
- /download/ — клиентская оболочка (DownloadView.tsx), /download/[version] удалён → /download/?v=X.Y.Z; /api/releases для внутреннего режима; prepare-static кладёт 
eleases.json в public/data/.
- scripts/publish-pages.mjs --release-only (
pm run publish:release), тест scripts/release-only.test.mjs. ADR-0018 дополнен.
- Проверка (docker node:22): tsc чисто, uild:static ок, тесты release-only 2/2.

## 2026-11-09 — ds#100: роли сайтов
- ADR-0030 (root `ds/docs/adr/0030-site-roles.md`): ds_site = «Библиотека» (github.io/ds_site_next, контент не пополняется), главный сайт — ds_app_site (github.io/ds_site). «Обучение» и «О нас» ведут на главный сайт (#244).

> Записи до 2026-10-20: [docs/archive/current-status/CURRENT_STATUS-2026-09-19_2026-10-01.md](docs/archive/current-status/CURRENT_STATUS-2026-09-19_2026-10-01.md)

## 2026-12-19 — фикс сборки Pages (вложенный `.pages-cache`)
- Причина падения `pages build and deployment` (gh-pages `b417899`): в `_ds_app_site/.pages-cache/Ssazurov__ds_app_site` лежал вложенный git-клон, `publish-pages.mjs` скопировал его gitlink в gh-pages без `.gitmodules` → checkout Pages падал.
- `scripts/publish-pages.mjs`: cwd привязан к корню ds_site; фильтр исключает `.pages-cache` и `.git` на любой глубине; guard на gitlink (код 160000) перед коммитом. `_ds_app_site/.pages-cache` удалён, gh-pages перепубликован.
- Проверка: `node --check`, тесты release-only, `publish:pages --site-only`, Pages build success, `npm run clean:artifacts`.

## 2026-12-03 — #251: слои CSS и очистка артефактов (ADR-0028)
- `app/globals.css` (307 строк) → точка входа с `@import` 13 слоёв `app/styles/*.css`; порядок правил сохранён дословно (проверено скриптом сравнения), дублей нет.
- `scripts/clean-artifacts.mjs` (`npm run clean:artifacts`) удаляет `.pages-cache/`, `.next-static/`, `.next-check/`, `.next/` по whitelist; выполнено, освобождено ~1.1G.
- Проверка: `npm run build` — `✓ Compiled successfully`, 46/46 страниц; в `.next/static/chunks/*.css` присутствуют все ключевые селекторы. Ребилд контейнера не требуется (менялся только CSS/скрипт, не функциональность).
