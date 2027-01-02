import { eduDocs } from "./docs-plugin.ts";
import { defineConfig, loadEnv, type ProxyOptions } from 'vite'
import react from '@vitejs/plugin-react'
import http from 'http'
import zlib from 'zlib'
import path from 'path';
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { avatarCharacters } from '@popcornt/ui'

// Profiles store absolute /avatars/<character>.svg URLs. Keep those URLs
// available to old clients in dev and production, using the installed artwork.
const resolveAsset = createRequire(import.meta.url).resolve
const portraits = new Map(avatarCharacters.map(key => [
  '/avatars/' + key + '.svg',
  readFileSync(resolveAsset('@popcornt/ui/avatars/' + key + '.svg')),
] as const))

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiTarget = env.VITE_API_TARGET || 'http://localhost:8000'
  const apiUrl = new URL(apiTarget)
  const localApi = ['localhost', '127.0.0.1', '[::1]'].includes(apiUrl.hostname)
    || apiUrl.origin === 'http://backend:8000' // Local Compose service
  const storybookTarget = env.VITE_STORYBOOK_TARGET || process.env.VITE_STORYBOOK_TARGET || 'http://localhost:6006'
  const storageBucket = env.OBJECT_STORAGE_BUCKET || ''
  const storagePath = storageBucket.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const storageProxy: Record<string, ProxyOptions> = env.STORAGE_MODE === 'bundled' && storageBucket ? {
    [`^/${storagePath}(/|\\?|$)`]: {
      target: env.VITE_STORAGE_TARGET || 'http://localhost:9000',
      changeOrigin: false,
      configure: (proxy) => {
        proxy.on('proxyReq', (proxyReq) => proxyReq.removeHeader('cookie'))
        proxy.on('proxyRes', (proxyRes) => {
          proxyRes.headers['content-type'] = 'application/octet-stream'
          proxyRes.headers['content-disposition'] = 'attachment'
          proxyRes.headers['x-content-type-options'] = 'nosniff'
          proxyRes.headers['cache-control'] = 'private, no-store'
          delete proxyRes.headers['set-cookie']
        })
      },
    },
  } : {}
  const livekitProxy: Record<string, ProxyOptions> = env.MEDIA_MODE === 'bundled' ? {
    '^/livekit(/|\\?|$)': {
      target: env.VITE_LIVEKIT_TARGET || 'http://localhost:7883',
      changeOrigin: false,
      ws: true,
      rewrite: (reqPath) => reqPath.replace(/^\/livekit\/?/, '/'),
      configure: (proxy) => {
        proxy.on('proxyReq', (proxyReq) => proxyReq.removeHeader('cookie'))
        proxy.on('proxyReqWs', (proxyReq) => proxyReq.removeHeader('cookie'))
      },
    },
  } : {}
  return {
    plugins: [
      {
        name: 'edu-avatar-urls',
        generateBundle() {
          for (const [url, source] of portraits) {
            this.emitFile({ type: 'asset', fileName: url.slice(1), source })
          }
        },
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const image = portraits.get((req.url ?? '').split('?')[0])
            if (!image || (req.method !== 'GET' && req.method !== 'HEAD')) return next()
            res.setHeader('Content-Type', 'image/svg+xml')
            res.end(image)
          })
        },
      },
      eduDocs(path.resolve(import.meta.dirname, "public/docs")),
      react(),
      {
        name: 'storybook-trailing-slash-redirect',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            if (req.url === '/dev/storybook') {
              res.statusCode = 302
              res.setHeader('Location', '/dev/storybook/')
              res.end()
              return
            }
            next()
          })
        },
      },
      {
        // Proxy Storybook-specific absolute paths that bypass /dev/storybook prefix.
        // These are paths that Storybook's Vite generates in JS modules.
        name: 'storybook-absolute-paths-proxy',
        configureServer(server) {
          const sbUrl = new URL(storybookTarget)

          function proxyToStorybook(req: http.IncomingMessage, res: http.ServerResponse) {
            const proxyReq = http.request(
              {
                hostname: sbUrl.hostname,
                port: sbUrl.port,
                path: req.url,
                method: req.method,
                headers: { ...req.headers, host: `${sbUrl.hostname}:${sbUrl.port}` },
              },
              (proxyRes) => {
                res.writeHead(proxyRes.statusCode ?? 502, proxyRes.headers)
                proxyRes.pipe(res)
              },
            )
            req.pipe(proxyReq)
            proxyReq.on('error', () => {
              res.statusCode = 502
              res.end('Storybook proxy error')
            })
          }

          server.middlewares.use((req, res, next) => {
            const url = req.url || ''
            // Storybook pre-bundled deps — unique path, won't conflict with frontend
            if (url.includes('/node_modules/.cache/storybook/')) {
              return proxyToStorybook(req, res)
            }
            // Storybook config files — fallback if path rewrite in proxy was missed
            if (url.startsWith('/.storybook/')) {
              return proxyToStorybook(req, res)
            }
            next()
          })
        },
      },
    ],
    build: {
      rollupOptions: {
        input: {
          main: path.resolve(import.meta.dirname, 'index.html'),
        },
        output: {
          entryFileNames: 'assets/[name]-[hash].js',
        }
      }
    },
    server: {
      host: true, // Listen on all addresses
      allowedHosts: ['localhost', '127.0.0.1', '0.0.0.0', 'q-judge.quan.wtf', 'q-judge-dev.quan.wtf'],
      proxy: {
        ...livekitProxy,
        ...storageProxy,
        '/api': {
          target: apiTarget,
          // Keep the browser Host for local Django's same-origin CSRF check on any Vite port.
          changeOrigin: !localApi,
        },
        // MCP endpoint and its OAuth protected-resource metadata (RFC 9728).
        '/.well-known/oauth-protected-resource': {
          target: env.VITE_MCP_TARGET || 'http://localhost:9000',
          changeOrigin: false,
        },
        '^/mcp(/|$)': {
          target: env.VITE_MCP_TARGET || 'http://localhost:9000',
          changeOrigin: false,
        },
        '/.well-known': {
          target: env.VITE_API_TARGET || 'http://localhost:8000',
          changeOrigin: true,
        },
        '^/o/': {
          target: env.VITE_API_TARGET || 'http://localhost:8000',
          changeOrigin: true,
        },
        '/django-admin': {
          target: env.VITE_API_TARGET || 'http://localhost:8000',
          changeOrigin: true,
        },
        '/admin': {
          target: env.VITE_API_TARGET || 'http://localhost:8000',
          changeOrigin: true,
        },
        '/static': {
          target: env.VITE_API_TARGET || 'http://localhost:8000',
          changeOrigin: true,
        },
        '/media': {
          target: env.VITE_API_TARGET || 'http://localhost:8000',
          changeOrigin: true,
        },
        // Proxy Storybook dev server.
        // selfHandleResponse lets us rewrite __x00__ (null byte encoding) in
        // responses — Cloudflare Tunnel blocks URLs containing __x00__.
        '/dev/storybook': {
          target: storybookTarget,
          changeOrigin: true,
          ws: true,
          selfHandleResponse: true,
          rewrite: (reqPath: string) => {
            const cleaned = reqPath.replace(/^\/dev\/storybook/, '')
            return cleaned || '/'
          },
          configure: (proxy) => {
            // Remove accept-encoding so upstream doesn't compress responses,
            // making text rewriting simpler
            proxy.on('proxyReq', (proxyReq) => {
              proxyReq.removeHeader('accept-encoding')
            })
            proxy.on('proxyRes', (proxyRes, _req, res) => {
              const contentType = proxyRes.headers['content-type'] || ''
              const isText = contentType.includes('text/') ||
                contentType.includes('javascript') ||
                contentType.includes('json')

              if (isText) {
                // Buffer and decompress (if needed) text responses,
                // then rewrite __x00__ virtual module URLs
                const chunks: Buffer[] = []
                proxyRes.on('data', (chunk: Buffer) => chunks.push(chunk))
                proxyRes.on('end', () => {
                  const raw = Buffer.concat(chunks)
                  const encoding = proxyRes.headers['content-encoding']

                  const rewriteAndSend = (buf: Buffer) => {
                    let body = buf.toString()
                    // Rewrite Vite virtual module URLs (Cloudflare blocks __x00__)
                    body = body.replaceAll(
                      '/@id/__x00__virtual:/@storybook/',
                      '/dev/storybook/_sb_vmod/'
                    )
                    // Prefix ALL Storybook absolute paths so they route through the proxy.
                    // Without this, the browser fetches them from the frontend Vite
                    // (causing dual-React and other module resolution issues).
                    const prefixes = ['/@vite/', '/@id/', '/@fs/', '/@react-refresh', '/.storybook/', '/src/', '/node_modules/']
                    for (const p of prefixes) {
                      body = body.replaceAll(`"${p}`, `"/dev/storybook${p}`)
                      body = body.replaceAll(`'${p}`, `'/dev/storybook${p}`)
                    }
                    const out = Buffer.from(body)
                    const headers = { ...proxyRes.headers }
                    delete headers['transfer-encoding']
                    delete headers['content-encoding']
                    headers['content-length'] = String(out.length)
                    res.writeHead(proxyRes.statusCode ?? 200, headers)
                    res.end(out)
                  }

                  if (encoding === 'gzip') {
                    zlib.gunzip(raw, (err, decoded) => {
                      rewriteAndSend(err ? raw : decoded)
                    })
                  } else if (encoding === 'br') {
                    zlib.brotliDecompress(raw, (err, decoded) => {
                      rewriteAndSend(err ? raw : decoded)
                    })
                  } else if (encoding === 'deflate') {
                    zlib.inflate(raw, (err, decoded) => {
                      rewriteAndSend(err ? raw : decoded)
                    })
                  } else {
                    rewriteAndSend(raw)
                  }
                })
              } else {
                // Binary responses: pass through unchanged
                res.writeHead(proxyRes.statusCode ?? 200, proxyRes.headers)
                proxyRes.pipe(res)
              }
            })
          },
        },
      }
    },
    resolve: {
      // Math in Markdown, Mermaid and answer documents must match our KaTeX fonts.
      dedupe: ['katex'],
      alias: {
        '@copilot/testing': path.resolve(import.meta.dirname, './src/shared/copilot/testing/index.ts'),
        '@copilot': path.resolve(import.meta.dirname, './src/shared/copilot/index.ts'),
        '@': path.resolve(import.meta.dirname, './src'),
        '~': path.resolve(import.meta.dirname, './node_modules'),

      },
    },
  }
})
