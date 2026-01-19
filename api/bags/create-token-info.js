const https = require('https');

const BAGS_API_KEY = process.env.BAGS_API_KEY;
const PARTNER_CONFIG_KEY = process.env.PARTNER_CONFIG_KEY || 'BoWTinLevvUkb8kRrcmfVnmqq8uKKetTwsc2eEJcrxZp';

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
    const { name, symbol, description, image, twitter, telegram, website, creator } = req.body;

    if (!name || !symbol || !description || !image || !creator) {
      return res.status(400).json({ error: 'Missing required fields: name, symbol, description, image, creator' });
    }

    // Create form data for multipart upload
    const boundary = '----FormBoundary' + Math.random().toString(36).substring(2);

    // Add image first (SDK expects 'image' field, not 'file')
    const imageData = image.split(',')[1] || image;
    const imageBuffer = Buffer.from(imageData, 'base64');
    const imageMimeType = image.startsWith('data:image/png') ? 'image/png' :
                          image.startsWith('data:image/gif') ? 'image/gif' :
                          image.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg';

    let formDataText = `--${boundary}\r\n`;
    formDataText += `Content-Disposition: form-data; name="image"; filename="token.${imageMimeType.split('/')[1]}"\r\n`;
    formDataText += `Content-Type: ${imageMimeType}\r\n\r\n`;

    // Text fields go after binary
    let textFields = '';
    textFields += `--${boundary}\r\n`;
    textFields += `Content-Disposition: form-data; name="name"\r\n\r\n`;
    textFields += `${name}\r\n`;

    textFields += `--${boundary}\r\n`;
    textFields += `Content-Disposition: form-data; name="symbol"\r\n\r\n`;
    textFields += `${symbol}\r\n`;

    textFields += `--${boundary}\r\n`;
    textFields += `Content-Disposition: form-data; name="description"\r\n\r\n`;
    textFields += `${description}\r\n`;

    if (twitter) {
      textFields += `--${boundary}\r\n`;
      textFields += `Content-Disposition: form-data; name="twitter"\r\n\r\n`;
      textFields += `${twitter}\r\n`;
    }
    if (telegram) {
      textFields += `--${boundary}\r\n`;
      textFields += `Content-Disposition: form-data; name="telegram"\r\n\r\n`;
      textFields += `${telegram}\r\n`;
    }
    if (website) {
      textFields += `--${boundary}\r\n`;
      textFields += `Content-Disposition: form-data; name="website"\r\n\r\n`;
      textFields += `${website}\r\n`;
    }

    // Combine image with text fields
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
      let data = '';
      apiRes.on('data', chunk => data += chunk);
      apiRes.on('end', () => {
        try {
          const response = JSON.parse(data);
          res.status(apiRes.statusCode).json(response);
        } catch (e) {
          res.status(apiRes.statusCode).send(data);
        }
      });
    });

    apiReq.on('error', (error) => {
      console.error('API request error:', error);
      res.status(500).json({ error: error.message });
    });

    apiReq.write(formDataBuffer);
    apiReq.end();

  } catch (error) {
    console.error('Error creating token info:', error);
    res.status(500).json({ error: error.message });
  }
};
