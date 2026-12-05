const dns = require('node:dns').promises;
const https = require('node:https');
const net = require('node:net');

const MAX_BYTES = 8 * 1024 * 1024;

function isPublicIPv4(address) {
  if (net.isIP(address) !== 4) return false;
  const [a, b, c] = address.split('.').map(Number);
  return !(a === 0 || a === 10 || a === 127 || a >= 224
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2))))
    || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100)))
    || (a === 203 && b === 0 && c === 113));
}

function pinnedLookup(address) {
  return (_hostname, options, callback) => {
    if (options?.all) {
      callback(null, [{ address: address.address, family: 4 }]);
      return;
    }
    callback(null, address.address, 4);
  };
}

async function downloadImage(input, redirects = 0) {
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new Error('Provide a valid HTTPS image URL or attach an image.');
  }
  if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) {
    throw new Error('Image URLs must use HTTPS on port 443 without credentials.');
  }
  const addresses = net.isIP(url.hostname)
    ? [{ address: url.hostname }]
    : await dns.lookup(url.hostname, { all: true, verbatim: true });
  const address = addresses.find((entry) => isPublicIPv4(entry.address));
  if (!address) throw new Error('The image URL must resolve to a public IPv4 address.');
  const result = await new Promise((resolve, reject) => {
    const request = https.get(url, {
      lookup: pinnedLookup(address),
      timeout: 10000,
    }, (response) => {
      if ([301, 302, 303, 307, 308].includes(response.statusCode)) {
        response.resume();
        if (!response.headers.location || redirects >= 3) {
          reject(new Error('Too many image redirects or a missing redirect URL.'));
          return;
        }
        try {
          resolve({ redirect: new URL(response.headers.location, url).href });
        } catch {
          reject(new Error('The image server returned an invalid redirect URL.'));
        }
        return;
      }
      if (response.statusCode !== 200) {
        response.resume();
        reject(new Error(`Image download failed with HTTP ${response.statusCode}.`));
        return;
      }
      const chunks = [];
      let size = 0;
      response.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_BYTES) {
          response.destroy(new Error('Image exceeds the 8 MB limit.'));
          return;
        }
        chunks.push(chunk);
      });
      response.on('error', reject);
      response.on('end', () => resolve({ buffer: Buffer.concat(chunks) }));
    });
    request.on('timeout', () => request.destroy(new Error('Image download timed out.')));
    request.on('error', reject);
  });
  if (result.redirect) return downloadImage(result.redirect, redirects + 1);
  const buffer = result.buffer;
  let mime;
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) mime = 'image/png';
  else if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) mime = 'image/jpeg';
  else if (['GIF87a', 'GIF89a'].includes(buffer.subarray(0, 6).toString('ascii'))) mime = 'image/gif';
  else if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') mime = 'image/webp';
  if (!mime) throw new Error('The image must be PNG, JPEG, GIF, or WebP.');
  return `data:${mime};base64,${buffer.toString('base64')}`;
}

module.exports = { downloadImage, isPublicIPv4, pinnedLookup };
