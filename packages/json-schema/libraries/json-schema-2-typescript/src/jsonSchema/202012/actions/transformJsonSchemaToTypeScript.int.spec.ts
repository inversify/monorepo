import { beforeAll, describe, expect, it } from 'vitest';

import {
  type JsonSchema,
  type JsonSchemaObject,
} from '@inversifyjs/json-schema-types/2020-12';
import { JsonSchemaResolver } from '@inversifyjs/json-schema-utils/2020-12';
import { createFileSystem } from 'typescript/fs';
import {
  API,
  flattenDiagnosticMessage,
  ModuleKind,
  ScriptTarget,
  type Diagnostic,
  type Program,
  type RawCompilerOptions,
  type Snapshot,
} from 'typescript/sync';

import {
  type TransformJsonSchemaContext,
  transformJsonSchemaToTypeScript,
} from '../index.js';

const generatedFileName: string = '/generated.ts';

let api: API | undefined;

function getTypeScriptApi(): API {
  api ??= new API();

  return api;
}

function generateTransformJsonSchemaContext(
  schemas: JsonSchema[] = [],
): TransformJsonSchemaContext {
  const schemaById: Map<string, JsonSchema> = new Map();

  for (const schema of schemas) {
    if (typeof schema === 'object' && schema.$id !== undefined) {
      schemaById.set(schema.$id, schema);
    }
  }

  return {
    resolver: new JsonSchemaResolver((id: string) => schemaById.get(id)),
  };
}

function getTypeScriptDiagnosticMessages(
  source: string,
  exactOptionalPropertyTypes: boolean = true,
): string[] {
  const compilerOptions: RawCompilerOptions = {
    exactOptionalPropertyTypes,
    module: ModuleKind.ESNext,
    noEmit: true,
    noLib: true,
    strict: true,
    target: ScriptTarget.ESNext,
  };
  const snapshot: Snapshot = getTypeScriptApi().createSnapshot({
    createPrograms: [
      {
        compilerOptions,
        rootFiles: [generatedFileName],
      },
    ],
    fileSystem: createFileSystem([[generatedFileName, source]]),
  });

  try {
    const program: Program | undefined =
      snapshot.operation.createdPrograms?.[0];

    if (program === undefined) {
      throw new Error(
        'Expected a TypeScript program for the generated source.',
      );
    }

    return [
      ...program.getSyntacticDiagnostics(generatedFileName),
      ...program.getSemanticDiagnostics(generatedFileName),
    ].map((diagnostic: Diagnostic) =>
      flattenDiagnosticMessage(diagnostic, '\n'),
    );
  } finally {
    snapshot.dispose();
  }
}

