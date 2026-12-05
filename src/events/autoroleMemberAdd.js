const db = require('../utils/db');
const { safeRole } = require('../utils/autorole');

module.exports = {
  name: 'guildMemberAdd',
  async execute(client, member) {
    const cfg = db.guild(member.guild.id);
    if (cfg.hardbans?.[member.id]) return;
    for (const id of cfg.autoroles || []) {
      const role = member.guild.roles.cache.get(id);
      if (!safeRole(member.guild, role)) {
        console.error(`Autorole ${id} is missing, unmanageable, or has dangerous permissions in ${member.guild.id}.`);
        continue;
      }
      try {
        await member.roles.add(role, 'Configured autorole');
      } catch (error) {
        console.error(`Could not assign autorole ${id} in ${member.guild.id}:`, error);
      }
    }
  },
};
