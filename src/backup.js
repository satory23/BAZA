const text = (value, limit, required = false) =>
  typeof value === 'string' && value.length <= limit && (!required || value.trim().length > 0);
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const whole = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;

export function isDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isReminderTime(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) &&
    isDateKey(value.slice(0, 10)) && Number.isFinite(new Date(value).getTime());
}

function uniqueRecords(items, valid) {
  return Array.isArray(items) && items.every(item => record(item) && text(item.id, 100, true) && valid(item)) &&
    new Set(items.map(item => item.id)).size === items.length;
}

export function parseBackup(raw) {
  const data = JSON.parse(raw);
  const validTasks = t => text(t.title, 80, true) && (t.description === undefined || text(t.description, 500)) &&
    ([undefined, null, ''].includes(t.due) || isDateKey(t.due)) &&
    ([undefined, null, ''].includes(t.reminderAt) || isReminderTime(t.reminderAt)) &&
    ['low', 'medium', 'high'].includes(t.priority) && text(t.category, 80) && typeof t.done === 'boolean';
  const validActions = a => text(a.title, 45, true) && (a.detail === undefined || text(a.detail, 90)) &&
    (a.icon === undefined || text(a.icon, 30)) &&
    (a.days === undefined || (Array.isArray(a.days) && a.days.length > 0 && a.days.every(day => whole(day, 0, 6)))) &&
    (a.checks === undefined || (record(a.checks) && Object.entries(a.checks).every(([day, value]) => isDateKey(day) && typeof value === 'boolean')));
  const validGroups = g => text(g.title, 38, true) && text(g.icon, 30) && text(g.color, 30) && uniqueRecords(g.actions, validActions);
  if (!record(data) || (data.version !== undefined && data.version !== 1) ||
      !uniqueRecords(data.tasks, validTasks) || !uniqueRecords(data.groups, validGroups)) {
    throw new Error('Неверный формат резервной копии.');
  }

  const { profile, settings, sessions, notificationsOn } = data;
  if (profile !== undefined && (!record(profile) || !text(profile.name, 30, true) || !text(profile.subtitle, 56) ||
      (profile.avatar !== undefined && !text(profile.avatar, 30)) || !text(profile.color, 30))) throw new Error('Некорректный профиль.');
  if (settings !== undefined && (!record(settings) || !whole(settings.work, 1, 180) ||
      !whole(settings.shortBreak, 1, 60) || !whole(settings.longBreak, 1, 90))) throw new Error('Некорректные интервалы таймера.');
  if (sessions !== undefined && !whole(sessions, 0, Number.MAX_SAFE_INTEGER)) throw new Error('Некорректный счётчик сессий.');
  if (notificationsOn !== undefined && typeof notificationsOn !== 'boolean') throw new Error('Некорректные настройки уведомлений.');

  return {
    tasks: data.tasks.map(({ id, title, description = '', due, reminderAt, priority, category, done }) =>
      ({ id, title, description, due: due || '', reminderAt: reminderAt || '', priority, category, done })),
    groups: data.groups,
    profile,
    settings,
    sessions,
    notificationsOn,
  };
}
