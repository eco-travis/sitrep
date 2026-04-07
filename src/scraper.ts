import { WebClient } from '@slack/web-api';
import { SlackMessage } from './types';

const MAX_THREAD_REPLIES = 50;
const THREAD_HEAD = 5;
const THREAD_TAIL = 45;

export async function scrapeChannels(
  client: WebClient,
  channelIds: string[],
  lookbackHours: number
): Promise<SlackMessage[]> {
  const oldest = String(Date.now() / 1000 - lookbackHours * 3600);
  const allMessages: SlackMessage[] = [];

  for (const channelId of channelIds) {
    try {
      // Auto-join the channel (requires channels:join scope)
      try {
        await client.conversations.join({ channel: channelId });
      } catch (e: any) {
        // Already in channel, or private channel (can't auto-join) — continue either way
        if (e?.data?.error !== 'already_in_channel') {
          console.warn(`[scraper] Could not auto-join channel ${channelId}: ${e?.data?.error || e.message}`);
        }
      }

      // Get channel name
      let channelName = channelId;
      try {
        const info = await client.conversations.info({ channel: channelId });
        channelName = (info.channel as any)?.name || channelId;
      } catch (e) {
        console.warn(`[scraper] Could not fetch info for channel ${channelId}, using ID as name`);
      }

      // Paginate history
      const topLevelMessages: SlackMessage[] = [];
      let cursor: string | undefined;

      do {
        const result = await client.conversations.history({
          channel: channelId,
          oldest,
          limit: 200,
          cursor,
        });

        for (const msg of result.messages || []) {
          // Filter: must have text, no subtype, no bot
          if (!msg.text || msg.subtype || msg.bot_id) continue;

          const slackMsg: SlackMessage = {
            ts: msg.ts!,
            text: msg.text,
            user: msg.user,
            channel_name: channelName,
            channel_id: channelId,
            is_thread_parent: (msg.reply_count ?? 0) > 0,
            reply_count: msg.reply_count,
          };

          topLevelMessages.push(slackMsg);
        }

        cursor = result.response_metadata?.next_cursor || undefined;
      } while (cursor);

      // Hydrate threads
      let threadCount = 0;
      for (const msg of topLevelMessages) {
        if (!msg.is_thread_parent) continue;

        try {
          const repliesResult = await client.conversations.replies({
            channel: channelId,
            ts: msg.ts,
            limit: 200,
          });

          const rawReplies = (repliesResult.messages || []).slice(1); // skip parent

          // Filter replies: must have text, not bot, within lookback window
          const filteredReplies: SlackMessage[] = rawReplies
            .filter((r) => r.text && !r.bot_id && r.ts! >= oldest)
            .map((r) => ({
              ts: r.ts!,
              text: r.text!,
              user: r.user,
              channel_name: channelName,
              channel_id: channelId,
              thread_ts: msg.ts,
            }));

          if (filteredReplies.length === 0) {
            // No recent replies — treat as standalone
            msg.is_thread_parent = false;
            continue;
          }

          // Cap at MAX_THREAD_REPLIES: first THREAD_HEAD + last THREAD_TAIL
          if (filteredReplies.length > MAX_THREAD_REPLIES) {
            msg.replies = [
              ...filteredReplies.slice(0, THREAD_HEAD),
              ...filteredReplies.slice(-THREAD_TAIL),
            ];
          } else {
            msg.replies = filteredReplies;
          }

          threadCount++;
        } catch (e) {
          console.error(`[scraper] Failed to fetch thread ${msg.ts} in #${channelName}:`, e);
          msg.is_thread_parent = false;
        }
      }

      const totalReplies = topLevelMessages.reduce(
        (sum, m) => sum + (m.replies?.length || 0),
        0
      );
      console.log(
        `[scraper] #${channelName}: ${topLevelMessages.length} top-level, ` +
          `${threadCount} threads hydrated, ${totalReplies} replies, ` +
          `${topLevelMessages.length + totalReplies} total messages`
      );

      allMessages.push(...topLevelMessages);
    } catch (e) {
      console.error(`[scraper] Failed to scrape channel ${channelId}:`, e);
    }
  }

  return allMessages;
}

export function formatMessagesForAnalysis(messages: SlackMessage[]): string {
  // Group by channel
  const byChannel = new Map<string, SlackMessage[]>();
  for (const msg of messages) {
    const group = byChannel.get(msg.channel_name) || [];
    group.push(msg);
    byChannel.set(msg.channel_name, group);
  }

  const parts: string[] = [];

  for (const [channelName, msgs] of byChannel) {
    const totalCount = msgs.reduce((sum, m) => sum + 1 + (m.replies?.length || 0), 0);
    parts.push(`=== #${channelName} (${totalCount} messages) ===`);

    for (const msg of msgs) {
      const parentTs = new Date(parseFloat(msg.ts) * 1000);
      const parentText = truncate(msg.text, 400);
      parts.push(`[${parentTs.toISOString()}] ${parentText}`);

      if (msg.replies && msg.replies.length > 0) {
        for (const reply of msg.replies) {
          const replyTs = new Date(parseFloat(reply.ts) * 1000);
          const replyText = truncate(reply.text, 300);
          const timeStr = isSameDay(parentTs, replyTs)
            ? formatTime(replyTs)
            : replyTs.toISOString();
          parts.push(`  \u21b3 [${timeStr}] ${replyText}`);
        }
        parts.push(''); // blank line after threaded messages
      }
    }

    parts.push('');
  }

  return parts.join('\n').trim();
}

function truncate(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return text.slice(0, maxLen - 3) + '...';
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function formatTime(d: Date): string {
  return d.toISOString().slice(11, 16); // HH:MM
}
