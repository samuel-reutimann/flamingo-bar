
import { assert } from '../../../shared/core/assert';
import { PLATFORM_LIMITS } from '../../../shared/core/limits';
import { described, type Described } from '../../../shared/properties/i18n/messageRef';
import {
  BUNNY_TUS_ENDPOINT,
  MEDIA_ORDER_FILE,
  VIDEO_DEFAULT_FILE,
  VIDEO_UPLOAD_LIMITS,
  bunnyStreamFileURL,
  isVideoId,
  videoTitleOf,
  type MediaConnection,
  type MediaSecret,
  type VideoUploadTicket,
} from '../../../shared/properties/mediaHosting';
import { MEDIA_HTTP_LIMITS, MediaHostError, expectOk, readListing, readText, send, statusProblem, type MediaFetch, type MediaRequest } from './mediaHttp';
import type { MediaStore, StoredFile } from './mediaStore';
import { sha256Hex } from './sigV4';

export type BunnyStreamConnection = Extract<MediaConnection, { readonly kind: 'bunnyStream' }>;

export const BUNNY_STREAM_API = 'https://video.bunnycdn.com';

export const BUNNY_STREAM_LIMITS = {
  itemsPerPage: 1000,
} as const satisfies Record<string, number>;

const VIDEO_FILE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.mp4$/;

export function parseVideoGuid(input: unknown): string {
  if (typeof input !== 'string' || !isVideoId(input)) {
    throw new MediaHostError(described('cmsBackend.media.streamUnreadable'), 0);
  }
  return input;
}

export function bunnyStreamStore(connection: Pick<BunnyStreamConnection, 'libraryId' | 'publicBaseUrl'>, accessKey: string, fetcher: MediaFetch): MediaStore {
  assert(accessKey.length > 0, 'Bunny Stream needs its library API key');
  assert(/^[0-9]+$/.test(connection.libraryId), 'A library id is a number');
  const library = `${BUNNY_STREAM_API}/library/${connection.libraryId}/videos`;
  const request = libraryRequest(accessKey, fetcher);
  const unsupported = (): Promise<never> => Promise.reject(new MediaHostError(described('cmsBackend.media.streamUnsupported'), 0));
  const videos = async (): Promise<readonly StoredFile[]> => {
    const files: StoredFile[] = [];
    const seen = new Set<string>();
    for (let page = 1; page <= PLATFORM_LIMITS.arrayLengthMax; page++) {
      const response = await request('GET', `${library}?page=${page}&itemsPerPage=${BUNNY_STREAM_LIMITS.itemsPerPage}&orderBy=date`, {});
      await expectOk(response, describeFailure);
      const listed = parseVideoPage(JSON.parse(await readListing(response)));
      const fresh = listed.files.filter((file) => !seen.has(file.name));
      for (const file of fresh) {
        seen.add(file.name);
        files.push(file);
      }
      if (listed.files.length < BUNNY_STREAM_LIMITS.itemsPerPage || files.length >= listed.total || fresh.length === 0) {
        break;
      }
    }
    return files;
  };
  return {
    host: 'Bunny Stream',
    async list(folder) {
      if (folder !== '') {
        return { folders: [], files: [], truncated: false };
      }
      return { folders: [], files: await videos(), truncated: false };
    },
    keysUnder: () => unsupported(),
    read: () => Promise.resolve(undefined),
    async write(key, bytes) {
      assert(bytes.length <= MEDIA_HTTP_LIMITS.fileBytesMax, 'An upload is bounded');
      if (key === MEDIA_ORDER_FILE || key.includes('/') || VIDEO_FILE.test(key)) {
        return unsupported();
      }
      const guid = await createVideo(request, library, videoTitleOf(key));
      const response = await request('PUT', `${library}/${guid}`, { 'content-type': 'application/octet-stream' }, bytes);
      await expectOk(response, describeFailure);
      await response.body?.cancel();
    },
    copy: () => unsupported(),
    async remove(key) {
      const guid = guidOfKey(key);
      const response = await request('DELETE', `${library}/${guid}`, {});
      if (response.status !== 404) {
        await expectOk(response, describeFailure);
      }
      await response.body?.cancel();
    },
    createFolder: () => unsupported(),
    removeFolder: () => unsupported(),
    publicURL: (key) => bunnyStreamFileURL(connection.publicBaseUrl, guidOfKey(key), VIDEO_DEFAULT_FILE),
  };
}

type StreamRequest = (method: MediaRequest['method'], url: string, extra: Readonly<Record<string, string>>, body?: Uint8Array) => Promise<Response>;

function libraryRequest(accessKey: string, fetcher: MediaFetch): StreamRequest {
  return (method, url, extra, body) =>
    send(fetcher, {
      method,
      url,
      headers: { AccessKey: accessKey, accept: 'application/json', ...extra },
      body,
      timeoutMs: body === undefined ? MEDIA_HTTP_LIMITS.requestTimeoutMs : MEDIA_HTTP_LIMITS.transferTimeoutMs,
    });
}

