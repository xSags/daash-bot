const { DisTube, Events, ExtractorPlugin, Playlist, Song } = require('distube');
const { SpotifyPlugin } = require('@distube/spotify');
const { spawn } = require('child_process');
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const ffmpegPath = require('ffmpeg-static');
const path = require('path');
const fs = require('fs');
const embeds = require('./embeds');

const skipVotes = new Map();
const activeMusicMessages = new Map();

const SPOTIFY_ICON =
  'https://raw.githubusercontent.com/xSags/daash-bot/ccb295b/src/assets/spotify.png';

const YT_DLP_PATH = path.join(
  path.dirname(require.resolve('@distube/yt-dlp')),
  '..',
  'bin',
  process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp'
);

// Optional YouTube cookies (Netscape format) to bypass the bot check
const COOKIES_PATH = process.env.YT_COOKIES ||
  path.join(process.cwd(), 'cookies.txt');

function ytDlpInfo(url, extraArgs = []) {
  const cookieArgs = fs.existsSync(COOKIES_PATH)
    ? ['--cookies', COOKIES_PATH]
    : [];

  return new Promise((resolve, reject) => {
    const child = spawn(YT_DLP_PATH, [
      url,
      ...cookieArgs,
      '--dump-single-json',
      '--no-warnings',
      '--prefer-free-formats',
      '--skip-download',
      '--simulate',
      '--ignore-config',
      ...extraArgs
    ], { windowsHide: true });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', chunk => stdout += chunk);
    child.stderr.on('data', chunk => stderr += chunk);
    child.on('error', reject);

    child.on('close', code => {
      if (code !== 0) {
        reject(new Error(stderr.trim() || `yt-dlp exited with code ${code}`));
        return;
      }

      try {
        const info = JSON.parse(stdout);

        // yt-dlp exits 0 on failed searches; surface the real reason
        if (Array.isArray(info.entries) && !info.entries.some(Boolean)) {
          reject(new Error(stderr.trim() || 'yt-dlp returned no results'));
          return;
        }

        resolve(info);
      } catch (error) {
        reject(new Error(`Could not parse yt-dlp output: ${error.message}`));
      }
    });
  });
}

function ytDlpSong(plugin, info, options) {
  return new Song({
    plugin,
    source: info.extractor || 'youtube',
    playFromSource: true,
    id: String(info.id || ''),
    name: info.title || info.fulltitle || 'Unknown track',
    url: info.webpage_url || info.original_url,
    isLive: Boolean(info.is_live),
    thumbnail: info.thumbnail || info.thumbnails?.[0]?.url,
    duration: info.is_live ? 0 : Number(info.duration || 0),
    uploader: {
      name: info.uploader || info.channel || 'Unknown artist',
      url: info.uploader_url || info.channel_url
    }
  }, options);
}

class ReliableYtDlpPlugin extends ExtractorPlugin {
  // Only claim URLs; plain text goes through searchSong()
  validate(url) {
    return /^https?:\/\//i.test(url);
  }

  async resolve(url, options) {
    const info = await ytDlpInfo(url);

    if (Array.isArray(info.entries)) {
      const songs = info.entries
        .filter(Boolean)
        .map(entry => ytDlpSong(this, entry, options));

      if (!songs.length) return null;

      return new Playlist({
        source: info.extractor || 'youtube',
        songs,
        id: String(info.id || ''),
        name: info.title || 'Search results',
        url: info.webpage_url || url,
        thumbnail: info.thumbnails?.[0]?.url
      }, options);
    }

    return ytDlpSong(this, info, options);
  }

  async searchSong(query, options) {
    const searches = /^https?:\/\//i.test(query)
      ? [query]
      : [`ytsearch1:${query}`, `scsearch1:${query}`];

    let lastError;

    for (const search of searches) {
      try {
        const result = await this.resolve(search, options);
        const song = result?.songs?.[0] || result;
        if (song) return song;
      } catch (error) {
        // DisTube swallows search errors and reports NO_RESULT
        console.error('[Daash Music] Search failed:', error.message);
        lastError = error;
      }
    }

    if (lastError) throw lastError;
    return null;
  }

  async getStreamURL(song) {
    if (!song.url) {
      throw new Error('Cannot get a stream URL for an invalid song.');
    }

    const info = await ytDlpInfo(song.url, [
      '--format',
      'ba/ba*'
    ]);

    if (!info.url) {
      throw new Error('yt-dlp did not return a playable audio stream.');
    }

    return info.url;
  }
}

function trim(value, length = 256) {
  const text = String(value || '');
  return text.length > length
    ? `${text.slice(0, length - 3)}...`
    : text;
}

function linkText(song) {
  const title = trim(song?.name || 'Unknown track', 200)
    .replaceAll('[', '\\[')
    .replaceAll(']', '\\]');

  return song?.url && /^https?:\/\//i.test(song.url)
    ? `[${title}](${song.url})`
    : title;
}

