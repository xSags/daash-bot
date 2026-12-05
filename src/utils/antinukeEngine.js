const { AuditLogEvent } = require('discord.js');
const db = require('./db');
const embeds = require('./embeds');
const { isWhitelisted } = require('./perms');
const { DANGEROUS, LEGACY_DANGEROUS, WATCHED_PERMISSIONS, moduleConfig } = require('./antinukeConfig');

const WINDOW_MS = 10_000;
const counters = new Map();
const running = new Set();
const actions = new Map([
  [AuditLogEvent.MemberBanAdd, ['ban', 'ban']],
  [AuditLogEvent.MemberKick, ['kick', 'kick']],
  [AuditLogEvent.ChannelDelete, ['channel', 'channelDelete']],
  [AuditLogEvent.ChannelCreate, ['channel', 'channelCreate']],
  [AuditLogEvent.ChannelUpdate, ['channel', null]],
  [AuditLogEvent.ChannelOverwriteCreate, ['channel', null]],
  [AuditLogEvent.ChannelOverwriteUpdate, ['channel', null]],
  [AuditLogEvent.ChannelOverwriteDelete, ['channel', null]],
  [AuditLogEvent.RoleDelete, ['role', 'roleDelete']],
  [AuditLogEvent.RoleCreate, ['role', 'roleCreate']],
  [AuditLogEvent.RoleUpdate, ['role', null]],
  [AuditLogEvent.MemberRoleUpdate, ['role', null]],
  [AuditLogEvent.EmojiCreate, ['emoji', null]],
  [AuditLogEvent.EmojiDelete, ['emoji', null]],
  [AuditLogEvent.EmojiUpdate, ['emoji', null]],
  [AuditLogEvent.WebhookCreate, ['webhook', 'webhook']],
  [AuditLogEvent.WebhookUpdate, ['webhook', null]],
  [AuditLogEvent.WebhookDelete, ['webhook', null]],
  [AuditLogEvent.BotAdd, ['botadd', 'botAdd']],
]);

function count(key) {
  const now = Date.now();
  const hits = (counters.get(key) || []).filter((time) => now - time < WINDOW_MS);
  hits.push(now);
  counters.set(key, hits);
  return hits.length;
}

async function punish(guild, userId, punishment, reason, cfg) {
  if (punishment === 'ban') return guild.members.ban(userId, { reason });
  const member = await guild.members.fetch(userId);
  if (punishment === 'kick') return member.kick(reason);

  const jail = punishment === 'jail';
  if (!jail && punishment !== 'stripstaff' && punishment !== 'strip') {
    throw new Error(`Unknown antinuke punishment: ${punishment}`);
  }
  const jailRole = jail && cfg.jailRole ? guild.roles.cache.get(cfg.jailRole) : null;
  if (jail && (!jailRole || !jailRole.editable || (jailRole.permissions.bitfield & DANGEROUS) !== 0n)) {
    throw new Error('The configured jail role is missing, unmanageable, or has dangerous permissions.');
  }
  const roles = member.roles.cache.filter((role) => role.id !== guild.id && (!jail || role.id !== cfg.jailRole) &&
    (jail || punishment === 'strip' || cfg.staffRoles?.includes(role.id) || (role.permissions.bitfield & DANGEROUS) !== 0n));
  const removable = roles.filter((role) => role.editable);
  if (removable.size) await member.roles.remove(removable, reason);
  if (removable.size !== roles.size) throw new Error('One or more roles could not be removed due to hierarchy or integration.');
  if (jail) await member.roles.add(jailRole, reason);
}

async function recordAction(client, guild, userId, moduleName, options = {}) {
  const cfg = db.guild(guild.id);
  if (!cfg.enabled || !userId || userId === client.user.id || isWhitelisted(guild, userId)) return;
  const configured = moduleConfig(cfg, moduleName);
  if (options.command && (!configured?.enabled || !configured.commandDetection)) return;
  if (configured && !configured.enabled) return;
  if (!configured && !options.legacyKey && !options.watchPunishment) return;
  const threshold = configured?.threshold ?? cfg.limits[options.legacyKey] ?? 1;
  const punishment = options.watchPunishment ?? configured?.punishment ?? cfg.punishment;
  const counterKey = `${guild.id}:${userId}:${options.watchKey || (configured ? moduleName : options.legacyKey)}`;
  if (running.has(counterKey) || count(counterKey) < threshold) return;
  counters.delete(counterKey);
  running.add(counterKey);
  const reason = `Antinuke: ${moduleName} (${threshold} actions in ${WINDOW_MS / 1000}s)`;
  let failure;
  try {
    await punish(guild, userId, punishment, reason, cfg);
  } catch (error) {
    failure = error;
    console.error(`Antinuke punishment failed for ${userId} in ${guild.id}:`, error);
  } finally {
    running.delete(counterKey);
  }
  const channel = cfg.logChannel && guild.channels.cache.get(cfg.logChannel);
  if (channel?.isTextBased()) {
    await channel.send({ embeds: [embeds.custom().setTitle('Antinuke Triggered').addFields(
      { name: 'User', value: `<@${userId}> (${userId})`, inline: true },
      { name: 'Action', value: moduleName, inline: true },
      { name: 'Punishment', value: `${punishment}: ${failure ? 'Failed' : 'Succeeded'}`, inline: true },
    ).setTimestamp()] }).catch((error) => console.error('Antinuke log delivery failed:', error));
  }
  return true;
}

