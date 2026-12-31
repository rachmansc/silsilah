# Security Specification — AkarKeluarga Firestore Rules

## 1. Data Invariants
1. **Strict Ownership, Cross-User Shared RBAC & PII Isolation**:
   - Every user root document `/users/{uid}` is readable/writable ONLY by its verified owner (`request.auth.uid == uid`).
   - Tree subcollections (`/users/{uid}/trees`, `/members`, `/relationships`, `/stories`, `/auditLogs`) are accessible by `uid` (Owner) OR by an email-verified collaborator whose deterministic `/workspaceAccess/{uid}_{request.auth.uid}` grant has `status == 'active'` and includes the target `familyTreeId` in `allowedTreeIds` (read), `editorTreeIds` (member/relationship/story write + audit append), or `adminTreeIds` (tree settings & collaborator/grant management).
   - Collaborator PII (`/users/{uid}/collaborators`) is isolated strictly to Owner and tree Admins (`hasTreeAdminAccess`) — Viewers and Editors cannot list or read other collaborators' email addresses.
   - Arisan collections remain strictly scoped to their verified Owner (`uid`).
2. **Master Gate & Instant Revocation**:
   - Every subcollection write under `/users/{uid}/*` verifies `exists(/databases/$(database)/documents/users/$(uid))` and enforces `incoming().ownerUid == uid`.
   - Subcollection collaborator access reads the request-constant `/workspaceAccess/{uid}_{request.auth.uid}` document. Removing a tree ID or setting `status: 'revoked'` immediately and synchronously revokes all read/write access across every tree subcollection.
3. **Subset Role Invariant on `/workspaceAccess/{accessId}`**:
   - `adminTreeIds ⊆ editorTreeIds ⊆ allowedTreeIds`, all bounded to `<= 50` positive numeric IDs.
   - Self-claiming by `memberUid` is strictly bounded:
     - Via `sourceRequestId`: permitted ONLY on initial document creation (`create`) when `/accessRequests/{sourceRequestId}` is `approved` for that exact `(targetOwnerUid, requesterUid, familyTreeId, approvedRole/requestedRole)`. Once revoked, the user can never re-claim from the historical request.
     - Via `sourceEmailGrantId`: permitted ONLY when `/treeEmailGrants/{sourceEmailGrantId}` is `active` and `memberEmail == request.auth.token.email.lower()`, adding at most that single authorized `familyTreeId` at its exact granted role.
4. **Immutable Audit Logs & Ledgers**: `auditLogs` and `arisanTransactions` are append-only (`allow update, delete: if false`).
5. **Terminal State Locking**: Once an `arisanPeriod` has `status == 'closed'`, an `arisanPayment` has `isReversed == true`, or an `accessRequest` is `approved`/`rejected`, it cannot be modified further.
6. **Temporal Integrity**: `createdAt` must equal `request.time` on create and remain immutable on update; `updatedAt` must equal `request.time` on create and update.
7. **Strict Schema Keys & Size Bounds**: Every `create` validates `hasAll` + `hasOnly`, every `update` validates `isValid[Entity](incoming())` + `affectedKeys().hasOnly(...)`, and every string and array has explicit `.size()` bounds.

## 2. The "Dirty Dozen" Attack Payloads (All MUST Return PERMISSION_DENIED)
1. **Cross-User Unauthorized Read**: User B attempts `get(/users/userA)` or `list(/users/userA/members)` without an active `/workspaceAccess/{userA}_{userB}` containing the queried `familyTreeId` -> DENIED.
2. **Viewer Write Escalation**: Approved `viewer` User B attempts to create/update `/users/userA/members/101` or delete `/users/userA/relationships/101` -> DENIED (`treeId` not in `editorTreeIds`).
3. **Editor/Viewer Collaborator PII Scraping**: Approved `viewer` or `editor` User B attempts to list `/users/userA/collaborators` -> DENIED (restricted to Owner and `adminTreeIds`).
4. **Admin Tree Archival Escalation**: Approved `admin` User B attempts to set `archivedAt` on `/users/userA/trees/101` -> DENIED (only Owner may modify `archivedAt`).
5. **Self-Claim Privilege Escalation**: Approved `viewer` User B attempts to create/update `/workspaceAccess/{userA}_{userB}` placing `familyTreeId` into `editorTreeIds` or `adminTreeIds`, or injecting an unauthorized `treeId` -> DENIED.
6. **Revoked User Re-Claim Attack**: Revoked User B (whose `/workspaceAccess/{userA}_{userB}` has `status: 'revoked'`) attempts to re-create or update `/workspaceAccess/{userA}_{userB}` using an old approved `sourceRequestId` or revoked `sourceEmailGrantId` -> DENIED.
7. **Unverified Email Spoofing**: User with `email_verified == false` attempts to read `/treeEmailGrants` or self-claim `/workspaceAccess` matching another user's email -> DENIED (`isVerifiedUser()`).
8. **Shadow / Ghost Field Injection**: User writes `/workspaceAccess/{userA}_{userB}` or `/users/userA/trees/101` with extra `isSuperAdmin: true` -> DENIED (`hasOnly`).
9. **ID Poisoning & Oversized Arrays**: User writes `/workspaceAccess/bad!id` or passes > 50 elements in `allowedTreeIds` -> DENIED (`isValidId`, `isValidTreeIdList`).
10. **Timestamp Forgery & Immutable Field Tampering**: Client supplies fake `createdAt` or attempts to alter `ownerUid`, `memberUid`, or `familyTreeId` on update -> DENIED.
11. **Terminal State Re-Open & Self-Approval**: Requester creates `/accessRequests/201` with `status: 'approved'` or `requestedRole: 'owner'`, or re-opens a closed `arisanPeriod` -> DENIED.
12. **Audit Log Tampering & Value Poisoning**: Any user attempts `update`/`delete` on `auditLogs`, or writes an oversized string (> max length) into any field -> DENIED.
