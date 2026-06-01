import { Injectable, OnModuleDestroy, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly client: Redis;
  private readonly logger = new Logger(RedisService.name);

  constructor(private readonly configService: ConfigService) {
    this.client = new Redis({
      host: this.configService.get<string>('REDIS_HOST', 'localhost'),
      port: this.configService.get<number>('REDIS_PORT', 6379),
      retryStrategy: (times: number) => {
        const delay = Math.min(times * 50, 2000);
        return delay;
      },
    });

    this.client.on('connect', () => {
      this.logger.log('Connected to Redis');
    });

    this.client.on('error', (err: Error) => {
      this.logger.error('Redis connection error', err.message);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.quit();
    this.logger.log('Redis connection closed');
  }

  // ─── Core Operations ──────────────────────────────────────────────

  async get(key: string): Promise<string | null> {
    return this.client.get(key);
  }

  async set(key: string, value: string): Promise<'OK'> {
    return this.client.set(key, value);
  }

  async del(key: string): Promise<number> {
    return this.client.del(key);
  }

  async setex(key: string, seconds: number, value: string): Promise<'OK'> {
    return this.client.setex(key, seconds, value);
  }

  async incr(key: string): Promise<number> {
    return this.client.incr(key);
  }

  async expire(key: string, seconds: number): Promise<number> {
    return this.client.expire(key, seconds);
  }

  async zadd(key: string, score: number, member: string): Promise<number> {
    return this.client.zadd(key, score, member);
  }

  async zrange(key: string, start: number, stop: number): Promise<string[]> {
    return this.client.zrange(key, start, stop);
  }

  async zrem(key: string, member: string): Promise<number> {
    return this.client.zrem(key, member);
  }

  async zcard(key: string): Promise<number> {
    return this.client.zcard(key);
  }

  async zrank(key: string, member: string): Promise<number | null> {
    return this.client.zrank(key, member);
  }

  // ─── Session State ────────────────────────────────────────────────

  private sessionKey(sessionId: string): string {
    return `session:state:${sessionId}`;
  }

  async getSession(
    sessionId: string,
  ): Promise<Record<string, string> | null> {
    const data = await this.client.hgetall(this.sessionKey(sessionId));
    if (!data || Object.keys(data).length === 0) {
      return null;
    }
    return data;
  }

  async setSession(
    sessionId: string,
    state: Record<string, string | number>,
  ): Promise<void> {
    const key = this.sessionKey(sessionId);
    const stringState: Record<string, string> = {};
    for (const [k, v] of Object.entries(state)) {
      stringState[k] = String(v);
    }
    await this.client.hmset(key, stringState);
    await this.client.expire(key, 1800); // 30-min TTL
  }

  async updateSessionField(
    sessionId: string,
    field: string,
    value: string | number,
  ): Promise<void> {
    const key = this.sessionKey(sessionId);
    await this.client.hset(key, field, String(value));
    await this.client.expire(key, 1800);
  }

  async incrementSessionField(
    sessionId: string,
    field: string,
  ): Promise<number> {
    const key = this.sessionKey(sessionId);
    const result = await this.client.hincrby(key, field, 1);
    await this.client.expire(key, 1800);
    return result;
  }

  async deleteSession(sessionId: string): Promise<void> {
    await this.client.del(this.sessionKey(sessionId));
  }

  // ─── FAQ Cache ────────────────────────────────────────────────────

  private faqCacheKey(tenantId: string): string {
    return `faq:cache:${tenantId}`;
  }

  async getFaqCache(tenantId: string): Promise<string | null> {
    return this.client.get(this.faqCacheKey(tenantId));
  }

  async setFaqCache(tenantId: string, data: string): Promise<void> {
    await this.client.setex(this.faqCacheKey(tenantId), 60, data); // 60s TTL
  }

  async invalidateFaqCache(tenantId: string): Promise<void> {
    await this.client.del(this.faqCacheKey(tenantId));
  }

  // ─── Rate Limiting ────────────────────────────────────────────────

  async checkRateLimit(
    key: string,
    maxRequests: number,
    windowSeconds: number,
  ): Promise<boolean> {
    const rateLimitKey = `ratelimit:${key}`;
    const current = await this.client.incr(rateLimitKey);
    if (current === 1) {
      await this.client.expire(rateLimitKey, windowSeconds);
    }
    return current <= maxRequests;
  }
}
