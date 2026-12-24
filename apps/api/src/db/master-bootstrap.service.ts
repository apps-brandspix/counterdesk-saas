import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import argon2 from 'argon2';
import type { Db } from 'mongodb';
import type { AppEnv } from '../config/env.schema.js';
import { TokenService } from '../auth/token.service.js';
import { uuidv7 } from '../common/utils/uuid-v7.js';
import { MONGO_DB } from '../infra/infra.tokens.js';
import { COLLECTIONS, type PlatformUserDoc } from './collections.js';
import { ensureDefaultCatalog } from './default-catalog.js';

@Injectable()
export class MasterBootstrapService implements OnModuleInit {
  private readonly logger = new Logger(MasterBootstrapService.name);

  constructor(
    @Inject(MONGO_DB) private readonly db: Db,
    @Inject(ConfigService) private readonly config: ConfigService<AppEnv, true>,
    @Inject(TokenService) private readonly tokens: TokenService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (this.config.get('SKIP_HEALTH_DEPS', { infer: true })) {
      return;
    }
    await this.runBootstrap();
  }

  async runBootstrap(): Promise<void> {
    await ensureDefaultCatalog(this.db);

    const nodeEnv = this.config.get('NODE_ENV', { infer: true });
    const rawEmail = this.config.get('ADMIN_BOOTSTRAP_EMAIL', { infer: true });
    const rawPassword = this.config.get('ADMIN_BOOTSTRAP_PASSWORD', { infer: true });
    const rawName = this.config.get('ADMIN_BOOTSTRAP_NAME', { infer: true });
    const resetMfa = this.config.get('ADMIN_BOOTSTRAP_RESET_MFA', { infer: true }) ?? false;

    const bootstrapEmail = rawEmail?.trim().toLowerCase();
    const col = this.db.collection<PlatformUserDoc>(COLLECTIONS.PLATFORM_USERS);

    if (nodeEnv === 'production' && bootstrapEmail && bootstrapEmail !== 'admin@counterdesk.local') {
      const legacy = await col.findOne({ email: 'admin@counterdesk.local', is_active: true });
      if (legacy) {
        await col.updateOne(
          { _id: legacy._id },
          { $set: { is_active: false, updated_at: new Date() } },
        );
        await this.tokens.revokeAllForSubject('master', legacy._id);
        this.logger.warn('Deactivated legacy dev admin@counterdesk.local in production.');
      }
    }

    if (!bootstrapEmail) {
      return;
    }

    const existing = await col.findOne({ email: bootstrapEmail });
    const now = new Date();

    if (!existing) {
      if (!rawPassword) {
        this.logger.warn(
          `ADMIN_BOOTSTRAP_EMAIL is set (${bootstrapEmail}) without ADMIN_BOOTSTRAP_PASSWORD; skipping initial admin creation.`,
        );
        return;
      }
      const passwordHash = await argon2.hash(rawPassword, { type: argon2.argon2id });
      await col.insertOne({
        _id: uuidv7(),
        email: bootstrapEmail,
        name: rawName?.trim() || 'Platform Super Admin',
        role: 'super_admin',
        password_hash: passwordHash,
        totp_secret: null,
        totp_enabled: false,
        mfa_recovery_hashes: [],
        failed_attempts: 0,
        locked_until: null,
        is_active: true,
        created_at: now,
        updated_at: now,
      });
      this.logger.log(`Bootstrapped super_admin account for ${bootstrapEmail} (MFA setup required on first login).`);
      return;
    }

    const updates: Record<string, unknown> = {};
    if (!existing.is_active) {
      updates['is_active'] = true;
    }
    if (existing.role !== 'super_admin') {
      updates['role'] = 'super_admin';
    }
    if (rawPassword && (!existing.totp_enabled || resetMfa)) {
      updates['password_hash'] = await argon2.hash(rawPassword, { type: argon2.argon2id });
      updates['failed_attempts'] = 0;
      updates['locked_until'] = null;
    }
    if (resetMfa && existing.totp_enabled) {
      updates['totp_enabled'] = false;
      updates['totp_secret'] = null;
      updates['mfa_recovery_hashes'] = [];
      await this.tokens.revokeAllForSubject('master', existing._id);
      this.logger.warn(`Reset MFA for ${bootstrapEmail} via ADMIN_BOOTSTRAP_RESET_MFA.`);
    }

    if (Object.keys(updates).length > 0) {
      updates['updated_at'] = now;
      await col.updateOne({ _id: existing._id }, { $set: updates });
    }
  }
}
