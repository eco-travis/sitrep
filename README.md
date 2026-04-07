# Engineering Intelligence Bot

A Slack bot that scrapes configured channels daily, uses Claude to extract actionable engineering findings, posts a structured digest to a Slack channel, and supports one-click Jira ticket creation via interactive buttons.

## Finding Categories

| Category | What it catches |
|---|---|
| Customer Pain Point | Customers or mission operators reporting friction, failures, workarounds, or unmet needs |
| Ops Pain Point | Internal field ops or support struggling with tooling, process gaps, or recurring issues |
| Product/Eng Misalignment | Signals where product direction and engineering priorities are unclear or conflicting |
| Engineering Opportunity | Patterns suggesting technical debt paydown, reliability improvements, or tooling gaps |

## Slack App Setup

Create a new Slack app at [api.slack.com/apps](https://api.slack.com/apps):

### Bot Token Scopes
- `channels:history`
- `groups:history`
- `chat:write`
- `chat:write.public`
- `commands`
- `users:read`

### Features to Enable
1. **Socket Mode** — generates `SLACK_APP_TOKEN` (xapp-...)
2. **Interactivity** — required for Jira ticket button clicks
3. **Slash Commands** — add `/eng-intel`

### Bot Channel Access
Invite the bot to:
- Every channel listed in `MONITORED_CHANNEL_IDS`
- The `DIGEST_CHANNEL_ID` channel

## Setup

1. Copy `.env.example` to `.env` and fill in all values
2. Install dependencies: `npm install`
3. Build: `npm run build`
4. Start: `npm start` (or `npm run dev` for development)

### Deploy to Railway

```bash
railway up
```

Set all environment variables from `.env.example` in the Railway dashboard.

## Usage

### Automatic
The bot runs on the configured cron schedule (default: 9am PT weekdays).

### Manual Trigger
```
/eng-intel run
```

## Tuning

Edit `RUBRIC.md` in the repo root to change what the bot surfaces. This file is loaded at runtime and injected into Claude's system prompt. No code changes required — edit and redeploy.

The rubric controls:
- What to always surface vs. skip
- Severity calibration (high/medium/low)
- Bias toward recall vs. precision

## Extending

- **Persistence**: Replace the in-memory `findingStore` Map with Redis for persistence across restarts
- **Jira Epic Links**: Add epic linking by mapping categories to epics
- **Channel-specific prompting**: Add per-channel context to the system prompt for more targeted analysis
- **Historical dedup**: Store past findings to avoid resurfacing known issues
