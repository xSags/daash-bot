const { AttachmentBuilder, PermissionFlagsBits } = require('discord.js');
const embeds = require('../../utils/embeds');
const { renderQuote } = require('../../utils/quoteImage');

module.exports = {
  name: 'quote',
  description: 'Create a picture of a message in this channel',
  usage: 'quote [message ID|text]',
  async execute(message, args) {
    const id = args.length === 1 && /^\d{15,20}$/.test(args[0]) ? args[0] : null;
    const text = id ? '' : args.join(' ').trim();
    if (!id && !text && !message.reference?.messageId) {
      return message.reply({ embeds: [embeds.error('Reply to a message with `,quote`, or use `,quote <message ID>`.')] });
    }
    if (!id && !text && message.reference.channelId && message.reference.channelId !== message.channel.id) {
      return message.reply({ embeds: [embeds.error('Select a message in this channel.')] });
    }
    const permissions = message.channel.permissionsFor(message.member);
    if (!text && !permissions?.has(PermissionFlagsBits.ViewChannel | PermissionFlagsBits.ReadMessageHistory)) {
      return message.reply({ embeds: [embeds.error('You need View Channel and Read Message History in this channel.')] });
    }
    let selected;
    if (text) {
      selected = { content: text, author: message.author, member: message.member };
    } else {
      try {
        selected = id ? await message.channel.messages.fetch(id) : await message.fetchReference();
      } catch (error) {
        console.error('Could not fetch message for quote:', error);
        return message.reply({ embeds: [embeds.error('Could not read that message. Check the ID and the bot’s Read Message History permission.')] });
      }
    }
    if (!selected.content?.trim()) {
      return message.reply({ embeds: [embeds.error('The selected message has no text to quote.')] });
    }
    let image;
    try {
      image = await renderQuote(selected);
    } catch (error) {
      console.error('Could not render quote image:', error);
      return message.reply({ embeds: [embeds.error(`Could not create the quote image: ${error.message}`)] });
    }
    return message.reply({
      files: [new AttachmentBuilder(image, { name: 'quote.png' })],
      allowedMentions: { parse: [] },
    });
  },
};
