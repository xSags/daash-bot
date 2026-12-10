# Bot commands

- `,language` or `/utilidades language` shows a bot-language selector with the available Node.js, Python, Java, Lavalink, Bastion, Music Bot and Stock Ticker options.
- Every bot command is registered as its own slash command, including its subcommands, so the commands are available directly from Discord's command picker and app profile. Prefix commands keep their existing `,` form. On startup, registration replaces the old slash routes globally and in each server.
- Group commands open a category selector when used without a subcommand; select an entry to see its syntax, permissions and examples.
- `,quote` while replying to a message, or `,quote <message ID>`, creates a PNG with the author's avatar, display name and username in the current channel. Long quotes are truncated after 36 lines. The user and bot need access to the channel and message history; the bot also needs Attach Files.
- `,afk [reason]` sets an AFK status per server. Mentions and replies show the reason and elapsed time; the next message clears the status.
- `,roles` lists roles and is available to members by default.
- `,cs` clears the deleted-message snipe history in the current channel and reacts to the command message with ✅. `/moderacion cs` provides an interaction confirmation. It requires Manage Messages and the bot needs Add Reactions for the prefix command.
- `,snipe` browses deleted messages in the current channel and requires Manage Messages.
- `,uid [user ID|mention]` or `,user [user ID|mention]` shows a member's available public Discord badges inline with their name, plus membership, roles and current/next server boost milestones (1, 2, 3, 6, 9, 12, 15, 18 and 24 months) with detailed elapsed/remaining time and exact milestone dates. Badges and Guild Tag are omitted for people outside the server. It includes the user's visible Guild Tag, banner, avatar decorations and links; it does not send the current server banner. Nitro tenure for other users is not exposed by Discord's public API.
- `,antiping on|off|status` independently protects against `@everyone` and `@here`; ordinary member replies and mentions are ignored. The server owner can choose `,antiping action nickname|kick|timeout`, set `,antiping duration <minutes>` (1–40320), and customize the nickname with `,antiping nickname <text>`. The bot needs Manage Messages and the permission required for the selected punishment.
- `,antilink on|off|status` independently enables or disables deletion of messages containing URLs. The server owner can use `,sx <member>`, `,sx remove <member>`, `,sx list`, and `,sx clear` to manage exemptions shared by both antiping and antilink. Clearing requires confirmation.
- `,autotag channel #welcome|off|status` configures a visible mention of each new member in one selected text channel. The server owner can also run `,autotag all` to confirm and mention every human member individually in the configured channel, with a one-second pause between messages; an optional channel can be supplied with `/utilidades autotag`.
- `,drag <members> <voice channel>` or `,d` moves one or more voice-connected members to a voice channel. It accepts member mentions, IDs, or exact names, and requires Move Members permission for the command user and the bot. `/moderacion drag` accepts comma-separated member identifiers and a voice channel.
- `,welcome add #channel {embed}$v{message: hi, {user.mention}}$v{description: **Welcome to {server}**}$v{thumbnail: {user.avatar}}$v{color: #2b2d31}$v{button: && Own && && enabled}$v{button: && events && && enabled}$v{button: && && && enabled}` configures the pictured welcome style. Select the destination channel as a Discord channel mention, or omit it to use the current channel. The server name and joining member's avatar are filled automatically.
- Button fields are `link or #channel && label && emoji && enabled/disabled`. Both `{button: #channel && label && && enabled}` and `{button(#channel)&& label && && enabled}` are accepted. Incomplete buttons are omitted and reported; add them later with `,welcome button add #welcome Own #target` or an HTTP(S) URL. Use real Discord channel mentions in place of `#welcome` and `#target`. `/utilidades welcome button-add` also accepts an optional welcome channel. Use `,welcome test #channel` to preview without waiting for a member to join.
- `,welcome view [#channel]` previews saved welcomes in the current channel using your avatar and mention, without changing their configuration. If the channel is omitted, it selects the current welcome channel when configured; otherwise it previews all configured channels and labels each one.
- Welcome templates render a compact Discord embed with the avatar as a thumbnail and link buttons beneath it. Use line breaks and Discord Markdown in the description to customize its layout and links. The bot needs the Embed Links permission in the destination channel.
- `,ticket setup` requires Manage Channels and creates the `tickets` category and its panel. All three panel buttons open a private ticket visible to its creator and administrators. The creator or an administrator can close it; administrators retain access because Discord administrator permissions bypass channel restrictions. The bot needs Manage Channels.
- `,ig` shows command help; `,ig <username>` displays the profile name, posts, following, followers and profile image from Instagram's public page when available. Instagram may abbreviate counts (such as `89K`), restrict access or change the page format; the command reports lookup failures rather than inventing data. A placeholder is used when no valid image URL is available, and privacy is not inferred. When configured, Meta's Business Discovery API supplements eligible professional profiles with exact follower and post counts and a profile image.
- `,tt` shows TikTok help; `,tt <username>` displays a TikTok profile card with its avatar, likes, followers and following when TikTok provides the public profile data. Use `,tt add #channel <username>` to follow new posts, `,tt live <username> on|off` for live alerts, and `,tt message set <username> <text>` to customize announcements. Feed checks run every two minutes; lookup failures are logged and retried.
- `,ban recent` shows the five latest bans from the server audit log. `,ban purge [duration]` configures how much recent message history a ban deletes by default (0–604800 seconds; examples: `30m`, `1d`, `7d`, or `off`). Viewing recent bans requires View Audit Log for both the member and bot.
- `,unban all` asks the server owner to confirm before removing all active bans and persistent hardbans. Edited prefix commands are detected and executed automatically.
- `,fm` shows the connected Last.fm account's current or most recently played track. If no account is linked, the bot sends an authorization button by DM. Use `,fm login` to reconnect or `,fm logout` to disconnect; `/utilidades lastfm nowplaying`, `/utilidades lastfm login` and `/utilidades lastfm logout` are also available.

