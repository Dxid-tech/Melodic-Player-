# Melodic Firestore Security Specification (Phase 0)

## Data Invariants
1. Every document under `/users/{userId}/...` belongs strictly to `userId` and MUST have `ownerId == request.auth.uid`.
2. Unauthenticated users and other authenticated users cannot read, list, create, update, or delete any user document (including PII such as `email`).
3. Writes (`create` and `update`) require `request.auth.token.email_verified == true`.
4. `ownerId` and `createdAt` are immutable after creation; `createdAt` (on create) and `updatedAt` (on create/update) must equal `request.time`.
5. No arbitrary/shadow fields are allowed (`hasOnly` on create, `affectedKeys().hasOnly(...)` on update).
6. Document IDs match `^[a-zA-Z0-9_\-]+$` and are bounded to 128 characters.
7. All strings, arrays, and numbers enforce explicit type and size limits to prevent payload poisoning and Denial-of-Wallet attacks.
8. Only `https://` URLs (or empty string) are allowed for `photoUrl`, `cover`, and `url`.
9. No OAuth tokens, cookies, or secrets are stored in Firestore.

## Dirty Dozen Payloads (Must All Return PERMISSION_DENIED)
1. **Cross-user read**: User B attempts `GET /users/userA/profile/info` -> DENIED.
2. **Cross-user playlist write**: User B attempts `SET /users/userA/playlists/pl_1` with `ownerId: "userB"` -> DENIED.
3. **Owner spoofing**: User A attempts `CREATE /users/userA/playlists/pl_spoof` with `ownerId: "userB"` -> DENIED.
4. **Unverified email write**: User A with `email_verified: false` attempts `CREATE /users/userA/profile/info` -> DENIED.
5. **Shadow field injection**: User A attempts `CREATE /users/userA/profile/info` with extra field `isAdmin: true` -> DENIED.
6. **Shadow update injection**: User A attempts `UPDATE /users/userA/settings/preferences` with `role: "admin"` -> DENIED.
7. **Immutable field mutation**: User A attempts `UPDATE /users/userA/playlists/pl_1` changing `ownerId` or `createdAt` -> DENIED.
8. **Client-forged timestamp**: User A attempts `CREATE /users/userA/playlists/pl_time` with `createdAt: "2020-01-01T00:00:00Z"` (not `request.time`) -> DENIED.
9. **ID poisoning**: User A attempts `CREATE /users/userA/playlists/<200-char-invalid-id>` -> DENIED.
10. **Oversized string / Denial of Wallet**: User A attempts `UPDATE /users/userA/playlists/pl_1` with `desc` of 5,000 chars -> DENIED.
11. **Unbounded array / non-string element**: User A attempts `UPDATE /users/userA/profile/info` with `tasteGenres: [123]` or 25 elements -> DENIED.
12. **Unsafe URL scheme**: User A attempts `CREATE /users/userA/subscriptions/sub_1` with `url: "javascript:alert(1)"` -> DENIED.
