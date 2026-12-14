/**
 * Registro e gestão de dispositivos para push (ATP-63).
 * Tokens Expo; o serviço de envio (ATP-64) consome listActiveTokens / deactivateInvalidTokens.
 */

export const PUSH_PLATFORMS = ['IOS', 'ANDROID', 'WEB'] as const;

export type PushPlatform = (typeof PUSH_PLATFORMS)[number];

/** Limite de dispositivos ativos por usuário. */
export const MAX_ACTIVE_DEVICES_PER_USER = 10;

/** Dias sem uso para elegibilidade a purge por inatividade. */
export const DEVICE_INACTIVITY_DAYS = 90;

/**
 * Formato Expo Push Token (`ExponentPushToken[…]` ou `ExpoPushToken[…]`).
 * @see https://docs.expo.dev/push-notifications/push-notifications-setup/
 */
export const EXPO_PUSH_TOKEN_PATTERN =
  /^Expo(nent)?PushToken\[[^\s\]]+\]$/;

export const DEVICE_DEACTIVATION_REASON = {
  LOGOUT: 'LOGOUT',
  USER_REMOVED: 'USER_REMOVED',
  PROVIDER_INVALID: 'PROVIDER_INVALID',
  REASSIGNED: 'REASSIGNED',
  INACTIVITY: 'INACTIVITY',
} as const;

export type DeviceDeactivationReason =
  (typeof DEVICE_DEACTIVATION_REASON)[keyof typeof DEVICE_DEACTIVATION_REASON];

export const DEVICE_ERROR = {
  INVALID_PUSH_TOKEN: 'INVALID_PUSH_TOKEN',
  DEVICE_LIMIT_EXCEEDED: 'DEVICE_LIMIT_EXCEEDED',
} as const;
