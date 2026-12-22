// Tests of scripts/update-patchtester.mjs: which Patch Tester the playground installs after a new release.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ASSET, packageOf, updateAssets, versionOf } from '../../scripts/update-patchtester.mjs';

const download = (version, name) => `https://github.com/joomla-extensions/patchtester/releases/download/${version}/${name}`;
const release = (version, names, more = {}) => ({
  tag_name: version,
  prerelease: false,
  draft: false,
  assets: names.map((name) => ({ browser_download_url: download(version, name) })),
  ...more,
});
const assets = (url) => ({ 'weblinks/pkg_weblinks.zip': { url: 'https://example.org/weblinks.zip' }, [ASSET]: { url } });

test('takes the zip of a release, not the other archives', () => {
  assert.deepEqual(packageOf(release('5.1.0', ['pkg_patchtester_5.1.0.tar.bz2', 'pkg_patchtester_5.1.0.tar.gz', 'pkg_patchtester_5.1.0.zip'])), {
    version: '5.1.0',
    url: download('5.1.0', 'pkg_patchtester_5.1.0.zip'),
  });
});

test('takes the package when a release has the component too, and the component when it is the only zip', () => {
  assert.equal(packageOf(release('5.2.0', ['com_patchtester_5.2.0.zip', 'pkg_patchtester_5.2.0.zip'])).url, download('5.2.0', 'pkg_patchtester_5.2.0.zip'));
  assert.equal(packageOf(release('5.0.1', ['com_patchtester_5.0.1.zip'])).url, download('5.0.1', 'com_patchtester_5.0.1.zip'));
});

test('refuses pre-releases, releases without a zip and zips from elsewhere', () => {
  assert.throws(() => packageOf(release('5.2.0', ['pkg_patchtester_5.2.0.zip'], { prerelease: true })), /Not a stable release/);
  assert.throws(() => packageOf(release('5.2.0-rc1', ['pkg_patchtester_5.2.0-rc1.zip'])), /Not a stable release/);
  assert.throws(() => packageOf(release('5.2.0', ['pkg_patchtester_5.2.0.tar.gz'])), /no installable zip/);
  assert.throws(
    () => packageOf(release('5.2.0', [], { assets: [{ browser_download_url: 'https://example.org/pkg_patchtester_5.2.0.zip' }] })),
    /no installable zip/
  );
});

test('changes only the Patch Tester, and only for a newer release', () => {
  const current = assets(download('5.1.0', 'pkg_patchtester_5.1.0.zip'));

  assert.equal(updateAssets(current, release('5.1.0', ['pkg_patchtester_5.1.0.zip'])), null);
  assert.equal(updateAssets(current, release('5.0.9', ['pkg_patchtester_5.0.9.zip'])), null);
  assert.deepEqual(updateAssets(current, release('5.10.0', ['pkg_patchtester_5.10.0.zip'])), assets(download('5.10.0', 'pkg_patchtester_5.10.0.zip')));
});

test("assets.json has a version this script understands, and the blueprint installs that asset", () => {
  const blueprints = new URL('../../web/public/blueprints/', import.meta.url);
  const list = JSON.parse(readFileSync(new URL('assets.json', blueprints), 'utf8'));
  const blueprint = JSON.parse(readFileSync(new URL('patchtester.json', blueprints), 'utf8'));

  assert.match(versionOf(list[ASSET].url), /^\d+\.\d+\.\d+$/);
  assert.ok(blueprint.steps.some((step) => step.url === `assets/${ASSET}`));
});
