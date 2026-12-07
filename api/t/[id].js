// Vercel serverless function: /api/t/<token>
// Fetches the transmittal from the Apps Script web app and returns it under this domain.
// The browser never redirects, so the address bar stays on the custom domain.
// Set APPS_SCRIPT_URL in Vercel > Project > Settings > Environment Variables, for example:
// https://script.google.com/macros/s/DEPLOYMENT_ID/exec
//
// IMPORTANT: the request uses &raw=1. Without it, Apps Script answers with Google's
// HtmlService wrapper, which loads the real page in a googleusercontent.com iframe and
// references /static/macros/... with RELATIVE urls. Served from this domain those 404,
// `goog` never loads, and the page renders blank. With raw=1, Code.gs returns
// renderPublicHtml_() itself as JSON: one self-contained document, no iframe, no assets.

const TOKEN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WEB_APP = /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/;

const SHELL_CSS =
  'html,body{margin:0;padding:0;background:#d5d5d5;color:#222;' +
  'font-family:Arial,Helvetica,sans-serif;}body{padding:28px 16px 48px;}' +
  '.sheet{max-width:880px;margin:0 auto;background:#fff;border:1px solid #e5e5e5;}' +
  '.sheet-head{background:#f5f5f5;border-bottom:1px solid #ececec;padding:18px 22px;text-align:center;}' +
  '.sheet-head h1{margin:0;font-size:22px;letter-spacing:.04em;}' +
  '.missing{padding:28px 22px 36px;font-size:16px;}';

/** A page shaped like the app's own not-found screen. */
function messagePage(text) {
  return (
    '<!DOCTYPE html><html><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>Submission</title><style>' + SHELL_CSS + '</style></head><body>' +
    '<article class="sheet"><header class="sheet-head"><h1>SUBMISSION</h1></header>' +
    '<p class="missing">' + text + '</p></article></body></html>'
  );
}

function send(res, status, body, cacheControl) {
  res.status(status);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.setHeader('Cache-Control', cacheControl || 'no-store');
  res.send(body);
}

function escapeHtml(value) {
  return String(value).replace(/[<>&"]/g, function (c) {
    return { '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c];
  });
}

module.exports = async function handler(req, res) {
  const id = String((req.query && req.query.id) || '');
  if (!TOKEN.test(id)) {
    send(res, 404, messagePage('Transmittal not found or the link is invalid.'));
    return;
  }

  const webApp = process.env.APPS_SCRIPT_URL || '';
  if (!WEB_APP.test(webApp)) {
    send(res, 500, messagePage('The transmittal service is not configured.'));
    return;
  }

  let payload;
  try {
    const upstream = await fetch(webApp + '?id=' + encodeURIComponent(id) + '&raw=1', {
      redirect: 'follow',
      headers: { Accept: 'application/json' },
    });
    payload = JSON.parse(await upstream.text());
  } catch (err) {
    // Network failure, or Apps Script answered with HTML because the raw=1 branch
    // has not been deployed yet.
    send(res, 502, messagePage('The transmittal could not be loaded. Please try again shortly.'));
    return;
  }

  if (!payload || typeof payload.html !== 'string') {
    send(res, 502, messagePage('The transmittal could not be loaded. Please try again shortly.'));
    return;
  }

  if (!payload.found) {
    send(res, 404, payload.html);
    return;
  }

  // pageShell_ hardcodes <title>Submission</title>; put back the per-transmittal
  // title the HtmlService wrapper used to set, e.g. "Submission TR07".
  const page = payload.title && payload.title !== 'Transmittal'
    ? payload.html.replace(
        '<title>Submission</title>',
        '<title>' + escapeHtml(payload.title) + '</title>'
      )
    : payload.html;

  // Public page, identical for every visitor. A project-token link shows the latest
  // version, so 60s is the staleness window.
  send(res, 200, page, 'public, s-maxage=60, stale-while-revalidate=600');
};
