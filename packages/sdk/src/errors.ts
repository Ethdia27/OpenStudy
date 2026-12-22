export interface ApiErrorDetail {
  /** Dotted path of the invalid field, or the column name for imports. */
  path: string;
  message: string;
  /** Row of the imported file, for import errors. */
  row?: number;
}

/** The API answered with an error. */
export class OpenStudyApiError extends Error {
  override readonly name = 'OpenStudyApiError';
  constructor(
    readonly status: number,
    /** Stable reason, such as `not_found` or `duplicate_assessment`. */
    readonly code: string,
    message: string,
    readonly details: readonly ApiErrorDetail[],
    /** Quote this when reporting a problem to whoever runs the API. */
    readonly requestId: string | null,
    /** For status 429, how long to wait before trying again. */
    readonly retryAfterSeconds: number | null,
  ) {
    super(message);
  }
}

/** No usable answer arrived: the network failed, or the request timed out. */
export class OpenStudyConnectionError extends Error {
  override readonly name = 'OpenStudyConnectionError';
}
