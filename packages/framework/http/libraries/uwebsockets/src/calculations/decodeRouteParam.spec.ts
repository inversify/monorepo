import { beforeAll, describe, expect, it } from 'vitest';

import { BadRequestHttpResponse } from '@inversifyjs/http-core';

import { decodeRouteParam } from './decodeRouteParam.js';

describe(decodeRouteParam, () => {
  describe.each<[string, string, string]>([
    ['with no encoded characters', 'user-1', 'user-1'],
    ['with encoded characters', 'John%20Doe%2F%C3%B1', 'John Doe/ñ'],
    ['with an encoded percent sign', '100%2525', '100%25'],
  ])(
    'having a value %s',
    (_: string, valueFixture: string, expected: string) => {
      describe('when called', () => {
        let result: unknown;

        beforeAll(() => {
          result = decodeRouteParam('name', valueFixture);
        });

        it('should return the decoded value', () => {
          expect(result).toBe(expected);
        });
      });
    },
  );

  describe('having a malformed value', () => {
    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        try {
          decodeRouteParam('name', '%E0%A4%A');
        } catch (error: unknown) {
          result = error;
        }
      });

      it('should throw a BadRequestHttpResponse', () => {
        expect(result).toBeInstanceOf(BadRequestHttpResponse);
        expect((result as BadRequestHttpResponse).message).toBe(
          'Route parameter "name" is not properly encoded',
        );
      });
    });
  });
});
