import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hardToTestAreas, hardToTestWarning } from '../../web/src/pull-request-areas.js';

test('a pull request that only changes PHP, JavaScript and language files is not hard to test', () => {
  assert.deepEqual(hardToTestAreas([
    'administrator/components/com_content/src/Model/ArticleModel.php',
    'build/media_source/system/js/core.es6.js',
    'language/en-GB/joomla.ini',
  ]), []);
  assert.equal(hardToTestWarning([], 'patchtester'), null);
});

test('SQL files anywhere are the database; the areas come in a fixed order', () => {
  assert.deepEqual(hardToTestAreas([
    'api/components/com_content/src/Controller/ArticlesController.php',
    'administrator/components/com_admin/sql/updates/mysql/6.3.0-2026-11-27.sql',
  ]), ['the database', 'the web services API']);
  assert.deepEqual(hardToTestAreas(['installation/sql/mysql/base.sql']), ['the database', 'the installation']);
  assert.deepEqual(hardToTestAreas(['administrator/components/com_foo/sql/install.mysql.utf8.sql']), ['the database']);
  assert.deepEqual(hardToTestAreas(['cli/joomla.php', 'libraries/src/Console/SiteUpCommand.php']), ['the command line (CLI)']);
  assert.deepEqual(hardToTestAreas(['administrator/components/com_joomlaupdate/src/Model/UpdateModel.php']), ['Joomla Update']);
});

test('the warning says what the playground does with database changes in each method', () => {
  assert.equal(
    hardToTestWarning(['the database', 'the installation'], 'package'),
    'This pull request changes the database and the installation, which the playground cannot test fully (Apply build runs its database updates on the playground\'s emulated MySQL; Revert build does not undo them): read its testing instructions before you test it here'
  );
  assert.match(hardToTestWarning(['the database'], 'patchtester'), /the Patch Tester does not run its database changes/);
  assert.doesNotMatch(hardToTestWarning(['the web services API'], 'patchtester'), /database/);
  assert.match(hardToTestWarning(['Joomla Update', 'the command line (CLI)', 'the web services API'], 'patchtester'), /changes Joomla Update, the command line \(CLI\) and the web services API,/);
});
