import { Injectable, Inject, NotFoundException, BadRequestException } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { DRIZZLE } from '../../database/drizzle.provider';
import { expenses } from '../../database/schema';
import { Money } from '../../common/utils/money.util';
import { AuditLogService } from '../audit-log/audit-log.service';
import { AuditAction } from '../../common/enums/audit-action.enum';
import { CreateExpenseDto } from './dto/create-expense.dto';
import { UpdateExpenseDto } from './dto/update-expense.dto';
import { PageQueryDto } from '../../common/dto/page-query.dto';

@Injectable()
export class ExpenseService {
  constructor(
    @Inject(DRIZZLE) private db: any,
    private auditLog: AuditLogService,
  ) {}

  private dhakaToday(): string {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Dhaka',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const year = parts.find((part) => part.type === 'year')?.value;
    const month = parts.find((part) => part.type === 'month')?.value;
    const day = parts.find((part) => part.type === 'day')?.value;
    return `${year}-${month}-${day}`;
  }

  async create(dto: CreateExpenseDto, enteredBy: number) {
    const amount = Money.of(dto.amount);
    if (!amount.isGreaterThan('0')) {
      throw new BadRequestException('খরচের পরিমাণ ধনাত্মক হতে হবে');
    }

    return this.db.transaction(async (tx: any) => {
      const [created] = await tx
        .insert(expenses)
        .values({
          enteredBy,
          expenseDate: dto.expenseDate,
          expenseType: dto.expenseType,
          amount: amount.toDb(),
          description: dto.description ?? null,
        })
        .returning();

      await this.auditLog.log(tx, {
        userId: enteredBy,
        action: AuditAction.INSERT,
        tableName: 'expenses',
        recordId: created.id,
        newValue: created,
      });

      return created;
    });
  }

  async findAll() {
    return this.db.select().from(expenses).orderBy(expenses.id);
  }

  async findPage({ page, pageSize }: PageQueryDto) {
    const [items, [{ total }], [{ todayTotal }]] = await Promise.all([
      this.db.select().from(expenses).orderBy(expenses.id).limit(pageSize).offset((page - 1) * pageSize),
      this.db.select({ total: sql<number>`count(*)::int` }).from(expenses),
      this.db.select({ todayTotal: sql<string>`COALESCE(SUM(${expenses.amount}), 0)` }).from(expenses).where(eq(expenses.expenseDate, this.dhakaToday())),
    ]);
    return { items, total, page, pageSize, todayTotal };
  }

  async findOne(id: number) {
    const [expense] = await this.db.select().from(expenses).where(eq(expenses.id, id)).limit(1);
    if (!expense) throw new NotFoundException('Expense পাওয়া যায়নি');
    return expense;
  }

  async update(id: number, dto: UpdateExpenseDto, updatedBy: number) {
    const setValue: any = {};
    if (dto.expenseDate !== undefined) setValue.expenseDate = dto.expenseDate;
    if (dto.expenseType !== undefined) setValue.expenseType = dto.expenseType;
    if (dto.description !== undefined) setValue.description = dto.description;
    if (dto.amount !== undefined) {
      const amount = Money.of(dto.amount);
      if (!amount.isGreaterThan('0')) {
        throw new BadRequestException('খরচের পরিমাণ ধনাত্মক হতে হবে');
      }
      setValue.amount = amount.toDb();
    }

    return this.db.transaction(async (tx: any) => {
      const [old] = await tx
        .select()
        .from(expenses)
        .where(eq(expenses.id, id))
        .for('update')
        .limit(1);
      if (!old) throw new NotFoundException('Expense পাওয়া যায়নি');

      const [updated] = await tx
        .update(expenses)
        .set(setValue)
        .where(eq(expenses.id, id))
        .returning();

      await this.auditLog.log(tx, {
        userId: updatedBy,
        action: AuditAction.UPDATE,
        tableName: 'expenses',
        recordId: id,
        oldValue: old,
        newValue: updated,
      });

      return updated;
    });
  }
}
