import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthUser } from '../auth/auth.types';
import { AgentService } from './agent.service';
import {
  InterventionCompleteDto,
  InterventionRequestDto,
} from './dto/intervention-request.dto';

@Controller('agent')
@UseGuards(AuthGuard)
export class AgentController {
  constructor(private readonly agentService: AgentService) {}

  @Post('intervention')
  @HttpCode(HttpStatus.OK)
  intervention(
    @CurrentUser() user: AuthUser,
    @Body() body: InterventionRequestDto,
  ) {
    return this.agentService.intervene(user.id, user.accessToken, body ?? {});
  }

  @Post('intervention/complete')
  @HttpCode(HttpStatus.OK)
  complete(
    @CurrentUser() user: AuthUser,
    @Body() body: InterventionCompleteDto,
  ) {
    return this.agentService.complete(user.id, user.accessToken, body ?? {});
  }
}