For optional Instagram Business Discovery, add `INSTAGRAM_ACCESS_TOKEN` and `INSTAGRAM_BUSINESS_ACCOUNT_ID` to the private `.env` file. Use a valid Facebook user access token and an Instagram professional account ID with the permissions required by Meta, including `instagram_basic`, `instagram_manage_insights`, and `pages_read_engagement`; additional permissions may be required. Do not share or commit the token.

For Last.fm authorization, add `LASTFM_API_KEY` and `LASTFM_API_SECRET` from your Last.fm API account to the private `.env` file. Do not share or commit these credentials. The bot keeps temporary authorization tokens and linked usernames in its persistent bot data; it does not store Last.fm session keys.

Copy `.env.example` to `.env` and set `DISCORD_TOKEN` (or the supported legacy `TOKEN`) before starting the bot. Run it with `docker compose up -d --build`; use `docker compose logs -f bot` to view its logs and `docker compose down` to stop it. The `bot-data` volume stores persistent server data.

## Sparked Host

El bot funciona como un servidor de **Node.js 22** y no necesita exponer un puerto web.

1. Sube el repositorio completo al servidor, excluyendo `node_modules` y `.env`.
2. En la configuración del servidor selecciona la imagen/egg de Node.js 22.
3. Usa `npm ci --omit=dev` como comando de instalación.
4. Usa `npm start` como comando de inicio.
5. En **Startup > Variables** configura como mínimo:
   - `DISCORD_TOKEN`: token privado del bot de Discord.
   - `PREFIX`: `,` (opcional si quieres conservar el prefijo predeterminado).
   - `OWNER_ID`: tu ID de usuario de Discord.
   - `DATA_FILE`: `./data/data.json` para conservar la configuración del bot.
6. Añade `DISABLE_LASTFM=true` si no vas a configurar `LASTFM_API_KEY` y `LASTFM_API_SECRET`.
7. Guarda los cambios, instala las dependencias e inicia el servidor. En consola debe aparecer `Connected as ...`.

No guardes el token dentro del repositorio ni en archivos `.env` subidos al host; usa las variables del panel. En el portal de Discord, habilita para el bot los intents **Server Members Intent** y **Message Content Intent**. Si instalas o actualizas el repositorio conservando los archivos del servidor, mantén el directorio `data`, ya que contiene la configuración persistente.
