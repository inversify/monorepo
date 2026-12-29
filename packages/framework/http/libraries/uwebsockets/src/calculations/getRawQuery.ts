import { type HttpRequest } from 'uWebSockets.js';

/*
 * uWebSockets.js types declare `getQuery()` as a string, but it returns
 * `undefined` when the URL has no `?`.
 */
export function getRawQuery(request: HttpRequest): string {
  // oxlint-disable-next-line typescript/no-unnecessary-condition
  return request.getQuery() ?? '';
}
