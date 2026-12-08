import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DRIZZLE } from '../../database/drizzle.provider';
import { patients, resources, usageEvents } from '../../database/schema';
import { CreateUsageEventDto } from './dto/create-usage-event.dto';

@Injectable()
export class UsageService {
  constructor(@Inject(DRIZZLE) private db: any) {}

  async receiveEvent(dto: CreateUsageEventDto) {
    const startedAt = new Date(dto.startedAt);
    const endedAt = new Date(dto.endedAt);
    if (!Number.isFinite(startedAt.getTime()) || !Number.isFinite(endedAt.getTime()) || endedAt <= startedAt) {
      throw new BadRequestException('ইভেন্টের শেষ সময় শুরুর সময়ের পরে হতে হবে');
    }

    try {
      return await this.db.transaction(async (tx: any) => {
        const [resource] = await tx.select({ id: resources.id })
          .from(resources)
          .where(and(eq(resources.id, dto.resourceId), eq(resources.active, true)))
          .limit(1);
        if (!resource) throw new NotFoundException('সক্রিয় রিসোর্স পাওয়া যায়নি');

        const [patient] = await tx.select({ id: patients.id })
          .from(patients)
          .where(eq(patients.id, dto.patientId))
          .limit(1);
        if (!patient) throw new NotFoundException('রোগী পাওয়া যায়নি');

        const [created] = await tx.insert(usageEvents).values({
          eventId: dto.eventId,
          resourceId: dto.resourceId,
          patientId: dto.patientId,
          startedAt,
          endedAt,
          status: 'DRAFT',
        }).returning();

        return created;
      });
    } catch (error) {
      const databaseError = error as { code?: string; cause?: { code?: string } };
      if (databaseError.code === '23505' || databaseError.cause?.code === '23505') {
        throw new ConflictException('এই eventId আগেই গ্রহণ করা হয়েছে');
      }
      throw error;
    }
  }
}
