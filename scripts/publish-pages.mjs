// Публикация внешнего сайта на GitHub Pages (ds_site#95, ADR-0018), без GitHub Action:
//   выгрузка из GAR -> раскладка данных -> next build (внешний режим) -> проверка на
//   секреты -> gh-pages через постоянный локальный клон (.pages-cache): в сеть уходит только разница.
// Запуск ЛОКАЛЬНО: node scripts/publish-pages.mjs [--skip-export] [--dry-run] [--site-only]
//   --skip-export  не ходить в GAR, взять готовый data/export
//   --dry-run      собрать и проверить, но не пушить
//   --site-only    только ds_site (:3002); ds_site_next (Next-сборка и push) пропускается
//   --pages-only   только страницы :3002, веб-приложение (app/) на сайте не меняется
//   --app-only     только веб-приложение (app/), страницы не меняются
//   --release-only только releases.json (сайт не скачивается заново); --no-next — без ds_site_next
//   --plan         без сети: сколько файлов и байт уйдёт (вместе с --pages-only | --app-only)
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { assertNoSecrets } from "./export-lib.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const args = new Set(process.argv.slice(2));
const OUT = ".next-static"; // при NEXT_DIST_DIR экспорт Next кладёт HTML прямо в distDir
// :3002 (_ds_app_site, статика) -> origin этого репо (https://ssazurov.github.io/ds_site/);
// :3001 (Next, внешний режим) -> отдельный репо Pages (https://ssazurov.github.io/ds_site_next/).
const NEXT_REPO = process.env.NEXT_PAGES_REPO || "Ssazurov/ds_site_next";
const BASE_PATH = "/" + NEXT_REPO.split("/")[1];
const NEXT_REMOTE = process.env.NEXT_PAGES_REMOTE || `https://github.com/${NEXT_REPO}.git`;
const APP_SITE_DIR = path.resolve(process.env.DS_APP_SITE_DIR || path.join(ROOT, "..", "..", "_ds_app_site"));
const APP_SITE_SKIP = new Set([".git", ".gitignore", ".pages-cache", "download", "_build", "_fix.sh", "newyear"]); // APK, кэши, служебное, newyear (живёт на отдельном хостинге) — не в Pages
const BRANCH = "gh-pages";

