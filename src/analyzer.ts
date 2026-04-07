import Anthropic from '@anthropic-ai/sdk';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { SlackMessage, DigestResult, Finding } from './types';
import { formatMessagesForAnalysis } from './scraper';

const BASE_PROMPT = `You are an engineering intelligence analyst for a satellite communications company (Somewear Labs) building mission-critical tools for military, first responders, and government customers.

Your job: analyze Slack messages from the last 24 hours and extract actionable findings for the engineering team.

**Message format:** Messages are grouped by channel. Threaded replies appear indented under their parent with \u21b3 markers. Read threads as conversations \u2014 the full arc of a thread (who said what, what was resolved, what is still open) matters more than any single message in isolation.

**Thread interpretation rules:**
- A thread that ends with an unresolved question or escalation is higher severity than one that ends with a resolution
- A thread showing the same issue reported multiple times across a window = pattern, not one-off
- A thread where ops/field says "escalating to eng" and there is no eng reply = dropped ball, flag it
- A thread with product and eng disagreeing on scope or approach = misalignment signal
- Resolution in-thread does NOT mean ignore \u2014 if the fix was a workaround or manual intervention, that is an engineering opportunity

You identify four categories of findings:
1. customer_pain_point \u2014 customers or mission operators reporting friction, failures, workarounds, or unmet needs that engineering should address
2. ops_pain_point \u2014 internal field ops or support team struggling with tooling, process gaps, or recurring issues with the product
3. product_eng_misalignment \u2014 signals where product direction, priorities, or decisions are unclear, conflicting, or not communicated to engineering (or vice versa)
4. engineering_opportunity \u2014 patterns suggesting technical debt paydown, reliability improvement, tooling gaps, or proactive investments that would have outsized impact

Rules:
- Only surface findings with genuine engineering impact \u2014 skip noise, general status updates, and off-topic chatter
- Be specific. Vague findings are useless. Ground each finding in concrete evidence from the messages.
- For threaded evidence, quote the most signal-rich reply, not just the parent message
- Severity: high = customer impact, unresolved escalation, or blocking work. medium = friction or risk. low = nice-to-have.
- \`suggested_action\` must be concrete \u2014 what should an engineer or EM actually do?
- \`jira_summary\`: crisp ticket title under 80 chars
- \`jira_description\`: 2-4 sentences suitable as a Jira ticket description, including thread resolution status if relevant

Return ONLY valid JSON. No markdown, no preamble. Schema:
\`\`\`json
{
  "findings": [
    {
      "id": "<uuid>",
      "category": "...",
      "severity": "...",
      "title": "...",
      "summary": "...",
      "evidence": "...",
      "source_channel": "...",
      "suggested_action": "...",
      "jira_summary": "...",
      "jira_description": "..."
    }
  ]
}
\`\`\`
If there are no meaningful findings, return \`{ "findings": [] }\`.`;

function loadRubric(): string {
  try {
    const rubricPath = path.resolve(__dirname, '..', 'RUBRIC.md');
    return fs.readFileSync(rubricPath, 'utf-8');
  } catch (e) {
    console.warn('[analyzer] RUBRIC.md not found, proceeding without rubric');
    return '';
  }
}

export async function analyzeMessages(
  messages: SlackMessage[],
  channelIds: string[]
): Promise<DigestResult> {
  const now = new Date();
  const lookbackMs = (parseInt(process.env.LOOKBACK_HOURS || '24', 10)) * 3600 * 1000;
  const periodStart = new Date(now.getTime() - lookbackMs);

  const baseResult: DigestResult = {
    findings: [],
    channels_scanned: [...new Set(messages.map((m) => m.channel_name))],
    messages_analyzed: messages.reduce((sum, m) => sum + 1 + (m.replies?.length || 0), 0),
    period_start: periodStart.toISOString(),
    period_end: now.toISOString(),
  };

  if (messages.length === 0) {
    console.log('[analyzer] No messages to analyze');
    return baseResult;
  }

  const rubric = loadRubric();
  const systemPrompt = BASE_PROMPT + (rubric ? `\n\n---\n\n${rubric}` : '');
  const userContent = formatMessagesForAnalysis(messages);

  console.log(
    `[analyzer] Sending ${baseResult.messages_analyzed} messages to Claude for analysis`
  );

  const anthropic = new Anthropic();

  try {
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 4096,
      system: systemPrompt,
      messages: [{ role: 'user', content: userContent }],
    });

    const textBlock = response.content.find((b) => b.type === 'text');
    if (!textBlock || textBlock.type !== 'text') {
      console.error('[analyzer] No text block in Claude response');
      return baseResult;
    }

    // Strip markdown code fences if present
    let rawJson = textBlock.text.trim();
    if (rawJson.startsWith('```')) {
      rawJson = rawJson.replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '');
    }
    let parsed: { findings: Finding[] };

    try {
      parsed = JSON.parse(rawJson);
    } catch (e) {
      console.error('[analyzer] Failed to parse Claude response as JSON:', rawJson.slice(0, 500));
      return baseResult;
    }

    // Ensure each finding has an ID
    const findings = (parsed.findings || []).map((f) => ({
      ...f,
      id: f.id || crypto.randomUUID(),
    }));

    console.log(`[analyzer] Claude returned ${findings.length} findings`);

    return {
      ...baseResult,
      findings,
    };
  } catch (e) {
    console.error('[analyzer] Claude API call failed:', e);
    return baseResult;
  }
}
