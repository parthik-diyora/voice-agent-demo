// Reading a streamed (newline-delimited JSON) response.
//
// React Native's built-in fetch cannot read a response while it is arriving, but its
// XMLHttpRequest can: with an onprogress handler set, responseText grows as data comes in.
// So XHR is the default wherever it exists. A fetch with readable response bodies (expo/fetch,
// browsers, Node) can be used instead by passing it in the client config.
import { DocVoiceError, errorFromBody } from "./errors.js";

export type FetchLike = (input: string, init?: any) => Promise<any>;
export type StreamTransport = "auto" | "xhr" | "fetch";

/** Splits text arriving in pieces into complete lines. */
export class LineBuffer {
  private rest = "";
  push(chunk: string): string[] {
    this.rest += chunk;
    const lines = this.rest.split("\n");
    this.rest = lines.pop() ?? "";
    return lines.filter((l) => l.trim());
  }
  /** The last line, if the response did not end with a newline. */
  flush(): string[] {
    const last = this.rest;
    this.rest = "";
    return last.trim() ? [last] : [];
  }
}

export interface StreamRequest {
  url: string;
  method?: string;
  headers: Record<string, string>;
  body?: string;
  signal?: AbortSignal;
  /** Called with each complete line of the response body. */
  onLine: (line: string) => void;
}

export interface StreamOptions {
  transport: StreamTransport;
  fetch?: FetchLike;
  /** Fail if nothing at all arrives for this long. */
  idleTimeoutMs: number;
}

/**
 * Sends the request and calls onLine for each line as it arrives. Resolves when the response is
 * complete; rejects with a DocVoiceError for an HTTP error status, a network failure or an abort.
 */
export function streamLines(req: StreamRequest, opts: StreamOptions): Promise<void> {
  const useXhr =
    opts.transport === "xhr" || (opts.transport === "auto" && !opts.fetch && typeof XMLHttpRequest !== "undefined");
  return useXhr ? viaXhr(req, opts) : viaFetch(req, opts);
}

const aborted = () => new DocVoiceError("Request was cancelled", 0, "aborted");

function viaXhr(req: StreamRequest, opts: StreamOptions): Promise<void> {
  return new Promise((resolve, reject) => {
    if (req.signal?.aborted) return reject(aborted());
    const xhr = new XMLHttpRequest();
    const lines = new LineBuffer();
    let seen = 0;
    let settled = false;
    let idle: ReturnType<typeof setTimeout> | undefined;

    const finish = (err?: DocVoiceError) => {
      if (settled) return;
      settled = true;
      if (idle) clearTimeout(idle);
      req.signal?.removeEventListener("abort", onAbort);
      if (err) reject(err);
      else resolve();
    };
    const armIdle = () => {
      if (idle) clearTimeout(idle);
      idle = setTimeout(() => {
        xhr.abort();
        finish(new DocVoiceError("The server stopped responding", 0, "timeout"));
      }, opts.idleTimeoutMs);
    };
    const onAbort = () => {
      xhr.abort();
      finish(aborted());
    };
    // Hand over whatever text arrived since the last call.
    const drain = () => {
      if (xhr.status !== 200) return;
      const text = xhr.responseText ?? "";
      if (text.length <= seen) return;
      const chunk = text.slice(seen);
      seen = text.length;
      try {
        for (const l of lines.push(chunk)) req.onLine(l);
      } catch (e) {
        xhr.abort();
        finish(e instanceof DocVoiceError ? e : new DocVoiceError(String((e as Error)?.message ?? e), 0, "bad_response"));
      }
    };

    xhr.open(req.method ?? "POST", req.url);
    for (const [k, v] of Object.entries(req.headers)) xhr.setRequestHeader(k, v);
    xhr.responseType = "text";
    // Must be set before send(): React Native only reports partial data when it is.
    xhr.onprogress = () => {
      armIdle();
      drain();
    };
    xhr.onreadystatechange = () => {
      if (xhr.readyState === 3) drain();
    };
    xhr.onload = () => {
      if (settled) return;
      if (xhr.status !== 200) return finish(errorFromBody(xhr.status, xhr.responseText ?? ""));
      drain();
      try {
        for (const l of lines.flush()) req.onLine(l);
      } catch (e) {
        return finish(new DocVoiceError(String((e as Error)?.message ?? e), 0, "bad_response"));
      }
      finish();
    };
    xhr.onerror = () => finish(new DocVoiceError("Could not reach the server", 0, "network"));
    xhr.ontimeout = () => finish(new DocVoiceError("The server stopped responding", 0, "timeout"));
    req.signal?.addEventListener("abort", onAbort);
    armIdle();
    xhr.send(req.body ?? null);
  });
}

async function viaFetch(req: StreamRequest, opts: StreamOptions): Promise<void> {
  const doFetch: FetchLike = opts.fetch ?? (globalThis.fetch as FetchLike);
  if (req.signal?.aborted) throw aborted();
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  req.signal?.addEventListener("abort", onAbort);
  let idle: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  const armIdle = () => {
    if (idle) clearTimeout(idle);
    idle = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, opts.idleTimeoutMs);
  };
  const lines = new LineBuffer();
  try {
    armIdle();
    const res = await doFetch(req.url, { method: req.method ?? "POST", headers: req.headers, body: req.body, signal: ctrl.signal });
    if (res.status !== 200) throw errorFromBody(res.status, await res.text());
    const reader = res.body?.getReader?.();
    if (!reader || typeof TextDecoder === "undefined") {
      // This fetch cannot stream: everything arrives at the end, which still works.
      for (const l of [...lines.push(await res.text()), ...lines.flush()]) req.onLine(l);
      return;
    }
    const decoder = new TextDecoder();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      armIdle();
      for (const l of lines.push(decoder.decode(value, { stream: true }))) req.onLine(l);
    }
    for (const l of [...lines.push(decoder.decode()), ...lines.flush()]) req.onLine(l);
  } catch (e: any) {
    if (e instanceof DocVoiceError) throw e;
    if (timedOut) throw new DocVoiceError("The server stopped responding", 0, "timeout");
    if (req.signal?.aborted) throw aborted();
    throw new DocVoiceError(e?.message || "Could not reach the server", 0, "network");
  } finally {
    if (idle) clearTimeout(idle);
    req.signal?.removeEventListener("abort", onAbort);
  }
}
