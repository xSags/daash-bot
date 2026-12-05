const {
  ContainerBuilder, MessageFlags, PermissionFlagsBits, SectionBuilder, SeparatorBuilder, TextDisplayBuilder, ThumbnailBuilder, escapeMarkdown,
} = require('discord.js');
const embeds = require('../../utils/embeds');
const db = require('../../utils/db');
const { helpMenu } = require('../../utils/helpMenu');
const { getTikTokEmoji } = require('../../utils/tiktokEmoji');
const { getPublicProfile, TikTokError, normalizeUsername } = require('../../utils/tiktok');

const DEFAULT_MESSAGE = 'New TikTok from {user}: {url}';

function count(value) {
  if (Number.isSafeInteger(value) && value >= 0) return value.toLocaleString('en-US');
  if (typeof value === 'string' && /^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?[KMB]?$/i.test(value)) return value;
  return 'N/A';
}

function imageUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function profileCard(profile) {
  const username = profile.username;
  const link = `https://www.tiktok.com/@${encodeURIComponent(username)}`;
  const displayName = escapeMarkdown(profile.name || username).replace(/[\[\]]/g, '\\$&');
  const stats = `**Likes:** ${count(profile.likes)}\n**Followers:** ${count(profile.followers)}\n**Following:** ${count(profile.following)}`;
  const section = new SectionBuilder().addTextDisplayComponents(new TextDisplayBuilder().setContent(stats));
  const avatar = imageUrl(profile.avatarUrl);
  if (avatar) section.setThumbnailAccessory(new ThumbnailBuilder().setURL(avatar));
  const box = new ContainerBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`### [${displayName} (@${escapeMarkdown(username)})](${link})`))
    .addSeparatorComponents(new SeparatorBuilder())
    .addSectionComponents(section)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ${getTikTokEmoji()} TikTok`));
  return {
    flags: MessageFlags.IsComponentsV2,
    components: [box],
    allowedMentions: { parse: [] },
  };
}

function help(message, client, initial = 'tiktok') {
  const prefix = client.prefix;
  const pages = [
    { value: 'tiktok', label: 'tiktok', title: 'Group Command: tiktok',
      description: 'Get profile information on a TikTok user.',
      permission: 'Everyone', aliases: 'tt',
      syntax: `${prefix}tiktok (username)`, example: `${prefix}tiktok kliejener` },
    { value: 'list', label: 'tiktok list', title: 'Command: tiktok list',
      description: 'View every TikTok feed configured in this server.',
      permission: 'Manage Server', syntax: `${prefix}tiktok list`, example: `${prefix}tiktok list` },
    { value: 'remove', label: 'tiktok remove', title: 'Command: tiktok remove',
      description: 'Remove a TikTok feed from a notification channel.',
      permission: 'Manage Server', syntax: `${prefix}tiktok remove <#channel> <username>`,
      example: `${prefix}tiktok remove #socials username` },
    { value: 'add', label: 'tiktok add', title: 'Command: tiktok add',
      description: 'Add a TikTok feed to a notification channel.',
      permission: 'Manage Server', syntax: `${prefix}tiktok add <#channel> <username>`,
      example: `${prefix}tiktok add #socials username` },
    { value: 'message', label: 'tiktok message', title: 'Command: tiktok message',
      description: 'Set the message sent for new TikTok posts. Use `{user}`, `{username}` and `{url}` as placeholders.',
      permission: 'Manage Server', syntax: `${prefix}tiktok message set <username> <message> [--pingable on|off]`,
      example: `${prefix}tiktok message set username New video from {user}: {url}` },
    { value: 'message-view', label: 'tiktok message view', title: 'Command: tiktok message view',
      description: 'View the post notification message configured for a TikTok user.',
      permission: 'Manage Server', syntax: `${prefix}tiktok message view <username>`,
      example: `${prefix}tiktok message view username` },
    { value: 'live', label: 'tiktok live', title: 'Command: tiktok live',
      description: 'Enable or disable live notifications for a configured TikTok feed.',
      permission: 'Manage Server', syntax: `${prefix}tiktok live <username> <on|off>`,
      example: `${prefix}tiktok live username on` },
  ];
  return helpMenu(message, { id: 'tiktok_help', pages, initial, module: 'tiktok' });
}

