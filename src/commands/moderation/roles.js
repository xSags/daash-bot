const { ActionRowBuilder, ButtonBuilder, ButtonStyle, SeparatorBuilder } = require('discord.js');
const { container } = require('../../utils/presentation');

module.exports = {
  name: 'roles',
  description: 'List the server roles',
  usage: 'roles',
  async execute(message) {
    const roles = message.guild.roles.cache
      .filter((role) => role.id !== message.guild.id)
      .sort((a, b) => b.position - a.position)
      .map((role) => `${role}`);
    let page = 0;
    const pages = Math.max(1, Math.ceil(roles.length / 10));
    const render = (withButtons = true) => {
      const entries = roles.slice(page * 10, page * 10 + 10)
        .map((role, index) => `\`${page * 10 + index + 1}\` ${role}`).join('\n') || 'No roles.';
      const result = container(`## Roles\n\n${entries}\n\n-# Page ${page + 1}/${pages} (${roles.length} entries)`);
      if (withButtons) {
        result.components[0].addSeparatorComponents(new SeparatorBuilder());
        result.components[0].addActionRowComponents(new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('roles_prev').setLabel('‹').setStyle(ButtonStyle.Secondary).setDisabled(page === 0),
          new ButtonBuilder().setCustomId('roles_next').setLabel('›').setStyle(ButtonStyle.Secondary).setDisabled(page === pages - 1),
          new ButtonBuilder().setCustomId('roles_order').setLabel('⇅').setStyle(ButtonStyle.Secondary),
          new ButtonBuilder().setCustomId('roles_close').setLabel('✕').setStyle(ButtonStyle.Danger),
        ));
      }
      return result;
    };
    const sent = await message.reply(render());
    const collector = sent.createMessageComponentCollector({ time: 60_000 });
    collector.on('collect', async (interaction) => {
      try {
        if (interaction.user.id !== message.author.id) {
          return await interaction.reply({ content: 'Only the command author can use this menu.', ephemeral: true });
        }
        if (interaction.customId === 'roles_close') {
          await interaction.deferUpdate();
          collector.stop('closed');
          return await sent.delete();
        }
        if (interaction.customId === 'roles_prev') page = Math.max(0, page - 1);
        else if (interaction.customId === 'roles_next') page = Math.min(pages - 1, page + 1);
        else if (interaction.customId === 'roles_order') {
          roles.reverse();
          page = 0;
        } else {
          return await interaction.reply({ content: 'This control is unavailable.', ephemeral: true });
        }
        await interaction.update(render());
      } catch (error) {
        console.error('Could not update role list:', error);
      }
    });
    collector.on('end', (_, reason) => {
      if (reason !== 'closed') sent.edit(render(false)).catch((error) => console.error('Could not expire role list:', error));
    });
  },
};
