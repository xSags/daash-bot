const db = require('../utils/db');
const { serializeBan } = require('../utils/persistentBan');

module.exports = {
  name: 'guildMemberAdd',
  async execute(client, member) {
    await serializeBan(member.guild.id, member.id, async () => {
      const hardban = db.guild(member.guild.id).hardbans?.[member.id];
      if (hardban) await member.ban({ reason: `Hardban: ${hardban}` });
    }).catch((error) => console.error('Could not enforce a persistent ban:', error));
  },
};