async function createVideo(request: StreamRequest, library: string, title: string): Promise<string> {
  assert(title.length > 0, 'A video has a title');
  const body = new TextEncoder().encode(JSON.stringify({ title }));
  const response = await request('POST', library, { 'content-type': 'application/json' }, body);
  await expectOk(response, describeFailure);
  const made: unknown = JSON.parse(await readText(response));
  return parseVideoGuid(typeof made === 'object' && made !== null ? Reflect.get(made, 'guid') : undefined);
}

export async function videoUploadTicket(
  connection: Pick<BunnyStreamConnection, 'libraryId' | 'publicBaseUrl'>,
  accessKey: string,
  options: { readonly fetch: MediaFetch; readonly now: () => Date; readonly title: string },
): Promise<VideoUploadTicket> {
  assert(accessKey.length > 0, 'An upload is signed with the library API key');
  const library = `${BUNNY_STREAM_API}/library/${connection.libraryId}/videos`;
  const videoId = await createVideo(libraryRequest(accessKey, options.fetch), library, options.title);
  const expires = Math.floor(options.now().getTime() / 1000) + VIDEO_UPLOAD_LIMITS.ticketSeconds;
  return {
    endpoint: BUNNY_TUS_ENDPOINT,
    libraryId: connection.libraryId,
    videoId,
    expires,
    signature: tusSignature({ libraryId: connection.libraryId, accessKey, expires, videoId }),
    publicBaseUrl: connection.publicBaseUrl,
  };
}

export function tusSignature(parts: { readonly libraryId: string; readonly accessKey: string; readonly expires: number; readonly videoId: string }): string {
  const signature = sha256Hex(`${parts.libraryId}${parts.accessKey}${parts.expires}${parts.videoId}`);
  assert(signature.length === VIDEO_UPLOAD_LIMITS.signatureChars, 'A signature is one SHA-256');
  return signature;
}

export function videoUploadTicketFor(
  connection: MediaConnection,
  secret: MediaSecret,
  options: { readonly fetch: MediaFetch; readonly now: () => Date; readonly title: string },
): Promise<VideoUploadTicket> {
  if (connection.kind !== 'bunnyStream' || secret.kind !== 'accessKey') {
    throw new MediaHostError(described('cmsBackend.media.notVideoLibrary', { label: connection.label }), 0);
  }
  return videoUploadTicket(connection, secret.accessKey, options);
}

function guidOfKey(key: string): string {
  const guid = VIDEO_FILE.exec(key)?.[1];
  if (guid === undefined) {
    throw new MediaHostError(described('cmsBackend.media.fileGone'), 404);
  }
  return guid;
}

export function parseVideoPage(input: unknown): { readonly files: readonly StoredFile[]; readonly total: number } {
  const items: unknown = typeof input === 'object' && input !== null ? Reflect.get(input, 'items') : undefined;
  const total: unknown = typeof input === 'object' && input !== null ? Reflect.get(input, 'totalItems') : undefined;
  if (!Array.isArray(items) || typeof total !== 'number' || !Number.isSafeInteger(total) || total < 0) {
    throw new MediaHostError(described('cmsBackend.media.streamUnreadable'), 0);
  }
  const videos: readonly unknown[] = items;
  return { files: videos.map(parseVideo), total };
}

function parseVideo(input: unknown): StoredFile {
  if (typeof input !== 'object' || input === null) {
    throw new MediaHostError(described('cmsBackend.media.streamUnreadable'), 0);
  }
  const guid = parseVideoGuid(Reflect.get(input, 'guid'));
  const size: unknown = Reflect.get(input, 'storageSize');
  const uploaded: unknown = Reflect.get(input, 'dateUploaded');
  return {
    name: `${guid}.mp4`,
    sizeBytes: typeof size === 'number' && Number.isSafeInteger(size) && size >= 0 ? size : undefined,
    modified: typeof uploaded === 'string' ? bunnyTime(uploaded) : undefined,
  };
}

function bunnyTime(value: string): string | undefined {
  const zoned = /(Z|[+-]\d{2}:\d{2})$/.test(value) ? value : `${value}Z`;
  const time = Date.parse(zoned);
  return Number.isNaN(time) ? undefined : new Date(time).toISOString();
}

function describeFailure(status: number, body: string): Described {
  let detail = '';
  try {
    const parsed: unknown = JSON.parse(body);
    const message: unknown = typeof parsed === 'object' && parsed !== null ? Reflect.get(parsed, 'Message') : undefined;
    detail = typeof message === 'string' ? ` Bunny said: ${message}` : '';
  } catch {
  }
  return statusProblem(status, detail);
}
