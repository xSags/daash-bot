const { PermissionFlagsBits } = require('discord.js');

const MODULES = ['ban', 'kick', 'role', 'emoji', 'botadd', 'vanity', 'webhook', 'channel', 'permissions'];
const PUNISHMENTS = ['ban', 'kick', 'jail', 'stripstaff'];
const WATCHED_PERMISSIONS = {
  mention_everyone: PermissionFlagsBits.MentionEveryone,
  manage_guild: PermissionFlagsBits.ManageGuild,
  manage_webhooks: PermissionFlagsBits.ManageWebhooks,
  manage_channels: PermissionFlagsBits.ManageChannels,
  administrator: PermissionFlagsBits.Administrator,
  ban_members: PermissionFlagsBits.BanMembers,
  kick_members: PermissionFlagsBits.KickMembers,
  manage_roles: PermissionFlagsBits.ManageRoles,
  manage_emojis_and_stickers: PermissionFlagsBits.ManageGuildExpressions,
};
const DANGEROUS = [
  ...Object.values(WATCHED_PERMISSIONS),
  PermissionFlagsBits.ManageMessages,
  PermissionFlagsBits.ModerateMembers,
  PermissionFlagsBits.ManageNicknames,
  PermissionFlagsBits.ManageThreads,
  PermissionFlagsBits.ManageEvents,
  PermissionFlagsBits.MoveMembers,
  PermissionFlagsBits.MuteMembers,
  PermissionFlagsBits.DeafenMembers,
].reduce((bits, value) => bits | value, 0n);
const LEGACY_DANGEROUS = [
  PermissionFlagsBits.Administrator,
  PermissionFlagsBits.ManageGuild,
  PermissionFlagsBits.ManageRoles,
  PermissionFlagsBits.BanMembers,
  PermissionFlagsBits.KickMembers,
].reduce((bits, value) => bits | value, 0n);

function moduleConfig(cfg, name) {
  return cfg.modules?.[name];
}

module.exports = { MODULES, PUNISHMENTS, WATCHED_PERMISSIONS, DANGEROUS, LEGACY_DANGEROUS, moduleConfig };
