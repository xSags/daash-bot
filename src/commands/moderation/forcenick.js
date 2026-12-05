const { ActionRowBuilder, PermissionFlagsBits, StringSelectMenuBuilder } = require('discord.js');
const embeds = require('../../utils/embeds');
const { resolveUser } = require('../../utils/resolve');
const { commandHelp } = require('../../utils/presentation');

module.exports = {
  name: 'forcenick',
  aliases: ['fn', 'forcenickname', 'freezenick'],
  description: 'Force a member nickname',
  usage: 'forcenick <user> <nickname>',
  permissions: PermissionFlagsBits.ManageNicknames,
  async execute(message, args, client) {
    if (!args.length) {
      let page = 'set';
      const help = (withMenu = true) => {
        const reset = page === 'reset';
        const result = commandHelp({
          title: 'Group Command: forcenickname',
          description: reset ? 'Reset a member nickname' : 'Force a nickname on a member',
          permission: 'Manage Nicknames',
          aliases: 'forcenick, freezenick, fn',
          syntax: `${client.prefix}forcenick <member>${reset ? '' : ' <name>'}`,
          example: `${client.prefix}forcenick user${reset ? '' : ' New Name'}`,
          module: 'moderation',
          page: `Page ${reset ? 2 : 1}/2 (2 entries)`,
        });
        if (withMenu) result.components[0].addActionRowComponents(new ActionRowBuilder().addComponents(
          new StringSelectMenuBuilder().setCustomId('forcenick_help').setPlaceholder('forcenickname').addOptions(
            { label: 'forcenickname', value: 'set' },
            { label: 'reset nickname', value: 'reset' },
          ),
        ));
        return result;
      };
      const sent = await message.reply(help());
      const collector = sent.createMessageComponentCollector({ time: 60_000 });
      collector.on('collect', async (interaction) => {
        if (interaction.user.id !== message.author.id) {
          return interaction.reply({ content: 'Only the command author can use this menu.', ephemeral: true });
        }
        page = interaction.values[0];
        await interaction.update(help());
      });
      collector.on('end', () => {
        sent.edit(help(false)).catch((error) => console.error('Could not expire nickname help:', error));
      });
      return;
    }
    const user = await resolveUser(message, args[0]);
    if (!user) return message.reply({ embeds: [embeds.error('User not found.')] });
    const member = await message.guild.members.fetch(user.id).catch(() => null);
    if (!member) return message.reply({ embeds: [embeds.error('Member not found.')] });
    const nickname = args.slice(1).join(' ').slice(0, 32) || null;
    await member.setNickname(nickname, 'Force nickname');
    await message.reply({
      embeds: [embeds.success(nickname ? `${member} is now ${nickname}.` : `${member}'s nickname was reset.`)],
    });
  },
};
