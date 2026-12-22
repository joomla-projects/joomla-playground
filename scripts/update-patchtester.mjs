// Keeps the Patch Tester of the playground up to date with the stable releases of joomla-extensions/patchtester.
//
// The playground installs the package that web/public/blueprints/assets.json names; this script changes its URL to the
// newest release. The workflow .github/workflows/patchtester.yml runs it, tests the result and publishes it.
//
// Usage: node scripts/update-patchtester.mjs [--check] [--version=<version>]
//   --check    only says what would change; exit code 1 if anything would
//   --version  that release instead of the one GitHub marks as Latest
// Prints "changed=true|false", "version=<version>" and a summary; GITHUB_TOKEN, if set, raises GitHub's rate limit.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compareVersions } from './update-joomla-versions.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const releases = 'https://github.com/joomla-extensions/patchtester/releases/download/';

/** The asset in assets.json: its name stays the same, whatever a release calls its zip. */
export const ASSET = 'patchtester/pkg_patchtester.zip';

/**
 * The version and the installable zip of a release.
 *
 * @param {{tag_name: string, prerelease: boolean, draft: boolean, assets: Array<{browser_download_url: string}>}} release
 * @returns {{version: string, url: string}}
 */
export function packageOf(release) {
  const version = release.tag_name;

  if (release.prerelease || release.draft || !/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error(`Not a stable release: ${release.tag_name}`);
  }

  const zips = release.assets.map((asset) => asset.browser_download_url).filter((url) => url.startsWith(releases) && url.endsWith('.zip'));

  // Since 5.1.0 a release has a package (component and console plugin), before that the component. Should a release
  // ever have both, the package holds everything.
  const url = zips.find((zip) => /\/pkg_[^/]+$/.test(zip)) ?? (zips.length === 1 ? zips[0] : null);

  if (!url) {
    throw new Error(`Release ${release.tag_name} has no installable zip this script knows: ${zips.join(', ') || 'none'}`);
  }

  return { version, url };
}

/** The version in the URL of a release's download. */
export function versionOf(url) {
  return url.match(/\/releases\/download\/(\d+\.\d+\.\d+)\//)?.[1] ?? null;
}

/**
 * The list of assets with the Patch Tester of the release, or null when it has that version or a newer one.
 */
export function updateAssets(assets, release) {
  const current = versionOf(assets[ASSET].url);
  const { version, url } = packageOf(release);

  if (current && compareVersions(version, current) <= 0) {
    return null;
  }

  return { ...assets, [ASSET]: { ...assets[ASSET], url } };
}

async function main() {
  const check = process.argv.includes('--check');
  const wanted = process.argv.find((argument) => argument.startsWith('--version='))?.split('=')[1];
  const file = `${root}/web/public/blueprints/assets.json`;
  const assets = JSON.parse(readFileSync(file, 'utf8'));
  const path = wanted ? `releases/tags/${encodeURIComponent(wanted)}` : 'releases/latest';
  const response = await fetch(`https://api.github.com/repos/joomla-extensions/patchtester/${path}`, {
    headers: { accept: 'application/vnd.github+json', ...(process.env.GITHUB_TOKEN ? { authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) },
  });

  if (!response.ok) {
    throw new Error(`GitHub API ${path}: HTTP ${response.status}`);
  }

  const release = await response.json();
  const next = updateAssets(assets, release);
  const { version } = packageOf(release);

  console.log(`changed=${next !== null}`);
  console.log(`version=${version}`);
  console.log(`Patch Tester: ${versionOf(assets[ASSET].url)}, latest release ${version}`);

  if (!next || check) {
    process.exitCode = check && next ? 1 : 0;

    return;
  }

  writeFileSync(file, JSON.stringify(next, null, 2) + '\n');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 2;
  });
}
