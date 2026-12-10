const { handleMusicInteraction } = require('../utils/music');

module.exports = {
  name: 'interactionCreate',
  async execute(client, interaction) {
    await handleMusicInteraction(client, interaction);
  },
};
