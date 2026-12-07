/** Makes smaller, modern copies of images and records their size so pages do not jump. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { ImageInfo } from '@mdxnew/renderer';
import sharp from 'sharp';
import type { Asset } from './assets.ts';
import { sha256 } from './project.ts';

const WIDTHS = [704, 1408];
/** Small images are not worth re-encoding. */
const WORTHWHILE_BYTES = 30 * 1024;
const FORMATS = [
  { format: 'avif', type: 'image/avif', options: { quality: 55, effort: 2 } },
  { format: 'webp', type: 'image/webp', options: { quality: 80 } },
] as const;

export interface OptimizedImage {
  info: ImageInfo;
  copies: Omit<Asset, 'access'>[];
}

export async function optimizeImage(
  asset: Asset,
  cacheDir: string,
  url: (route: string) => string,
): Promise<OptimizedImage | null> {
  if (!/^image\/(png|jpeg|webp|avif|gif)$/.test(asset.type)) return null;
  let width: number;
  let height: number;
  try {
    const metadata = await sharp(asset.content).metadata();
    // Photos can be stored sideways with a note to turn them.
    const turned = (metadata.orientation ?? 1) >= 5;
    width = (turned ? metadata.height : metadata.width) ?? 0;
    height = (turned ? metadata.width : metadata.height) ?? 0;
  } catch {
    return null; // not really an image; serve it untouched
  }
  const result: OptimizedImage = { info: { width, height, sources: [] }, copies: [] };
  if (!width || asset.content.length < WORTHWHILE_BYTES || asset.type === 'image/gif') return result;

  const folder = path.join(cacheDir, 'images');
  mkdirSync(folder, { recursive: true });
  const sizes = [...WIDTHS.filter((w) => w < width), Math.min(width, 2112)];
  const stem = asset.route.slice(0, asset.route.lastIndexOf('.'));

  for (const { format, type, options } of FORMATS) {
    const entries: string[] = [];
    for (const size of sizes) {
      const cached = path.join(folder, `${asset.hash}-${size}.${format}`);
      let content: Buffer;
      if (existsSync(cached)) content = readFileSync(cached);
      else {
        content = await sharp(asset.content).rotate().resize({ width: size })[format](options).toBuffer();
        writeFileSync(cached, content);
      }
      const route = `${stem}-${size}.${format}`;
      result.copies.push({ route, content, type, hash: sha256(content) });
      entries.push(`${url(route)} ${size}w`);
    }
    result.info.sources.push({ type, srcset: entries.join(', ') });
  }
  return result;
}
