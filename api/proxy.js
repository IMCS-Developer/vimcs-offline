/**
 * Vercel Serverless Proxy Function (/api/proxy)
 * Menjembatani request HTTPS dari browser (Chrome, Edge, Mobile Chrome, Safari, dll)
 * ke backend Django HTTP (http://103.15.226.184) tanpa terkena blokir Mixed Content atau 405.
 */

const DEFAULT_BACKEND_URL = 'http://103.15.226.184';

function resolveBackendBase(rawTarget) {
  if (!rawTarget || typeof rawTarget !== 'string') return DEFAULT_BACKEND_URL;
  const trimmed = rawTarget.trim().replace(/\/+$/, '');
  const lower = trimmed.toLowerCase();
  // Cegah SSRF ke localhost / loopback
  if (
    (!lower.startsWith('http://') && !lower.startsWith('https://')) ||
    lower.includes('localhost') ||
    lower.includes('127.0.0') ||
    lower.includes('127.0.1') ||
    lower.includes('0.0.0.0')
  ) {
    return DEFAULT_BACKEND_URL;
  }
  return trimmed;
}

export default async function handler(req, res) {
  // CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Accept, X-Requested-With');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const reqUrl = new URL(req.url || '/', `https://${req.headers.host || 'localhost'}`);
    const rawPath = reqUrl.searchParams.get('path') || '';
    const rawTarget = reqUrl.searchParams.get('target') || '';

    if (!rawPath) {
      return res.status(400).json({
        error: 'Missing path parameter',
        message: 'Parameter query "path" wajib diisi (misal: ?path=jetty-tanks/)',
      });
    }

    const backendBase = resolveBackendBase(rawTarget);

    // Kumpulkan query parameter tambahan selain 'path' dan 'target'
    const forwardParams = new URLSearchParams();
    for (const [key, value] of reqUrl.searchParams.entries()) {
      if (key !== 'path' && key !== 'target') {
        forwardParams.append(key, value);
      }
    }
    const queryString = forwardParams.toString() ? `?${forwardParams.toString()}` : '';

    // Pastikan path bersih dan memiliki trailing slash agar Django REST Framework tidak melakukan 301 redirect
    let cleanPath = rawPath.replace(/^\/+/, '').replace(/^api\/+/, '');
    if (cleanPath && !cleanPath.endsWith('/')) {
      cleanPath += '/';
    }

    const targetUrl = `${backendBase}/api/${cleanPath}${queryString}`;

    // Header forwarding
    const forwardHeaders = {
      Accept: req.headers.accept || 'application/json',
    };
    if (req.headers['content-type']) {
      forwardHeaders['Content-Type'] = req.headers['content-type'];
    } else if (['POST', 'PUT', 'PATCH'].includes(req.method)) {
      forwardHeaders['Content-Type'] = 'application/json';
    }
    if (req.headers.authorization) {
      forwardHeaders.Authorization = req.headers.authorization;
    }

    // Body forwarding untuk method yang membawa payload
    let body = undefined;
    if (['POST', 'PUT', 'PATCH'].includes(req.method)) {
      if (req.body !== undefined && req.body !== null) {
        body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
      }
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);

    const backendRes = await fetch(targetUrl, {
      method: req.method,
      headers: forwardHeaders,
      body,
      redirect: 'follow',
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    const responseText = await backendRes.text();

    res.setHeader('X-Proxy-Target', targetUrl);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    if (backendRes.status === 204) {
      return res.status(204).end();
    }
    const contentType = backendRes.headers.get('content-type');
    if (contentType) {
      res.setHeader('Content-Type', contentType);
    }

    return res.status(backendRes.status).send(responseText);
  } catch (error) {
    const isAbort = error?.name === 'AbortError';
    return res.status(isAbort ? 504 : 502).json({
      error: isAbort ? 'Gateway Timeout' : 'Bad Gateway',
      message: isAbort
        ? 'Backend server tidak merespon dalam 15 detik'
        : error?.message || 'Gagal menghubungi backend server',
    });
  }
}
