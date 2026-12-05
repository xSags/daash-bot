const { DANGEROUS } = require('./antinukeConfig');

function safeRole(guild, role) {
  return role && role.id !== guild.id && !role.managed && role.editable &&
    (role.permissions.bitfield & DANGEROUS) === 0n;
}

module.exports = { safeRole };
