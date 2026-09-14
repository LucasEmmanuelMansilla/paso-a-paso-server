import { Injectable } from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import { ActivityService } from '../activity/activity.service';
import { buildSystemPrompt } from './system-prompt';

@Injectable()
export class StreamingService {
  private readonly client = new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY,
  });

  constructor(private readonly activityService: ActivityService) {}

  async *streamText(message: string, userId: string, accessToken: string) {
    const context = await this.activityService.getContext(userId, accessToken);
    const stream = this.client.messages.stream({
      model: 'claude-sonnet-5',
      max_tokens: 500,
      system: buildSystemPrompt(context),
      messages: [
        {
          role: 'user',
          content: message,
        },
      ],
    });

    for await (const event of stream) {
      if (
        event.type === 'content_block_delta' &&
        event.delta.type === 'text_delta'
      ) {
        yield event.delta.text;
      }
    }
  }
}
