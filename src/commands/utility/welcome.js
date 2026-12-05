const { PermissionFlagsBits, ChannelType } = require('discord.js');
const db = require('../../utils/db');
const { url, buttonUrl, payload, configurations, sendWelcome, parseTemplate, WelcomeTemplateError } = require('../../utils/welcome');
const { notice } = require('../../utils/presentation');
const { helpMenu } = require('../../utils/helpMenu');

function help(message, client, initial) {
  const prefix = client.prefix;
  const channels = Object.keys(configurations(db.guild(message.guild.id)));
  const pages = [
    { value: 'welcome', label: 'welcome', title: 'Group Command: welcome', description: 'Configure welcome messages for new members.',
      aliases: 'welc', syntax: `${prefix}welcome <subcommand>`, example: `${prefix}welcome add #welcome Welcome {user.mention}!` },
    { value: 'add', label: 'welcome add', title: 'Command: welcome add', description: 'Add or update a welcome message or an `{embed}$v{...}` template. A template without a channel uses the current channel.',
      aliases: 'create, set', syntax: `${prefix}welcome add <channel> <message> [--self_destruct seconds]`, example: `${prefix}welcome add #welcome Hi {user.mention}! --self_destruct 10` },
    { value: 'list', label: 'welcome list', title: 'Command: welcome list', description: `List configured welcome channels.\n\n${channels.length ? channels.map((id) => `<#${id}>`).join(', ').slice(0, 3000) : 'No welcome channels configured.'}`,
      syntax: `${prefix}welcome list`, example: `${prefix}welcome list` },
    { value: 'remove', label: 'welcome remove', title: 'Command: welcome remove', description: 'Remove the welcome message for a channel.',
      aliases: 'delete, del', syntax: `${prefix}welcome remove <channel>`, example: `${prefix}welcome remove #welcome` },
    { value: 'variables', label: 'welcome variables', title: 'Command: welcome variables', description: 'Available variables:\n`{user.mention}` or `{user}` — mention the new member\n`{server}`, `{server.name}` or `{guild.name}` — server name\n`{user.avatar}` — member avatar in the thumbnail field',
      aliases: 'vars', syntax: `${prefix}welcome variables`, example: `${prefix}welcome variables` },
    { value: 'view', label: 'welcome view', title: 'Command: welcome view', description: 'Preview the welcome message configured for a channel.',
      aliases: 'check', syntax: `${prefix}welcome view [channel]`, example: `${prefix}welcome view #welcome` },
    { value: 'channel', label: 'welcome channel', title: 'Command: welcome channel', description: 'Set the welcome channel for the legacy welcome configuration.',
      syntax: `${prefix}welcome channel <channel>`, example: `${prefix}welcome channel #welcome` },
    { value: 'message', label: 'welcome message', title: 'Command: welcome message', description: 'Set the welcome text. Use `{user.mention}` and `{server}` for member and server details.',
      syntax: `${prefix}welcome message <text>`, example: `${prefix}welcome message Welcome {user.mention} to {server}!` },
    { value: 'thumbnail', label: 'welcome thumbnail', title: 'Command: welcome thumbnail', description: 'Set or remove the welcome embed thumbnail.',
      syntax: `${prefix}welcome thumbnail <image URL|remove>`, example: `${prefix}welcome thumbnail https://example.com/image.png` },
    { value: 'button-add', label: 'welcome button add', title: 'Command: welcome button add', description: 'Add a link button to a welcome message. A target channel can be used instead of a URL.',
      syntax: `${prefix}welcome button add [#channel] <label> <url|#target>`, example: `${prefix}welcome button add #welcome Rules https://example.com/rules` },
    { value: 'button-remove', label: 'welcome button remove', title: 'Command: welcome button remove', description: 'Remove a link button from a welcome message.',
      syntax: `${prefix}welcome button remove [#channel] <label>`, example: `${prefix}welcome button remove #welcome Rules` },
    { value: 'test', label: 'welcome test', title: 'Command: welcome test', description: 'Send a test of the configured welcome message.',
      syntax: `${prefix}welcome test [channel]`, example: `${prefix}welcome test #welcome` },
    { value: 'disable', label: 'welcome disable', title: 'Command: welcome disable', description: 'Disable and clear welcome message settings.',
      syntax: `${prefix}welcome disable`, example: `${prefix}welcome disable` },
  ].map((page) => ({ permission: 'Manage Server', ...page }));
  return helpMenu(message, { id: 'welcome_help', pages, initial, module: 'welcome' });
}

