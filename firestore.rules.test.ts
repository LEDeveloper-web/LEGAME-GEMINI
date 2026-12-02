/**
 * LEFPS Firestore Rules Security Spec Assertions (Dirty Dozen Verification Reference)
 * Maps each adversarial payload from security_spec.md to expected PERMISSION_DENIED behavior.
 */
export const DIRTY_DOZEN_CASES = [
  { name: 'Unauthenticated read on /users/{uid}', path: '/users/userA', op: 'get', expected: 'PERMISSION_DENIED' },
  { name: 'Cross-user PII read on /users/{uid}', path: '/users/userA', op: 'get', actor: 'userB', expected: 'PERMISSION_DENIED' },
  { name: 'Unverified email write on /users/{uid}', path: '/users/userA', op: 'create', emailVerified: false, expected: 'PERMISSION_DENIED' },
  { name: 'Shadow field isAdmin injection', path: '/publicProfiles/userA', op: 'create', extraField: 'isAdmin', expected: 'PERMISSION_DENIED' },
  { name: 'UID spoofing in /publicProfiles', path: '/publicProfiles/userA', op: 'create', bodyUid: 'userB', expected: 'PERMISSION_DENIED' },
  { name: '1500-char ID poisoning on /servers', path: `/servers/${'a'.repeat(1500)}`, op: 'create', expected: 'PERMISSION_DENIED' },
  { name: 'Passcode field injection on /servers', path: '/servers/srv_1', op: 'create', extraField: 'passcode', expected: 'PERMISSION_DENIED' },
  { name: 'Client timestamp spoofing on create', path: '/users/userA', op: 'create', forgedTime: true, expected: 'PERMISSION_DENIED' },
  { name: 'Immutable createdAt tamper on update', path: '/users/userA', op: 'update', tamperCreatedAt: true, expected: 'PERMISSION_DENIED' },
  { name: 'Blanket list query on /notifications', path: '/notifications', op: 'list', actor: 'userB', expected: 'PERMISSION_DENIED' },
  { name: 'Sender self-accepting friendRequest', path: '/friendRequests/req_1', op: 'update', actor: 'fromUid', expected: 'PERMISSION_DENIED' },
  { name: 'Reopening terminal offline server', path: '/servers/srv_offline', op: 'update', expected: 'PERMISSION_DENIED' },
] as const;
