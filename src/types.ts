export interface Finding {
  id: string;
  category:
    | 'customer_pain_point'
    | 'ops_pain_point'
    | 'product_eng_misalignment'
    | 'engineering_opportunity';
  severity: 'high' | 'medium' | 'low';
  title: string;
  summary: string;
  evidence: string;
  source_channel: string;
  suggested_action: string;
  jira_summary: string;
  jira_description: string;
}

export interface DigestResult {
  findings: Finding[];
  channels_scanned: string[];
  messages_analyzed: number;
  period_start: string;
  period_end: string;
}

export interface SlackMessage {
  ts: string;
  text: string;
  user?: string;
  channel_name: string;
  channel_id: string;
  thread_ts?: string;
  is_thread_parent?: boolean;
  reply_count?: number;
  replies?: SlackMessage[];
}

export interface ThreadedChannel {
  channel_name: string;
  channel_id: string;
  top_level_messages: SlackMessage[];
  standalone_messages: SlackMessage[];
}
