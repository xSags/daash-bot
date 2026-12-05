const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, ContainerBuilder,
  GuildVerificationLevel, MessageFlags, SectionBuilder, SeparatorBuilder,
  TextDisplayBuilder, ThumbnailBuilder, escapeMarkdown,
} = require('discord.js');

module.exports = {
  name: 'serverinfo',
  aliases: ['si'],
  description: 'Show server information',
  usage: 'serverinfo',
  async execute(message, args, client) {
    const guild = message.guild;
    let members;
    try {
      members = await guild.members.fetch();
    } catch (error) {
      console.error(`Could not fetch members for server info in ${guild.id}:`, error);
    }
    const bots = members?.filter((member) => member.user.bot).size;
    const humans = members ? members.size - bots : 'Unavailable';
    const boosters = members ? members.filter((member) => member.premiumSinceTimestamp).size : 'Unavailable';
    const channels = guild.channels.cache;
    const text = channels.filter((channel) => [ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)).size;
    const voice = channels.filter((channel) => [ChannelType.GuildVoice, ChannelType.GuildStageVoice].includes(channel.type)).size;
    const categories = channels.filter((channel) => channel.type === ChannelType.GuildCategory).size;
    const other = channels.size - text - voice - categories;
    const created = Math.floor(guild.createdTimestamp / 1000);
    const shard = (guild.shardId ?? 0) + 1;
    const shardCount = client.shard?.count || client.ws.shards.size;
    const icon = guild.iconURL({ size: 512 });
    const summary = `**Shard:** ${shard}/${shardCount}\n**Verification:** ${GuildVerificationLevel[guild.verificationLevel] || 'Unknown'}\n**Boosts:** ${guild.premiumSubscriptionCount ?? 0} (level ${guild.premiumTier ?? 0})`;
    const box = new ContainerBuilder()
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(
        `## ${escapeMarkdown(guild.name)}\n\nServer created <t:${created}:F> (<t:${created}:R>)\nOwner: <@${guild.ownerId}>`,
      ))
      .addSeparatorComponents(new SeparatorBuilder());
    if (icon) {
      box.addSectionComponents(new SectionBuilder()
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(summary))
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(icon)));
    } else {
      box.addTextDisplayComponents(new TextDisplayBuilder().setContent(summary));
    }
    box.addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `**Members (${guild.memberCount})**\n**Total:** ${guild.memberCount} · **Humans:** ${humans} · **Bots:** ${bots ?? 'Unavailable'}\n\n` +
      `**Channels (${channels.size})**\n**Text:** ${text} · **Voice:** ${voice} · **Category:** ${categories}${other ? ` · **Other:** ${other}` : ''}\n\n` +
      `**Counts**\n**Roles:** ${Math.max(0, guild.roles.cache.size - 1)}/250 · **Emojis:** ${guild.emojis.cache.size} · **Boosters:** ${boosters}`,
    ));
    box.addSeparatorComponents(new SeparatorBuilder());
    const assets = [
      ['Splash', guild.splashURL({ size: 4096 })],
      ['Banner', guild.bannerURL({ size: 4096 })],
      ['Icon', guild.iconURL({ size: 4096 })],
    ];
    box.addActionRowComponents(new ActionRowBuilder().addComponents(assets.map(([label, link]) => {
      const button = new ButtonBuilder().setLabel(label);
      return link
        ? button.setStyle(ButtonStyle.Link).setURL(link)
        : button.setStyle(ButtonStyle.Secondary).setCustomId(`serverinfo_${label.toLowerCase()}`).setDisabled(true);
    })));
    return message.reply({ flags: MessageFlags.IsComponentsV2, components: [box], allowedMentions: { parse: [] } });
  },
};
