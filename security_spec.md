# Security Specification (`security_spec.md`)

## 1. Data Invariants
1. **Default-Deny Baseline:** Every Firestore path not explicitly permitted is denied for both read and write.
2. **Public Catalog, Admin-Only Mutation:** `questions/{questionId}`, `taxonomy_subjects/{subjectSlug}`, and `metadata/{docId}` are publicly readable for learners, but only a verified admin (`request.auth.token.email == 'instill007@gmail.com' && request.auth.token.email_verified == true`) may create, update, or delete catalog documents.
3. **Resumable Sync Checkpoint:** `sync_state/{docId}` is readable and writable exclusively by the verified admin.
4. **Strict Owner Isolation (No PII Leakage):** `users/{userId}/preferences/{prefId}`, `users/{userId}/bookmarks/{questionId}`, and `users/{userId}/attempts/{attemptId}` require `request.auth != null && request.auth.uid == userId && request.auth.token.email_verified == true` for single-doc reads/writes and `resource.data.ownerId == request.auth.uid` for list queries.
5. **Immutable Attempts & Identity:** `ChunkAttempt` documents are immutable once written (`allow update: if false`). `ownerId` and `questionId` cannot change on update.
6. **Strict Keys & Size Bounds:** Every create/update runs a standalone `isValid[Entity]()` helper enforcing `hasAll(...)`, `hasOnly(...)`, exact field types, array length limits, string size caps, valid ID regex (`^[a-zA-Z0-9_\-]+$`), and server timestamps (`request.time`).

## 2. "Dirty Dozen" Rejection Payloads
1. **Unauthenticated Write to `questions`:** `{ id: "q_fake", question: "Spoof" }` without auth -> `PERMISSION_DENIED`.
2. **Non-Admin User Write to `questions`:** Signed in as `other@example.com` creating a question -> `PERMISSION_DENIED`.
3. **Unverified Admin Email Spoof:** `email == "instill007@gmail.com"` with `email_verified == false` writing to `taxonomy_subjects` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on `bookmarks`:** Adding `{ isAdmin: true }` alongside valid bookmark fields -> `PERMISSION_DENIED`.
5. **Cross-User Read of `bookmarks`:** User A listing `/users/userB/bookmarks` -> `PERMISSION_DENIED`.
6. **Cross-User Owner Spoof on `attempts`:** User A creating `/users/userA/attempts/att1` with `ownerId: "userB"` -> `PERMISSION_DENIED`.
7. **Attempt Tampering After Create:** Updating `score` on an existing `/users/userA/attempts/att1` -> `PERMISSION_DENIED`.
8. **Invalid ID Poisoning:** Creating `/questions/${"a".repeat(200)}` or ID containing spaces -> `PERMISSION_DENIED`.
9. **Oversized Array Poisoning:** Writing `metaTags` with 50 items (> 12 limit) to `questions` -> `PERMISSION_DENIED`.
10. **Client Timestamp Forgery:** Creating `UserPreferences` with a stale client `updatedAt` instead of `request.time` -> `PERMISSION_DENIED`.
11. **Value Poisoning on Preferences Update:** Updating `chunkSize` to `500` (not in `[10, 15]`) -> `PERMISSION_DENIED`.
12. **Blanket User Subcollection Delete:** Non-owner attempting to delete `/users/userA/bookmarks/q_1` -> `PERMISSION_DENIED`.
