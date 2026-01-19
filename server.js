/**
 * Simple local development server for Bags Index
 * Run: node server.js
 * Then open: http://localhost:3001
 */

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { BagsSDK } = require('@bagsfm/bags-sdk');
const { Connection } = require('@solana/web3.js');

// Load environment variables (for production)
require('dotenv').config();

const PORT = process.env.PORT || 3001;

// API Configuration from environment variables (NO FALLBACKS - must be set in .env)
const BAGS_API_KEY = process.env.BAGS_API_KEY;
const HELIUS_RPC_URL = process.env.HELIUS_RPC_URL;
const PARTNER_CONFIG_KEY = process.env.PARTNER_CONFIG_KEY;

// Validate required environment variables
if (!BAGS_API_KEY || !HELIUS_RPC_URL) {
    console.error('ERROR: Missing required environment variables. Please set BAGS_API_KEY and HELIUS_RPC_URL in .env file');
    process.exit(1);
}

// Simple in-memory rate limiting
const rateLimitStore = new Map();
const RATE_LIMIT_WINDOW = 60000; // 1 minute
const RATE_LIMIT_MAX = 100; // max requests per window per IP

function checkRateLimit(ip) {
    const now = Date.now();
    const record = rateLimitStore.get(ip);

    if (!record || now - record.windowStart > RATE_LIMIT_WINDOW) {
        rateLimitStore.set(ip, { windowStart: now, count: 1 });
        return true;
    }

    if (record.count >= RATE_LIMIT_MAX) {
        return false;
    }

    record.count++;
    return true;
}

// Input validation for Solana addresses (base58, 32-44 chars)
function isValidSolanaAddress(address) {
    if (!address || typeof address !== 'string') return false;
    if (address.length < 32 || address.length > 44) return false;
    // Base58 character set
    return /^[1-9A-HJ-NP-Za-km-z]+$/.test(address);
}

// Initialize Bags SDK
let bagsSDK = null;
async function initBagsSDK() {
    try {
        const connection = new Connection(HELIUS_RPC_URL);
        bagsSDK = new BagsSDK({
            apiKey: BAGS_API_KEY,
            connection: connection
        });
        console.log('Bags SDK initialized successfully');
    } catch (error) {
        console.error('Failed to initialize Bags SDK:', error.message);
    }
}
initBagsSDK();

const MIME_TYPES = {
    '.html': 'text/html',
    '.css': 'text/css',
    '.js': 'application/javascript',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon'
};

/**
 * Proxy request to external API
 */
function proxyRequest(targetUrl, req, res, method = 'GET', body = null) {
    const url = new URL(targetUrl);

    const options = {
        hostname: url.hostname,
        port: 443,
        path: url.pathname + url.search,
        method: method,
        headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'User-Agent': 'BagscreenerApp/1.0'
        }
    };

    if (body) {
        options.headers['Content-Length'] = Buffer.byteLength(body);
    }

    const proxyReq = https.request(options, (proxyRes) => {
        let data = '';
        proxyRes.on('data', chunk => data += chunk);
        proxyRes.on('end', () => {
            res.writeHead(proxyRes.statusCode, {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            });
            res.end(data);
        });
    });

    proxyReq.on('error', (err) => {
        console.error('Proxy error:', err);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
    });

    if (body) {
        proxyReq.write(body);
    }
    proxyReq.end();
}

/**
 * Proxy request to Bags API with authentication
 */
function proxyRequestWithAuth(targetUrl, req, res, method = 'GET', body = null) {
    const url = new URL(targetUrl);

    const options = {
        hostname: url.hostname,
        port: 443,
        path: url.pathname + url.search,
        method: method,
        headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            'User-Agent': 'BagscreenerApp/1.0',
            'x-api-key': BAGS_API_KEY
        }
    };

    if (body) {
        options.headers['Content-Length'] = Buffer.byteLength(body);
    }

    const proxyReq = https.request(options, (proxyRes) => {
        let data = '';
        proxyRes.on('data', chunk => data += chunk);
        proxyRes.on('end', () => {
            // Log response for debugging
            if (proxyRes.statusCode >= 400) {
                console.log(`Bags API Error (${proxyRes.statusCode}):`, data);
            }
            res.writeHead(proxyRes.statusCode, {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            });
            res.end(data);
        });
    });

    proxyReq.on('error', (err) => {
        console.error('Bags API proxy error:', err);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
    });

    if (body) {
        proxyReq.write(body);
    }
    proxyReq.end();
}

