import { describe, expect, it } from 'vitest';
import { decide } from './syncLogic.js';

describe('which way to sync', () => {
  it('saves up when nothing is saved yet', () => {
    expect(decide({ remoteAt: null, localAt: 5 })).toBe('push');
    expect(decide({ remoteAt: null })).toBe('push');
  });
  it('a first sync takes what is saved, not the demo this device had', () => {
    expect(decide({ remoteAt: 100, localAt: 500, lastSyncAt: 0 })).toBe('pull');
  });
  it('takes a newer save from another device', () => {
    expect(decide({ remoteAt: 300, localAt: 200, pushedAt: 200, lastSyncAt: 250 })).toBe('pull');
  });
  it('saves up changes made here', () => {
    expect(decide({ remoteAt: 200, localAt: 400, pushedAt: 200, lastSyncAt: 250 })).toBe('push');
  });
  it('does nothing when both agree', () => {
    expect(decide({ remoteAt: 200, localAt: 200, pushedAt: 200, lastSyncAt: 250 })).toBe('none');
  });
});
