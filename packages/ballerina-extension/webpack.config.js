//@ts-check

'use strict';

const path = require('path');
const fs = require('fs');
const { minify } = require('uglify-js');
const dotenv = require('dotenv');
const webpack = require('webpack');
const { createEnvDefinePlugin } = require('../../common/scripts/env-webpack-helper');

/**
 * Concatenate and minify a list of source files into a single output file.
 * @param {{ sources: string[]; outputRelativePath: string }} options
 * @returns {{ apply(compiler: import('webpack').Compiler): void }}
 */
function concatenateAndMinify(options) {
  return {
    apply(compiler) {
      compiler.hooks.afterEmit.tapPromise('ConcatenateAndMinifyPlugin', async (compilation) => {
        try {
          const concatenated = options.sources
            .map(file => fs.readFileSync(file, 'utf8'))
            .join('\n;\n');
          const result = minify(concatenated, { toplevel: false });
          if (result.error) throw result.error;
          const outBase = (compiler.options.output && compiler.options.output.path) ? compiler.options.output.path : path.resolve(__dirname, 'dist');
          const outPath = path.resolve(outBase, options.outputRelativePath);
          fs.mkdirSync(path.dirname(outPath), { recursive: true });
          fs.writeFileSync(outPath, result.code, 'utf8');
          console.log(`Created concatenated webview commons: ${outPath}`);
        } catch (err) {
          const e = err instanceof Error ? err : new Error(String(err));
          compilation.errors.push(e);
          console.error('Failed to build webviewCommons.js:', e);
        }
      });
    }
  };
}

/**
 * Fail the build when the bundle carries more than one copy of a package.
 *
 * `ws` tries `require("bufferutil")`, an external that is not shipped, and falls back to its
 * own code when that throws. Webpack keeps a module in its cache even when its factory throws,
 * so a second copy of `ws` gets the cached empty exports instead of the error, wires
 * `unmask` to `undefined`, and every larger websocket frame then crashes the bridge server
 * (`t.unmask is not a function`). One copy of `ws` in the bundle avoids that.
 * @param {Record<string, string>} packages each package name, with how to bring its copies back to one
 * @returns {{ apply(compiler: import('webpack').Compiler): void }}
 */
function singleBundledCopyOf(packages) {
  return {
    apply(compiler) {
      compiler.hooks.thisCompilation.tap('SingleBundledCopyPlugin', (compilation) => {
        // Checked once every module is built and before optimization: module concatenation later
        // folds ES modules into their root and drops them from the module list, which would hide
        // a copy. Resources are already real paths (`resolve.symlinks` is on by default).
        compilation.hooks.finishModules.tap('SingleBundledCopyPlugin', (modules) => {
          for (const [name, fix] of Object.entries(packages)) {
            const marker = `${path.sep}node_modules${path.sep}${name}${path.sep}`;
            const roots = new Set();
            for (const module of modules) {
              const resource = module.nameForCondition();
              const index = resource ? resource.lastIndexOf(marker) : -1;
              if (resource && index !== -1) {
                roots.add(resource.slice(0, index + marker.length));
              }
            }
            if (roots.size > 1) {
              compilation.errors.push(new webpack.WebpackError(
                `The extension bundle contains ${roots.size} copies of "${name}"; it must contain one:\n  `
                + [...roots].join('\n  ') + `\n${fix}`
              ));
            }
          }
        });
      });
    }
  };
}

const envPath = path.resolve(__dirname, '.env');
const env = dotenv.config({ path: envPath }).parsed || {}; // ensure object for //@ts-check
console.log("Fetching values for environment variables...");
const cenv = /** @type {any} */ (createEnvDefinePlugin(env));
const envKeys = cenv.envKeys || {};
const missingVars = Array.isArray(cenv.missingVars) ? cenv.missingVars : [];
if (missingVars.length > 0) {
  console.warn(
    '\n⚠️  Environment Variable Configuration Warning:\n' +
    `Missing required environment variables: ${missingVars.join(', ')}\n` +
    `Please provide values in either .env file or runtime environment.\n`
  );
}

/** @type {import('webpack').Configuration} */
module.exports = {
  watch: false,
  target: 'node',
  entry: './src/extension.ts',
  output: {
    path: path.resolve(__dirname, 'dist'),
    filename: 'extension.js',
    libraryTarget: 'commonjs2',
    strictModuleExceptionHandling: true,
    devtoolModuleFilenameTemplate: '../[resource-path]'
  },
  devtool: !process.env.CI ? "source-map" : undefined,
  externals: {
    keytar: "commonjs keytar",
    vscode: 'commonjs vscode',
    bufferutil: 'commonjs bufferutil',
    'utf-8-validate': 'commonjs utf-8-validate',
    '@aws-sdk/client-s3': 'commonjs @aws-sdk/client-s3'
  },
  optimization: {
    // Single extension bundle: default splitChunks emits 100+ chunk files and triggers vsce size warnings.
    splitChunks: false,
    runtimeChunk: false
  },
  resolve: {
    extensions: ['.ts', '.js']
  },
  module: {
    parser: {
      javascript: {
        // Inline dynamic import() into the main extension chunk (no extra async chunk files).
        dynamicImportMode: 'eager'
      }
    },
    rules: [
      {
        test: /\.ts$/,
        exclude: /node_modules/,
        use: [
          {
            loader: 'ts-loader',
            options: {
              logLevel: "info"
            }
          }
        ]
      },
      {
        test: /\.md$/,
        type: 'asset/source'
      }
    ]
  },
  stats: 'normal',
  plugins: [
    new webpack.DefinePlugin(envKeys),
    singleBundledCopyOf({
      ws: 'Bring every bundled "ws" to one version through the "ws@" entry in globalOverrides in '
        + 'common/config/rush/pnpm-config.json, then run rush update.',
    }),
    // Custom concatenation + minification plugin (replacement for deprecated dependency)
    concatenateAndMinify({
      sources: [
        path.resolve(__dirname, 'resources', 'utils', 'undo-redo.js'),
        path.resolve(__dirname, 'node_modules', 'pako', 'dist', 'pako.min.js'),
      ],
      outputRelativePath: path.join('..', 'resources', 'jslibs', 'webviewCommons.js')
    })
  ]
};
