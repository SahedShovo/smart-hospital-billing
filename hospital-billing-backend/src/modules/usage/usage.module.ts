import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { UsageApiKeyGuard } from './usage-api-key.guard';
import { UsageController } from './usage.controller';
import { UsageService } from './usage.service';

@Module({
  imports: [ConfigModule],
  controllers: [UsageController],
  providers: [UsageApiKeyGuard, UsageService],
})
export class UsageModule {}
