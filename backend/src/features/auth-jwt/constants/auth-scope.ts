// Scopes reconnus par l'API : un jeton porte exactement l'un d'eux, jamais plusieurs.
export const AUTH_SCOPES = ['montre', 'patient', 'soignant'] as const;

export type AuthScope = (typeof AUTH_SCOPES)[number];
