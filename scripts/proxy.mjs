import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function startReverseProxy({
  listenPort = 3000,
  tenantPort = 3001,
  masterPort = 3002,
  apiPort = 4000,
  host,
} = {}) {
  function resolveTarget(rawUrl = '/') {
    const pathname = rawUrl.split('?')[0] || '/';
    if (pathname === '/api' || pathname.startsWith('/api/')) {
      return { port: apiPort, label: 'api' };
    }
    if (pathname === '/admin' || pathname.startsWith('/admin/')) {
      return { port: masterPort, label: 'master' };
    }
    if (pathname === '/app' || pathname.startsWith('/app/')) {
      return { port: tenantPort, label: 'tenant' };
    }
    return null;
  }

  const server = http.createServer((req, res) => {
    const rawUrl = req.url || '/';
    const qIdx = rawUrl.indexOf('?');
    const pathname = qIdx === -1 ? rawUrl : rawUrl.slice(0, qIdx);
    const search = qIdx === -1 ? '' : rawUrl.slice(qIdx);

    if (pathname === '/' && (req.method === 'GET' || req.method === 'HEAD')) {
      res.writeHead(302, { Location: `/app${search}` });
      res.end();
      return;
    }

    if (pathname === '/login' && (req.method === 'GET' || req.method === 'HEAD')) {
      res.writeHead(302, { Location: `/app/login${search}` });
      res.end();
      return;
    }

    const target = resolveTarget(rawUrl);
    if (!target) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          error: {
            code: 'not_found',
            message: `No upstream mapped for "${pathname}". Valid prefixes: /app, /admin, /api, /login`,
          },
        }),
      );
      return;
    }

    const headers = { ...req.headers };
    headers['x-forwarded-host'] = req.headers.host || `localhost:${listenPort}`;
    headers['x-forwarded-proto'] = 'http';
    if (req.socket.remoteAddress) {
      headers['x-forwarded-for'] = req.headers['x-forwarded-for']
        ? `${req.headers['x-forwarded-for']}, ${req.socket.remoteAddress}`
        : req.socket.remoteAddress;
    }

    const proxyReq = http.request(
      {
        hostname: '127.0.0.1',
        port: target.port,
        path: rawUrl,
        method: req.method,
        headers,
      },
      (proxyRes) => {
        res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
        proxyRes.pipe(res);
      },
    );

    proxyReq.on('error', (err) => {
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            error: {
              code: 'bad_gateway',
              message: `Upstream ${target.label} (${target.port}) unavailable: ${err.message}`,
            },
          }),
        );
      } else {
        res.end();
      }
    });

    req.pipe(proxyReq);
  });

  // WebSocket & Next.js HMR upgrade forwarding
  server.on('upgrade', (req, clientSocket, head) => {
    const rawUrl = req.url || '/';
    const target = resolveTarget(rawUrl);
    if (!target) {
      clientSocket.destroy();
      return;
    }

    const upstream = net.connect(target.port, '127.0.0.1', () => {
      let headerBlock = `${req.method || 'GET'} ${rawUrl} HTTP/${req.httpVersion || '1.1'}\r\n`;
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        headerBlock += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
      }
      headerBlock += '\r\n';
      upstream.write(headerBlock);
      if (head && head.length > 0) {
        upstream.write(head);
      }
      clientSocket.pipe(upstream).pipe(clientSocket);
    });

    upstream.on('error', () => clientSocket.destroy());
    clientSocket.on('error', () => upstream.destroy());
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    const onListen = () => resolve(server);
    if (host) {
      server.listen(listenPort, host, onListen);
    } else {
      server.listen(listenPort, onListen);
    }
  });
}

const __filename = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  const port = Number(process.env['PROXY_PORT'] || '3000');
  const tenantPort = Number(process.env['TENANT_PORT'] || '3001');
  const masterPort = Number(process.env['MASTER_PORT'] || '3002');
  const apiPort = Number(process.env['API_PORT'] || '4000');
  startReverseProxy({ listenPort: port, tenantPort, masterPort, apiPort })
    .then(() => {
      console.log(`[proxy] Reverse proxy listening on http://localhost:${port}`);
    })
    .catch((err) => {
      console.error('[proxy] Failed to bind:', err);
      process.exit(1);
    });
}
