const { PermissionFlagsBits } = require('discord.js');

const DELEGATABLE = new Set(['purge', 'ban', 'kick', 'unban']);
const SENSITIVE = new Set(['ban', 'kick', 'unban']);

function roleIds(cfg, commandName) {
  const value = cfg.restrictedCommands?.[commandName];
  return Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];
}

function access(cfg, command, member, userId, ownerId) {
  const roles = roleIds(cfg, command.name);
  if (!roles.length) return { allowed: true, delegated: false };
  if (!roles.some((id) => member?.roles?.cache?.has(id))) {
    return { allowed: false, reason: `Only members with ${roles.map((id) => `<@&${id}>`).join(' or ')} can use this command.` };
  }
  if (SENSITIVE.has(command.name)
      && userId !== ownerId
      && !member.permissions?.has(PermissionFlagsBits.Administrator)
      && !cfg.admins?.includes(userId)) {
    return { allowed: false, reason: 'You must be an administrator or an antinuke admin to use this restricted command.' };
  }
  return { allowed: true, delegated: DELEGATABLE.has(command.name) };
}

module.exports = { DELEGATABLE, access, roleIds };
