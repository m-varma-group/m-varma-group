// Vercel serverless function: /api/t/<token>
// Fetches the transmittal from the Apps Script web app and returns it under this domain.
// The browser never redirects, so the address bar stays on the custom domain.
// Set APPS_SCRIPT_URL in Vercel > Project > Settings > Environment Variables, for example:
// https://script.google.com/macros/s/DEPLOYMENT_ID/exec

const TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WEB_APP = /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/;

module.exports = async function handler(req, res) {
  const id = String((req.query && req.query.id) || '');
  if (!TOKEN.test(id)) {
    res.status(404).send('Not found');
    return;
  }

  const webApp = process.env.APPS_SCRIPT_URL || '';
  if (!WEB_APP.test(webApp)) {
    res.status(500).send('The transmittal service is not configured.');
    return;
  }

  try {
    const upstream = await fetch(webApp + '?id=' + encodeURIComponent(id), {
      redirect: 'follow',
      headers: { Accept: 'text/html' },
    });
    const body = await upstream.text();
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    res.status(upstream.status).send(body);
  } catch (err) {
    res.status(502).send('The transmittal could not be loaded. Please try again.');
  }
};
