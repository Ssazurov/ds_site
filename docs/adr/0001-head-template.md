# ADR-0001: Единый шаблон head

Date: 2026-12-03. Status: Accepted.

## Context

`<head>` (charset, viewport, favicon, style.css, title) был продублирован в 15
html-файлах; `tools/seo.py` дописывает SEO-блок в `</head>` каждой страницы.
Правка общих метаданных требовала 15 одинаковых изменений.

## Decision

- `_build/head.html` — шаблон `<head>` с плейсхолдером `{{TITLE}}`.
- Каждая страница хранит head между `<!--head-->…<!--/head-->`; `_build/build.py`
  подставляет шаблон (как header/footer), сохраняя SEO-блок `<!--seo-->…<!--/seo-->`
  и существующий `<title>`. Операция идемпотентна.
- `tools/seo.py` продолжает генерировать SEO-блок; порядок: `build.py` → `seo.py`.

## Consequences

- Общие метаданные правятся в одном файле; видимый текст и SEO не меняются
  (проверено сравнением до/после).
