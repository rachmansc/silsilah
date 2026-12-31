# Security Specification — AkarKeluarga Firestore Rules

## 1. Data Invariants
1. **Strict Ownership & PII Isolation**: Every document lives under `/users/{uid}` and is readable/writable ONLY by the authenticated, email-verified user whose `request.auth.uid == uid`. No blanket `isSignedIn()` reads exist.
2. **Master Gate**: Every subcollection write under `/users/{uid}/*` verifies `exists(/databases/$(database)/documents/users/$(uid))` and enforces `incoming().ownerUid == request.auth.uid`.
3. **Immutable Audit Logs & Ledgers**: `auditLogs` and `arisanTransactions` are append-only (`allow update, delete: if false`).
4. **Terminal State Locking**: Once an `arisanPeriod` has `status == 'closed'`, it cannot be modified further. Once an `arisanPayment` has `isReversed == true`, it cannot be modified further.
5. **Temporal Integrity**: `createdAt` must equal `request.time` on create and remain immutable on update; `updatedAt` must equal `request.time` on create and update.
6. **Strict Schema Keys & Size Bounds**: Every `create` validates `hasAll` + `hasOnly`, every `update` validates `isValid[Entity](incoming())` + `affectedKeys().hasOnly(...)`, and every string has explicit `.size()` bounds.

## 2. The "Dirty Dozen" Attack Payloads (All MUST Return PERMISSION_DENIED)
1. **Cross-User Read**: User B attempts `get(/users/userA)` -> DENIED (`uid != request.auth.uid`).
2. **Identity Spoofing on Create**: User A writes `/users/userA/trees/101` with `ownerUid: "userB"` -> DENIED.
3. **Unverified Email Write**: Unverified auth token attempts to create `/users/userA/trees/101` -> DENIED (`email_verified != true`).
4. **Shadow / Ghost Field Injection**: User A writes `/users/userA/trees/101` with extra `isAdmin: true` -> DENIED (`hasOnly`).
5. **ID Poisoning**: User A writes `/users/userA/trees/bad!id$long...` -> DENIED (`isValidId`).
6. **Timestamp Forgery**: User A creates tree with client-supplied `createdAt: "2020-01-01"` -> DENIED (`request.time`).
7. **Immutable Field Tampering**: User A updates tree changing `ownerUid` or `createdAt` -> DENIED.
8. **Orphan Subcollection Write**: User A writes `/users/userA/members/101` before `/users/userA` root doc exists -> DENIED (`exists` Master Gate).
9. **Terminal State Re-Open**: User A attempts to update an `arisanPeriod` where `existing().status == 'closed'` -> DENIED.
10. **Reversed Payment Tampering**: User A attempts to un-reverse an `arisanPayment` where `existing().isReversed == true` -> DENIED.
11. **Audit Log Tampering**: User A attempts `update` or `delete` on `/users/userA/auditLogs/101` -> DENIED.
12. **Value Poisoning / Oversized String**: User A updates `title` with a 5,000-char string (> 160 max) or invalid `visibility: "all"` -> DENIED.
