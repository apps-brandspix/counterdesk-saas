import { Inject, Injectable } from '@nestjs/common';
import type {
  ClientSession,
  Collection,
  Db,
  Filter,
  FindOptions,
  MongoClient,
  OptionalUnlessRequiredId,
  Sort,
} from 'mongodb';
import { MONGO_CLIENT, MONGO_DB } from '../infra/infra.tokens.js';
import { uuidv7 } from '../common/utils/uuid-v7.js';
import {
  COLLECTIONS,
  type NumberSequenceDoc,
  type TenantScopedDoc,
} from './collections.js';

export function assertTenantId(tenantId: string): string {
  if (typeof tenantId !== 'string' || tenantId.trim().length === 0) {
    throw new Error('TenantScopedRepository requires a non-empty tenantId');
  }
  return tenantId;
}

export class TenantScopedRepository<TDoc extends TenantScopedDoc> {
  constructor(protected readonly collection: Collection<TDoc>) {}

  protected scopeFilter(
    tenantId: string,
    filter: Filter<TDoc> = {},
    includeDeleted = false,
  ): Filter<TDoc> {
    const safeTenantId = assertTenantId(tenantId);
    const base: Record<string, unknown> = {
      ...(filter as Record<string, unknown>),
      tenantId: safeTenantId,
    };
    if (!includeDeleted && !('deleted_at' in base)) {
      base['deleted_at'] = null;
    }
    return base as Filter<TDoc>;
  }

  async findById(
    tenantId: string,
    id: string,
    options?: { session?: ClientSession; includeDeleted?: boolean },
  ): Promise<TDoc | null> {
    const filter = this.scopeFilter(
      tenantId,
      { _id: id } as Filter<TDoc>,
      options?.includeDeleted ?? false,
    );
    return (await this.collection.findOne(filter, {
      session: options?.session,
    })) as TDoc | null;
  }

  async findOne(
    tenantId: string,
    filter: Filter<TDoc>,
    options?: { session?: ClientSession; includeDeleted?: boolean },
  ): Promise<TDoc | null> {
    return (await this.collection.findOne(
      this.scopeFilter(tenantId, filter, options?.includeDeleted ?? false),
      { session: options?.session },
    )) as TDoc | null;
  }

  async findMany(
    tenantId: string,
    filter: Filter<TDoc> = {},
    options?: {
      session?: ClientSession;
      sort?: Sort;
      limit?: number;
      skip?: number;
      includeDeleted?: boolean;
    },
  ): Promise<TDoc[]> {
    const findOpts: FindOptions = {
      session: options?.session,
      sort: options?.sort,
      limit: options?.limit,
      skip: options?.skip,
    };
    return (await this.collection
      .find(this.scopeFilter(tenantId, filter, options?.includeDeleted ?? false), findOpts)
      .toArray()) as TDoc[];
  }

  async countDocuments(
    tenantId: string,
    filter: Filter<TDoc> = {},
    options?: { session?: ClientSession; includeDeleted?: boolean },
  ): Promise<number> {
    return this.collection.countDocuments(
      this.scopeFilter(tenantId, filter, options?.includeDeleted ?? false),
      { session: options?.session },
    );
  }

  async insertOne(
    tenantId: string,
    doc: Omit<TDoc, 'tenantId'>,
    options?: { session?: ClientSession },
  ): Promise<TDoc> {
    const safeTenantId = assertTenantId(tenantId);
    const scopedDoc = {
      ...doc,
      tenantId: safeTenantId,
    } as unknown as OptionalUnlessRequiredId<TDoc>;
    await this.collection.insertOne(scopedDoc, { session: options?.session });
    return scopedDoc as unknown as TDoc;
  }

  async updateWithVersion(
    tenantId: string,
    id: string,
    expectedVersion: number,
    updates: Partial<Omit<TDoc, '_id' | 'tenantId' | 'created_at' | 'version'>>,
    options?: { session?: ClientSession },
  ): Promise<TDoc | null> {
    const safeTenantId = assertTenantId(tenantId);
    const cleanUpdates: Record<string, unknown> = { ...(updates as Record<string, unknown>) };
    delete cleanUpdates['_id'];
    delete cleanUpdates['tenantId'];
    delete cleanUpdates['created_at'];
    delete cleanUpdates['version'];
    cleanUpdates['updated_at'] = new Date();

    const filter = this.scopeFilter(tenantId, {
      _id: id,
      tenantId: safeTenantId,
      version: expectedVersion,
    } as Filter<TDoc>);

    return (await this.collection.findOneAndUpdate(
      filter,
      {
        $set: cleanUpdates as Partial<TDoc>,
        $inc: { version: 1 } as never,
      },
      {
        returnDocument: 'after',
        session: options?.session,
      },
    )) as TDoc | null;
  }

