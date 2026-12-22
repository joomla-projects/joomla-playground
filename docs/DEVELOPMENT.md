# Developing the Joomla Playground

How the playground is built, how to run it locally and how it is tested. For using the playground, see the
[README](../README.md).

## The database

In the browser, PHP (php-wasm) has SQLite but no MySQL or PostgreSQL server, and Joomla supports only MySQL and
PostgreSQL. The playground therefore brings its own database drivers, without changes to Joomla core:

- **`mysqlonsqlite`** (default): Joomla's MySQL schema as it is, on WordPress's
  [MySQL emulation for SQLite](https://github.com/WordPress/sqlite-database-integration). It behaves like MySQL
  and runs third-party MySQL install SQL. In WebAssembly it is 1.2–1.5× slower than the other driver.
- **`playgroundsqlite`**: Joomla's PostgreSQL schema, converted to SQLite. It is the faster fallback and
  behaves like PostgreSQL.

See [REPORT §10](REPORT.md) for the comparison.

## Parts

| Part | What it does |
|---|---|
| [`web/`](../web) | The browser playground: page, PHP worker, service worker (`@php-wasm/web`, Vite) |
| [`bin/build-browser-bundles.php`](../bin/build-browser-bundles.php) | Builds a bundle for each Joomla version in [`joomla-versions.json`](../joomla-versions.json) |
| [`bin/build-browser-bundle.php`](../bin/build-browser-bundle.php) | Builds the pre-installed Joomla bundle of one version for the browser |
| [`src/Database/SqliteDriver.php`](../src/Database/SqliteDriver.php) | Driver for `$dbtype = 'playgroundsqlite'`, built on the Joomla Framework's SQLite driver |
| [`src/Database/SqliteQuery.php`](../src/Database/SqliteQuery.php) | Query builder fixes: dates, `RANDOM()`, `REGEXP`, casts, `UPDATE … FROM`, window functions |
| [`src/Database/SqliteFunctions.php`](../src/Database/SqliteFunctions.php) | PHP versions of SQL functions SQLite lacks (`REGEXP`, `CONCAT`, `SOUNDEX`, …) |
| [`src/Database/MysqlOnSqlite/`](../src/Database/MysqlOnSqlite) | Driver for `$dbtype = 'mysqlonsqlite'`: Joomla's MySQL driver on `WP_MySQL_On_SQLite`, with emulated prepared statements |
| [`src/Schema/PostgresqlToSqliteConverter.php`](../src/Schema/PostgresqlToSqliteConverter.php) | Converts Joomla's PostgreSQL install SQL to SQLite |
| [`overlay/`](../overlay) | Files copied into the site: `defines.php` hooks that register the autoloader |
| [`extensions/plg_system_playground`](../extensions/plg_system_playground) | System plugin; for now it makes Global Configuration offer the playground database driver |
| [`proxy/`](../proxy) | CORS proxy for downloads, as a Cloudflare Worker |
| [`wasm/`](../wasm) | Serves a site and runs its CLI with PHP in WebAssembly (`@php-wasm/node`) |
| [`bin/install-sqlite-site.php`](../bin/install-sqlite-site.php) | Installs a Joomla Full Package on SQLite, using Joomla's own installation models |

## The browser playground

You need PHP 8.3 or newer with `pdo_sqlite` and `zip`, Composer, and Node.js (24 recommended).

```bash
composer install
```

```bash
npm install
```

```bash
npm run bundle
```

```bash
npm run web:dev
```

Then open http://localhost:5400/.
- `npm run bundle` builds a bundle for every Joomla version in `joomla-versions.json`
  (`bin/build-browser-bundles.php`). It downloads Full Packages missing from `.cache/`, installs each, and packs
  it for the browser in `web/public/joomla/<version>/`. `web/public/joomla/versions.json` lists them.
  `--version=<version>` rebuilds one.
- It also builds the nightly builds of Joomla's development branches (as Joomla's update server lists them,
  update.joomla.org/core/nightlies; developer.joomla.org/nightly-builds.html when it lists none):
  the next minor version after the default (6.3-dev), and the branch of each version in the list (6.2-dev,
  5.4-dev) when its nightly build is newer than the release. `--version=development` rebuilds those,
  `--no-development` skips them. When a nightly build cannot be downloaded, the copy in `.cache/` is used;
  without one, `--development-optional` (used by CI) leaves that branch out instead of failing.
- It also downloads the accredited language packs of each version into `joomla/<version>/languages/`
  (`bin/download-language-packs.php`, cached in `.cache/language-packs/`; about 32 MB per version). The
  playground's system plugin points Joomla's download of such a pack to that copy. `--no-languages` skips
  them, for a quicker local build.
- `joomla-versions.json` lists the Joomla versions the playground offers; `default` is the version a new
  playground gets. The integration tests and `bin/build-browser-bundle.php` install the default too, unless
  `JOOMLA_VERSION` says another version.
