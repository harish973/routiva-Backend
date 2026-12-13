type Method = 'get' | 'post' | 'patch' | 'delete';
// [method, path, tag, summary, requiresAuth]
const E: Array<[Method, string, string, string, boolean]> = [
  ['post', '/auth/register', 'Auth', 'Create an account; returns user and tokens', false],
  ['post', '/auth/login', 'Auth', 'Log in; returns user and tokens', false],
  ['post', '/auth/refresh', 'Auth', 'Rotate a refresh token (single use; reuse revokes the family)', false],
  ['post', '/auth/logout', 'Auth', 'Revoke the refresh-token family', false],
  ['post', '/auth/forgot-password', 'Auth', 'Request a password reset link (always 200)', false],
  ['post', '/auth/reset-password', 'Auth', 'Set a new password with a reset token', false],
  ['get', '/auth/me', 'Auth', 'Current user', true],
  ['get', '/users/me', 'Users', 'Profile with XP and level', true],
  ['patch', '/users/me', 'Users', 'Update name or timezone', true],
  ['delete', '/users/me', 'Users', 'Permanently delete the account (requires password)', true],
  ['get', '/categories', 'Categories', 'List categories', true],
  ['post', '/categories', 'Categories', 'Create a category', true],
  ['patch', '/categories/{id}', 'Categories', 'Update a category', true],
  ['delete', '/categories/{id}', 'Categories', 'Delete a category (habits become uncategorised)', true],
  ['get', '/habits', 'Habits', 'List habits (page, pageSize, q, categoryId, includeArchived, sort, order)', true],
  ['post', '/habits', 'Habits', 'Create a habit (frequency DAILY/WEEKLY/MONTHLY, scheduleDays, start/end dates, reminder)', true],
  ['get', '/habits/{id}', 'Habits', 'Get a habit with streaks', true],
  ['patch', '/habits/{id}', 'Habits', 'Update a habit', true],
  ['delete', '/habits/{id}', 'Habits', 'Archive a habit (history is kept)', true],
  ['post', '/habits/{id}/complete', 'Habits', 'Complete an occurrence; awards XP, achievements, challenge progress', true],
  ['delete', '/habits/{id}/completions/{completionId}', 'Habits', 'Undo a completion and reverse its XP', true],
  ['get', '/habits/{id}/completions', 'Habits', 'Completion history', true],
  ['get', '/calendar', 'Calendar', 'Month view (?month=YYYY-MM)', true],
  ['get', '/calendar/{date}', 'Calendar', 'Habits and completions for one day', true],
  ['get', '/dashboard/summary', 'Dashboard', 'Today progress, streak, XP, level', true],
  ['get', '/dashboard/today', 'Dashboard', "Today's scheduled habits", true],
  ['get', '/dashboard/weekly', 'Dashboard', 'Last 7 days overview', true],
  ['get', '/analytics/overview', 'Analytics', '30-day rate, consistency series, category performance', true],
  ['get', '/analytics/weekly', 'Analytics', 'Last 8 weeks', true],
  ['get', '/analytics/monthly', 'Analytics', 'Last 6 months', true],
  ['get', '/analytics/streaks', 'Analytics', 'Current and longest streak per habit', true],
  ['get', '/gamification/profile', 'Gamification', 'XP, level, recent XP transactions', true],
  ['get', '/gamification/achievements', 'Gamification', 'Achievement catalogue with unlock state', true],
  ['get', '/gamification/challenges', 'Gamification', 'Open challenges with progress', true],
  ['post', '/gamification/challenges/{id}/join', 'Gamification', 'Join a challenge', true],
  ['get', '/gamification/rewards', 'Gamification', 'Streak rewards and level thresholds', true],
  ['get', '/settings', 'Settings', 'Get settings', true],
  ['patch', '/settings', 'Settings', 'Update settings', true],
];

const paths: Record<string, Record<string, unknown>> = {};
for (const [method, path, tag, summary, auth] of E) {
  const params = [...path.matchAll(/\{(\w+)\}/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } }));
  (paths[path] ??= {})[method] = {
    tags: [tag],
    summary,
    ...(params.length ? { parameters: params } : {}),
    ...(auth ? { security: [{ bearerAuth: [] }] } : {}),
    responses: {
      '200': { description: 'Success: { data, meta? }' },
      '400': { description: 'Validation error: { error: { message, details } }' },
      ...(auth ? { '401': { description: 'Missing or invalid access token' } } : {}),
      '404': { description: 'Not found (also returned for other users\' records)' },
    },
  };
}

export const openapi = {
  openapi: '3.0.3',
  info: { title: 'HabitFlow API', version: '0.2.0', description: 'Success responses are `{ data, meta? }`; errors are `{ error: { message, details? } }`.' },
  servers: [{ url: '/api/v1' }],
  components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
  paths,
};
