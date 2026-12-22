/**
 * TASKFLOW - Firebase Initialization, Authentication & Firestore Service
 * Uses modular Firebase SDK v11+.
 */

import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  browserLocalPersistence,
  setPersistence,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  onAuthStateChanged,
} from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  writeBatch,
  query,
  where,
  limit,
  onSnapshot,
  serverTimestamp,
} from 'firebase/firestore';

import provisionedConfig from './firebase-applet-config.json';

/**
 * ============================================================================
 * FIREBASE CONFIGURATION
 * ============================================================================
 * By default, TASKFLOW loads the active project configuration from
 * `firebase-applet-config.json`.
 *
 * To connect your own Firebase project manually, replace the placeholder values
 * below and set `USE_CUSTOM_CONFIG = true`:
 */
const USE_CUSTOM_CONFIG = false;

const CUSTOM_FIREBASE_CONFIG = {
  apiKey: 'YOUR_FIREBASE_API_KEY',
  authDomain: 'YOUR_PROJECT_ID.firebaseapp.com',
  projectId: 'YOUR_PROJECT_ID',
  storageBucket: 'YOUR_PROJECT_ID.firebasestorage.app',
  messagingSenderId: 'YOUR_MESSAGING_SENDER_ID',
  appId: 'YOUR_FIREBASE_APP_ID',
  // Leave empty if using the default `(default)` Firestore database:
  firestoreDatabaseId: '',
};

const firebaseConfig = USE_CUSTOM_CONFIG ? CUSTOM_FIREBASE_CONFIG : provisionedConfig;

// Initialize Firebase App (singleton guard)
const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

// Initialize Auth with local persistence
export const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.warn('Auth persistence setup notice:', err);
});

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Initialize Cloud Firestore (explicitly pass firestoreDatabaseId when configured)
export const db = firebaseConfig.firestoreDatabaseId
  ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
  : getFirestore(app);

// ----------------------------------------------------------------------------
// Constants & Default Preferences
// ----------------------------------------------------------------------------

export const DEFAULT_PREFERENCES = Object.freeze({
  inAppEnabled: true,
  browserEnabled: false,
  taskActivityEnabled: true,
  deadlineRemindersEnabled: true,
  overdueAlertsEnabled: true,
  theme: 'dark',
});

export const NOTIFICATION_TYPES = Object.freeze([
  'task_created',
  'task_updated',
  'task_completed',
  'task_deleted',
  'deadline_upcoming',
  'deadline_today',
  'deadline_overdue',
  'deadline_approaching',
  'subtask_completed',
  'subtasks_all_completed',
  'system_welcome',
  'system_profile_updated',
  'system_settings_updated',
]);

const ALLOWED_NOTIFICATION_TYPES = new Set(NOTIFICATION_TYPES);
const ID_REGEX = /^[a-zA-Z0-9_\-]+$/;
const OPTIONAL_ID_REGEX = /^([a-zA-Z0-9_\-]+)?$/;
const ALLOWED_PRIORITIES = new Set(['High', 'Medium', 'Low']);
const DUE_DATE_REGEX = /^(\d{4}-\d{2}-\d{2})?$/;
const MAX_SUBTASKS = 25;
const MAX_CATEGORY_LENGTH = 50;
export const DEFAULT_CATEGORY = 'General';

// ----------------------------------------------------------------------------
// Structured Firestore Error Handling & Startup Connection Check
// ----------------------------------------------------------------------------

export const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
});

export function handleFirestoreError(error, operationType, path) {
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration: Firestore client is offline.');
    }
  }
}

if (typeof window !== 'undefined') {
  testConnection();
}

// ----------------------------------------------------------------------------
// Friendly Authentication Error Mapping
// ----------------------------------------------------------------------------

export function getFriendlyAuthError(error) {
  const code = error?.code || '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact support.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password is too weak. Please use at least 6 characters.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not yet enabled in Firebase Console. Enable it under Authentication > Sign-in method, or use Continue with Google.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Please wait a moment before trying again.';
    case 'auth/network-request-failed':
      return 'Network error detected. Please check your internet connection and retry.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed before completing authentication.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in popup. Please allow popups for this site.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method.';
    default:
      return error?.message || 'Authentication failed. Please try again.';
  }
}

// ----------------------------------------------------------------------------
// User Profile Persistence (users/{userId})
// ----------------------------------------------------------------------------