  async softDeleteWithVersion(
    tenantId: string,
    id: string,
    expectedVersion: number,
    options?: { session?: ClientSession },
  ): Promise<TDoc | null> {
    const now = new Date();
    const filter = this.scopeFilter(tenantId, {
      _id: id,
      version: expectedVersion,
    } as Filter<TDoc>);

    return (await this.collection.findOneAndUpdate(
      filter,
      {
        $set: { deleted_at: now, updated_at: now } as unknown as Partial<TDoc>,
        $inc: { version: 1 } as never,
      },
      {
        returnDocument: 'after',
        session: options?.session,
      },
    )) as TDoc | null;
  }
}

/**
 * Append-only repository for immutable audit/event/log collections.
 * Intentionally exposes NO update or delete operations.
 */
export class AppendOnlyTenantRepository<TDoc extends TenantScopedDoc> {
  constructor(protected readonly collection: Collection<TDoc>) {}

  protected scopeFilter(tenantId: string, filter: Filter<TDoc> = {}): Filter<TDoc> {
    const safeTenantId = assertTenantId(tenantId);
    return {
      ...(filter as Record<string, unknown>),
      tenantId: safeTenantId,
    } as Filter<TDoc>;
  }

  async findById(
    tenantId: string,
    id: string,
    options?: { session?: ClientSession },
  ): Promise<TDoc | null> {
    return (await this.collection.findOne(
      this.scopeFilter(tenantId, { _id: id } as Filter<TDoc>),
      { session: options?.session },
    )) as TDoc | null;
  }

  async findMany(
    tenantId: string,
    filter: Filter<TDoc> = {},
    options?: { session?: ClientSession; sort?: Sort; limit?: number },
  ): Promise<TDoc[]> {
    return (await this.collection
      .find(this.scopeFilter(tenantId, filter), {
        session: options?.session,
        sort: options?.sort,
        limit: options?.limit,
      })
      .toArray()) as TDoc[];
  }

  async countDocuments(
    tenantId: string,
    filter: Filter<TDoc> = {},
    options?: { session?: ClientSession },
  ): Promise<number> {
    return this.collection.countDocuments(this.scopeFilter(tenantId, filter), {
      session: options?.session,
    });
  }

  async insertOne(
    tenantId: string,
    doc: Omit<TDoc, 'tenantId'>,
    options?: { session?: ClientSession },
  ): Promise<TDoc> {
    const safeTenantId = assertTenantId(tenantId);
    const scopedDoc = {
      ...doc,
      tenantId: safeTenantId,
    } as unknown as OptionalUnlessRequiredId<TDoc>;
    await this.collection.insertOne(scopedDoc, { session: options?.session });
    return scopedDoc as unknown as TDoc;
  }
}

@Injectable()
export class NumberSequenceRepository {
  constructor(@Inject(MONGO_DB) private readonly db: Db) {}

  async allocateNext(
    tenantId: string,
    prefix: string,
    session?: ClientSession,
  ): Promise<{ cardNumber: string; seq: number }> {
    const safeTenantId = assertTenantId(tenantId);
    const col = this.db.collection<NumberSequenceDoc>(COLLECTIONS.NUMBER_SEQUENCES);
    const updated = await col.findOneAndUpdate(
      { tenantId: safeTenantId },
      {
        $inc: { seq: 1 },
        $setOnInsert: {
          _id: uuidv7(),
          tenantId: safeTenantId,
          prefix,
          created_at: new Date(),
        },
      },
      {
        upsert: true,
        returnDocument: 'after',
        session,
      },
    );

    if (!updated) {
      throw new Error('Failed to allocate next card sequence');
    }

    const seq = 1000 + updated.seq;
    return {
      cardNumber: `${updated.prefix}-${seq}`,
      seq,
    };
  }
}

@Injectable()
export class TenantRepositoryFactory {
  constructor(@Inject(MONGO_DB) private readonly db: Db) {}

  forCollection<TDoc extends TenantScopedDoc>(collectionName: string): TenantScopedRepository<TDoc> {
    return new TenantScopedRepository<TDoc>(this.db.collection<TDoc>(collectionName));
  }

  forAppendOnly<TDoc extends TenantScopedDoc>(
    collectionName: string,
  ): AppendOnlyTenantRepository<TDoc> {
    return new AppendOnlyTenantRepository<TDoc>(this.db.collection<TDoc>(collectionName));
  }
}

@Injectable()
export class MongoTransactionService {
  constructor(@Inject(MONGO_CLIENT) private readonly client: MongoClient) {}

  async withTransaction<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
    return this.client.withSession(async (session) => {
      let result!: T;
      await session.withTransaction(async () => {
        result = await fn(session);
      });
      return result;
    });
  }
}