- `npm run joomla:versions` (`scripts/update-joomla-versions.mjs`) sets the two maintained major versions: the
  default is the release GitHub marks as Latest, the other one the newest stable release of the major version
  below it. It only changes `joomla-versions.json`; `-- --check` only reports.
- The **Joomla versions** workflow (`.github/workflows/joomla-versions.yml`) runs it every day. On new releases it
  pushes a branch and opens a pull request (the repository allows it: Settings > Actions >
  General > "Allow GitHub Actions to create and approve pull requests"; without it, an issue with a
  compare link). CI does not start by itself on a pull request opened by the workflow: close and reopen it.
  After merging, run **Deploy the playground**.
- **PHP updates** come with `@php-wasm` releases, which bring the new PHP builds (security releases included).
  Dependabot (`.github/dependabot.yml`) checks every day and opens one pull request that updates all `@php-wasm`
  packages together. CI runs on it as usual. After merging, run **Deploy the playground**.
- `npm run web:dev` serves the playground.
- `npm run web:build` writes a static site to `web/dist/`, which any static web server can host. Service workers
  need `localhost` or HTTPS.
- The page starts PHP in a Web Worker and unpacks Joomla into memory. It then opens the administrator, already
  logged in.
- PHP 8.3, 8.4 and 8.5 are built in (`web/vite.config.js`); the others point to a stub.
- `VITE_CORS_PROXY` (at build time) sets the CORS proxy (see below) by its URL, e.g.
  `https://joomla-playground-cors-proxy.<account>.workers.dev/`. Blueprint downloads and PHP's own HTTP requests
  use it for hosts without CORS headers.
- Blueprints: `web/src/blueprint.js` reads them from the URL, `web/src/blueprint-steps.js` runs the steps in
  the PHP worker.

## The playground's own blueprints

`web/public/blueprints/<name>.json` is started with `?blueprint=<name>`; `heritage-demo.json` is the multilingual
demo. Extensions they install from hosts a browser may not download from (GitHub archives and releases) are
listed in `web/public/blueprints/assets.json`. `npm run bundle` downloads them into `web/public/blueprints/assets/`
(`bin/download-blueprint-assets.php`); the blueprint then installs `assets/...` from the playground's own website.
- `"meta": { "prebuild": true }` in a blueprint makes `npm run demos` (`scripts/build-demos.mjs`, after
  `npm run web:build`) run it in headless Chrome, wait for its background steps, and export the site to
  `web/dist/demos/<name>.zip`. `<name>.json` next to it holds the SHA-256 of the blueprint file. `?blueprint=<name>`
  starts from the export while the blueprint is unchanged; otherwise, or with `&fresh=1`, it runs the blueprint.
- The Pages workflow builds the demos. It also runs every day, and then deploys only when main or one of the
  repositories in `assets.json` has a new commit since the last deploy (remembered in the Actions cache).
- **New Patch Tester releases** go live by themselves. The **Patch Tester release** workflow
  (`.github/workflows/patchtester.yml`) looks every hour for a newer stable release
  (`npm run patchtester:version`, `scripts/update-patchtester.mjs`), builds the playground with it and runs
  `npm run test:patchtester`. When those tests pass, it opens a pull request, merges it and deploys. When they
  fail, the pull request stays open and the playground keeps the version it has.
- `folder` repacks one folder of a GitHub archive as an installable package.
- `patches` correct known bugs of a package until its author fixes them; each says why. A patch whose text is
  gone is skipped with a notice, so a fix upstream does not break the build.

## The CORS proxy

Browsers only download from hosts that send CORS headers. Joomla's downloads and GitHub release assets do not,
so the playground can fall back to a small proxy: [`proxy/cors-proxy.js`](../proxy/cors-proxy.js), a Cloudflare
Worker.
- Blueprint downloads ask for `<proxy>?url=<encoded URL>`. PHP's own requests (Install Languages, the installer's
  Install from URL) go through `@php-wasm`'s `tcpOverFetch`, which asks for `<proxy><URL>`.
- Every answer has an `X-Playground-Cors-Proxy` header, which `tcpOverFetch` requires.
- Only GET and HEAD, only https, only allowed hosts (downloads/update/extensions.joomla.org, Joomla's download
  bucket on S3, GitHub and its download hosts, and the pull request builds of Joomla's CI under
  `artifacts.joomla.org/drone/joomla/joomla-cms/`), also after redirects, which it follows itself; at most 50 MB.
- It passes on a single byte range (`Range: bytes=…`) and the `206` answer with its `Content-Range`: the
  playground reads only the file list and the changed files of a pull request's build (see below).
- `ALLOWED_ORIGINS` limits which sites may use it; a rate limiting binding limits requests per IP.
- Tests with a fake upstream: `npm run test:proxy`.
- `npm run proxy:dev` runs it locally with Node on port 5480; build the playground with
  `VITE_CORS_PROXY=http://localhost:5480/` to use it.

