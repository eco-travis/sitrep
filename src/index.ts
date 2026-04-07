import 'dotenv/config';
import { App } from '@slack/bolt';
import * as cron from 'node-cron';
import { Finding } from './types';
import { scrapeChannels } from './scraper';
import { analyzeMessages } from './analyzer';
import { buildDigestBlocks } from './digest';
import { createJiraTicket } from './jira';

// In-memory finding store — replace with Redis for persistence across restarts
const findingStore = new Map<string, Finding>();

const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  signingSecret: process.env.SLACK_SIGNING_SECRET,
  appToken: process.env.SLACK_APP_TOKEN,
  socketMode: true,
  port: parseInt(process.env.PORT || '3000', 10),
});

function getMonitoredChannels(): string[] {
  const raw = process.env.MONITORED_CHANNEL_IDS || '';
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

async function runDigest(): Promise<void> {
  const channelIds = getMonitoredChannels();
  const digestChannel = process.env.DIGEST_CHANNEL_ID;
  const lookbackHours = parseInt(process.env.LOOKBACK_HOURS || '24', 10);

  if (channelIds.length === 0) {
    console.warn('[digest] No MONITORED_CHANNEL_IDS configured, skipping');
    return;
  }

  if (!digestChannel) {
    console.warn('[digest] No DIGEST_CHANNEL_ID configured, skipping');
    return;
  }

  console.log(
    `[digest] Starting digest run: ${channelIds.length} channels, ${lookbackHours}h lookback`
  );

  try {
    const messages = await scrapeChannels(app.client, channelIds, lookbackHours);
    console.log(`[digest] Scraped ${messages.length} top-level messages`);

    const result = await analyzeMessages(messages, channelIds);
    console.log(`[digest] Analysis complete: ${result.findings.length} findings`);

    const blocks = buildDigestBlocks(result, findingStore);

    await app.client.chat.postMessage({
      channel: digestChannel,
      text: `Engineering Intelligence Digest: ${result.findings.length} findings from ${result.channels_scanned.length} channels`,
      blocks,
    });

    console.log(`[digest] Digest posted to #${digestChannel}`);
  } catch (e) {
    console.error('[digest] Digest run failed:', e);
  }
}

// Action handler: create Jira ticket from finding button
app.action('create_jira_ticket', async ({ ack, body, action, client }) => {
  await ack();

  const actionBody = action as any;
  const findingId = actionBody.value;
  const userId = (body as any).user?.id;
  const messageTs = (body as any).message?.ts;
  const channelId = (body as any).channel?.id;

  if (!channelId) return;

  const finding = findingStore.get(findingId);
  if (!finding) {
    await client.chat.postEphemeral({
      channel: channelId,
      user: userId,
      text: 'This finding is no longer available (ticket may have already been created).',
    });
    return;
  }

  await client.chat.postEphemeral({
    channel: channelId,
    user: userId,
    text: ':hourglass_flowing_sand: Creating Jira ticket...',
  });

  try {
    const { key, url } = await createJiraTicket(finding);

    // Remove from store to prevent duplicate tickets
    findingStore.delete(findingId);

    // Post confirmation as a thread reply
    await client.chat.postMessage({
      channel: channelId,
      thread_ts: messageTs,
      text: `:white_check_mark: Jira ticket created: <${url}|${key}> — _${finding.jira_summary}_`,
    });

    console.log(`[jira] Created ticket ${key} for finding "${finding.title}"`);
  } catch (e: any) {
    console.error('[jira] Ticket creation failed:', e);
    await client.chat.postEphemeral({
      channel: channelId,
      user: userId,
      text: `:x: Failed to create Jira ticket: ${e.message || 'Unknown error'}`,
    });
  }
});

// Slash command: /eng-intel
app.command('/eng-intel', async ({ ack, command, respond }) => {
  await ack();

  if (command.text.trim() === 'run') {
    await respond('Running engineering intelligence digest now...');
    // Run async — don't block the slash command response
    runDigest().catch((e) => console.error('[command] Manual digest run failed:', e));
  } else {
    await respond(
      '*Engineering Intelligence Bot*\n' +
        'Usage:\n' +
        '  `/eng-intel run` — Trigger a digest immediately\n'
    );
  }
});

// Start the app
(async () => {
  await app.start();

  const channels = getMonitoredChannels();
  const schedule = process.env.CRON_SCHEDULE || '0 17 * * 1-5';

  console.log(`[bot] Engineering Intelligence Bot started`);
  console.log(`[bot] Monitoring ${channels.length} channels: ${channels.join(', ')}`);
  console.log(`[bot] Digest channel: ${process.env.DIGEST_CHANNEL_ID}`);
  console.log(`[bot] Cron schedule: ${schedule}`);

  // Schedule the digest
  cron.schedule(schedule, () => {
    console.log(`[cron] Triggered digest at ${new Date().toISOString()}`);
    runDigest().catch((e) => console.error('[cron] Scheduled digest failed:', e));
  }, { timezone: 'America/Los_Angeles' });
})();
