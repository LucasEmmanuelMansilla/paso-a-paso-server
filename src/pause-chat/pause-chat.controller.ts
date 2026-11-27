import { Body, Controller, Delete, Post, Req, Res } from '@nestjs/common';
import { PauseChatService, type PauseChatResult } from './pause-chat.service';

type RequestLike = {
  ip?: string;
  headers?: Record<string, string | string[] | undefined>;
};

type ResponseLike = {
  status(code: number): ResponseLike;
  json(body: unknown): void;
  end(): void;
};

function clientIp(request: RequestLike): string {
  const forwarded = request.headers?.['x-forwarded-for'];
  const value = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  return (value?.split(',')[0] ?? request.ip ?? 'unknown').trim();
}

function send(res: ResponseLike, result: PauseChatResult): void {
  if (result.body === undefined) {
    res.status(result.status).end();
    return;
  }
  res.status(result.status).json(result.body);
}

/**
 * Rutas del asistente antes de pausar. No usan `AuthGuard`: la app no tiene
 * cuentas (spec RF-08); cada petición trae el id aleatorio de la instalación.
 */
@Controller('pause-chat')
export class PauseChatController {
  constructor(private readonly service: PauseChatService) {}

  @Post('turn')
  async turn(
    @Body() body: unknown,
    @Req() request: RequestLike,
    @Res() res: ResponseLike,
  ) {
    send(res, await this.service.turn(body, clientIp(request)));
  }

  @Post('outcome')
  async outcome(@Body() body: unknown, @Res() res: ResponseLike) {
    send(res, await this.service.outcome(body));
  }

  @Post('report')
  async report(@Body() body: unknown, @Res() res: ResponseLike) {
    send(res, await this.service.report(body));
  }

  @Delete('conversations')
  async deleteConversations(@Body() body: unknown, @Res() res: ResponseLike) {
    send(res, await this.service.deleteConversations(body));
  }
}
