/** Raised when something we waited for (a wallet, the network) did not answer in time. The message is safe to show. */
export class TimeoutError extends Error {
  constructor(message: string) { super(message); this.name = "TimeoutError"; }
}

/** Never wait forever: reject with a plain-English message if `promise` takes longer than `ms`. */
export function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new TimeoutError(message)), ms);
    promise.then(
      (v) => { clearTimeout(t); resolve(v); },
      (e) => { clearTimeout(t); reject(e); },
    );
  });
}

export const isTimeout = (e: unknown) => e instanceof TimeoutError;
