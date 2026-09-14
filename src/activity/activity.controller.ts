import { Body, Controller, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthUser } from '../auth/auth.types';
import { ActivityService } from './activity.service';
import type { ActivitySnapshotBody } from './activity.types';

@Controller('activity')
@UseGuards(AuthGuard)
export class ActivityController {
  constructor(private readonly activityService: ActivityService) {}

  @Put()
  upsert(@CurrentUser() user: AuthUser, @Body() body: ActivitySnapshotBody) {
    return this.activityService.upsert(user.id, user.accessToken, body ?? {});
  }
}
