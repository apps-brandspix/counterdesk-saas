import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import type { Redis } from 'ioredis';
import { REDIS_CLIENT } from '../../infra/infra.tokens.js';

export interface RateLimitOptions {
  max: number;
  windowSec: number;
  keyBy: 'ip' | 'user';
}

export const RATE_LIMIT_KEY = 'cd_rate_limit';
export const RateLimit = (options: RateLimitOptions) => SetMetadata(RATE_LIMIT_KEY, options);

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly memoryCounters = new Map<string, { count: number; resetAt: number }>();

  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const opts = this.reflector.getAllAndOverride<RateLimitOptions | undefined>(RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!opts) {
      return true;
    }

    const req = context.switchToHttp().getRequest<Request & { tenantAuth?: { userId: string } }>();
    const res = context.switchToHttp().getResponse<Response>();

    const actorKey =
      opts.keyBy === 'user' && req.tenantAuth?.userId
        ? `user:${req.tenantAuth.userId}`
        : `ip:${req.ip ?? 'unknown'}`;
    const bucketKey = `cd:rl:${req.path}:${actorKey}`;

    let count = 0;
    let ttlSec = opts.windowSec;

    if (this.redis.status === 'ready') {
      count = await this.redis.incr(bucketKey);
      if (count === 1) {
        await this.redis.expire(bucketKey, opts.windowSec);
      } else {
        const ttl = await this.redis.ttl(bucketKey);
        if (ttl > 0) {
          ttlSec = ttl;
        }
      }
    } else {
      const now = Date.now();
      const existing = this.memoryCounters.get(bucketKey);
      if (!existing || existing.resetAt <= now) {
        this.memoryCounters.set(bucketKey, { count: 1, resetAt: now + opts.windowSec * 1000 });
        count = 1;
      } else {
        existing.count += 1;
        count = existing.count;
        ttlSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      }
    }

    if (count > opts.max) {
      res.setHeader('Retry-After', String(ttlSec));
      throw new HttpException(
        {
          code: 'rate_limited',
          message: 'Too many requests. Please try again later.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return true;
  }
}