async function ensureUserProfile(user, explicitName = '') {
  if (!user) return { isNewUser: false };
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);

  const rawName = (explicitName || user.displayName || user.email?.split('@')[0] || 'TaskFlow User').trim();
  const displayName = rawName.slice(0, 100) || 'TaskFlow User';
  const email = (user.email || 'user@taskflow.local').trim().slice(0, 254);

  let isNewUser = false;
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      isNewUser = true;
      await setDoc(userRef, {
        uid: user.uid,
        displayName,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const data = snap.data();
      if (data.displayName !== displayName || data.email !== email) {
        await updateDoc(userRef, {
          displayName,
          email,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  return { isNewUser };
}

export async function updateUserProfileName(user, newName) {
  if (!user) throw new Error('User must be authenticated to update profile.');
  const cleanName = String(newName ?? '').trim().slice(0, 100);
  if (cleanName.length < 1) {
    throw new Error('Display name cannot be empty.');
  }

  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);
  const email = (user.email || 'user@taskflow.local').trim().slice(0, 254);

  await updateProfile(user, { displayName: cleanName });

  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        displayName: cleanName,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(userRef, {
        displayName: cleanName,
        email,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }

  return cleanName;
}

// ----------------------------------------------------------------------------
// Authentication Actions
// ----------------------------------------------------------------------------

async function emitWelcomeNotification(user, displayName) {
  if (!user) return;
  const firstName = (displayName || user.displayName || 'there').trim().split(/\s+/)[0];
  try {
    await createNotification(user.uid, {
      notificationId: 'welcome',
      title: `Welcome to TASKFLOW, ${firstName}`,
      message:
        'Your workspace is ready. Create your first task, track approaching deadlines, and customize alerts in Settings.',
      type: 'system_welcome',
      relatedTaskId: '',
    });
  } catch (err) {
    console.warn('Welcome notification could not be created:', err);
  }
}

export async function registerWithEmail(name, email, password) {
  const cleanName = name.trim().slice(0, 100);
  const cleanEmail = email.trim();
  const credential = await createUserWithEmailAndPassword(auth, cleanEmail, password);
  if (cleanName) {
    await updateProfile(credential.user, { displayName: cleanName });
  }
  const { isNewUser } = await ensureUserProfile(credential.user, cleanName);
  if (isNewUser) {
    await emitWelcomeNotification(credential.user, cleanName);
  }
  return credential.user;
}

export async function loginWithEmail(email, password) {
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  await ensureUserProfile(credential.user);
  return credential.user;
}

export async function loginWithGoogle() {
  const credential = await signInWithPopup(auth, googleProvider);
  const { isNewUser } = await ensureUserProfile(credential.user);
  if (isNewUser) {
    await emitWelcomeNotification(credential.user, credential.user.displayName);
  }
  return credential.user;
}

export async function logoutUser() {
  await signOut(auth);
}

export function watchAuthState(callback) {
  return onAuthStateChanged(auth, callback);
}

// ----------------------------------------------------------------------------
// Task & Subtask Validation & Sanitization (Synced with firebase-blueprint.json)
// ----------------------------------------------------------------------------

function sanitizeSubtasks(rawSubtasks) {
  if (!Array.isArray(rawSubtasks)) return [];
  const cleaned = [];
  const seen = new Set();

  for (const item of rawSubtasks) {
    if (cleaned.length >= MAX_SUBTASKS) break;
    const title = String(item?.title ?? '').trim().slice(0, 120);
    if (!title) continue;
    let id = String(item?.id ?? '').trim().replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 64);
    if (!id || seen.has(id)) {
      id = `sub_${Date.now()}_${cleaned.length}`;
    }
    seen.add(id);
    cleaned.push({
      id,
      title,
      completed: Boolean(item?.completed),
    });
  }
  return cleaned;
}

function sanitizeCategory(rawCategory) {
  const clean = String(rawCategory ?? '').trim().slice(0, MAX_CATEGORY_LENGTH);
  return clean || DEFAULT_CATEGORY;
}

function sanitizeTaskPayload({ title, description = '', category = DEFAULT_CATEGORY, priority = 'Medium', dueDate = '', subtasks = [] }) {
  const cleanTitle = String(title ?? '').trim().slice(0, 150);
  if (!cleanTitle) {
    throw new Error('Task title is required.');
  }

  const cleanDescription = String(description ?? '').trim().slice(0, 2000);
  const cleanCategory = sanitizeCategory(category);
  const cleanPriority = ALLOWED_PRIORITIES.has(priority) ? priority : 'Medium';
  const cleanDueDate = String(dueDate ?? '').trim();

  if (!DUE_DATE_REGEX.test(cleanDueDate)) {
    throw new Error('Due date must be formatted as YYYY-MM-DD.');
  }

  return {
    title: cleanTitle,
    description: cleanDescription,
    category: cleanCategory,
    priority: cleanPriority,
    dueDate: cleanDueDate,
    subtasks: sanitizeSubtasks(subtasks),
  };
}

// ----------------------------------------------------------------------------
// Firestore Task CRUD & Real-Time Synchronization
// Collection Path: users/{userId}/tasks/{taskId}
// ----------------------------------------------------------------------------

export function subscribeToTasks(userId, onData, onError) {
  if (!userId) return () => {};
  const tasksPath = `users/${userId}/tasks`;
  const tasksQuery = query(
    collection(db, 'users', userId, 'tasks'),
    where('userId', '==', userId),
    limit(200)
  );

  return onSnapshot(
    tasksQuery,
    (snapshot) => {
      const tasks = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          id: docSnap.id,
          userId: data.userId,
          title: data.title || '',
          description: data.description || '',
          category: sanitizeCategory(data.category),
          priority: data.priority || 'Medium',
          dueDate: data.dueDate || '',
          completed: Boolean(data.completed),
          subtasks: sanitizeSubtasks(data.subtasks),
          createdAt: data.createdAt?.toDate ? data.createdAt.toDate() : null,
          updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate() : null,
        };
      });
      onData(tasks);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, tasksPath);
      } catch (wrappedErr) {
        if (onError) onError(wrappedErr);
      }
    }
  );
}

