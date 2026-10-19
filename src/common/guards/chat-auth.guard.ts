import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';

import type { AuthenticatedUser } from '../interfaces/authenticated-user.interface';
import type { RequestWithContext } from '../interfaces/request-context.interface';
import { GatewaySignatureService } from '../security/gateway-signature.service';
import {
  decodeUserPayload,
  parseAuthenticatedUser,
} from '../utils/authenticated-user.util';

const headerText = (value: string | string[] | undefined) =>
  typeof value === 'string' ? value : undefined;

/** Nhận người dùng từ header đã ký của Gateway, hoặc từ Bearer JWT gửi thẳng tới Chat. */
@Injectable()
export class ChatAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly signatureService: GatewaySignatureService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<RequestWithContext>();
    const payload = headerText(request.headers['x-user-payload']);

    request.user = payload
      ? this.fromGateway(request, payload)
      : this.fromBearerToken(request);
    return true;
  }

  private fromGateway(
    request: RequestWithContext,
    payload: string,
  ): AuthenticatedUser {
    this.signatureService.assertTrusted({
      context: `${request.method.toUpperCase()}:${request.path}`,
      payload,
      requestId: headerText(request.headers['x-request-id']),
      signature: headerText(request.headers['x-user-signature']),
      timestamp: headerText(request.headers['x-user-timestamp']),
    });

    const user = decodeUserPayload(payload);
    if (!user) {
      throw new UnauthorizedException({
        message: 'Payload người dùng không hợp lệ',
      });
    }
    return user;
  }

  private fromBearerToken(request: RequestWithContext): AuthenticatedUser {
    const authHeader = request.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException({ message: 'Unauthorized' });
    }

    let decoded: Record<string, unknown>;
    try {
      decoded = this.jwtService.verify<Record<string, unknown>>(
        authHeader.slice(7),
        { secret: this.configService.get<string>('JWT_SECRET') },
      );
    } catch {
      throw new UnauthorizedException({ message: 'Unauthorized' });
    }

    const user = parseAuthenticatedUser(decoded.user ?? decoded);
    if (!user) {
      throw new UnauthorizedException({
        message: 'Token payload không hợp lệ',
      });
    }
    return user;
  }
}
