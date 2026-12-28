import type { CharacterId } from '../simulation/types';
import { assetUrl, PORTRAIT_ASSETS, portraitAssetFor } from '../presentation/assets';

/**
 * Dialogue-panel character portraits (Nine, Marrow, Vess). The portrait image
 * is a rendered PNG; if it fails to load the element collapses to a text-only
 * initial badge so a dialogue panel never breaks on a missing portrait.
 */

export interface PortraitElementOptions {
  /** Accessible label; defaults to "<Name> portrait". */
  alt?: string;
}

export function portraitPath(id: CharacterId): string | null {
  const asset = portraitAssetFor(id);
  return asset ? assetUrl(asset.path) : null;
}

export function characterName(id: CharacterId): string {
  return portraitAssetFor(id)?.name ?? id;
}

export function portraitCharacterIds(): CharacterId[] {
  return PORTRAIT_ASSETS.map((portrait) => portrait.id);
}

export function createPortraitElement(
  id: CharacterId,
  options: PortraitElementOptions = {},
): HTMLElement {
  const asset = portraitAssetFor(id);
  const name = asset?.name ?? id;
  const frame = document.createElement('div');
  frame.className = 'portrait-frame';
  frame.dataset.character = id;

  const fallback = document.createElement('span');
  fallback.className = 'portrait-fallback hidden';
  fallback.textContent = name.slice(0, 1).toUpperCase();
  fallback.setAttribute('aria-hidden', 'true');

  const url = asset ? assetUrl(asset.path) : null;
  if (!url) {
    frame.classList.add('portrait-missing');
    fallback.classList.remove('hidden');
    frame.append(fallback);
    return frame;
  }

  const image = document.createElement('img');
  image.className = 'portrait-image';
  image.src = url;
  image.alt = options.alt ?? `${name} portrait`;
  image.decoding = 'async';
  image.draggable = false;
  image.addEventListener('error', () => {
    frame.classList.add('portrait-missing');
    image.classList.add('hidden');
    fallback.classList.remove('hidden');
  });
  frame.append(fallback, image);
  return frame;
}