To deploy it (needs a Cloudflare account):

```bash
cd proxy && npx wrangler deploy
```

Then set the repository variable `CORS_PROXY` to `https://<worker host>/` and run the Pages workflow: it builds
the playground with it (`VITE_CORS_PROXY`). After a change to the proxy (such as a new allowed host), deploy it
again; when the worker has its own `ALLOWED_HOSTS` variable, add new hosts there too, as that list replaces the
default one.

## Pull requests that need a build

A pull request of joomla-cms that changes JavaScript, CSS, Vue or Composer dependencies (labels *NPM Resource
Changed*, *Composer Dependency Changed*) cannot be tested with the Patch Tester: its changes only show after a build.
Joomla's CI (Drone) builds every pull request and keeps the packages for about two weeks; the commit status
"Download" on GitHub links the folder. With `?pr=<number>` the playground uses that build ("package mode"):
- `main.js` asks GitHub for the pull request, its labels and the "Download" status, and checks (HEAD of
  `pr_extension.xml`, through the proxy) that the build still exists: GitHub keeps the status after the CI deleted it.
  Without a build it falls back to the Patch Tester with a warning. `&method=package|patchtester` chooses.
- Apply build (`pullRequestPackage` in `php-worker.js`): [`zip-ranges.js`](../web/src/zip-ranges.js) reads the
  central directory at the end of the build's Full Package with a Range request (about 1 MB of 35 MB), compares
  each file's CRC-32 and size with the bundle's `package-index.json` (made by `bin/build-browser-bundle.php` from
  the package the bundle was built from), and reads only the files that differ, in one request per group of files
  close together in the zip. When that takes more than 30 requests (the proxy allows 60 per minute per visitor), or
  the server has no Range support: the whole package, in one request. Files the build lacks are deleted; `images/`, `installation/` and what
  the bundle leaves out stay. The originals go to `data/pull-requests/<number>/`, for Revert build.
- The Full Package, not the Update Package that `pr_extension.xml` names: the Update Package leaves out `images/`.
- Changed media files: the service worker serves `/media/` from the static bundle, where the site has empty
  placeholders. The PHP worker tells it (BroadcastChannel, `media-overrides`) which media files have real content in
  the site, and the service worker takes those from PHP.
- Afterwards: Joomla's caches are cleared, the media version refreshed, and core SQL update files the build adds
  are run.
- Tests: `npm run test:zip` (the zip reader, also against a Full Package in `.cache/` when there is one) and
  `npm run test:proxy`.

## Joomla on SQLite with native PHP

The same drivers work with native PHP, which is handy for debugging. Unpack a
[Joomla Full Package](https://github.com/joomla/joomla-cms/releases) in a folder, e.g. `joomla/`.

```bash
php bin/install-sqlite-site.php --site=joomla --admin-password=<your password> --live-site=http://127.0.0.1:8080
```

This uses the default `mysqlonsqlite` driver; add `--driver=playgroundsqlite` for the other one.

```bash
php -S 127.0.0.1:8080 -t joomla
```

Then open http://127.0.0.1:8080/administrator/. Joomla treats PHP's built-in web server (`cli-server`) as
CLI and cannot work out its base URL, which is why `--live-site` is needed with `php -S`.

### In WebAssembly, in Node

The same installed site can be served by PHP 8.4 compiled to WebAssembly.

```bash
npm run wasm:serve -- --site=joomla --port=8090
```

```bash
npm run wasm:cli -- --site=joomla -- user:list
```

The runner mounts the site folder into PHP's virtual filesystem at `/var/www/html`. It also updates `live_site`,
`tmp_path` and `log_path` in `configuration.php` to match.

## Tests

```bash
composer test
```

- **Unit tests** (`tests/Unit`) check the converter, the query builder and the driver against an in-memory
  SQLite database.
- **Integration tests** (`tests/Integration`) install a fresh site and serve it with `php -S`, then run real
  flows over HTTP:
  - administrator views;
  - creating, editing, batch-copying and deleting articles;
  - categories and menu items (nested sets);
  - users;
  - Smart Search;
  - Global Configuration;
  - the scheduler and the CLI.

  `JOOMLA_TEST_DRIVER` (`mysqlonsqlite`, the default, or `playgroundsqlite`) chooses the database driver.
  `JOOMLA_TEST_RUNTIME` (`native` or `wasm`) chooses whether PHP runs natively or in WebAssembly.
- **Browser tests** (`tests/browser`, `npm run test:browser`) run the built playground (`npm run bundle && npm
  run web:build`) in headless Chrome: booting, forms, saving and reopening, export and import.

## Documents

- [REPORT.md](REPORT.md): the exploration and what was built, with measurements
- [PLAN.md](PLAN.md): the plan

`npm run docs:pdf` renders the documents to PDF with headless Chrome. The PDFs are not committed.
