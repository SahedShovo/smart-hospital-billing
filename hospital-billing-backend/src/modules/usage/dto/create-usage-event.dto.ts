import 'reflect-metadata';
import { Transform, Type } from 'class-transformer';
import { IsDateString, IsInt, IsNotEmpty, IsString, MaxLength, Min } from 'class-validator';

export class CreateUsageEventDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  eventId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  resourceId!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  patientId!: number;

  @IsDateString()
  startedAt!: string;

  @IsDateString()
  endedAt!: string;
}
