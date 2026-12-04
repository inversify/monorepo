import { globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const packageDirectory = path.dirname(fileURLToPath(import.meta.url));

/**
 * @returns {string[]}
 */
function readDependencyNames() {
  const packageJson = JSON.parse(
    readFileSync(path.join(packageDirectory, 'package.json'), 'utf8'),
  );

  return Object.keys(packageJson.dependencies ?? {});
}

const dependencyNames = readDependencyNames();

/**
 * Dependencies stay external so Cucumber registers steps on the test
 * runner's instance, and so the suite imports the workspace packages.
 *
 * @param {string} request
 * @returns {boolean}
 */
function isExternalRequest(request) {
  if (request.startsWith('node:')) {
    return true;
  }

  return dependencyNames.some(
    (dependencyName) =>
      request === dependencyName || request.startsWith(`${dependencyName}/`),
  );
}

const reflectMetadataEntry = './src/app/setup/reflectMetadata.ts';

const sideEffectEntries = globSync(
  'src/**/{hooks,parameters,step-definitions}/**/*.ts',
  { cwd: packageDirectory },
)
  .sort()
  .map((file) => `./${file}`);

/** @type {import('@rspack/core').Configuration} */
const configuration = {
  context: packageDirectory,
  devtool: 'source-map',
  entry: {
    index: [reflectMetadataEntry, ...sideEffectEntries],
  },
  externals: [
    /**
     * @param {{ request?: string }} data
     * @param {(error?: null, result?: string) => void} callback
     * @returns {void}
     */
    function externalizeDependency({ request }, callback) {
      if (request !== undefined && isExternalRequest(request)) {
        callback(null, request);

        return;
      }

      callback();
    },
  ],
  externalsType: 'module',
  mode: 'none',
  module: {
    rules: [
      {
        exclude: /node_modules/,
        loader: 'builtin:swc-loader',
        options: {
          jsc: {
            externalHelpers: false,
            keepClassNames: true,
            parser: {
              decorators: true,
              syntax: 'typescript',
            },
            target: 'es2022',
            transform: {
              decoratorMetadata: true,
              legacyDecorator: true,
              useDefineForClassFields: true,
            },
          },
        },
        test: /\.ts$/,
        type: 'javascript/auto',
      },
    ],
  },
  // Keep every support file. Step definitions register Cucumber hooks
  // through imports that look unused to a bundler.
  optimization: {
    minimize: false,
    sideEffects: false,
  },
  output: {
    chunkFormat: 'module',
    clean: true,
    filename: '[name].js',
    library: {
      type: 'module',
    },
    module: true,
    path: path.join(packageDirectory, 'lib/esm'),
  },
  resolve: {
    extensions: ['.ts', '.js'],
  },
  target: 'node22',
};

export default configuration;
