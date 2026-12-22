/**
 * TASKFLOW — Application Controller
 * Handles Authentication UI, Protected Dashboard, Subtasks, Real-Time Task Sync,
 * Notification Center (Bell Dropdown + Dedicated Page), Settings & Preferences,
 * Browser Notification API Reminders, Theme Switching, and Toast Notifications.
 */

import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  DEFAULT_PREFERENCES,
  DEFAULT_CATEGORY,
  watchAuthState,
  registerWithEmail,
  loginWithEmail,
  loginWithGoogle,
  logoutUser,
  getFriendlyAuthError,
  updateUserProfileName,
  subscribeToTasks,
  createTask,
  updateTask,
  updateTaskSubtasks,
  toggleTaskCompletion,
  deleteTask,
  subscribeToNotifications,
  createNotification,
  markNotificationRead,
  markAllNotificationsRead,
  deleteNotification,
  clearAllNotifications,
  subscribeToPreferences,
  saveUserPreferences,
} from './firebase.js';

// ============================================================================
// Shared Utilities
// ============================================================================

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.setAttribute('role', 'status');

  const iconWrap = document.createElement('span');
  iconWrap.className = 'toast-icon';
  iconWrap.setAttribute('aria-hidden', 'true');

  if (type === 'success') {
    iconWrap.innerHTML =
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>';
  } else if (type === 'error') {
    iconWrap.innerHTML =
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" x2="9" y1="9" y2="15"/><line x1="9" x2="15" y1="9" y2="15"/></svg>';
  } else {
    iconWrap.innerHTML =
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>';
  }

  const msgSpan = document.createElement('span');
  msgSpan.className = 'toast-msg';
  msgSpan.textContent = message;

  toast.append(iconWrap, msgSpan);
  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('toast-exit');
    setTimeout(() => toast.remove(), 200);
  }, 3400);
}

function wirePasswordToggles() {
  document.querySelectorAll('[data-toggle-password]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-toggle-password');
      const input = document.getElementById(targetId);
      if (!input) return;
      const isPassword = input.type === 'password';
      input.type = isPassword ? 'text' : 'password';
      btn.setAttribute('aria-label', isPassword ? 'Hide password' : 'Show password');
    });
  });
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function setFieldError(inputId, errorId, message) {
  const input = document.getElementById(inputId);
  const errorEl = document.getElementById(errorId);
  if (input) {
    if (message) {
      input.setAttribute('aria-invalid', 'true');
    } else {
      input.removeAttribute('aria-invalid');
    }
  }
  if (errorEl) {
    errorEl.textContent = message || '';
  }
}

function setBannerAlert(bannerId, message) {
  const banner = document.getElementById(bannerId);
  if (!banner) return;
  if (!message) {
    banner.classList.add('hidden');
    banner.textContent = '';
    return;
  }
  banner.textContent = message;
  banner.classList.remove('hidden');
}

