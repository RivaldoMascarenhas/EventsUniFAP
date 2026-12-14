interface RateLimitEntry {
  count: number;
  resetAt: number;
}

class RateLimiter {
  private ipMap = new Map<string, RateLimitEntry>();
  private lastCleanup = Date.now();
  private readonly maxEntries = 10000;

  private maintainCapacity(now: number, keyToInsert?: string) {
    if (now - this.lastCleanup > 60000 || this.ipMap.size > 500) {
      this.cleanup();
      this.lastCleanup = now;
    }

    if (keyToInsert && !this.ipMap.has(keyToInsert) && this.ipMap.size >= this.maxEntries) {
      const oldestKey = this.ipMap.keys().next().value;
      if (oldestKey !== undefined) {
        this.ipMap.delete(oldestKey);
      }
    }
  }

  /**
   * Check if a request from this IP/key is allowed and increment the counter.
   * @param ip Client IP Address or namespaced key
   * @param limit Max allowed requests within window (default: 8)
   * @param windowMs Window in milliseconds (default: 60,000 = 1 min)
   */
  public check(ip: string, limit = 8, windowMs = 60000): { allowed: boolean; remaining: number } {
    const now = Date.now();
    this.maintainCapacity(now, ip);

    const entry = this.ipMap.get(ip);

    if (!entry || now > entry.resetAt) {
      this.ipMap.set(ip, { count: 1, resetAt: now + windowMs });
      return { allowed: true, remaining: limit - 1 };
    }

    if (entry.count >= limit) {
      return { allowed: false, remaining: 0 };
    }

    entry.count += 1;
    return { allowed: true, remaining: limit - entry.count };
  }

  /**
   * Check if a key has reached its failure/attempt threshold without incrementing it.
   */
  public isBlocked(
    key: string,
    limit: number
  ): { blocked: boolean; remaining: number; retryAfterSeconds: number } {
    const now = Date.now();
    const entry = this.ipMap.get(key);

    if (!entry) {
      return { blocked: false, remaining: limit, retryAfterSeconds: 0 };
    }

    if (now > entry.resetAt) {
      this.ipMap.delete(key);
      return { blocked: false, remaining: limit, retryAfterSeconds: 0 };
    }

    const remaining = Math.max(0, limit - entry.count);
    const blocked = entry.count >= limit;
    const retryAfterSeconds = blocked ? Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) : 0;

    return { blocked, remaining, retryAfterSeconds };
  }

  /**
   * Record a failed attempt or event occurrence against a rate-limit key.
   */
  public recordAttempt(key: string, windowMs = 15 * 60 * 1000): { count: number; resetAt: number } {
    const now = Date.now();
    this.maintainCapacity(now, key);

    const entry = this.ipMap.get(key);
    if (!entry || now > entry.resetAt) {
      const fresh = { count: 1, resetAt: now + windowMs };
      this.ipMap.set(key, fresh);
      return { ...fresh };
    }

    entry.count += 1;
    return { count: entry.count, resetAt: entry.resetAt };
  }

  /**
   * Remove a tracked key (e.g., after successful authentication).
   */
  public clear(key: string): void {
    this.ipMap.delete(key);
  }

  /**
   * Clean expired entries
   */
  public cleanup() {
    const now = Date.now();
    for (const [ip, entry] of this.ipMap.entries()) {
      if (now > entry.resetAt) {
        this.ipMap.delete(ip);
      }
    }
  }

  /**
   * Reset all entries (useful in testing)
   */
  public reset() {
    this.ipMap.clear();
    this.lastCleanup = Date.now();
  }
}

const globalForRateLimiter = globalThis as unknown as {
  rateLimiter: RateLimiter | undefined;
};

export const rateLimiter = globalForRateLimiter.rateLimiter ?? new RateLimiter();
globalForRateLimiter.rateLimiter = rateLimiter;

