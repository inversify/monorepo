import { type Readable } from 'node:stream';
import { type URLSearchParamsIterator } from 'node:url';

import {
  buildNormalizedPath,
  type CustomParameterDecoratorHandlerOptions,
  handleMiddlewareList,
  HttpStatusCode,
  InversifyHttpAdapter,
  type MiddlewareHandler,
  RequestMethodParameterType,
  RequestMethodType,
  type RouterParams,
  routeValueMetadataSymbol,
} from '@inversifyjs/http-core';
import { type HttpInstrumentationContext } from '@inversifyjs/http-instrumentation-core';
import { type Container } from 'inversify';
import { message } from 'statuses';
import {
  App,
  getParts,
  type HttpRequest,
  type HttpResponse,
  type RecognizedString,
  type TemplatedApp,
} from 'uWebSockets.js';

import { pipeStreamOverResponse } from '../actions/pipeStreamOverResponse.js';
import { decodeRouteParam } from '../calculations/decodeRouteParam.js';
import { getClassMethodRequestTransformerList } from '../calculations/getClassMethodRequestTransformerList.js';
import { getClassRequestTransformerList } from '../calculations/getClassRequestTransformerList.js';
import { getRawQuery } from '../calculations/getRawQuery.js';
import { getRouteParamNameList } from '../calculations/getRouteParamNameList.js';
import { abortedSymbol } from '../data/abortedSymbol.js';
import { routeParamNameListSymbol } from '../data/routeParamNameListSymbol.js';
import {
  bindUwsHttpResponseStream,
  finishUwsHttpRequestObservation,
  markUwsHttpResponseStreamPending,
  recordUwsHttpHeader,
  recordUwsHttpStatus,
  startUwsHttpRequestObservation,
} from '../instrumentation/actions/uwsHttpRequestObservation.js';
import { type CustomHttpRequest } from '../models/CustomHttpRequest.js';
import { type CustomHttpResponse } from '../models/CustomHttpResponse.js';
import { type RequestTransformer } from '../models/RequestTransformer.js';
import { type UwebSocketsHttpAdapterOptions } from '../models/UwebSocketsHttpAdapterOptions.js';

const ADAPTER_ID: unique symbol = Symbol.for(
  '@inversifyjs/http-uwebsockets/InversifyUwebSocketsHttpAdapter',
);

export class InversifyUwebSocketsHttpAdapter extends InversifyHttpAdapter<
  HttpRequest,
  HttpResponse,
  () => void,
  void,
  UwebSocketsHttpAdapterOptions,
  TemplatedApp
