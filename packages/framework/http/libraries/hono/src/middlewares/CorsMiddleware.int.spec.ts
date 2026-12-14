import { beforeAll, describe, expect, it } from 'vitest';

import { ApplyMiddleware, Controller, Get, Post } from '@inversifyjs/http-core';
import { type Context, Hono } from 'hono';
import {
  type ClientRequest,
  type ClientRequestOptions,
  type ClientResponse,
} from 'hono/client';
import { testClient } from 'hono/testing';
import { type BlankEnv } from 'hono/types';
import { type ContentfulStatusCode } from 'hono/utils/http-status';
import { Container } from 'inversify';

import { InversifyHonoHttpAdapter } from '../adapter/InversifyHonoHttpAdapter.js';
import { Context as HonoContext } from '../index.js';
import { CorsMiddleware } from './CorsMiddleware.js';

type TestClientResponse = ClientResponse<unknown>;

interface TestClient {
  messages: ClientRequest<
    string,
    string,
    {
      $get: {
        input: object;
        output: {
          query: string | undefined;
          results: string[];
        };
        outputFormat: 'json';
        status: ContentfulStatusCode;
      };
    }
  >;
}

describe(CorsMiddleware, () => {
  let testClientObject: TestClient;

  beforeAll(async () => {
    @ApplyMiddleware(CorsMiddleware)
    @Controller('/messages')
    class MessageController {
      @Get()
      public async getMessages(
        @HonoContext()
        ctx: Context,
      ): Promise<Response> {
        return ctx.json({ message: 'Hello, World!' });
      }
    }

    const container: Container = new Container();
    container
      .bind(CorsMiddleware)
      .toResolvedValue(
        () =>
          new CorsMiddleware({
            allowHeaders: ['Content-Type', 'Authorization'],
            allowMethods: ['GET', 'POST'],
            credentials: true,
            origin: 'https://example.com',
          }),
      )
      .inSingletonScope();
    container.bind(MessageController).toSelf().inSingletonScope();

    const inversifyHonoHttpAdapter: InversifyHonoHttpAdapter =
      new InversifyHonoHttpAdapter(container, {
        logger: true,
      });

    testClientObject = testClient<
      Hono<
        BlankEnv,
        {
          '/messages': {
            $get: {
              input: object;
              output: {
                query: string | undefined;
                results: string[];
              };
              outputFormat: 'json';
              status: ContentfulStatusCode;
            };
          };
        },
        '/'
      >
    >(await inversifyHonoHttpAdapter.build());
  });

  describe('execute', () => {
    describe('having a valid CORS request', () => {
      let optionsFixture: ClientRequestOptions<unknown>;

      beforeAll(() => {
        optionsFixture = {
          headers: {
            'Content-Type': 'application/json',
            Origin: 'https://example.com',
          },
        };
      });

      describe('when called', () => {
        let response: TestClientResponse;

        beforeAll(async () => {
          response = await testClientObject.messages.$get(
            undefined,
            optionsFixture,
          );
        });

        it('should return a response with expected headers', async () => {
          expect(response.headers.get('Access-Control-Allow-Origin')).toBe(
            'https://example.com',
          );
          expect(response.headers.get('Access-Control-Allow-Credentials')).toBe(
            'true',
          );
          expect(response.status).toBe(200);
          await expect(response.json()).resolves.toStrictEqual({
            message: 'Hello, World!',
          });
        });
      });
    });

    describe('having a non valid CORS request', () => {
      let optionsFixture: ClientRequestOptions<unknown>;

      beforeAll(() => {
        optionsFixture = {
          headers: {
            'Content-Type': 'application/json',
            Origin: 'https://wrong-example.com',
          },
        };
      });

      describe('when called', () => {
        let response: TestClientResponse;

        beforeAll(async () => {
          response = await testClientObject.messages.$get(
            undefined,
            optionsFixture,
          );
        });

        it('should return a response with expected headers', async () => {
          expect(
            response.headers.get('Access-Control-Allow-Origin'),
          ).toBeNull();
          expect(response.headers.get('Access-Control-Allow-Credentials')).toBe(
            'true',
          );
          expect(response.status).toBe(200);
          await expect(response.json()).resolves.toStrictEqual({
            message: 'Hello, World!',
          });
        });
      });
    });
    describe('having a CORS preflight request and a global CorsMiddleware', () => {
      let app: Hono;

      beforeAll(async () => {
        @Controller('/users')
        class UsersController {
          @Post()
          public create(): string {
            return 'created';
          }
        }

        const container: Container = new Container();
        container
          .bind(CorsMiddleware)
          .toConstantValue(
            new CorsMiddleware({ origin: ['http://localhost:3000'] }),
          );
        container.bind(UsersController).toSelf().inSingletonScope();

        app = new Hono();

        const inversifyHonoHttpAdapter: InversifyHonoHttpAdapter =
          new InversifyHonoHttpAdapter(
            container,
            {
              logger: false,
            },
            app,
          );

        inversifyHonoHttpAdapter.applyGlobalMiddleware(CorsMiddleware);

        await inversifyHonoHttpAdapter.build();
      });

      describe('when called', () => {
        let response: Response;

        beforeAll(async () => {
          response = await app.request('/users', {
            headers: {
              'Access-Control-Request-Method': 'POST',
              Origin: 'http://localhost:3000',
            },
            method: 'OPTIONS',
          });
        });

        it('should answer the preflight request', () => {
          expect(response.status).toBe(204);
          expect(response.headers.get('Access-Control-Allow-Origin')).toBe(
            'http://localhost:3000',
          );
          expect(
            response.headers.get('Access-Control-Allow-Methods'),
          ).not.toBeNull();
        });
      });
    });
  });
});
