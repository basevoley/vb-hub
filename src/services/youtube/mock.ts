import type { YouTubeService, CreateBroadcastParams, BroadcastResult } from './types';

export const youtubeMock: YouTubeService = {
  async createScheduledBroadcast(_accessToken: string, _params: CreateBroadcastParams): Promise<BroadcastResult> {
    await new Promise(resolve => setTimeout(resolve, 200));
    const ts = Date.now();
    return {
      broadcastId: `mock-broadcast-${ts}`,
      watchUrl: `https://www.youtube.com/watch?v=mock-${ts}`,
      streamKey: `mock-stream-key-${ts}`,
      streamId: `mock-stream-${ts}`,
    };
  },
};
