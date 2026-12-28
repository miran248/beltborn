import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

function readFile(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), 'utf8');
}

function readJsonObject(relativePath: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(readFile(relativePath));
  expect(
    parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed),
    `${relativePath} is a JSON object`,
  ).toBe(true);
  return parsed as Record<string, unknown>;
}

describe('release-please config and manifest', () => {
  it('configures manifest mode for the node release type at the repository root', () => {
    const config = readJsonObject('release-please-config.json');
    expect(config['release-type']).toBe('node');
    expect(config['include-component-in-tag']).toBe(false);

    const packages = config['packages'];
    expect(
      packages !== null && typeof packages === 'object' && !Array.isArray(packages),
      'packages is an object',
    ).toBe(true);
    const packageEntries = packages as Record<string, unknown>;
    expect(Object.keys(packageEntries)).toContain('.');
    const rootPackage: unknown = packageEntries['.'];
    expect(
      rootPackage !== null && typeof rootPackage === 'object' && !Array.isArray(rootPackage),
      'root package entry is an object',
    ).toBe(true);

    // The first release is bootstrapped through a Release-As commit footer,
    // never through a committed release-as override.
    expect(Object.prototype.hasOwnProperty.call(config, 'release-as')).toBe(false);
    expect(
      Object.prototype.hasOwnProperty.call(rootPackage as Record<string, unknown>, 'release-as'),
    ).toBe(false);
  });

  it('keeps the manifest version equal to package.json and valid semver', () => {
    const manifest = readJsonObject('.release-please-manifest.json');
    expect(Object.keys(manifest)).toEqual(['.']);
    const manifestVersion = manifest['.'];
    expect(typeof manifestVersion).toBe('string');
    expect(manifestVersion as string).toMatch(SEMVER);
    expect(readJsonObject('package.json')['version']).toBe(manifestVersion);
  });
});

describe('release workflow', () => {
  const workflow = readFile('.github/workflows/release.yml');
  const lines = workflow.split('\n');

  // Returns the non-empty, uncommented lines nested under the top-level
  // `header` line, trimmed, up to the next top-level line.
  function blockAfter(header: RegExp): string[] {
    const start = lines.findIndex((line) => header.test(line));
    expect(start, String(header)).toBeGreaterThanOrEqual(0);
    const rest = lines.slice(start + 1);
    const end = rest.findIndex((line) => line.trim().length > 0 && !line.startsWith(' '));
    return (end === -1 ? rest : rest.slice(0, end))
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith('#'));
  }

  it('triggers on push to main only', () => {
    expect(blockAfter(/^on:$/)).toEqual(['push:', 'branches:', '- main']);
  });

  it('grants exactly the least-privilege permissions release-please needs', () => {
    expect(blockAfter(/^permissions:$/)).toEqual([
      'contents: write',
      'issues: write',
      'pull-requests: write',
    ]);
    expect(workflow).not.toContain('write-all');
  });

  it('runs release-please-action@v4 in manifest mode with the root config files', () => {
    const usesLines = lines
      .map((line) => line.trim())
      .filter((line) => line.startsWith('- uses:'));
    expect(usesLines).toEqual(['- uses: googleapis/release-please-action@v4']);
    expect(workflow).toMatch(/^\s+config-file:\s*release-please-config\.json$/m);
    expect(workflow).toMatch(/^\s+manifest-file:\s*\.release-please-manifest\.json$/m);
    expect(blockAfter(/^\s+with:$/)).toEqual([
      'config-file: release-please-config.json',
      'manifest-file: .release-please-manifest.json',
    ]);
  });
});