function ordinal(number) {
  const mod100 = number % 100;

  const suffix = mod100 >= 11 && mod100 <= 13
    ? 'th'
    : ({ 1: 'st', 2: 'nd', 3: 'rd' }[number % 10] || 'th');

  return `${number}${suffix}`;
}

function musicControls() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('music_previous')
      .setEmoji('⏮️')
      .setStyle(ButtonStyle.Secondary),

    new ButtonBuilder()
      .setCustomId('music_pause')
      .setEmoji('⏸️')
      .setStyle(ButtonStyle.Secondary),

    new ButtonBuilder()
      .setCustomId('music_play')
      .setEmoji('▶️')
      .setStyle(ButtonStyle.Secondary),

    new ButtonBuilder()
      .setCustomId('music_skip')
      .setEmoji('⏭️')
      .setStyle(ButtonStyle.Secondary),

    new ButtonBuilder()
      .setCustomId('music_repeat')
      .setEmoji('🔁')
      .setStyle(ButtonStyle.Secondary)
  );
}

function playingEmbed(queue, song) {
  const artist = trim(song?.uploader?.name || 'Unknown artist', 200);
  const queueSize = Math.max(1, queue.songs.length);

  return embeds.custom()
    .setAuthor({
      name: 'Spotify',
      iconURL: SPOTIFY_ICON
    })
    .setDescription(
      `🟢 Now playing **${linkText(song)}** by **${artist}**\n\n` +
      `Queued by ${song.user ? `<@${song.user.id}>` : 'an unknown user'} • ` +
      `${song.formattedDuration || 'Live'} remaining • ` +
      `${queueSize} track${queueSize === 1 ? '' : 's'}`
    );
}

async function sendMusicEmbed(queue, payload) {
  if (!queue.textChannel) return;

  try {
    const result = payload.data?.description !== undefined
      ? { embeds: [payload] }
      : payload;

    const isPlayer = result.components?.length > 0;

    const message = await queue.textChannel.send({
      allowedMentions: { parse: ['users'] },
      ...result
    });

    if (isPlayer) {
      activeMusicMessages.set(queue.id, message);
    }
  } catch (error) {
    console.error(
      `Could not send music update in guild ${queue.id}:`,
      error
    );
  }
}

async function disableMusicControls(queue) {
  const message = activeMusicMessages.get(queue.id);
  activeMusicMessages.delete(queue.id);

  if (!message) return;

  try {
    await message.edit({
      components: message.components.map(row =>
        ActionRowBuilder.from(row).setComponents(
          row.components.map(component =>
            ButtonBuilder.from(component).setDisabled(true)
          )
        )
      )
    });
  } catch (error) {
    console.error(
      `Could not disable music controls in guild ${queue.id}:`,
      error
    );
  }
}

function setupMusic(client) {
  if (client.distube) return client.distube;

  const distube = new DisTube(client, {
    emitNewSongOnly: true,
    emitAddSongWhenCreatingQueue: true,
    emitAddListWhenCreatingQueue: true,

    plugins: [
      new SpotifyPlugin(),
      new ReliableYtDlpPlugin()
    ],

    ffmpeg: {
      path: ffmpegPath
    }
  });

  if (process.env.MUSIC_DEBUG?.toLowerCase() === 'true') {
    distube.on(Events.FFMPEG_DEBUG, message => {
      console.error('[Music FFmpeg]', message);
    });
  }

  distube.on(Events.PLAY_SONG, async (queue, song) => {
    await disableMusicControls(queue);

    await sendMusicEmbed(queue, {
      embeds: [playingEmbed(queue, song)],
      components: [musicControls()]
    });
  });

  distube.on(Events.ADD_SONG, (queue, song) => {
    const position = Math.max(1, queue.songs.indexOf(song) + 1);

    sendMusicEmbed(
      queue,
      embeds.custom().setDescription(
        `${song.user ? `<@${song.user.id}>` : 'Someone'}: ` +
        `Added **${linkText(song)}** to **${ordinal(position)}** in the queue`
      )
    );
  });

  distube.on(Events.ADD_LIST, (queue, playlist) => {
    const requester = playlist.member?.user?.id;

    sendMusicEmbed(
      queue,
      embeds.custom().setDescription(
        `${requester ? `<@${requester}>` : 'Someone'}: ` +
        `Added **${playlist.songs.length} tracks** from ` +
        `**${trim(playlist.name || 'playlist', 200)}**`
      )
    );
  });

  distube.on(Events.FINISH, async queue => {
    await disableMusicControls(queue);

    sendMusicEmbed(
      queue,
      embeds.info('The queue has finished.')
        .setTitle('Queue finished')
    );
  });

  distube.on(Events.ERROR, (error, queue, song) => {
    console.error(
      `[Daash Music] Error in guild ${queue?.id || 'unknown'}`,
      song ? `Song: ${song.name}` : '',
      error?.cause || error
    );

    if (queue) {
      sendMusicEmbed(
        queue,
        embeds.error(
          'I could not play this track. Check the host console for details.'
        )
      );
    }
  });

  client.distube = distube;
  return distube;
}