function feeds(cfg) {
  cfg.tiktokFeeds ||= {};
  return cfg.tiktokFeeds;
}

function channelId(message, value) {
  const id = value?.match(/^<#(\d{15,22})>$/)?.[1] || (/^\d{15,22}$/.test(value || '') ? value : null);
  const channel = message.mentions.channels?.first() || (id && message.guild.channels.cache.get(id));
  return channel?.isTextBased?.() && typeof channel.send === 'function' ? channel : null;
}

function parseMessageSet(message, args) {
  if (message.isSlash) {
    const marker = args.indexOf('--pingable');
    const text = args.slice(3, marker < 0 ? undefined : marker).join(' ').trim();
    const state = marker < 0 ? 'off' : args[marker + 1]?.toLowerCase();
    return { text, pingable: state === 'on', invalidPingable: marker >= 0 && !['on', 'off'].includes(state) };
  }
  const match = message.content?.match(/^\S+\s+message\s+set\s+\S+\s+([\s\S]+)$/i);
  let text = (match?.[1] || args.slice(3).join(' ')).trim();
  const flag = text.match(/\s+--pingable\s+(\S+)\s*$/i);
  if (flag) text = text.slice(0, flag.index).trim();
  const state = flag?.[1].toLowerCase();
  return { text, pingable: state === 'on', invalidPingable: Boolean(flag && !['on', 'off'].includes(state)) };
}

function feedKey(value) {
  return value.toLowerCase();
}

async function lookup(username) {
  try {
    return await getPublicProfile(username);
  } catch (error) {
    if (!(error instanceof TikTokError)) throw error;
    return error;
  }
}

module.exports = {
  name: 'tiktok',
  aliases: ['tt'],
  description: 'Get profile information on a TikTok user and manage post notifications',
  usage: 'tiktok <username|add|remove|list|message|live>',
  async execute(message, args, client) {
    let action = args[0]?.toLowerCase();
    if (!action) return help(message, client);
    if (action === 'profile') {
      args.shift();
      action = 'profile';
    }
    if (action === 'profile' || !['add', 'remove', 'list', 'message', 'live'].includes(action)) {
      const usernameInput = args[0];
      if (!usernameInput) return help(message, client);
      if (args.length !== 1) {
        return message.reply({ embeds: [embeds.error(`Use \`${client.prefix}tt <username>\`.`)] });
      }
      let username;
      try {
        username = normalizeUsername(usernameInput);
        const profile = await getPublicProfile(username);
        return message.reply(profileCard(profile));
      } catch (error) {
        if (!(error instanceof TikTokError)) throw error;
        return message.reply({ embeds: [embeds.error(error.message)], allowedMentions: { parse: [] } });
      }
    }

    if (!message.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
      return message.reply({ embeds: [embeds.error('You need Manage Server to manage TikTok feeds.')] });
    }
    const cfg = db.guild(message.guild.id);
    const feedMap = feeds(cfg);
    if (action === 'list') {
      if (args.length !== 1) return help(message, client, 'list');
      const lines = Object.entries(feedMap).flatMap(([username, feed]) => feed.channels.map((channel) =>
        `<#${channel.id}> — [@${feed.username || username}](https://www.tiktok.com/@${encodeURIComponent(feed.username || username)})${feed.live ? ' · Live notifications on' : ''}`));
      return message.reply({ embeds: [embeds.custom().setTitle('TikTok Feeds')
        .setDescription((lines.join('\n') || 'No TikTok feeds are configured.').slice(0, 4000))] });
    }

    if (action === 'add' || action === 'remove') {
      if (args.length !== 3) return help(message, client, action);
      const channel = channelId(message, args[1]);
      if (!channel) return message.reply({ embeds: [embeds.error(`Use \`${client.prefix}tt ${action} <#channel> <username>\`.`)] });
      let username;
      try {
        username = normalizeUsername(args[2]);
      } catch (error) {
        if (!(error instanceof TikTokError)) throw error;
        return message.reply({ embeds: [embeds.error(error.message)] });
      }
      const key = feedKey(username);
      if (action === 'remove') {
        const feed = feedMap[key];
        if (!feed?.channels.some((item) => item.id === channel.id)) {
          return message.reply({ embeds: [embeds.warn('That TikTok feed is not configured in this channel.')] });
        }
        feed.channels = feed.channels.filter((item) => item.id !== channel.id);
        if (!feed.channels.length) delete feedMap[key];
        db.save();
        return message.reply({ embeds: [embeds.success(`Removed TikTok feed for **@${username}** from ${channel}.`)] });
      }
      const existingFeed = feedMap[key];
      if (existingFeed?.channels.some((item) => item.id === channel.id)) {
        return message.reply({ embeds: [embeds.warn('That TikTok feed is already configured in this channel.')] });
      }
      const profile = await lookup(username);
      if (profile instanceof TikTokError) return message.reply({ embeds: [embeds.error(profile.message)] });
      const feed = feedMap[key] ||= {
        username: profile.username,
        message: DEFAULT_MESSAGE,
        pingable: false,
        live: false,
        channels: [],
      };
      feed.channels.push({
        id: channel.id,
        lastVideoId: profile.latestVideo?.id || null,
        lastLiveState: profile.isLive,
      });
      db.save();
      return message.reply({ embeds: [embeds.success(`Added TikTok feed for **@${profile.username}** to ${channel}.`)] });
    }

    if (action === 'message') {
      const operation = args[1]?.toLowerCase();
      if (operation === 'view' && args.length !== 3) return help(message, client, 'message-view');
      if (operation === 'set' && args.length < 4) return help(message, client, 'message');
      let username;
      try {
        username = normalizeUsername(args[2]);
      } catch (error) {
        if (!(error instanceof TikTokError)) throw error;
        return message.reply({ embeds: [embeds.error(error.message)] });
      }
      const feed = feedMap[feedKey(username)];
      if (!feed) return message.reply({ embeds: [embeds.warn(`No TikTok feed is configured for **@${username}**.`)] });
      if (operation === 'view') {
        const pingable = feed.pingable ? 'on' : 'off';
        return message.reply({ embeds: [embeds.custom().setTitle(`TikTok message · @${feed.username || username}`)
          .setDescription(`${feed.message || DEFAULT_MESSAGE}\n\nPingable mentions: **${pingable}**`)] });
      }
      if (operation !== 'set') return help(message, client, 'message');
      const { text, pingable, invalidPingable } = parseMessageSet(message, args);
      if (invalidPingable) {
        return message.reply({ embeds: [embeds.error('Pingable must be `on` or `off`.')] });
      }
      if (!text || text.length > 1800) {
        return message.reply({ embeds: [embeds.error(`Provide a message of 1–1800 characters. Use \`${client.prefix}tt message set <username> <message> [--pingable on|off]\`.`)] });
      }
      feed.message = text;
      feed.pingable = pingable;
      db.save();
      return message.reply({ embeds: [embeds.success(`TikTok post message updated for **@${feed.username || username}**.`)] });
    }

    if (action === 'live') {
      if (args.length !== 3) return help(message, client, 'live');
      let username;
      try {
        username = normalizeUsername(args[1]);
      } catch (error) {
        if (!(error instanceof TikTokError)) throw error;
        return message.reply({ embeds: [embeds.error(error.message)] });
      }
      const feed = feedMap[feedKey(username)];
      if (!feed) return message.reply({ embeds: [embeds.warn(`Add a TikTok feed for **@${username}** before configuring live notifications.`)] });
      const state = args[2]?.toLowerCase();
      if (!['on', 'off'].includes(state)) return help(message, client, 'live');
      if (state === 'on') {
        const profile = await lookup(username);
        if (profile instanceof TikTokError) return message.reply({ embeds: [embeds.error(profile.message)] });
        for (const channel of feed.channels) channel.lastLiveState = profile.isLive;
      }
      feed.live = state === 'on';
      db.save();
      return message.reply({ embeds: [embeds.success(`Live notifications for **@${feed.username || username}** are ${state}.`)] });
    }
  },
};
