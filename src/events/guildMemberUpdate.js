const { record } = require('../utils/nameHistory');

module.exports = {
  name: 'guildMemberUpdate',
  async execute(client, before, after) {
    record(after.guild.id, after.id, 'nicknames', before.nickname, after.nickname);
  },
};
