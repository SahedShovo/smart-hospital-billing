import { Injectable, Inject } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { eq, and, asc, desc, isNotNull, sql } from 'drizzle-orm';
import { DRIZZLE } from '../../database/drizzle.provider';
import { auditLogs } from '../../database/schema';
import { AuditAction } from '../../common/enums/audit-action.enum';
import { QueryAuditLogDto } from './dto/query-audit-log.dto';

const AUDIT_CHAIN_LOCK_ID = 1_847_221_903;

type AuditHashInput = {
  userId: number;
  action: string;
  tableName: string;
  recordId: number | null;
  oldValue: unknown;
  newValue: unknown;
  createdAt: Date;
  previousHash: string | null;
};

function canonicalize(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'bigint') return value.toString();
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, child]) => child !== undefined)
        .sort(([keyA], [keyB]) => keyA.localeCompare(keyB))
        .map(([key, child]) => [key, canonicalize(child)]),
    );
  }
  return value ?? null;
}

function hashAuditRecord(record: AuditHashInput): string {
  const payload = {
    actor: record.userId,
    action: record.action,
    entity: record.tableName,
    entityId: record.recordId,
    oldValue: canonicalize(record.oldValue),
    newValue: canonicalize(record.newValue),
    timestamp: record.createdAt.toISOString(),
    previous_hash: record.previousHash,
  };
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

@Injectable()
export class AuditLogService {
  constructor(@Inject(DRIZZLE) private db: any) {}

  /** Appends a hash-linked audit entry inside the caller's business transaction. */
  async log(tx: any, params: {
    userId: number;
    action: AuditAction;
    tableName: string;
    recordId: number | null;
    oldValue?: unknown;
    newValue?: unknown;
  }) {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${AUDIT_CHAIN_LOCK_ID})`);

    const [latest] = await tx
      .select({ hash: auditLogs.hash })
      .from(auditLogs)
      .where(isNotNull(auditLogs.hash))
      .orderBy(desc(auditLogs.id))
      .limit(1);
    const createdAt = new Date();
    const entry: AuditHashInput = {
      userId: params.userId,
      action: params.action,
      tableName: params.tableName,
      recordId: params.recordId,
      oldValue: params.oldValue ?? null,
      newValue: params.newValue ?? null,
      createdAt,
      previousHash: latest?.hash ?? null,
    };
    const hash = hashAuditRecord(entry);

    await tx.insert(auditLogs).values({ ...entry, hash });
  }

  async verify() {
    const records = await this.db.select().from(auditLogs).orderBy(asc(auditLogs.id));
    const firstHashedIndex = records.findIndex((record: any) => record.hash !== null);
    const legacyCount = (firstHashedIndex === -1 ? records : records.slice(0, firstHashedIndex))
      .filter((record: any) => record.hash === null).length;
    const hashedRecords = firstHashedIndex === -1 ? [] : records.slice(firstHashedIndex);
    let previousHash: string | null = null;

    for (const record of hashedRecords) {
      if (record.hash === null) {
        return {
          valid: false,
          firstBrokenRecord: {
            id: record.id,
            action: record.action,
            entity: record.tableName,
            entityId: record.recordId,
            timestamp: record.createdAt,
          },
          legacyCount,
        };
      }
      const expectedHash = hashAuditRecord({
        userId: record.userId,
        action: record.action,
        tableName: record.tableName,
        recordId: record.recordId,
        oldValue: record.oldValue,
        newValue: record.newValue,
        createdAt: record.createdAt,
        previousHash: record.previousHash,
      });
      if (record.previousHash !== previousHash || record.hash !== expectedHash) {
        return {
          valid: false,
          firstBrokenRecord: {
            id: record.id,
            action: record.action,
            entity: record.tableName,
            entityId: record.recordId,
            timestamp: record.createdAt,
          },
          legacyCount,
        };
      }
      previousHash = record.hash;
    }

    return { valid: true, firstBrokenRecord: null, legacyCount };
  }

  async query(dto: QueryAuditLogDto) {
    const conditions = [];
    if (dto.tableName) conditions.push(eq(auditLogs.tableName, dto.tableName));
    if (dto.recordId) conditions.push(eq(auditLogs.recordId, dto.recordId));
    if (dto.userId) conditions.push(eq(auditLogs.userId, dto.userId));

    const where = conditions.length ? and(...conditions) : undefined;
    const query = this.db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(dto.pageSize ?? 50)
      .offset(((dto.page ?? 1) - 1) * (dto.pageSize ?? 50));
    const countQuery = this.db.select({ total: sql<number>`count(*)::int` }).from(auditLogs);
    const [items, countRows] = await Promise.all([
      where ? query.where(where) : query,
      where ? countQuery.where(where) : countQuery,
    ]);
    return { items, total: countRows[0].total, page: dto.page ?? 1, pageSize: dto.pageSize ?? 50 };
  }
}