function getChannel(message, value) {
  const id = value?.replace(/^<#(.+)>$/, '$1');
  const channel = message.guild.channels.cache.get(id);
  return channel && [ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type) ? channel : null;
}

module.exports = {
  name: 'welcome',
  aliases: ['welc'],
  description: 'Configure welcome messages for new members',
  usage: 'welcome <add|list|remove|variables|view|channel|message|thumbnail|button|test|disable> [value]',
  permissions: PermissionFlagsBits.ManageGuild,
  async execute(message, args, client) {
    const cfg = db.guild(message.guild.id);
    let action = args.shift()?.toLowerCase();
    action = { create: 'add', set: 'add', delete: 'remove', del: 'remove', vars: 'variables', check: 'view' }[action] || action;
    if (!action || action === 'help') return help(message, client, args[0] || 'welcome');
    if (action === 'list' || action === 'variables') return help(message, client, action);
    if (action === 'view') {
      const configs = configurations(cfg);
      const ids = Object.keys(configs);
      const requested = args[0] ? getChannel(message, args[0]) : null;
      if (args[0] && !requested) return message.reply(notice(message, 'Select a text or announcement channel.', { warning: true }));
      const selected = requested ? [requested.id] : configs[message.channel.id] ? [message.channel.id] : ids;
      if (!selected.length) return message.reply(notice(message, 'No welcome messages are configured.', { warning: true }));
      const incomplete = selected.find((id) => !configs[id]?.message);
      if (incomplete) return message.reply(notice(message, `No welcome message is configured for <#${incomplete}>.`, { warning: true }));
      for (const [index, id] of selected.entries()) {
        const preview = payload(message.member, configs[id]);
        if (selected.length > 1) {
          const label = `-# Welcome for <#${id}>`;
          const greeting = preview.content || '';
          preview.content = greeting ? `${label}\n${greeting}`.slice(0, 2000) : label;
        }
        if (index === 0) await message.reply(preview);
        else await message.channel.send(preview);
      }
      return;
    }
    if (['add', 'remove', 'channel', 'message', 'thumbnail'].includes(action) && !args.length) {
      return help(message, client, action);
    }
    if (action === 'button' && !args.length) return help(message, client, 'button-add');
    if (['add', 'remove'].includes(action)) {
      if (!args.length || (action === 'add' && args.length === 1 && !args[0].startsWith('{embed}'))) {
        return help(message, client, action);
      }
      const currentChannelTemplate = action === 'add' && args[0].startsWith('{embed}');
      const channel = currentChannelTemplate ? message.channel : getChannel(message, args.shift());
      if (!channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) {
        return message.reply(notice(message, 'Select a text or announcement channel.', { warning: true }));
      }
      if (action === 'remove') {
        const exists = cfg.welcome?.channel === channel.id || Object.hasOwn(cfg.welcomeChannels || {}, channel.id);
        if (!exists) return message.reply(notice(message, 'No welcome message is configured for that channel.', { warning: true }));
        if (cfg.welcome?.channel === channel.id) delete cfg.welcome;
        if (cfg.welcomeChannels) delete cfg.welcomeChannels[channel.id];
        db.save();
        return message.reply(notice(message, `Welcome message removed for <#${channel.id}>.`, { success: true }));
      }
      let selfDestruct;
      const flagIndex = args.indexOf('--self_destruct');
      if (flagIndex !== -1) {
        const seconds = args[flagIndex + 1];
        if (flagIndex !== args.length - 2 || !/^\d+$/.test(seconds || '') || Number(seconds) < 1 || Number(seconds) > 86400) {
          return message.reply(notice(message, 'Self-destruct must be the final option and between 1 and 86400 seconds.', { warning: true }));
        }
        selfDestruct = Number(seconds);
        args.splice(flagIndex);
      }
      let text = args.join(' ').trim();
      if (text.startsWith('{embed}') && !message.isSlash && message.content) {
        let raw = message.content.match(/^\S+\s+\S+\s+([\s\S]*)$/)?.[1];
        if (!currentChannelTemplate) raw = raw?.replace(/^\S+\s+/, '');
        if (raw?.trim().startsWith('{embed}')) {
          text = selfDestruct ? raw.replace(/\s+--self_destruct\s+\d+\s*$/, '').trim() : raw.trim();
        }
      }
      if (text.startsWith('{embed}')) {
        let parsed;
        try {
          parsed = parseTemplate(text, message.guild);
        } catch (error) {
          if (!(error instanceof WelcomeTemplateError)) throw error;
          return message.reply(notice(message, error.message, { warning: true }));
        }
        if (selfDestruct) parsed.config.selfDestruct = selfDestruct;
        if (cfg.welcome?.channel === channel.id) cfg.welcome = { ...parsed.config, channel: channel.id };
        else (cfg.welcomeChannels ||= {})[channel.id] = parsed.config;
        db.save();
        const pending = parsed.pendingButtons
          ? ` ${parsed.pendingButtons} incomplete button(s) were omitted. Add links with \`${client.prefix}welcome button add #channel <label> <url>\`.`
          : '';
        return message.reply(notice(message, `Welcome message updated for <#${channel.id}>.${pending}`, { success: true }));
      }
      if (!text || text.length > 1800) return message.reply(notice(message, 'Provide welcome text of up to 1800 characters.', { warning: true }));
      const config = cfg.welcome?.channel === channel.id
        ? cfg.welcome
        : ((cfg.welcomeChannels ||= {})[channel.id] ||= { buttons: [] });
      config.message = text;
      if (selfDestruct) config.selfDestruct = selfDestruct;
      else delete config.selfDestruct;
      db.save();
      return message.reply(notice(message, `Welcome message updated for <#${channel.id}>.`, { success: true }));
    }
    if (action === 'disable') {
      delete cfg.welcome;
      delete cfg.welcomeChannels;
      db.save();
      return message.reply(notice(message, 'Welcome messages disabled.', { success: true }));
    }
    if (action === 'test') {
      const configs = configurations(cfg);
      const ids = Object.keys(configs);
      const requested = args[0] ? getChannel(message, args[0]) : null;
      if (args[0] && !requested) return message.reply(notice(message, 'Select a text or announcement channel.', { warning: true }));
      if (!requested && ids.length > 1) return message.reply(notice(message, `Choose a channel with \`${client.prefix}welcome test #channel\`.`, { warning: true }));
      const id = requested?.id || ids[0];
      const config = configs[id];
      const channel = message.guild.channels.cache.get(id);
      if (!channel?.isTextBased() || !config?.message) return message.reply(notice(message, 'Set a welcome channel and message before testing.', { warning: true }));
      await sendWelcome(channel, message.member, config);
      return message.reply(notice(message, 'Welcome test sent.', { success: true }));
    }
    let config;
    let configuredChannel;
    if (action === 'button' && (args[1]?.startsWith('<#') || /^\d{15,22}$/.test(args[1] || ''))) {
      const channel = getChannel(message, args[1]);
      if (!channel) return message.reply(notice(message, 'Select a text or announcement channel.', { warning: true }));
      config = configurations(cfg)[channel.id];
      if (!config) return message.reply(notice(message, 'No welcome message is configured for that channel.', { warning: true }));
      configuredChannel = channel.id;
      args.splice(1, 1);
    } else {
      cfg.welcome ||= { buttons: [] };
      config = cfg.welcome;
    }
    config.buttons ||= [];
    if (action === 'channel') {
      const id = args[0]?.replace(/[<#>]/g, '');
      const channel = message.mentions.channels.first() || message.guild.channels.cache.get(id);
      if (!channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) {
        return message.reply(notice(message, 'Select a text or announcement channel.', { warning: true }));
      }
      if (Object.hasOwn(cfg.welcomeChannels || {}, channel.id) && config.channel !== channel.id) {
        return message.reply(notice(message, 'That channel already has a welcome message. Remove it before using the legacy channel setting.', { warning: true }));
      }
      config.channel = channel.id;
    } else if (action === 'message') {
      const text = message.isSlash ? args.join(' ') :
        message.content.match(/^\S+\s+\S+\s+([\s\S]*)$/)?.[1]?.trim();
      if (!text || text.length > 1800) return message.reply(notice(message, 'Provide welcome text of up to 1800 characters.', { warning: true }));
      config.message = text;
    } else if (action === 'thumbnail') {
      if (args[0]?.toLowerCase() === 'remove') delete config.thumbnail;
      else {
        const image = url(args[0]);
        if (!image) return message.reply(notice(message, 'Provide a valid HTTP(S) image URL or `remove`.', { warning: true }));
        config.thumbnail = image;
      }
    } else if (action === 'button') {
      const operation = args.shift()?.toLowerCase();
      const label = args.shift();
      if (operation === 'remove' && label) {
        const oldLength = config.buttons.length;
        config.buttons = config.buttons.filter((button) => button.label.toLowerCase() !== label.toLowerCase());
        if (oldLength === config.buttons.length) return message.reply(notice(message, 'Button not found.', { warning: true }));
      } else if (operation === 'add' && label && label.length <= 80 && buttonUrl(args[0], message.guild)) {
        if (config.buttons.length >= 5) return message.reply(notice(message, 'A welcome message can have at most 5 buttons.', { warning: true }));
        if (config.buttons.some((button) => button.label.toLowerCase() === label.toLowerCase())) {
          return message.reply(notice(message, 'That button label already exists.', { warning: true }));
        }
        config.buttons.push({ label, url: buttonUrl(args[0], message.guild) });
      } else {
        return message.reply(notice(message, `Use \`${client.prefix}welcome button add [#welcome] <label> <url|#target>\` or \`${client.prefix}welcome button remove [#welcome] <label>\`.`, { warning: true }));
      }
    } else {
      return message.reply(notice(message, `Use \`${client.prefix}welcome\` for setup instructions.`, { warning: true }));
    }
    db.save();
    const ready = (config.channel || configuredChannel) && config.message;
    return message.reply(notice(message, `Welcome ${action} updated.${ready ? '' : ' Set both a channel and a message to enable welcomes.'}`, { success: true }));
  },
};
