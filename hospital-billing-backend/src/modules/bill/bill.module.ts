import { Module } from '@nestjs/common';
import { BillService } from './bill.service';
import { BillCalculationService } from './bill-calculation.service';
import { BillController } from './bill.controller';
import { DiscountRoleGuard } from '../../common/guards/discount-role.guard';

@Module({
  providers: [BillService, BillCalculationService, DiscountRoleGuard],
  controllers: [BillController],
  exports: [BillService, BillCalculationService],
})
export class BillModule {}