function getLocalISODate(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getDayDifferenceFromToday(isoDate) {
  if (!isoDate) return null;
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  const target = new Date(parts[0], parts[1] - 1, parts[2]);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function formatReadableDate(isoDate) {
  if (!isoDate) return 'No due date';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dateObj = new Date(y, m - 1, d);
  return dateObj.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatTimestampDate(dateObj) {
  if (!dateObj) return 'Just now';
  return dateObj.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

function formatRelativeTime(dateObj) {
  if (!dateObj) return 'Just now';
  const diffSec = Math.floor((Date.now() - dateObj.getTime()) / 1000);
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return dateObj.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function toISODate(year, monthIndex, day) {
  const d = new Date(year, monthIndex, day);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatSubtaskProgress(task) {
  const subtasks = Array.isArray(task?.subtasks) ? task.subtasks : [];
  if (subtasks.length === 0) return 'None';
  const done = subtasks.filter((s) => s.completed).length;
  const pct = Math.round((done / subtasks.length) * 100);
  return `${done}/${subtasks.length} (${pct}%)`;
}

function formatCreatedDateExport(dateObj) {
  if (!dateObj || Number.isNaN(dateObj.getTime())) return '';
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  const hh = String(dateObj.getHours()).padStart(2, '0');
  const mm = String(dateObj.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}

function escapeCSVCell(rawValue) {
  let str = String(rawValue ?? '');
  // Neutralize spreadsheet formula injection on untrusted text values
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildTasksCSV(tasks) {
  const headers = [
    'Task Title',
    'Description',
    'Category',
    'Priority',
    'Status',
    'Due Date',
    'Created Date',
    'Subtask Progress',
  ];

  const todayISO = getLocalISODate(0);
  const rows = tasks.map((task) => {
    const isOverdue = !task.completed && Boolean(task.dueDate) && task.dueDate < todayISO;
    const status = task.completed ? 'Completed' : isOverdue ? 'Overdue' : 'Pending';
    return [
      task.title || '',
      task.description || '',
      task.category || DEFAULT_CATEGORY,
      task.priority || 'Medium',
      status,
      task.dueDate || '',
      formatCreatedDateExport(task.createdAt),
      formatSubtaskProgress(task),
    ]
      .map(escapeCSVCell)
      .join(',');
  });

  return [headers.map(escapeCSVCell).join(','), ...rows].join('\r\n');
}

function triggerCSVDownload(tasks, filename) {
  const csvContent = `\uFEFF${buildTasksCSV(tasks)}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function generateTasksPDF(tasks, scopeLabel, user) {
  const docPdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'letter' });
  const pageWidth = docPdf.internal.pageSize.getWidth();
  const pageHeight = docPdf.internal.pageSize.getHeight();
  const marginX = 40;
  const generatedAt = new Date();
  const generatedLabel = generatedAt.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const todayISO = getLocalISODate(0);

  const total = tasks.length;
  const completed = tasks.filter((t) => t.completed).length;
  const pending = total - completed;
  const rate = total === 0 ? 0 : Math.round((completed / total) * 100);

  // Header Banner
  docPdf.setFillColor(11, 17, 32);
  docPdf.rect(0, 0, pageWidth, 86, 'F');
  docPdf.setFillColor(99, 102, 241);
  docPdf.rect(0, 82, pageWidth, 4, 'F');

  docPdf.setTextColor(248, 250, 252);
  docPdf.setFont('helvetica', 'bold');
  docPdf.setFontSize(22);
  docPdf.text('TASKFLOW', marginX, 40);

  docPdf.setFont('helvetica', 'normal');
  docPdf.setFontSize(11);
  docPdf.setTextColor(199, 210, 254);
  docPdf.text(`Task Report  ·  ${scopeLabel}`, marginX, 60);

  docPdf.setFontSize(9.5);
  docPdf.setTextColor(203, 213, 225);
  const rightMeta1 = `Generated: ${generatedLabel}`;
  const rightMeta2 = user?.email ? `Account: ${user.email}` : '';
  docPdf.text(rightMeta1, pageWidth - marginX, 40, { align: 'right' });
  if (rightMeta2) {
    docPdf.text(rightMeta2, pageWidth - marginX, 58, { align: 'right' });
  }

  // Summary KPI Cards
  const cardGap = 14;
  const usableWidth = pageWidth - marginX * 2;
  const cardWidth = (usableWidth - cardGap * 3) / 4;
  const cardY = 104;
  const cardH = 54;

  const kpis = [
    { label: 'Total Tasks', value: String(total), color: [15, 23, 42] },
    { label: 'Completed', value: String(completed), color: [4, 120, 87] },
    { label: 'Pending', value: String(pending), color: [180, 83, 9] },
    { label: 'Completion Rate', value: `${rate}%`, color: [79, 70, 229] },
  ];

  kpis.forEach((kpi, idx) => {
    const x = marginX + idx * (cardWidth + cardGap);
    docPdf.setFillColor(244, 246, 251);
    docPdf.setDrawColor(226, 232, 240);
    docPdf.roundedRect(x, cardY, cardWidth, cardH, 6, 6, 'FD');

    docPdf.setFont('helvetica', 'normal');
    docPdf.setFontSize(8.5);
    docPdf.setTextColor(100, 116, 139);
    docPdf.text(kpi.label, x + 12, cardY + 19);

    docPdf.setFont('helvetica', 'bold');
    docPdf.setFontSize(17);
    docPdf.setTextColor(kpi.color[0], kpi.color[1], kpi.color[2]);
    docPdf.text(kpi.value, x + 12, cardY + 42);
  });

  // Table Data
  const tableRows = tasks.map((task) => {
    const isOverdue = !task.completed && Boolean(task.dueDate) && task.dueDate < todayISO;
    const statusLabel = task.completed ? 'Completed' : isOverdue ? 'Overdue' : 'Pending';
    const descPreview = (task.description || '').trim();
    const titleCell = descPreview
      ? `${task.title}\n${descPreview.length > 140 ? `${descPreview.slice(0, 137)}...` : descPreview}`
      : task.title || '';

    return [
      titleCell,
      task.category || DEFAULT_CATEGORY,
      task.priority || 'Medium',
      statusLabel,
      task.dueDate || '—',
      formatSubtaskProgress(task),
    ];
  });

  if (tableRows.length === 0) {
    docPdf.setFont('helvetica', 'normal');
    docPdf.setFontSize(11);
    docPdf.setTextColor(100, 116, 139);
    docPdf.text('No tasks match the selected report scope.', marginX, cardY + cardH + 40);
  } else {
    autoTable(docPdf, {
      startY: cardY + cardH + 20,
      margin: { left: marginX, right: marginX, bottom: 44 },
      head: [['Task Title & Details', 'Category', 'Priority', 'Status', 'Due Date', 'Subtask Progress']],
      body: tableRows,
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        cellPadding: 7,
        textColor: [30, 41, 59],
        lineColor: [226, 232, 240],
        lineWidth: 0.5,
        valign: 'top',
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [248, 250, 252],
        fontStyle: 'bold',
        fontSize: 8.5,
        valign: 'middle',
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles: {
        0: { cellWidth: 290 },
        1: { cellWidth: 96 },
        2: { cellWidth: 72, halign: 'center' },
        3: { cellWidth: 76, halign: 'center' },
        4: { cellWidth: 82, halign: 'center' },
        5: { cellWidth: 'auto', halign: 'center' },
      },
      didParseCell(data) {
        if (data.section === 'body') {
          if (data.column.index === 2) {
            const val = data.cell.raw;
            if (val === 'High') data.cell.styles.textColor = [220, 38, 38];
            else if (val === 'Medium') data.cell.styles.textColor = [180, 83, 9];
            else data.cell.styles.textColor = [3, 105, 161];
            data.cell.styles.fontStyle = 'bold';
          } else if (data.column.index === 3) {
            const val = data.cell.raw;
            if (val === 'Completed') data.cell.styles.textColor = [4, 120, 87];
            else if (val === 'Overdue') data.cell.styles.textColor = [220, 38, 38];
            else data.cell.styles.textColor = [71, 85, 105];
            data.cell.styles.fontStyle = 'bold';
          }
        }
      },
    });
  }

  // Page Footers
  const pageCount = docPdf.getNumberOfPages();
  for (let i = 1; i <= pageCount; i += 1) {
    docPdf.setPage(i);
    docPdf.setDrawColor(226, 232, 240);
    docPdf.line(marginX, pageHeight - 30, pageWidth - marginX, pageHeight - 30);
    docPdf.setFont('helvetica', 'normal');
    docPdf.setFontSize(8);
    docPdf.setTextColor(100, 116, 139);
    docPdf.text('TASKFLOW Workspace Report', marginX, pageHeight - 17);
    docPdf.text(`Page ${i} of ${pageCount}`, pageWidth - marginX, pageHeight - 17, { align: 'right' });
  }

  const fileDate = getLocalISODate(0);
  docPdf.save(`taskflow-report-${fileDate}.pdf`);
}

// ============================================================================
// Theme Management (Dark / Light)
// ============================================================================

function getActiveTheme() {
  return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
}

function applyTheme(theme) {
  const normalized = theme === 'light' ? 'light' : 'dark';
  if (normalized === 'light') {
    document.documentElement.setAttribute('data-theme', 'light');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }

  try {
    localStorage.setItem('taskflow_theme', normalized);
  } catch {
    // ignore storage errors
  }

  document.querySelectorAll('.theme-icon-sun').forEach((el) => {
    el.classList.toggle('hidden', normalized === 'light');
  });
  document.querySelectorAll('.theme-icon-moon').forEach((el) => {
    el.classList.toggle('hidden', normalized === 'dark');
  });
  document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.themeChoice === normalized);
    btn.setAttribute('aria-pressed', String(btn.dataset.themeChoice === normalized));
  });
}

function wireThemeToggleButton(getPrefs, getUser) {
  const toggleBtn = document.getElementById('theme-toggle-btn');
  if (!toggleBtn) return;
  applyTheme(getActiveTheme());

  toggleBtn.addEventListener('click', async () => {
    const nextTheme = getActiveTheme() === 'light' ? 'dark' : 'light';
    applyTheme(nextTheme);
    const user = getUser();
    const prefs = getPrefs();
    if (user && prefs) {
      try {
        await saveUserPreferences(user.uid, { ...prefs, theme: nextTheme });
      } catch (err) {
        console.warn('Could not persist theme preference:', err);
      }
    }
  });
}

// ============================================================================
// Sidebar Drawer & User Account Helpers
// ============================================================================

function populateSidebarUser(user) {
  const avatarEl = document.getElementById('user-avatar');
  const nameEl = document.getElementById('user-display-name');
  const emailEl = document.getElementById('user-email');

  const displayName = user.displayName || user.email?.split('@')[0] || 'User';
  const initials =
    displayName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'U';

  if (avatarEl) avatarEl.textContent = initials;
  if (nameEl) nameEl.textContent = displayName;
  if (emailEl) emailEl.textContent = user.email || '';
}

function wireMobileSidebar() {
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  const openBtn = document.getElementById('menu-toggle-btn');
  const closeBtn = document.getElementById('sidebar-close-btn');

  const close = () => {
    sidebar?.classList.remove('open');
    backdrop?.classList.add('hidden');
  };

  openBtn?.addEventListener('click', () => {
    sidebar?.classList.add('open');
    backdrop?.classList.remove('hidden');
  });
  closeBtn?.addEventListener('click', close);
  backdrop?.addEventListener('click', close);

  return { close };
}

function updateSidebarUnreadBadge(unreadCount) {
  const badge = document.getElementById('sidebar-unread-badge');
  if (!badge) return;
  if (unreadCount > 0) {
    badge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }
}

// ============================================================================
// Notification Metadata, Icons, Preferences & Browser API
// ============================================================================

const NOTIFICATION_META = Object.freeze({
  task_created: {
    label: 'Task Created',
    category: 'tasks',
    tone: 'task',
    svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="M5 12h14"/></svg>',
  },
  task_updated: {
    label: 'Task Updated',
    category: 'tasks',
    tone: 'info',
    svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>',
  },
  task_completed: {
    label: 'Task Completed',
    category: 'tasks',
    tone: 'success',
    svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
  },
  task_deleted: {
    label: 'Task Deleted',
    category: 'tasks',
    tone: 'danger',
    svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>',
  },
  deadline_upcoming: {
    label: 'Upcoming Deadline',
    category: 'deadlines',
    tone: 'info',
    svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="4" rx="2"/><line x1="16" x2="16" y1="2" y2="6"/><line x1="8" x2="8" y1="2" y2="6"/><line x1="3" x2="21" y1="10" y2="10"/></svg>',
  },
  deadline_approaching: {
    label: 'Approaching Deadline',
    category: 'deadlines',
    tone: 'warning',
    svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
  },
  deadline_today: {
    label: 'Due Today',
    category: 'deadlines',
    tone: 'warning',
    svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" x2="12" y1="9" y2="13"/><line x1="12" x2="12.01" y1="17" y2="17"/></svg>',
  },
  deadline_overdue: {
    label: 'Overdue Task',
    category: 'deadlines',
    tone: 'danger',
    svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/></svg>',
  },
  subtask_completed: {
    label: 'Subtask Completed',
    category: 'subtasks',
    tone: 'task',
    svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 11 3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>',
  },
  subtasks_all_completed: {
    label: 'All Subtasks Done',
    category: 'subtasks',
    tone: 'success',
    svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/></svg>',
  },
  system_welcome: {
    label: 'Welcome',
    category: 'system',
    tone: 'success',
    svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>',
  },
  system_profile_updated: {
    label: 'Profile Updated',
    category: 'system',
    tone: 'info',
    svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  },
  system_settings_updated: {
    label: 'Settings Updated',
    category: 'system',
    tone: 'info',
    svg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
  },
});

function getNotificationMeta(type) {
  return NOTIFICATION_META[type] || NOTIFICATION_META.system_settings_updated;
}

function getStorageSet(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function saveStorageSet(key, set) {
  try {
    const arr = Array.from(set).slice(-300);
    localStorage.setItem(key, JSON.stringify(arr));
  } catch {
    // ignore storage quota errors
  }
}

function supportsBrowserNotifications() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

function showNativeBrowserNotification(userId, dedupeKey, title, body, relatedTaskId = '') {
  if (!supportsBrowserNotifications() || Notification.permission !== 'granted') return;

  const storageKey = `taskflow_browser_sent_${userId}`;
  const sent = getStorageSet(storageKey);
  if (sent.has(dedupeKey)) return;

  try {
    const notif = new Notification(title, {
      body,
      tag: dedupeKey,
    });
    notif.onclick = () => {
      window.focus();
      if (relatedTaskId) {
        window.location.href = `./index.html?taskId=${encodeURIComponent(relatedTaskId)}`;
      }
      notif.close();
    };
    sent.add(dedupeKey);
    saveStorageSet(storageKey, sent);
  } catch (err) {
    console.warn('Browser notification could not be displayed:', err);
  }
}

function shouldEmitNotification(prefs, type) {
  if (!prefs?.inAppEnabled) return false;
  if (
    type === 'task_created' ||
    type === 'task_updated' ||
    type === 'task_completed' ||
    type === 'task_deleted' ||
    type === 'subtask_completed' ||
    type === 'subtasks_all_completed'
  ) {
    return Boolean(prefs.taskActivityEnabled);
  }
  if (
    type === 'deadline_upcoming' ||
    type === 'deadline_approaching' ||
    type === 'deadline_today'
  ) {
    return Boolean(prefs.deadlineRemindersEnabled);
  }
  if (type === 'deadline_overdue') {
    return Boolean(prefs.overdueAlertsEnabled);
  }
  return true;
}

async function emitNotificationIfAllowed(userId, prefs, input) {
  if (!userId || !shouldEmitNotification(prefs, input.type)) {
    return { created: false };
  }
  try {
    return await createNotification(userId, input);
  } catch (err) {
    console.warn('Notification creation skipped:', err);
    return { created: false };
  }
}

// ============================================================================
// Authentication Pages (login.html & register.html)
// ============================================================================

function initLoginPage() {
  wirePasswordToggles();

  let isAuthenticating = false;
  watchAuthState((user) => {
    if (user && !isAuthenticating) {
      window.location.replace('./index.html');
    }
  });

  const form = document.getElementById('login-form');
  const emailInput = document.getElementById('login-email');
  const passwordInput = document.getElementById('login-password');
  const submitBtn = document.getElementById('login-submit-btn');
  const spinner = document.getElementById('login-spinner');
  const googleBtn = document.getElementById('google-auth-btn');

  const setLoading = (loading) => {
    submitBtn.disabled = loading;
    if (googleBtn) googleBtn.disabled = loading;
    spinner.classList.toggle('hidden', !loading);
  };

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    setBannerAlert('auth-alert', '');
    setFieldError('login-email', 'login-email-error', '');
    setFieldError('login-password', 'login-password-error', '');

    const email = emailInput.value.trim();
    const password = passwordInput.value;
    let valid = true;

    if (!email || !isValidEmail(email)) {
      setFieldError('login-email', 'login-email-error', 'Enter a valid email address.');
      valid = false;
    }
    if (!password) {
      setFieldError('login-password', 'login-password-error', 'Enter your password.');
      valid = false;
    }
    if (!valid) return;

    isAuthenticating = true;
    setLoading(true);
    try {
      await loginWithEmail(email, password);
      window.location.replace('./index.html');
    } catch (error) {
      isAuthenticating = false;
      setLoading(false);
      setBannerAlert('auth-alert', getFriendlyAuthError(error));
    }
  });

  googleBtn?.addEventListener('click', async () => {
    setBannerAlert('auth-alert', '');
    isAuthenticating = true;
    setLoading(true);
    try {
      await loginWithGoogle();
      window.location.replace('./index.html');
    } catch (error) {
      isAuthenticating = false;
      setLoading(false);
      setBannerAlert('auth-alert', getFriendlyAuthError(error));
    }
  });
}

function initRegisterPage() {
  wirePasswordToggles();

  let isAuthenticating = false;
  watchAuthState((user) => {
    if (user && !isAuthenticating) {
      window.location.replace('./index.html');
    }
  });

  const form = document.getElementById('register-form');
  const nameInput = document.getElementById('register-name');
  const emailInput = document.getElementById('register-email');
  const passwordInput = document.getElementById('register-password');
  const confirmInput = document.getElementById('register-confirm');
  const submitBtn = document.getElementById('register-submit-btn');
  const spinner = document.getElementById('register-spinner');
  const googleBtn = document.getElementById('google-auth-btn');

  const setLoading = (loading) => {
    submitBtn.disabled = loading;
    if (googleBtn) googleBtn.disabled = loading;
    spinner.classList.toggle('hidden', !loading);
  };

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    setBannerAlert('auth-alert', '');
    setFieldError('register-name', 'register-name-error', '');
    setFieldError('register-email', 'register-email-error', '');
    setFieldError('register-password', 'register-password-error', '');
    setFieldError('register-confirm', 'register-confirm-error', '');

    const name = nameInput.value.trim();
    const email = emailInput.value.trim();
    const password = passwordInput.value;
    const confirm = confirmInput.value;
    let valid = true;

    if (!name || name.length < 2) {
      setFieldError('register-name', 'register-name-error', 'Enter your full name (at least 2 characters).');
      valid = false;
    }
    if (!email || !isValidEmail(email)) {
      setFieldError('register-email', 'register-email-error', 'Enter a valid email address.');
      valid = false;
    }
    if (!password || password.length < 6) {
      setFieldError('register-password', 'register-password-error', 'Password must be at least 6 characters.');
      valid = false;
    }
    if (confirm !== password) {
      setFieldError('register-confirm', 'register-confirm-error', 'Passwords do not match.');
      valid = false;
    }
    if (!valid) return;

    isAuthenticating = true;
    setLoading(true);
    try {
      await registerWithEmail(name, email, password);
      window.location.replace('./index.html');
    } catch (error) {
      isAuthenticating = false;
      setLoading(false);
      setBannerAlert('auth-alert', getFriendlyAuthError(error));
    }
  });

  googleBtn?.addEventListener('click', async () => {
    setBannerAlert('auth-alert', '');
    isAuthenticating = true;
    setLoading(true);
    try {
      await loginWithGoogle();
      window.location.replace('./index.html');
    } catch (error) {
      isAuthenticating = false;
      setLoading(false);
      setBannerAlert('auth-alert', getFriendlyAuthError(error));
    }
  });
}

// ============================================================================
// Protected Dashboard Page (index.html)
// ============================================================================

function initDashboardPage() {
  const urlParams = new URLSearchParams(window.location.search);
  const pendingFocusTaskId = urlParams.get('taskId') || '';
  const initialViewParam = urlParams.get('view') === 'calendar' ? 'calendar' : 'all';
  const nowInit = new Date();

  const state = {
    user: null,
    tasks: [],
    notifications: [],
    preferences: { ...DEFAULT_PREFERENCES },
    tasksLoaded: false,
    notifsLoaded: false,
    prefsLoaded: false,
    loadingTasks: true,
    activeView: initialViewParam,
    searchQuery: '',
    statusFilter: 'all',
    priorityFilter: 'all',
    sortBy: 'dueAsc',
    calendarYear: nowInit.getFullYear(),
    calendarMonth: nowInit.getMonth(),
    selectedDateISO: getLocalISODate(0),
    editingTaskId: null,
    deletingTaskId: null,
    draftSubtasks: [],
    expandedTaskIds: new Set(),
    prevUnreadCount: null,
    focusTaskId: pendingFocusTaskId,
    reminderKeysInFlight: new Set(),
    reminderIntervalId: null,
    unsubscribeTasks: null,
    unsubscribeNotifs: null,
    unsubscribePrefs: null,
  };

  // DOM References
  const authGate = document.getElementById('auth-gate');
  const appShell = document.getElementById('app-shell');
  const mobileDrawer = wireMobileSidebar();

  const welcomeHeading = document.getElementById('welcome-heading');
  const currentDateEl = document.getElementById('current-date');
  const logoutBtn = document.getElementById('logout-btn');

  const searchInput = document.getElementById('search-input');
  const searchClearBtn = document.getElementById('search-clear-btn');
  const filterStatusSelect = document.getElementById('filter-status');
  const filterPrioritySelect = document.getElementById('filter-priority');
  const sortBySelect = document.getElementById('sort-by');

  const activeViewTitle = document.getElementById('active-view-title');
  const visibleTaskCount = document.getElementById('visible-task-count');
  const listFilterControls = document.getElementById('list-filter-controls');
  const taskBoardSection = document.getElementById('task-board-section');
  const taskSkeleton = document.getElementById('task-skeleton');
  const taskListEl = document.getElementById('task-list');
  const emptyStateEl = document.getElementById('empty-state');
  const emptyTitleEl = document.getElementById('empty-title');
  const emptyCopyEl = document.getElementById('empty-copy');
  const emptyActionBtn = document.getElementById('empty-action-btn');

  // Calendar View Elements
  const calendarViewSection = document.getElementById('calendar-view');
  const calendarMonthLabel = document.getElementById('calendar-month-label');
  const calendarPrevBtn = document.getElementById('calendar-prev-btn');
  const calendarTodayBtn = document.getElementById('calendar-today-btn');
  const calendarNextBtn = document.getElementById('calendar-next-btn');
  const calendarGridEl = document.getElementById('calendar-grid');
  const calendarSelectedDateLabel = document.getElementById('calendar-selected-date-label');
  const calendarSelectedDateCount = document.getElementById('calendar-selected-date-count');
  const calendarAddTaskBtn = document.getElementById('calendar-add-task-btn');
  const calendarDayListEl = document.getElementById('calendar-day-list');
  const calendarDayEmptyEl = document.getElementById('calendar-day-empty');
  const calendarDayEmptyBtn = document.getElementById('calendar-day-empty-btn');

  // Export Modals Elements
  const openExportCsvBtn = document.getElementById('open-export-csv-btn');
  const exportCsvModal = document.getElementById('export-csv-modal');
  const exportCsvClose = document.getElementById('export-csv-close');
  const exportCsvCancel = document.getElementById('export-csv-cancel');
  const exportCsvForm = document.getElementById('export-csv-form');
  const csvDateRangeFields = document.getElementById('csv-date-range-fields');
  const csvDateFromInput = document.getElementById('csv-date-from');
  const csvDateToInput = document.getElementById('csv-date-to');
  const csvExportPreview = document.getElementById('csv-export-preview');

  const openExportPdfBtn = document.getElementById('open-export-pdf-btn');
  const exportPdfModal = document.getElementById('export-pdf-modal');
  const exportPdfClose = document.getElementById('export-pdf-close');
  const exportPdfCancel = document.getElementById('export-pdf-cancel');
  const exportPdfForm = document.getElementById('export-pdf-form');
  const pdfFilteredLabel = document.getElementById('pdf-filtered-label');
  const pdfExportPreview = document.getElementById('pdf-export-preview');

  // KPI Elements
  const statTotal = document.getElementById('stat-total');
  const statCompleted = document.getElementById('stat-completed');
  const statPending = document.getElementById('stat-pending');
  const statOverdue = document.getElementById('stat-overdue');
  const statRate = document.getElementById('stat-rate');
  const progressBar = document.getElementById('completion-progressbar');
  const progressFill = document.getElementById('completion-progress-fill');

  // Notification Bell & Dropdown Elements
  const bellBtn = document.getElementById('notif-bell-btn');
  const bellBadge = document.getElementById('notif-bell-badge');
  const notifDropdown = document.getElementById('notif-dropdown');
  const notifDropdownUnread = document.getElementById('notif-dropdown-unread');
  const notifDropdownMarkAll = document.getElementById('notif-dropdown-mark-all');
  const notifDropdownList = document.getElementById('notif-dropdown-list');
  const notifDropdownEmpty = document.getElementById('notif-dropdown-empty');

  // Task Modal Elements
  const taskModal = document.getElementById('task-modal');
  const taskModalTitle = document.getElementById('task-modal-title');
  const taskModalClose = document.getElementById('task-modal-close');
  const taskModalCancel = document.getElementById('task-modal-cancel');
  const taskForm = document.getElementById('task-form');
  const taskTitleInput = document.getElementById('task-title-input');
  const taskDescInput = document.getElementById('task-desc-input');
  const taskCategoryInput = document.getElementById('task-category-input');
  const taskPriorityInput = document.getElementById('task-priority-input');
  const taskDueInput = document.getElementById('task-due-input');
  const titleCharCount = document.getElementById('title-char-count');
  const descCharCount = document.getElementById('desc-char-count');
  const taskSubmitBtn = document.getElementById('task-submit-btn');
  const taskSubmitSpinner = document.getElementById('task-submit-spinner');
  const taskSubmitLabel = document.getElementById('task-submit-label');

  // Subtasks Modal Elements
  const subtaskInput = document.getElementById('subtask-input');
  const addSubtaskBtn = document.getElementById('add-subtask-btn');
  const subtaskDraftList = document.getElementById('subtask-draft-list');
  const subtaskCountHint = document.getElementById('subtask-count-hint');

  // Delete Modal Elements
  const deleteModal = document.getElementById('delete-modal');
  const deleteModalClose = document.getElementById('delete-modal-close');
  const deleteCancelBtn = document.getElementById('delete-cancel-btn');
  const deleteConfirmBtn = document.getElementById('delete-confirm-btn');
  const deleteSpinner = document.getElementById('delete-spinner');
  const deleteTaskNameEl = document.getElementById('delete-task-name');

  wireThemeToggleButton(
    () => state.preferences,
    () => state.user
  );

  // Header Greeting & Date
  function renderHeaderInfo(user) {
    const now = new Date();
    const hour = now.getHours();
    let greeting = 'Good evening';
    if (hour < 12) greeting = 'Good morning';
    else if (hour < 18) greeting = 'Good afternoon';

    const displayName = user.displayName || user.email?.split('@')[0] || 'there';
    const firstName = displayName.trim().split(/\s+/)[0];

    welcomeHeading.textContent = `${greeting}, ${firstName}`;
    currentDateEl.textContent = now.toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });

    populateSidebarUser(user);
  }

  // Notification Dropdown Controls
  function closeNotifDropdown() {
    notifDropdown?.classList.add('hidden');
    bellBtn?.setAttribute('aria-expanded', 'false');
  }

  function toggleNotifDropdown() {
    const willOpen = notifDropdown?.classList.contains('hidden');
    if (willOpen) {
      notifDropdown.classList.remove('hidden');
      bellBtn?.setAttribute('aria-expanded', 'true');
      renderNotificationDropdown();
    } else {
      closeNotifDropdown();
    }
  }

  bellBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleNotifDropdown();
  });

  notifDropdown?.addEventListener('click', (e) => {
    e.stopPropagation();
  });

  document.addEventListener('click', () => {
    if (notifDropdown && !notifDropdown.classList.contains('hidden')) {
      closeNotifDropdown();
    }
  });

  notifDropdownMarkAll?.addEventListener('click', async () => {
    if (!state.user) return;
    notifDropdownMarkAll.disabled = true;
    try {
      const updated = await markAllNotificationsRead(state.user.uid, state.notifications);
      if (updated > 0) showToast(`Marked ${updated} notification${updated === 1 ? '' : 's'} as read.`, 'success');
    } catch (err) {
      console.error(err);
      showToast('Could not mark notifications as read.', 'error');
    }
  });

  function ringBell() {
    if (!bellBtn) return;
    bellBtn.classList.remove('ringing');
    // trigger reflow
    void bellBtn.offsetWidth;
    bellBtn.classList.add('ringing');
    setTimeout(() => bellBtn.classList.remove('ringing'), 800);
  }

  function renderNotificationDropdown() {
    const unreadCount = state.notifications.filter((n) => !n.isRead).length;

    if (unreadCount > 0) {
      bellBadge.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
      bellBadge.classList.remove('hidden');
    } else {
      bellBadge.classList.add('hidden');
    }

    updateSidebarUnreadBadge(unreadCount);

    if (state.prevUnreadCount !== null && unreadCount > state.prevUnreadCount) {
      ringBell();
    }
    state.prevUnreadCount = unreadCount;

    notifDropdownUnread.textContent = `${unreadCount} unread`;
    notifDropdownMarkAll.disabled = unreadCount === 0;

    const preview = state.notifications.slice(0, 8);
    if (preview.length === 0) {
      notifDropdownList.classList.add('hidden');
      notifDropdownList.innerHTML = '';
      notifDropdownEmpty.classList.remove('hidden');
      return;
    }

    notifDropdownEmpty.classList.add('hidden');
    notifDropdownList.classList.remove('hidden');

    const fragment = document.createDocumentFragment();
    preview.forEach((n) => {
      const meta = getNotificationMeta(n.type);
      const li = document.createElement('li');
      li.className = `notif-dropdown-item${n.isRead ? ' is-read' : ' is-unread'}`;
      li.setAttribute('role', 'button');
      li.tabIndex = 0;

      const iconDiv = document.createElement('span');
      iconDiv.className = `notif-icon tone-${meta.tone}`;
      iconDiv.setAttribute('aria-hidden', 'true');
      iconDiv.innerHTML = meta.svg;

      const contentDiv = document.createElement('div');
      contentDiv.className = 'notif-content';

      const titleLine = document.createElement('div');
      titleLine.className = 'notif-title-line';
      if (!n.isRead) {
        const dot = document.createElement('span');
        dot.className = 'notif-unread-indicator';
        dot.setAttribute('aria-hidden', 'true');
        titleLine.appendChild(dot);
      }
      const titleEl = document.createElement('span');
      titleEl.className = 'notif-item-title';
      titleEl.textContent = n.title;
      titleLine.appendChild(titleEl);

      const msgEl = document.createElement('p');
      msgEl.className = 'notif-item-message';
      msgEl.textContent = n.message;

      const metaEl = document.createElement('div');
      metaEl.className = 'notif-item-meta tabular-nums';
      metaEl.textContent = `${meta.label} · ${formatRelativeTime(n.createdAt)}`;

      contentDiv.append(titleLine, msgEl, metaEl);
      li.append(iconDiv, contentDiv);

      const handleActivate = async () => {
        closeNotifDropdown();
        if (!n.isRead && state.user) {
          try {
            await markNotificationRead(state.user.uid, n.notificationId, true);
          } catch (err) {
            console.warn(err);
          }
        }
        if (n.relatedTaskId) {
          focusTaskInDashboard(n.relatedTaskId);
        }
      };

      li.addEventListener('click', handleActivate);
      li.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleActivate();
        }
      });

      fragment.appendChild(li);
    });

    notifDropdownList.innerHTML = '';
    notifDropdownList.appendChild(fragment);
  }

  function focusTaskInDashboard(taskId) {
    if (!taskId) return;
    const exists = state.tasks.some((t) => t.id === taskId);
    if (!exists) {
      showToast('That task is no longer available.', 'info');
      return;
    }

    // Reset view & filters so the target task is definitely visible
    state.activeView = 'all';
    state.searchQuery = '';
    state.statusFilter = 'all';
    state.priorityFilter = 'all';
    searchInput.value = '';
    searchClearBtn.classList.add('hidden');
    filterStatusSelect.value = 'all';
    filterPrioritySelect.value = 'all';
    setActiveSidebarNav('all');

    requestAnimationFrame(() => {
      const targetRow = taskListEl.querySelector(`[data-task-id="${CSS.escape(taskId)}"]`);
      if (targetRow) {
        targetRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
        targetRow.classList.remove('is-highlighted');
        void targetRow.offsetWidth;
        targetRow.classList.add('is-highlighted');
        setTimeout(() => targetRow.classList.remove('is-highlighted'), 2300);
      }
    });
  }

  // Client-Side Scheduled Deadline Reminders (Duplicate-Free)
  async function evaluateDeadlineReminders() {
    if (!state.user || !state.tasksLoaded || !state.notifsLoaded || !state.prefsLoaded) return;

    const userId = state.user.uid;
    const existingNotifIds = new Set(state.notifications.map((n) => n.notificationId));
    const localReminderKey = `taskflow_reminders_${userId}`;
    const localSeen = getStorageSet(localReminderKey);

    for (const task of state.tasks) {
      if (task.completed || !task.dueDate) continue;
      const diffDays = getDayDifferenceFromToday(task.dueDate);
      if (diffDays === null) continue;

      let type = '';
      let title = '';
      let message = '';

      if (diffDays < 0) {
        type = 'deadline_overdue';
        title = `Overdue: ${task.title}`;
        const daysLate = Math.abs(diffDays);
        message = `This task was due ${daysLate} day${daysLate === 1 ? '' : 's'} ago (${formatReadableDate(task.dueDate)}).`;
      } else if (diffDays === 0) {
        type = 'deadline_today';
        title = `Due today: ${task.title}`;
        message = `Your task is scheduled for completion today (${formatReadableDate(task.dueDate)}).`;
      } else if (diffDays === 1) {
        type = 'deadline_approaching';
        title = `Approaching deadline: ${task.title}`;
        message = `Due tomorrow (${formatReadableDate(task.dueDate)}). Priority: ${task.priority}.`;
      } else if (diffDays <= 7) {
        type = 'deadline_upcoming';
        title = `Upcoming deadline: ${task.title}`;
        message = `Due in ${diffDays} days (${formatReadableDate(task.dueDate)}).`;
      } else {
        continue;
      }

      const reminderKey = `${type}_${task.id}_${task.dueDate}`;

      // Respect category preference for browser notifications
      const allowBrowserCategory =
        type === 'deadline_overdue'
          ? state.preferences.overdueAlertsEnabled
          : state.preferences.deadlineRemindersEnabled;

      if (
        state.preferences.browserEnabled &&
        allowBrowserCategory &&
        (type === 'deadline_overdue' || type === 'deadline_today' || type === 'deadline_approaching')
      ) {
        showNativeBrowserNotification(userId, reminderKey, title, message, task.id);
      }

      if (
        !shouldEmitNotification(state.preferences, type) ||
        existingNotifIds.has(reminderKey) ||
        localSeen.has(reminderKey) ||
        state.reminderKeysInFlight.has(reminderKey)
      ) {
        continue;
      }

      state.reminderKeysInFlight.add(reminderKey);
      try {
        await createNotification(userId, {
          notificationId: reminderKey,
          title,
          message,
          type,
          relatedTaskId: task.id,
        });
        localSeen.add(reminderKey);
        saveStorageSet(localReminderKey, localSeen);
      } catch (err) {
        console.warn('Deadline reminder skipped:', err);
      } finally {
        state.reminderKeysInFlight.delete(reminderKey);
      }
    }
  }

  // Task Classification Helpers
  function isTaskOverdue(task, todayISO) {
    return !task.completed && Boolean(task.dueDate) && task.dueDate < todayISO;
  }

  function isTaskToday(task, todayISO) {
    return Boolean(task.dueDate) && task.dueDate === todayISO;
  }

  function isTaskUpcoming(task, todayISO) {
    return !task.completed && Boolean(task.dueDate) && task.dueDate > todayISO;
  }

  // KPI Metrics & Sidebar Counts
  function updateMetrics() {
    const todayISO = getLocalISODate(0);
    const total = state.tasks.length;
    const completed = state.tasks.filter((t) => t.completed).length;
    const pending = total - completed;
    const overdue = state.tasks.filter((t) => isTaskOverdue(t, todayISO)).length;
    const todayCount = state.tasks.filter((t) => isTaskToday(t, todayISO)).length;
    const upcomingCount = state.tasks.filter((t) => isTaskUpcoming(t, todayISO)).length;
    const rate = total === 0 ? 0 : Math.round((completed / total) * 100);

    statTotal.textContent = String(total);
    statCompleted.textContent = String(completed);
    statPending.textContent = String(pending);
    statOverdue.textContent = String(overdue);
    statRate.textContent = `${rate}%`;
    progressBar.setAttribute('aria-valuenow', String(rate));
    progressFill.style.width = `${rate}%`;

    document.getElementById('nav-count-all').textContent = String(total);
    document.getElementById('nav-count-today').textContent = String(todayCount);
    document.getElementById('nav-count-upcoming').textContent = String(upcomingCount);
    document.getElementById('nav-count-completed').textContent = String(completed);
    document.getElementById('nav-count-overdue').textContent = String(overdue);

    document.getElementById('nav-count-high').textContent = String(
      state.tasks.filter((t) => !t.completed && t.priority === 'High').length
    );
    document.getElementById('nav-count-medium').textContent = String(
      state.tasks.filter((t) => !t.completed && t.priority === 'Medium').length
    );
    document.getElementById('nav-count-low').textContent = String(
      state.tasks.filter((t) => !t.completed && t.priority === 'Low').length
    );
  }

  // Filter & Sort Pipeline
  function getFilteredAndSortedTasks() {
    const todayISO = getLocalISODate(0);
    const queryText = state.searchQuery.trim().toLowerCase();

    const filtered = state.tasks.filter((task) => {
      if (state.activeView === 'today' && !isTaskToday(task, todayISO)) return false;
      if (state.activeView === 'upcoming' && !isTaskUpcoming(task, todayISO)) return false;
      if (state.activeView === 'completed' && !task.completed) return false;
      if (state.activeView === 'overdue' && !isTaskOverdue(task, todayISO)) return false;

      if (state.statusFilter === 'pending' && task.completed) return false;
      if (state.statusFilter === 'completed' && !task.completed) return false;
      if (state.statusFilter === 'overdue' && !isTaskOverdue(task, todayISO)) return false;

      if (state.priorityFilter !== 'all' && task.priority !== state.priorityFilter) return false;

      if (queryText) {
        const subText = (task.subtasks || []).map((s) => s.title).join(' ');
        const haystack = `${task.title} ${task.description} ${task.category || ''} ${subText}`.toLowerCase();
        if (!haystack.includes(queryText)) return false;
      }

      return true;
    });

    const priorityWeight = { High: 3, Medium: 2, Low: 1 };

    filtered.sort((a, b) => {
      if (state.sortBy === 'dueAsc') {
        if (!a.dueDate && !b.dueDate) return 0;
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
        return (priorityWeight[b.priority] || 0) - (priorityWeight[a.priority] || 0);
      }
      if (state.sortBy === 'dueDesc') {
        if (!a.dueDate && !b.dueDate) return 0;
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        return b.dueDate.localeCompare(a.dueDate);
      }
      if (state.sortBy === 'priorityDesc') {
        const diff = (priorityWeight[b.priority] || 0) - (priorityWeight[a.priority] || 0);
        if (diff !== 0) return diff;
        if (!a.dueDate && !b.dueDate) return 0;
        if (!a.dueDate) return 1;
        if (!b.dueDate) return -1;
        return a.dueDate.localeCompare(b.dueDate);
      }
      const aTime = a.createdAt ? a.createdAt.getTime() : Date.now();
      const bTime = b.createdAt ? b.createdAt.getTime() : Date.now();
      return bTime - aTime;
    });

    return filtered;
  }

  // Render Task Row DOM Element (with optional expandable Subtasks)
  function createTaskElement(task, todayISO, tomorrowISO) {
    const li = document.createElement('li');
    li.className = `task-row${task.completed ? ' is-completed' : ''}`;
    li.dataset.taskId = task.id;

    const mainDiv = document.createElement('div');
    mainDiv.className = 'task-row-main';

    const checkBtn = document.createElement('button');
    checkBtn.type = 'button';
    checkBtn.className = 'task-check-btn';
    checkBtn.setAttribute('role', 'checkbox');
    checkBtn.setAttribute('aria-checked', String(task.completed));
    checkBtn.setAttribute(
      'aria-label',
      task.completed ? `Mark "${task.title}" as pending` : `Mark "${task.title}" as completed`
    );
    checkBtn.innerHTML =
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';

    checkBtn.addEventListener('click', async () => {
      checkBtn.disabled = true;
      try {
        const nextStatus = !task.completed;
        await toggleTaskCompletion(state.user.uid, task.id, nextStatus);
        showToast(
          nextStatus ? 'Task marked as completed.' : 'Task reopened as pending.',
          'success'
        );

        await emitNotificationIfAllowed(state.user.uid, state.preferences, {
          title: nextStatus ? `Completed: ${task.title}` : `Reopened: ${task.title}`,
          message: nextStatus
            ? 'Great work! This task has been marked complete.'
            : 'This task was moved back to pending.',
          type: nextStatus ? 'task_completed' : 'task_updated',
          relatedTaskId: task.id,
        });
      } catch (err) {
        console.error(err);
        showToast('Could not update task status. Please try again.', 'error');
      } finally {
        checkBtn.disabled = false;
      }
    });

    const contentDiv = document.createElement('div');
    contentDiv.className = 'task-content';

    const titleEl = document.createElement('p');
    titleEl.className = 'task-title';
    titleEl.textContent = task.title;
    contentDiv.appendChild(titleEl);

    if (task.description) {
      const descEl = document.createElement('p');
      descEl.className = 'task-desc';
      descEl.textContent = task.description;
      contentDiv.appendChild(descEl);
    }

    // Metadata Row
    const metaDiv = document.createElement('div');
    metaDiv.className = 'task-meta';

    const prioSpan = document.createElement('span');
    prioSpan.className = `meta-priority ${task.priority.toLowerCase()}`;
    const prioDot = document.createElement('span');
    prioDot.className = `priority-marker ${task.priority.toLowerCase()}`;
    prioDot.setAttribute('aria-hidden', 'true');
    const prioLabel = document.createElement('span');
    prioLabel.textContent = `${task.priority} priority`;
    prioSpan.append(prioDot, prioLabel);
    metaDiv.appendChild(prioSpan);

    if (task.category) {
      const sepCat = document.createElement('span');
      sepCat.className = 'meta-sep';
      sepCat.setAttribute('aria-hidden', 'true');
      sepCat.textContent = '·';
      metaDiv.appendChild(sepCat);

      const catSpan = document.createElement('span');
      catSpan.className = 'meta-category';
      catSpan.textContent = task.category;
      metaDiv.appendChild(catSpan);
    }

    const sep1 = document.createElement('span');
    sep1.className = 'meta-sep';
    sep1.setAttribute('aria-hidden', 'true');
    sep1.textContent = '·';
    metaDiv.appendChild(sep1);

    const dueSpan = document.createElement('span');
    const overdue = isTaskOverdue(task, todayISO);
    const dueToday = isTaskToday(task, todayISO);
    dueSpan.className = `meta-due tabular-nums${overdue ? ' overdue' : dueToday && !task.completed ? ' today' : ''}`;

    if (!task.dueDate) {
      dueSpan.textContent = 'No due date';
    } else if (overdue) {
      dueSpan.textContent = `Overdue · ${formatReadableDate(task.dueDate)}`;
    } else if (dueToday) {
      dueSpan.textContent = `Due Today · ${formatReadableDate(task.dueDate)}`;
    } else if (task.dueDate === tomorrowISO) {
      dueSpan.textContent = `Due Tomorrow · ${formatReadableDate(task.dueDate)}`;
    } else {
      dueSpan.textContent = `Due ${formatReadableDate(task.dueDate)}`;
    }
    metaDiv.appendChild(dueSpan);

    const sep2 = document.createElement('span');
    sep2.className = 'meta-sep';
    sep2.setAttribute('aria-hidden', 'true');
    sep2.textContent = '·';
    metaDiv.appendChild(sep2);

    const thirdMeta = document.createElement('span');
    if (task.completed) {
      thirdMeta.className = 'meta-status-done';
      thirdMeta.textContent = 'Completed';
    } else {
      thirdMeta.className = 'tabular-nums';
      thirdMeta.textContent = `Created ${formatTimestampDate(task.createdAt)}`;
    }
    metaDiv.appendChild(thirdMeta);

    // Subtask summary toggle if task has subtasks
    const subtasks = task.subtasks || [];
    if (subtasks.length > 0) {
      const doneSubCount = subtasks.filter((s) => s.completed).length;
      const isExpanded = state.expandedTaskIds.has(task.id);

      const sep3 = document.createElement('span');
      sep3.className = 'meta-sep';
      sep3.setAttribute('aria-hidden', 'true');
      sep3.textContent = '·';
      metaDiv.appendChild(sep3);

      const toggleSubBtn = document.createElement('button');
      toggleSubBtn.type = 'button';
      toggleSubBtn.className = 'task-subtasks-toggle tabular-nums';
      toggleSubBtn.setAttribute('aria-expanded', String(isExpanded));
      toggleSubBtn.textContent = `${doneSubCount}/${subtasks.length} subtasks ${isExpanded ? '▾' : '▸'}`;
      toggleSubBtn.addEventListener('click', () => {
        if (state.expandedTaskIds.has(task.id)) {
          state.expandedTaskIds.delete(task.id);
        } else {
          state.expandedTaskIds.add(task.id);
        }
        renderTasks();
      });
      metaDiv.appendChild(toggleSubBtn);
    }

    contentDiv.appendChild(metaDiv);

    // Expanded Subtasks List
    if (subtasks.length > 0 && state.expandedTaskIds.has(task.id)) {
      const panel = document.createElement('div');
      panel.className = 'task-subtasks-panel';

      subtasks.forEach((sub) => {
        const row = document.createElement('div');
        row.className = `task-subtask-item${sub.completed ? ' done' : ''}`;

        const subBtn = document.createElement('button');
        subBtn.type = 'button';
        subBtn.className = 'subtask-mini-check';
        subBtn.setAttribute('role', 'checkbox');
        subBtn.setAttribute('aria-checked', String(sub.completed));
        subBtn.setAttribute('aria-label', `Toggle subtask "${sub.title}"`);
        subBtn.innerHTML =
          '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';

        subBtn.addEventListener('click', async () => {
          subBtn.disabled = true;
          const prevAllDone = subtasks.every((s) => s.completed);
          const nextSubtasks = subtasks.map((s) =>
            s.id === sub.id ? { ...s, completed: !sub.completed } : s
          );
          const nowCompleted = !sub.completed;
          const allDoneNow = nextSubtasks.every((s) => s.completed);

          try {
            await updateTaskSubtasks(state.user.uid, task.id, nextSubtasks);
            if (nowCompleted) {
              if (allDoneNow && !prevAllDone) {
                await emitNotificationIfAllowed(state.user.uid, state.preferences, {
                  title: `All subtasks completed: ${task.title}`,
                  message: `Every subtask (${nextSubtasks.length}/${nextSubtasks.length}) is now complete.`,
                  type: 'subtasks_all_completed',
                  relatedTaskId: task.id,
                });
                showToast('All subtasks completed!', 'success');
              } else {
                await emitNotificationIfAllowed(state.user.uid, state.preferences, {
                  title: `Subtask completed: ${sub.title}`,
                  message: `Progress on "${task.title}" (${nextSubtasks.filter((s) => s.completed).length}/${nextSubtasks.length}).`,
                  type: 'subtask_completed',
                  relatedTaskId: task.id,
                });
              }
            }
          } catch (err) {
            console.error(err);
            showToast('Could not update subtask.', 'error');
          } finally {
            subBtn.disabled = false;
          }
        });

        const subLabel = document.createElement('span');
        subLabel.className = 'task-subtask-label';
        subLabel.textContent = sub.title;

        row.append(subBtn, subLabel);
        panel.appendChild(row);
      });

      contentDiv.appendChild(panel);
    }

    mainDiv.append(checkBtn, contentDiv);

    const actionsDiv = document.createElement('div');
    actionsDiv.className = 'task-actions';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn-icon';
    editBtn.setAttribute('aria-label', `Edit "${task.title}"`);
    editBtn.title = 'Edit task';
    editBtn.innerHTML =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>';
    editBtn.addEventListener('click', () => openEditTaskModal(task));

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'btn-icon btn-icon-danger';
    deleteBtn.setAttribute('aria-label', `Delete "${task.title}"`);
    deleteBtn.title = 'Delete task';
    deleteBtn.innerHTML =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>';
    deleteBtn.addEventListener('click', () => openDeleteModal(task));

    actionsDiv.append(editBtn, deleteBtn);
    li.append(mainDiv, actionsDiv);

    return li;
  }

  // Calendar Rendering & Interactions
  function getCalendarSourceTasks() {
    const queryText = state.searchQuery.trim().toLowerCase();
    if (!queryText) return state.tasks;
    return state.tasks.filter((task) => {
      const subText = (task.subtasks || []).map((s) => s.title).join(' ');
      const haystack = `${task.title} ${task.description} ${task.category || ''} ${subText}`.toLowerCase();
      return haystack.includes(queryText);
    });
  }

  function renderCalendarDayPanel(tasksByDate, todayISO) {
    if (!calendarSelectedDateLabel || !calendarDayListEl || !calendarDayEmptyEl) return;
    const [sy, sm, sd] = state.selectedDateISO.split('-').map(Number);
    const dateObj = new Date(sy, sm - 1, sd);
    calendarSelectedDateLabel.textContent = dateObj.toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });

    const priorityWeight = { High: 3, Medium: 2, Low: 1 };
    const dayTasks = [...(tasksByDate.get(state.selectedDateISO) || [])].sort((a, b) => {
      if (a.completed !== b.completed) return Number(a.completed) - Number(b.completed);
      return (priorityWeight[b.priority] || 0) - (priorityWeight[a.priority] || 0);
    });

    calendarSelectedDateCount.textContent = `${dayTasks.length} ${dayTasks.length === 1 ? 'task' : 'tasks'}`;

    if (dayTasks.length === 0) {
      calendarDayListEl.classList.add('hidden');
      calendarDayListEl.innerHTML = '';
      calendarDayEmptyEl.classList.remove('hidden');
      return;
    }

    calendarDayEmptyEl.classList.add('hidden');
    calendarDayListEl.classList.remove('hidden');

    const fragment = document.createDocumentFragment();
    dayTasks.forEach((task) => {
      const li = document.createElement('li');
      li.className = `calendar-day-item${task.completed ? ' is-completed' : ''}`;

      const checkBtn = document.createElement('button');
      checkBtn.type = 'button';
      checkBtn.className = 'task-check-btn';
      checkBtn.setAttribute('role', 'checkbox');
      checkBtn.setAttribute('aria-checked', String(task.completed));
      checkBtn.setAttribute(
        'aria-label',
        task.completed ? `Mark "${task.title}" as pending` : `Mark "${task.title}" as completed`
      );
      checkBtn.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';

      checkBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        checkBtn.disabled = true;
        try {
          const nextStatus = !task.completed;
          await toggleTaskCompletion(state.user.uid, task.id, nextStatus);
          showToast(nextStatus ? 'Task marked as completed.' : 'Task reopened as pending.', 'success');
          await emitNotificationIfAllowed(state.user.uid, state.preferences, {
            title: nextStatus ? `Completed: ${task.title}` : `Reopened: ${task.title}`,
            message: nextStatus
              ? 'Great work! This task has been marked complete.'
              : 'This task was moved back to pending.',
            type: nextStatus ? 'task_completed' : 'task_updated',
            relatedTaskId: task.id,
          });
        } catch (err) {
          console.error(err);
          showToast('Could not update task status. Please try again.', 'error');
        } finally {
          checkBtn.disabled = false;
        }
      });

      const bodyDiv = document.createElement('div');
      bodyDiv.className = 'calendar-day-item-body';
      bodyDiv.setAttribute('role', 'button');
      bodyDiv.tabIndex = 0;

      const titleEl = document.createElement('p');
      titleEl.className = 'calendar-day-item-title';
      titleEl.textContent = task.title;

      const metaDiv = document.createElement('div');
      metaDiv.className = 'calendar-day-item-meta';

      const prioSpan = document.createElement('span');
      prioSpan.className = `meta-priority ${task.priority.toLowerCase()}`;
      const prioDot = document.createElement('span');
      prioDot.className = `priority-marker ${task.priority.toLowerCase()}`;
      prioDot.setAttribute('aria-hidden', 'true');
      const prioText = document.createElement('span');
      prioText.textContent = task.priority;
      prioSpan.append(prioDot, prioText);
      metaDiv.appendChild(prioSpan);

      if (task.category) {
        const sep = document.createElement('span');
        sep.className = 'meta-sep';
        sep.textContent = '·';
        const cat = document.createElement('span');
        cat.className = 'meta-category';
        cat.textContent = task.category;
        metaDiv.append(sep, cat);
      }

      if (isTaskOverdue(task, todayISO)) {
        const sep = document.createElement('span');
        sep.className = 'meta-sep';
        sep.textContent = '·';
        const ov = document.createElement('span');
        ov.className = 'meta-due overdue';
        ov.textContent = 'Overdue';
        metaDiv.append(sep, ov);
      }

      const subtasks = task.subtasks || [];
      if (subtasks.length > 0) {
        const doneCount = subtasks.filter((s) => s.completed).length;
        const sep = document.createElement('span');
        sep.className = 'meta-sep';
        sep.textContent = '·';
        const subText = document.createElement('span');
        subText.className = 'tabular-nums';
        subText.textContent = `${doneCount}/${subtasks.length} subtasks`;
        metaDiv.append(sep, subText);
      }

      bodyDiv.append(titleEl, metaDiv);
      bodyDiv.addEventListener('click', () => openEditTaskModal(task));
      bodyDiv.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openEditTaskModal(task);
        }
      });

      li.append(checkBtn, bodyDiv);
      fragment.appendChild(li);
    });

    calendarDayListEl.innerHTML = '';
    calendarDayListEl.appendChild(fragment);
  }

  function renderCalendar() {
    if (!calendarGridEl || !calendarMonthLabel) return;
    const todayISO = getLocalISODate(0);
    const sourceTasks = getCalendarSourceTasks();
    const tasksByDate = new Map();

    sourceTasks.forEach((task) => {
      if (!task.dueDate) return;
      if (!tasksByDate.has(task.dueDate)) tasksByDate.set(task.dueDate, []);
      tasksByDate.get(task.dueDate).push(task);
    });

    const year = state.calendarYear;
    const month = state.calendarMonth;
    const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
    const monthDate = new Date(year, month, 1);
    calendarMonthLabel.textContent = monthDate.toLocaleDateString(undefined, {
      month: 'long',
      year: 'numeric',
    });

    const monthTaskCount = sourceTasks.filter((t) => t.dueDate && t.dueDate.startsWith(monthPrefix)).length;
    visibleTaskCount.textContent = `${monthTaskCount} ${monthTaskCount === 1 ? 'task' : 'tasks'} this month`;

    const firstWeekday = monthDate.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const totalCells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
    const priorityWeight = { High: 3, Medium: 2, Low: 1 };

    const fragment = document.createDocumentFragment();
    for (let i = 0; i < totalCells; i += 1) {
      const dayOffset = i - firstWeekday + 1;
      const cellDate = new Date(year, month, dayOffset);
      const cellYear = cellDate.getFullYear();
      const cellMonth = cellDate.getMonth();
      const cellDay = cellDate.getDate();
      const cellISO = toISODate(cellYear, cellMonth, cellDay);
      const isOutside = cellMonth !== month;
      const isToday = cellISO === todayISO;
      const isSelected = cellISO === state.selectedDateISO;

      const cellTasks = [...(tasksByDate.get(cellISO) || [])].sort((a, b) => {
        if (a.completed !== b.completed) return Number(a.completed) - Number(b.completed);
        return (priorityWeight[b.priority] || 0) - (priorityWeight[a.priority] || 0);
      });

      const cellBtn = document.createElement('div');
      cellBtn.className = `calendar-cell${isOutside ? ' is-outside' : ''}${isToday ? ' is-today' : ''}${
        isSelected ? ' is-selected' : ''
      }`;
      cellBtn.setAttribute('role', 'gridcell');
      cellBtn.setAttribute('aria-selected', String(isSelected));
      cellBtn.setAttribute(
        'aria-label',
        `${formatReadableDate(cellISO)}, ${cellTasks.length} ${cellTasks.length === 1 ? 'task' : 'tasks'}`
      );
      cellBtn.tabIndex = 0;

      const topDiv = document.createElement('div');
      topDiv.className = 'calendar-cell-top';

      const numSpan = document.createElement('span');
      numSpan.className = 'calendar-day-num tabular-nums';
      numSpan.textContent = String(cellDay);
      topDiv.appendChild(numSpan);

      if (cellTasks.length > 0) {
        const countSpan = document.createElement('span');
        countSpan.className = 'calendar-cell-count tabular-nums';
        countSpan.textContent = String(cellTasks.length);
        topDiv.appendChild(countSpan);
      }
      cellBtn.appendChild(topDiv);

      if (cellTasks.length > 0) {
        const chipsWrap = document.createElement('div');
        chipsWrap.className = 'calendar-cell-tasks';
        const maxChips = 3;

        cellTasks.slice(0, maxChips).forEach((task) => {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = `calendar-task-chip prio-${task.priority.toLowerCase()}${
            task.completed ? ' is-completed' : ''
          }`;
          chip.title = `${task.title} (${task.priority} priority)`;
          const labelSpan = document.createElement('span');
          labelSpan.textContent = task.title;
          chip.appendChild(labelSpan);
          chip.addEventListener('click', (e) => {
            e.stopPropagation();
            state.selectedDateISO = cellISO;
            openEditTaskModal(task);
          });
          chipsWrap.appendChild(chip);
        });

        if (cellTasks.length > maxChips) {
          const more = document.createElement('span');
          more.className = 'calendar-more-label tabular-nums';
          more.textContent = `+${cellTasks.length - maxChips} more`;
          chipsWrap.appendChild(more);
        }
        cellBtn.appendChild(chipsWrap);

        // Mobile compact priority dots
        const dotsWrap = document.createElement('div');
        dotsWrap.className = 'calendar-cell-dots';
        cellTasks.slice(0, 4).forEach((task) => {
          const dot = document.createElement('span');
          dot.className = `calendar-dot prio-${task.priority.toLowerCase()}${
            task.completed ? ' is-completed' : ''
          }`;
          dotsWrap.appendChild(dot);
        });
        cellBtn.appendChild(dotsWrap);
      }

      const selectCell = () => {
        state.selectedDateISO = cellISO;
        if (isOutside) {
          state.calendarYear = cellYear;
          state.calendarMonth = cellMonth;
        }
        renderCalendar();
      };

      cellBtn.addEventListener('click', selectCell);
      cellBtn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectCell();
        }
      });

      fragment.appendChild(cellBtn);
    }

    calendarGridEl.innerHTML = '';
    calendarGridEl.appendChild(fragment);
    renderCalendarDayPanel(tasksByDate, todayISO);
  }

  calendarPrevBtn?.addEventListener('click', () => {
    const prev = new Date(state.calendarYear, state.calendarMonth - 1, 1);
    state.calendarYear = prev.getFullYear();
    state.calendarMonth = prev.getMonth();
    renderCalendar();
  });

  calendarNextBtn?.addEventListener('click', () => {
    const next = new Date(state.calendarYear, state.calendarMonth + 1, 1);
    state.calendarYear = next.getFullYear();
    state.calendarMonth = next.getMonth();
    renderCalendar();
  });

  calendarTodayBtn?.addEventListener('click', () => {
    const today = new Date();
    state.calendarYear = today.getFullYear();
    state.calendarMonth = today.getMonth();
    state.selectedDateISO = getLocalISODate(0);
    renderCalendar();
  });

  calendarAddTaskBtn?.addEventListener('click', () => openAddTaskModal(state.selectedDateISO));
  calendarDayEmptyBtn?.addEventListener('click', () => openAddTaskModal(state.selectedDateISO));

  function renderTasks() {
    updateMetrics();

    const viewLabels = {
      all: 'All Tasks',
      today: "Today's Tasks",
      upcoming: 'Upcoming Tasks',
      completed: 'Completed Tasks',
      overdue: 'Overdue Tasks',
      calendar: 'Calendar',
    };
    activeViewTitle.textContent = viewLabels[state.activeView] || 'All Tasks';

    const isCalendar = state.activeView === 'calendar';
    taskBoardSection?.classList.toggle('hidden', isCalendar);
    listFilterControls?.classList.toggle('hidden', isCalendar);
    calendarViewSection?.classList.toggle('hidden', !isCalendar);

    if (isCalendar) {
      renderCalendar();
      return;
    }

    if (state.loadingTasks) {
      taskSkeleton.classList.remove('hidden');
      taskListEl.classList.add('hidden');
      emptyStateEl.classList.add('hidden');
      visibleTaskCount.textContent = 'Loading...';
      return;
    }

    taskSkeleton.classList.add('hidden');

    const visibleTasks = getFilteredAndSortedTasks();
    visibleTaskCount.textContent = `${visibleTasks.length} ${visibleTasks.length === 1 ? 'task' : 'tasks'}`;

    if (visibleTasks.length === 0) {
      taskListEl.classList.add('hidden');
      taskListEl.innerHTML = '';
      emptyStateEl.classList.remove('hidden');

      const hasFilters =
        state.searchQuery.trim() !== '' ||
        state.statusFilter !== 'all' ||
        state.priorityFilter !== 'all' ||
        state.activeView !== 'all';

      if (state.tasks.length === 0) {
        emptyTitleEl.textContent = 'Your workspace is clear';
        emptyCopyEl.textContent =
          'Add your first task with a priority and due date to start tracking progress in real time.';
        emptyActionBtn.textContent = 'Create First Task';
        emptyActionBtn.dataset.mode = 'create';
      } else if (hasFilters) {
        emptyTitleEl.textContent = 'No matching tasks';
        emptyCopyEl.textContent = 'No tasks match your active view, search query, or filters.';
        emptyActionBtn.textContent = 'Reset Filters';
        emptyActionBtn.dataset.mode = 'reset';
      }
      return;
    }

    emptyStateEl.classList.add('hidden');
    taskListEl.classList.remove('hidden');

    const todayISO = getLocalISODate(0);
    const tomorrowISO = getLocalISODate(1);

    const fragment = document.createDocumentFragment();
    visibleTasks.forEach((task) => {
      fragment.appendChild(createTaskElement(task, todayISO, tomorrowISO));
    });

    taskListEl.innerHTML = '';
    taskListEl.appendChild(fragment);
  }

  function setActiveSidebarNav(viewName) {
    state.activeView = viewName;
    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === viewName);
    });
    document.querySelectorAll('[data-priority-shortcut]').forEach((btn) => {
      btn.classList.remove('active');
    });
    mobileDrawer.close();
    renderTasks();
  }

  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.statusFilter = 'all';
      filterStatusSelect.value = 'all';
      setActiveSidebarNav(btn.dataset.view);
    });
  });

  document.querySelectorAll('[data-priority-shortcut]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const prio = btn.dataset.priorityShortcut;
      state.activeView = 'all';
      state.statusFilter = 'pending';
      state.priorityFilter = prio;
      filterStatusSelect.value = 'pending';
      filterPrioritySelect.value = prio;

      document.querySelectorAll('[data-view]').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('[data-priority-shortcut]').forEach((b) => {
        b.classList.toggle('active', b.dataset.priorityShortcut === prio);
      });
      mobileDrawer.close();
      renderTasks();
    });
  });

  // Search, Filters & Sort
  searchInput?.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    searchClearBtn.classList.toggle('hidden', !state.searchQuery);
    renderTasks();
  });

  searchClearBtn?.addEventListener('click', () => {
    state.searchQuery = '';
    searchInput.value = '';
    searchClearBtn.classList.add('hidden');
    searchInput.focus();
    renderTasks();
  });

  filterStatusSelect?.addEventListener('change', (e) => {
    state.statusFilter = e.target.value;
    renderTasks();
  });

  filterPrioritySelect?.addEventListener('change', (e) => {
    state.priorityFilter = e.target.value;
    renderTasks();
  });

  sortBySelect?.addEventListener('change', (e) => {
    state.sortBy = e.target.value;
    renderTasks();
  });

  emptyActionBtn?.addEventListener('click', () => {
    if (emptyActionBtn.dataset.mode === 'reset') {
      state.activeView = 'all';
      state.searchQuery = '';
      state.statusFilter = 'all';
      state.priorityFilter = 'all';
      searchInput.value = '';
      searchClearBtn.classList.add('hidden');
      filterStatusSelect.value = 'all';
      filterPrioritySelect.value = 'all';
      setActiveSidebarNav('all');
    } else {
      openAddTaskModal();
    }
  });

  // Subtasks Draft Editor (inside Task Modal)
  function renderDraftSubtasks() {
    subtaskCountHint.textContent = `${state.draftSubtasks.length} / 25`;
    subtaskDraftList.innerHTML = '';

    state.draftSubtasks.forEach((sub) => {
      const li = document.createElement('li');
      li.className = 'subtask-draft-item';

      const left = document.createElement('div');
      left.className = 'subtask-draft-left';

      const check = document.createElement('button');
      check.type = 'button';
      check.className = 'subtask-mini-check';
      check.setAttribute('role', 'checkbox');
      check.setAttribute('aria-checked', String(sub.completed));
      check.setAttribute('aria-label', `Mark subtask "${sub.title}" complete`);
      check.innerHTML =
        '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
      check.addEventListener('click', () => {
        sub.completed = !sub.completed;
        renderDraftSubtasks();
      });

      const title = document.createElement('span');
      title.className = `subtask-draft-title${sub.completed ? ' done' : ''}`;
      title.textContent = sub.title;

      left.append(check, title);

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'btn-icon btn-icon-danger';
      removeBtn.style.width = '28px';
      removeBtn.style.height = '28px';
      removeBtn.style.minHeight = '28px';
      removeBtn.setAttribute('aria-label', `Remove subtask "${sub.title}"`);
      removeBtn.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
      removeBtn.addEventListener('click', () => {
        state.draftSubtasks = state.draftSubtasks.filter((item) => item.id !== sub.id);
        renderDraftSubtasks();
      });

      li.append(left, removeBtn);
      subtaskDraftList.appendChild(li);
    });
  }

  function addDraftSubtask() {
    const raw = subtaskInput.value.trim();
    if (!raw) return;
    if (state.draftSubtasks.length >= 25) {
      showToast('Maximum of 25 subtasks per task.', 'info');
      return;
    }
    state.draftSubtasks.push({
      id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      title: raw.slice(0, 120),
      completed: false,
    });
    subtaskInput.value = '';
    renderDraftSubtasks();
    subtaskInput.focus();
  }

  addSubtaskBtn?.addEventListener('click', addDraftSubtask);
  subtaskInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addDraftSubtask();
    }
  });

  // Task Modal Logic
  function updateCharCounts() {
    titleCharCount.textContent = `${taskTitleInput.value.length} / 150`;
    descCharCount.textContent = `${taskDescInput.value.length} / 2000`;
  }

  taskTitleInput?.addEventListener('input', () => {
    setFieldError('task-title-input', 'task-title-error', '');
    updateCharCounts();
  });

  taskDescInput?.addEventListener('input', updateCharCounts);

  document.querySelectorAll('[data-quick-date]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.quickDate;
      if (mode === 'today') taskDueInput.value = getLocalISODate(0);
      else if (mode === 'tomorrow') taskDueInput.value = getLocalISODate(1);
      else taskDueInput.value = '';
    });
  });

  function openAddTaskModal(defaultDueDate) {
    state.editingTaskId = null;
    state.draftSubtasks = [];
    taskModalTitle.textContent = 'New Task';
    taskSubmitLabel.textContent = 'Create Task';
    taskForm.reset();
    if (taskCategoryInput) taskCategoryInput.value = DEFAULT_CATEGORY;
    taskPriorityInput.value = 'Medium';
    taskDueInput.value = typeof defaultDueDate === 'string' ? defaultDueDate : getLocalISODate(0);
    setBannerAlert('task-form-alert', '');
    setFieldError('task-title-input', 'task-title-error', '');
    updateCharCounts();
    renderDraftSubtasks();
    taskModal.classList.remove('hidden');
    setTimeout(() => taskTitleInput.focus(), 40);
  }

  function openEditTaskModal(task) {
    state.editingTaskId = task.id;
    state.draftSubtasks = (task.subtasks || []).map((s) => ({ ...s }));
    taskModalTitle.textContent = 'Edit Task';
    taskSubmitLabel.textContent = 'Save Changes';
    taskTitleInput.value = task.title;
    taskDescInput.value = task.description || '';
    if (taskCategoryInput) taskCategoryInput.value = task.category || DEFAULT_CATEGORY;
    taskPriorityInput.value = task.priority || 'Medium';
    taskDueInput.value = task.dueDate || '';
    setBannerAlert('task-form-alert', '');
    setFieldError('task-title-input', 'task-title-error', '');
    updateCharCounts();
    renderDraftSubtasks();
    taskModal.classList.remove('hidden');
    setTimeout(() => taskTitleInput.focus(), 40);
  }

  function closeTaskModal() {
    taskModal.classList.add('hidden');
    state.editingTaskId = null;
    state.draftSubtasks = [];
  }

  document.getElementById('open-add-task-btn')?.addEventListener('click', () => {
    openAddTaskModal(state.activeView === 'calendar' ? state.selectedDateISO : getLocalISODate(0));
  });
  taskModalClose?.addEventListener('click', closeTaskModal);
  taskModalCancel?.addEventListener('click', closeTaskModal);
  taskModal?.addEventListener('click', (e) => {
    if (e.target === taskModal) closeTaskModal();
  });

  taskForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    setBannerAlert('task-form-alert', '');
    setFieldError('task-title-input', 'task-title-error', '');

    const title = taskTitleInput.value.trim();
    const description = taskDescInput.value.trim();
    const category = (taskCategoryInput?.value || '').trim() || DEFAULT_CATEGORY;
    const priority = taskPriorityInput.value;
    const dueDate = taskDueInput.value;
    const subtasks = state.draftSubtasks.map((s) => ({ ...s }));

    if (!title) {
      setFieldError('task-title-input', 'task-title-error', 'Please enter a task title.');
      taskTitleInput.focus();
      return;
    }

    taskSubmitBtn.disabled = true;
    taskSubmitSpinner.classList.remove('hidden');

    try {
      if (state.editingTaskId) {
        const existingTask = state.tasks.find((t) => t.id === state.editingTaskId);
        const prevSubs = existingTask?.subtasks || [];
        const prevDoneIds = new Set(prevSubs.filter((s) => s.completed).map((s) => s.id));
        const prevAllDone = prevSubs.length > 0 && prevSubs.every((s) => s.completed);
        const newlyDoneSubs = subtasks.filter((s) => s.completed && !prevDoneIds.has(s.id));
        const allDoneNow = subtasks.length > 0 && subtasks.every((s) => s.completed);

        await updateTask(state.user.uid, state.editingTaskId, {
          title,
          description,
          category,
          priority,
          dueDate,
          completed: existingTask ? existingTask.completed : false,
          subtasks,
        });

        const updatedTaskId = state.editingTaskId;
        closeTaskModal();
        showToast('Task updated.', 'success');

        await emitNotificationIfAllowed(state.user.uid, state.preferences, {
          title: `Task updated: ${title}`,
          message: `Priority: ${priority}${dueDate ? ` · Due ${formatReadableDate(dueDate)}` : ''}.`,
          type: 'task_updated',
          relatedTaskId: updatedTaskId,
        });

        if (allDoneNow && !prevAllDone) {
          await emitNotificationIfAllowed(state.user.uid, state.preferences, {
            title: `All subtasks completed: ${title}`,
            message: `Every subtask (${subtasks.length}/${subtasks.length}) is now complete.`,
            type: 'subtasks_all_completed',
            relatedTaskId: updatedTaskId,
          });
        } else if (newlyDoneSubs.length > 0) {
          await emitNotificationIfAllowed(state.user.uid, state.preferences, {
            title: `Subtask completed: ${newlyDoneSubs[0].title}`,
            message: `Updated progress on "${title}".`,
            type: 'subtask_completed',
            relatedTaskId: updatedTaskId,
          });
        }
      } else {
        const newTaskId = await createTask(state.user.uid, {
          title,
          description,
          category,
          priority,
          dueDate,
          subtasks,
        });
        closeTaskModal();
        showToast('Task created.', 'success');

        await emitNotificationIfAllowed(state.user.uid, state.preferences, {
          title: `Task created: ${title}`,
          message: `Added with ${priority} priority${dueDate ? ` · Due ${formatReadableDate(dueDate)}` : ''}.`,
          type: 'task_created',
          relatedTaskId: newTaskId || '',
        });
      }
    } catch (error) {
      console.error(error);
      setBannerAlert('task-form-alert', 'Unable to save task. Please verify your inputs and connection.');
    } finally {
      taskSubmitBtn.disabled = false;
      taskSubmitSpinner.classList.add('hidden');
    }
  });

  // Delete Confirmation Modal
  function openDeleteModal(task) {
    state.deletingTaskId = task.id;
    deleteTaskNameEl.textContent = `"${task.title}"`;
    deleteModal.classList.remove('hidden');
  }

  function closeDeleteModal() {
    deleteModal.classList.add('hidden');
    state.deletingTaskId = null;
  }

  deleteModalClose?.addEventListener('click', closeDeleteModal);
  deleteCancelBtn?.addEventListener('click', closeDeleteModal);
  deleteModal?.addEventListener('click', (e) => {
    if (e.target === deleteModal) closeDeleteModal();
  });

  deleteConfirmBtn?.addEventListener('click', async () => {
    if (!state.deletingTaskId || !state.user) return;
    const taskSnapshot = state.tasks.find((t) => t.id === state.deletingTaskId);
    deleteConfirmBtn.disabled = true;
    deleteSpinner.classList.remove('hidden');

    try {
      await deleteTask(state.user.uid, state.deletingTaskId);
      closeDeleteModal();
      showToast('Task permanently deleted.', 'info');

      if (taskSnapshot) {
        await emitNotificationIfAllowed(state.user.uid, state.preferences, {
          title: `Task deleted: ${taskSnapshot.title}`,
          message: 'This task was permanently removed from your workspace.',
          type: 'task_deleted',
          relatedTaskId: '',
        });
      }
    } catch (error) {
      console.error(error);
      showToast('Failed to delete task. Please try again.', 'error');
    } finally {
      deleteConfirmBtn.disabled = false;
      deleteSpinner.classList.add('hidden');
    }
  });

  // CSV Export Modal Logic
  function getCSVSelectedTasks() {
    const scope = exportCsvForm?.querySelector('input[name="csv-scope"]:checked')?.value || 'all';
    if (scope === 'completed') return state.tasks.filter((t) => t.completed);
    if (scope === 'pending') return state.tasks.filter((t) => !t.completed);
    if (scope === 'range') {
      const from = csvDateFromInput?.value || '';
      const to = csvDateToInput?.value || '';
      return state.tasks.filter((t) => {
        if (!t.dueDate) return false;
        if (from && t.dueDate < from) return false;
        if (to && t.dueDate > to) return false;
        return true;
      });
    }
    return [...state.tasks];
  }

  function updateCSVPreview() {
    const scope = exportCsvForm?.querySelector('input[name="csv-scope"]:checked')?.value || 'all';
    csvDateRangeFields?.classList.toggle('hidden', scope !== 'range');
    setBannerAlert('csv-export-alert', '');

    if (scope === 'range') {
      const from = csvDateFromInput?.value || '';
      const to = csvDateToInput?.value || '';
      if (from && to && from > to) {
        csvExportPreview.textContent = 'Invalid date range.';
        return;
      }
    }

    const matches = getCSVSelectedTasks();
    csvExportPreview.textContent = `${matches.length} ${matches.length === 1 ? 'task matches' : 'tasks match'} this selection.`;
  }

  function openExportCsvModal() {
    if (!exportCsvModal) return;
    setBannerAlert('csv-export-alert', '');
    if (!csvDateFromInput.value) {
      const d = new Date();
      csvDateFromInput.value = toISODate(d.getFullYear(), d.getMonth(), 1);
    }
    if (!csvDateToInput.value) {
      const d = new Date();
      csvDateToInput.value = toISODate(d.getFullYear(), d.getMonth() + 1, 0);
    }
    updateCSVPreview();
    exportCsvModal.classList.remove('hidden');
  }

  function closeExportCsvModal() {
    exportCsvModal?.classList.add('hidden');
  }

  openExportCsvBtn?.addEventListener('click', openExportCsvModal);
  exportCsvClose?.addEventListener('click', closeExportCsvModal);
  exportCsvCancel?.addEventListener('click', closeExportCsvModal);
  exportCsvModal?.addEventListener('click', (e) => {
    if (e.target === exportCsvModal) closeExportCsvModal();
  });
  exportCsvForm?.querySelectorAll('input[name="csv-scope"]').forEach((radio) => {
    radio.addEventListener('change', updateCSVPreview);
  });
  csvDateFromInput?.addEventListener('change', updateCSVPreview);
  csvDateToInput?.addEventListener('change', updateCSVPreview);

  exportCsvForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    const scope = exportCsvForm.querySelector('input[name="csv-scope"]:checked')?.value || 'all';
    setBannerAlert('csv-export-alert', '');

    if (scope === 'range') {
      const from = csvDateFromInput.value;
      const to = csvDateToInput.value;
      if (!from && !to) {
        setBannerAlert('csv-export-alert', 'Select at least a start or end date for the range.');
        return;
      }
      if (from && to && from > to) {
        setBannerAlert('csv-export-alert', 'The start date cannot be after the end date.');
        return;
      }
    }

    const tasksToExport = getCSVSelectedTasks();
    if (tasksToExport.length === 0) {
      setBannerAlert('csv-export-alert', 'No tasks match the selected export criteria.');
      return;
    }

    const suffix = scope === 'all' ? 'all' : scope === 'range' ? 'range' : scope;
    const filename = `taskflow-tasks-${suffix}-${getLocalISODate(0)}.csv`;
    triggerCSVDownload(tasksToExport, filename);
    closeExportCsvModal();
    showToast(`Exported ${tasksToExport.length} ${tasksToExport.length === 1 ? 'task' : 'tasks'} to CSV.`, 'success');
  });

  // PDF Export Modal Logic
  function getPDFScopeInfo() {
    if (state.activeView === 'calendar') {
      const prefix = `${state.calendarYear}-${String(state.calendarMonth + 1).padStart(2, '0')}-`;
      const monthName = new Date(state.calendarYear, state.calendarMonth, 1).toLocaleDateString(undefined, {
        month: 'long',
        year: 'numeric',
      });
      const filteredTasks = getCalendarSourceTasks().filter((t) => t.dueDate && t.dueDate.startsWith(prefix));
      return {
        filteredTasks,
        filteredLabel: `Filtered tasks (Calendar: ${monthName})`,
      };
    }
    const viewName = activeViewTitle?.textContent || 'Current View';
    return {
      filteredTasks: getFilteredAndSortedTasks(),
      filteredLabel: `Filtered tasks (${viewName})`,
    };
  }

  function updatePDFPreview() {
    const scope = exportPdfForm?.querySelector('input[name="pdf-scope"]:checked')?.value || 'all';
    const { filteredTasks, filteredLabel } = getPDFScopeInfo();
    if (pdfFilteredLabel) pdfFilteredLabel.textContent = filteredLabel;

    const count = scope === 'filtered' ? filteredTasks.length : state.tasks.length;
    pdfExportPreview.textContent = `Report will include ${count} ${count === 1 ? 'task' : 'tasks'}, summary metrics, priority, status, category, due date, and subtask progress.`;
  }

  function openExportPdfModal() {
    if (!exportPdfModal) return;
    setBannerAlert('pdf-export-alert', '');
    updatePDFPreview();
    exportPdfModal.classList.remove('hidden');
  }

  function closeExportPdfModal() {
    exportPdfModal?.classList.add('hidden');
  }

  openExportPdfBtn?.addEventListener('click', openExportPdfModal);
  exportPdfClose?.addEventListener('click', closeExportPdfModal);
  exportPdfCancel?.addEventListener('click', closeExportPdfModal);
  exportPdfModal?.addEventListener('click', (e) => {
    if (e.target === exportPdfModal) closeExportPdfModal();
  });
  exportPdfForm?.querySelectorAll('input[name="pdf-scope"]').forEach((radio) => {
    radio.addEventListener('change', updatePDFPreview);
  });

  exportPdfForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    setBannerAlert('pdf-export-alert', '');
    const scope = exportPdfForm.querySelector('input[name="pdf-scope"]:checked')?.value || 'all';
    const { filteredTasks, filteredLabel } = getPDFScopeInfo();
    const tasksToExport = scope === 'filtered' ? filteredTasks : [...state.tasks];
    const scopeLabel = scope === 'filtered' ? filteredLabel.replace('Filtered tasks ', '') : 'All Tasks';

    if (tasksToExport.length === 0) {
      setBannerAlert('pdf-export-alert', 'No tasks match the selected report scope.');
      return;
    }

    try {
      generateTasksPDF(tasksToExport, scopeLabel, state.user);
      closeExportPdfModal();
      showToast(`Generated PDF report for ${tasksToExport.length} ${tasksToExport.length === 1 ? 'task' : 'tasks'}.`, 'success');
    } catch (err) {
      console.error('PDF export error:', err);
      setBannerAlert('pdf-export-alert', 'Unable to generate PDF report. Please try again.');
    }
  });

  // Keyboard Shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!taskModal.classList.contains('hidden')) closeTaskModal();
      if (!deleteModal.classList.contains('hidden')) closeDeleteModal();
      if (exportCsvModal && !exportCsvModal.classList.contains('hidden')) closeExportCsvModal();
      if (exportPdfModal && !exportPdfModal.classList.contains('hidden')) closeExportPdfModal();
      if (notifDropdown && !notifDropdown.classList.contains('hidden')) closeNotifDropdown();
      mobileDrawer.close();
    } else if (
      e.key === '/' &&
      document.activeElement?.tagName !== 'INPUT' &&
      document.activeElement?.tagName !== 'TEXTAREA' &&
      document.activeElement?.tagName !== 'SELECT'
    ) {
      e.preventDefault();
      searchInput?.focus();
    }
  });

  function cleanupListeners() {
    if (state.unsubscribeTasks) {
      state.unsubscribeTasks();
      state.unsubscribeTasks = null;
    }
    if (state.unsubscribeNotifs) {
      state.unsubscribeNotifs();
      state.unsubscribeNotifs = null;
    }
    if (state.unsubscribePrefs) {
      state.unsubscribePrefs();
      state.unsubscribePrefs = null;
    }
    if (state.reminderIntervalId) {
      clearInterval(state.reminderIntervalId);
      state.reminderIntervalId = null;
    }
  }

  logoutBtn?.addEventListener('click', async () => {
    logoutBtn.disabled = true;
    cleanupListeners();
    try {
      await logoutUser();
      window.location.replace('./login.html');
    } catch (error) {
      logoutBtn.disabled = false;
      console.error(error);
      showToast('Sign out failed. Please try again.', 'error');
    }
  });

  // Auth Gate & Real-Time Firestore Subscriptions
  watchAuthState((user) => {
    if (!user) {
      cleanupListeners();
      window.location.replace('./login.html');
      return;
    }

    state.user = user;
    renderHeaderInfo(user);
    authGate.classList.add('hidden');
    appShell.classList.remove('hidden');

    cleanupListeners();

    state.loadingTasks = true;
    state.tasksLoaded = false;
    state.notifsLoaded = false;
    state.prefsLoaded = false;
    setActiveSidebarNav(state.activeView);

    state.unsubscribePrefs = subscribeToPreferences(
      user.uid,
      (prefs) => {
        state.preferences = prefs;
        state.prefsLoaded = true;
        applyTheme(prefs.theme);
        evaluateDeadlineReminders();
      },
      (err) => {
        console.warn('Preferences sync notice:', err);
        state.prefsLoaded = true;
      }
    );

    state.unsubscribeNotifs = subscribeToNotifications(
      user.uid,
      (notifications) => {
        state.notifications = notifications;
        state.notifsLoaded = true;
        renderNotificationDropdown();
        evaluateDeadlineReminders();
      },
      (err) => {
        console.error(err);
        state.notifsLoaded = true;
      }
    );

    state.unsubscribeTasks = subscribeToTasks(
      user.uid,
      (tasks) => {
        state.tasks = tasks;
        state.tasksLoaded = true;
        state.loadingTasks = false;
        renderTasks();
        evaluateDeadlineReminders();

        if (state.focusTaskId) {
          const idToFocus = state.focusTaskId;
          state.focusTaskId = '';
          window.history.replaceState({}, '', './index.html');
          focusTaskInDashboard(idToFocus);
        }
      },
      (err) => {
        console.error(err);
        state.loadingTasks = false;
        state.tasksLoaded = true;
        renderTasks();
        showToast('Could not sync tasks from Firestore. Check permissions or connection.', 'error');
      }
    );

    // Re-check approaching/overdue reminders periodically while the app stays open
    state.reminderIntervalId = setInterval(() => {
      evaluateDeadlineReminders();
    }, 15 * 60 * 1000);
  });
}

// ============================================================================
// Dedicated Notification Center Page (notifications.html)
// ============================================================================

function initNotificationsPage() {
  const state = {
    user: null,
    notifications: [],
    preferences: { ...DEFAULT_PREFERENCES },
    loading: true,
    activeFilter: 'all', // all | unread | tasks | deadlines | subtasks | system
    unsubscribeNotifs: null,
    unsubscribePrefs: null,
  };

  const authGate = document.getElementById('auth-gate');
  const appShell = document.getElementById('app-shell');
  const mobileDrawer = wireMobileSidebar();

  const logoutBtn = document.getElementById('logout-btn');
  const markAllBtn = document.getElementById('notif-page-mark-all');
  const clearAllBtn = document.getElementById('notif-page-clear-all');
  const skeletonEl = document.getElementById('notif-page-skeleton');
  const listEl = document.getElementById('notif-page-list');
  const emptyEl = document.getElementById('notif-page-empty');
  const emptyTitleEl = document.getElementById('notif-empty-title');
  const emptyCopyEl = document.getElementById('notif-empty-copy');

  const statTotal = document.getElementById('notif-stat-total');
  const statUnread = document.getElementById('notif-stat-unread');
  const statDeadlines = document.getElementById('notif-stat-deadlines');

  const clearModal = document.getElementById('clear-notifs-modal');
  const clearCloseBtn = document.getElementById('clear-notifs-close');
  const clearCancelBtn = document.getElementById('clear-notifs-cancel');
  const clearConfirmBtn = document.getElementById('clear-notifs-confirm');
  const clearSpinner = document.getElementById('clear-notifs-spinner');

  wireThemeToggleButton(
    () => state.preferences,
    () => state.user
  );

  function renderNotifications() {
    const total = state.notifications.length;
    const unread = state.notifications.filter((n) => !n.isRead).length;
    const deadlineCount = state.notifications.filter(
      (n) => getNotificationMeta(n.type).category === 'deadlines'
    ).length;

    statTotal.textContent = String(total);
    statUnread.textContent = String(unread);
    statDeadlines.textContent = String(deadlineCount);
    updateSidebarUnreadBadge(unread);

    markAllBtn.disabled = unread === 0;
    clearAllBtn.disabled = total === 0;

    if (state.loading) {
      skeletonEl.classList.remove('hidden');
      listEl.classList.add('hidden');
      emptyEl.classList.add('hidden');
      return;
    }

    skeletonEl.classList.add('hidden');

    const filtered = state.notifications.filter((n) => {
      if (state.activeFilter === 'all') return true;
      if (state.activeFilter === 'unread') return !n.isRead;
      return getNotificationMeta(n.type).category === state.activeFilter;
    });

    if (filtered.length === 0) {
      listEl.classList.add('hidden');
      listEl.innerHTML = '';
      emptyEl.classList.remove('hidden');
      if (total === 0) {
        emptyTitleEl.textContent = 'No notifications yet';
        emptyCopyEl.textContent =
          'When you create tasks, complete subtasks, or approach deadlines, updates will appear here.';
      } else {
        emptyTitleEl.textContent = 'No matching notifications';
        emptyCopyEl.textContent = 'Try switching filter tabs to view other alerts.';
      }
      return;
    }

    emptyEl.classList.add('hidden');
    listEl.classList.remove('hidden');

    const fragment = document.createDocumentFragment();
    filtered.forEach((n) => {
      const meta = getNotificationMeta(n.type);
      const li = document.createElement('li');
      li.className = `notif-card${n.isRead ? ' is-read' : ' is-unread'}`;

      const mainDiv = document.createElement('div');
      mainDiv.className = 'notif-card-main';
      mainDiv.setAttribute('role', 'button');
      mainDiv.tabIndex = 0;

      const iconDiv = document.createElement('span');
      iconDiv.className = `notif-icon tone-${meta.tone}`;
      iconDiv.setAttribute('aria-hidden', 'true');
      iconDiv.innerHTML = meta.svg;

      const contentDiv = document.createElement('div');
      contentDiv.className = 'notif-content';

      const titleLine = document.createElement('div');
      titleLine.className = 'notif-title-line';
      if (!n.isRead) {
        const dot = document.createElement('span');
        dot.className = 'notif-unread-indicator';
        dot.setAttribute('aria-hidden', 'true');
        titleLine.appendChild(dot);
      }
      const titleEl = document.createElement('span');
      titleEl.className = 'notif-item-title';
      titleEl.textContent = n.title;
      titleLine.appendChild(titleEl);

      const msgEl = document.createElement('p');
      msgEl.className = 'notif-item-message';
      msgEl.textContent = n.message;

      const metaEl = document.createElement('div');
      metaEl.className = 'notif-item-meta tabular-nums';
      metaEl.textContent = `${meta.label} · ${formatRelativeTime(n.createdAt)}${
        n.relatedTaskId ? ' · Open task' : ''
      }`;

      contentDiv.append(titleLine, msgEl, metaEl);
      mainDiv.append(iconDiv, contentDiv);

      const handleOpen = async () => {
        if (!n.isRead && state.user) {
          try {
            await markNotificationRead(state.user.uid, n.notificationId, true);
          } catch (err) {
            console.warn(err);
          }
        }
        if (n.relatedTaskId) {
          window.location.href = `./index.html?taskId=${encodeURIComponent(n.relatedTaskId)}`;
        }
      };

      mainDiv.addEventListener('click', handleOpen);
      mainDiv.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleOpen();
        }
      });

      const actionsDiv = document.createElement('div');
      actionsDiv.className = 'notif-card-actions';

      if (!n.isRead) {
        const readBtn = document.createElement('button');
        readBtn.type = 'button';
        readBtn.className = 'btn btn-secondary';
        readBtn.style.minHeight = '34px';
        readBtn.style.padding = '5px 12px';
        readBtn.style.fontSize = '0.75rem';
        readBtn.textContent = 'Mark read';
        readBtn.addEventListener('click', async () => {
          readBtn.disabled = true;
          try {
            await markNotificationRead(state.user.uid, n.notificationId, true);
            showToast('Marked as read.', 'success');
          } catch (err) {
            console.error(err);
            showToast('Could not mark notification as read.', 'error');
            readBtn.disabled = false;
          }
        });
        actionsDiv.appendChild(readBtn);
      }

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'btn-icon btn-icon-danger';
      deleteBtn.setAttribute('aria-label', `Delete notification "${n.title}"`);
      deleteBtn.title = 'Delete notification';
      deleteBtn.innerHTML =
        '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>';
      deleteBtn.addEventListener('click', async () => {
        deleteBtn.disabled = true;
        try {
          await deleteNotification(state.user.uid, n.notificationId);
          showToast('Notification deleted.', 'info');
        } catch (err) {
          console.error(err);
          showToast('Failed to delete notification.', 'error');
          deleteBtn.disabled = false;
        }
      });
      actionsDiv.appendChild(deleteBtn);

      li.append(mainDiv, actionsDiv);
      fragment.appendChild(li);
    });

    listEl.innerHTML = '';
    listEl.appendChild(fragment);
  }

  // Filter Tabs
  document.querySelectorAll('[data-notif-filter]').forEach((tab) => {
    tab.addEventListener('click', () => {
      state.activeFilter = tab.dataset.notifFilter;
      document.querySelectorAll('[data-notif-filter]').forEach((btn) => {
        const active = btn === tab;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', String(active));
      });
      renderNotifications();
    });
  });

  markAllBtn?.addEventListener('click', async () => {
    if (!state.user) return;
    markAllBtn.disabled = true;
    try {
      const count = await markAllNotificationsRead(state.user.uid, state.notifications);
      showToast(`Marked ${count} notification${count === 1 ? '' : 's'} as read.`, 'success');
    } catch (err) {
      console.error(err);
      showToast('Failed to mark notifications as read.', 'error');
    }
  });

  // Clear All Modal
  const closeClearModal = () => clearModal?.classList.add('hidden');
  clearAllBtn?.addEventListener('click', () => clearModal?.classList.remove('hidden'));
  clearCloseBtn?.addEventListener('click', closeClearModal);
  clearCancelBtn?.addEventListener('click', closeClearModal);
  clearModal?.addEventListener('click', (e) => {
    if (e.target === clearModal) closeClearModal();
  });

  clearConfirmBtn?.addEventListener('click', async () => {
    if (!state.user) return;
    clearConfirmBtn.disabled = true;
    clearSpinner.classList.remove('hidden');
    try {
      await clearAllNotifications(state.user.uid, state.notifications);
      closeClearModal();
      showToast('All notifications cleared.', 'info');
    } catch (err) {
      console.error(err);
      showToast('Failed to clear notifications.', 'error');
    } finally {
      clearConfirmBtn.disabled = false;
      clearSpinner.classList.add('hidden');
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeClearModal();
      mobileDrawer.close();
    }
  });

  const cleanup = () => {
    if (state.unsubscribeNotifs) {
      state.unsubscribeNotifs();
      state.unsubscribeNotifs = null;
    }
    if (state.unsubscribePrefs) {
      state.unsubscribePrefs();
      state.unsubscribePrefs = null;
    }
  };

  logoutBtn?.addEventListener('click', async () => {
    logoutBtn.disabled = true;
    cleanup();
    try {
      await logoutUser();
      window.location.replace('./login.html');
    } catch (err) {
      logoutBtn.disabled = false;
      console.error(err);
      showToast('Sign out failed.', 'error');
    }
  });

  watchAuthState((user) => {
    if (!user) {
      cleanup();
      window.location.replace('./login.html');
      return;
    }

    state.user = user;
    populateSidebarUser(user);
    authGate.classList.add('hidden');
    appShell.classList.remove('hidden');

    cleanup();
    state.loading = true;
    renderNotifications();

    state.unsubscribePrefs = subscribeToPreferences(user.uid, (prefs) => {
      state.preferences = prefs;
      applyTheme(prefs.theme);
    });

    state.unsubscribeNotifs = subscribeToNotifications(
      user.uid,
      (notifications) => {
        state.notifications = notifications;
        state.loading = false;
        renderNotifications();
      },
      (err) => {
        console.error(err);
        state.loading = false;
        renderNotifications();
        showToast('Unable to load notifications from Firestore.', 'error');
      }
    );
  });
}

// ============================================================================
// Dedicated Settings & Preferences Page (settings.html)
// ============================================================================

function initSettingsPage() {
  const state = {
    user: null,
    preferences: { ...DEFAULT_PREFERENCES },
    unsubscribeNotifs: null,
    unsubscribePrefs: null,
  };

  const authGate = document.getElementById('auth-gate');
  const appShell = document.getElementById('app-shell');
  const mobileDrawer = wireMobileSidebar();
  const logoutBtn = document.getElementById('logout-btn');

  // Profile Elements
  const profileForm = document.getElementById('profile-form');
  const profileNameInput = document.getElementById('profile-name-input');
  const profileEmailInput = document.getElementById('profile-email-readonly');
  const profileSaveBtn = document.getElementById('profile-save-btn');
  const profileSaveSpinner = document.getElementById('profile-save-spinner');

  // Browser Permission Elements
  const permStatusEl = document.getElementById('browser-perm-status');
  const permHintEl = document.getElementById('browser-perm-hint');
  const requestPermBtn = document.getElementById('request-browser-perm-btn');

  // Preferences Elements
  const prefsForm = document.getElementById('preferences-form');
  const prefInApp = document.getElementById('pref-in-app');
  const prefBrowser = document.getElementById('pref-browser');
  const prefTaskActivity = document.getElementById('pref-task-activity');
  const prefDeadline = document.getElementById('pref-deadline');
  const prefOverdue = document.getElementById('pref-overdue');
  const prefsSaveBtn = document.getElementById('prefs-save-btn');
  const prefsSaveSpinner = document.getElementById('prefs-save-spinner');

  wireThemeToggleButton(
    () => state.preferences,
    () => state.user
  );

  function syncPreferencesUI(prefs) {
    prefInApp.checked = Boolean(prefs.inAppEnabled);
    prefBrowser.checked = Boolean(prefs.browserEnabled);
    prefTaskActivity.checked = Boolean(prefs.taskActivityEnabled);
    prefDeadline.checked = Boolean(prefs.deadlineRemindersEnabled);
    prefOverdue.checked = Boolean(prefs.overdueAlertsEnabled);
    applyTheme(prefs.theme);
  }

  function updateBrowserPermissionUI() {
    if (!supportsBrowserNotifications()) {
      permStatusEl.textContent = 'Browser permission: Not supported';
      permHintEl.textContent = 'Your browser does not support the Notification API.';
      requestPermBtn.disabled = true;
      requestPermBtn.textContent = 'Unavailable';
      prefBrowser.checked = false;
      prefBrowser.disabled = true;
      return;
    }

    const permission = Notification.permission;
    if (permission === 'granted') {
      permStatusEl.textContent = 'Browser permission: Granted';
      permHintEl.textContent =
        'Desktop alerts are enabled while TASKFLOW is open in your browser.';
      requestPermBtn.disabled = false;
      requestPermBtn.textContent = 'Send Test Alert';
      prefBrowser.disabled = false;
    } else if (permission === 'denied') {
      permStatusEl.textContent = 'Browser permission: Blocked';
      permHintEl.textContent =
        'Notifications are blocked in your browser settings. Enable them from your site info bar to receive desktop alerts.';
      requestPermBtn.disabled = true;
      requestPermBtn.textContent = 'Blocked by Browser';
      prefBrowser.checked = false;
    } else {
      permStatusEl.textContent = 'Browser permission: Not requested';
      permHintEl.textContent =
        'Click below to allow desktop deadline reminders while TASKFLOW is open in your browser.';
      requestPermBtn.disabled = false;
      requestPermBtn.textContent = 'Enable Browser Alerts';
      prefBrowser.disabled = false;
    }
  }

  async function handleRequestPermission() {
    if (!supportsBrowserNotifications()) return false;
    if (Notification.permission === 'granted') {
      try {
        new Notification('TASKFLOW Alerts Active', {
          body: 'You will receive deadline reminders here while TASKFLOW is open.',
        });
        showToast('Test browser notification sent.', 'success');
      } catch (err) {
        console.warn(err);
      }
      return true;
    }
    if (Notification.permission === 'denied') {
      showToast('Browser notifications are blocked in browser site settings.', 'error');
      updateBrowserPermissionUI();
      return false;
    }
    try {
      const result = await Notification.requestPermission();
      updateBrowserPermissionUI();
      if (result === 'granted') {
        showToast('Browser notifications enabled.', 'success');
        return true;
      }
      showToast('Browser notification permission was not granted.', 'info');
      return false;
    } catch (err) {
      console.error(err);
      showToast('Could not request browser permission.', 'error');
      return false;
    }
  }

  requestPermBtn?.addEventListener('click', handleRequestPermission);

  prefBrowser?.addEventListener('change', async () => {
    if (prefBrowser.checked && supportsBrowserNotifications() && Notification.permission !== 'granted') {
      const granted = await handleRequestPermission();
      if (!granted) {
        prefBrowser.checked = false;
      }
    }
  });

  // Theme choice buttons inside Settings
  document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const chosen = btn.dataset.themeChoice;
      applyTheme(chosen);
      state.preferences = { ...state.preferences, theme: chosen };
      if (state.user) {
        try {
          await saveUserPreferences(state.user.uid, state.preferences);
          showToast(`Switched to ${chosen} theme.`, 'success');
        } catch (err) {
          console.error(err);
          showToast('Could not save theme preference.', 'error');
        }
      }
    });
  });

  // Profile Update Form
  profileForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    setFieldError('profile-name-input', 'profile-name-error', '');
    const newName = profileNameInput.value.trim();

    if (newName.length < 2) {
      setFieldError('profile-name-input', 'profile-name-error', 'Enter a display name (at least 2 characters).');
      return;
    }

    profileSaveBtn.disabled = true;
    profileSaveSpinner.classList.remove('hidden');
    try {
      const savedName = await updateUserProfileName(state.user, newName);
      populateSidebarUser({ ...state.user, displayName: savedName });
      showToast('Profile updated.', 'success');

      await emitNotificationIfAllowed(state.user.uid, state.preferences, {
        title: 'Profile updated',
        message: `Your display name is now "${savedName}".`,
        type: 'system_profile_updated',
        relatedTaskId: '',
      });
    } catch (err) {
      console.error(err);
      showToast('Failed to update profile.', 'error');
    } finally {
      profileSaveBtn.disabled = false;
      profileSaveSpinner.classList.add('hidden');
    }
  });

  // Preferences Save Form
  prefsForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.user) return;

    const browserAllowed =
      prefBrowser.checked && supportsBrowserNotifications() && Notification.permission === 'granted';

    const nextPrefs = {
      inAppEnabled: prefInApp.checked,
      browserEnabled: browserAllowed,
      taskActivityEnabled: prefTaskActivity.checked,
      deadlineRemindersEnabled: prefDeadline.checked,
      overdueAlertsEnabled: prefOverdue.checked,
      theme: getActiveTheme(),
    };

    prefsSaveBtn.disabled = true;
    prefsSaveSpinner.classList.remove('hidden');
    try {
      const saved = await saveUserPreferences(state.user.uid, nextPrefs);
      state.preferences = saved;
      syncPreferencesUI(saved);
      showToast('Notification preferences saved.', 'success');

      await emitNotificationIfAllowed(state.user.uid, saved, {
        title: 'Settings updated',
        message: 'Your notification preferences have been saved to your account.',
        type: 'system_settings_updated',
        relatedTaskId: '',
      });
    } catch (err) {
      console.error(err);
      showToast('Failed to save preferences.', 'error');
    } finally {
      prefsSaveBtn.disabled = false;
      prefsSaveSpinner.classList.add('hidden');
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') mobileDrawer.close();
  });

  const cleanup = () => {
    if (state.unsubscribeNotifs) {
      state.unsubscribeNotifs();
      state.unsubscribeNotifs = null;
    }
    if (state.unsubscribePrefs) {
      state.unsubscribePrefs();
      state.unsubscribePrefs = null;
    }
  };

  logoutBtn?.addEventListener('click', async () => {
    logoutBtn.disabled = true;
    cleanup();
    try {
      await logoutUser();
      window.location.replace('./login.html');
    } catch (err) {
      logoutBtn.disabled = false;
      console.error(err);
      showToast('Sign out failed.', 'error');
    }
  });

  watchAuthState((user) => {
    if (!user) {
      cleanup();
      window.location.replace('./login.html');
      return;
    }

    state.user = user;
    populateSidebarUser(user);
    profileNameInput.value = user.displayName || user.email?.split('@')[0] || '';
    profileEmailInput.value = user.email || '';
    updateBrowserPermissionUI();

    authGate.classList.add('hidden');
    appShell.classList.remove('hidden');

    cleanup();

    state.unsubscribePrefs = subscribeToPreferences(
      user.uid,
      (prefs) => {
        state.preferences = prefs;
        syncPreferencesUI(prefs);
      },
      (err) => console.warn(err)
    );

    state.unsubscribeNotifs = subscribeToNotifications(
      user.uid,
      (notifications) => {
        const unread = notifications.filter((n) => !n.isRead).length;
        updateSidebarUnreadBadge(unread);
      },
      (err) => console.warn(err)
    );
  });
}

// ============================================================================
// Bootstrap by Page Type
// ============================================================================

const page = document.body?.dataset?.page;
if (page === 'login') {
  initLoginPage();
} else if (page === 'register') {
  initRegisterPage();
} else if (page === 'dashboard') {
  initDashboardPage();
} else if (page === 'notifications') {
  initNotificationsPage();
} else if (page === 'settings') {
  initSettingsPage();
}
