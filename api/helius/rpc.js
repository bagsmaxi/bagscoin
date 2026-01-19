const https = require('https');

const HELIUS_RPC_URL = process.env.HELIUS_RPC_URL;

// Whitelist of allowed RPC methods to prevent API abuse
const ALLOWED_METHODS = [
  'getSignaturesForAddress',
  'getTransaction',
  'searchAssets',
  'getAsset',
  'getAssetsByOwner'
];

function proxyRequest(targetUrl, body) {
  return new Promise((resolve, reject) => {
    const url = new URL(targetUrl);
    const options = {
      hostname: url.hostname,
      port: 443,
      path: url.pathname + url.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      }
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve({ statusCode: res.statusCode, data }));
    });

    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const requestBody = req.body;

    // Validate the RPC method is in our whitelist
    if (!requestBody || !requestBody.method) {
      return res.status(400).json({ error: 'Missing RPC method' });
    }

    if (!ALLOWED_METHODS.includes(requestBody.method)) {
      return res.status(403).json({ error: 'RPC method not allowed' });
    }

    const body = JSON.stringify(requestBody);
    const result = await proxyRequest(HELIUS_RPC_URL, body);
    res.status(result.statusCode).send(result.data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