function memberQueue(message, client) {
  const voiceChannel = message.member?.voice?.channel;

  if (!voiceChannel) {
    return {
      embed: embeds.error(
        'Join a voice channel before using this music command.'
      )
    };
  }

  const queue = client.distube.getQueue(message.guild.id);

  if (!queue) {
    return {
      embed: embeds.warn(
        'Nothing is currently playing in this server.'
      )
    };
  }

  if (queue.voiceChannel?.id !== voiceChannel.id) {
    return {
      embed: embeds.error(
        'Join my voice channel to control the music.'
      )
    };
  }

  return { queue, voiceChannel };
}

async function skipSong(message, client) {
  const context = memberQueue(message, client);

  if (context.embed) {
    return message.reply({
      embeds: [context.embed]
    });
  }

  const { queue, voiceChannel } = context;
  const author = message.author || message.user;

  const reply = payload => message.deferred
    ? message.editReply(payload)
    : message.reply(payload);

  const song = queue.songs[0];
  const listeners = voiceChannel.members.filter(
    member => !member.user.bot
  ).size;

  const requester = song.user?.id;

  if (listeners <= 1 || requester === author.id) {
    try {
      const next = await queue.skip();

      return reply({
        embeds: [
          embeds.success(
            `Skipped to **${next.name || 'the next track'}**.`
          )
        ]
      });
    } catch (error) {
      console.error(
        `Could not skip music in guild ${message.guild.id}:`,
        error
      );

      return reply({
        embeds: [
          embeds.error('There is no next track to skip to.')
        ]
      });
    }
  }

  const key =
    `${message.guild.id}:${song.id || song.url}:${message.channel.id}`;

  let vote = skipVotes.get(key);

  if (!vote || vote.listeners !== listeners) {
    vote = {
      users: new Set(),
      listeners
    };
  }

  vote.users.add(author.id);
  skipVotes.set(key, vote);

  setTimeout(
    () => skipVotes.delete(key),
    5 * 60_000
  ).unref();

  await reply({
    embeds: [
      embeds.custom().setDescription(
        `<@${author.id}> has voted to **skip** the track. ` +
        `(**${vote.users.size}/${listeners}**)`
      )
    ],
    allowedMentions: {
      parse: ['users']
    }
  });

  if (vote.users.size >= Math.ceil(listeners / 2)) {
    skipVotes.delete(key);

    try {
      await queue.skip();
    } catch (error) {
      console.error(
        `Could not skip voted track in guild ${message.guild.id}:`,
        error
      );
    }
  }
}

async function handleMusicInteraction(client, interaction) {
  if (
    !interaction.isButton() ||
    !interaction.customId.startsWith('music_')
  ) {
    return false;
  }

  const context = memberQueue(interaction, client);

  if (context.embed) {
    await interaction.reply({
      embeds: [context.embed],
      ephemeral: true
    });

    return true;
  }

  const { queue } = context;

  try {
    if (interaction.customId === 'music_skip') {
      await interaction.deferReply({
        ephemeral: true
      });

      await skipSong(interaction, client);

    } else if (interaction.customId === 'music_pause') {
      if (!queue.paused) {
        await queue.pause();
      }

      await interaction.reply({
        embeds: [embeds.success('Music paused.')],
        ephemeral: true
      });

    } else if (interaction.customId === 'music_play') {
      if (queue.paused) {
        await queue.resume();
      }

      await interaction.reply({
        embeds: [embeds.success('Music resumed.')],
        ephemeral: true
      });

    } else if (interaction.customId === 'music_previous') {
      await queue.previous();

      await interaction.reply({
        embeds: [
          embeds.success('Playing the previous track.')
        ],
        ephemeral: true
      });

    } else if (interaction.customId === 'music_repeat') {
      const enabled = queue.repeatMode === 0;

      queue.setRepeatMode(enabled ? 1 : 0);

      await interaction.reply({
        embeds: [
          embeds.success(
            `Repeat is now ${enabled ? 'enabled' : 'disabled'}.`
          )
        ],
        ephemeral: true
      });
    }

  } catch (error) {
    console.error(
      `Music control failed in guild ${interaction.guildId}:`,
      error
    );

    const payload = {
      embeds: [
        embeds.error('That music control could not be applied.')
      ],
      ephemeral: true
    };

    if (interaction.deferred || interaction.replied) {
      await interaction.editReply(payload).catch(() => {});
    } else {
      await interaction.reply(payload);
    }
  }

  return true;
}

module.exports = {
  handleMusicInteraction,
  memberQueue,
  musicControls,
  setupMusic,
  skipSong,
  trim
};
