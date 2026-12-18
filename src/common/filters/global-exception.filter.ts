import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  Injectable,
  PayloadTooLargeException,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { handleOriginHttpException } from '@nrapp/observability';

import { AppException } from '../errors/app.exception';
import type { RequestWithContext } from '../interfaces/request-context.interface';
import { appLogger } from '../logging/logger';

@Catch()
@Injectable()
export class GlobalExceptionFilter implements ExceptionFilter {
  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<RequestWithContext>();
    // Multer báo file quá lớn bằng câu tiếng Anh "File too large"; ở Chat file duy nhất là ảnh.
    const error =
      exception instanceof PayloadTooLargeException
        ? new AppException('IMAGE_TOO_LARGE')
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
