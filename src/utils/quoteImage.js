const { createCanvas, loadImage } = require('@napi-rs/canvas');

async function loadAvatar(message) {
  const source = message.member || message.author;
  const url = new URL(source.displayAvatarURL({ extension: 'png', forceStatic: true, size: 512 }));
  if (url.protocol !== 'https:' || url.hostname !== 'cdn.discordapp.com' ||
      url.port || url.username || url.password) throw new Error('Unexpected avatar URL.');
  const response = await fetch(url, {
    headers: { accept: 'image/png,image/webp,image/jpeg,image/gif' },
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok || !response.body) throw new Error(`Avatar download failed with HTTP ${response.status}.`);
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 1024 * 1024) {
      await reader.cancel();
      throw new Error('Avatar exceeds the 1 MB limit.');
    }
    chunks.push(value);
  }
  return loadImage(Buffer.concat(chunks));
}

function wrapText(context, text, maxWidth) {
  const lines = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.match(/\s+|\S+/gu) || []) {
      const next = line + word;
      if (context.measureText(next).width <= maxWidth) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      line = '';
      for (const char of word) {
        if (line && context.measureText(line + char).width > maxWidth) {
          lines.push(line);
          line = '';
        }
        line += char;
      }
    }
    lines.push(line);
  }
  return lines;
}

async function renderQuote(message) {
  const canvas = createCanvas(1200, 630);
  let context = canvas.getContext('2d');
  let fontSize = 56;
  let lines;
  const content = typeof message.content === 'string' ? message.content.replace(/\r/g, '').trim() : '';
  do {
    context.font = `${fontSize}px sans-serif`;
    lines = wrapText(context, content, 540);
    if (lines.length * fontSize * 1.2 + 150 <= 630 || fontSize <= 28) break;
    fontSize -= 2;
  } while (true);
  const lineHeight = Math.ceil(fontSize * 1.2);
  const maxLines = Math.floor((630 - 150) / lineHeight);
  const visible = lines.slice(0, maxLines);
  if (lines.length > visible.length) visible[visible.length - 1] += '…';
  context = canvas.getContext('2d');
  context.fillStyle = '#000000';
  context.fillRect(0, 0, canvas.width, canvas.height);
  const avatar = await loadAvatar(message);
  const width = 600;
  context.fillStyle = '#2b2d31';
  context.fillRect(0, 0, width, canvas.height);
  const scale = Math.max(width / avatar.width, canvas.height / avatar.height);
  const sourceWidth = width / scale;
  const sourceHeight = canvas.height / scale;
  context.drawImage(avatar, (avatar.width - sourceWidth) / 2, (avatar.height - sourceHeight) / 2,
    sourceWidth, sourceHeight, 0, 0, width, canvas.height);
  const fade = context.createLinearGradient(250, 0, 550, 0);
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(0.6, 'rgba(0,0,0,0.45)');
  fade.addColorStop(1, '#000000');
  context.fillStyle = fade;
  context.fillRect(250, 0, width - 250, canvas.height);
  const centerX = 880;
  const blockHeight = visible.length * lineHeight + 100;
  const startY = (canvas.height - blockHeight) / 2;
  context.textAlign = 'center';
  context.textBaseline = 'top';
  context.fillStyle = '#f4f4f4';
  context.font = `${fontSize}px sans-serif`;
  visible.forEach((line, index) => context.fillText(line, centerX, startY + index * lineHeight, 540));
  const name = message.member?.displayName || message.author.globalName || message.author.username;
  context.font = 'italic 36px sans-serif';
  context.fillText(`- ${name}`, centerX, startY + visible.length * lineHeight + 18, 540);
  context.fillStyle = '#888888';
  context.font = '20px sans-serif';
  context.fillText(`@${message.author.tag || message.author.username}`, centerX, startY + visible.length * lineHeight + 63, 540);
  return canvas.toBuffer('image/png');
}

module.exports = { renderQuote, wrapText };
