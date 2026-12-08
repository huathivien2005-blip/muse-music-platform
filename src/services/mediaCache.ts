import { collection, doc, getDoc, getDocs, orderBy, query } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';

const resolvedUrlCache = new Map<string, string>();
const inFlightResolutions = new Map<string, Promise<string>>();

export function isMuseMediaUrl(url: string | undefined | null): boolean {
  return typeof url === 'string' && url.startsWith('muse-media://');
}

export function extractMuseMediaId(url: string): string {
  return url.replace('muse-media://', '').trim();
}

export function setResolvedMediaCache(mediaUrl: string, resolvedUrl: string): void {
  resolvedUrlCache.set(mediaUrl, resolvedUrl);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

export async function resolveMuseMediaUrl(url: string): Promise<string> {
  if (!isMuseMediaUrl(url)) return url;

  const cached = resolvedUrlCache.get(url);
  if (cached) return cached;

  const pending = inFlightResolutions.get(url);
  if (pending) return pending;

  const mediaId = extractMuseMediaId(url);
  const task = (async () => {
    const docPath = `mediaFiles/${mediaId}`;
    try {
      const metaSnap = await getDoc(doc(db, 'mediaFiles', mediaId));
      if (!metaSnap.exists()) {
        return '';
      }
      const meta = metaSnap.data() as {
        mediaType?: string;
        mimeType?: string;
        dataUrl?: string;
        totalChunks?: number;
      };

      if (meta.dataUrl && typeof meta.dataUrl === 'string') {
        resolvedUrlCache.set(url, meta.dataUrl);
        return meta.dataUrl;
      }

      const chunksPath = `mediaFiles/${mediaId}/chunks`;
      let chunksSnap;
      try {
        chunksSnap = await getDocs(
          query(collection(db, 'mediaFiles', mediaId, 'chunks'), orderBy('index', 'asc'))
        );
      } catch (chunkErr) {
        handleFirestoreError(chunkErr, OperationType.LIST, chunksPath);
      }

      const byteParts: Uint8Array[] = [];
      chunksSnap.forEach((chunkDoc) => {
        const data = chunkDoc.data() as { data?: string };
        if (typeof data.data === 'string') {
          byteParts.push(base64ToUint8Array(data.data));
        }
      });

      if (byteParts.length === 0) return '';
      const blob = new Blob(byteParts as BlobPart[], { type: meta.mimeType || 'audio/mpeg' });
      const objectUrl = URL.createObjectURL(blob);
      resolvedUrlCache.set(url, objectUrl);
      return objectUrl;
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('{"error":')) {
        throw err;
      }
      handleFirestoreError(err, OperationType.GET, docPath);
    } finally {
      inFlightResolutions.delete(url);
    }
  })();

  inFlightResolutions.set(url, task);
  return task;
}
