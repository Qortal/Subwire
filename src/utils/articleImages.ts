import type { ArticleImage } from './articleQdn';

/**
 * Article images as object URLs.
 *
 * Article JSON keeps each inline image as base64 in `images[i].src`, and the
 * Markdown points at it with `subwire-image://<i>`. Putting the images back
 * as data URLs makes the Markdown and the HTML megabytes long, so marked,
 * the sanitizer and the browser's HTML parser all walk through every byte.
 * Here each image becomes a Blob once and the Markdown gets a short blob:
 * URL instead. The image size is read from the file header, so the page can
 * reserve the space before the image loads.
 */

export interface ImageSize {
  width: number;
  height: number;
}

const DEFAULT_MIME_TYPE = 'image/webp';
const IMAGE_REF = /subwire-image:\/\/(\d+)/g;

// Sizes of the images behind the object URLs this module created.
const imageSizes = new Map<string, ImageSize>();

function readUint24LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
}

function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + length));
}

/** Reads the width and height from a WebP or PNG header. */
export function readImageSize(bytes: Uint8Array): ImageSize | undefined {
  let width = 0;
  let height = 0;

  if (
    bytes.length >= 30 &&
    readAscii(bytes, 0, 4) === 'RIFF' &&
    readAscii(bytes, 8, 4) === 'WEBP'
  ) {
    const chunk = readAscii(bytes, 12, 4);
    if (chunk === 'VP8X') {
      width = readUint24LE(bytes, 24) + 1;
      height = readUint24LE(bytes, 27) + 1;
    } else if (
      chunk === 'VP8 ' &&
      bytes[23] === 0x9d &&
      bytes[24] === 0x01 &&
      bytes[25] === 0x2a
    ) {
      width = (bytes[26] | (bytes[27] << 8)) & 0x3fff;
      height = (bytes[28] | (bytes[29] << 8)) & 0x3fff;
    } else if (chunk === 'VP8L' && bytes[20] === 0x2f) {
      const bits =
        (bytes[21] |
          (bytes[22] << 8) |
          (bytes[23] << 16) |
          (bytes[24] << 24)) >>>
        0;
      width = (bits & 0x3fff) + 1;
      height = ((bits >>> 14) & 0x3fff) + 1;
    }
  } else if (
    bytes.length >= 24 &&
    bytes[0] === 0x89 &&
    readAscii(bytes, 1, 3) === 'PNG' &&
    readAscii(bytes, 12, 4) === 'IHDR'
  ) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    width = view.getUint32(16);
    height = view.getUint32(20);
  }

  return width > 0 && height > 0 ? { width, height } : undefined;
}

function toDataUrl(src: string): string {
  return src.startsWith('data:')
    ? src
    : `data:${DEFAULT_MIME_TYPE};base64,${src}`;
}

/**
 * Turns one stored image into an object URL. Anything that can't be
 * decoded falls back to the data URL the app used before.
 */
function createImageUrl(image: ArticleImage): string {
  const src = typeof image?.src === 'string' ? image.src : '';
  if (!src) return '';

  let mimeType = DEFAULT_MIME_TYPE;
  let base64 = src;
  if (src.startsWith('data:')) {
    const match = /^data:([^;,]*)(;[^,]*)?,/.exec(src);
    if (!match || !match[2]?.includes(';base64')) return src;
    mimeType = match[1] || DEFAULT_MIME_TYPE;
    base64 = src.slice(match[0].length);
  }

  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const url = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
    const size = readImageSize(bytes);
    if (size) imageSizes.set(url, size);
    return url;
  } catch {
    return toDataUrl(src);
  }
}

/** Creates one URL per image, in the order of `images`. */
export function createArticleImageUrls(images: ArticleImage[]): string[] {
  return images.map(createImageUrl);
}

/** Frees the object URLs made by createArticleImageUrls. */
export function revokeArticleImageUrls(urls: string[]): void {
  for (const url of urls) {
    if (url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
      imageSizes.delete(url);
    }
  }
}

/** The size of an image behind an object URL made here, if it is known. */
export function getArticleImageSize(url: string): ImageSize | undefined {
  return imageSizes.get(url);
}

/**
 * Replaces every `subwire-image://<i>` in the Markdown with the URL of image
 * i. References to images that don't exist are left as they are.
 */
export function replaceArticleImageRefs(
  content: string,
  urls: string[]
): string {
  if (urls.length === 0) return content;
  return content.replace(IMAGE_REF, (ref, index: string) => {
    return urls[Number(index)] || ref;
  });
}

/**
 * Lets the browser load article images when they come near the screen and
 * decode them off the main thread. Where the size is known, width and height
 * let the page keep the space for the image while it loads.
 */
export function setArticleImageAttributes(img: Element): void {
  img.setAttribute('loading', 'lazy');
  img.setAttribute('decoding', 'async');
  const size = getArticleImageSize(img.getAttribute('src') || '');
  if (size && !img.hasAttribute('width') && !img.hasAttribute('height')) {
    img.setAttribute('width', String(size.width));
    img.setAttribute('height', String(size.height));
  }
}
