const { ChannelType } = require('discord.js');
const db = require('../utils/db');

module.exports = {
  name: 'voiceStateUpdate',
  async execute(client, oldState, newState) {
    const cfg = db.global().vc[newState.guild.id];
    if (!cfg || cfg.resetting) return;

    if (newState.channelId === cfg.join && newState.member) {
      const member = newState.member;
      const channel = await newState.guild.channels.create({
        name: `${member.user.username}'s Channel`.slice(0, 100),
        type: ChannelType.GuildVoice,
        parent: cfg.category,
        permissionOverwrites: [
          {
            id: member.id,
            allow: ['Connect', 'ViewChannel', 'Speak', 'MoveMembers'],
          },
        ],
      }).catch(() => null);
      if (!channel) return;
      if (cfg.resetting) {
        await channel.delete('VoiceMaster reset').catch((error) => console.error('Could not remove a pending VoiceMaster channel:', error));
        return;
      }
      cfg.temp[channel.id] = member.id;
      db.save();
      await newState.setChannel(channel).catch(() => {});
    }

    const previous = oldState.channel;
    if (previous && cfg.temp[previous.id] && previous.members.size === 0) {
      delete cfg.temp[previous.id];
      db.save();
      await previous.delete().catch(() => {});
    }
  },
};
