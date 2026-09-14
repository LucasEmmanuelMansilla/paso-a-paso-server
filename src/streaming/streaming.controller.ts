import { Body, Controller, Inject, Post, Res } from '@nestjs/common';
import { StreamingRequestDto } from './dto/streaming-request.dto';
import { StreamingService } from './streaming.service';

type StreamingHttpResponse = {
  status(code: number): StreamingHttpResponse;
  json(body: unknown): void;
  setHeader(name: string, value: string): void;
  flushHeaders(): void;
  write(chunk: string): void;
  end(): void;
  writableEnded: boolean;
};

@Controller()
export class StreamingController {
  constructor(
    @Inject(StreamingService)
    private readonly streamingService: StreamingService,
  ) {}

  @Post('streamingResponse')
  async streamingResponse(
    @Body() body: StreamingRequestDto,
    @Res() res: StreamingHttpResponse,
  ): Promise<void> {
    const message = body.message?.trim();
    if (!message) {
      res.status(400).json({ error: 'message required' });
      return;
    }

    let started = false;
    try {
      for await (const chunk of this.streamingService.streamText(
        message,
        body.context,
      )) {
        if (!started) {
          res.status(200);
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache, no-transform');
          res.setHeader('X-Accel-Buffering', 'no');
          res.flushHeaders();
          started = true;
        }
        res.write(chunk);
      }

      if (!started) {
        res.status(200);
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end();
        return;
      }
      res.end();
    } catch {
      if (!started) {
        res.status(500).json({ error: 'stream_failed' });
        return;
      }
      if (!res.writableEnded) {
        res.end();
      }
    }
  }
}
