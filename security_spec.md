# TASKFLOW Security Specification (Phase 0: Payload-First TDD)

## 1. Data Invariants

1. **Strict Ownership Isolation**: Every document under `/users/{userId}` and `/users/{userId}/tasks/{taskId}` is readable and writable exclusively when `request.auth != null && request.auth.uid == userId`.
2. **Identity Binding**: `UserProfile.uid` and `Task.userId` must strictly match `request.auth.uid` and the `{userId}` path wildcard on creation, and remain immutable on updates.
3. **Temporal Integrity**: `createdAt` must equal `request.time` on creation and remain immutable forever. `updatedAt` must equal `request.time` on both creation and update.
4. **Schema & Bounds Enforcement**: No shadow/extra fields are allowed (`hasAll` + `hasOnly` on create; `affectedKeys().hasOnly` on update). All strings enforce explicit `.size()` bounds and enum/regex checks.
5. **Path Hardening**: Document IDs (`userId`, `taskId`) must satisfy `^[a-zA-Z0-9_\-]+$` and length `<= 128`.
6. **Query Enforcement**: `allow list` on `/users/{userId}/tasks` explicitly checks `resource.data.userId == request.auth.uid`, preventing unfiltered scraping.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Unauthenticated Task Create**: `auth = null` attempting to write `/users/u1/tasks/t1`.
2. **Cross-User Task Read (`get`)**: `auth.uid = "attacker"` reading `/users/victim/tasks/t1`.
3. **Cross-User Task List (`list`)**: `auth.uid = "attacker"` listing `/users/victim/tasks` without owning `victim`.
4. **Identity Spoofing on Create**: `auth.uid = "u1"` creating `/users/u1/tasks/t1` with `userId: "u2"`.
5. **Shadow / Ghost Field Injection**: `auth.uid = "u1"` creating a task with an unexpected `isAdmin: true` or `role: "superuser"` field.
6. **Priority Enum Bypass**: `auth.uid = "u1"` creating or updating a task with `priority: "Critical"`.
7. **Title Overflow (Resource Poisoning)**: `auth.uid = "u1"` creating a task with a 500-character `title` (`> 150`).
8. **Empty Title Bypass**: `auth.uid = "u1"` creating a task with `title: ""`.
9. **Malformed Due Date**: `auth.uid = "u1"` setting `dueDate: "next tuesday"` (violates `^(\d{4}-\d{2}-\d{2})?$`).
10. **Immutable `createdAt` / `userId` Tampering**: `auth.uid = "u1"` updating a task and modifying `createdAt` or `userId`.
11. **Client-Forged `updatedAt`**: `auth.uid = "u1"` updating a task with a past timestamp instead of `request.time`.
12. **PII Leak on User Profile**: `auth.uid = "attacker"` reading `/users/victim` containing `email`.
