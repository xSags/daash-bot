const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType, PermissionFlagsBits,
} = require('discord.js');
const { randomUUID } = require('node:crypto');
const embeds = require('../../utils/embeds');
const { resolveUser } = require('../../utils/resolve');
const db = require('../../utils/db');
const { commandHelp, notice } = require('../../utils/presentation');
const { canManageHardban } = require('../../utils/perms');
const { serializeBan } = require('../../utils/persistentBan');

async function removeHardban(guild, userId, reason) {
  return serializeBan(guild.id, userId, async () => {
    const cfg = db.guild(guild.id);
    if (!Object.hasOwn(cfg.hardbans || {}, userId)) return false;
    const previous = cfg.hardbans[userId];
    delete cfg.hardbans[userId];
    try {
      db.save();
      await guild.members.unban(userId, reason);
    } catch (error) {
      if (error.code === 10026) return true;
      cfg.hardbans[userId] = previous;
      db.save();
      throw error;
    }
    return true;
  });
}

async function confirmHardbanRemoval(message, user, reason) {
  const prompt = notice(message, `${user} (\`${user.id}\`) is hardbanned. Are you sure you would like to undo this?`, { warning: true });
  prompt.components.push(new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('unban_hardban_confirm').setLabel('Confirm').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId('unban_hardban_cancel').setLabel('Cancel').setStyle(ButtonStyle.Secondary),
  ));
  const sent = await message.reply(prompt);
  const collector = sent.createMessageComponentCollector({ componentType: ComponentType.Button, time: 30_000 });
  collector.on('collect', async (interaction) => {
    try {
      if (interaction.user.id !== message.author.id) {
        return await interaction.reply({ content: 'Only the command author can confirm this action.', ephemeral: true });
      }
      if (interaction.customId === 'unban_hardban_cancel') {
        collector.stop('answered');
        return await interaction.update(notice(message, 'Hardban removal cancelled.'));
      }
      if (interaction.customId !== 'unban_hardban_confirm') return;
      if (!canManageHardban(message.guild, interaction.user.id)) {
        collector.stop('answered');
        return await interaction.update(notice(message, 'Only the server owner or an antinuke administrator can remove a hardban.', { warning: true }));
      }
      collector.stop('answered');
      await interaction.deferUpdate();
      const removed = await removeHardban(message.guild, user.id, reason);
      await interaction.editReply(notice(message, removed
        ? `Removed the hardban for **${user.tag}**.`
        : `**${user.tag}** is no longer hardbanned.`, { success: removed, warning: !removed }));
    } catch (error) {
      console.error('Could not remove hardban through unban:', error);
      const payload = notice(message, 'Hardban could not be removed. The restriction remains in place; try again.', { warning: true });
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply(payload).catch((replyError) => console.error('Could not report hardban removal failure:', replyError));
      } else {
        await interaction.reply(payload).catch((replyError) => console.error('Could not report hardban removal failure:', replyError));
      }
    }
  });
  collector.on('end', async (_, reason) => {
    if (reason !== 'answered') {
      await sent.edit(notice(message, 'Hardban removal confirmation expired.'))
        .catch((error) => console.error('Could not expire hardban removal confirmation:', error));
    }
  });
}

