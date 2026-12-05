const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MessageFlags,
  TextDisplayBuilder,
  SeparatorBuilder,
} = require('discord.js');
const db = require('../../utils/db');

const OPTIONS = [
  'Node.js 12-26 & TypeScript',
  'Python 3.x',
  'Java 7-25',
  'Lavalink',
  'Bastion',
  'Music Bot',
  'Stock Ticker',
];

function languagePayload(guildId) {
  const selected = db.guild(guildId).botLanguage;
  const box = new ContainerBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent('## Bot Language'))
    .addSeparatorComponents(new SeparatorBuilder());

  for (const option of OPTIONS) {
    const isSelected = option === selected;
    box.addActionRowComponents(new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`language:${option}`)
        .setLabel(`${isSelected ? '●' : '○'}  ${option}`)
        .setStyle(isSelected ? ButtonStyle.Primary : ButtonStyle.Secondary),
    ));
  }

  return {
    flags: MessageFlags.IsComponentsV2,
    components: [box],
    allowedMentions: { parse: [] },
  };
}

module.exports = {
  name: 'language',
  aliases: ['lang'],
  description: 'Choose the bot language',
  usage: 'language',
  async execute(message) {
    const sent = await message.reply(languagePayload(message.guild.id));
    if (!sent?.createMessageComponentCollector) return;

    const collector = sent.createMessageComponentCollector({ time: 60_000 });
    collector.on('collect', async (interaction) => {
      if (interaction.user.id !== message.author.id) {
        await interaction.reply({ content: 'Only the command author can use this menu.', ephemeral: true });
        return;
      }
      const selected = interaction.customId.startsWith('language:')
        ? interaction.customId.slice('language:'.length)
        : null;
      if (!OPTIONS.includes(selected)) {
        await interaction.reply({ content: 'That bot language is unavailable.', ephemeral: true });
        return;
      }
      const config = db.guild(message.guild.id);
      config.botLanguage = selected;
      db.save();
      await interaction.update(languagePayload(message.guild.id));
    });
  },
};
