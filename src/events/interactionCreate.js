const { interactionContext } = require('../utils/slash');
const embeds = require('../utils/embeds');
const { MessageFlags } = require('discord.js');
const db = require('../utils/db');
const { access } = require('../utils/restrictedCommands');

module.exports = {
  name: 'interactionCreate',
  async execute(client, interaction) {
    if (!interaction.isChatInputCommand()) return;
    const command = client.commands.get(interaction.commandName);
    if (!command) {
      await interaction.reply({ embeds: [embeds.error('Command unavailable.')], ephemeral: true });
      return;
    }

    try {
      await interaction.deferReply(command.name === 'snipe' ? { flags: MessageFlags.Ephemeral } : undefined);
      if (command.ownerOnly && interaction.user.id !== process.env.OWNER_ID) {
        await interaction.editReply({ embeds: [embeds.error('Only the bot owner can use this command.')] });
        return;
      }
      const restriction = access(db.guild(interaction.guild.id), command, interaction.member, interaction.user.id, interaction.guild.ownerId);
      if (!restriction.allowed) {
        await interaction.editReply({ embeds: [embeds.error(restriction.reason)], allowedMentions: { parse: [] } });
        return;
      }
      if (command.permissions && !interaction.member.permissions.has(command.permissions)) {
        await interaction.editReply({ embeds: [embeds.error('You do not have permission to use this command.')] });
        return;
      }
      const { message, args } = interactionContext(interaction, client);
      await command.execute(message, args, client);
    } catch (error) {
      console.error(error);
      const payload = { embeds: [embeds.error('An error occurred while executing the command.')] };
      try {
        if (interaction.replied) await interaction.followUp(payload);
        else if (interaction.deferred) await interaction.editReply(payload);
        else await interaction.reply({ ...payload, ephemeral: true });
      } catch (replyError) {
        console.error('Could not send interaction error:', replyError);
      }
    }
  },
};
