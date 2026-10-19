import { HttpException } from '@nestjs/common';

import type { StructuredLoggerService } from '../../common/logging/structured-logger.service';
import { toError } from '../../common/utils/error.util';

export function logUserLookupFailure(
  logger: StructuredLoggerService,
  event: string,
  userId: string,
  error: unknown,
  requestId?: string,
  chatId?: string,
): void {
  logger.warn(event, {
    requestId,
    chatId,
    userId,
    statusCode: error instanceof HttpException ? error.getStatus() : 502,
    errorName: toError(error).name,
  });
}