export async function createTask(userId, taskInput) {
  if (!userId) throw new Error('User must be authenticated to create tasks.');
  const tasksPath = `users/${userId}/tasks`;
  const clean = sanitizeTaskPayload(taskInput);

  try {
    const docRef = await addDoc(collection(db, 'users', userId, 'tasks'), {
      userId,
      title: clean.title,
      description: clean.description,
      category: clean.category,
      priority: clean.priority,
      dueDate: clean.dueDate,
      completed: false,
      subtasks: clean.subtasks,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, tasksPath);
  }
}

export async function updateTask(userId, taskId, taskInput) {
  if (!userId || !taskId) throw new Error('Missing user or task identifier.');
  const taskPath = `users/${userId}/tasks/${taskId}`;
  const clean = sanitizeTaskPayload(taskInput);

  try {
    await updateDoc(doc(db, 'users', userId, 'tasks', taskId), {
      title: clean.title,
      description: clean.description,
      category: clean.category,
      priority: clean.priority,
      dueDate: clean.dueDate,
      completed: Boolean(taskInput.completed),
      subtasks: clean.subtasks,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, taskPath);
  }
}

export async function updateTaskSubtasks(userId, taskId, subtasks) {
  if (!userId || !taskId) throw new Error('Missing user or task identifier.');
  const taskPath = `users/${userId}/tasks/${taskId}`;
  const cleanSubtasks = sanitizeSubtasks(subtasks);

  try {
    await updateDoc(doc(db, 'users', userId, 'tasks', taskId), {
      subtasks: cleanSubtasks,
      updatedAt: serverTimestamp(),
    });
    return cleanSubtasks;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, taskPath);
  }
}

export async function toggleTaskCompletion(userId, taskId, completed) {
  if (!userId || !taskId) throw new Error('Missing user or task identifier.');
  const taskPath = `users/${userId}/tasks/${taskId}`;

  try {
    await updateDoc(doc(db, 'users', userId, 'tasks', taskId), {
      completed: Boolean(completed),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, taskPath);
  }
}

export async function deleteTask(userId, taskId) {
  if (!userId || !taskId) throw new Error('Missing user or task identifier.');
  const taskPath = `users/${userId}/tasks/${taskId}`;

  try {
    await deleteDoc(doc(db, 'users', userId, 'tasks', taskId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, taskPath);
  }
}

// ----------------------------------------------------------------------------
// Firestore Notification CRUD & Real-Time Synchronization
// Collection Path: users/{userId}/notifications/{notificationId}
// ----------------------------------------------------------------------------

function sanitizeNotificationId(rawId) {
  const cleaned = String(rawId ?? '').trim().replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  return cleaned && ID_REGEX.test(cleaned) ? cleaned : '';
}

function sanitizeNotificationPayload({ title, message, type, relatedTaskId = '' }) {
  const cleanTitle = String(title ?? '').trim().slice(0, 150);
  const cleanMessage = String(message ?? '').trim().slice(0, 500);
  const cleanType = ALLOWED_NOTIFICATION_TYPES.has(type) ? type : 'system_settings_updated';
  const rawTaskId = String(relatedTaskId ?? '').trim().slice(0, 128);
  const cleanRelatedTaskId = OPTIONAL_ID_REGEX.test(rawTaskId) ? rawTaskId : '';

  if (!cleanTitle || !cleanMessage) {
    throw new Error('Notification title and message are required.');
  }

  return {
    title: cleanTitle,
    message: cleanMessage,
    type: cleanType,
    relatedTaskId: cleanRelatedTaskId,
  };
}

export function subscribeToNotifications(userId, onData, onError) {
  if (!userId) return () => {};
  const notifPath = `users/${userId}/notifications`;
  const notifQuery = query(
    collection(db, 'users', userId, 'notifications'),
    where('userId', '==', userId),
    limit(150)
  );

  return onSnapshot(
    notifQuery,
    (snapshot) => {
      const notifications = snapshot.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          notificationId: data.notificationId || docSnap.id,
          userId: data.userId,
          title: data.title || '',
          message: data.message || '',
          type: ALLOWED_NOTIFICATION_TYPES.has(data.type) ? data.type : 'system_settings_updated',
          relatedTaskId: data.relatedTaskId || '',
          isRead: Boolean(data.isRead),
          createdAt: data.createdAt?.toDate ? data.createdAt.toDate() : null,
        };
      });
      // Sort chronologically newest first client-side (avoids composite index requirement)
      notifications.sort((a, b) => {
        const aMs = a.createdAt ? a.createdAt.getTime() : Date.now();
        const bMs = b.createdAt ? b.createdAt.getTime() : Date.now();
        return bMs - aMs;
      });
      onData(notifications);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, notifPath);
      } catch (wrappedErr) {
        if (onError) onError(wrappedErr);
      }
    }
  );
}

