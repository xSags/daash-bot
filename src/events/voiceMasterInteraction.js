const { handleInteraction } = require('../utils/voiceMaster');

module.exports = {
  name: 'interactionCreate',
  async execute(client, interaction) {
    try {
      await handleInteraction(interaction);
    } catch (error) {
      console.error(error);
      if (!interaction.replied && !interaction.deferred) {
        await interaction.reply({ content: 'An unexpected error occurred.', ephemeral: true }).catch(() => {});
      }
    }
  },
};