async function confirmUnbanAll(message) {
  const guild = message.guild;
  const bans = await guild.bans.fetch();
  const hardbans = Object.keys(db.guild(guild.id).hardbans || {});
  const targets = new Set([...bans.keys(), ...hardbans]);
  const id = `unban-all:${randomUUID()}`;
  const prompt = notice(message,
    `Are you sure you would like to unban all **${targets.size}** banned or hardbanned users from this server?`,
    { warning: true });
  prompt.components.push(new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`${id}:approve`).setLabel('Approve').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`${id}:decline`).setLabel('Decline').setStyle(ButtonStyle.Danger),
  ));
  const sent = await message.reply(prompt);
  const collector = sent.createMessageComponentCollector({
    componentType: ComponentType.Button,
    time: 30_000,
    filter: (component) => component.customId.startsWith(`${id}:`),
  });
  let finished = false;
  collector.on('collect', async (component) => {
    try {
      if (component.user.id !== message.author.id) {
        return await component.reply({ content: 'Only the command author can confirm this action.', ephemeral: true });
      }
      if (finished) return;
      finished = true;
      if (component.customId === `${id}:decline`) {
        await component.update(notice(message, 'Unbanning all users was cancelled.'));
        collector.stop('finished');
        return;
      }
      if (component.user.id !== guild.ownerId) {
        await component.update(notice(message, 'Only the server owner can unban all users.', { warning: true }));
        collector.stop('finished');
        return;
      }

      await component.deferUpdate();
      const currentBans = await guild.bans.fetch();
      const currentHardbans = Object.keys(db.guild(guild.id).hardbans || {});
      const userIds = new Set([...currentBans.keys(), ...currentHardbans]);
      let unbanned = 0;
      let failed = 0;
      for (const userId of userIds) {
        try {
          if (Object.hasOwn(db.guild(guild.id).hardbans || {}, userId)) {
            await removeHardban(guild, userId, `Unban all by server owner ${message.author.tag}`);
          } else {
            await guild.members.unban(userId, `Unban all by server owner ${message.author.tag}`);
          }
          unbanned++;
        } catch (error) {
          failed++;
          console.error(`Could not unban ${userId} from guild ${guild.id}:`, error);
        }
      }
      const result = failed
        ? `Unbanned **${unbanned}** of **${userIds.size}** users. **${failed}** could not be unbanned; check the bot's permissions and logs.`
        : `Unbanned **${unbanned}** users.`;
      await component.editReply(notice(message, result, { success: failed === 0, warning: failed > 0 }));
      collector.stop('finished');
    } catch (error) {
      console.error('Could not complete unban-all confirmation:', error);
      if (!component.replied && !component.deferred) {
        await component.reply({
          content: 'The confirmation could not be completed. Check the bot logs.',
          ephemeral: true,
        }).catch((replyError) => console.error('Could not report unban-all failure:', replyError));
      } else {
        await component.editReply(notice(message, 'Unban all could not be completed. Check the bot logs.', { warning: true }))
          .catch((replyError) => console.error('Could not report unban-all failure:', replyError));
      }
      collector.stop('error');
    }
  });
  collector.on('end', (_collected, reason) => {
    if (reason === 'time') {
      sent.edit(notice(message, 'Confirmation expired. No users were unbanned.', { warning: true }))
        .catch((error) => console.error('Could not expire unban-all confirmation:', error));
    }
  });
}

module.exports = {
  name: 'unban',
  description: 'Unban a user by ID',
  usage: 'unban <user|all> [reason]',
  permissions: PermissionFlagsBits.BanMembers,
  async execute(message, args, client) {
    if (!args.length) return message.reply(commandHelp({
      title: 'Command: unban',
      description: 'Unban a user',
      permission: 'Ban Members',
      aliases: 'n/a',
      syntax: `${client.prefix}unban <user|all> [reason]`,
      example: `${client.prefix}unban 123456789012345678 Forgiven`,
      module: 'moderation',
    }));
    if (args[0].toLowerCase() === 'all') {
      if (message.author.id !== message.guild.ownerId) {
        return message.reply({ embeds: [embeds.error('Only the server owner can use `unban all`.')] });
      }
      return confirmUnbanAll(message);
    }
    const user = await resolveUser(message, args[0]);
    if (!user) return message.reply({ embeds: [embeds.error('Use `unban <id>`.')] });
    const cfg = db.guild(message.guild.id);
    if (Object.hasOwn(cfg.hardbans || {}, user.id)) {
      if (!canManageHardban(message.guild, message.author.id)) {
        return message.reply({ embeds: [embeds.error('Only the server owner or an antinuke administrator can remove a hardban.')] });
      }
      const reason = args.slice(1).join(' ') || `Hardban removed by ${message.author.tag}`;
      return confirmHardbanRemoval(message, user, reason);
    }
    try {
      await message.guild.members.unban(user.id, args.slice(1).join(' ') || 'No reason provided');
    } catch (error) {
      if (error.code === 10026) {
        return message.reply({
          embeds: [embeds.error(`❌ <@${message.author.id}>: Couldn't find a ban for: **${user.username.replace(/[*_~`\\]/g, '\\$&')}**`)],
          allowedMentions: { parse: [] },
        });
      }
      console.error('Unban failed:', error);
      return message.reply({ embeds: [embeds.error('I could not unban that user.')] });
    }
    return message.reply('👍');
  },
};