/**
 * Create a notification. If `notificationId` is provided, checks existence first
 * to guarantee duplicate prevention for events like welcome/deadline reminders.
 * Returns { created: boolean, notificationId: string }.
 */
export async function createNotification(userId, input) {
  if (!userId) throw new Error('User must be authenticated to create notifications.');
  const clean = sanitizeNotificationPayload(input);
  const customId = input.notificationId ? sanitizeNotificationId(input.notificationId) : '';
  const colRef = collection(db, 'users', userId, 'notifications');
  const notifRef = customId ? doc(colRef, customId) : doc(colRef);
  const notifId = notifRef.id;
  const notifPath = `users/${userId}/notifications/${notifId}`;

  try {
    if (customId) {
      const existingSnap = await getDoc(notifRef);
      if (existingSnap.exists()) {
        return { created: false, notificationId: notifId };
      }
    }

    await setDoc(notifRef, {
      notificationId: notifId,
      userId,
      title: clean.title,
      message: clean.message,
      type: clean.type,
      relatedTaskId: clean.relatedTaskId,
      isRead: false,
      createdAt: serverTimestamp(),
    });

    return { created: true, notificationId: notifId };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, notifPath);
  }
}

export async function markNotificationRead(userId, notificationId, isRead = true) {
  if (!userId || !notificationId) throw new Error('Missing user or notification identifier.');
  const notifPath = `users/${userId}/notifications/${notificationId}`;

  try {
    await updateDoc(doc(db, 'users', userId, 'notifications', notificationId), {
      isRead: Boolean(isRead),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, notifPath);
  }
}

export async function markAllNotificationsRead(userId, notifications) {
  if (!userId) return 0;
  const unread = (notifications || []).filter((n) => !n.isRead);
  if (unread.length === 0) return 0;

  const notifPath = `users/${userId}/notifications`;
  try {
    const CHUNK = 400;
    for (let i = 0; i < unread.length; i += CHUNK) {
      const batch = writeBatch(db);
      unread.slice(i, i + CHUNK).forEach((n) => {
        batch.update(doc(db, 'users', userId, 'notifications', n.notificationId), {
          isRead: true,
        });
      });
      await batch.commit();
    }
    return unread.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, notifPath);
  }
}

