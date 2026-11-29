// Parts of Joomla that a pull request may change and that the playground cannot test fully: a playground is a site
// that is already installed, runs in the browser on SQLite (MySQL emulated), and has no command line, web services
// client or Joomla Update of its own. Testers of such a pull request are warned before they apply it.

/** Area names, in the order they are listed, with the paths of joomla-cms that belong to them. */
export const AREAS = [
  { name: 'the database', test: (path) => path.endsWith('.sql') || /(^|\/)sql\//.test(path) },
  { name: 'the installation', test: (path) => path.startsWith('installation/') },
  { name: 'Joomla Update', test: (path) => path.startsWith('administrator/components/com_joomlaupdate/') },
  { name: 'the command line (CLI)', test: (path) => path.startsWith('cli/') || path.startsWith('libraries/src/Console/') },
  { name: 'the web services API', test: (path) => path.startsWith('api/') },
];

/**
 * @param {string[]} paths the files a pull request adds, changes or deletes
 * @returns {string[]} the names of the areas these files belong to (see AREAS)
 */
export function hardToTestAreas(paths) {
  return AREAS.filter((area) => paths.some((path) => area.test(path))).map((area) => area.name);
}

/**
 * The warning for a pull request that changes these areas, or null when it changes none.
 *
 * @param {string[]} areas  names from hardToTestAreas()
 * @param {string}   method how the pull request is tested: "package" (Joomla CI's build) or "patchtester"
 */
export function hardToTestWarning(areas, method) {
  if (!areas?.length) {
    return null;
  }

  const list = areas.length === 1 ? areas[0] : `${areas.slice(0, -1).join(', ')} and ${areas.at(-1)}`;
  const database = !areas.includes('the database')
    ? ''
    : method === 'package'
      ? ' (Apply build runs its database updates on the playground\'s emulated MySQL; Revert build does not undo them)'
      : ' (the Patch Tester does not run its database changes)';

  return `This pull request changes ${list}, which the playground cannot test fully${database}: read its testing instructions before you test it here`;
}