describe(transformJsonSchemaToTypeScript, () => {
  describe.each<[string, JsonSchema, string]>([
    ['an empty schema', {}, 'export type Root = unknown;'],
    ['a true schema', true, 'export type Root = unknown;'],
    ['a false schema', false, 'export type Root = never;'],
    ['a string schema', { type: 'string' }, 'export type Root = string;'],
    ['a number schema', { type: 'number' }, 'export type Root = number;'],
    ['an integer schema', { type: 'integer' }, 'export type Root = number;'],
    ['a boolean schema', { type: 'boolean' }, 'export type Root = boolean;'],
    ['a null schema', { type: 'null' }, 'export type Root = null;'],
    ['an object schema', { type: 'object' }, 'export type Root = object;'],
    ['an array schema', { type: 'array' }, 'export type Root = unknown[];'],
    [
      'a nullable string schema',
      { type: ['string', 'null'] },
      'export type Root = string | null;',
    ],
    [
      'an array schema with string items',
      {
        items: {
          type: 'string',
        },
        type: 'array',
      },
      'export type Root = string[];',
    ],
    [
      'an array schema with boolean items',
      {
        items: false,
        type: 'array',
      },
      'export type Root = [];',
    ],
    [
      'an array schema with unconstrained items',
      {
        items: true,
        type: 'array',
      },
      'export type Root = unknown[];',
    ],
    [
      'an array schema with nested array items',
      {
        items: {
          items: {
            type: 'number',
          },
          type: 'array',
        },
        type: 'array',
      },
      'export type Root = number[][];',
    ],
    [
      'an array schema with union items',
      {
        items: {
          type: ['string', 'number'],
        },
        type: 'array',
      },
      'export type Root = (string | number)[];',
    ],
    [
      'an array schema with object items',
      {
        items: {
          properties: {
            id: {
              type: 'string',
            },
          },
          required: ['id'],
          type: 'object',
        },
        type: 'array',
      },
      'export type Root = { id: string }[];',
    ],
    [
      'an items schema without a type keyword',
      {
        items: {
          type: 'string',
        },
      },
      'export type Root = string[] | boolean | number | null | object | string;',
    ],
    [
      'an object schema with items',
      {
        items: {
          type: 'string',
        },
        type: 'object',
      },
      'export type Root = object;',
    ],
    [
      'a nullable array schema with string items',
      {
        items: {
          type: 'string',
        },
        type: ['array', 'null'],
      },
      'export type Root = string[] | null;',
    ],
    [
      'a titled nullable array schema with string items',
      {
        items: {
          type: 'string',
        },
        title: 'Names',
        type: ['array', 'null'],
      },
      'export type Names = string[] | null;',
    ],
    [
      'an allOf items schema and a nullable array type',
      {
        allOf: [
          {
            items: {
              type: 'string',
            },
          },
          {
            type: ['array', 'null'],
          },
        ],
      },
      'export type Root = string[] | null;',
    ],
    [
      'a nullable array schema with union items',
      {
        items: {
          type: ['string', 'number'],
        },
        type: ['array', 'null'],
      },
      'export type Root = (string | number)[] | null;',
    ],
    [
      'a titled array schema',
      {
        items: {
          type: 'string',
        },
        title: 'Names',
        type: 'array',
      },
      'export type Names = string[];',
    ],
    [
      'an array schema with titled object items',
      {
        items: {
          properties: {
            id: {
              type: 'string',
            },
          },
          required: ['id'],
          title: 'User',
          type: 'object',
        },
        type: 'array',
      },
      'export type User = { id: string };\nexport type Root = User[];',
    ],
    [
      'an array schema with prefixItems',
      {
        prefixItems: [
          {
            type: 'string',
          },
          {
            type: 'number',
          },
        ],
        type: 'array',
      },
      'export type Root = [] | [string] | [string, number, ...unknown[]];',
    ],
    [
      'an array schema with prefixItems and items false',
      {
        items: false,
        prefixItems: [
          {
            type: 'string',
          },
          {
            type: 'number',
          },
        ],
        type: 'array',
      },
      'export type Root = [] | [string] | [string, number];',
    ],
    [
      'an array schema with prefixItems, items false and minItems',
      {
        items: false,
        minItems: 2,
        prefixItems: [
          {
            type: 'string',
          },
          {
            type: 'number',
          },
        ],
        type: 'array',
      },
      'export type Root = [string, number];',
    ],
    [
      'an array schema with prefixItems, items false and maxItems',
      {
        items: false,
        maxItems: 1,
        prefixItems: [
          {
            type: 'string',
          },
          {
            type: 'number',
          },
        ],
        type: 'array',
      },
      'export type Root = [] | [string];',
    ],
    [
      'an array schema with prefixItems and items',
      {
        items: {
          type: 'boolean',
        },
        prefixItems: [
          {
            type: 'string',
          },
          {
            type: 'number',
          },
        ],
        type: 'array',
      },
      'export type Root = [] | [string] | [string, number, ...boolean[]];',
    ],
    [
      'an array schema with prefixItems, items and minItems greater than the prefix length',
      {
        items: {
          type: 'boolean',
        },
        minItems: 3,
        prefixItems: [
          {
            type: 'string',
          },
          {
            type: 'number',
          },
        ],
        type: 'array',
      },
      'export type Root = [string, number, boolean, ...boolean[]];',
    ],
    [
      'an array schema with minItems',
      {
        minItems: 2,
        type: 'array',
      },
      'export type Root = [unknown, unknown, ...unknown[]];',
    ],
    [
      'an array schema with maxItems and items',
      {
        items: {
          type: 'string',
        },
        maxItems: 2,
        type: 'array',
      },
      'export type Root = [] | [string] | [string, string];',
    ],
    [
      'a minItems schema without a type keyword',
      {
        minItems: 2,
      },
      'export type Root = [unknown, unknown, ...unknown[]] | boolean | number | null | object | string;',
    ],
    [
      'an array schema with allOf prefixItems and minItems',
      {
        allOf: [
          {
            prefixItems: [
              {
                type: 'string',
              },
              {
                type: 'number',
              },
            ],
            type: 'array',
          },
          {
            minItems: 2,
          },
        ],
      },
      'export type Root = [string, number, ...unknown[]];',
    ],
    [
      'an allOf of prefixItems without type and minItems',
      {
        allOf: [
          {
            prefixItems: [
              {
                type: 'string',
              },
              {
                type: 'number',
              },
            ],
          },
          {
            minItems: 2,
          },
        ],
      },
      'export type Root = [string, number, ...unknown[]] | boolean | number | null | object | string;',
    ],
    [
      'a nullable array schema with prefixItems and items false',
      {
        items: false,
        prefixItems: [
          {
            type: 'string',
          },
          {
            type: 'number',
          },
        ],
        type: ['array', 'null'],
      },
      'export type Root = [] | [string] | [string, number] | null;',
    ],
    [
      'a titled array schema with prefixItems and items false',
      {
        items: false,
        prefixItems: [
          {
            type: 'string',
          },
          {
            type: 'number',
          },
        ],
        title: 'Pair',
        type: 'array',
      },
      'export type Pair = [] | [string] | [string, number];',
    ],
    [
      'an array schema with a union prefixItem',
      {
        items: false,
        prefixItems: [
          {
            type: ['string', 'number'],
          },
          {
            type: 'boolean',
          },
        ],
        type: 'array',
      },
      'export type Root = [] | [(string | number)] | [(string | number), boolean];',
    ],
    [
      'an array schema with nested prefixItems',
      {
        items: false,
        prefixItems: [
          {
            items: false,
            prefixItems: [
              {
                type: 'string',
              },
              {
                type: 'number',
              },
            ],
            type: 'array',
          },
          {
            type: 'boolean',
          },
        ],
        type: 'array',
      },
      'export type Root = [] | [([] | [string] | [string, number])] | [([] | [string] | [string, number]), boolean];',
    ],
    [
      'an array schema with titled prefixItems',
      {
        items: false,
        prefixItems: [
          {
            title: 'Id',
            type: 'string',
          },
          {
            title: 'Score',
            type: 'number',
          },
        ],
        type: 'array',
      },
      'export type Id = string;\nexport type Score = number;\nexport type Root = [] | [Id] | [Id, Score];',
    ],
    [
      'a prefixItems schema without a type keyword',
      {
        items: false,
        prefixItems: [
          {
            type: 'string',
          },
          {
            type: 'number',
          },
        ],
      },
      'export type Root = [] | [string] | [string, number] | boolean | number | null | object | string;',
    ],
    [
      'an object schema with prefixItems',
      {
        prefixItems: [
          {
            type: 'string',
          },
        ],
        type: 'object',
      },
      'export type Root = object;',
    ],
    [
      'an array schema with a never prefixItem',
      {
        prefixItems: [true, false],
        type: 'array',
      },
      'export type Root = [] | [unknown];',
    ],
    ['a const string schema', { const: 'foo' }, 'export type Root = "foo";'],
    ['a const number schema', { const: 1 }, 'export type Root = 1;'],
    ['a const boolean schema', { const: true }, 'export type Root = true;'],
    ['a const null schema', { const: null }, 'export type Root = null;'],
    [
      'a const array schema',
      { const: [1, 'a'] },
      'export type Root = [1, "a"];',
    ],
    [
      'a const object schema',
      { const: { foo: 'bar' } },
      'export type Root = { foo: "bar" };',
    ],
    [
      'an enum schema',
      { enum: ['foo', 'bar'] },
      'export type Root = "foo" | "bar";',
    ],
    [
      'a mixed enum schema',
      { enum: [1, 'a', null, true] },
      'export type Root = 1 | "a" | null | true;',
    ],
    [
      'a string schema with an enum',
      {
        enum: ['a', 'b'],
        type: 'string',
      },
      'export type Root = "a" | "b";',
    ],
    [
      'a string schema with a const',
      {
        const: 'foo',
        type: 'string',
      },
      'export type Root = "foo";',
    ],
    [
      'an allOf schema of properties',
      {
        allOf: [
          {
            properties: {
              foo: {
                type: 'string',
              },
            },
          },
          {
            properties: {
              bar: {
                type: 'number',
              },
            },
          },
        ],
      },
      'export type Root = { foo?: string; bar?: number };',
    ],
    [
      'an allOf schema of overlapping properties of the same type',
      {
        allOf: [
          {
            properties: {
              bar: {
                type: 'boolean',
              },
              foo: {
                type: 'string',
              },
            },
          },
          {
            properties: {
              foo: {
                type: 'string',
              },
            },
          },
          {
            properties: {
              bar: {
                type: 'boolean',
              },
              foo: {
                type: 'string',
              },
            },
          },
        ],
      },
      'export type Root = { bar?: boolean; foo?: string };',
    ],
    [
      'an allOf schema of overlapping required properties of disjoint types',
      {
        allOf: [
          {
            properties: {
              id: {
                type: 'string',
              },
            },
            required: ['id'],
          },
          {
            properties: {
              id: {
                type: 'number',
              },
            },
            required: ['id'],
          },
        ],
      },
      'export type Root = never;',
    ],
    [
      'an allOf schema of overlapping optional properties of disjoint types',
      {
        allOf: [
          {
            properties: {
              id: {
                type: 'string',
              },
            },
          },
          {
            properties: {
              id: {
                type: 'number',
              },
            },
          },
        ],
      },
      'export type Root = { id?: never };',
    ],
    [
      'an allOf schema of overlapping type unions',
      {
        allOf: [
          {
            type: ['string', 'number'],
          },
          {
            type: ['number', 'boolean'],
          },
        ],
      },
      'export type Root = number;',
    ],
    [
      'an allOf schema including true',
      {
        allOf: [
          true,
          {
            type: 'string',
          },
        ],
      },
      'export type Root = string;',
    ],
    [
      'an allOf schema including false',
      {
        allOf: [
          false,
          {
            type: 'string',
          },
        ],
      },
      'export type Root = never;',
    ],
    [
      'an anyOf schema of primitive types',
      {
        anyOf: [
          {
            type: 'string',
          },
          {
            type: 'number',
          },
        ],
      },
      'export type Root = string | number;',
    ],
    [
      'an anyOf schema of properties',
      {
        anyOf: [
          {
            properties: {
              foo: {
                type: 'string',
              },
            },
          },
          {
            properties: {
              bar: {
                type: 'number',
              },
            },
          },
        ],
      },
      'export type Root = { foo?: string } | { bar?: number };',
    ],
    [
      'an anyOf schema including true',
      {
        anyOf: [
          true,
          {
            type: 'string',
          },
        ],
      },
      'export type Root = unknown;',
    ],
    [
      'an anyOf schema including false',
      {
        anyOf: [
          false,
          {
            type: 'string',
          },
        ],
      },
      'export type Root = string;',
    ],
    [
      'a oneOf schema of primitive types',
      {
        oneOf: [
          {
            type: 'string',
          },
          {
            type: 'boolean',
          },
        ],
      },
      'export type Root = string | boolean;',
    ],
    [
      'a required property schema',
      {
        properties: {
          foo: {
            type: 'string',
          },
        },
        required: ['foo'],
      },
      'export type Root = { foo: string };',
    ],
    [
      'an additionalProperties schema',
      {
        additionalProperties: {
          type: 'string',
        },
      },
      'export type Root = { [key: string]: string };',
    ],
    [
      'an additionalProperties true schema',
      {
        additionalProperties: true,
      },
      'export type Root = { [key: string]: unknown };',
    ],
    [
      'an additionalProperties false schema',
      {
        additionalProperties: false,
      },
      'export type Root = { [key: string]: never };',
    ],
    [
      'an object schema with additionalProperties false',
      {
        additionalProperties: false,
        type: 'object',
      },
      'export type Root = { [key: string]: never };',
    ],
    [
      'an object schema with properties and additionalProperties false',
      {
        additionalProperties: false,
        properties: {
          id: {
            type: 'string',
          },
        },
        required: ['id'],
        type: 'object',
      },
      'export type Root = { id: string };',
    ],
    [
      'an object schema with properties and additionalProperties',
      {
        additionalProperties: {
          type: 'string',
        },
        properties: {
          id: {
            type: 'string',
          },
        },
        required: ['id'],
        type: 'object',
      },
      'export type Root = { [key: string]: string; id: string };',
    ],
    [
      'an object schema with optional properties and additionalProperties',
      {
        additionalProperties: {
          type: 'string',
        },
        properties: {
          id: {
            type: 'string',
          },
        },
        type: 'object',
      },
      'export type Root = { [key: string]: string | undefined; id?: string };',
    ],
    [
      'an object schema with quoted and reserved property names',
      {
        properties: {
          class: {
            type: 'number',
          },
          'foo-bar': {
            type: 'string',
          },
        },
        required: ['foo-bar'],
        type: 'object',
      },
      'export type Root = { class?: number; "foo-bar": string };',
    ],
    [
      'a titled schema whose title is a reserved word',
      {
        title: 'string',
        type: 'string',
      },
      'export type _string = string;',
    ],
    [
      'a $ref with a sibling type keyword',
      {
        $id: 'https://example.com/schema',
        $ref: 'https://example.com/referenced',
        type: 'string',
      },
      'export type Root = never;',
    ],
  ])(
    'having %s',
    (_: string, jsonSchemaFixture: JsonSchema, expected: string) => {
      describe('when called', () => {
        let result: unknown;

        beforeAll(() => {
          result = transformJsonSchemaToTypeScript(
            jsonSchemaFixture,
            generateTransformJsonSchemaContext(
              typeof jsonSchemaFixture === 'object' &&
                jsonSchemaFixture.$id !== undefined
                ? [
                    jsonSchemaFixture,
                    {
                      $id: 'https://example.com/referenced',
                      type: 'object',
                    },
                  ]
                : [],
            ),
          );
        });

        it('should return the expected TypeScript module', () => {
          expect(result).toBe(expected);
        });

        it('should return a TypeScript module that compiles', () => {
          expect(
            getTypeScriptDiagnosticMessages(result as string),
          ).toStrictEqual([]);
        });
      });
    },
  );

  describe('having an object schema with required and optional properties, nested objects, arrays and enums', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        $id: 'https://example.com/user',
        properties: {
          address: {
            properties: {
              city: {
                type: 'string',
              },
              zip: {
                type: 'string',
              },
            },
            required: ['city'],
            type: 'object',
          },
          id: {
            type: 'string',
          },
          roles: {
            items: {
              enum: ['admin', 'user'],
            },
            type: 'array',
          },
          tags: {
            additionalProperties: {
              type: 'string',
            },
            type: 'object',
          },
        },
        required: ['id', 'roles'],
        title: 'User',
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext([jsonSchemaFixture]),
        );
      });

      it('should return the expected TypeScript module', () => {
        expect(result).toBe(
          'export type User = { address?: { city: string; zip?: string }; id: string; roles: ("admin" | "user")[]; tags?: { [key: string]: string } };',
        );
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having a recursive object schema', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        $id: 'https://example.com/node',
        properties: {
          next: {
            $ref: '#',
          },
          value: {
            type: 'string',
          },
        },
        required: ['value'],
        title: 'Node',
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext([jsonSchemaFixture]),
        );
      });

      it('should return a recursive type alias', () => {
        expect(result).toBe(
          'export type Node = { next?: Node; value: string };',
        );
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having a titled $ref wrapper around a titled in-progress schema', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        $id: 'https://example.com/root',
        properties: {
          child: {
            $ref: '#',
            title: 'Alias',
          },
        },
        required: ['child'],
        title: 'Root',
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext([jsonSchemaFixture]),
        );
      });

      it('should keep the wrapper title on the circular type alias', () => {
        expect(result).toBe('export type Alias = { child: Alias };');
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having a schema that $ref a titled schema', () => {
    let jsonSchemaFixture: JsonSchemaObject;
    let referencedJsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      referencedJsonSchemaFixture = {
        $id: 'https://example.com/user',
        properties: {
          id: {
            type: 'string',
          },
        },
        required: ['id'],
        title: 'User',
        type: 'object',
      };
      jsonSchemaFixture = {
        $id: 'https://example.com/response',
        properties: {
          user: {
            $ref: 'https://example.com/user',
          },
        },
        required: ['user'],
        title: 'Response',
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext([
            jsonSchemaFixture,
            referencedJsonSchemaFixture,
          ]),
        );
      });

      it('should return named aliases for both schemas', () => {
        expect(result).toBe(
          'export type Response = { user: User };\nexport type User = { id: string };',
        );
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having a titled schema both as an anyOf sibling and via untitled $ref', () => {
    let addressJsonSchemaFixture: JsonSchemaObject;
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      addressJsonSchemaFixture = {
        $id: 'https://example.com/address',
        properties: {
          city: {
            type: 'string',
          },
        },
        required: ['city'],
        title: 'Address',
        type: 'object',
      };
      jsonSchemaFixture = {
        anyOf: [
          addressJsonSchemaFixture,
          {
            properties: {
              address: {
                $ref: 'https://example.com/address',
              },
              id: {
                type: 'string',
              },
            },
            required: ['address', 'id'],
            title: 'User',
            type: 'object',
          },
        ],
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext([addressJsonSchemaFixture]),
        );
      });

      it('should reuse the titled alias for the $ref', () => {
        expect(result).toBe(
          'export type Address = { city: string };\nexport type User = { address: Address; id: string };\nexport type Root = Address | User;',
        );
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having a schema that $ref an untitled schema', () => {
    let jsonSchemaFixture: JsonSchemaObject;
    let referencedJsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      referencedJsonSchemaFixture = {
        $id: 'https://example.com/referenced',
        type: 'string',
      };
      jsonSchemaFixture = {
        $id: 'https://example.com/schema',
        $ref: 'https://example.com/referenced',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext([
            jsonSchemaFixture,
            referencedJsonSchemaFixture,
          ]),
        );
      });

      it('should inline the referenced type', () => {
        expect(result).toBe('export type Root = string;');
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having a nested relative $ref in properties', () => {
    let jsonSchemaFixture: JsonSchemaObject;
    let referencedJsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      referencedJsonSchemaFixture = {
        $id: 'https://example.com/other.json',
        type: 'string',
      };
      jsonSchemaFixture = {
        $id: 'https://example.com/schema.json',
        properties: {
          foo: {
            $ref: 'other.json',
          },
        },
        required: ['foo'],
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext([
            jsonSchemaFixture,
            referencedJsonSchemaFixture,
          ]),
        );
      });

      it('should inline the referenced property type', () => {
        expect(result).toBe('export type Root = { foo: string };');
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having a $dynamicRef nested under properties and retargeted by an outer $dynamicAnchor', () => {
    let strictTreeFixture: JsonSchemaObject;
    let treeFixture: JsonSchemaObject;

    beforeAll(() => {
      treeFixture = {
        $dynamicAnchor: 'node',
        $id: 'https://example.com/tree',
        properties: {
          child: {
            $dynamicRef: '#node',
          },
        },
        required: ['child'],
      };
      strictTreeFixture = {
        $dynamicAnchor: 'node',
        $id: 'https://example.com/strict-tree',
        $ref: 'https://example.com/tree',
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          strictTreeFixture,
          generateTransformJsonSchemaContext([strictTreeFixture, treeFixture]),
        );
      });

      it('should return a recursive type alias', () => {
        expect(result).toBe(
          'export type Type1 = { child: Type1 };\nexport type Root = { child: Type1 };',
        );
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having a circular referenced JsonSchema with parent and child additional constraints', () => {
    let jsonSchemaFixture: JsonSchemaObject;
    let childJsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        $id: 'https://example.com/schema',
        $ref: 'https://example.com/child',
        properties: {
          foo: {
            type: 'string',
          },
        },
        type: 'object',
      };
      childJsonSchemaFixture = {
        $id: 'https://example.com/child',
        $ref: 'https://example.com/schema',
        properties: {
          bar: {
            type: 'string',
          },
        },
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext([
            childJsonSchemaFixture,
            jsonSchemaFixture,
          ]),
        );
      });

      it('should return a recursive intersection', () => {
        expect(result).toBe(
          'export type Type1 = { bar?: string; foo?: string };\nexport type Type2 = { foo?: string; bar?: string };\nexport type Root = { foo?: string } & Type1;',
        );
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having an untitled schema and a custom root name', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        type: 'boolean',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext(),
          {
            rootName: 'Flag',
          },
        );
      });

      it('should return the expected TypeScript module', () => {
        expect(result).toBe('export type Flag = boolean;');
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having a titled schema and a custom root name', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        title: 'User',
        type: 'string',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext(),
          {
            rootName: 'Ignored',
          },
        );
      });

      it('should use the schema title', () => {
        expect(result).toBe('export type User = string;');
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having an object schema with a const object property and structured additionalProperties', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        additionalProperties: {
          properties: {
            name: {
              type: 'string',
            },
          },
          required: ['name'],
          type: 'object',
        },
        properties: {
          data: {
            const: {
              name: 'x',
            },
          },
        },
        required: ['data'],
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext(),
        );
      });

      it('should return the expected TypeScript module', () => {
        expect(result).toBe(
          'export type Root = { [key: string]: { name: string }; data: { name: "x" } };',
        );
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having an object schema with optional properties and additionalProperties', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        additionalProperties: {
          type: 'string',
        },
        properties: {
          id: {
            type: 'string',
          },
        },
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext(),
        );
      });

      it('should return the expected TypeScript module', () => {
        expect(result).toBe(
          'export type Root = { [key: string]: string | undefined; id?: string };',
        );
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });

      it('should return a TypeScript module that compiles without exactOptionalPropertyTypes', () => {
        expect(
          getTypeScriptDiagnosticMessages(result as string, false),
        ).toStrictEqual([]);
      });
    });
  });

  describe('having an object schema with a string property and boolean additionalProperties', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        additionalProperties: {
          type: 'boolean',
        },
        properties: {
          id: {
            type: 'string',
          },
        },
        required: ['id'],
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        try {
          transformJsonSchemaToTypeScript(
            jsonSchemaFixture,
            generateTransformJsonSchemaContext(),
          );
        } catch (error: unknown) {
          result = error;
        }
      });

      it('should throw an Error', () => {
        expect(result).toBeInstanceOf(Error);
        expect((result as Error).message).toBe(
          "Property 'id' of type 'string' is not assignable to 'string' index type 'boolean'.",
        );
      });
    });
  });

  describe('having two inequivalent schemas with the same title', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        allOf: [
          {
            title: 'Foo',
            type: 'string',
          },
          {
            title: 'Foo',
            type: 'number',
          },
        ],
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        try {
          transformJsonSchemaToTypeScript(
            jsonSchemaFixture,
            generateTransformJsonSchemaContext(),
          );
        } catch (error: unknown) {
          result = error;
        }
      });

      it('should throw an Error', () => {
        expect(result).toBeInstanceOf(Error);
        expect((result as Error).message).toBe(
          'Duplicated TypeMetadata id "Foo"',
        );
      });
    });
  });

  describe('having two equivalent schemas with the same title', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        properties: {
          a: {
            title: 'Foo',
            type: 'string',
          },
          b: {
            title: 'Foo',
            type: 'string',
          },
        },
        required: ['a', 'b'],
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext(),
        );
      });

      it('should reuse one type alias', () => {
        expect(result).toBe(
          'export type Foo = string;\nexport type Root = { a: Foo; b: Foo };',
        );
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having two equivalent schemas with different titles', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        properties: {
          person: {
            title: 'Person',
            type: 'string',
          },
          user: {
            title: 'User',
            type: 'string',
          },
        },
        required: ['person', 'user'],
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext(),
        );
      });

      it('should keep both type aliases', () => {
        expect(result).toBe(
          'export type Person = string;\nexport type User = string;\nexport type Root = { person: Person; user: User };',
        );
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having a titled schema both as a property and as array items via $ref', () => {
    let jsonSchemaFixture: JsonSchemaObject;
    let todoJsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      todoJsonSchemaFixture = {
        $id: 'https://example.com/todo',
        properties: {
          completed: {
            type: 'boolean',
          },
          id: {
            type: 'string',
          },
        },
        required: ['completed', 'id'],
        title: 'TodoV1',
        type: 'object',
      };
      jsonSchemaFixture = {
        $id: 'https://example.com/root',
        properties: {
          items: {
            items: {
              $ref: 'https://example.com/todo',
            },
            type: 'array',
          },
          todo: {
            $ref: 'https://example.com/todo',
          },
        },
        required: ['items', 'todo'],
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext([
            jsonSchemaFixture,
            todoJsonSchemaFixture,
          ]),
        );
      });

      it('should reuse one TodoV1 alias for the property and the array items', () => {
        expect(result).toBe(
          'export type TodoV1 = { completed: boolean; id: string };\nexport type Root = { items: TodoV1[]; todo: TodoV1 };',
        );
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having a titled schema used both as a property and as a prefixItem via $ref', () => {
    let jsonSchemaFixture: JsonSchemaObject;
    let todoJsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      todoJsonSchemaFixture = {
        $id: 'https://example.com/todo',
        properties: {
          completed: {
            type: 'boolean',
          },
          id: {
            type: 'string',
          },
        },
        required: ['completed', 'id'],
        title: 'TodoV1',
        type: 'object',
      };
      jsonSchemaFixture = {
        $id: 'https://example.com/root',
        properties: {
          pair: {
            items: false,
            prefixItems: [
              {
                $ref: 'https://example.com/todo',
              },
              {
                type: 'string',
              },
            ],
            type: 'array',
          },
          todo: {
            $ref: 'https://example.com/todo',
          },
        },
        required: ['pair', 'todo'],
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext([
            jsonSchemaFixture,
            todoJsonSchemaFixture,
          ]),
        );
      });

      it('should reuse one TodoV1 alias for the property and the tuple prefix item', () => {
        expect(result).toBe(
          'export type TodoV1 = { completed: boolean; id: string };\nexport type Root = { pair: [] | [TodoV1] | [TodoV1, string]; todo: TodoV1 };',
        );
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having a titled tuple schema whose first prefix item recursively references the tuple', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        $id: 'https://example.com/pair',
        items: false,
        prefixItems: [
          {
            properties: {
              next: {
                $ref: '#',
              },
            },
            required: ['next'],
            type: 'object',
          },
          {
            type: 'string',
          },
        ],
        title: 'Pair',
        type: 'array',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext([jsonSchemaFixture]),
        );
      });

      it('should print a tuple that recursively contains itself', () => {
        expect(result).toBe(
          'export type Pair = [] | [Type1] | [Type1, string];\nexport type Type1 = { next: Pair };',
        );
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having two equivalent titled object schemas with nested object properties', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        properties: {
          a: {
            properties: {
              address: {
                properties: {
                  city: {
                    type: 'string',
                  },
                },
                required: ['city'],
                type: 'object',
              },
            },
            required: ['address'],
            title: 'Foo',
            type: 'object',
          },
          b: {
            properties: {
              address: {
                properties: {
                  city: {
                    type: 'string',
                  },
                },
                required: ['city'],
                type: 'object',
              },
            },
            required: ['address'],
            title: 'Foo',
            type: 'object',
          },
        },
        required: ['a', 'b'],
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext(),
        );
      });

      it('should reuse one Foo alias for both nested objects', () => {
        expect(result).toBe(
          'export type Foo = { address: { city: string } };\nexport type Root = { a: Foo; b: Foo };',
        );
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having two titled object schemas that differ in a nested object property', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        properties: {
          a: {
            properties: {
              address: {
                properties: {
                  city: {
                    type: 'string',
                  },
                },
                required: ['city'],
                type: 'object',
              },
            },
            required: ['address'],
            title: 'Foo',
            type: 'object',
          },
          b: {
            properties: {
              address: {
                properties: {
                  city: {
                    type: 'number',
                  },
                },
                required: ['city'],
                type: 'object',
              },
            },
            required: ['address'],
            title: 'Foo',
            type: 'object',
          },
        },
        required: ['a', 'b'],
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        try {
          transformJsonSchemaToTypeScript(
            jsonSchemaFixture,
            generateTransformJsonSchemaContext(),
          );
        } catch (error: unknown) {
          result = error;
        }
      });

      it('should throw an Error', () => {
        expect(result).toBeInstanceOf(Error);
        expect((result as Error).message).toBe(
          'Duplicated TypeMetadata id "Foo"',
        );
      });
    });
  });

  describe('having two equivalent titled object schemas with array properties', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        properties: {
          a: {
            properties: {
              tags: {
                items: {
                  type: 'string',
                },
                type: 'array',
              },
            },
            required: ['tags'],
            title: 'Foo',
            type: 'object',
          },
          b: {
            properties: {
              tags: {
                items: {
                  type: 'string',
                },
                type: 'array',
              },
            },
            required: ['tags'],
            title: 'Foo',
            type: 'object',
          },
        },
        required: ['a', 'b'],
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext(),
        );
      });

      it('should reuse one Foo alias for both array properties', () => {
        expect(result).toBe(
          'export type Foo = { tags: string[] };\nexport type Root = { a: Foo; b: Foo };',
        );
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having two equivalent titled object schemas with array of object properties', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        properties: {
          a: {
            properties: {
              items: {
                items: {
                  properties: {
                    id: {
                      type: 'string',
                    },
                  },
                  required: ['id'],
                  type: 'object',
                },
                type: 'array',
              },
            },
            required: ['items'],
            title: 'Foo',
            type: 'object',
          },
          b: {
            properties: {
              items: {
                items: {
                  properties: {
                    id: {
                      type: 'string',
                    },
                  },
                  required: ['id'],
                  type: 'object',
                },
                type: 'array',
              },
            },
            required: ['items'],
            title: 'Foo',
            type: 'object',
          },
        },
        required: ['a', 'b'],
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext(),
        );
      });

      it('should reuse one Foo alias for both array of object properties', () => {
        expect(result).toBe(
          'export type Foo = { items: { id: string }[] };\nexport type Root = { a: Foo; b: Foo };',
        );
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having two titled object schemas that differ in an array item type', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        properties: {
          a: {
            properties: {
              items: {
                items: {
                  properties: {
                    id: {
                      type: 'string',
                    },
                  },
                  required: ['id'],
                  type: 'object',
                },
                type: 'array',
              },
            },
            required: ['items'],
            title: 'Foo',
            type: 'object',
          },
          b: {
            properties: {
              items: {
                items: {
                  properties: {
                    id: {
                      type: 'number',
                    },
                  },
                  required: ['id'],
                  type: 'object',
                },
                type: 'array',
              },
            },
            required: ['items'],
            title: 'Foo',
            type: 'object',
          },
        },
        required: ['a', 'b'],
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        try {
          transformJsonSchemaToTypeScript(
            jsonSchemaFixture,
            generateTransformJsonSchemaContext(),
          );
        } catch (error: unknown) {
          result = error;
        }
      });

      it('should throw an Error', () => {
        expect(result).toBeInstanceOf(Error);
        expect((result as Error).message).toBe(
          'Duplicated TypeMetadata id "Foo"',
        );
      });
    });
  });

  describe('having two equivalent titled object schemas with nested titled object and array properties', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        properties: {
          a: {
            properties: {
              address: {
                properties: {
                  city: {
                    type: 'string',
                  },
                },
                required: ['city'],
                title: 'Address',
                type: 'object',
              },
              tags: {
                items: {
                  type: 'string',
                },
                type: 'array',
              },
            },
            required: ['address', 'tags'],
            title: 'Foo',
            type: 'object',
          },
          b: {
            properties: {
              address: {
                properties: {
                  city: {
                    type: 'string',
                  },
                },
                required: ['city'],
                title: 'Address',
                type: 'object',
              },
              tags: {
                items: {
                  type: 'string',
                },
                type: 'array',
              },
            },
            required: ['address', 'tags'],
            title: 'Foo',
            type: 'object',
          },
        },
        required: ['a', 'b'],
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext(),
        );
      });

      it('should reuse Foo and Address aliases', () => {
        expect(result).toBe(
          'export type Foo = { address: Address; tags: string[] };\nexport type Address = { city: string };\nexport type Root = { a: Foo; b: Foo };',
        );
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having two titled object schemas with the same nested title and a different nested property type', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        properties: {
          a: {
            properties: {
              address: {
                properties: {
                  city: {
                    type: 'string',
                  },
                },
                required: ['city'],
                title: 'Address',
                type: 'object',
              },
            },
            required: ['address'],
            title: 'Foo',
            type: 'object',
          },
          b: {
            properties: {
              address: {
                properties: {
                  city: {
                    type: 'number',
                  },
                },
                required: ['city'],
                title: 'Address',
                type: 'object',
              },
            },
            required: ['address'],
            title: 'Foo',
            type: 'object',
          },
        },
        required: ['a', 'b'],
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        try {
          transformJsonSchemaToTypeScript(
            jsonSchemaFixture,
            generateTransformJsonSchemaContext(),
          );
        } catch (error: unknown) {
          result = error;
        }
      });

      it('should throw an Error', () => {
        expect(result).toBeInstanceOf(Error);
        expect((result as Error).message).toBe(
          'Duplicated TypeMetadata id "Address"',
        );
      });
    });
  });

  describe('having an unresolved $ref', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        $id: 'https://example.com/schema',
        $ref: 'https://example.com/missing',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        try {
          transformJsonSchemaToTypeScript(
            jsonSchemaFixture,
            generateTransformJsonSchemaContext([jsonSchemaFixture]),
          );
        } catch (error: unknown) {
          result = error;
        }
      });

      it('should throw an Error', () => {
        expect(result).toBeInstanceOf(Error);
        expect((result as Error).message).toBe(
          'Failed to resolve resource identified by: https://example.com/missing (https://example.com/schema -> https://example.com/missing)',
        );
      });
    });
  });

  describe('having a string schema allOf a self-referencing anyOf schema', () => {
    let jsonSchemaFixture: JsonSchemaObject;
    let loopJsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      loopJsonSchemaFixture = {
        $id: 'https://example.com/loop',
        anyOf: [
          {
            type: 'boolean',
          },
          {
            $ref: '#',
          },
        ],
      };
      jsonSchemaFixture = {
        $id: 'https://example.com/schema',
        allOf: [
          {
            type: 'string',
          },
          {
            $ref: 'https://example.com/loop',
          },
        ],
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext([
            jsonSchemaFixture,
            loopJsonSchemaFixture,
          ]),
        );
      });

      it('should return the expected TypeScript module', () => {
        expect(result).toBe('export type Root = never;');
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having an object schema with three string enum properties', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        properties: {
          color: {
            enum: ['red', 'green'],
            type: 'string',
          },
          size: {
            enum: ['s', 'm'],
            type: 'string',
          },
          status: {
            enum: ['on', 'off'],
            type: 'string',
          },
        },
        required: ['color', 'size', 'status'],
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext(),
        );
      });

      it('should absorb each string enum without Type1, Type2, or Type3 aliases', () => {
        expect(result).toBe(
          'export type Root = { color: "red" | "green"; size: "s" | "m"; status: "on" | "off" };',
        );
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having an object schema with a string const property', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        properties: {
          kind: {
            const: 'discreteNumericRange',
            type: 'string',
          },
          name: {
            type: 'string',
          },
        },
        required: ['kind', 'name'],
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext(),
        );
      });

      it('should emit the const literal without intersecting string', () => {
        expect(result).toBe(
          'export type Root = { kind: "discreteNumericRange"; name: string };',
        );
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having an object schema with a nested object const that satisfies properties, items, and additionalProperties', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        additionalProperties: false,
        const: {
          user: {
            tags: ['reader', 'writer'],
            username: 'ada',
          },
        },
        properties: {
          user: {
            additionalProperties: false,
            properties: {
              tags: {
                items: {
                  type: 'string',
                },
                type: 'array',
              },
              username: {
                type: 'string',
              },
            },
            required: ['tags', 'username'],
            type: 'object',
          },
        },
        required: ['user'],
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext(),
        );
      });

      it('should emit the object const without intersecting object constraints', () => {
        expect(result).toBe(
          'export type Root = { user: { tags: ["reader", "writer"]; username: "ada" } };',
        );
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having an object schema with a nested object const whose array items do not inhabit the items schema', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        additionalProperties: false,
        const: {
          user: {
            tags: ['reader', 1],
            username: 'ada',
          },
        },
        properties: {
          user: {
            additionalProperties: false,
            properties: {
              tags: {
                items: {
                  type: 'string',
                },
                type: 'array',
              },
              username: {
                type: 'string',
              },
            },
            required: ['tags', 'username'],
            type: 'object',
          },
        },
        required: ['user'],
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext(),
        );
      });

      it('should return never', () => {
        expect(result).toBe('export type Root = never;');
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having an object schema with a const that includes an additional property when additionalProperties is false', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        additionalProperties: false,
        const: {
          extra: true,
          name: 'alpha',
        },
        properties: {
          name: {
            type: 'string',
          },
        },
        required: ['name'],
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext(),
        );
      });

      it('should return never', () => {
        expect(result).toBe('export type Root = never;');
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having an allOf of two additionalProperties false schemas and a const object with both properties', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        allOf: [
          {
            additionalProperties: false,
            properties: {
              foo: {
                type: 'string',
              },
            },
            required: ['foo'],
            type: 'object',
          },
          {
            additionalProperties: false,
            properties: {
              bar: {
                type: 'integer',
              },
            },
            required: ['bar'],
            type: 'object',
          },
        ],
        const: {
          bar: 2,
          foo: 'x',
        },
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext(),
        );
      });

      it('should return never', () => {
        expect(result).toBe('export type Root = never;');
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having an object schema with a const array of objects and matching items', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        const: [
          {
            id: 'a',
            value: 1,
          },
          {
            id: 'b',
            value: 2,
          },
        ],
        items: {
          additionalProperties: false,
          properties: {
            id: {
              type: 'string',
            },
            value: {
              type: 'integer',
            },
          },
          required: ['id', 'value'],
          type: 'object',
        },
        type: 'array',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext(),
        );
      });

      it('should emit the array const', () => {
        expect(result).toBe(
          'export type Root = [{ id: "a"; value: 1 }, { id: "b"; value: 2 }];',
        );
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having an object schema with a const that is not one of the enum objects', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        const: {
          kind: 'other',
        },
        enum: [
          {
            kind: 'alpha',
          },
          {
            kind: 'beta',
          },
        ],
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext(),
        );
      });

      it('should return never', () => {
        expect(result).toBe('export type Root = never;');
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having an object schema with two properties that $ref the same string enum and a matching const', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        $defs: {
          Color: {
            enum: ['red', 'green'],
            title: 'Color',
            type: 'string',
          },
        },
        $id: 'https://example.com/flag-pair',
        const: {
          primary: 'red',
          secondary: 'red',
        },
        properties: {
          primary: {
            $ref: '#/$defs/Color',
          },
          secondary: {
            $ref: '#/$defs/Color',
          },
        },
        required: ['primary', 'secondary'],
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext([jsonSchemaFixture]),
        );
      });

      it('should absorb the object const against the shared enum TypeMetadata', () => {
        expect(result).toBe(
          'export type Root = { primary: "red"; secondary: "red" };',
        );
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having an anyOf of two $ref string properties and a const that matches neither', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        $defs: {
          Name: {
            type: 'string',
          },
        },
        $id: 'https://example.com/any-of-name',
        anyOf: [
          {
            properties: {
              foo: {
                $ref: '#/$defs/Name',
              },
            },
          },
          {
            properties: {
              bar: {
                $ref: '#/$defs/Name',
              },
            },
          },
        ],
        const: {
          bar: 1,
          foo: 1,
        },
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext([jsonSchemaFixture]),
        );
      });

      it('should return never', () => {
        expect(result).toBe('export type Root = never;');
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having a closed object allOf an open property bag', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        additionalProperties: false,
        allOf: [
          {
            properties: {
              bar: {
                type: 'number',
              },
            },
          },
        ],
        properties: {
          foo: {
            type: 'string',
          },
        },
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext(),
        );
      });

      it('should keep the allOf properties outside the parent object type', () => {
        expect(result).toBe(
          'export type Root = { foo?: string } & { bar?: number };',
        );
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having a closed object allOf an open property bag and a const with both properties', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        additionalProperties: false,
        allOf: [
          {
            properties: {
              bar: {
                type: 'number',
              },
            },
          },
        ],
        const: {
          bar: 1,
          foo: 'x',
        },
        properties: {
          foo: {
            type: 'string',
          },
        },
        required: ['foo'],
        type: 'object',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext(),
        );
      });

      it('should return never', () => {
        expect(result).toBe('export type Root = never;');
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });

  describe('having an allOf of the same $ref string enum twice and a matching const', () => {
    let jsonSchemaFixture: JsonSchemaObject;

    beforeAll(() => {
      jsonSchemaFixture = {
        $defs: {
          Color: {
            enum: ['red', 'green'],
            type: 'string',
          },
        },
        $id: 'https://example.com/color-twice',
        allOf: [
          {
            $ref: '#/$defs/Color',
          },
          {
            $ref: '#/$defs/Color',
          },
        ],
        const: 'red',
      };
    });

    describe('when called', () => {
      let result: unknown;

      beforeAll(() => {
        result = transformJsonSchemaToTypeScript(
          jsonSchemaFixture,
          generateTransformJsonSchemaContext([jsonSchemaFixture]),
        );
      });

      it('should absorb the const against the reused enum TypeMetadata', () => {
        expect(result).toBe('export type Root = "red";');
      });

      it('should return a TypeScript module that compiles', () => {
        expect(getTypeScriptDiagnosticMessages(result as string)).toStrictEqual(
          [],
        );
      });
    });
  });
});
