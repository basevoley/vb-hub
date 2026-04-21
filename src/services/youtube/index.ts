import type { YouTubeService } from './types';
import { youtubeClient } from './client';
import { youtubeMock } from './mock';

export const youtubeService: YouTubeService =
  process.env.YOUTUBE_MOCK === 'true' && process.env.NODE_ENV !== 'production'
    ? youtubeMock
    : youtubeClient;

export type { YouTubeService, CreateBroadcastParams, BroadcastResult } from './types';