export async function deleteNotification(userId, notificationId) {
  if (!userId || !notificationId) throw new Error('Missing user or notification identifier.');
  const notifPath = `users/${userId}/notifications/${notificationId}`;

  try {
    await deleteDoc(doc(db, 'users', userId, 'notifications', notificationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, notifPath);
  }
}

export async function clearAllNotifications(userId, notifications) {
  if (!userId) return 0;
  const items = notifications || [];
  if (items.length === 0) return 0;

  const notifPath = `users/${userId}/notifications`;
  try {
    const CHUNK = 400;
    for (let i = 0; i < items.length; i += CHUNK) {
      const batch = writeBatch(db);
      items.slice(i, i + CHUNK).forEach((n) => {
        batch.delete(doc(db, 'users', userId, 'notifications', n.notificationId));
      });
      await batch.commit();
    }
    return items.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, notifPath);
  }
}

// ----------------------------------------------------------------------------
// Per-User Notification & Appearance Preferences
// Document Path: users/{userId}/settings/preferences
// ----------------------------------------------------------------------------

function normalizePreferences(data) {
  if (!data) return { ...DEFAULT_PREFERENCES };
  return {
    inAppEnabled: data.inAppEnabled !== undefined ? Boolean(data.inAppEnabled) : DEFAULT_PREFERENCES.inAppEnabled,
    browserEnabled: data.browserEnabled !== undefined ? Boolean(data.browserEnabled) : DEFAULT_PREFERENCES.browserEnabled,
    taskActivityEnabled:
      data.taskActivityEnabled !== undefined ? Boolean(data.taskActivityEnabled) : DEFAULT_PREFERENCES.taskActivityEnabled,
    deadlineRemindersEnabled:
      data.deadlineRemindersEnabled !== undefined
        ? Boolean(data.deadlineRemindersEnabled)
        : DEFAULT_PREFERENCES.deadlineRemindersEnabled,
    overdueAlertsEnabled:
      data.overdueAlertsEnabled !== undefined ? Boolean(data.overdueAlertsEnabled) : DEFAULT_PREFERENCES.overdueAlertsEnabled,
    theme: data.theme === 'light' ? 'light' : 'dark',
  };
}

export function subscribeToPreferences(userId, onData, onError) {
  if (!userId) return () => {};
  const prefPath = `users/${userId}/settings/preferences`;
  const prefRef = doc(db, 'users', userId, 'settings', 'preferences');

  return onSnapshot(
    prefRef,
    (snapshot) => {
      onData(snapshot.exists() ? normalizePreferences(snapshot.data()) : { ...DEFAULT_PREFERENCES });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, prefPath);
      } catch (wrappedErr) {
        if (onError) onError(wrappedErr);
      }
    }
  );
}

export async function getUserPreferences(userId) {
  if (!userId) return { ...DEFAULT_PREFERENCES };
  const prefPath = `users/${userId}/settings/preferences`;
  try {
    const snap = await getDoc(doc(db, 'users', userId, 'settings', 'preferences'));
    return snap.exists() ? normalizePreferences(snap.data()) : { ...DEFAULT_PREFERENCES };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, prefPath);
  }
}

export async function saveUserPreferences(userId, prefsInput) {
  if (!userId) throw new Error('User must be authenticated to save settings.');
  const prefPath = `users/${userId}/settings/preferences`;
  const prefRef = doc(db, 'users', userId, 'settings', 'preferences');
  const clean = normalizePreferences(prefsInput);

  try {
    const snap = await getDoc(prefRef);
    const payload = {
      userId,
      inAppEnabled: clean.inAppEnabled,
      browserEnabled: clean.browserEnabled,
      taskActivityEnabled: clean.taskActivityEnabled,
      deadlineRemindersEnabled: clean.deadlineRemindersEnabled,
      overdueAlertsEnabled: clean.overdueAlertsEnabled,
      theme: clean.theme,
      updatedAt: serverTimestamp(),
    };
    if (!snap.exists()) {
      await setDoc(prefRef, payload);
    } else {
      await updateDoc(prefRef, {
        inAppEnabled: clean.inAppEnabled,
        browserEnabled: clean.browserEnabled,
        taskActivityEnabled: clean.taskActivityEnabled,
        deadlineRemindersEnabled: clean.deadlineRemindersEnabled,
        overdueAlertsEnabled: clean.overdueAlertsEnabled,
        theme: clean.theme,
        updatedAt: serverTimestamp(),
      });
    }
    return clean;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, prefPath);
  }
}
