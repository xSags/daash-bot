const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, parseEmoji,
} = require('discord.js');

class WelcomeTemplateError extends Error {}

function url(value) {
  try {
    const parsed = new URL(value);
    return ['http:', 'https:'].includes(parsed.protocol) && parsed.href.length <= 512 ? parsed.href : null;
  } catch {
    return null;
  }
}

function buttonUrl(value, guild) {
  const channelId = value?.match(/^<#(\d{15,22})>$/)?.[1] || (/^\d{15,22}$/.test(value || '') ? value : null);
  if (channelId) return guild.channels.cache.has(channelId) ? `https://discord.com/channels/${guild.id}/${channelId}` : null;
  return url(value);
}

function expand(text, member) {
  return text.replaceAll('{user.mention}', `<@${member.id}>`)
    .replaceAll('{user}', `<@${member.id}>`)
    .replaceAll('{server.name}', member.guild.name)
    .replaceAll('{guild.name}', member.guild.name)
    .replaceAll('{server}', member.guild.name);
}

function parseTemplate(template, guild) {
  const parts = template.split('$v');
  if (parts.shift().trim() !== '{embed}') throw new WelcomeTemplateError('The template must start with `{embed}`.');
  const fields = {};
  const buttons = [];
  let pendingButtons = 0;
  for (const raw of parts) {
    const part = raw.trim();
    const parenthesizedButton = part.match(/^\{button\(([\s\S]*?)\)\s*&&([\s\S]*)\}$/i);
    const match = part.match(/^\{([a-z]+):([\s\S]*)\}$/i) ||
      (parenthesizedButton && ['', 'button', `${parenthesizedButton[1]} && ${parenthesizedButton[2]}`]) ||
      (part.match(/^\{footer:\s*$/i) && ['', 'footer', '']);
    if (!match) throw new WelcomeTemplateError('Invalid template field. Use `$v{field: value}` and close each field with `}`.');
    const key = match[1].toLowerCase();
    const value = match[2].trim();
    if (!['message', 'description', 'footer', 'thumbnail', 'color', 'button'].includes(key)) {
      throw new WelcomeTemplateError(`Unknown welcome field: ${key}.`);
    }
    if (key !== 'button') {
      if (Object.hasOwn(fields, key)) throw new WelcomeTemplateError(`The ${key} field can only appear once.`);
      fields[key] = value;
      continue;
    }
    if (buttons.length + pendingButtons >= 5) throw new WelcomeTemplateError('A welcome message can have at most 5 buttons.');
    const values = value.split('&&').map((item) => item.replace(/[\u200B-\u200D\u2060\uFEFF]/g, '').trim());
    if (values.length !== 4) throw new WelcomeTemplateError('Use `{button: link && label && emoji && enabled}`.');
    const [target, label, emoji, state] = values;
    if (state && !['enabled', 'disabled'].includes(state.toLowerCase())) {
      throw new WelcomeTemplateError('Button state must be enabled or disabled.');
    }
    if (label.length > 80) throw new WelcomeTemplateError('Button labels can have at most 80 characters.');
    if (!target || !label) {
      pendingButtons++;
      continue;
    }
    const link = buttonUrl(target, guild);
    if (!link) throw new WelcomeTemplateError('Button links must be HTTP(S) URLs or channels in this server.');
    let parsedEmoji;
    if (emoji) {
      parsedEmoji = parseEmoji(emoji);
      if (!parsedEmoji || (!parsedEmoji.id && !/[\p{Extended_Pictographic}\p{Regional_Indicator}\u20e3]/u.test(emoji))) {
        throw new WelcomeTemplateError('A button emoji is invalid.');
      }
    }
    buttons.push({ label, url: link, ...(parsedEmoji ? { emoji: parsedEmoji } : {}), disabled: state.toLowerCase() === 'disabled' });
  }
  if (!fields.description || fields.description.length > 1800) {
    throw new WelcomeTemplateError('The description must contain between 1 and 1800 characters.');
  }
  if ((fields.message || '').length > 1800 || (fields.footer || '').length > 1000) {
    throw new WelcomeTemplateError('The greeting or footer is too long.');
  }
  for (const key of ['message', 'description', 'footer']) {
    const text = fields[key] || '';
    if (/[{}]/.test(text.replace(/\{(?:user(?:\.mention)?|server(?:\.name)?|guild\.name)\}/g, ''))) {
      throw new WelcomeTemplateError(`Invalid variable or unmatched brace in ${key}.`);
    }
  }
  if (fields.color && !/^#[0-9a-f]{6}$/i.test(fields.color)) {
    throw new WelcomeTemplateError('Color must be a six-digit hex value, for example `#2b2d31`.');
  }
  if (fields.thumbnail && fields.thumbnail !== '{user.avatar}' && !url(fields.thumbnail)) {
    throw new WelcomeTemplateError('Thumbnail must be `{user.avatar}` or an HTTP(S) image URL.');
  }
  return {
    config: {
      message: fields.description,
      greeting: fields.message || '',
      footer: fields.footer || '',
      ...(fields.thumbnail ? { thumbnail: fields.thumbnail === '{user.avatar}' ? fields.thumbnail : url(fields.thumbnail) } : {}),
      ...(fields.color ? { color: fields.color } : {}),
      buttons,
    },
    pendingButtons,
  };
}

function payload(member, config) {
  const expanded = expand(config.message, member);
  const text = expanded.length > 4000 ? `${expanded.slice(0, 3999)}…` : expanded;
  const box = new EmbedBuilder().setDescription(text);
  if (config.color) box.setColor(parseInt(config.color.slice(1), 16));
  if (config.thumbnail) {
    const thumbnail = config.thumbnail === '{user.avatar}'
      ? member.displayAvatarURL({ extension: 'png', size: 256 })
      : config.thumbnail;
    box.setThumbnail(thumbnail);
  }
  if (config.footer) {
    const footer = expand(config.footer, member);
    box.setFooter({ text: footer.length > 2048 ? `${footer.slice(0, 2047)}…` : footer });
  }
  const greeting = config.greeting === undefined ? `hi, <@${member.id}>!` : expand(config.greeting, member);
  const components = [];
  if (config.buttons?.length) {
    components.push(new ActionRowBuilder().addComponents(config.buttons.map((button) => {
      const builder = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(button.label).setURL(button.url);
      if (button.emoji) builder.setEmoji(button.emoji);
      if (button.disabled) builder.setDisabled(true);
      return builder;
    })));
  }
  return {
    ...(greeting ? { content: greeting.length > 2000 ? `${greeting.slice(0, 1999)}…` : greeting } : {}),
    embeds: [box], components, allowedMentions: { parse: [], users: [member.id] },
  };
}

function configurations(cfg) {
  const configs = { ...cfg.welcomeChannels };
  if (cfg.welcome?.channel && cfg.welcome.message) configs[cfg.welcome.channel] = cfg.welcome;
  return configs;
}

async function sendWelcome(channel, member, config) {
  const sent = await channel.send(payload(member, config));
  if (config.selfDestruct) {
    const timer = setTimeout(() => {
      sent.delete().catch((error) => console.error(`Could not delete welcome message in ${channel.id}:`, error));
    }, config.selfDestruct * 1000);
    timer.unref();
  }
}

module.exports = { url, buttonUrl, payload, configurations, sendWelcome, parseTemplate, WelcomeTemplateError };
