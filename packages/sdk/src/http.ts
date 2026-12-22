import type { ApiErrorDetail } from './errors.js';
import { OpenStudyApiError, OpenStudyConnectionError } from './errors.js';

export interface ClientOptions {
  /** Address of the API, without `/v1`. */
  baseUrl: string;
  /**
   * An OpenStudy API key. Keys open every student in an account, so keep them on a
   * server and never ship one to a browser or a mobile app.
   */
  apiKey: string;
  /** Defaults to 30 seconds. */
  timeoutMs?: number;
  /** Replaces the global `fetch`. */
  fetch?: typeof globalThis.fetch;
}

export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export type Query = Record<string, string | number | undefined>;

/** A loop rather than /\/+$/, which takes quadratic time on long runs of slashes. */
function withoutTrailingSlashes(url: string): string {
  let end = url.length;
  while (url[end - 1] === '/') end -= 1;
  return url.slice(0, end);
}

export class HttpClient {
  readonly #options: ClientOptions;
  readonly #baseUrl: string;

  constructor(options: ClientOptions) {
    if (!options.apiKey) throw new TypeError('OpenStudyClient needs an apiKey.');
    if (!/^https?:\/\//.test(options.baseUrl)) {
      throw new TypeError('OpenStudyClient needs a baseUrl starting with http:// or https://.');
    }
    this.#options = options;
    this.#baseUrl = withoutTrailingSlashes(options.baseUrl);
  }

  /** Sends a request and returns the whole response body. */
  async send<T>(
    method: Method,
    path: string,
    { query = {}, body }: { query?: Query; body?: unknown } = {},
  ): Promise<T> {
    const url = new URL(`${this.#baseUrl}/v1${path}`);
    for (const [name, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(name, String(value));
    }
    const { apiKey, timeoutMs = 30_000, fetch = globalThis.fetch } = this.#options;

    let response: Response;
    let text: string;
    try {
      response = await fetch(url, {
        method,
        headers: {
          accept: 'application/json',
          authorization: `Bearer ${apiKey}`,
          ...(body !== undefined && { 'content-type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
        // A redirect could carry the API key to another address.
        redirect: 'error',
      });
      text = await response.text();
    } catch (cause) {
      const timedOut = (cause as Error | undefined)?.name === 'TimeoutError';
      throw new OpenStudyConnectionError(
        timedOut
          ? `The OpenStudy API did not answer within ${timeoutMs} ms.`
          : 'The OpenStudy API could not be reached.',
        { cause },
      );
    }

    const content = parseJson(text);
    if (!response.ok) throw toApiError(response, content);
    if (text !== '' && content === undefined) {
      throw new OpenStudyConnectionError(
        'The answer was not JSON. Check that baseUrl points to an OpenStudy API.',
      );
    }
    return content as T;
  }

  /** Sends a request and returns `data` from the response. */
  async data<T>(
    method: Method,
    path: string,
    options?: { query?: Query; body?: unknown },
  ): Promise<T> {
    return (await this.send<{ data: T }>(method, path, options)).data;
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function toApiError(response: Response, content: unknown): OpenStudyApiError {
  const error = (
    content as
      | { error?: { code: string; message: string; details?: ApiErrorDetail[]; requestId: string } }
      | undefined
  )?.error;
  const retryAfter = Number(response.headers.get('retry-after') ?? Number.NaN);
  return new OpenStudyApiError(
    response.status,
    error?.code ?? 'unknown',
    error?.message ?? `The API answered with status ${response.status}.`,
    error?.details ?? [],
    error?.requestId ?? null,
    Number.isFinite(retryAfter) ? retryAfter : null,
  );
}
