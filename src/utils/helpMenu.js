const { ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');
const { commandHelp } = require('./presentation');

async function helpMenu(message, { id, pages, initial, module, usePageLabel = false }) {
  let page = pages.some((entry) => entry.value === initial) ? initial : pages[0]?.value;
  const render = (withMenu = true) => {
    const index = pages.findIndex((entry) => entry.value === page);
    const entry = pages[index];
    const result = commandHelp({
      ...entry,
      module,
      page: `Page ${index + 1}/${pages.length} (${pages.length} entries)`,
    });
    if (withMenu) {
      result.components[0].addActionRowComponents(new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder().setCustomId(id).setPlaceholder(usePageLabel ? entry.label : module).addOptions(
          pages.map(({ label, value }) => ({ label, value })),
        ),
      ));
    }
    return result;
  };
  let sent = await message.reply(render());
  if (typeof sent?.createMessageComponentCollector !== 'function' && message.isSlash) {
    sent = await message.fetchReply();
  }
  if (typeof sent?.createMessageComponentCollector !== 'function') {
    throw new TypeError(`The ${module} help response did not return a Discord message.`);
  }
  const collector = sent.createMessageComponentCollector({ time: 60_000 });
  collector.on('collect', async (interaction) => {
    try {
      if (interaction.user.id !== message.author.id) {
        return await interaction.reply({ content: 'Only the command author can use this menu.', ephemeral: true });
      }
      if (!pages.some((entry) => entry.value === interaction.values[0])) {
        return await interaction.reply({ content: 'This help page is unavailable.', ephemeral: true });
      }
      page = interaction.values[0];
      await interaction.update(render());
    } catch (error) {
      console.error(`Could not update ${module} help:`, error);
    }
  });
  collector.on('end', () => {
    sent.edit(render(false)).catch((error) => console.error(`Could not expire ${module} help:`, error));
  });
}

module.exports = { helpMenu };
