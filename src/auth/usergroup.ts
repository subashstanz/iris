import { WebClient } from '@slack/web-api';
import { config } from '../config';
import { logger } from '../logger';

const slack = new WebClient(config.SLACK_BOT_TOKEN);
const allowedUsers = new Set<string>();
let allowEveryoneFlag = false;

export async function loadAllowedUsers(): Promise<void> {
  if (!config.ALLOWED_USER_GROUP_ID) {
    if (config.DEV_ALLOWED_USER_IDS) {
      for (const id of config.DEV_ALLOWED_USER_IDS.split(',').map((s) => s.trim()).filter(Boolean)) {
        allowedUsers.add(id);
      }
      logger.info(
        { count: allowedUsers.size },
        'No ALLOWED_USER_GROUP_ID — using DEV_ALLOWED_USER_IDS only'
      );
      return;
    }
    allowEveryoneFlag = true;
    logger.info('No ALLOWED_USER_GROUP_ID and no DEV_ALLOWED_USER_IDS — allowing everyone');
    return;
  }

  try {
    const result = await slack.usergroups.users.list({
      usergroup: config.ALLOWED_USER_GROUP_ID,
    });

    const ids: string[] = (result.users as string[]) ?? [];

    if (ids.length === 0 && !config.DRY_RUN) {
      logger.fatal(
        { group: config.ALLOWED_USER_GROUP_ID },
        'User group is empty or lookup returned no members — refusing to start (fail-closed)'
      );
      process.exit(1);
    }

    for (const id of ids) allowedUsers.add(id);

    if (config.DRY_RUN && config.DEV_ALLOWED_USER_IDS) {
      for (const id of config.DEV_ALLOWED_USER_IDS.split(',').map((s) => s.trim()).filter(Boolean)) {
        allowedUsers.add(id);
        logger.debug({ userId: id }, 'Added DEV_ALLOWED_USER_IDS override');
      }
    }

    logger.info(
      { count: allowedUsers.size, group: config.ALLOWED_USER_GROUP_ID, dryRun: config.DRY_RUN },
      'Allowed users loaded'
    );
  } catch (err) {
    if (config.DRY_RUN) {
      logger.warn({ err }, 'User group lookup failed in DRY_RUN — continuing with DEV_ALLOWED_USER_IDS only');
      if (config.DEV_ALLOWED_USER_IDS) {
        for (const id of config.DEV_ALLOWED_USER_IDS.split(',').map((s) => s.trim()).filter(Boolean)) {
          allowedUsers.add(id);
        }
      }
      return;
    }
    logger.fatal({ err, group: config.ALLOWED_USER_GROUP_ID }, 'Failed to load allowed users — refusing to start');
    process.exit(1);
  }
}

export function isAllowed(userId: string): boolean {
  return allowEveryoneFlag || allowedUsers.has(userId);
}

export function getAllowedUsersCount(): number {
  return allowedUsers.size;
}

// Exported for tests only
export function _reset(ids: string[] = []): void {
  allowedUsers.clear();
  for (const id of ids) allowedUsers.add(id);
}
