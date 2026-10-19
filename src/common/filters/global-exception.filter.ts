import {
  type ArgumentsHost,
  BadRequestException,
  Catch,
  type ExceptionFilter,
  Injectable,
  PayloadTooLargeException,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { handleOriginHttpException } from '@nrapp/observability';

import type { RequestWithContext } from '../interfaces/request-context.interface';
import { appLogger } from '../logging/logger';

@Catch()
@Injectable()
export class GlobalExceptionFilter implements ExceptionFilter {
  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<RequestWithContext>();
    // Multer báo file quá lớn bằng 413; client chat chỉ xử lý mã PAYLOAD_TOO_LARGE trong 400.
    const error =
      exception instanceof PayloadTooLargeException
        ? new BadRequestException({
            code: 'PAYLOAD_TOO_LARGE',
            message: 'Ảnh không được vượt quá 5MB',
          })
        : exception;
    const result = handleOriginHttpException(appLogger, error, {
      requestId: request.requestContext?.requestId,
      method: request.method,
      route: `${request.baseUrl ?? ''}${request.route?.path ?? ''}`,
    });

    this.adapterHost.httpAdapter.reply(
      http.getResponse(),
      result.body,
      result.statusCode,
    );
  }
}
