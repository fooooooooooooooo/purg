import {
  Client,
  Events,
  GatewayIntentBits,
  Message,
  MessageFlags,
  PermissionFlagsBits,
  REST,
  Routes,
  SlashCommandBuilder,
} from 'discord.js';

import 'dotenv/config';

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

client.on(Events.ClientReady, (readyClient) => {
  console.log(`ready as ${readyClient.user.tag}`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === 'purge') {
    const userId = interaction.options.getString('user', true);
    const limit = interaction.options.getInteger('limit');
    const dryRun = interaction.options.getBoolean('dry-run') ?? false;

    const channel = interaction.channel;
    if (!channel || !('messages' in channel)) {
      await interaction.reply({ flags: MessageFlags.Ephemeral, content: 'can only be used in text channels' });
      return;
    }

    // load all messages in channel until the start and collect message ids if the author matches
    const matching: Message[] = [];
    let lastId: string | undefined;

    while (true) {
      const messages = await channel.messages.fetch({ limit: 100, before: lastId });
      if (messages.size === 0) break;

      for (const message of messages.values()) {
        if (limit != null && matching.length >= limit) break;
        if (message.author.id === userId) matching.push(message);
      }

      lastId = messages.last()?.id;
    }

    if (dryRun) {
      await interaction.reply({
        flags: MessageFlags.Ephemeral,
        content: `found ${matching.length} messages from user <@${userId}>`,
      });

      return;
    }

    if (limit != null && matching.length > limit) {
      console.warn(`truncating messages to ${limit} (actual ${matching.length})`);
      matching.splice(limit);
    }

    if (matching.length === 0) {
      await interaction.reply({ flags: MessageFlags.Ephemeral, content: 'no messages found' });
      return;
    }

    interaction.reply({ flags: MessageFlags.Ephemeral, content: `deleting ${matching.length} messages` });

    let deleted = 0;
    let failed = 0;

    for (const message of matching) {
      try {
        await message.delete();
        deleted++;
      } catch (err) {
        console.error(`failed to delete message ${message.id}:`, err);
        failed++;
      }
    }

    await interaction.followUp({
      flags: MessageFlags.Ephemeral,
      content: `deleted ${deleted} messages, failed to delete ${failed}`,
    });
  }
});

function env(key: string): string {
  const value = process.env[key];
  if (value == null) throw new Error(`${key} not set`);
  return value;
}

async function run() {
  const token = env('TOKEN');
  const clientId = env('CLIENT_ID');
  const guildId = env('GUILD_ID');

  // register slash commands :porosad:
  const rest = new REST().setToken(token);

  const data = await rest.put(Routes.applicationGuildCommands(clientId, guildId), {
    body: [
      new SlashCommandBuilder()
        .setName('purge')
        .setDescription('delete all messages from user')
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .addStringOption((option) => option.setName('user').setDescription('user id').setRequired(true))
        .addIntegerOption((option) => option.setName('limit').setDescription('maximum number of messages to delete'))
        .addBooleanOption((option) => option.setName('dry-run').setDescription('dont delete messages, just count'))
        .toJSON(),
    ],
  });

  if (!Array.isArray(data)) throw new Error('expected array response for PUT applicationGuildCommands');

  console.info(`registered ${data.length} commands:`);

  for (const command of data) {
    console.info(command);
  }

  await client.login(token);

  console.log('logged in');
}

run().catch((err) => {
  console.error('error:', err);
  process.exit(1);
});
