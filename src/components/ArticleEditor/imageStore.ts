// Images inserted into an article before it is published. Each one gets its
// own id (two pasted "image.png" files no longer collide) and is referenced
// in the Markdown as subwire-draft-image://<id> until publish turns it into
// subwire-image://N.
import {
  compressImage,
  fileToBase64,
  DRAFT_IMAGE_PREFIX,
} from '../../utils/articleQdn';

export { DRAFT_IMAGE_PREFIX };

export interface StoredImage {
  blob: Blob;
  name: string;
  mimeType: string;
  compressed: boolean;
  url: string;
}

export interface DraftImageRecord {
  data: string; // base64, no data: prefix
  mimeType: string;
  name: string;
}

export interface ImageStore {
  add(file: File): Promise<{ ref: string; url: string; name: string }>;
  resolve(ref: string): string | null;
  has(ref: string): boolean;
  get(ref: string): StoredImage | undefined;
  toDraftRecord(markdown?: string): Promise<Record<string, DraftImageRecord>>;
  loadDraftRecord(record: Record<string, DraftImageRecord>): void;
  ids(): string[];
  totalBytes(): number;
  revokeAll(): void;
}

const idFromRef = (ref: string) =>
  ref.startsWith(DRAFT_IMAGE_PREFIX)
    ? ref.slice(DRAFT_IMAGE_PREFIX.length)
    : '';

const newId = () =>
  (typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID().replace(/-/g, '')
    : Math.random().toString(36).slice(2) + Date.now().toString(36)
  ).slice(0, 12);

function base64ToBlob(data: string, mimeType: string): Blob {
  const bytes = atob(data);
  const buf = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) buf[i] = bytes.charCodeAt(i);
  return new Blob([buf], { type: mimeType });
}

export function createImageStore(): ImageStore {
  const images = new Map<string, StoredImage>();
  const byUrl = new Map<string, string>(); // object URL -> id
  const base64Cache = new Map<string, string>();

  const put = (id: string, image: StoredImage) => {
    images.set(id, image);
    byUrl.set(image.url, id);
  };

  return {
    async add(file) {
      // Compressed once, with the same settings publishing has always used.
      const blob = await compressImage(file, 0.75, 1920);
      const id = newId();
      const url = URL.createObjectURL(blob);
      const mimeType = blob.type || file.type || 'image/webp';
      put(id, {
        blob,
        name: file.name || 'image',
        mimeType,
        compressed: true,
        url,
      });
      return { ref: DRAFT_IMAGE_PREFIX + id, url, name: file.name || 'image' };
    },
    resolve(ref) {
      return images.get(idFromRef(ref))?.url ?? null;
    },
    has(ref) {
      return images.has(idFromRef(ref));
    },
    get(ref) {
      // Accepts a draft ref, or an object URL (old drafts and pastes).
      const id = idFromRef(ref) || byUrl.get(ref) || '';
      return images.get(id);
    },
    async toDraftRecord(markdown) {
      const out: Record<string, DraftImageRecord> = {};
      for (const [id, image] of images) {
        if (
          markdown !== undefined &&
          !markdown.includes(DRAFT_IMAGE_PREFIX + id)
        )
          continue;
        let data = base64Cache.get(id);
        if (data === undefined) {
          data = await fileToBase64(image.blob);
          base64Cache.set(id, data);
        }
        out[id] = { data, mimeType: image.mimeType, name: image.name };
      }
      return out;
    },
    loadDraftRecord(record) {
      for (const [id, rec] of Object.entries(record || {})) {
        if (images.has(id) || !rec?.data) continue;
        const mimeType = rec.mimeType || 'image/webp';
        const blob = base64ToBlob(rec.data, mimeType);
        base64Cache.set(id, rec.data);
        put(id, {
          blob,
          name: rec.name || 'image',
          mimeType,
          compressed: mimeType === 'image/webp',
          url: URL.createObjectURL(blob),
        });
      }
    },
    ids() {
      return Array.from(images.keys());
    },
    totalBytes() {
      let total = 0;
      images.forEach((image) => (total += image.blob.size));
      return total;
    },
    revokeAll() {
      // Only the object URLs go: the last draft save on leaving the page runs
      // after this and still needs the images themselves.
      images.forEach((image) => URL.revokeObjectURL(image.url));
    },
  };
}
