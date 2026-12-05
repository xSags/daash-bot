const {
  ContainerBuilder, MessageFlags, SectionBuilder, SeparatorBuilder, TextDisplayBuilder, ThumbnailBuilder, escapeMarkdown,
} = require('discord.js');
const embeds = require('../../utils/embeds');
const { helpMenu } = require('../../utils/helpMenu');
const { getProfile, RobloxError, normalizeUsername } = require('../../utils/roblox');

const COOLDOWN_MS = 4_000;
const cooldowns = new Map();

function count(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value.toLocaleString('en-US') : 'N/A';
}

function profileCard(profile) {
  const link = `https://www.roblox.com/users/${profile.id}/profile`;
  const badgeListAvailable = Array.isArray(profile.badges);
  const badges = badgeListAvailable && profile.badges.length
    ? profile.badges.map((badge) => {
      const name = escapeMarkdown(badge.displayName || badge.name).slice(0, 60);
      return `[${name}](https://www.roblox.com/badges/${badge.id})`;
    }).join(', ')
    : badgeListAvailable
      ? 'No badges to show'
      : 'Unavailable from Roblox';
  const details = [
    `**Following:** ${count(profile.followingCount)}`,
    `**Followers:** ${count(profile.followersCount)}`,
    '',
    `**Badges${badgeListAvailable ? ` (${profile.badges.length})` : ''}:** ${badges}`,
    `**Created:** ${profile.created.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone: 'UTC',
    })}`,
    '**Last Online:** N/A',
    '',
    `**ID:** ${profile.id}`,
  ].join('\n');
  const box = new ContainerBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`### [${escapeMarkdown(profile.username)}](${link})`))
    .addSeparatorComponents(new SeparatorBuilder());
  if (profile.avatarUrl) {
    box.addSectionComponents(new SectionBuilder()
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(details))
      .setThumbnailAccessory(new ThumbnailBuilder().setURL(profile.avatarUrl)));
  } else {
    box.addTextDisplayComponents(new TextDisplayBuilder().setContent(details));
  }
  box.addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# [Roblox](${link})`));
  return {
    flags: MessageFlags.IsComponentsV2,
    components: [box],
    allowedMentions: { parse: [] },
  };
}

function consumeCooldown(userId) {
  const now = Date.now();
  for (const [id, expiresAt] of cooldowns) {
    if (expiresAt <= now) cooldowns.delete(id);
  }
  const expiresAt = cooldowns.get(userId) || 0;
  if (expiresAt > now) return Math.ceil((expiresAt - now) / 1000);
  cooldowns.set(userId, now + COOLDOWN_MS);
  return 0;
}

module.exports = {
  name: 'roblox',
  aliases: ['rblx'],
  description: 'Get profile information on a Roblox user',
  usage: 'roblox <username>',
  async execute(message, args, client) {
    if (!args.length) {
      return helpMenu(message, {
        id: 'roblox_help',
        initial: 'roblox',
        module: 'information',
        pages: [{
          value: 'roblox',
          label: 'roblox',
          title: 'Group Command: roblox',
          description: 'Get profile information on a Roblox user',
          permission: 'Everyone',
          aliases: 'rblx',
          cooldown: '<:cooldown:743092875939807302> 4 seconds',
          syntax: `${client.prefix}roblox (username)`,
          example: `${client.prefix}roblox Hi1`,
        }],
      });
    }
    if (args.length !== 1) {
      return message.reply({ embeds: [embeds.error(`Use \`${client.prefix}roblox <username>\`.`)] });
    }

    let username;
    try {
      username = normalizeUsername(args[0]);
    } catch (error) {
      if (!(error instanceof RobloxError)) throw error;
      return message.reply({ embeds: [embeds.error(error.message)], allowedMentions: { parse: [] } });
    }

    const remaining = consumeCooldown(message.author.id);
    if (remaining) {
      return message.reply({ embeds: [embeds.error(`Wait ${remaining} seconds before using this command again.`)] });
    }

    try {
      const profile = await getProfile(username);
      return message.reply(profileCard(profile));
    } catch (error) {
      if (!(error instanceof RobloxError)) throw error;
      return message.reply({ embeds: [embeds.error(error.message)], allowedMentions: { parse: [] } });
    }
  },
  profileCard,
};
