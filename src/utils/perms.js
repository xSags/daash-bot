const db = require('./db');

const canManageAntinuke = (guild, userId) =>
  guild.ownerId === userId ||
  process.env.OWNER_ID === userId ||
  db.guild(guild.id).admins.includes(userId);

const canManageHardban = (guild, userId) =>
  guild.ownerId === userId ||
  db.guild(guild.id).admins.includes(userId);

const isWhitelisted = (guild, userId) =>
  guild.ownerId === userId ||
  process.env.OWNER_ID === userId ||
  db.guild(guild.id).whitelist.includes(userId) ||
  db.guild(guild.id).admins.includes(userId);

module.exports = { canManageAntinuke, canManageHardban, isWhitelisted };