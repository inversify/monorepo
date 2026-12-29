import { beforeAll, describe, expect, it, vitest } from 'vitest';

import { type HttpRequest } from 'uWebSockets.js';

import { getRawQuery } from './getRawQuery.js';

describe(getRawQuery, () => {
  describe.each<[string, string | undefined, string]>([
    ['with a query string', 'first=1', 'first=1'],
    ['with an empty query string', '', ''],
    ['with no query string', undefined, ''],
  ])(
    'having a request %s',
    (_: string, queryFixture: string | undefined, expected: string) => {
      describe('when called', () => {
        let result: unknown;

        beforeAll(() => {
          const requestMock: HttpRequest = {
            getQuery: vitest.fn().mockReturnValue(queryFixture),
          } as unknown as HttpRequest;

          result = getRawQuery(requestMock);
        });

        it('should return a string', () => {
          expect(result).toBe(expected);
        });
      });
    },
  );
});
