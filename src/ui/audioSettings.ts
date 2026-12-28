import type { AudioEngine } from '../audio/audioEngine';
import type { AudioSettings } from '../audio/audioRules';

/**
 * Volume sliders for Master, Music and SFX. Mounted by the app shell as a
 * compact popover (the full Settings screen can embed the same view).
 */

export interface AudioSettingsView {
  element: HTMLElement;
  open(): void;
  close(): void;
  toggle(): void;
  refresh(): void;
  dispose(): void;
}

const SLIDERS: Array<{ kind: keyof AudioSettings; label: string }> = [
  { kind: 'master', label: 'Master' },
  { kind: 'music', label: 'Music' },
  { kind: 'sfx', label: 'SFX' },
];

export function createAudioSettingsView(audio: AudioEngine): AudioSettingsView {
  const root = document.createElement('div');
  root.className = 'audio-settings';

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'audio-toggle';
  toggle.textContent = 'Audio';
  toggle.setAttribute('aria-expanded', 'false');

  const panel = document.createElement('div');
  panel.className = 'audio-panel hidden';
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', 'Audio volume');

  const title = document.createElement('h3');
  title.textContent = 'Audio';
  panel.append(title);

  const rows: Array<{ kind: keyof AudioSettings; input: HTMLInputElement; output: HTMLSpanElement }> = [];
  for (const slider of SLIDERS) {
    const row = document.createElement('label');
    row.className = 'audio-row';
    const name = document.createElement('span');
    name.className = 'audio-label';
    name.textContent = slider.label;
    const input = document.createElement('input');
    input.type = 'range';
    input.min = '0';
    input.max = '100';
    input.step = '1';
    input.className = 'audio-slider';
    input.dataset.volume = slider.kind;
    const output = document.createElement('span');
    output.className = 'audio-value';
    input.addEventListener('input', () => {
      const settings = audio.setVolume(slider.kind, Number(input.value) / 100);
      output.textContent = `${Math.round(settings[slider.kind] * 100)}%`;
    });
    row.append(name, input, output);
    panel.append(row);
    rows.push({ kind: slider.kind, input, output });
  }

  const note = document.createElement('div');
  note.className = 'audio-note';
  note.textContent = 'Sound starts after your first click or key.';
  panel.append(note);

  const refresh = (): void => {
    const settings = audio.getSettings();
    for (const row of rows) {
      const value = Math.round(settings[row.kind] * 100);
      row.input.value = String(value);
      row.output.textContent = `${value}%`;
    }
    note.textContent = audio.unlocked
      ? 'Audio is on.'
      : 'Sound starts after your first click or key.';
  };

  const setOpen = (open: boolean): void => {
    panel.classList.toggle('hidden', !open);
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) refresh();
  };

  toggle.addEventListener('click', () => {
    setOpen(panel.classList.contains('hidden'));
  });

  root.append(toggle, panel);
  refresh();
  return {
    element: root,
    open: () => setOpen(true),
    close: () => setOpen(false),
    toggle: () => setOpen(panel.classList.contains('hidden')),
    refresh,
    dispose: () => root.remove(),
  };
}

export function mountAudioSettingsView(
  container: HTMLElement,
  audio: AudioEngine,
): AudioSettingsView {
  const view = createAudioSettingsView(audio);
  container.append(view.element);
  return view;
}
