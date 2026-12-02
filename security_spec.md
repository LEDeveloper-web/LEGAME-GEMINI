# LEFPS Firestore Security Specification

## Data Invariants
1. **Owner-Only PII Isolation**: `/users/{uid}` contains private account fields (`email`) and may only be read or written by the verified owner (`request.auth.uid == uid`).
2. **Public Profile Separation**: `/publicProfiles/{uid}` contains zero PII (`uid`, `leid`, `displayName`, `region`, `level`, `verified`, `updatedAt`) and enforces strict field allowlisting + owner UID binding.
3. **Immutable Ownership & Timestamps**: `uid`, `ownerUid`, and `createdAt` cannot be modified after creation (`incoming().createdAt == existing().createdAt`).
4. **Server-Side Secret Exclusion**: `/servers/{serverId}` never stores passcodes or secret tokens; passcodes stay hashed exclusively in the Central Device Server.
5. **Query-Level Enforcement**: `list` rules on `/friendRequests` and `/notifications` evaluate `resource.data` against `request.auth.uid` rather than delegating filtering to the client.
6. **Terminal State Locking**: Completed/rejected `friendRequests` (`status == 'accepted'` or `'rejected'`) and `'offline'` servers cannot be reopened via client writes.

## Dirty Dozen Attack Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated read of `/users/{uid}`**: `auth: null`, `get(/users/userA)`.
2. **Cross-user PII read**: `auth: userB`, `get(/users/userA)`.
3. **Unverified email write**: `auth: { uid: 'userA', token: { email_verified: false } }`, `set(/users/userA, ...)`.
4. **Shadow/ghost field injection**: `set(/publicProfiles/userA, { ...valid, isAdmin: true })`.
5. **Identity spoofing on create**: `auth: userA`, `set(/publicProfiles/userA, { uid: 'userB', ... })`.
6. **Oversized ID poisoning (1.5KB doc ID)**: `set(/servers/${'a'.repeat(1500)}, ...)`.
7. **Server passcode leak attempt**: `set(/servers/srv1, { ...valid, passcode: '1234' })`.
8. **Client timestamp forgery**: `set(/users/userA, { ...valid, createdAt: '2020-01-01T00:00:00Z' })` (must equal `request.time`).
9. **Immutable `createdAt` tamper on update**: `update(/users/userA, { createdAt: request.time })`.
10. **Blanket list scrape on `/notifications`**: `auth: userB`, `list(/notifications)` without `where('toUid', '==', 'userB')`.
11. **Friend request status hijack by sender**: `auth: fromUid`, `update(/friendRequests/req1, { status: 'accepted' })` (only `toUid` can accept).
12. **Terminal state mutation on offline server**: `update(/servers/srv_offline, { status: 'waiting' })`.
