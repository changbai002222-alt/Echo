export interface PlatformAccountConfig {
  id: string;
  personaId: string;
  adapterId: string;
  accountLabel: string;
  config: {
    appendDisclosure?: boolean;
    maxTextLength?: number;
  };
  credentialsRef?: string | null;
  lastCursor?: string | null;
}

export interface IncomingComment {
  externalEventId: string;
  parentExternalPostId: string;
  authorName: string;
  body: string;
  createdAt: number;
}

export interface PlatformAdapter {
  readonly id: string;
  readonly displayName: string;
  readonly capabilities: {
    canPost: boolean;
    canReply: boolean;
    canPollComments: boolean;
    maxTextLength: number;
  };
  healthCheck(account: PlatformAccountConfig): Promise<{ ok: boolean; detail?: string }>;
  publishPost(input: {
    text: string;
    account: PlatformAccountConfig;
    draftId?: string | null;
  }): Promise<{ externalId: string; url?: string }>;
  fetchIncomingEvents(
    account: PlatformAccountConfig,
    sinceCursor?: string | null,
  ): Promise<{ events: IncomingComment[]; nextCursor?: string }>;
  replyToEvent(input: {
    externalEventId: string;
    text: string;
    account: PlatformAccountConfig;
    draftId?: string | null;
  }): Promise<{ externalId: string }>;
}
