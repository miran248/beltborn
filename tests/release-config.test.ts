import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

// Minimal indentation-based YAML subset parser (mappings, sequences and
// scalars) so the release workflow can be asserted headlessly without adding
// a YAML dependency.
type YamlString = string;
type YamlValue = YamlString | YamlValue[] | { [key: string]: YamlValue };

interface YamlLine {
  indent: number;
  text: string;
}

function unquote(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

function parseYaml(text: string): YamlValue {
  const lines: YamlLine[] = text
    .split('\n')
    .map((raw) => raw.replace(/\r$/, ''))
    .filter((raw) => raw.trim().length > 0 && !raw.trimStart().startsWith('#'))
    .map((raw) => ({ indent: raw.length - raw.trimStart().length, text: raw.trim() }));
  let index = 0;

  function parseBlock(indent: number): YamlValue {
    const line = lines[index];
    if (line !== undefined && line.text.startsWith('-')) return parseSequence(indent);
    return parseMapping(indent);
  }

  function parseMapping(
    indent: number,
    first?: { key: string; rest: string },
  ): { [key: string]: YamlValue } {
    const out: { [key: string]: YamlValue } = {};
    const consume = (key: string, rest: string): void => {
      if (rest === '') {
        const next = lines[index];
        if (next !== undefined && next.indent > indent) {
          out[key] = parseBlock(next.indent);
        } else {
          out[key] = '';
        }
      } else {
        out[key] = unquote(rest);
      }
    };
    if (first !== undefined) consume(first.key, first.rest);
    while (index < lines.length) {
      const line = lines[index];
      if (line === undefined || line.indent !== indent || line.text.startsWith('-')) break;
      index += 1;
      const colon = line.text.indexOf(':');
      const key = (colon === -1 ? line.text : line.text.slice(0, colon)).trim();
      const rest = (colon === -1 ? '' : line.text.slice(colon + 1)).trim();
      consume(key, rest);
    }
    return out;
  }

  function parseSequence(indent: number): YamlValue[] {
    const out: YamlValue[] = [];
    while (index < lines.length) {
      const line = lines[index];
      if (line === undefined || line.indent !== indent || !line.text.startsWith('-')) break;
      const content = line.text.slice(1).trim();
      if (content === '') {
        index += 1;
        const next = lines[index];
        if (next !== undefined && next.indent > indent) {
          out.push(parseBlock(next.indent));
        } else {
          out.push('');
        }
      } else if (content.includes(':')) {
        index += 1;
        const colon = content.indexOf(':');
        const key = content.slice(0, colon).trim();
        const rest = content.slice(colon + 1).trim();
        const next = lines[index];
        const mapIndent = next !== undefined && next.indent > indent ? next.indent : indent + 2;
        out.push(parseMapping(mapIndent, { key, rest }));
      } else {
        index += 1;
        out.push(unquote(content));
      }
    }
    return out;
  }

  if (lines.length === 0) return {};
  return parseBlock(lines[0]?.indent ?? 0);
}

function asRecord(value: YamlValue | undefined, label: string): { [key: string]: YamlValue } {
  expect(
    value !== undefined && typeof value === 'object' && !Array.isArray(value),
    `${label} is a mapping`,
  ).toBe(true);
  return value as { [key: string]: YamlValue };
}

function asArray(value: YamlValue | undefined, label: string): YamlValue[] {
  expect(Array.isArray(value), `${label} is a sequence`).toBe(true);
  return value as YamlValue[];
}

function asString(value: YamlValue | undefined, label: string): string {
  expect(typeof value, `${label} is a scalar`).toBe('string');
  return value as string;
}

const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

function readRelative(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), 'utf8');
}

function readJsonObject(relativePath: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(readRelative(relativePath));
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
    const rootPackage = packageEntries['.'];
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
    expect(Object.keys(manifest).sort()).toEqual(['.']);
    const manifestVersion = manifest['.'];
    expect(typeof manifestVersion).toBe('string');
    const versionText = manifestVersion as string;
    expect(versionText).toMatch(SEMVER);

    const packageJson = readJsonObject('package.json');
    expect(packageJson['version']).toBe(versionText);
  });
});

describe('release workflow', () => {
  const workflowText = readRelative('.github/workflows/release.yml');
  const workflow = asRecord(parseYaml(workflowText), 'workflow');

  it('triggers on push to main only', () => {
    const triggers = asRecord(workflow['on'], 'on');
    expect(Object.keys(triggers)).toEqual(['push']);
    const push = asRecord(triggers['push'], 'on.push');
    expect(Object.keys(push)).toEqual(['branches']);
    const branches = asArray(push['branches'], 'on.push.branches').map((branch) =>
      asString(branch, 'branch'),
    );
    expect(branches).toEqual(['main']);
  });

  it('grants exactly the least-privilege permissions', () => {
    const permissions = asRecord(workflow['permissions'], 'permissions');
    expect([...Object.keys(permissions)].sort()).toEqual(['contents', 'pull-requests']);
    expect(permissions).toEqual({
      contents: 'write',
      'pull-requests': 'write',
    });
    expect(workflowText).not.toContain('write-all');
  });

  it('runs release-please-action@v4 in manifest mode with the root config files', () => {
    const jobs = asRecord(workflow['jobs'], 'jobs');
    const releaseJob = asRecord(jobs['release-please'], 'jobs.release-please');
    expect(releaseJob['runs-on']).toBe('ubuntu-latest');
    const steps = asArray(releaseJob['steps'], 'jobs.release-please.steps');

    const matching = steps.filter((step) => {
      const record = asRecord(step, 'step');
      return typeof record['uses'] === 'string' && (record['uses'] as string).includes('release-please-action');
    });
    expect(matching.length).toBe(1);
    const step = asRecord(matching[0], 'release-please step');
    expect(step['uses']).toBe('googleapis/release-please-action@v4');
    const withInputs = asRecord(step['with'], 'release-please step.with');
    expect(withInputs).toEqual({
      'config-file': 'release-please-config.json',
      'manifest-file': '.release-please-manifest.json',
    });
  });
});
