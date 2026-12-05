const { record } = require('../utils/nameHistory');

module.exports = {
  name: 'userUpdate',
  async execute(client, before, after) {
    for (const guild of client.guilds.cache.values()) {
      if (guild.members.cache.has(after.id)) record(guild.id, after.id, 'usernames', before.username, after.username);
    }
  },
};
