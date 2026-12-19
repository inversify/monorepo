#!/usr/bin/env node

// Writes a changeset for a major dependency update made by Renovate.
//
// Renovate runs it as a post upgrade task, once per upgrade, from the
// repository root and before dependencies are installed: this script must
// not import anything outside node builtins.
//
// Usage: create-renovate-major-changeset.js <packageFile> <depName> <depType>

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { argv, exit } from 'node:process';

const CHANGESET_CONFIG_PATH = join('.changeset', 'config.json');
const CHANGESET_DIRECTORY = '.changeset';

/** Dependency types whose updates reach the consumers of a package. */
const PUBLISHED_DEPENDENCY_TYPES = [
  'dependencies',
  'optionalDependencies',
  'peerDependencies',
];

const DEPENDENCY_TYPE_TO_LABEL = {
  dependencies: 'dependency',
  optionalDependencies: 'optional dependency',
  peerDependencies: 'peer dependency',
};

/**
 * @param {string} message
 * @returns {void}
 */
function skip(message) {
  console.log(`Skipping changeset: ${message}`);
  exit(0);
}

/**
 * @param {string} pattern changesets ignore entry, which may contain "*"
 * @param {string} packageName
 * @returns {boolean}
 */
function matchesIgnorePattern(pattern, packageName) {
  const escapedPattern = pattern
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');

  return new RegExp(`^${escapedPattern}$`).test(packageName);
}

/**
 * @param {string} value
 * @returns {string}
 */
function toFileNameSegment(value) {
  return value
    .replace(/^@/, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
}

/**
 * Packages below 1.0.0 break with a minor bump, the rest with a major bump.
 * @param {string} version
 * @returns {'major' | 'minor'}
 */
function getBumpType(version) {
  const majorVersion = Number(version.split('.')[0]);

  if (Number.isNaN(majorVersion)) {
    throw new Error(`Unexpected package version "${version}"`);
  }

  return majorVersion === 0 ? 'minor' : 'major';
}

const [packageFile, depName, depType] = argv.slice(2);

if (
  packageFile === undefined ||
  depName === undefined ||
  depType === undefined
) {
  console.error(
    'Usage: create-renovate-major-changeset.js <packageFile> <depName> <depType>',
  );
  exit(1);
}

if (!PUBLISHED_DEPENDENCY_TYPES.includes(depType)) {
  skip(`"${depType}" updates do not reach package consumers`);
}

/** @type {Record<string, unknown>} */
const packageJson = JSON.parse(await readFile(packageFile, 'utf8'));

if (
  typeof packageJson.name !== 'string' ||
  typeof packageJson.version !== 'string'
) {
  skip(`${packageFile} has no name or version`);
}

if (packageJson.private === true) {
  skip(`${packageJson.name} is private`);
}

/** @type {{ ignore?: string[] }} */
const changesetConfig = JSON.parse(
  await readFile(CHANGESET_CONFIG_PATH, 'utf8'),
);

if (
  (changesetConfig.ignore ?? []).some((pattern) =>
    matchesIgnorePattern(pattern, packageJson.name),
  )
) {
  skip(`${packageJson.name} is ignored by changesets`);
}

const newRange = packageJson[depType]?.[depName];

if (typeof newRange !== 'string') {
  skip(`${depName} is not in the ${depType} of ${packageJson.name}`);
}

const bumpType = getBumpType(packageJson.version);

const changesetPath = join(
  CHANGESET_DIRECTORY,
  `renovate-${toFileNameSegment(packageJson.name)}-${toFileNameSegment(depName)}.md`,
);

const changesetContent = `---
"${packageJson.name}": ${bumpType}
---

Updated \`${depName}\` ${DEPENDENCY_TYPE_TO_LABEL[depType]} to \`${newRange}\`.
`;

await writeFile(changesetPath, changesetContent);

console.log(`Wrote ${changesetPath} (${packageJson.name}: ${bumpType})`);