> {
  public readonly id: symbol = ADAPTER_ID;

  #globalPreHandlerMiddlewareList: MiddlewareHandler<
    HttpRequest,
    HttpResponse,
    () => void,
    void
  >[] = [];

  readonly #requestTransformerOptions: CustomParameterDecoratorHandlerOptions<
    HttpRequest,
    HttpResponse
  >;

  constructor(
    container: Container,
    httpAdapterOptions?: UwebSocketsHttpAdapterOptions,
    customApp?: TemplatedApp,
  ) {
    super(
      container,
      {
        instrumentation: [],
        logger: true,
      },
      httpAdapterOptions,
      [RequestMethodParameterType.Body],
      customApp,
    );

    this.#requestTransformerOptions = {
      getBody: this._getBody.bind(this),
      getCookies: this._getCookies.bind(this),
      getHeaders: this._getHeaders.bind(this),
      getMethod: this._getMethod.bind(this),
      getParams: this._getParams.bind(this),
      getQuery: this._getQuery.bind(this),
      getUrl: this._getUrl.bind(this),
      setHeader: this._setHeader.bind(this),
      setStatus: this._setStatus.bind(this),
    };
  }

  protected _buildApp(customApp: TemplatedApp | undefined): TemplatedApp {
    return customApp ?? App();
  }

  protected _buildRouter(
    routerParams: RouterParams<HttpRequest, HttpResponse, () => void, void>,
  ): void {
    for (const routeParams of routerParams.routeParamsList) {
      const orderedHandlers: MiddlewareHandler<
        HttpRequest,
        HttpResponse,
        () => void,
        void
      >[] = [
        ...this.#globalPreHandlerMiddlewareList,
        ...routeParams.preHandlerMiddlewareList,
        ...routeParams.guardList,
        routeParams.handler,
        ...routeParams.postHandlerMiddlewareList,
      ];

      const routePath: string = buildNormalizedPath(
        `${routerParams.path}${routeParams.path}`,
      );

      const routeParamNameList: string[] = getRouteParamNameList(routePath);

      const handleMiddlewares: (
        request: HttpRequest,
        response: HttpResponse,
      ) => Promise<void> = handleMiddlewareList(orderedHandlers);

      const requestTransformerList: RequestTransformer<
        HttpRequest,
        HttpResponse
      >[] = [
        ...getClassRequestTransformerList(routerParams.target),
        ...getClassMethodRequestTransformerList(
          routerParams.target,
          routeParams.methodKey,
        ),
      ];

      if (requestTransformerList.length === 0) {
        this.#getAppRouteHandler(routeParams.requestMethodType)(
          routePath,
          async (res: HttpResponse, req: HttpRequest): Promise<void> =>
            this.#runRequest(res, req, async (): Promise<void> => {
              (req as CustomHttpRequest)[routeParamNameListSymbol] =
                routeParamNameList;

              await handleMiddlewares(req, res);
            }),
        );
      } else {
        this.#getAppRouteHandler(routeParams.requestMethodType)(
          routePath,
          async (res: HttpResponse, req: HttpRequest): Promise<void> =>
            this.#runRequest(res, req, async (): Promise<void> => {
              (req as CustomHttpRequest)[routeParamNameListSymbol] =
                routeParamNameList;

              let request: HttpRequest = req;

              try {
                for (const requestTransformer of requestTransformerList) {
                  request = await requestTransformer(
                    request,
                    res,
                    this.#requestTransformerOptions,
                  );

                  // Transformers may return a different request object.
                  (request as CustomHttpRequest)[routeParamNameListSymbol] =
                    routeParamNameList;
                }
              } catch (error: unknown) {
                await routeParams.handleError(request, res, error);

                return;
              }

              await handleMiddlewares(request, res);
            }),
        );
      }
    }

    if (this.#globalPreHandlerMiddlewareList.length > 0) {
      const handleMiddlewares: (
        request: HttpRequest,
        response: HttpResponse,
      ) => Promise<void> = handleMiddlewareList(
        this.#globalPreHandlerMiddlewareList,
      );

      this._app.any(
        '/*',
        async (res: HttpResponse, req: HttpRequest): Promise<void> =>
          this.#runRequest(res, req, async (): Promise<void> => {
            await handleMiddlewares(req, res);

            if ((res as CustomHttpResponse)[abortedSymbol] !== true) {
              recordUwsHttpStatus(res, HttpStatusCode.NOT_FOUND);
              res.cork((): void => {
                res.writeStatus('404 Not Found');
                res.end();
              });
            }
          }),
      );
    }
  }

  protected _applyGlobalPreHandlerMiddlewareList(
    handlerList: MiddlewareHandler<
      HttpRequest,
      HttpResponse,
      () => void,
      void
    >[],
  ): void {
    this.#globalPreHandlerMiddlewareList = handlerList;
  }

  protected _replyJson(
    _request: HttpRequest,
    response: HttpResponse,
    value?: object,
  ): void {
    if ((response as CustomHttpResponse)[abortedSymbol] !== true) {
      response.cork((): void => {
        response.end(JSON.stringify(value));
      });
    }
  }

  protected _replyText(
    _request: HttpRequest,
    response: HttpResponse,
    value?: string,
  ): void {
    if ((response as CustomHttpResponse)[abortedSymbol] !== true) {
      response.cork((): void => {
        response.end(value);
      });
    }
  }

  protected _replyStream(
    _request: HttpRequest,
    response: HttpResponse,
    stream: Readable,
  ): void {
    markUwsHttpResponseStreamPending(response);
    pipeStreamOverResponse(
      response,
      stream,
      this.httpAdapterOptions.logger === false ? undefined : this._logger,
    );
  }

  protected _sendBodySeparator(
    _request: HttpRequest,
    response: HttpResponse,
  ): void {
    response.cork((): void => {
      response.beginWrite();
    });
  }

  protected _setStatus(
    _request: HttpRequest,
    response: HttpResponse,
    statusCode: HttpStatusCode,
  ): void {
    recordUwsHttpStatus(response, statusCode);
    response.cork((): void => {
      response.writeStatus(
        `${statusCode.toString()} ${getStatusMessage(statusCode)}`,
      );
    });
  }

  protected _setHeader(
    _request: HttpRequest,
    response: HttpResponse,
    key: string,
    value: string,
  ): void {
    recordUwsHttpHeader(response, key, value);
    response.cork((): void => {
      response.writeHeader(key, value);
    });
  }

  protected override _getRouteValueMetadataHandler(
    routeValueMetadataMap: Map<string | symbol, unknown>,
  ):
    | MiddlewareHandler<HttpRequest, HttpResponse, () => void, void>
    | undefined {
    if (routeValueMetadataMap.size === 0) {
      return undefined;
    }

    return (
      request: HttpRequest,
      _response: HttpResponse,
      next: () => void,
    ): void => {
      (
        request as HttpRequest & {
          [routeValueMetadataSymbol]?:
            | Map<string | symbol, unknown>
            | undefined;
        }
      )[routeValueMetadataSymbol] = routeValueMetadataMap;

      next();
    };
  }

  protected async _getBody(
    request: HttpRequest,
    response: HttpResponse,
    parameterName?: string,
  ): Promise<unknown> {
    const contentTypeHeader: string = request.getHeader('content-type');

    const body: unknown = await this.#parseBody(contentTypeHeader, response);

    if (parameterName === undefined) {
      return body;
    }

    if (!(parameterName in (body as Record<string, unknown>))) {
      throw new Error(`Body parameter '${parameterName}' not found.`);
    }

    return (body as Record<string, unknown>)[parameterName];
  }

  protected _getMethod(request: HttpRequest): string {
    return request.getMethod().toUpperCase();
  }

  protected _getUrl(request: HttpRequest): string {
    const query: string = getRawQuery(request);

    return query === '' ? request.getUrl() : `${request.getUrl()}?${query}`;
  }

  protected _getParams(request: HttpRequest): Record<string, string>;
  protected _getParams(
    request: HttpRequest,
    parameterName: string,
  ): string | undefined;
  protected _getParams(
    request: HttpRequest,
    parameterName?: string,
  ): Record<string, string> | string | undefined {
    return parameterName === undefined
      ? this.#parseParams(request)
      : this.#parseParam(request, parameterName);
  }

  protected _getQuery(request: HttpRequest): Record<string, unknown>;
  protected _getQuery(request: HttpRequest, parameterName: string): unknown;
  protected _getQuery(request: HttpRequest, parameterName?: string): unknown {
    return parameterName === undefined
      ? this.#parseQuery(request)
      : request.getQuery(parameterName);
  }

  protected _getHeaders(
    request: HttpRequest,
  ): Record<string, string | string[] | undefined>;
  protected _getHeaders(
    request: HttpRequest,
    parameterName: string,
  ): string | string[] | undefined;
  protected _getHeaders(
    request: HttpRequest,
    parameterName?: string,
  ):
    | Record<string, string | string[] | undefined>
    | string
    | string[]
    | undefined {
    return parameterName === undefined
      ? this.#parseHeaders(request)
      : request.getHeader(parameterName);
  }

  protected _getCookies(
    request: HttpRequest,
    _response: HttpResponse,
    parameterName?: string,
  ): unknown {
    const cookies: Record<string, string> = this.#parseCookies(request);

    return parameterName === undefined ? cookies : cookies[parameterName];
  }

  async #runRequest(
    response: HttpResponse,
    request: HttpRequest,
    operation: () => Promise<void>,
  ): Promise<void> {
    const instrumentation: HttpInstrumentationContext | undefined =
      this._httpInstrumentation;

    if (instrumentation === undefined) {
      response.onAborted((): void => {
        (response as CustomHttpResponse)[abortedSymbol] = true;
      });
      await operation();

      return;
    }

    const observation: ReturnType<typeof startUwsHttpRequestObservation> =
      startUwsHttpRequestObservation(request, response, instrumentation);

    bindUwsHttpResponseStream(response, (aborted: boolean): void => {
      finishUwsHttpRequestObservation(
        request,
        response,
        observation,
        instrumentation,
        aborted,
      );
    });

    response.onAborted((): void => {
      (response as CustomHttpResponse)[abortedSymbol] = true;
      finishUwsHttpRequestObservation(
        request,
        response,
        observation,
        instrumentation,
        true,
      );
    });

    try {
      await operation();
    } finally {
      finishUwsHttpRequestObservation(
        request,
        response,
        observation,
        instrumentation,
        (response as CustomHttpResponse)[abortedSymbol] === true,
      );
    }
  }

  #getAppRouteHandler(
    requestMethodType: RequestMethodType,
  ): (
    pattern: RecognizedString,
    handler: (res: HttpResponse, req: HttpRequest) => void | Promise<void>,
  ) => TemplatedApp {
    switch (requestMethodType) {
      case RequestMethodType.All:
        return this._app.any.bind(this._app);
      case RequestMethodType.Delete:
        return this._app.del.bind(this._app);
      case RequestMethodType.Get:
        return this._app.get.bind(this._app);
      case RequestMethodType.Head:
        return this._app.head.bind(this._app);
      case RequestMethodType.Options:
        return this._app.options.bind(this._app);
      case RequestMethodType.Patch:
        return this._app.patch.bind(this._app);
      case RequestMethodType.Post:
        return this._app.post.bind(this._app);
      case RequestMethodType.Put:
        return this._app.put.bind(this._app);
    }
  }

  async #parseBody(
    contentTypeHeader: string,
    response: HttpResponse,
  ): Promise<unknown> {
    return new Promise<unknown>(
      (
        resolve: (value: unknown) => void,
        reject: (reason?: unknown) => void,
      ) => {
        const chunks: Buffer[] = [];
        let totalLength: number = 0;

        response.onAborted(() => {
          (response as CustomHttpResponse)[abortedSymbol] = true;
          reject(new Error('Request aborted'));
        });

        response.onData((chunk: ArrayBuffer, isLast: boolean) => {
          const curBuf: Buffer<ArrayBuffer> = Buffer.from(chunk);
          chunks.push(curBuf);
          totalLength += curBuf.length;

          if (isLast) {
            const buffer: Buffer = Buffer.concat(chunks, totalLength);

            try {
              resolve(this.#parseStringifiedBody(contentTypeHeader, buffer));
            } catch (error: unknown) {
              reject(
                new Error('Failed to parse request body', {
                  cause: error,
                }),
              );
            }
          }
        });
      },
    );
  }

  #parseContentType(contentTypeHeader: string): string | undefined {
    const [contentType]: string[] = contentTypeHeader.split(';');

    if (contentType === undefined) {
      return contentType;
    }

    const normalizedContentType: string = contentType.trim().toLowerCase();

    return normalizedContentType === '' ? undefined : normalizedContentType;
  }

  #parseStringifiedBody(contentTypeHeader: string, buffer: Buffer): unknown {
    const contentType: string | undefined =
      this.#parseContentType(contentTypeHeader);

    switch (contentType) {
      case 'application/json':
        return JSON.parse(buffer.toString());
      case 'application/x-www-form-urlencoded':
        return this.#parseUrlEncodedBody(buffer.toString());
      case 'multipart/form-data':
        return getParts(buffer, contentTypeHeader);
      default:
        return buffer.toString();
    }
  }

  #parseCookies(request: HttpRequest): Record<string, string> {
    const cookieHeader: string = request.getHeader('cookie');

    if (cookieHeader === '') {
      return {};
    }

    const cookies: Record<string, string> = {};

    for (const cookie of cookieHeader.split(';')) {
      const [name, ...rest]: string[] = cookie.split('=');
      const value: string = rest.join('=').trim();

      if (name !== undefined) {
        cookies[name.trim()] = decodeURIComponent(value);
      }
    }

    return cookies;
  }

  #parseHeaders(request: HttpRequest): Record<string, string> {
    const headers: Record<string, string> = {};
    request.forEach((key: string, value: string) => {
      headers[key] = value;
    });
    return headers;
  }

  #parseParam(request: HttpRequest, parameterName: string): string | undefined {
    const param: string | undefined = request.getParameter(parameterName);

    return param === undefined
      ? undefined
      : decodeRouteParam(parameterName, param);
  }

  #parseParams(request: HttpRequest): Record<string, string> {
    const params: Record<string, string> = Object.create(null) as Record<
      string,
      string
    >;
    const missingParamNameList: string[] = [];

    for (const paramName of (request as CustomHttpRequest)[
      routeParamNameListSymbol
    ] ?? []) {
      const param: string | undefined = this.#parseParam(request, paramName);

      if (param === undefined) {
        missingParamNameList.push(paramName);
      } else {
        params[paramName] = param;
      }
    }

    if (missingParamNameList.length > 0) {
      throw new Error(
        `Unable to get all route parameters, missing: ${missingParamNameList.join(', ')}. If the route uses @CaptureRequestValues(), include every route parameter in its "params" option.`,
      );
    }

    return params;
  }

  #parseQuery(request: HttpRequest): Record<string, string | string[]> {
    const queryEntries: URLSearchParamsIterator<[string, string]> =
      new URLSearchParams(getRawQuery(request)).entries();

    const result: Record<string, string | string[]> = Object.create(
      null,
    ) as Record<string, string | string[]>;

    for (const [key, value] of queryEntries) {
      if (result[key] !== undefined) {
        if (Array.isArray(result[key])) {
          result[key].push(value);
        } else {
          result[key] = [result[key], value];
        }
      } else {
        result[key] = value;
      }
    }

    return result;
  }

  #parseUrlEncodedBody(
    stringifiedBody: string,
  ): Record<string, string | string[]> {
    const urlSearchParams: URLSearchParams = new URLSearchParams(
      stringifiedBody,
    );
    const parsedBody: Record<string, string | string[]> = {};

    urlSearchParams.forEach((value: string, key: string) => {
      const existingValue: string | string[] | undefined = Object.hasOwn(
        parsedBody,
        key,
      )
        ? parsedBody[key]
        : undefined;

      if (existingValue === undefined) {
        Object.defineProperty(parsedBody, key, {
          configurable: true,
          enumerable: true,
          value,
          writable: true,
        });
      } else {
        if (Array.isArray(existingValue)) {
          existingValue.push(value);
        } else {
          parsedBody[key] = [existingValue, value];
        }
      }
    });

    return parsedBody;
  }
}

function getStatusMessage(statusCode: number): string {
  const statusMessage: string | undefined = message[statusCode];

  if (statusMessage === undefined) {
    throw new Error(`invalid status code: ${statusCode.toString()}`);
  }

  return statusMessage;
}
