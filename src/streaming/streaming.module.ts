import { Module } from '@nestjs/common';
import { ActivityModule } from '../activity/activity.module';
import { AuthModule } from '../auth/auth.module';
import { StreamingController } from './streaming.controller';
import { StreamingService } from './streaming.service';

@Module({
  imports: [AuthModule, ActivityModule],
  controllers: [StreamingController],
  providers: [StreamingService],
})
export class StreamingModule {}
