/**
 * Vercel Serverless Proxy Function
 * Menjembatani request API (GET, POST, PUT, DELETE, OPTIONS) dari frontend HTTPS Vercel
 * ke backend Django HTTP (http://103.15.226.184) untuk menghindari kendala Mixed Content & 405 Method Not Allowed.
 */

export default async function handler(req, res) {
  // Set CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Accept, X-Requested-With');

  // Handle preflight OPTIONS
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const rawUrl = req.url || '';
    const urlObj = new URL(rawUrl, `http://${req.headers.host || '103.15.226.184'}`);
    
    // Path parameter passed from vercel rewrite
    let subPath = urlObj.searchParams.get('path') || '';
    
    // Jika tidak ada di searchParams, bersihkan dari pathname
    if (!subPath) {
      subPath = urlObj.pathname.replace(/^\/api\/?/, '');
    }

    // Teruskan query parameters lain (selain param 'path')
    const queryParams = new URLSearchParams();
    for (const [key, value] of urlObj.searchParams.entries()) {
      if (key !== 'path') {
        queryParams.append(key, value);
      }
    }
    const queryString = queryParams.toString() ? `?${queryParams.toString()}` : '';

    // Pastikan trailing slash tetap ada untuk Django REST Framework
    let cleanSubPath = subPath.replace(/^\/+/, '');
    if (cleanSubPath && !cleanSubPath.endsWith('/') && !cleanSubPath.includes('?')) {
      cleanSubPath += '/';
    }

    const targetUrl = `http://103.15.226.184/api/${cleanSubPath}${queryString}`;

    // Header forwarding
    const forwardHeaders = {
      Accept: 'application/json',
      'Content-Type': req.headers['content-type'] || 'application/json',
    };
    if (req.headers.authorization) {
      forwardHeaders.Authorization = req.headers.authorization;
    }

    // Body forwarding untuk POST / PUT / PATCH
    let body = undefined;
    if (['POST', 'PUT', 'PATCH'].includes(req.method)) {
      if (typeof req.body === 'object' && req.body !== null) {
        body = JSON.stringify(req.body);
      } else if (typeof req.body === 'string') {
        body = req.body;
      }
    }

    const backendRes = await fetch(targetUrl, {
      method: req.method,
      headers: forwardHeaders,
      body,
    });

    const responseText = await backendRes.text();

    res.status(backendRes.status);
    const contentType = backendRes.headers.get('content-type');
    if (contentType) {
      res.setHeader('Content-Type', contentType);
    }
    return res.send(responseText);
  } catch (error) {
    return res.status(502).json({
      error: 'Proxy Error',
      message: error.message || 'Gagal menghubungi backend server',
    });
  }
}
