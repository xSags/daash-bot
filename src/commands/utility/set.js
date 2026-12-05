const { ChannelType, PermissionFlagsBits } = require('discord.js');
const db = require('../../utils/db');
const { configurations } = require('../../utils/welcome');
const { notice } = require('../../utils/presentation');
const { helpMenu } = require('../../utils/helpMenu');

function help(message, client, initial = 'set') {
  const prefix = client.prefix;
  const pages = [
    { value: 'set', label: 'set', title: 'Group Command: set',
      description: 'Configure commonly used server settings.',
      permission: 'Manage Server', syntax: `${prefix}set <welcome>`,
      example: `${prefix}set welcome` },
    { value: 'welcome', label: 'set welcome', title: 'Command: set welcome',
      description: 'Create or reuse a welcome channel and configure a welcome message.',
      permission: 'Manage Server', syntax: `${prefix}set welcome`,
      example: `${prefix}set welcome` },
  ];
  return helpMenu(message, { id: 'set_help', pages, initial, module: 'set', usePageLabel: true });
}

module.exports = {
  name: 'set',
  description: 'Set up welcome messages',
  usage: 'set welcome',
  permissions: PermissionFlagsBits.ManageGuild,
  async execute(message, args, client) {
    if (!args.length || args[0]?.toLowerCase() === 'help') {
      return help(message, client, args[1] || 'set');
    }
    if (args.length !== 1 || args[0].toLowerCase() !== 'welcome') {
      return help(message, client, 'welcome');
    }

    const cfg = db.guild(message.guild.id);
    const configs = configurations(cfg);
    const active = Object.keys(configs);
    if (active.length) {
      if (active.some((id) => !configs[id]?.message || !message.guild.channels.cache.get(id)?.isTextBased())) {
        return message.reply(notice(message, `A configured welcome channel is unavailable. Use \`${client.prefix}welcome\` to review the setup.`, { warning: true }));
      }
      return message.reply(notice(message, `Welcome messages are already configured in ${active.map((id) => `<#${id}>`).join(', ')}.`, { success: true }));
    }

    let channel = cfg.welcome?.channel ? message.guild.channels.cache.get(cfg.welcome.channel) : null;
    if (channel && channel.type !== ChannelType.GuildText) channel = null;
    if (!channel) {
      const matches = [...message.guild.channels.cache.values()]
        .filter((entry) => entry.type === ChannelType.GuildText && entry.name === 'welcome');
      if (matches.length > 1) {
        return message.reply(notice(message, `Multiple #welcome channels exist. Use \`${client.prefix}welcome add #channel <message>\` to choose one.`, { warning: true }));
      }
      channel = matches[0];
    }
    if (!channel) {
      if (!message.guild.members.me?.permissions.has(PermissionFlagsBits.ManageChannels)) {
        return message.reply(notice(message, 'I need Manage Channels to create #welcome.', { warning: true }));
      }
      channel = await message.guild.channels.create({
        name: 'welcome',
        type: ChannelType.GuildText,
        reason: `Welcome setup requested by ${message.author.tag || message.author.id}`,
      });
    }

    const previous = cfg.welcome;
    cfg.welcome = { ...(previous || {}), channel: channel.id, message: previous?.message || 'Welcome {user.mention} to {server}!', buttons: previous?.buttons || [] };
    try {
      db.save();
    } catch (error) {
      cfg.welcome = previous;
      throw error;
    }
    return message.reply(notice(message, `Welcome messages are configured in <#${channel.id}>.`, { success: true }));
  },
};
