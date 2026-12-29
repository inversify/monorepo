import { BadRequestHttpResponse } from '@inversifyjs/http-core';

/*
 * uWebSockets.js returns route params as they are in the URL.
 */
export function decodeRouteParam(name: string, value: string): string {
  try {
    return decodeURIComponent(value);
  } catch (error: unknown) {
    const errorMessage: string = `Route parameter "${name}" is not properly encoded`;

    throw new BadRequestHttpResponse(errorMessage, errorMessage, {
      cause: error,
    });
  }
}
