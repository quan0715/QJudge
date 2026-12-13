import { describe, it, expect } from 'vitest';
import { getContestState, isContestEnded } from './contest.entity';

describe('Contest Entity Utilities', () => {
  const now = new Date().getTime();
  const oneHour = 3600 * 1000;

  describe('getContestState', () => {
    it('should return "draft" when status is draft', () => {
      const contest = { status: 'draft' };
      expect(getContestState(contest)).toBe('draft');
    });

    it('should return "upcoming" when start time is in the future', () => {
      const contest = {
        status: 'published',
        startTime: new Date(now + oneHour).toISOString(),
        endTime: new Date(now + 2 * oneHour).toISOString(),
      };
      expect(getContestState(contest)).toBe('upcoming');
    });

    it('should return "running" when current time is between start and end time', () => {
      const contest = {
        status: 'published',
        startTime: new Date(now - oneHour).toISOString(),
        endTime: new Date(now + oneHour).toISOString(),
      };
      expect(getContestState(contest)).toBe('running');
    });

    it('should return "ended" when end time is in the past', () => {
      const contest = {
        status: 'published',
        startTime: new Date(now - 2 * oneHour).toISOString(),
        endTime: new Date(now - oneHour).toISOString(),
      };
      expect(getContestState(contest)).toBe('ended');
    });

  });

  describe('isContestEnded', () => {
    it('should return true if contest ended', () => {
      const contest = { endTime: new Date(now - oneHour).toISOString() };
      expect(isContestEnded(contest)).toBe(true);
    });

    it('should return false if contest is running', () => {
      const contest = { endTime: new Date(now + oneHour).toISOString() };
      expect(isContestEnded(contest)).toBe(false);
    });
  });
});
