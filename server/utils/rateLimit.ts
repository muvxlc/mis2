const MAX_ENTRIES = 5000;

interface RateLimitEntry {
  timestamps: number[];
  expiresAt: number;
}

const store = new Map<string, RateLimitEntry>();

function pruneStore(now: number): void {
  for (const [key, entry] of store) {
    if (entry.expiresAt <= now) {
      store.delete(key);
    }
  }
  while (store.size >= MAX_ENTRIES) {
    const oldestKey = store.keys().next().value;
    if (oldestKey === undefined) break;
    store.delete(oldestKey);
  }
}

export function checkRateLimit(
  key: string,
  maxAttempts: number,
  windowMs: number
): { allowed: boolean; remaining: number; retryAfterSec: number } {
  const now = Date.now();
  const entry = store.get(key);

  if (!entry) {
    return { allowed: true, remaining: maxAttempts, retryAfterSec: 0 };
  }

  const cutoff = now - windowMs;
  const recent = entry.timestamps.filter((ts) => ts > cutoff);
  if (recent.length === 0) {
    store.delete(key);
    return { allowed: true, remaining: maxAttempts, retryAfterSec: 0 };
  }

  entry.timestamps = recent;
  entry.expiresAt = recent[recent.length - 1]! + windowMs;

  if (recent.length >= maxAttempts) {
    const oldestInWindow = recent[0]!;
    const retryAfterSec = Math.max(1, Math.ceil((oldestInWindow + windowMs - now) / 1000));
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  return { allowed: true, remaining: maxAttempts - recent.length, retryAfterSec: 0 };
}

export function recordRateLimitFailure(key: string, windowMs: number): void {
  const now = Date.now();
  const cutoff = now - windowMs;
  const existing = store.get(key);

  if (!existing && store.size >= MAX_ENTRIES) {
    pruneStore(now);
  }

  const timestamps = existing ? existing.timestamps.filter((ts) => ts > cutoff) : [];
  timestamps.push(now);

  // Re-insert to maintain insertion order by most recent activity
  if (existing) {
    store.delete(key);
  }
  store.set(key, {
    timestamps,
    expiresAt: now + windowMs,
  });
}

export function resetRateLimit(key: string): void {
  store.delete(key);
}

export function clearAllRateLimits(): void {
  store.clear();
}
