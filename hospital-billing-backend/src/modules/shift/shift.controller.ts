import { Controller, Get, Post, Body, Param, UseGuards, ParseIntPipe } from '@nestjs/common';
import { ShiftService } from './shift.service';
import { OpenShiftDto } from './dto/open-shift.dto';
import { CloseShiftDto } from './dto/close-shift.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser, CurrentUserPayload } from '../../common/decorators/current-user.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { Role } from '../../common/enums/role.enum';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN, Role.RECEPTIONIST, Role.ACCOUNTANT)
@Controller('shifts')
export class ShiftController {
  constructor(private shiftService: ShiftService) {}

  @Post('open')
  @Roles(Role.ADMIN, Role.RECEPTIONIST, Role.ACCOUNTANT)
  open(@Body() dto: OpenShiftDto, @CurrentUser() user: CurrentUserPayload) {
    return this.shiftService.openShift(user.id, dto);
  }

  @Post('close')
  @Roles(Role.ADMIN, Role.RECEPTIONIST, Role.ACCOUNTANT)
  close(@Body() dto: CloseShiftDto, @CurrentUser() user: CurrentUserPayload) {
    return this.shiftService.closeShift(user.id, dto);
  }

  @Get('my-current')
  myCurrent(@CurrentUser() user: CurrentUserPayload) {
    return this.shiftService.getMyCurrentShift(user.id);
  }

  @Get(':id/summary')
  summary(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.shiftService.getSummary(id, user.id);
  }
}
