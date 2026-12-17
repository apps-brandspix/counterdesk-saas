import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import type { ClientSession, Db } from 'mongodb';
import {
  COLLECTIONS,
  type AppointmentDoc,
  type MembershipDoc,
  type PlanDoc,
  type ServiceCardDoc,
  type TenantDoc,
} from '../../db/collections.js';
import { TenantRepositoryFactory } from '../../db/tenant-scoped.repository.js';
import { MONGO_DB } from '../../infra/infra.tokens.js';

export interface PlanLimits {
  max_users: number | null;
  max_appointments_per_month: number | null;
  max_open_cards: number | null;
}

export interface TenantUsage {
  users: number;
  appointments_this_month: number;
  open_cards: number;
}

@Injectable()
export class PlanLimitService {
  constructor(
    @Inject(MONGO_DB) private readonly db: Db,
    @Inject(TenantRepositoryFactory) private readonly repoFactory: TenantRepositoryFactory,
  ) {}

  async getLimitsAndUsage(
    tenantId: string,
    session?: ClientSession,
  ): Promise<{ limits: PlanLimits; usage: TenantUsage }> {
    const tenant = await this.db
      .collection<TenantDoc>(COLLECTIONS.TENANTS)
      .findOne({ _id: tenantId, deleted_at: null }, { session });

    const plan = tenant
      ? await this.db
          .collection<PlanDoc>(COLLECTIONS.PLANS)
          .findOne({ _id: tenant.plan_id }, { session })
      : null;

    const rawLimits = plan?.limits ?? {
      max_users: null,
      max_appointments_per_month: null,
      max_open_cards: null,
    };

    const limits: PlanLimits = {
      max_users: typeof rawLimits.max_users === 'number' ? rawLimits.max_users : null,
      max_appointments_per_month:
        typeof rawLimits.max_appointments_per_month === 'number'
          ? rawLimits.max_appointments_per_month
          : null,
      max_open_cards:
        typeof rawLimits.max_open_cards === 'number' ? rawLimits.max_open_cards : null,
    };

    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);

    const membershipsRepo = this.repoFactory.forCollection<MembershipDoc>(COLLECTIONS.MEMBERSHIPS);
    const apptsRepo = this.repoFactory.forCollection<AppointmentDoc>(COLLECTIONS.APPOINTMENTS);
    const cardsRepo = this.repoFactory.forCollection<ServiceCardDoc>(COLLECTIONS.SERVICE_CARDS);

    const [users, appointments_this_month, open_cards] = await Promise.all([
      membershipsRepo.countDocuments(tenantId, { status: 'active' }, { session }),
      apptsRepo.countDocuments(tenantId, { scheduled_at: { $gte: monthStart } }, { session }),
      cardsRepo.countDocuments(tenantId, { status: { $ne: 'closed' } }, { session }),
    ]);

    return {
      limits,
      usage: { users, appointments_this_month, open_cards },
    };
  }

  async assertCanAddUser(tenantId: string, session?: ClientSession): Promise<void> {
    const { limits, usage } = await this.getLimitsAndUsage(tenantId, session);
    if (limits.max_users !== null && usage.users >= limits.max_users) {
      throw new ForbiddenException({
        code: 'plan_limit_reached',
        message: `Team user limit (${limits.max_users}) reached for current plan`,
      });
    }
  }

  async assertCanCreateAppointment(tenantId: string, session?: ClientSession): Promise<void> {
    const { limits, usage } = await this.getLimitsAndUsage(tenantId, session);
    if (
      limits.max_appointments_per_month !== null &&
      usage.appointments_this_month >= limits.max_appointments_per_month
    ) {
      throw new ForbiddenException({
        code: 'plan_limit_reached',
        message: `Monthly appointment limit (${limits.max_appointments_per_month}) reached for current plan`,
      });
    }
  }

  async assertCanCreateCard(tenantId: string, session?: ClientSession): Promise<void> {
    const { limits, usage } = await this.getLimitsAndUsage(tenantId, session);
    if (limits.max_open_cards !== null && usage.open_cards >= limits.max_open_cards) {
      throw new ForbiddenException({
        code: 'plan_limit_reached',
        message: `Open service card limit (${limits.max_open_cards}) reached for current plan`,
      });
    }
  }
}
