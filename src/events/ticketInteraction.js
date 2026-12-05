const { handleInteraction } = require('../utils/tickets');

module.exports = {
  name: 'interactionCreate',
  async execute(client, interaction) {
    try {
      await handleInteraction(interaction);
    } catch (error) {
      console.error('Ticket interaction failed:', error);
      const payload = { content: 'The ticket operation failed. Check the bot channel permissions and try again.' };
      try {
        if (interaction.deferred || interaction.replied) await interaction.editReply(payload);
        else await interaction.reply({ ...payload, ephemeral: true });
      } catch (replyError) {
        console.error('Could not send ticket error:', replyError);
      }
    }
  },
};
