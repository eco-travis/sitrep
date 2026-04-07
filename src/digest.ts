import { DigestResult, Finding } from './types';

const CATEGORY_ORDER: Finding['category'][] = [
  'customer_pain_point',
  'ops_pain_point',
  'product_eng_misalignment',
  'engineering_opportunity',
];

const CATEGORY_LABELS: Record<Finding['category'], string> = {
  customer_pain_point: ':red_circle: Customer Pain Points',
  ops_pain_point: ':large_orange_circle: Ops Pain Points',
  product_eng_misalignment: ':large_yellow_circle: Product/Eng Misalignment',
  engineering_opportunity: ':large_green_circle: Engineering Opportunities',
};

const CATEGORY_EMOJI: Record<Finding['category'], string> = {
  customer_pain_point: ':red_circle:',
  ops_pain_point: ':large_orange_circle:',
  product_eng_misalignment: ':large_yellow_circle:',
  engineering_opportunity: ':large_green_circle:',
};

const SEVERITY_BADGE: Record<Finding['severity'], string> = {
  high: ':fire: High',
  medium: ':warning: Medium',
  low: ':bulb: Low',
};

const SEVERITY_ORDER: Finding['severity'][] = ['high', 'medium', 'low'];

function formatPeriod(isoStart: string, isoEnd: string): string {
  const opts: Intl.DateTimeFormatOptions = {
    timeZone: 'America/Los_Angeles',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  };
  const start = new Date(isoStart).toLocaleString('en-US', opts);
  const end = new Date(isoEnd).toLocaleString('en-US', opts);
  return `${start} \u2013 ${end} PT`;
}

export function buildDigestBlocks(
  result: DigestResult,
  findingMap: Map<string, Finding>
): any[] {
  const blocks: any[] = [];

  // Header
  blocks.push({
    type: 'header',
    text: {
      type: 'plain_text',
      text: '\ud83e\udde0 Engineering Intelligence Digest',
      emoji: true,
    },
  });

  // Summary section
  const channelList = result.channels_scanned.map((c) => `#${c}`).join(', ');
  const period = formatPeriod(result.period_start, result.period_end);
  blocks.push({
    type: 'section',
    text: {
      type: 'mrkdwn',
      text:
        `*Period:* ${period}\n` +
        `*Channels:* ${channelList}\n` +
        `*Messages analyzed:* ${result.messages_analyzed}\n` +
        `*Findings:* ${result.findings.length}`,
    },
  });

  blocks.push({ type: 'divider' });

  if (result.findings.length === 0) {
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: ':white_check_mark: Clean slate \u2014 no actionable findings in this window.',
      },
    });
  } else {
    // Group by category
    const grouped = new Map<Finding['category'], Finding[]>();
    for (const finding of result.findings) {
      const group = grouped.get(finding.category) || [];
      group.push(finding);
      grouped.set(finding.category, group);
    }

    for (const category of CATEGORY_ORDER) {
      const findings = grouped.get(category);
      if (!findings || findings.length === 0) continue;

      // Sort by severity
      findings.sort(
        (a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity)
      );

      // Category header
      blocks.push({
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*${CATEGORY_LABELS[category]}*`,
        },
      });

      // Individual findings
      for (const finding of findings) {
        findingMap.set(finding.id, finding);

        const text =
          `${CATEGORY_EMOJI[category]} *${finding.title}*\n` +
          `${SEVERITY_BADGE[finding.severity]} \u2022 #${finding.source_channel}\n` +
          `${finding.summary}\n` +
          `_"${finding.evidence}"_\n` +
          `*Action:* ${finding.suggested_action}`;

        blocks.push({
          type: 'section',
          text: { type: 'mrkdwn', text },
          accessory: {
            type: 'button',
            text: {
              type: 'plain_text',
              text: '\ud83c\udfab Create Jira Ticket',
              emoji: true,
            },
            action_id: 'create_jira_ticket',
            value: finding.id,
            style: 'primary',
          },
        });
      }

      blocks.push({ type: 'divider' });
    }
  }

  // Footer
  blocks.push({
    type: 'context',
    elements: [
      {
        type: 'mrkdwn',
        text: 'Powered by Claude \u00b7 Engineering Intelligence Bot \u00b7 Click \ud83c\udfab to create a Jira ticket',
      },
    ],
  });

  return blocks;
}
