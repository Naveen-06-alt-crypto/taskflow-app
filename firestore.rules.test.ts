/**
 * Phase 0 & Notification Center Security Rules Specification Tests (TASKFLOW)
 * Verifies that all adversarial payloads are rejected (PERMISSION_DENIED)
 * against firestore.rules for tasks, notifications, profiles, and preferences.
 */

export interface SecurityTestCase {
  name: string;
  actorUid: string | null;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'ALLOW' | 'PERMISSION_DENIED';
}

export const dirtyDozenCases: SecurityTestCase[] = [
  {
    name: '1. Unauthenticated task create',
    actorUid: null,
    operation: 'create',
    path: 'users/userA/tasks/task1',
    payload: { userId: 'userA', title: 'Test', description: '', priority: 'Medium', dueDate: '2026-12-20', completed: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Cross-user task get',
    actorUid: 'attacker',
    operation: 'get',
    path: 'users/userA/tasks/task1',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. Cross-user task list',
    actorUid: 'attacker',
    operation: 'list',
    path: 'users/userA/tasks',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Identity spoofing on create',
    actorUid: 'userA',
    operation: 'create',
    path: 'users/userA/tasks/task2',
    payload: { userId: 'userB', title: 'Spoof', description: '', priority: 'High', dueDate: '2026-12-20', completed: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Shadow field injection on create',
    actorUid: 'userA',
    operation: 'create',
    path: 'users/userA/tasks/task3',
    payload: { userId: 'userA', title: 'Shadow', description: '', priority: 'Low', dueDate: '', completed: false, isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Invalid priority enum',
    actorUid: 'userA',
    operation: 'create',
    path: 'users/userA/tasks/task4',
    payload: { userId: 'userA', title: 'Invalid Prio', description: '', priority: 'Critical', dueDate: '', completed: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. Title overflow (> 150 chars)',
    actorUid: 'userA',
    operation: 'create',
    path: 'users/userA/tasks/task5',
    payload: { userId: 'userA', title: 'A'.repeat(151), description: '', priority: 'Medium', dueDate: '', completed: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Empty title bypass',
    actorUid: 'userA',
    operation: 'create',
    path: 'users/userA/tasks/task6',
    payload: { userId: 'userA', title: '', description: '', priority: 'Medium', dueDate: '', completed: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Malformed dueDate format',
    actorUid: 'userA',
    operation: 'create',
    path: 'users/userA/tasks/task7',
    payload: { userId: 'userA', title: 'Bad date', description: '', priority: 'Medium', dueDate: '12/20/2026', completed: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Immutable createdAt tampering on update',
    actorUid: 'userA',
    operation: 'update',
    path: 'users/userA/tasks/task1',
    payload: { createdAt: new Date(0) },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Client-forged updatedAt timestamp on update',
    actorUid: 'userA',
    operation: 'update',
    path: 'users/userA/tasks/task1',
    payload: { completed: true, updatedAt: new Date('2020-01-01') },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. PII leak on user profile get',
    actorUid: 'attacker',
    operation: 'get',
    path: 'users/userA',
    expected: 'PERMISSION_DENIED',
  },
];

export const notificationSecurityCases: SecurityTestCase[] = [
  {
    name: 'N1. Cross-user notification list',
    actorUid: 'attacker',
    operation: 'list',
    path: 'users/userA/notifications',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'N2. Cross-user notification delete',
    actorUid: 'attacker',
    operation: 'delete',
    path: 'users/userA/notifications/notif1',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'N3. Invalid notification type enum',
    actorUid: 'userA',
    operation: 'create',
    path: 'users/userA/notifications/notif2',
    payload: { notificationId: 'notif2', userId: 'userA', title: 'Bad', message: 'Body', type: 'fake_type', relatedTaskId: '', isRead: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'N4. Notification ID mismatch',
    actorUid: 'userA',
    operation: 'create',
    path: 'users/userA/notifications/notif3',
    payload: { notificationId: 'different', userId: 'userA', title: 'Mismatch', message: 'Body', type: 'task_created', relatedTaskId: '', isRead: false },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'N5. Mutating notification message on update (only isRead allowed)',
    actorUid: 'userA',
    operation: 'update',
    path: 'users/userA/notifications/notif1',
    payload: { message: 'Tampered', isRead: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'N6. Cross-user preferences read',
    actorUid: 'attacker',
    operation: 'get',
    path: 'users/userA/settings/preferences',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'N7. Arbitrary settings doc ID blocked',
    actorUid: 'userA',
    operation: 'create',
    path: 'users/userA/settings/other',
    payload: { userId: 'userA', inAppEnabled: true, browserEnabled: false, taskActivityEnabled: true, deadlineRemindersEnabled: true, overdueAlertsEnabled: true, theme: 'dark' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'N8. Unbounded subtasks array (> 25 items) blocked',
    actorUid: 'userA',
    operation: 'create',
    path: 'users/userA/tasks/task_subs',
    payload: {
      userId: 'userA',
      title: 'Too many subtasks',
      description: '',
      priority: 'Low',
      dueDate: '',
      completed: false,
      subtasks: Array.from({ length: 26 }, (_, i) => ({ id: `s${i}`, title: `Item ${i}`, completed: false })),
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'N9. Category overflow (> 50 chars) blocked',
    actorUid: 'userA',
    operation: 'create',
    path: 'users/userA/tasks/task_cat',
    payload: {
      userId: 'userA',
      title: 'Long category test',
      description: '',
      category: 'C'.repeat(51),
      priority: 'Medium',
      dueDate: '',
      completed: false,
    },
    expected: 'PERMISSION_DENIED',
  },
];
