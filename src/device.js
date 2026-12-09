import { Capacitor, registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { CapacitorCalendar } from '@ebarooni/capacitor-calendar';

const BackupFiles = registerPlugin('BackupFiles');
const reminderTitle = 'Напоминание от Базы';
const reminderChannel = 'task-reminders';
export const isNativeAndroid = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
export const saveBackupFile = (name, contents) => BackupFiles.save({ name, contents });

export async function askNotificationPermission() {
  const current = await LocalNotifications.checkPermissions();
  const status = current.display === 'granted' ? current : await LocalNotifications.requestPermissions();
  return status.display;
}

function notificationId(taskId) {
  let hash = 0;
  for (const char of String(taskId)) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return (Math.abs(hash) % 2147483647) || 1;
}

let reminderQueue = Promise.resolve();
export function syncTaskReminders(tasks, enabled) {
  const work = reminderQueue.then(() => reconcileReminders(tasks, enabled));
  reminderQueue = work.catch(() => {});
  return work;
}

async function reconcileReminders(tasks, enabled) {
  if (!isNativeAndroid()) return;
  const { notifications } = await LocalNotifications.getPending();
  const desired = new Map();
  const ids = new Set();
  if (enabled && (await LocalNotifications.checkPermissions()).display === 'granted') {
    await LocalNotifications.createChannel({
      id: reminderChannel, name: 'Напоминания о задачах',
      description: 'Напоминания о запланированных задачах', importance: 4, vibration: true,
    });
    const orderedTasks = [...tasks].sort((a, b) => a.id.localeCompare(b.id));
    for (const task of orderedTasks) {
      const at = new Date(task.reminderAt);
      if (task.done || !task.reminderAt || !(at.getTime() > Date.now())) continue;
      let id = notificationId(task.id);
      while (ids.has(id)) id = id === 2147483646 ? 1 : id + 1;
      ids.add(id);
      desired.set(id, {
        id, title: reminderTitle, body: task.title,
        schedule: { at, allowWhileIdle: true },
        channelId: reminderChannel, isExactNotification: false, extra: { taskId: task.id },
      });
    }
  }
  const obsolete = [];
  for (const existing of notifications) {
    const next = desired.get(existing.id);
    if (next && existing.body === next.body && existing.extra?.taskId === next.extra.taskId &&
        new Date(existing.schedule?.at).getTime() === next.schedule.at.getTime()) {
      desired.delete(existing.id);
    } else {
      obsolete.push({ id: existing.id });
    }
  }
  if (obsolete.length) await LocalNotifications.cancel({ notifications: obsolete });
  const pending = [...desired.values()].filter(item => item.schedule.at.getTime() > Date.now());
  if (pending.length) await LocalNotifications.schedule({ notifications: pending });
}

async function allowCalendarAccess() {
  const { result } = await CapacitorCalendar.requestFullCalendarAccess();
  if (result !== 'granted') throw new Error('Разреши доступ к календарю в настройках Android.');
}

function modifyCalendarEvent(event) {
  // The Android calendar bridge exposes modifyEvent as a callback.
  return new Promise((resolve, reject) => {
    CapacitorCalendar.modifyEvent(event, (_result, error) => {
      if (error) reject(error);
      else resolve();
    }).catch(reject);
  });
}

export async function addOrUpdateCalendarEvent(task) {
  if (!isNativeAndroid()) throw new Error('Календарь доступен в Android-приложении.');
  const reminderTime = task.reminderAt?.slice(11, 16);
  const startDate = new Date(`${task.due}T${reminderTime || '09:00'}`).getTime();
  if (!Number.isFinite(startDate)) throw new Error('Укажи корректный срок задачи.');
  await allowCalendarAccess();
  const event = {
    title: task.title,
    description: task.description || 'Добавлено из приложения База',
    startDate, endDate: startDate + 30 * 60 * 1000,
    alerts: [-10], color: '#586CE8',
  };
  if (task.calendarEventId) {
    try {
      await modifyCalendarEvent({ ...event, id: task.calendarEventId });
      return task.calendarEventId;
    } catch (error) {
      if (error.code !== 'EB-CLDR-0002') throw error;
    }
  }
  const { result: calendars } = await CapacitorCalendar.listCalendars();
  const writable = calendars.filter(calendar => calendar.allowsContentModifications);
  const calendar = writable.find(item => item.visible) ?? writable[0];
  if (!calendar) throw new Error('Добавь календарь с возможностью записи в приложении «Календарь».');
  const { id } = await CapacitorCalendar.createEvent({ ...event, calendarId: calendar.id });
  if (!id) throw new Error('Календарь не подтвердил создание события.');
  return id;
}

export async function removeCalendarEvent(id) {
  await allowCalendarAccess();
  try {
    await CapacitorCalendar.deleteEvent({ id });
  } catch (error) {
    if (error.code !== 'EB-CLDR-0002') throw error;
  }
}
