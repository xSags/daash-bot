const { AuditLogEvent, PermissionFlagsBits } = require('discord.js');
const db = require('../../utils/db');
const embeds = require('../../utils/embeds');
const { resolveUser } = require('../../utils/resolve');
const { recordCommand } = require('../../utils/antinukeEngine');
const { notice } = require('../../utils/presentation');
const { helpMenu } = require('../../utils/helpMenu');

const MAX_PURGE_SECONDS = 7 * 24 * 60 * 60;

function parsePurgeDuration(value) {
  if (['off', 'none'].includes(value.toLowerCase())) return 0;
  const match = /^(\d+)([smhd]?)$/i.exec(value);
  if (!match) return null;
  const units = { s: 1, m: 60, h: 3600, d: 86400, '': 1 };
  const seconds = Number(match[1]) * units[match[2].toLowerCase()];
  return Number.isSafeInteger(seconds) && seconds <= MAX_PURGE_SECONDS ? seconds : null;
}

function formatPurgeDuration(seconds) {
  if (!seconds) return 'off (0 seconds)';
  for (const [unit, size] of [['d', 86400], ['h', 3600], ['m', 60]]) {
    if (seconds % size === 0) return `${seconds / size}${unit}`;
  }
  return `${seconds}s`;
}

function help(message, client, initial = 'ban') {
  const prefix = client.prefix;
  const purgeSeconds = db.guild(message.guild.id).banPurgeSeconds ?? 0;
  const pages = [
    { value: 'ban', label: 'ban', title: 'Group Command: ban',
      description: 'Ban a user from the server.',
      permission: 'Ban Members', syntax: `${prefix}ban <user> [reason]`,
      example: `${prefix}ban @user Spamming` },
    { value: 'recent', label: 'ban recent', title: 'Command: ban recent',
      description: 'View the five most recent ban audit-log entries. You and the bot need View Audit Log.',
      permission: 'Ban Members and View Audit Log', syntax: `${prefix}ban recent`,
      example: `${prefix}ban recent` },
    { value: 'purge', label: 'ban purge', title: 'Command: ban purge',
      description: `Set how much message history bans delete by default. Current setting: ${formatPurgeDuration(purgeSeconds)}. Use 0 or off to disable.`,
      permission: 'Ban Members', syntax: `${prefix}ban purge [<seconds|duration|off>]`,
      example: `${prefix}ban purge 1d` },
  ];
  return helpMenu(message, { id: 'ban_help', pages, initial, module: 'moderation', usePageLabel: true });
}

async function showRecentBans(message) {
  if (!message.member?.permissions?.has(PermissionFlagsBits.ViewAuditLog)) {
    return message.reply({ embeds: [embeds.error('You need View Audit Log to view recent bans.')] });
  }
  if (message.guild.members.me && !message.guild.members.me.permissions.has(PermissionFlagsBits.ViewAuditLog)) {
    return message.reply({ embeds: [embeds.error('I need View Audit Log to view recent bans.')] });
  }

  let entries;
  try {
    const auditLogs = await message.guild.fetchAuditLogs({ type: AuditLogEvent.MemberBanAdd, limit: 5 });
    entries = [...auditLogs.entries.values()].slice(0, 5);
  } catch (error) {
    console.error('Could not fetch recent ban audit logs:', error);
    return message.reply({ embeds: [embeds.error('I could not read recent bans. Check the bot\'s View Audit Log permission.')] });
  }

  const lines = entries.map((entry) => {
    const target = entry.target ? `<@${entry.target.id}>` : `User ID ${entry.targetId || 'unknown'}`;
    const moderator = entry.executor ? `<@${entry.executor.id}>` : 'Unknown moderator';
    const time = Number.isFinite(entry.createdTimestamp) ? Math.floor(entry.createdTimestamp / 1000) : null;
    const reason = (entry.reason || 'No reason provided').replace(/[\r\n]/g, ' ').slice(0, 180);
    return `**${target}** — ${moderator} — ${time === null ? 'Unknown time' : `<t:${time}:R>`}\n${reason}`;
  });
  const embed = embeds.custom().setTitle('Recent Bans')
    .setDescription(lines.join('\n\n').slice(0, 4000) || 'No recent bans found.');
  return message.reply({ embeds: [embed], allowedMentions: { parse: [] } });
}

async function configurePurge(message, args, client) {
  const cfg = db.guild(message.guild.id);
  if (!args.length) {
    return message.reply(notice(message,
      `Bans currently delete **${formatPurgeDuration(cfg.banPurgeSeconds ?? 0)}** of message history by default.`));
  }
  const seconds = parsePurgeDuration(args[0]);
  if (seconds === null || args.length > 1) {
    return message.reply({ embeds: [embeds.error(`Use \`${client.prefix}ban purge <0-604800 seconds|duration|off>\`. Examples: \`30m\`, \`1d\`, \`7d\`, \`off\`.`)] });
  }

  const previous = cfg.banPurgeSeconds;
  cfg.banPurgeSeconds = seconds;
  try {
    db.save();
  } catch (error) {
    if (previous === undefined) delete cfg.banPurgeSeconds;
    else cfg.banPurgeSeconds = previous;
    throw error;
  }
  return message.reply(notice(message,
    `Bans will now delete **${formatPurgeDuration(seconds)}** of message history by default.`, { success: true }));
}

module.exports = {
  name: 'ban',
  description: 'Ban users and configure ban options',
  usage: 'ban <user|recent|purge> [reason|duration]',
  permissions: PermissionFlagsBits.BanMembers,
  async execute(message, args, client) {
    if (!args.length || args[0].toLowerCase() === 'help') {
      return help(message, client, args[1] || 'ban');
    }

    const action = ['add', 'recent', 'purge'].includes(args[0].toLowerCase())
      ? args.shift().toLowerCase()
      : 'add';
    if (action === 'recent') return showRecentBans(message);
    if (action === 'purge') return configurePurge(message, args, client);
    if (!args.length) return help(message, client, 'ban');

    const user = await resolveUser(message, args[0]);
    if (!user) return message.reply({ embeds: [embeds.error('Use `ban <user> [reason]`.')] });
    const reason = args.slice(1).join(' ') || 'No reason provided';
    const member = await message.guild.members.fetch(user.id).catch(() => null);
    if (member && member.roles.highest.position >= message.member.roles.highest.position && message.guild.ownerId !== message.author.id)
      return message.reply({ embeds: [embeds.error('You cannot ban someone with an equal or higher role.')] });
    const deleteMessageSeconds = db.guild(message.guild.id).banPurgeSeconds ?? 0;
    await message.guild.members.ban(user.id, {
      reason: `${message.author.tag}: ${reason}`,
      deleteMessageSeconds,
    })
      .then(async () => {
        await recordCommand(message, 'ban');
        return message.reply({ embeds: [embeds.success(`**${user.tag}** was banned. ${reason}`)] });
      })
      .catch(() => message.reply({ embeds: [embeds.error('I could not ban that user.')] }));
  },
};
