import { beforeAll, describe, expect, it } from 'vitest';

import { getRouteParamNameList } from './getRouteParamNameList.js';

describe(getRouteParamNameList, () => {
  describe.each<[string, string, string[]]>([
    ['with no params', '/users', []],
    ['with a wildcard', '/users/*', []],
    ['with a param', '/users/:userId', ['userId']],
    [
      'with many params',
      '/stores/:storeId/users/:userId/profile',
      ['storeId', 'userId'],
    ],
  ])(
    'having a route path %s',
    (_: string, routePathFixture: string, expected: string[]) => {
      describe('when called', () => {
        let result: unknown;

        beforeAll(() => {
          result = getRouteParamNameList(routePathFixture);
        });

        it('should return the param names', () => {
          expect(result).toStrictEqual(expected);
        });
      });
    },
  );
});
