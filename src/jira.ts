import axios from 'axios';
import { Finding } from './types';

const CATEGORY_TO_ISSUE_TYPE: Record<Finding['category'], string> = {
  customer_pain_point: 'Bug',
  ops_pain_point: 'Bug',
  product_eng_misalignment: 'Task',
  engineering_opportunity: 'Task',
};

const SEVERITY_TO_PRIORITY: Record<Finding['severity'], string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

function buildAdfDescription(finding: Finding): object {
  return {
    version: 1,
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: finding.jira_description }],
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: `Evidence from #${finding.source_channel}:`,
            marks: [{ type: 'strong' }],
          },
        ],
      },
      {
        type: 'blockquote',
        content: [
          {
            type: 'paragraph',
            content: [{ type: 'text', text: finding.evidence }],
          },
        ],
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Suggested action: ',
            marks: [{ type: 'strong' }],
          },
          { type: 'text', text: finding.suggested_action },
        ],
      },
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Surfaced by Engineering Intelligence Bot',
            marks: [{ type: 'em' }],
          },
        ],
      },
    ],
  };
}

export async function createJiraTicket(
  finding: Finding
): Promise<{ key: string; url: string }> {
  const baseUrl = process.env.JIRA_BASE_URL!;
  const email = process.env.JIRA_EMAIL!;
  const apiToken = process.env.JIRA_API_TOKEN!;
  const projectKey = process.env.JIRA_PROJECT_KEY!;

  const categorySlug = finding.category.replace(/_/g, '-');

  const payload = {
    fields: {
      project: { key: projectKey },
      summary: finding.jira_summary,
      issuetype: { name: CATEGORY_TO_ISSUE_TYPE[finding.category] },
      priority: { name: SEVERITY_TO_PRIORITY[finding.severity] },
      description: buildAdfDescription(finding),
      labels: [categorySlug, 'eng-intelligence'],
    },
  };

  const auth = Buffer.from(`${email}:${apiToken}`).toString('base64');

  const response = await axios.post(`${baseUrl}/rest/api/3/issue`, payload, {
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
  });

  const key = response.data.key;
  return {
    key,
    url: `${baseUrl}/browse/${key}`,
  };
}
