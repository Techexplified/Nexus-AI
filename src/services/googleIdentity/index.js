import { googleAuthService } from './googleAuthService.js';
import { googleDirectoryService, GOOGLE_DEFAULT_USERS, GOOGLE_DEFAULT_GROUPS, GOOGLE_DEFAULT_ORG_UNITS } from './googleDirectoryService.js';
import { googleMapper } from './googleMapper.js';
import { googleSyncService } from './googleSyncService.js';

export const googleIdentityService = {
  // Authentication & OAuth
  generateAuthUrl: googleAuthService.generateAuthUrl.bind(googleAuthService),
  exchangeAuthorizationCode: googleAuthService.exchangeAuthorizationCode.bind(googleAuthService),
  refreshAccessToken: googleAuthService.refreshAccessToken.bind(googleAuthService),
  getValidAccessToken: googleAuthService.getValidAccessToken.bind(googleAuthService),
  testConnection: googleAuthService.testConnection.bind(googleAuthService),
  disconnect: googleAuthService.disconnect.bind(googleAuthService),
  getConnectionStatus: googleAuthService.getConnectionStatus.bind(googleAuthService),

  // Directory Retrieval
  getUsers: googleDirectoryService.getUsers.bind(googleDirectoryService),
  getGroups: googleDirectoryService.getGroups.bind(googleDirectoryService),
  getGroupMembers: googleDirectoryService.getGroupMembers.bind(googleDirectoryService),
  getOrgUnits: googleDirectoryService.getOrgUnits.bind(googleDirectoryService),

  // Synchronization & Pipeline
  syncDirectory: googleSyncService.syncDirectory.bind(googleSyncService),

  // Mappers
  mapUser: googleMapper.mapUser.bind(googleMapper),
  mapGroup: googleMapper.mapGroup.bind(googleMapper),
  mapOrgUnit: googleMapper.mapOrgUnit.bind(googleMapper),

  // Static Fallbacks
  DEFAULT_USERS: GOOGLE_DEFAULT_USERS,
  DEFAULT_GROUPS: GOOGLE_DEFAULT_GROUPS,
  DEFAULT_ORG_UNITS: GOOGLE_DEFAULT_ORG_UNITS
};

export {
  googleAuthService,
  googleDirectoryService,
  googleMapper,
  googleSyncService
};

