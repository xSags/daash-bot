const { Routes } = require('discord.js');
const embeds = require('../../utils/embeds');
const { notice } = require('../../utils/presentation');
const profileImage = require('../../utils/profileImage');
const { helpMenu } = require('../../utils/helpMenu');

function help(message, client, initial = 'config') {
  const prefix = client.prefix;
  const pages = [
    { value: 'config', label: 'config', title: 'Group Command: config',
      description: "Customize the bot's server profile image.",
      permission: 'Server Owner', syntax: `${prefix}config customize <avatar|banner> <URL or attachment>`,
      example: `${prefix}config customize avatar https://example.com/image.png` },
    { value: 'customize', label: 'config customize', title: 'Command: config customize',
      description: 'Choose which bot profile image to customize.',
      permission: 'Server Owner', syntax: `${prefix}config customize <avatar|banner>`,
      example: `${prefix}config customize banner` },
    { value: 'avatar', label: 'config customize avatar', title: 'Command: config customize avatar',
      description: "Change the bot's server avatar using one HTTPS image URL or image attachment.",
      permission: 'Server Owner', syntax: `${prefix}config customize avatar <URL or attachment>`,
      example: `${prefix}config customize avatar https://example.com/avatar.png` },
    { value: 'banner', label: 'config customize banner', title: 'Command: config customize banner',
      description: "Change the bot's server banner using one HTTPS image URL or image attachment.",
      permission: 'Server Owner', syntax: `${prefix}config customize banner <URL or attachment>`,
      example: `${prefix}config customize banner https://example.com/banner.png` },
  ];
  return helpMenu(message, { id: 'config_help', pages, initial, module: 'config', usePageLabel: true });
}

module.exports = {
  name: 'config',
  description: "Customize the bot's server profile",
  usage: 'config customize <avatar|banner> [image URL or attachment]',
  async execute(message, args, client) {
    const kind = args[1]?.toLowerCase();
    if (!args.length || args[0]?.toLowerCase() === 'help') {
      return help(message, client, args[1] || 'config');
    }
    if (args[0]?.toLowerCase() !== 'customize') {
      return help(message, client, 'customize');
    }
    if (!['avatar', 'banner'].includes(kind)) {
      return help(message, client, 'customize');
    }
    const url = args[2];
    const attachments = message.attachments ? [...message.attachments.values()] : [];
    if (!url && !attachments.length) {
      return help(message, client, kind);
    }
    if (message.author.id !== message.guild.ownerId) {
      return message.reply({ embeds: [embeds.error('Only the server owner can customize the bot’s server profile.')] });
    }
    if (args.length > 3 || attachments.length > 1 || (url && attachments.length)) {
      return message.reply({ embeds: [embeds.error('Provide one HTTPS image URL or one image attachment, not both.')] });
    }

    let image;
    try {
      image = await profileImage.downloadImage(url || attachments[0].url);
    } catch (error) {
      console.error(`Could not download server ${kind} image:`, error);
      return message.reply({ embeds: [embeds.error(`Could not load the image: ${error.message}`)] });
    }
    let updated;
    try {
      updated = await client.rest.patch(`${Routes.guildMembers(message.guild.id)}/@me`, { body: { [kind]: image } });
    } catch (error) {
      console.error(`Could not update server ${kind}:`, error);
      return message.reply({ embeds: [embeds.error(`Discord could not change the bot's server ${kind}. Check profile eligibility and try again.`)] });
    }
    if (!updated?.[kind]) {
      return message.reply({ embeds: [embeds.error(`Discord did not confirm the bot's server ${kind} change.`)] });
    }
    return message.reply(notice(message, `The bot's server **${kind}** has been changed.`, { success: true }));
  },
};