async function permissionChanges(client, guild, userId, before, after, command = false) {
  const cfg = db.guild(guild.id);
  const watches = cfg.permissionWatches || {};
  for (const [direction, bits] of [['grant', after & ~before], ['remove', before & ~after]]) {
    for (const [name, flag] of Object.entries(WATCHED_PERMISSIONS)) {
      const punishment = watches[direction]?.[name];
      if (punishment && (bits & flag)) {
        await recordAction(client, guild, userId, 'permissions', {
          command,
          watchPunishment: punishment,
          watchKey: `permissions:${direction}:${name}`,
        });
      }
    }
  }
  if (!cfg.permissionWatches && ((after & ~before) & (moduleConfig(cfg, 'permissions') ? DANGEROUS : LEGACY_DANGEROUS))) {
    await recordAction(client, guild, userId, 'permissions', { command, legacyKey: 'perms' });
  }
}

async function handleAudit(client, entry, guild) {
  const cfg = db.guild(guild.id);
  if (!cfg.enabled || !entry.executorId || entry.executorId === client.user.id ||
      isWhitelisted(guild, entry.executorId)) return;

  const action = actions.get(entry.action);
  if (action) {
    const triggered = await recordAction(client, guild, entry.executorId, action[0], { legacyKey: action[1] });
    if (triggered && action[0] === 'botadd' && entry.targetId) {
      await guild.members.ban(entry.targetId, { reason: 'Antinuke: unauthorized bot' })
        .catch((error) => console.error('Antinuke could not remove the added bot:', error));
    }
  }
  if (entry.action === AuditLogEvent.GuildUpdate &&
      entry.changes?.some((change) => change.key === 'vanity_url_code')) {
    await recordAction(client, guild, entry.executorId, 'vanity');
  }
  if (entry.action === AuditLogEvent.RoleUpdate) {
    const change = entry.changes?.find((item) => item.key === 'permissions');
    if (!change) return;
    await permissionChanges(client, guild, entry.executorId, BigInt(change.old ?? 0), BigInt(change.new ?? 0));
  }
  if (entry.action === AuditLogEvent.MemberRoleUpdate) {
    for (const change of entry.changes || []) {
      if (!['$add', '$remove'].includes(change.key)) continue;
      for (const item of change.new || []) {
        const role = guild.roles.cache.get(item.id);
        if (!role) {
          console.error(`Antinuke could not resolve changed role ${item.id} in ${guild.id}.`);
          continue;
        }
        const bits = role.permissions.bitfield;
        await permissionChanges(client, guild, entry.executorId,
          change.key === '$remove' ? bits : 0n, change.key === '$add' ? bits : 0n);
      }
    }
  }
  if ([AuditLogEvent.ChannelOverwriteCreate, AuditLogEvent.ChannelOverwriteUpdate, AuditLogEvent.ChannelOverwriteDelete].includes(entry.action)) {
    const allow = entry.changes?.find((item) => item.key === 'allow');
    const deny = entry.changes?.find((item) => item.key === 'deny');
    const oldAllow = BigInt(allow?.old ?? 0);
    const newAllow = BigInt(allow?.new ?? 0);
    const oldDeny = BigInt(deny?.old ?? 0);
    const newDeny = BigInt(deny?.new ?? 0);
    const granted = (newAllow & ~oldAllow) | (oldDeny & ~newDeny);
    const removed = (oldAllow & ~newAllow) | (newDeny & ~oldDeny);
    await permissionChanges(client, guild, entry.executorId, removed, granted);
  }
}

async function recordCommand(message, moduleName, roleChange) {
  try {
    await recordAction(message.client, message.guild, message.author.id, moduleName, { command: true });
    if (roleChange) {
      const bits = roleChange.role.permissions.bitfield;
      await permissionChanges(message.client, message.guild, message.author.id,
        roleChange.removed ? bits : 0n, roleChange.removed ? 0n : bits, true);
    }
  } catch (error) {
    console.error(`Antinuke command detection failed for ${moduleName}:`, error);
  }
}

module.exports = { handleAudit, recordAction, recordCommand, punish, WINDOW_MS };
