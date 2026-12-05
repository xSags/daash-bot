const { registerSlashCommands } = require('../utils/slash');

module.exports = {
  name: 'guildCreate',
  async execute(client) {
    await registerSlashCommands(client).catch((error) => {
      console.error('Could not register slash commands:', error);
    });
  },
};
