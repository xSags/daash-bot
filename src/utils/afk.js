const { escapeMarkdown } = require('discord.js');
const db = require('./db');
const embeds = require('./embeds');

function displayReason(reason) {
  return escapeMarkdown(reason.replace(/\s+/g, ' '));
}

async function handleAfkMessage(message, client, cfg) {
  if (!cfg.afk || !Object.keys(cfg.afk).length) return;
  const commandName = message.content.startsWith(client.prefix)
    ? message.content.slice(client.prefix.length).trim().split(/\s+/)[0].toLowerCase()
    : '';
  const resolved = client.commands.get(commandName) || client.commands.get(client.aliases.get(commandName)) ||
    client.commands.get(cfg.aliases && Object.hasOwn(cfg.aliases, commandName) ? cfg.aliases[commandName] : undefined);
  const ownStatus = cfg.afk[message.author.id];
  if (ownStatus && resolved?.name !== 'afk') {
    delete cfg.afk[message.author.id];
    try {
      db.save();
    } catch (error) {
      cfg.afk[message.author.id] = ownStatus;
      throw error;
    }
    await message.channel.send({
      embeds: [embeds.info(`✅ <@${message.author.id}>: Welcome back! You were AFK since <t:${Math.floor(ownStatus.since / 1000)}:R>.`)],
      allowedMentions: { parse: [] },
    });
  }
  const ids = new Set(message.mentions?.users?.keys() || []);
  if (message.reference?.messageId && (!message.reference.channelId || message.reference.channelId === message.channel.id)) {
    if (message.mentions?.repliedUser) ids.add(message.mentions.repliedUser.id);
    else {
      try {
        const reference = await message.fetchReference();
        if (reference.author) ids.add(reference.author.id);
      } catch (error) {
        console.warn('Could not resolve a reply for AFK notifications:', error.message);
      }
    }
  }
  ids.delete(message.author.id);
  const notices = [...ids].filter((id) => cfg.afk[id]).map((id) => {
    const status = cfg.afk[id];
    return `💤 <@${id}> is AFK: **${displayReason(status.reason)}** - <t:${Math.floor(status.since / 1000)}:R>`;
  });
  if (notices.length) {
    const lines = notices.slice(0, 6);
    if (notices.length > 6) lines.push(`And ${notices.length - 6} more AFK user(s).`);
    await message.channel.send({ embeds: [embeds.info(lines.join('\n'))], allowedMentions: { parse: [] } });
  }
}

module.exports = { displayReason, handleAfkMessage };
