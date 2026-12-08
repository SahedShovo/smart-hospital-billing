import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { CreateUsageEventDto } from './dto/create-usage-event.dto';
import { UsageApiKeyGuard } from './usage-api-key.guard';
import { UsageService } from './usage.service';

@Controller('usage/events')
@UseGuards(UsageApiKeyGuard)
export class UsageController {
  constructor(private usageService: UsageService) {}

  @Post()
  receiveEvent(@Body() dto: CreateUsageEventDto) {
    return this.usageService.receiveEvent(dto);
  }
}