const server = http.createServer(async (req, res) => {
    // Get client IP for rate limiting
    const clientIP = req.headers['x-forwarded-for']?.split(',')[0] || req.socket.remoteAddress || 'unknown';
    console.log(`${req.method} ${req.url} [${clientIP}]`);

    // Handle CORS preflight
    if (req.method === 'OPTIONS') {
        res.writeHead(204, {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type'
        });
        res.end();
        return;
    }

    // Rate limiting for API endpoints
    if (req.url.startsWith('/api/')) {
        if (!checkRateLimit(clientIP)) {
            res.writeHead(429, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Too many requests. Please try again later.' }));
            return;
        }
    }

    // Jupiter API proxy - Quote (using lite-api.jup.ag - public endpoint)
    if (req.url.startsWith('/api/jupiter/quote')) {
        const queryString = req.url.split('?')[1] || '';
        const targetUrl = `https://lite-api.jup.ag/swap/v1/quote?${queryString}`;
        console.log('Proxying to Jupiter quote:', targetUrl);
        proxyRequest(targetUrl, req, res);
        return;
    }

    // Jupiter API proxy - Swap
    if (req.url === '/api/jupiter/swap' && req.method === 'POST') {
        let body = '';
        req.on('data', chunk => body += chunk);
        req.on('end', () => {
            console.log('Proxying to Jupiter swap');
            proxyRequest('https://lite-api.jup.ag/swap/v1/swap', req, res, 'POST', body);
        });
        return;
    }

    // Bags API - Get Token Creator Info
    if (req.url.startsWith('/api/bags/creator')) {
        const urlParams = new URL(req.url, `http://localhost:${PORT}`);
        const tokenMint = urlParams.searchParams.get('tokenMint');

        if (!tokenMint || !isValidSolanaAddress(tokenMint)) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Invalid or missing tokenMint parameter' }));
            return;
        }

        console.log('Fetching creator info for:', tokenMint);
        const targetUrl = `https://public-api-v2.bags.fm/api/v1/token-launch/creator/v3?tokenMint=${tokenMint}`;
        proxyRequestWithAuth(targetUrl, req, res);
        return;
    }

    // Bags API - Get Token Claim Stats
    if (req.url.startsWith('/api/bags/claim-stats')) {
        const urlParams = new URL(req.url, `http://localhost:${PORT}`);
        const tokenMint = urlParams.searchParams.get('tokenMint');

        if (!tokenMint || !isValidSolanaAddress(tokenMint)) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Invalid or missing tokenMint parameter' }));
            return;
        }

        console.log('Fetching claim stats for:', tokenMint);
        const targetUrl = `https://public-api-v2.bags.fm/api/v1/token-launch/claim-stats?tokenMint=${tokenMint}`;
        proxyRequestWithAuth(targetUrl, req, res);
        return;
    }

    // Bags API - Get Token Lifetime Fees
    if (req.url.startsWith('/api/bags/lifetime-fees')) {
        const urlParams = new URL(req.url, `http://localhost:${PORT}`);
        const tokenMint = urlParams.searchParams.get('tokenMint');

        if (!tokenMint || !isValidSolanaAddress(tokenMint)) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Invalid or missing tokenMint parameter' }));
            return;
        }

        console.log('Fetching lifetime fees for:', tokenMint);
        const targetUrl = `https://public-api-v2.bags.fm/api/v1/token-launch/lifetime-fees?tokenMint=${tokenMint}`;
        proxyRequestWithAuth(targetUrl, req, res);
        return;
    }

    // Helius RPC Proxy - for token discovery (restricted methods only)
    if (req.url === '/api/helius/rpc' && req.method === 'POST') {
        let body = '';
        let bodySize = 0;
        const MAX_BODY_SIZE = 50000; // 50KB limit

        req.on('data', chunk => {
            bodySize += chunk.length;
            if (bodySize > MAX_BODY_SIZE) {
                res.writeHead(413, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Request body too large' }));
                req.destroy();
                return;
            }
            body += chunk;
        });
        req.on('end', () => {
            try {
                const parsed = JSON.parse(body);

                // Whitelist allowed RPC methods to prevent API abuse
                const allowedMethods = [
                    'getSignaturesForAddress',
                    'getTransaction',
                    'searchAssets',
                    'getAsset',
                    'getAssetsByOwner'
                ];

                if (!parsed.method || !allowedMethods.includes(parsed.method)) {
                    res.writeHead(403, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ error: 'RPC method not allowed' }));
                    return;
                }

                console.log('Proxying Helius RPC request:', parsed.method);
                proxyRequest(HELIUS_RPC_URL, req, res, 'POST', body);
            } catch (e) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Invalid JSON body' }));
            }
        });
        return;
    }

    // Bags API - Create Token Info (for token launch)
    if (req.url === '/api/bags/create-token-info' && req.method === 'POST') {
        let body = '';
        req.on('data', chunk => body += chunk);
        req.on('end', async () => {
            try {
                const data = JSON.parse(body);
                console.log('Creating token info for:', data.name);

                // Build multipart form data
                const boundary = '----FormBoundary' + Math.random().toString(36).substring(2);

                // Add image first (SDK expects 'image' field, not 'file')
                const imageData = data.image.split(',')[1] || data.image;
                const imageBuffer = Buffer.from(imageData, 'base64');
                const imageMimeType = data.image.startsWith('data:image/png') ? 'image/png' :
                                      data.image.startsWith('data:image/gif') ? 'image/gif' :
                                      data.image.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';

                let formDataText = `--${boundary}\r\n`;
                formDataText += `Content-Disposition: form-data; name="image"; filename="token.${imageMimeType.split('/')[1]}"\r\n`;
                formDataText += `Content-Type: ${imageMimeType}\r\n\r\n`;

                // Text fields go after binary
                let textFields = '';
                textFields += `--${boundary}\r\n`;
                textFields += `Content-Disposition: form-data; name="name"\r\n\r\n`;
                textFields += `${data.name}\r\n`;

                textFields += `--${boundary}\r\n`;
                textFields += `Content-Disposition: form-data; name="symbol"\r\n\r\n`;
                textFields += `${data.symbol}\r\n`;

                textFields += `--${boundary}\r\n`;
                textFields += `Content-Disposition: form-data; name="description"\r\n\r\n`;
                textFields += `${data.description}\r\n`;

                if (data.twitter) {
                    textFields += `--${boundary}\r\n`;
                    textFields += `Content-Disposition: form-data; name="twitter"\r\n\r\n`;
                    textFields += `${data.twitter}\r\n`;
                }
                if (data.telegram) {
                    textFields += `--${boundary}\r\n`;
                    textFields += `Content-Disposition: form-data; name="telegram"\r\n\r\n`;
                    textFields += `${data.telegram}\r\n`;
                }
                if (data.website) {
                    textFields += `--${boundary}\r\n`;
                    textFields += `Content-Disposition: form-data; name="website"\r\n\r\n`;
                    textFields += `${data.website}\r\n`;
                }

                const formDataBuffer = Buffer.concat([
                    Buffer.from(formDataText, 'utf-8'),
                    imageBuffer,
                    Buffer.from(`\r\n${textFields}--${boundary}--\r\n`, 'utf-8')
                ]);

                const options = {
                    hostname: 'public-api-v2.bags.fm',
                    port: 443,
                    path: '/api/v1/token-launch/create-token-info',
                    method: 'POST',
                    headers: {
                        'Content-Type': `multipart/form-data; boundary=${boundary}`,
                        'Content-Length': formDataBuffer.length,
                        'x-api-key': BAGS_API_KEY
                    }
                };

                const apiReq = https.request(options, (apiRes) => {
                    let responseData = '';
                    apiRes.on('data', chunk => responseData += chunk);
                    apiRes.on('end', () => {
                        console.log('Create token info response:', responseData);
                        res.writeHead(apiRes.statusCode, {
                            'Content-Type': 'application/json',
                            'Access-Control-Allow-Origin': '*'
                        });
                        res.end(responseData);
                    });
                });

                apiReq.on('error', (error) => {
                    console.error('Create token info error:', error);
                    res.writeHead(500, { 'Content-Type': 'application/json' });
                    res.end(JSON.stringify({ error: error.message }));
                });

                apiReq.write(formDataBuffer);
                apiReq.end();
            } catch (error) {
                console.error('Error parsing request:', error);
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Invalid request body' }));
            }
        });
        return;
    }

    // Bags API - Create Fee Share Config (needed before launch)
    if (req.url === '/api/bags/create-fee-config' && req.method === 'POST') {
        let body = '';
        req.on('data', chunk => body += chunk);
        req.on('end', () => {
            try {
                const data = JSON.parse(body);
                console.log('Creating fee share config for:', data.wallet);

                // Fee share config request - include quoteMint (wrapped SOL)
                const WSOL_MINT = 'So11111111111111111111111111111111111111112';
                const requestBody = {
                    payer: data.wallet,
                    baseMint: data.tokenMint,
                    quoteMint: WSOL_MINT,
                    claimersArray: [data.wallet],
                    basisPointsArray: [10000] // 100% to creator
                };

                console.log('Fee config request body:', JSON.stringify(requestBody));

                const postData = JSON.stringify(requestBody);
                const targetUrl = 'https://public-api-v2.bags.fm/api/v1/fee-share/config';

                proxyRequestWithAuth(targetUrl, req, res, 'POST', postData);
            } catch (error) {
                console.error('Error parsing request:', error);
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Invalid request body' }));
            }
        });
        return;
    }

    // Bags API - Create Launch Transaction
    if (req.url === '/api/bags/create-launch-transaction' && req.method === 'POST') {
        let body = '';
        req.on('data', chunk => body += chunk);
        req.on('end', () => {
            try {
                const data = JSON.parse(body);
                console.log('Creating launch transaction for mint:', data.tokenMint);

                // configKey comes from fee share config creation
                const requestBody = {
                    ipfs: data.ipfs,
                    tokenMint: data.tokenMint,
                    wallet: data.wallet,
                    initialBuyLamports: data.initialBuyLamports || 0,
                    configKey: data.configKey
                };

                console.log('Launch transaction request body:', JSON.stringify(requestBody));

                const postData = JSON.stringify(requestBody);
                const targetUrl = 'https://public-api-v2.bags.fm/api/v1/token-launch/create-launch-transaction';

                proxyRequestWithAuth(targetUrl, req, res, 'POST', postData);
            } catch (error) {
                console.error('Error parsing request:', error);
                res.writeHead(400, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: 'Invalid request body' }));
            }
        });
        return;
    }

    // Default to index.html - Static file serving with path traversal protection
    let requestedPath = req.url.split('?')[0]; // Remove query string
    requestedPath = requestedPath === '/' ? '/index.html' : requestedPath;

    // Normalize and resolve the path
    const filePath = path.normalize(path.join(__dirname, requestedPath));

    // SECURITY: Prevent path traversal attacks
    if (!filePath.startsWith(__dirname)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
    }

    // Only serve allowed file types
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext];

    if (!contentType) {
        res.writeHead(403);
        res.end('File type not allowed');
        return;
    }

    fs.readFile(filePath, (err, content) => {
        if (err) {
            if (err.code === 'ENOENT') {
                res.writeHead(404);
                res.end('File not found');
            } else {
                res.writeHead(500);
                res.end('Server error');
            }
        } else {
            res.writeHead(200, { 'Content-Type': contentType });
            res.end(content);
        }
    });
});

server.listen(PORT, () => {
    console.log(`
╔════════════════════════════════════════════════════════╗
║                                                        ║
║   💰 Bagscoin - Local Development Server               ║
║                                                        ║
║   Server running at: http://localhost:${PORT}             ║
║                                                        ║
║   Press Ctrl+C to stop                                 ║
║                                                        ║
╚════════════════════════════════════════════════════════╝
    `);
});
