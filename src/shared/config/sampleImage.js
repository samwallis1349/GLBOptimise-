/**
 * Shared initial sample image for all 2D tools — mirrors SampleModel.js for 3D tools.
 * Uses our Front 0° custom Vault graphic (Greenfolk Coin, 1223×1175 transparent WebP)
 * so every 2D tool opens immediately alive and ready to try before the visitor uploads
 * their own artwork.
 */
export const SAMPLE_2D_IMAGE_URL = '/vault/garden-coin.webp';
export const SAMPLE_2D_IMAGE_NAME = 'greenfolk-coin.webp';
export const SAMPLE_2D_IMAGE_LABEL = 'Greenfolk Coin';
export const SAMPLE_2D_IMAGE_MIME = 'image/webp';

/**
 * Fetch the shared 0° sample image as a File object suitable for native 2D tool loaders.
 * Returns null if the user has requested data-saver mode or if the fetch fails.
 */
export async function fetchSample2DImageFile() {
  if (typeof navigator !== 'undefined' && navigator.connection?.saveData) return null;
  const response = await fetch(SAMPLE_2D_IMAGE_URL);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const blob = await response.blob();
  return new File([blob], SAMPLE_2D_IMAGE_NAME, { type: blob.type || SAMPLE_2D_IMAGE_MIME });
}
