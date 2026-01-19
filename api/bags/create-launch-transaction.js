const https = require('https');

const BAGS_API_KEY = process.env.BAGS_API_KEY;
const PARTNER_CONFIG_KEY = process.env.PARTNER_CONFIG_KEY || 'BoWTinLevvUkb8kRrcmfVnmqq8uKKetTwsc2eEJcrxZp';

function proxyRequest(targetUrl, body) {
  return new Promise((resolve, reject) => {
    const url = new URL(targetUrl);
    const postData = JSON.stringify(body);

    const options = {
      hostname: url.hostname,
      port: 443,
      path: url.pathname + url.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData),
        'Accept': 'application/json',
        'x-api-key': BAGS_API_KEY
      }
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve({ statusCode: res.statusCode, data }));
    });

    req.on('error', reject);
    req.write(postData);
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
    const { ipfs, tokenMint, wallet, initialBuyLamports } = req.body;

    if (!tokenMint || !wallet) {
      return res.status(400).json({ error: 'Missing required fields: tokenMint, wallet' });
    }

    // Build request body for Bags.fm API
    const requestBody = {
      ipfs,
      tokenMint,
      wallet,
      initialBuyLamports: initialBuyLamports || 0,
      partnerConfigKey: PARTNER_CONFIG_KEY
    };

    const targetUrl = 'https://public-api-v2.bags.fm/api/v1/token-launch/create-launch-transaction';
    const result = await proxyRequest(targetUrl, requestBody);

    res.status(result.statusCode).send(result.data);
  } catch (error) {
    console.error('Error creating launch transaction:', error);
    res.status(500).json({ error: error.message });
  }
};
