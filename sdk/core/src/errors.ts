/**
 * Every failure the SDK reports. `status` is the HTTP status (0 when the server could not be
 * reached); `code` is the server's machine-readable code, or one of the SDK's own:
 *   network · timeout · aborted · signed_out · bad_response · incomplete_stream
 */
export class DocVoiceError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "DocVoiceError";
    this.status = status;
    this.code = code;
  }

  /** The user has to sign in again (no tokens, or the refresh token was rejected). */
  get isSignedOut(): boolean {
    return this.code === "signed_out" || this.code === "refresh_invalid";
  }

  /** The device is offline or the server is down: worth retrying later. */
  get isNetwork(): boolean {
    return this.status === 0 && (this.code === "network" || this.code === "timeout");
  }

  get isAborted(): boolean {
    return this.code === "aborted";
  }
}

/** Turn an error response body ({ error, code }) into a DocVoiceError. */
export function errorFromBody(status: number, text: string): DocVoiceError {
  try {
    const body = JSON.parse(text);
    if (body && typeof body.error === "string") return new DocVoiceError(body.error, status, body.code);
  } catch {
    /* not JSON */
  }
  return new DocVoiceError(text.trim().slice(0, 200) || `Request failed (${status})`, status);
}
