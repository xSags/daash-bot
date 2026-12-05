const { AttachmentBuilder, PermissionFlagsBits } = require('discord.js');
const embeds = require('../../utils/embeds');
const { renderQuote } = require('../../utils/quoteImage');

module.exports = {
  name: 'quote',
  description: 'Create a picture of a message in this channel',
  usage: 'quote [message ID]',
  async execute(message, args) {
    const id = args[0];
    if (args.length > 1 || (id && !/^\d{15,20}$/.test(id))) {
      return message.reply({ embeds: [embeds.error('Provide a message ID from this channel.')] });
    }
    if (!id && !message.reference?.messageId) {
      return message.reply({ embeds: [embeds.error('Reply to a message with `,quote`, or use `,quote <message ID>`.')] });
    }
    if (!id && message.reference.channelId && message.reference.channelId !== message.channel.id) {
      return message.reply({ embeds: [embeds.error('Select a message in this channel.')] });
    }
    const permissions = message.channel.permissionsFor(message.member);
    if (!permissions?.has(PermissionFlagsBits.ViewChannel | PermissionFlagsBits.ReadMessageHistory)) {
      return message.reply({ embeds: [embeds.error('You need View Channel and Read Message History in this channel.')] });
    }
    let selected;
    try {
      selected = id ? await message.channel.messages.fetch(id) : await message.fetchReference();
    } catch (error) {
      console.error('Could not fetch message for quote:', error);
      return message.reply({ embeds: [embeds.error('Could not read that message. Check the ID and the bot’s Read Message History permission.')] });
    }
    if (!selected.content?.trim()) {
      return message.reply({ embeds: [embeds.error('The selected message has no text to quote.')] });
    }
    return message.reply({
      files: [new AttachmentBuilder(await renderQuote(selected), { name: 'quote.png' })],
      allowedMentions: { parse: [] },
    });
  },
};
