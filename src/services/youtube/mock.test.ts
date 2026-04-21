import { describe, it, expect } from 'vitest';
import { youtubeMock } from './mock';

const params = {
  title: 'CV Madrid vs CV Barcelona',
  description: 'Retransmisión en directo',
  scheduledStartTime: '2026-05-01T18:00:00Z',
  privacyStatus: 'public' as const,
};

describe('youtubeMock', () => {
  it('resolves without throwing', async () => {
    await expect(youtubeMock.createScheduledBroadcast('fake-token', params)).resolves.toBeDefined();
  });

  it('returns a BroadcastResult with all required fields', async () => {
    const result = await youtubeMock.createScheduledBroadcast('fake-token', params);
    expect(result).toHaveProperty('broadcastId');
    expect(result).toHaveProperty('watchUrl');
    expect(result).toHaveProperty('streamKey');
    expect(result).toHaveProperty('streamId');
  });

  it('watchUrl is a valid YouTube watch URL', async () => {
    const result = await youtubeMock.createScheduledBroadcast('fake-token', params);
    expect(result.watchUrl).toMatch(/^https:\/\/www\.youtube\.com\/watch\?v=mock-/);
  });

  it('returns unique IDs on each call', async () => {
    const a = await youtubeMock.createScheduledBroadcast('fake-token', params);
    const b = await youtubeMock.createScheduledBroadcast('fake-token', params);
    expect(a.broadcastId).not.toBe(b.broadcastId);
    expect(a.watchUrl).not.toBe(b.watchUrl);
  });
});
