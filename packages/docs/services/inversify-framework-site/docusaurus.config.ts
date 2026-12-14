import type * as Preset from '@docusaurus/preset-classic';
import type { Config, LoadContext, Plugin } from '@docusaurus/types';
import { themes as prismThemes } from 'prism-react-renderer';

// This runs in Node.js - Don't use client-side code here (browser APIs, JSX...)

const config: Config = {
  baseUrl: '/framework/',
  deploymentBranch: 'master',
  favicon: 'img/favicon.ico',
  future: {
    faster: true,
    v4: true,
  },
  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },
  markdown: {
    hooks: {
      onBrokenMarkdownLinks: 'warn',
    },
  },
  onBrokenLinks: 'throw',
  organizationName: 'inversify',
  plugins: [
    (_context: LoadContext): Plugin<unknown> => ({
      configureWebpack(_config: unknown, _isServer: boolean) {
        return {
          module: {
            rules: [
              {
                test: /\.txt/,
                type: 'asset/source',
              },
            ],
          },
        };
      },
      name: 'custom-asset-modules',
    }),
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'config',
        path: 'config-docs',
        routeBasePath: 'config',
        sidebarPath: './sidebarsConfig.ts',
      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'db',
        path: 'db-docs',
        routeBasePath: 'db',
        sidebarPath: './sidebarsDb.ts',
      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'graphql',
        path: 'graphql-docs',
        routeBasePath: 'graphql',
        sidebarPath: './sidebarsGraphql.ts',
      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'grpc',
        path: 'grpc-docs',
        routeBasePath: 'grpc',
        sidebarPath: './sidebarsGrpc.ts',
      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'logger',
        path: 'logger-docs',
        routeBasePath: 'logger',
        sidebarPath: './sidebarsLogger.ts',
      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'openapi',
        path: 'openapi-docs',
        routeBasePath: 'openapi',
        sidebarPath: './sidebarsOpenApi.ts',
      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'opentelemetry',
        path: 'opentelemetry-docs',
        routeBasePath: 'opentelemetry',
        sidebarPath: './sidebarsOpenTelemetry.ts',
      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'patterns',
        path: 'patterns-docs',
        routeBasePath: 'patterns',
        sidebarPath: './sidebarsPatterns.ts',
      },
    ],
    [
      '@docusaurus/plugin-content-docs',
      {
        id: 'validation',
        path: 'validation-docs',
        routeBasePath: 'validation',
        sidebarPath: './sidebarsValidation.ts',
      },
    ],
  ],
  presets: [
    [
      'classic',
      {
        blog: {
          feedOptions: {
            type: ['rss', 'atom'],
            xslt: true,
          },
          onInlineAuthors: 'warn',
          onInlineTags: 'warn',
          onUntruncatedBlogPosts: 'warn',
          showReadingTime: true,
        },
        docs: {
          includeCurrentVersion: true,
          sidebarPath: './sidebars.ts',
        },
        svgr: false,
        theme: {
          customCss: './src/css/custom.css',
        },
      } satisfies Preset.Options,
    ],
  ],
  projectName: 'framework',
  tagline: 'A powerful set of tools to create HTTP APIs on top of InversifyJS',
  themeConfig: {
    algolia: {
      apiKey: 'd662eb902793e5d4c1f11d049fb18cdd',
      appId: '8BIUPXYCF9',
      contextualSearch: true,
      indexName: 'crawler_inversify-http',
      insights: false,
    },
    footer: {
      links: [
        {
          items: [
            {
              label: 'Tutorial',
              to: '/docs/introduction/getting-started',
            },
          ],
          title: 'Docs',
        },
        {
          items: [
            {
              href: 'https://discord.gg/jXcMagAPnm',
              label: 'Discord',
            },
          ],
          title: 'Community',
        },
        {
          items: [
            {
              label: 'Blog',
              to: '/blog',
            },
            {
              label: 'Config Docs',
              to: '/config/introduction/getting-started',
            },
            {
              label: 'DB Docs',
              to: '/db/introduction/getting-started',
            },
            {
              label: 'HTTP Docs',
              to: '/docs/introduction/getting-started',
            },
            {
              label: 'gRPC Docs',
              to: '/grpc/introduction/getting-started',
            },
            {
              label: 'Logger Docs',
              to: '/logger/introduction/getting-started',
            },
            {
              label: 'OpenApi Docs',
              to: '/openapi/introduction/getting-started',
            },
            {
              label: 'OpenTelemetry Docs',
              to: '/opentelemetry/introduction/getting-started',
            },
            {
              label: 'Patterns Docs',
              to: '/patterns/introduction/getting-started',
            },
            {
              label: 'Validation Docs',
              to: '/validation/introduction/getting-started',
            },
            {
              href: 'https://github.com/inversify/monorepo',
              label: 'GitHub',
            },
          ],
          title: 'More',
        },
      ],
      style: 'dark',
    },
    navbar: {
      items: [
        {
          items: [
            {
              label: 'Config Docs',
              to: '/config/introduction/getting-started',
            },
            {
              label: 'DB Docs',
              to: '/db/introduction/getting-started',
            },
            {
              label: 'HTTP Docs',
              to: '/docs/introduction/getting-started',
            },
            {
              label: 'GraphQL Docs',
              to: '/graphql/introduction/getting-started',
            },
            {
              label: 'gRPC Docs',
              to: '/grpc/introduction/getting-started',
            },
            {
              label: 'Logger Docs',
              to: '/logger/introduction/getting-started',
            },
            {
              label: 'OpenApi Docs',
              to: '/openapi/introduction/getting-started',
            },
            {
              label: 'OpenTelemetry Docs',
              to: '/opentelemetry/introduction/getting-started',
            },
            {
              label: 'Patterns Docs',
              to: '/patterns/introduction/getting-started',
            },
            {
              label: 'Validation Docs',
              to: '/validation/introduction/getting-started',
            },
          ],
          label: 'Docs',
          type: 'dropdown',
        },
        { label: 'Blog', position: 'left', to: '/blog' },
        {
          docsPluginId: 'default',
          position: 'right',
          type: 'docsVersionDropdown',
        },
        {
          docsPluginId: 'config',
          position: 'right',
          type: 'docsVersionDropdown',
        },
        {
          docsPluginId: 'db',
          position: 'right',
          type: 'docsVersionDropdown',
        },
        {
          docsPluginId: 'graphql',
          position: 'right',
          type: 'docsVersionDropdown',
        },
        {
          docsPluginId: 'grpc',
          position: 'right',
          type: 'docsVersionDropdown',
        },
        {
          docsPluginId: 'logger',
          position: 'right',
          type: 'docsVersionDropdown',
        },
        {
          docsPluginId: 'openapi',
          position: 'right',
          type: 'docsVersionDropdown',
        },
        {
          docsPluginId: 'opentelemetry',
          position: 'right',
          type: 'docsVersionDropdown',
        },
        {
          docsPluginId: 'patterns',
          position: 'right',
          type: 'docsVersionDropdown',
        },
        {
          docsPluginId: 'validation',
          position: 'right',
          type: 'docsVersionDropdown',
        },
        {
          href: 'https://github.com/inversify/monorepo',
          label: 'GitHub',
          position: 'right',
        },
      ],
      logo: {
        alt: 'Inversify Framework Logo',
        src: 'img/logo.svg',
      },
      title: 'Inversify Framework',
    },
    prism: {
      darkTheme: prismThemes.dracula,
      theme: prismThemes.github,
    },
  } satisfies Preset.ThemeConfig,
  title: 'Inversify Framework',
  trailingSlash: true,
  url: 'https://inversify.github.io',
};

export default config;
