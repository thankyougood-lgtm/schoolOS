const SLOW_REQUEST_MS = 3000;
type Listener = (waking: boolean) => void;

let slowRequests = 0;
const listeners = new Set<Listener>();

function emit(): void {
  const waking = slowRequests > 0;
  listeners.forEach((listener) => listener(waking));
}

export function subscribeToServerWake(listener: Listener): () => void {
  listeners.add(listener);
  listener(slowRequests > 0);
  return () => {
    listeners.delete(listener);
  };
}

/** Fetch wrapper that reports when a request takes over 3 seconds (cold start). */
export async function trackedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  let counted = false;
  const timer = setTimeout(() => {
    counted = true;
    slowRequests += 1;
    emit();
  }, SLOW_REQUEST_MS);
  try {
    return await fetch(input, init);
  } finally {
    clearTimeout(timer);
    if (counted) {
      slowRequests -= 1;
      emit();
    }
  }
}