function run(cmd, argv, opts = {}) {
  const r = spawnSync(cmd, argv, { stdio: "inherit", ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${argv.join(" ")} завершился с кодом ${r.status}`);
}
function out(cmd, argv, opts = {}) {
  const r = spawnSync(cmd, argv, { encoding: "utf-8", ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${argv.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
}

function envLocal() {
  try {
    return Object.fromEntries(readFileSync(".env.local", "utf-8").split(/\r?\n/)
      .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean)
      .map((m) => [m[1], m[2].replace(/^["']|["']$/g, "")]));
  } catch { return {}; }
}

function* walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else yield p;
  }
}

// Страховка: ключ/адрес GAR и id набора не должны попасть в публикуемые файлы.
function scanForSecrets(dir) {
  const env = envLocal();
  const secrets = [env.GAR_PUBLIC_API_KEY, env.GAR_URL, env.NEXT_PUBLIC_GAR_DATASET_ID];
  let n = 0;
  for (const f of walk(dir)) {
    if (!/\.(html|js|json|txt|css|map)$/.test(f)) continue;
    assertNoSecrets(readFileSync(f, "utf-8"), secrets);
    n++;
  }
  console.log(`проверка секретов: ${n} файлов чисто`);
}

function ensurePages(repo) {
  const r = spawnSync("gh", ["api", `repos/${repo}/pages`], { encoding: "utf-8" });
  if (r.status === 0) return console.log("Pages уже включены");
  run("gh", ["api", "-X", "POST", `repos/${repo}/pages`, "-f", `source[branch]=${BRANCH}`, "-f", "source[path]=/"]);
  console.log("Pages включены (source: gh-pages)");
}

// Только релиз (ds_site#230): заменить data/releases.json в существующей gh-pages обычным коммитом.
function nextReleaseBody() {
  const src = "content/releases/releases.json";
  const rel = JSON.parse(readFileSync(src, "utf-8"));
  // для GitHub Pages локальную ссылку на APK заменяет gh_apk_url (если APK ещё не загружен на GitHub — ссылки нет)
  for (const r of rel.releases) if (r.gh_apk_url) { r.apk_url = r.gh_apk_url; delete r.gh_apk_url; } else if (r.apk_url?.startsWith("/")) delete r.apk_url;
  const body = JSON.stringify(rel, null, 2) + "\n";
  assertNoSecrets(body, [envLocal().GAR_PUBLIC_API_KEY, envLocal().GAR_URL, envLocal().NEXT_PUBLIC_GAR_DATASET_ID]);
  return body;
}

function releaseOnly() {
  const appRel = path.join(APP_SITE_DIR, "releases.json"); // :3002 — releases.json лежит в корне сайта
  if (!args.has("--no-next")) pushFile(NEXT_REMOTE, "data/releases.json", nextReleaseBody());
  if (existsSync(appRel)) pushFile(originRemote(), "releases.json", readFileSync(appRel, "utf-8"));
  console.log("релиз опубликован (только releases.json)");
}

const pagesUrl = (repo) => `https://${repo.split("/")[0].toLowerCase()}.github.io/${repo.split("/")[1]}/`;

function ensureRepo(repo) {
  if (spawnSync("gh", ["repo", "view", repo], { encoding: "utf-8" }).status === 0) return;
  run("gh", ["repo", "create", repo, "--public", "--description", "ds-site: статический экспорт Next.js (:3001)"]);
  console.log(`репозиторий ${repo} создан`);
}

// что не попадает из _ds_app_site в Pages: APK, служебные файлы, Zone.Identifier, «копии»
function appSiteFilter(src) {
  const abs = path.resolve(src);
  if (abs === APP_SITE_DIR) return true;
  const rel = path.relative(APP_SITE_DIR, abs);
  const parts = rel.split(path.sep);
  const top = parts[0];
  const base = path.basename(abs);
  // вложенные .git/.pages-cache превращаются в gitlink без .gitmodules и ломают checkout Pages
  return !APP_SITE_SKIP.has(top) && !parts.includes(".git") && !parts.includes(".pages-cache")
    && !base.endsWith(":Zone.Identifier") && !base.includes("копия");
}

// gh-pages через ПОСТОЯННЫЙ локальный клон (.pages-cache): файлы синхронизируются в клон, коммитится только
// разница, обычный push. В сеть уходят лишь изменённые файлы (раньше — весь сайт заново, orphan + force).
// Первый запуск после перехода скачивает текущую gh-pages один раз. Каждые SQUASH_AFTER коммитов история
// схлопывается в один (force; объекты на GitHub уже есть, повторно почти ничего не передаётся).
const CACHE_DIR = path.resolve(ROOT, process.env.DS_PAGES_CACHE || ".pages-cache");
const SQUASH_AFTER = Number(process.env.DS_PAGES_SQUASH || 30);

const originRemote = () => process.env.DS_PAGES_REMOTE || out("git", ["-C", ROOT, "remote", "get-url", "origin"]);
const cloneDir = (remote) => path.join(CACHE_DIR, remote.replace(/^.*github\.com[:/]/, "").replace(/\.git$/, "").replace(/^\/+/, "").replaceAll("/", "__"));
const APP = "app"; // веб-приложение внутри сайта
const appBaseOf = (remote) => "/" + remote.replace(/\.git$/, "").split("/").pop();

// Заменить один файл в gh-pages: докачивается только разница.
function pushFile(remote, rel, body) {
  syncPush(null, remote, null, null, { only: rel, body });
}

function syncPush(dir, remote, filter, post, scope = {}) {
  const partial = Boolean(scope.only || scope.area);
  // git config возвращает код 1, если ключ не задан (например в контейнере) — это не ошибка
  const soft = (key) => spawnSync("git", ["config", key], { encoding: "utf-8" }).stdout?.trim() ?? "";
  const name = soft("user.name") || "ds-site-publisher";
  const email = soft("user.email") || "noreply@users.noreply.github.com";
  const ident = ["-c", `user.name=${name}`, "-c", `user.email=${email}`];
  const clone = cloneDir(remote);
  const slug = path.basename(clone);
  const stage = mkdtempSync(path.join(os.tmpdir(), "ds-pages-"));
  try {
    if (dir) cpSync(dir, stage, { recursive: true, ...(filter ? { filter } : {}) });
    writeFileSync(path.join(stage, ".nojekyll"), "");
    if (post) post(stage);

    const git = (...a) => run("git", ["-C", clone, ...a]);
    mkdirSync(CACHE_DIR, { recursive: true });
    if (!existsSync(path.join(clone, ".git"))) {
      const ls = spawnSync("git", ["ls-remote", "--exit-code", "--heads", remote, BRANCH], { encoding: "utf-8" });
      if (ls.status === 0) {
        console.log(`первый запуск: клон ${slug} (скачивается один раз)`);
        run("git", ["clone", "-q", "-b", BRANCH, remote, clone]);
      } else if (ls.status === 2) {
        mkdirSync(clone, { recursive: true });
        run("git", ["-C", clone, "init", "-q", "-b", BRANCH]);
        run("git", ["-C", clone, "remote", "add", "origin", remote]);
      } else throw new Error(`git ls-remote ${remote}: ${ls.stderr}`);
    } else {
      const f = spawnSync("git", ["-C", clone, "fetch", "-q", "origin", BRANCH], { stdio: "inherit" });
      if (f.status === 0) git("reset", "-q", "--hard", `origin/${BRANCH}`); // учесть то, что изменилось на GitHub (релизные коммиты)
      else if (partial) throw new Error("нет связи с GitHub");
    }

    const wipe = (skip) => {
      for (const e of readdirSync(clone)) if (e !== ".git" && e !== skip) rmSync(path.join(clone, e), { recursive: true, force: true });
    };
    if (partial && !existsSync(path.join(clone, "index.html"))) throw new Error("сайт ещё ни разу не публиковался целиком");
    if (scope.only) {
      mkdirSync(path.dirname(path.join(clone, scope.only)), { recursive: true });
      writeFileSync(path.join(clone, scope.only), scope.body);
    } else if (scope.area === "app") {
      rmSync(path.join(clone, APP), { recursive: true, force: true });
      cpSync(path.join(stage, APP), path.join(clone, APP), { recursive: true });
    } else if (scope.area === "pages") {
      wipe(APP);
      rmSync(path.join(stage, APP), { recursive: true, force: true });
      cpSync(stage, clone, { recursive: true });
    } else {
      wipe();
      cpSync(stage, clone, { recursive: true });
    }
    git("add", "-A");
    const links = out("git", ["-C", clone, "ls-files", "--stage"]).split("\n")
      .filter((l) => l.startsWith("160000 "));
    if (links.length) throw new Error(`в публикацию попали вложенные git-репозитории:\n${links.join("\n")}`);
    if (!out("git", ["-C", clone, "status", "--porcelain"])) return console.log(`${slug}: без изменений, ничего не отправлено`);
    git(...ident, "commit", "-q", "-m", `publish ${new Date().toISOString()}`);
    console.log(out("git", ["-C", clone, "show", "--stat", "--format=", "HEAD"]).split("\n").slice(-1)[0]);

    const count = Number(out("git", ["-C", clone, "rev-list", "--count", "HEAD"]));
    if (count > SQUASH_AFTER) {
      console.log(`история ${count} коммитов > ${SQUASH_AFTER}: схлопываю в один`);
      git("checkout", "-q", "--orphan", "squash");
      git("add", "-A");
      git(...ident, "commit", "-q", "-m", `publish ${new Date().toISOString()} (squash)`);
      git("branch", "-M", BRANCH);
      git("push", "--force", "origin", BRANCH);
      git("gc", "-q", "--prune=now");
    } else {
      const p = spawnSync("git", ["-C", clone, "push", "origin", BRANCH], { stdio: "inherit" });
      if (p.status !== 0 && partial) throw new Error("push отклонён или оборвался — повторите");
      if (p.status !== 0) {
        console.log("push отклонён (ветка на GitHub разошлась) — повтор с force");
        git("push", "--force", "origin", BRANCH);
      }
    }
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

function buildNext() {
  if (!args.has("--skip-export")) run(process.execPath, ["scripts/export-content.mjs"]);
  run(process.execPath, ["scripts/prepare-static.mjs"]);

  rmSync(OUT, { recursive: true, force: true });
  const env = {
    ...process.env,
    // Дочерний next build наследует NODE_ENV=development от dev-сервера :3000,
    // из-за чего падает на prerender /_global-error (useContext of null).
    NODE_ENV: "production",
    NEXT_PUBLIC_STATIC_EXPORT: "1",
    NEXT_DIST_DIR: OUT, // не трогаем .next внутренней сборки
    NEXT_PUBLIC_BASE_PATH: BASE_PATH,
    NEXT_PUBLIC_ASSISTANT_ENABLED: process.env.NEXT_PUBLIC_ASSISTANT_ENABLED ?? "0",
    NEXT_PUBLIC_GAR_DATASET_ID: "static", // реальный id набора в статику не попадает
  };
  run(process.execPath, ["node_modules/next/dist/bin/next", "build"], { env });
  scanForSecrets(OUT);
  // web-приложение (public/app) собрано под локальный /app/; на Pages оно живёт в /ds_site_next/app/
  const appIdx = path.join(OUT, "app", "index.html");
  if (existsSync(appIdx)) {
    writeFileSync(appIdx, readFileSync(appIdx, "utf-8").replace('<base href="/app/">', `<base href="${BASE_PATH}/app/">`));
  }
  writeFileSync(path.join(OUT, ".nojekyll"), ""); // иначе Pages (Jekyll) игнорирует _next/
  // APK на внешние сайты — только через «Релиз → GitHub» (GitHub Release), в Pages не кладём
  const dl = path.join(OUT, "download");
  if (existsSync(dl)) for (const f of readdirSync(dl)) if (/\.apk$/i.test(f)) rmSync(path.join(dl, f), { force: true });
}

// Сколько уйдёт в сеть: сравнение с локальным клоном опубликованного сайта (без обращения к GitHub).
function plan() {
  const clone = cloneDir(originRemote());
  const area = args.has("--app-only") ? "app" : "pages";
  const base = appBaseOf(originRemote());
  let files = 0, bytes = 0, removed = 0;
  const inArea = (rel) => (rel.split(path.sep)[0] === APP) === (area === "app");
  for (const f of walk(APP_SITE_DIR)) {
    const rel = path.relative(APP_SITE_DIR, f);
    if (!inArea(rel) || !appSiteFilter(f) || rel.split(path.sep).some((x) => x.includes("копия"))) continue;
    let body = readFileSync(f);
    if (rel === path.join(APP, "index.html")) body = Buffer.from(body.toString().replace('<base href="/app/">', `<base href="${base}/app/">`));
    const old = path.join(clone, rel);
    if (!existsSync(old) || !readFileSync(old).equals(body)) { files++; bytes += body.length; }
  }
  if (existsSync(clone)) {
    for (const f of walk(clone)) {
      const rel = path.relative(clone, f);
      if (rel.split(path.sep)[0] === ".git" || rel === ".nojekyll" || !inArea(rel)) continue;
      if (!existsSync(path.join(APP_SITE_DIR, rel))) removed++;
    }
  }
  console.log(JSON.stringify({ area, files, bytes, removed }));
}

function main() {
  if (args.has("--plan")) return plan();
  if (args.has("--release-only")) return releaseOnly();
  const area = args.has("--app-only") ? "app" : args.has("--pages-only") ? "pages" : undefined;
  const siteOnly = args.has("--site-only") || Boolean(area);
  if (!siteOnly) buildNext();
  else console.log("--site-only: ds_site_next (сборка Next и push) пропущен");

  if (args.has("--dry-run")) return console.log(`dry-run: сборка проверена, публикация пропущена`);

  // 1) :3001 (Next) -> отдельный репо Pages
  if (!siteOnly) {
    ensureRepo(NEXT_REPO);
    syncPush(OUT, NEXT_REMOTE);
    ensurePages(NEXT_REPO);
    console.log(`опубликовано (Next, :3001): ${pagesUrl(NEXT_REPO)}`);
  }

  // 2) :3002 (_ds_app_site) -> origin (ds_site)
  if (!existsSync(path.join(APP_SITE_DIR, "index.html"))) throw new Error(`Не найден _ds_app_site (${APP_SITE_DIR}); задайте DS_APP_SITE_DIR`);
  const remote = originRemote();
  const repo = remote.replace(/^.*github\.com[:/]/, "").replace(/\.git$/, "");
  // web-приложение в _ds_app_site собрано под /app/; на Pages (ds_site) оно живёт в /<repo>/app/
  const appBase = appBaseOf(remote);
  const fixAppBase = (tmp) => {
    const idx = path.join(tmp, "app", "index.html");
    if (existsSync(idx)) writeFileSync(idx, readFileSync(idx, "utf-8").replace('<base href="/app/">', `<base href="${appBase}/app/">`));
  };
  syncPush(APP_SITE_DIR, remote, appSiteFilter, fixAppBase, { area });
  if (!area) ensurePages(repo);
  console.log(`опубликовано: ${pagesUrl(repo)}`);
}

try { main(); } catch (e) { console.error(String(e.message ?? e)); process.exit(1); }
