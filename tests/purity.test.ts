import { describe, expect, it } from 'vitest';

const simulationSources = import.meta.glob('../src/simulation/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;
const renderSources = import.meta.glob('../src/render/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;
const uiSources = import.meta.glob('../src/ui/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;
const presentationSources = import.meta.glob('../src/presentation/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;
const audioSources = import.meta.glob('../src/audio/*.ts', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;
const textSources = import.meta.glob(
  ['../src/**/*.{ts,css}', '../*.md', '../index.html', '../vite.config.ts'],
  { query: '?raw', import: 'default', eager: true },
) as Record<string, string>;

/** Module specifiers of runtime (non type-only) import statements. */
function runtimeImports(source: string): string[] {
  const modules: string[] = [];
  const pattern = /^\s*import\s+(?!type\b)(?:[^'"]*?from\s+)?['"]([^'"]+)['"]/gm;
  for (const match of source.matchAll(pattern)) {
    modules.push(match[1] ?? '');
  }
  return modules;
}

describe('module boundaries', () => {
  it('keeps src/simulation pure: only relative imports, no three, DOM globals or dynamic imports', () => {
    expect(Object.keys(simulationSources).length).toBeGreaterThan(0);
    for (const [file, source] of Object.entries(simulationSources)) {
      for (const specifier of runtimeImports(source)) {
        expect(specifier.startsWith('./'), `${file} imports ${specifier}`).toBe(true);
      }
      expect(source).not.toMatch(/\bimport\s*\(/);
      expect(source).not.toMatch(
        /\b(window|document|navigator|localStorage|sessionStorage|fetch|performance|requestAnimationFrame|HTMLCanvasElement)\b/,
      );
    }
  });

  it('commits no git merge conflict markers in source, styles or docs', () => {
    expect(Object.keys(textSources).length).toBeGreaterThan(10);
    const marker = new RegExp('^(<' + '{7}|' + '=' + '{7}|' + '>' + '{7})', 'm');
    for (const [file, source] of Object.entries(textSources)) {
      expect(marker.test(source), `${file} has conflict markers`).toBe(false);
    }
  });

  it('keeps runtime imports of simulation modules out of render, ui, presentation and audio', () => {
    expect(Object.keys(renderSources).length).toBeGreaterThan(0);
    expect(Object.keys(uiSources).length).toBeGreaterThan(0);
    expect(Object.keys(presentationSources).length).toBeGreaterThan(0);
    expect(Object.keys(audioSources).length).toBeGreaterThan(0);
    for (const [file, source] of Object.entries({
      ...renderSources,
      ...uiSources,
      ...presentationSources,
      ...audioSources,
    })) {
      for (const specifier of runtimeImports(source)) {
        expect(
          specifier.includes('/simulation/') || specifier.startsWith('./simulation'),
          `${file} runtime-imports ${specifier}`,
        ).toBe(false);
      }
    }
  });
});
