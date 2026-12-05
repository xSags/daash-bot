const db = require('../utils/db');
const { serializeBan } = require('../utils/persistentBan');

module.exports = {
  name: 'guildBanRemove',
  async execute(client, ban) {
    await serializeBan(ban.guild.id, ban.user.id, async () => {
      const hardban = db.guild(ban.guild.id).hardbans?.[ban.user.id];
      if (hardban) await ban.guild.members.ban(ban.user.id, { reason: `Hardban: ${hardban}` });
    }).catch((error) => console.error('Could not restore a persistent ban:', error));
  },
};
