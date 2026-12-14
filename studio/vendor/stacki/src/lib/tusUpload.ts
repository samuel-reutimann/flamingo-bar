
import { assert } from '../../shared/core/assert';

export const TUS_LIMITS = {
  chunkBytes: 32 * 1024 * 1024,
  retriesMax: 4,
  retryDelaysMs: [1000, 3000, 10_000, 30_000],
} as const;

export interface TusRequest {
  readonly method: 'POST' | 'PATCH' | 'HEAD';
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: Blob | undefined;
}

export interface TusResponse {
  readonly status: number;
  header(name: string): string | undefined;
}

export type TusTransport = (request: TusRequest, options: { readonly signal: AbortSignal; readonly onSent: (bytes: number) => void }) => Promise<TusResponse>;

export interface TusUpload {
  readonly endpoint: string;
  readonly file: Blob;
  readonly headers: Readonly<Record<string, string>>;
  readonly metadata: Readonly<Record<string, string>>;
  readonly signal: AbortSignal;
  readonly onProgress: (sentBytes: number, totalBytes: number) => void;
  readonly transport?: TusTransport;
  readonly wait?: (ms: number, signal: AbortSignal) => Promise<void>;
  readonly chunkBytes?: number;
}

export class TusError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function tusUpload(upload: TusUpload): Promise<void> {
  const transport = upload.transport ?? xhrTransport;
  const wait = upload.wait ?? pause;
  const chunkBytes = upload.chunkBytes ?? TUS_LIMITS.chunkBytes;
  const total = upload.file.size;
  assert(chunkBytes > 0, 'A piece has bytes');
  const base = { ...upload.headers, 'Tus-Resumable': '1.0.0' };
  const send = async (request: TusRequest, onSent: (bytes: number) => void = () => undefined) => {
    upload.signal.throwIfAborted();
    return transport(request, { signal: upload.signal, onSent });
  };
  const backOff = async (error: unknown, failures: number) => {
    if (upload.signal.aborted || failures >= TUS_LIMITS.retriesMax || !retryable(error)) {
      throw error;
    }
    await wait(TUS_LIMITS.retryDelaysMs[failures] ?? TUS_LIMITS.retryDelaysMs[0], upload.signal);
    upload.signal.throwIfAborted();
  };
  const create = async (): Promise<string> => {
    const headers = { ...base, 'Upload-Length': String(total), 'Upload-Metadata': encodeMetadata(upload.metadata) };
    for (let failures = 0; failures <= TUS_LIMITS.retriesMax; failures++) {
      try {
        const created = await send({ method: 'POST', url: upload.endpoint, headers });
        expectStatus(created, [201], 'create');
        const location = created.header('Location');
        if (location === undefined || location === '') {
          throw new TusError('The upload server did not say where to send the file.', created.status);
        }
        return new URL(location, upload.endpoint).toString();
      } catch (error: unknown) {
        await backOff(error, failures);
      }
    }
    throw new TusError('The upload failed after every retry.', 0);
  };
  const address = await create();
  const held = async (): Promise<number | undefined> => {
    try {
      const head = await send({ method: 'HEAD', url: address, headers: base });
      expectStatus(head, [200, 204], 'resume');
      return serverOffset(head, total);
    } catch (error: unknown) {
      if (upload.signal.aborted || !retryable(error)) {
        throw error;
      }
      return undefined;
    }
  };
  let offset = 0;
  let failures = 0;
  upload.onProgress(0, total);
  while (offset < total) {
    const start = offset;
    try {
      const headers = { ...base, 'Upload-Offset': String(start), 'Content-Type': 'application/offset+octet-stream' };
      const body = upload.file.slice(start, Math.min(total, start + chunkBytes));
      const sent = await send({ method: 'PATCH', url: address, headers, body }, (bytes) => upload.onProgress(Math.min(total, start + bytes), total));
      expectStatus(sent, [204], 'send');
      offset = serverOffset(sent, total);
      if (offset <= start) {
        throw new TusError('The upload server took none of the file.', 0);
      }
      failures = 0;
    } catch (error: unknown) {
      await backOff(error, failures);
      offset = (await held()) ?? start;
      failures = offset > start ? 0 : failures + 1;
    }
    upload.onProgress(offset, total);
  }
  assert(offset === total, 'An upload ends with every byte sent');
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
  });
}

function retryable(error: unknown): boolean {
  if (error instanceof TusError) {
    return error.status === 0 || error.status === 409 || error.status === 423 || error.status === 429 || error.status >= 500;
  }
  return true;
}

function expectStatus(response: TusResponse, wanted: readonly number[], step: 'create' | 'send' | 'resume'): void {
  if (!wanted.includes(response.status)) {
    throw new TusError(`The upload server refused to ${step} the upload (${response.status}).`, response.status);
  }
}

function serverOffset(response: TusResponse, total: number): number {
  const value = Number(response.header('Upload-Offset') ?? Number.NaN);
  if (!Number.isSafeInteger(value) || value < 0 || value > total) {
    throw new TusError('The upload server did not say how much of the file it has.', response.status);
  }
  return value;
}

export function encodeMetadata(metadata: Readonly<Record<string, string>>): string {
  const encoded = Object.entries(metadata)
    .map(([key, value]) => {
      assert(/^[a-zA-Z0-9]+$/.test(key), 'A metadata key is plain');
      const bytes = new TextEncoder().encode(value);
      let binary = '';
      for (const byte of bytes) {
        binary += String.fromCharCode(byte);
      }
      return `${key} ${btoa(binary)}`;
    })
    .join(',');
  return encoded;
}

export const xhrTransport: TusTransport = (request, options) =>
  new Promise<TusResponse>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(request.method, request.url);
    for (const [name, value] of Object.entries(request.headers)) {
      xhr.setRequestHeader(name, value);
    }
    const abort = () => xhr.abort();
    options.signal.addEventListener('abort', abort, { once: true });
    xhr.upload.onprogress = (event) => options.onSent(event.loaded);
    xhr.onload = () => {
      options.signal.removeEventListener('abort', abort);
      resolve({ status: xhr.status, header: (name) => xhr.getResponseHeader(name) ?? undefined });
    };
    xhr.onerror = () => {
      options.signal.removeEventListener('abort', abort);
      reject(new TusError('The connection to the upload server failed.', 0));
    };
    xhr.onabort = () => {
      options.signal.removeEventListener('abort', abort);
      reject(new DOMException('The upload was cancelled.', 'AbortError'));
    };
    if (request.body === undefined) {
      xhr.send();
    } else {
      xhr.send(request.body);
    }
  });
