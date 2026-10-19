import { HttpService } from '@nestjs/axios';
import {
  BadGatewayException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { AxiosError, type AxiosResponse } from 'axios';
import { from, of, throwError } from 'rxjs';

import type { StructuredLoggerService } from '../../common/logging/structured-logger.service';
import { UserClientService } from './user-client.service';

describe('Chat UserClientService', () => {
  const httpGet = jest.fn();
  const httpPost = jest.fn();
  const logInfo = jest.fn();
  const logWarn = jest.fn();
  const httpService = {
    get: httpGet,
    post: httpPost,
  } as unknown as HttpService;
  const config = {
    get: jest.fn((key: string) => {
      if (key === 'USER_SERVICE') return 'http://user:5000/';
      if (key === 'USER_SERVICE_TIMEOUT_MS') return '1400';
      return undefined;
    }),
  } as unknown as ConfigService;
  const logger = {
    info: logInfo,
    warn: logWarn,
    error: jest.fn(),
  } as unknown as StructuredLoggerService;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('forward request-id và timeout khi lấy user', async () => {
    httpGet.mockReturnValue(
      of({ status: 200, data: { _id: 'user-id' } } as AxiosResponse),
    );
    const service = new UserClientService(httpService, config, logger);

    await expect(service.getUser('user/id', 'req-chat-1')).resolves.toEqual({
      _id: 'user-id',
    });

    expect(httpGet).toHaveBeenCalledWith(
      'http://user:5000/api/user/internal/user%2Fid',
      {
        headers: { 'x-request-id': 'req-chat-1' },
        timeout: 1400,
      },
    );
    expect(logInfo).toHaveBeenCalledWith(
      'user_service_request_completed',
      expect.objectContaining({
        requestId: 'req-chat-1',
        statusCode: 200,
      }),
    );
  });

  it('batch lookup dùng public-batch và gửi một request-id', async () => {
    const users = [{ _id: 'user-1', username: 'one' }];
    httpPost.mockReturnValue(
      of({ status: 200, data: { users } } as AxiosResponse),
    );
    const service = new UserClientService(httpService, config, logger);

    await expect(
      service.getUsers(['user-1', 'user-2'], 'req-chat-batch'),
    ).resolves.toEqual(users);

    expect(httpPost).toHaveBeenCalledWith(
      'http://user:5000/api/user/internal/public-batch',
      { ids: ['user-1', 'user-2'] },
      {
        headers: { 'x-request-id': 'req-chat-batch' },
        timeout: 1400,
      },
    );
    expect(logInfo).toHaveBeenCalledWith(
      'user_service_request_completed',
      expect.objectContaining({
        requestId: 'req-chat-batch',
        operation: 'get_users',
        statusCode: 200,
        userCount: 1,
      }),
    );
  });

  it('coalesces only overlapping public-batch reads with the same ID list', async () => {
    const users = [{ _id: 'user-1', username: 'one' }];
    let resolveResponse!: (response: AxiosResponse) => void;
    httpPost.mockReturnValue(
      from(
        new Promise<AxiosResponse>((resolve) => {
          resolveResponse = resolve;
        }),
      ),
    );
    const service = new UserClientService(httpService, config, logger);

    const first = service.getUsers(['user-1', 'user-2'], 'req-chat-1');
    const second = service.getUsers(['user-1', 'user-2'], 'req-chat-2');
    expect(httpPost).toHaveBeenCalledTimes(1);

    resolveResponse({ status: 200, data: { users } } as AxiosResponse);
    await expect(Promise.all([first, second])).resolves.toEqual([users, users]);

    await service.getUsers(['user-1', 'user-2'], 'req-chat-3');
    expect(httpPost).toHaveBeenCalledTimes(2);
  });

  it('splits public-batch lookups at the service limit of 100 IDs', async () => {
    httpPost.mockImplementation((_url: string, body: { ids: string[] }) =>
      of({
        status: 200,
        data: { users: body.ids.map((_id) => ({ _id })) },
      } as AxiosResponse),
    );
    const service = new UserClientService(httpService, config, logger);
    const ids = Array.from({ length: 101 }, (_, index) => `user-${index}`);

    await expect(service.getUsers(ids)).resolves.toHaveLength(101);
    expect(httpPost).toHaveBeenCalledTimes(2);
    expect(httpPost).toHaveBeenNthCalledWith(
      1,
      'http://user:5000/api/user/internal/public-batch',
      { ids: ids.slice(0, 100) },
      { headers: undefined, timeout: 1400 },
    );
    expect(httpPost).toHaveBeenNthCalledWith(
      2,
      'http://user:5000/api/user/internal/public-batch',
      { ids: ['user-100'] },
      { headers: undefined, timeout: 1400 },
    );
  });

  it('map 404 upstream thành NotFoundException', async () => {
    httpGet.mockReturnValue(throwError(() => axiosError(404)));
    const service = new UserClientService(httpService, config, logger);

    await expect(service.getUser('missing', 'req-404')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('map 5xx upstream thành 503', async () => {
    httpGet.mockReturnValue(throwError(() => axiosError(500)));
    const service = new UserClientService(httpService, config, logger);

    await expect(service.getUser('user', 'req-500')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('map 4xx bất thường thành 502', async () => {
    httpGet.mockReturnValue(throwError(() => axiosError(401)));
    const service = new UserClientService(httpService, config, logger);

    await expect(service.getUser('user', 'req-401')).rejects.toBeInstanceOf(
      BadGatewayException,
    );
  });

  it('map timeout thành 503 và log request-id', async () => {
    const timeout = new AxiosError('timeout', 'ECONNABORTED');
    httpGet.mockReturnValue(throwError(() => timeout));
    const service = new UserClientService(httpService, config, logger);

    await expect(service.getUser('user', 'req-timeout')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(logWarn).toHaveBeenCalledWith(
      'user_service_unavailable',
      expect.objectContaining({
        requestId: 'req-timeout',
        operation: 'get_user',
        errorName: 'AxiosError',
      }),
    );
  });

  function axiosError(status: number): AxiosError {
    return new AxiosError(
      `upstream ${status}`,
      'ERR_BAD_RESPONSE',
      undefined,
      undefined,
      { status } as AxiosResponse,
    );
  }
});
