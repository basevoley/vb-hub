import type { YouTubeService, CreateBroadcastParams, BroadcastResult } from './types';

const YT_API = 'https://www.googleapis.com/youtube/v3';

async function ytFetch(path: string, accessToken: string, body: unknown): Promise<unknown> {
  const res = await fetch(`${YT_API}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: { message: res.statusText } }));
    throw Object.assign(new Error(`YouTube API error ${res.status}`), { ytError: err });
  }
  return res.json();
}

export const youtubeClient: YouTubeService = {
  async createScheduledBroadcast(accessToken, params: CreateBroadcastParams): Promise<BroadcastResult> {
    const broadcast = await ytFetch(
      '/liveBroadcasts?part=snippet,status,contentDetails',
      accessToken,
      {
        snippet: {
          title: params.title,
          description: params.description,
          scheduledStartTime: params.scheduledStartTime,
        },
        status: { privacyStatus: params.privacyStatus },
        contentDetails: { enableAutoStart: false },
      },
    ) as { id: string };

    const stream = await ytFetch(
      '/liveStreams?part=snippet,cdn',
      accessToken,
      {
        snippet: { title: params.title },
        cdn: { frameRate: '30fps', resolution: '1080p', ingestionType: 'rtmp' },
      },
    ) as { id: string; cdn: { ingestionInfo: { streamName: string } } };

    await ytFetch(
      `/liveBroadcasts/bind?id=${broadcast.id}&streamId=${stream.id}&part=id,contentDetails`,
      accessToken,
      {},
    );

    return {
      broadcastId: broadcast.id,
      watchUrl: `https://www.youtube.com/watch?v=${broadcast.id}`,
      streamKey: stream.cdn.ingestionInfo.streamName,
      streamId: stream.id,
    };
  },
};
