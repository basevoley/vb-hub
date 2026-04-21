export interface CreateBroadcastParams {
  title: string;
  description: string;
  scheduledStartTime: string;
  privacyStatus: 'public' | 'unlisted' | 'private';
}

export interface BroadcastResult {
  broadcastId: string;
  watchUrl: string;
  streamKey: string;
  streamId: string;
}

export interface YouTubeService {
  createScheduledBroadcast(accessToken: string, params: CreateBroadcastParams): Promise<BroadcastResult>;
}
