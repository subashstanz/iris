import { describe, it, expect, vi, beforeEach } from 'vitest';

// Hoist the mock function so it's available inside vi.mock factory
const mockList = vi.hoisted(() => vi.fn());

vi.mock('@slack/web-api', () => ({
  WebClient: vi.fn().mockImplementation(() => ({
    usergroups: { users: { list: mockList } },
  })),
}));

vi.mock('../../src/config', () => ({
  config: {
    SLACK_BOT_TOKEN: 'xoxb-test',
    ALLOWED_USER_GROUP_ID: 'S0TESTGROUP',
    DRY_RUN: false,
    DEV_ALLOWED_USER_IDS: undefined,
    LOG_LEVEL: 'silent',
  },
}));

vi.mock('../../src/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
    child: vi.fn().mockReturnThis(),
  },
}));

import { loadAllowedUsers, isAllowed, _reset } from '../../src/auth/usergroup';

beforeEach(() => {
  _reset();
  mockList.mockReset();
});

describe('isAllowed', () => {
  it('returns false before loadAllowedUsers is called', () => {
    expect(isAllowed('U123')).toBe(false);
  });

  it('returns true for a member in the user group', async () => {
    mockList.mockResolvedValue({ users: ['U123', 'U456'] });
    await loadAllowedUsers();
    expect(isAllowed('U123')).toBe(true);
    expect(isAllowed('U456')).toBe(true);
  });

  it('returns false for a user NOT in the group', async () => {
    mockList.mockResolvedValue({ users: ['U123'] });
    await loadAllowedUsers();
    expect(isAllowed('U999')).toBe(false);
  });
});

describe('loadAllowedUsers — fail-closed', () => {
  it('calls process.exit(1) when Slack API throws', async () => {
    mockList.mockRejectedValue(new Error('Slack API down'));
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((_code?: string | number | null) => {
      throw new Error('process.exit called');
    });

    await expect(loadAllowedUsers()).rejects.toThrow('process.exit called');
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('calls process.exit(1) when group returns empty (not DRY_RUN)', async () => {
    mockList.mockResolvedValue({ users: [] });
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((_code?: string | number | null) => {
      throw new Error('process.exit called');
    });

    await expect(loadAllowedUsers()).rejects.toThrow('process.exit called');
    expect(exitSpy).toHaveBeenCalledWith(1);
  });
});
