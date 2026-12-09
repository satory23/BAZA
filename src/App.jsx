import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LocalNotifications } from '@capacitor/local-notifications';
import {
  Activity, AlarmClock, ArrowDown, ArrowUpRight, Bell, CalendarDays, Check, CheckCheck,
  CheckCircle2, ChevronDown, Clock3, Coffee, Download, Flame, Focus, Leaf, ListTodo,
  Menu, MoreHorizontal, Pause, Pencil, Play, Plus, Search, Settings2, Sparkles, Sun,
  Sunrise, Timer, Trash2, X, Zap, UserRound, Heart, FolderHeart, CalendarCheck,
  BellRing, Link2, CircleCheck, ChevronRight, PartyPopper, LayoutDashboard, Droplets,
} from 'lucide-react';
import { addOrUpdateCalendarEvent, askNotificationPermission, isNativeAndroid, removeCalendarEvent, saveBackupFile, syncTaskReminders } from './device';
import { isDateKey, isReminderTime, parseBackup } from './backup';
import { createDemoData } from './demoData';
import { profileInitials } from './profile';
import { defaultIntervals, useFocusTimer } from './useFocusTimer';

const todayKey = (date = new Date()) => [
  date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0'),
].join('-');
const isOnTodayList = (task, day) => !task.done && (!task.due || task.due <= day);
const scheduledToday = (action, date) => !action.days || action.days.includes(date.getDay());
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const readStore = (key, fallback) => { try { const x = localStorage.getItem(key); return x ? JSON.parse(x) : fallback; } catch { return fallback; } };
const fmtDate = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
const weekNames = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
const priorityNames = { high: 'Высокий', medium: 'Средний', low: 'Низкий' };
const seedGroups = [
  { id: 'g-morning', title: 'Спокойное утро', icon: '🌤️', color: 'mint', actions: [
    { id: 'a-water', title: 'Стакан воды', detail: 'Начать день с заботы', icon: '💧', days: [0,1,2,3,4,5,6], checks: {} },
    { id: 'a-stretch', title: 'Растяжка', detail: '10 минут для себя', icon: '🌿', days: [0,1,2,3,4,5,6], checks: {} },
  ] },
  { id: 'g-evening', title: 'Тихий вечер', icon: '🌙', color: 'lavender', actions: [
    { id: 'a-read', title: 'Чтение', detail: '15 страниц перед сном', icon: '📖', days: [0,1,2,3,4,5,6], checks: {} },
  ] },
];
const legacyGroups = () => {
  const legacy = readStore('baza.rituals', []);
  return legacy.length ? [{ id: 'g-personal', title: 'Мои ритуалы', icon: '🌿', color: 'mint', actions: legacy.map(r => ({ ...r, icon: r.icon || '✨' })) }] : seedGroups;
};

const demoPreviewKey = 'baza.demoPreviewLoaded';

function missingItems(current, examples) {
  const existingIds = new Set(current.map(item => item.id));
  return examples.filter(item => !existingIds.has(item.id));
}

export default function App() {
  const [previewDemo] = useState(() =>
    import.meta.env.VITE_BAZA_AUTO_DEMO === 'true' && !readStore(demoPreviewKey, false)
      ? createDemoData(new Date(), todayKey) : null,
  );
  const [tasks, setTasks] = useState(() => {
    const saved = readStore('baza.tasks', [
      { id: 't1', title: 'Собрать структуру презентации', description: 'Продумать главный тезис и последовательность слайдов', due: todayKey(), priority: 'high', category: 'Работа', done: false },
      { id: 't2', title: 'Ответить на письма команды', description: '', due: todayKey(), priority: 'medium', category: 'Работа', done: false },
    ]);
    return previewDemo ? [...saved, ...missingItems(saved, previewDemo.tasks)] : saved;
  });
  const [groups, setGroups] = useState(() => {
    const saved = readStore('baza.ritualGroups', legacyGroups());
    return previewDemo ? [...saved, ...missingItems(saved, previewDemo.groups)] : saved;
  });
  const [profile, setProfile] = useState(() => readStore('baza.profile', { name: 'Маша', subtitle: 'Твой спокойный день', color: 'peach' }));
  const [settings, setSettings] = useState(() => readStore('baza.settings', defaultIntervals));
  const [notificationsOn, setNotificationsOn] = useState(() => readStore('baza.notificationsOn', false));
  const [page, setPage] = useState('overview');
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const searchRef = useRef(null);
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState('');
  const [mobileNav, setMobileNav] = useState(false);
  const [sessions, setSessions] = useState(() => {
    const count = readStore('baza.sessions', 0);
    return Number.isSafeInteger(count) && count >= 0 ? count : 0;
  });
  const [now, setNow] = useState(() => new Date());
  const [notificationPermission, setNotificationPermission] = useState('prompt');
  const [notificationBusy, setNotificationBusy] = useState(false);
  const onTimerFinish = useCallback(mode => {
    if (mode === 'work') setSessions(count => count + 1);
    setToast(mode === 'work' ? 'Фокус-сессия завершена. Время выдохнуть ☕' : 'Перерыв закончился. Можно продолжать ✨');
  }, []);
  const { mode: timerMode, seconds, total: timerTotal, running, toggle: toggleTimer, reset: resetTimer } =
    useFocusTimer(settings, onTimerFinish);
  const importRef = useRef(null);
  const native = isNativeAndroid();
  const initials = profileInitials(profile.name);

  useEffect(() => localStorage.setItem('baza.tasks', JSON.stringify(tasks)), [tasks]);
  useEffect(() => localStorage.setItem('baza.ritualGroups', JSON.stringify(groups)), [groups]);
  useEffect(() => {
    if (previewDemo) localStorage.setItem(demoPreviewKey, 'true');
  }, [previewDemo]);
  useEffect(() => localStorage.setItem('baza.profile', JSON.stringify(profile)), [profile]);
  useEffect(() => localStorage.setItem('baza.settings', JSON.stringify(settings)), [settings]);
  useEffect(() => localStorage.setItem('baza.notificationsOn', JSON.stringify(notificationsOn)), [notificationsOn]);
  useEffect(() => localStorage.setItem('baza.sessions', String(sessions)), [sessions]);
  useEffect(() => {
    const updateClock = () => setNow(new Date());
    const interval = setInterval(updateClock, 15000);
    document.addEventListener('visibilitychange', updateClock);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', updateClock);
    };
  }, []);
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(''), 3000); return () => clearTimeout(id); }, [toast]);
  const [searchRequested, requestSearch] = useState(false);
  const openTaskSearch = useCallback(() => {
    setPage('tasks');
    setMobileNav(false);
    setFilter('all');
    requestSearch(true);
  }, []);
  useEffect(() => {
    function onKey(event) {
      if (!modal && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openTaskSearch();
      }
      if (event.key === 'Escape' && !document.querySelector('.modal-card[aria-busy="true"]')) {
        setModal(null);
        setMobileNav(false);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal, openTaskSearch]);

  useEffect(() => {
    if (searchRequested && page === 'tasks') {
      searchRef.current?.focus();
      requestSearch(false);
    }
  }, [page, searchRequested]);
  useEffect(() => {
    const nodes = document.querySelectorAll('.scroll-reveal:not(.revealed)');
    if (!('IntersectionObserver' in window)) { nodes.forEach(n => n.classList.add('revealed')); return; }
    const observer = new IntersectionObserver(entries => entries.forEach(entry => { if (entry.isIntersecting) { entry.target.classList.add('revealed'); observer.unobserve(entry.target); } }), { threshold: .08, rootMargin: '0px 0px -20px 0px' });
    nodes.forEach(n => observer.observe(n));
    return () => observer.disconnect();
  }, [page, tasks.length, groups.length]);
  useEffect(() => {
    if (!native) return;
    const checkPermission = () => {
      if (!document.hidden) LocalNotifications.checkPermissions()
        .then(status => setNotificationPermission(status.display)).catch(() => {});
    };
    checkPermission();
    document.addEventListener('visibilitychange', checkPermission);
    return () => document.removeEventListener('visibilitychange', checkPermission);
  }, [native]);
  useEffect(() => {
    if (!native || (notificationsOn && notificationPermission === 'prompt')) return;
    let current = true;
    syncTaskReminders(tasks, notificationsOn && notificationPermission === 'granted').catch(() => {
      if (current) setToast('Не удалось обновить расписание напоминаний');
    });
    return () => { current = false; };
  }, [native, tasks, notificationsOn, notificationPermission]);

  const day = todayKey(now);
  const activeTasks = tasks.filter(t => !t.done);
  const todayTasks = tasks.filter(task => isOnTodayList(task, day));
  const pendingReminders = notificationsOn && notificationPermission === 'granted'
    ? tasks.filter(t => !t.done && t.reminderAt && new Date(t.reminderAt) > now)
      .sort((a, b) => new Date(a.reminderAt) - new Date(b.reminderAt))
    : [];
  const allActions = groups.flatMap(g => g.actions.map(a => ({ ...a, groupId: g.id })));
  const todayActions = allActions.filter(action => scheduledToday(action, now));
  const checkedActions = todayActions.filter(action => action.checks?.[day]).length;
  const progress = Math.round(checkedActions / Math.max(todayActions.length, 1) * 100);
  const completedCount = tasks.filter(t => t.done).length;
  const filteredTasks = useMemo(() => tasks.filter(t => {
    const matches = `${t.title} ${t.description} ${t.category}`.toLowerCase().includes(query.trim().toLowerCase());
    const mode = filter === 'today' ? isOnTodayList(t, day) : filter === 'active' ? !t.done : filter === 'completed' ? t.done : true;
    return matches && mode;
  }).sort((a,b)=>Number(a.done)-Number(b.done)), [tasks, filter, query, day]);
  const nav = [
    { id:'overview', label:'Обзор', icon:LayoutDashboard },
    { id:'tasks', label:'Мои задачи', icon:ListTodo, count:activeTasks.length },
    { id:'rituals', label:'Ритуалы', icon:FolderHeart, count:groups.length },
    { id:'focus', label:'Фокус', icon:Focus },
  ];
  const go = id => { setPage(id); setMobileNav(false); window.scrollTo({ top:0, behavior:'smooth' }); };
  const announce = text => setToast(text);

  const saveTask = async ({ syncCalendar, ...data }) => {
    const previous = tasks.find(task => task.id === data.id);
    const initialEventId = previous?.calendarEventId || '';
    const saved = { ...data, id: data.id || uid(), calendarEventId: initialEventId };
    setTasks(current => previous ? current.map(task => task.id === saved.id ? saved : task) : [saved, ...current]);

    let message = previous ? 'Изменения сохранены' : 'Задача добавлена';
    if (native && saved.reminderAt && !saved.done && (!notificationsOn || notificationPermission !== 'granted')) {
      message += '. Включи уведомления, чтобы получить напоминание.';
    }
    try {
      let calendarEventId = initialEventId;
      if (syncCalendar) {
        calendarEventId = await addOrUpdateCalendarEvent(saved);
        message = 'Задача сохранена в календаре телефона';
      } else if (native && initialEventId && window.confirm('Удалить событие из календаря телефона?')) {
        await removeCalendarEvent(initialEventId);
        calendarEventId = '';
        message = 'Связь с календарём удалена';
      }
      if (calendarEventId !== initialEventId) {
        setTasks(current => current.map(task => task.id === saved.id ? { ...task, calendarEventId } : task));
      }
    } catch (error) {
      console.warn('Calendar sync failed', error);
      message = `Задача сохранена. ${typeof error?.message === 'string' ? error.message : 'Проверь доступ к календарю.'}`;
    }
    announce(message);
    setModal(null);
  };
  const removeTask = async task => {
    if (!window.confirm(`Удалить задачу «${task.title}»?`)) return;
    if (native && task.calendarEventId && window.confirm('Также удалить событие из календаря телефона?')) {
      try {
        await removeCalendarEvent(task.calendarEventId);
      } catch (error) {
        console.warn('Calendar removal failed', error);
        announce('Не удалось удалить событие. Проверь доступ к календарю и повтори.');
        return;
      }
    }
    setTasks(current => current.filter(item => item.id !== task.id));
    announce('Задача удалена');
  };
  const toggleTask = task => {
    setTasks(current => current.map(item => item.id === task.id ? { ...item, done: !item.done } : item));
    if (!task.done) announce('Отлично! Ещё один шаг позади ✨');
  };
  const toggleAction = (groupId, actionId) => {
    const date = new Date();
    const key = todayKey(date);
    setGroups(current => current.map(group => group.id === groupId ? {
      ...group,
      actions: group.actions.map(action => action.id === actionId && scheduledToday(action, date)
        ? { ...action, checks: { ...action.checks, [key]: !action.checks?.[key] } } : action),
    } : group));
  };
  const saveGroup = data => {
    setGroups(current => data.id ? current.map(group => group.id === data.id ? { ...group, ...data } : group)
      : [...current, { ...data, id: uid(), actions: [] }]);
    setModal(null);
    announce(data.id ? 'Группа обновлена' : 'Группа ритуалов создана');
  };
  const saveAction = ({ groupId, ...data }) => {
    const sourceId = modal.groupId;
    const actionId = data.id || uid();
    setGroups(current => {
      if (!current.some(group => group.id === groupId)) return current;
      const existing = current.find(group => group.id === sourceId)?.actions.find(item => item.id === data.id);
      const action = { ...existing, ...data, id: actionId, checks: existing?.checks ?? {} };
      return current.map(group => {
        if (group.id === groupId) {
          const actions = existing && sourceId === groupId
            ? group.actions.map(item => item.id === actionId ? action : item)
            : [...group.actions, action];
          return { ...group, actions };
        }
        if (existing && group.id === sourceId) {
          return { ...group, actions: group.actions.filter(item => item.id !== actionId) };
        }
        return group;
      });
    });
    setModal(null);
    announce(data.id ? 'Действие обновлено' : 'Действие добавлено в ритуал');
  };
  const deleteAction = (groupId, action) => { setGroups(old=>old.map(g=>g.id===groupId?{...g,actions:g.actions.filter(a=>a.id!==action.id)}:g)); announce('Действие удалено'); };
  const deleteGroup = group => { if (!window.confirm(`Удалить группу «${group.title}» и ${group.actions.length} ${group.actions.length===1?'действие':'действий'}?`)) return; setGroups(old=>old.filter(g=>g.id!==group.id)); announce('Группа ритуалов удалена'); };
  const toggleNotifications = async enabled => {
    if (!native) {
      announce('Напоминания доступны в установленном Android-приложении');
      return;
    }
    setNotificationBusy(true);
    try {
      const permission = enabled ? await askNotificationPermission() : notificationPermission;
      setNotificationPermission(permission);
      if (enabled && permission !== 'granted') {
        announce('Разреши уведомления в настройках Android');
        return;
      }
      setNotificationsOn(enabled);
      announce(enabled ? 'Напоминания включены' : 'Напоминания выключены');
    } catch {
      announce('Не удалось изменить настройки напоминаний');
    } finally {
      setNotificationBusy(false);
    }
  };
  const addDemoData = () => {
    const demo = createDemoData(new Date(), todayKey);
    if (!missingItems(tasks, demo.tasks).length && !missingItems(groups, demo.groups).length) {
      announce('Примеры уже добавлены');
      return;
    }
    setTasks(current => [...current, ...missingItems(current, demo.tasks)]);
    setGroups(current => [...current, ...missingItems(current, demo.groups)]);
    announce('Примеры добавлены в задачи и ритуалы');
  };

  const exportData = async () => {
    const name = `baza-backup-${day}.json`;
    const portableTasks = tasks.map(({ calendarEventId, ...task }) => task);
    const contents = JSON.stringify({ version: 1, tasks: portableTasks, groups, profile: { ...profile, avatar: initials }, settings, sessions, notificationsOn }, null, 2);
    try {
      if (native) {
        if (!(await saveBackupFile(name, contents)).saved) return;
      } else {
        const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      announce('Резервная копия сохранена');
    } catch {
      announce('Не удалось сохранить резервную копию');
    }
  };
  const importData = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const data = parseBackup(await file.text());
      if (!window.confirm('Заменить текущие задачи и ритуалы содержимым резервной копии?')) return;
      setTasks(current => data.tasks.map(task => ({ ...task,
        calendarEventId: current.find(item => item.id === task.id)?.calendarEventId || '',
      })));
      setGroups(data.groups);
      if (data.profile) setProfile(data.profile);
      if (data.settings) { setSettings(data.settings); resetTimer(); }
      if (data.sessions !== undefined) setSessions(data.sessions);
      if (data.notificationsOn !== undefined) setNotificationsOn(data.notificationsOn);
      announce('Данные восстановлены');
    } catch {
      announce('Файл резервной копии повреждён или имеет неверный формат');
    }
  };
  const timerProgress=1-Math.min(seconds/timerTotal, 1);
  const mins=String(Math.floor(seconds/60)).padStart(2,'0'); const secs=String(seconds%60).padStart(2,'0');

  return <div className="app-shell">
    <aside className={`sidebar ${mobileNav?'mobile-open':''}`}>
      <div className="brand"><div className="brand-mark"><span/><span/><span/><span/></div><span>база</span><button className="mobile-close icon-button" onClick={()=>setMobileNav(false)} aria-label="Закрыть меню"><X size={18}/></button></div>
      <div className="workspace-label">ЛИЧНОЕ ПРОСТРАНСТВО</div>
      <div className="workspace-switch"><div className="avatar">{initials}</div><span><b>Моё пространство</b><small>Личный план</small></span><ChevronDown size={16}/></div>
      <div className="nav-label">МЕНЮ</div>
      <nav className="side-nav">{nav.map(item=><button key={item.id} className={`nav-item ${page===item.id?'active':''}`} onClick={()=>go(item.id)}><item.icon size={18}/><span>{item.label}</span>{item.count>0&&<small>{item.count}</small>}</button>)}</nav>
      <div className="sidebar-bottom"><div className="mini-quote"><Sparkles size={16}/><p>Маленькие шаги каждый день приводят к большим переменам.</p><span>— Джеймс Клир</span></div><button className={`nav-item ${page==='settings'?'active':''}`} onClick={()=>go('settings')}><Settings2 size={18}/><span>Настройки</span></button><button className={`profile-row profile-button ${page==='profile'?'profile-active':''}`} onClick={()=>go('profile')}><div className={`avatar avatar-soft ${profile.color}`}>{initials}</div><span><b>{profile.name}</b><small>{profile.subtitle}</small></span><MoreHorizontal size={18}/></button></div>
    </aside>
    {mobileNav&&<button className="scrim" onClick={()=>setMobileNav(false)} aria-label="Закрыть меню"/>}
    <main className="main-area">
      <header className="topbar"><button className="icon-button menu-button" onClick={()=>setMobileNav(true)} aria-label="Открыть меню"><Menu size={21}/></button><div className="breadcrumb">Моё пространство <span>/</span> <b>{[...nav,{id:'notifications',label:'Уведомления'},{id:'profile',label:'Профиль'},{id:'settings',label:'Настройки'}].find(x=>x.id===page)?.label}</b></div><div className="top-actions"><div className="today-pill"><CalendarDays size={15}/>{new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'short'}).format(now)}</div><button className="icon-button notification" aria-label="Уведомления" onClick={()=>go('notifications')}><Bell size={18}/>{pendingReminders.length>0&&<i/>}</button><button className={`avatar avatar-small ${profile.color}`} onClick={()=>go('profile')} aria-label="Профиль">{initials}</button></div></header>
      <div className="content-wrap">
        {page==='overview'&&<>
          <section className="welcome-row scroll-reveal"><div><div className="eyebrow"><Sun size={15}/>{fmtDate.format(now)}</div><h1>Хорошего дня, {profile.name} <span>✦</span></h1><p>Не нужно успеть всё. Достаточно начать с главного.</p></div><button className="primary-button" onClick={()=>setModal({type:'task'})}><Plus size={18}/>Новая задача</button></section>
          <section className="stats-grid"> <StatCard icon={ListTodo} label="Задачи на сегодня" value={todayTasks.length} note={`${completedCount} выполнено всего`} color="blue"/><StatCard icon={Heart} label="Действия ритуалов" value={`${checkedActions}/${todayActions.length}`} note={`${progress}% дневного ритма`} color="peach"/><StatCard icon={Clock3} label="Фокус-сессии" value={sessions} note="за всё время" color="lavender"/><StatCard icon={CheckCircle2} label="Все задачи" value={activeTasks.length} note="осталось в списке" color="mint"/></section>
          <section className="overview-grid"><div className="panel tasks-panel scroll-reveal"><div className="panel-heading"><div><div className="section-kicker">ПЛАН НА ДЕНЬ</div><h2>Твои задачи <span className="count-bubble">{todayTasks.length}</span></h2></div><button className="text-link" onClick={()=>go('tasks')}>Все задачи <ArrowUpRight size={15}/></button></div>{todayTasks.length?<div className="task-list">{todayTasks.slice(0,5).map(t=><TaskRow key={t.id} task={t} onToggle={toggleTask} onEdit={()=>setModal({type:'task',data:t})} onDelete={()=>removeTask(t)}/>)}</div>:<EmptyState icon={CheckCheck} title="На сегодня всё чисто" text="Добавь задачу, когда появится новый план." action="Добавить задачу" onAction={()=>setModal({type:'task'})}/>}<button className="add-inline" onClick={()=>setModal({type:'task'})}><Plus size={16}/>Добавить задачу</button></div>
            <div className="panel rituals-panel scroll-reveal"><div className="panel-heading"><div><div className="section-kicker">ЗАБОТА О СЕБЕ</div><h2>Твои ритуалы <span className="count-bubble">{groups.length}</span></h2></div><button className="icon-button subtle" onClick={()=>go('rituals')} aria-label="Все ритуалы"><ArrowUpRight size={17}/></button></div><div className="ritual-progress"><div className="progress-track"><div style={{width:`${progress}%`}}/></div><span>{progress}%</span></div><div className="ritual-list">{todayActions.slice(0,4).map(a=><RitualRow key={`${a.groupId}:${a.id}`} ritual={a} day={day} onToggle={()=>toggleAction(a.groupId,a.id)} onEdit={()=>go('rituals')}/>)}</div><button className="add-inline" onClick={()=>setModal({type:'group'})}><Plus size={16}/>Новая группа ритуалов</button></div></section>
          <section className="focus-banner scroll-reveal"><div className="focus-art"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="focus-core"><Focus size={27}/></div><Sparkles className="sparkle s-one" size={16}/><Sparkles className="sparkle s-two" size={12}/></div><div className="focus-copy"><div className="section-kicker">ВРЕМЯ СОСРЕДОТОЧИТЬСЯ</div><h2>Один шаг за раз.</h2><p>Выдели время на важное — остальное подождёт.</p></div><div className="focus-cta"><span><Clock3 size={15}/>{settings.work} минут фокуса</span><button onClick={()=>go('focus')}>Начать сессию <ArrowUpRight size={16}/></button></div></section>
        </>}
        {page==='tasks'&&<><PageHeading kicker="ПЛАНИРОВАНИЕ" title="Мои задачи" description="Собери мысли в список и двигайся в своём темпе." action={<button className="primary-button" onClick={()=>setModal({type:'task'})}><Plus size={18}/>Новая задача</button>}/><div className="toolbar"><div className="filter-tabs">{[['all','Все'],['today','Сегодня'],['active','Активные'],['completed','Выполненные']].map(([id,label])=><button key={id} className={filter===id?'selected':''} onClick={()=>setFilter(id)}>{label}</button>)}</div><label className="search-box"><Search size={16}/><input ref={searchRef} aria-label="Найти задачу" placeholder="Найти задачу..." value={query} onChange={e=>setQuery(e.target.value)}/><kbd>⌘ K</kbd></label></div><div className="panel task-page-panel scroll-reveal">{filteredTasks.length?filteredTasks.map(t=><TaskRow key={t.id} task={t} onToggle={toggleTask} onEdit={()=>setModal({type:'task',data:t})} onDelete={()=>removeTask(t)}/>):<EmptyState icon={ListTodo} title="Здесь пока пусто" text="Попробуй изменить фильтр или создай новую задачу." action="Создать задачу" onAction={()=>setModal({type:'task'})}/>}</div></>}
        {page==='rituals'&&<><PageHeading kicker="ПРИВЫЧКИ В ТВОЁМ РИТМЕ" title="Группы ритуалов" description="Собирай действия в утренние, вечерние и любые свои ритуалы." action={<button className="primary-button" onClick={()=>setModal({type:'group'})}><Plus size={18}/>Новая группа</button>}/><div className="ritual-overview scroll-reveal"><div className="donut" style={{'--progress':`${progress*3.6}deg`}}><div><b>{progress}%</b><small>сегодня</small></div></div><div><div className="section-kicker">ТВОЙ ДЕНЬ</div><h2>{checkedActions===todayActions.length&&todayActions.length?'Все действия на сегодня выполнены':'Маленькие шаги складываются'}</h2><p>{checkedActions} из {todayActions.length} действий отмечено · {groups.length} групп</p></div></div><div className="ritual-groups">{groups.map(group=><RitualGroup key={group.id} group={group} now={now} onEditGroup={()=>setModal({type:'group',data:group})} onDeleteGroup={()=>deleteGroup(group)} onAddAction={()=>setModal({type:'action',groupId:group.id})} onEditAction={action=>setModal({type:'action',groupId:group.id,data:action})} onDeleteAction={action=>deleteAction(group.id,action)} onToggle={action=>toggleAction(group.id,action.id)}/>)}</div>{!groups.length&&<EmptyState icon={FolderHeart} title="Создай свою первую группу" text="Например, утро, вечер или забота о себе." action="Добавить группу" onAction={()=>setModal({type:'group'})}/>}</>}
        {page==='focus'&&<><PageHeading kicker="ГЛУБОКАЯ РАБОТА" title="Время для фокуса" description="Одна задача, спокойный ритм и никаких лишних отвлечений."/><div className="focus-page-grid"><div className="panel timer-panel"><div className="timer-tabs">{[['work','Фокус',Focus],['short','Короткий отдых',Coffee],['long','Длинный отдых',Leaf]].map(([id,label,Icon])=><button key={id} className={timerMode===id?'selected':''} onClick={()=>{if (timerMode !== id) resetTimer(id)}}><Icon size={15}/>{label}</button>)}</div><div className="timer-face"><svg viewBox="0 0 260 260" className="timer-ring"><circle className="ring-bg" cx="130" cy="130" r="116"/><circle className="ring-value" cx="130" cy="130" r="116" style={{strokeDashoffset:728*(1-timerProgress)}}/></svg><div className="timer-center"><span className="timer-mode-label">{timerMode==='work'?'ПОРА СОСРЕДОТОЧИТЬСЯ':timerMode==='short'?'КОРОТКИЙ ОТДЫХ':'ДЛИННЫЙ ОТДЫХ'}</span><strong>{mins}:{secs}</strong><small>{running?'Ты справляешься. Продолжай.':'Твоё время принадлежит тебе.'}</small></div></div><div className="timer-controls"><button className="primary-button timer-main-button" onClick={toggleTimer}>{running?<><Pause size={18}/>Пауза</>:<><Play size={18} fill="currentColor"/>{seconds===timerTotal?(timerMode==='work'?'Начать фокус':'Начать отдых'):'Продолжить'}</>}</button><button className="icon-button reset-button" onClick={()=>resetTimer()} aria-label="Сбросить таймер"><AlarmClock size={18}/></button></div><div className="session-count"><div className="session-dots">{Array.from({length:4},(_,i)=><span key={i} className={i<sessions%5?'done':''}/>)}</div><span>{sessions} завершённых сессий</span></div></div><aside className="focus-side"><div className="panel focus-tip"><div className="tip-icon"><Zap size={19}/></div><div className="section-kicker">НЕБОЛЬШОЙ СОВЕТ</div><h3>Сделай паузу от шума</h3><p>Убери телефон подальше, закрой лишние вкладки и выбери одну задачу. Твоё внимание — ценный ресурс.</p><div className="tip-footer"><Sparkles size={15}/>Мягкий фокус без давления</div></div><div className="panel session-settings"><h3><Settings2 size={17}/>Ритм таймера</h3><div><span>Фокус</span><b>{settings.work} мин</b></div><div><span>Короткий отдых</span><b>{settings.shortBreak} мин</b></div><div><span>Длинный отдых</span><b>{settings.longBreak} мин</b></div><button className="text-link" onClick={()=>go('settings')}>Изменить интервалы <ArrowUpRight size={15}/></button></div></aside></div></>}
        {page==='notifications'&&<><PageHeading kicker="ВСЁ В НУЖНЫЙ МОМЕНТ" title="Напоминания" description={native?'Управляй напоминаниями на телефоне.':'Системные напоминания доступны в приложении для Android.'}/><div className="panel notify-control scroll-reveal"><div className="notify-big-icon"><BellRing size={22}/></div><div className="notify-copy"><h3>Уведомления о задачах</h3><p>{notificationsOn && notificationPermission === 'granted'?'Напоминания будут приходить на это устройство.':native?'Включи уведомления, чтобы не пропустить важные дела.':'В браузере системные напоминания недоступны.'}</p></div><Switch checked={notificationsOn && notificationPermission === 'granted'} disabled={!native || notificationBusy} onChange={toggleNotifications}/></div><div className="reminders-heading"><div><div className="section-kicker">БЛИЖАЙШИЕ НАПОМИНАНИЯ</div><h2>В расписании <span className="count-bubble">{pendingReminders.length}</span></h2></div><button className="text-link" onClick={()=>go('tasks')}>Все задачи <ArrowUpRight size={15}/></button></div>{pendingReminders.length?<div className="reminder-list">{pendingReminders.map(t=><div className="panel reminder-item scroll-reveal" key={t.id}><div className="reminder-clock"><Clock3 size={18}/></div><div><b>{t.title}</b><p>{new Date(t.reminderAt).toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</p></div><button className="icon-button" onClick={()=>setModal({type:'task',data:t})} aria-label="Изменить напоминание"><Pencil size={15}/></button></div>)}</div>:<EmptyState icon={AlarmClock} title="Пока нет напоминаний" text={native?'Добавь дату и время напоминания в задачу — она появится здесь.':'Задачи можно планировать по срокам.'} action={native?'Создать задачу':undefined} onAction={()=>setModal({type:'task'})}/>}{native&&<div className="info-note"><Bell size={16}/><span>Напоминания срабатывают на устройстве. На Android 13 и новее нужно разрешить уведомления.</span></div>}</>}
        {page==='profile'&&<><PageHeading kicker="ТВОИ ЛИЧНЫЕ ДАННЫЕ" title="Профиль" description="Пусть База обращается к тебе так, как тебе нравится." action={<button className="primary-button" onClick={()=>setModal({type:'profile'})}><Pencil size={16}/>Изменить профиль</button>}/><div className="profile-hero scroll-reveal"><div className={`profile-avatar-large ${profile.color}`}>{initials}</div><div><div className="section-kicker">МОЁ ПРОСТРАНСТВО</div><h2>{profile.name}</h2><p>{profile.subtitle}</p></div><button className="icon-button profile-edit-shortcut" onClick={()=>setModal({type:'profile'})} aria-label="Редактировать профиль"><Pencil size={16}/></button></div><div className="profile-stat-grid"><StatCard icon={ListTodo} label="Задач выполнено" value={completedCount} note="в твоём темпе" color="blue"/><StatCard icon={FolderHeart} label="Группы ритуалов" value={groups.length} note={`${allActions.length} действий внутри`} color="peach"/><StatCard icon={Clock3} label="Фокус-сессии" value={sessions} note="с начала работы" color="lavender"/></div><button className="panel profile-settings-link" onClick={()=>go('settings')}><div className="settings-icon"><Settings2 size={19}/></div><span><b>Настройки пространства</b><small>Таймер, резервные копии и предпочтения</small></span><ChevronRight size={18}/></button></>}
        {page==='settings'&&<><PageHeading kicker="ТВОЁ ПРОСТРАНСТВО" title="Настройки" description="Подстрой Базу под свой ритм и привычки."/><div className="settings-layout"><div className="panel settings-card scroll-reveal"><div className="settings-title"><div className="settings-icon"><Timer size={19}/></div><div><h3>Интервалы фокуса</h3><p>Настрой длительность рабочих сессий и отдыха.</p></div></div><div className="settings-fields"><NumberSetting label="Фокус" suffix="мин" value={settings.work} min={1} max={180} onChange={v=>setSettings(s=>({...s,work:v}))}/><NumberSetting label="Короткий отдых" suffix="мин" value={settings.shortBreak} min={1} max={60} onChange={v=>setSettings(s=>({...s,shortBreak:v}))}/><NumberSetting label="Длинный отдых" suffix="мин" value={settings.longBreak} min={1} max={90} onChange={v=>setSettings(s=>({...s,longBreak:v}))}/></div></div><div className="panel settings-card scroll-reveal"><div className="settings-title"><div className="settings-icon mint-icon"><Activity size={19}/></div><div><h3>Твои данные</h3><p>Данные хранятся на устройстве. Можно сохранить копию.</p></div></div><div className="data-actions"><button className="secondary-button" onClick={exportData}><Download size={17}/>Скачать копию</button><button className="secondary-button" onClick={()=>importRef.current?.click()}><ArrowDown size={17}/>Восстановить копию</button><button className="secondary-button" onClick={addDemoData}><Sparkles size={17}/>Добавить тестовые данные</button><input ref={importRef} type="file" accept="application/json,.json" hidden onChange={importData}/></div></div><div className="panel settings-card scroll-reveal"><div className="settings-title"><div className="settings-icon lavender-icon"><BellRing size={19}/></div><div><h3>Напоминания</h3><p>Управляй уведомлениями, которые приходят на телефон.</p></div></div><button className="text-link settings-action" onClick={()=>go('notifications')}>Открыть настройки уведомлений <ArrowUpRight size={15}/></button></div><div className="version-note">База · Версия 1.1.2 <span>Сделано с заботой о твоём фокусе</span></div></div></>}
      </div>
    </main>
    <nav className="mobile-bottom-nav">{nav.slice(0,4).map(item=><button key={item.id} className={page===item.id?'active':''} onClick={()=>go(item.id)}><item.icon size={19}/><span>{item.label}</span></button>)}</nav>
    {modal?.type==='task'&&<TaskModal task={modal.data} enabledCalendar={native} onClose={()=>setModal(null)} onSave={saveTask}/>}
    {modal?.type==='group'&&<GroupModal group={modal.data} onClose={()=>setModal(null)} onSave={saveGroup}/>}
    {modal?.type==='action'&&<ActionModal action={modal.data} groupId={modal.groupId} groups={groups} onClose={()=>setModal(null)} onSave={saveAction}/>}
    {modal?.type==='profile'&&<ProfileModal profile={profile} onClose={()=>setModal(null)} onSave={data=>{setProfile(data);setModal(null);announce('Профиль обновлён')}}/>}
    {toast&&<div className="toast" role="status"><CheckCircle2 size={17}/>{toast}</div>}
  </div>;
}

function StatCard({icon:Icon,label,value,note,color}) { return <div className="stat-card scroll-reveal"><div className={`stat-icon ${color}`}><Icon size={18}/></div><div className="stat-label">{label}</div><div className="stat-value">{value}</div><div className="stat-note">{note}</div><div className={`stat-decoration ${color}`}/></div>; }
function PageHeading({kicker,title,description,action}) { return <div className="page-heading"><div><div className="section-kicker">{kicker}</div><h1>{title}</h1><p>{description}</p></div>{action}</div>; }
function EmptyState({icon:Icon,title,text,action,onAction}) { return <div className="empty-state"><div><Icon size={22}/></div><b>{title}</b><p>{text}</p>{action&&<button className="text-link" onClick={onAction}>{action}<ArrowUpRight size={15}/></button>}</div>; }
function TaskRow({task,onToggle,onEdit,onDelete}) {
  const [showBurst,setShowBurst]=useState(false); const prior=useRef(task.done);
  useEffect(()=>{const completedNow=!prior.current&&task.done;prior.current=task.done;if(!task.done)setShowBurst(false);if(completedNow){setShowBurst(true);const id=setTimeout(()=>setShowBurst(false),850);return()=>clearTimeout(id)}},[task.done]);
  return <div className={`task-row ${task.done?'is-done':''} ${showBurst?'just-completed':''}`}><button className={`task-check ${task.done?'checked':''}`} onClick={()=>onToggle(task)} aria-label={task.done?'Отметить невыполненной':'Отметить выполненной'}>{task.done&&<Check size={13}/>}</button>{showBurst&&<span className="completion-spark"><i/><i/><i/><i/><i/><i/></span>}<div className="task-main"><div className="task-title-line"><b>{task.title}</b>{task.due&&<span className={`task-date ${task.due<todayKey()&&!task.done?'overdue':''}`}><CalendarDays size={12}/>{task.due===todayKey()?'Сегодня':new Date(`${task.due}T00:00:00`).toLocaleDateString('ru-RU',{day:'numeric',month:'short'})}</span>}</div>{task.description&&<p>{task.description}</p>}<div className="task-meta"><span className={`priority-tag ${task.priority}`}><i/>{priorityNames[task.priority]||'Средний'}</span><span className="category-tag">{task.category||'Без категории'}</span>{task.reminderAt&&<span className="reminder-tag"><Bell size={11}/>{new Date(task.reminderAt).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'})}</span>}{task.calendarEventId&&<span className="calendar-tag"><CalendarCheck size={11}/>Календарь</span>}</div></div><div className="task-actions"><button className="icon-button row-action" onClick={onEdit} title="Редактировать"><Pencil size={15}/></button><button className="icon-button row-action danger-hover" onClick={onDelete} title="Удалить"><Trash2 size={15}/></button></div></div>;
}
function RitualRow({ritual,day,onToggle,onEdit}) { const done=!!ritual.checks?.[day]; return <div className={`ritual-row ${done?'done':''}`}><button className="ritual-emoji" onClick={onEdit}>{ritual.icon}</button><div className="ritual-copy"><b>{ritual.title}</b><small>{ritual.detail||'Твой маленький шаг'}</small></div><button className={`ritual-check ${done?'checked':''}`} onClick={onToggle} aria-label={done?'Снять отметку':'Отметить действие'}>{done?<Check size={14}/>:<Plus size={15}/>}</button></div>; }
function RitualGroup({group,now,onEditGroup,onDeleteGroup,onAddAction,onEditAction,onDeleteAction,onToggle}) { const [collapsed,setCollapsed]=useState(false); const dueActions=group.actions.filter(action=>scheduledToday(action,now)); const checked=dueActions.filter(a=>a.checks?.[todayKey(now)]).length; const pct=Math.round(checked/Math.max(dueActions.length,1)*100); return <section className={`ritual-group group-${group.color||'mint'} scroll-reveal`}><div className="ritual-group-head"><button className="group-icon" onClick={()=>setCollapsed(v=>!v)}>{group.icon||'🌿'}</button><button className="group-heading-button" onClick={()=>setCollapsed(v=>!v)}><span className="section-kicker">ГРУППА РИТУАЛОВ</span><h2>{group.title}<small>{group.actions.length} {group.actions.length===1?'действие':'действий'}</small></h2></button><div className="group-progress"><div className="progress-track"><div style={{width:`${pct}%`}}/></div><small>{checked}/{dueActions.length}</small></div><div className="group-actions"><button className="icon-button row-action" onClick={onEditGroup} aria-label="Изменить группу"><Pencil size={15}/></button><button className="icon-button row-action danger-hover" onClick={onDeleteGroup} aria-label="Удалить группу"><Trash2 size={15}/></button><button className="icon-button group-collapse" onClick={()=>setCollapsed(v=>!v)} aria-label={collapsed?'Развернуть группу':'Свернуть группу'} aria-expanded={!collapsed}>{collapsed?<ChevronRight size={17}/>:<ChevronDown size={17}/>}</button></div></div>{!collapsed&&<><div className="group-action-list">{group.actions.map(action=><div className={`group-action ${action.checks?.[todayKey(now)]?'done':''}`} key={action.id}><button className="action-symbol" onClick={()=>onEditAction(action)}>{action.icon||'✨'}</button><button className={`action-done ${action.checks?.[todayKey(now)]?'checked':''}`} onClick={()=>onToggle(action)} disabled={!scheduledToday(action,now)} title={!scheduledToday(action,now)?'Не запланировано на сегодня':undefined} aria-label={action.checks?.[todayKey(now)]?'Снять отметку':'Отметить выполненным'}>{action.checks?.[todayKey(now)]?<Check size={14}/>:<CircleCheck size={17}/>}</button><div className="action-body"><b>{action.title}</b><small>{action.detail||'Маленький шаг сегодня'}</small></div><div className="action-days">{(action.days||[0,1,2,3,4,5,6]).length===7?'Ежедневно':(action.days||[]).map(d=>weekNames[(d+6)%7]).join(' · ')}</div><button className="icon-button row-action action-edit" onClick={()=>onEditAction(action)} aria-label="Редактировать действие"><Pencil size={14}/></button><button className="icon-button row-action danger-hover action-delete" onClick={()=>onDeleteAction(action)} aria-label="Удалить действие"><Trash2 size={14}/></button></div>)}</div><button className="add-action-button" onClick={onAddAction}><Plus size={16}/>Добавить действие в группу</button></>}</section>; }
function NumberSetting({label,suffix,value,min,max,onChange}) { const [draft,setDraft]=useState(String(value)); const [error,setError]=useState(''); useEffect(()=>setDraft(String(value)),[value]); const validate=()=>{const n=Number(draft);if(!draft||!Number.isInteger(n)||n<min||n>max){setError(`Введите от ${min} до ${max}`);setDraft(String(value));return;}setError('');onChange(n)};return <label className="number-setting"><span>{label}</span><div className={error?'invalid':''}><input type="number" min={min} max={max} value={draft} onChange={e=>{setDraft(e.target.value);setError('')}} onBlur={validate}/><small>{suffix}</small></div>{error&&<i>{error}</i>}</label>; }
function Switch({checked,disabled,onChange}) { return <button className={`switch ${checked?'on':''}`} onClick={()=>onChange(!checked)} role="switch" aria-label="Уведомления о задачах" aria-checked={checked} disabled={disabled}><span/></button>; }
function ModalFrame({label,title,onClose,children,onSubmit,busy=false}) { return <div className="modal-backdrop" onMouseDown={e=>e.target===e.currentTarget&&onClose()}><form className="modal-card" role="dialog" aria-modal="true" aria-label={title} aria-busy={busy} onSubmit={onSubmit} noValidate><div className="modal-header"><div><span className="section-kicker">{label}</span><h2>{title}</h2></div><button type="button" className="icon-button" onClick={onClose} aria-label="Закрыть"><X size={19}/></button></div>{children}</form></div>; }
function TaskModal({task,enabledCalendar,onClose,onSave}) { const [title,setTitle]=useState(task?.title||'');const [description,setDescription]=useState(task?.description||'');const [due,setDue]=useState(task?.due||'');const [reminderAt,setReminderAt]=useState(task?.reminderAt||'');const [priority,setPriority]=useState(task?.priority||'medium');const [category,setCategory]=useState(task?.category||'Личное');const [syncCalendar,setSyncCalendar]=useState(!!task?.calendarEventId);const [errors,setErrors]=useState({});const [saving,setSaving]=useState(false);const submit=async e=>{e.preventDefault();if(saving)return;const err={};if(!title.trim())err.title='Добавь название задачи';else if(title.trim().length<2)err.title='Минимум 2 символа';if(due&&!isDateKey(due))err.due='Выбери корректную дату';if(enabledCalendar&&reminderAt&&(!isReminderTime(reminderAt)||(reminderAt!==task?.reminderAt&&new Date(reminderAt).getTime()<=Date.now())))err.reminder='Время напоминания должно быть в будущем';if(syncCalendar&&!due)err.due='Для календаря укажи дату';setErrors(err);if(Object.keys(err).length)return;setSaving(true);try {await onSave({id:task?.id,title:title.trim(),description:description.trim(),due,reminderAt,priority,category,done:task?.done||false,syncCalendar});} finally {setSaving(false);}};return <ModalFrame label="ПЛАНИРОВАНИЕ" title={task?'Редактировать задачу':'Новая задача'} onClose={saving?()=>{}:onClose} onSubmit={submit} busy={saving}><label className={`form-field ${errors.title?'has-error':''}`}>Название задачи <em>*</em><input autoFocus value={title} onChange={e=>setTitle(e.target.value)} placeholder="Например, подготовить презентацию" aria-invalid={Boolean(errors.title)} maxLength={80}/>{errors.title&&<small>{errors.title}</small>}</label><label className="form-field">Описание <span className="optional">необязательно</span><textarea value={description} onChange={e=>setDescription(e.target.value)} placeholder="Добавь детали, чтобы ничего не забыть" rows="3" maxLength={500}/><div className="field-foot">{description.length}/500</div></label><div className="form-row"><label className={`form-field ${errors.due?'has-error':''}`}>Срок<input type="date" value={due} onChange={e=>setDue(e.target.value)}/>{errors.due&&<small>{errors.due}</small>}</label><label className="form-field">Категория<select value={category} onChange={e=>setCategory(e.target.value)}><option>Личное</option><option>Работа</option><option>Здоровье</option><option>Учёба</option></select></label></div>{enabledCalendar&&<label className={`form-field reminder-form-field ${errors.reminder?'has-error':''}`}><span><Bell size={14}/>Напомнить на телефоне <small className="optional">необязательно</small></span><input type="datetime-local" value={reminderAt} onChange={e=>setReminderAt(e.target.value)}/>{errors.reminder&&<small>{errors.reminder}</small>}<small className="field-hint">Управлять напоминаниями можно в разделе уведомлений.</small></label>}<fieldset className="priority-field"><legend>Приоритет</legend><div className="priority-options">{Object.entries(priorityNames).map(([key,label])=><button type="button" key={key} className={`priority-choice ${key} ${priority===key?'selected':''}`} onClick={()=>setPriority(key)}><i/>{label}</button>)}</div></fieldset>{enabledCalendar&&<label className="check-option"><input type="checkbox" checked={syncCalendar} onChange={e=>setSyncCalendar(e.target.checked)}/><span><CalendarCheck size={17}/><span><b>{task?.calendarEventId?'Синхронизировать с календарём':'Добавить в календарь телефона'}</b><small>Событие появится в системном календаре</small></span></span></label>}<div className="modal-footer"><button type="button" className="secondary-button" disabled={saving} onClick={onClose}>Отмена</button><button disabled={saving} className="primary-button" type="submit"><Check size={17}/>{task?'Сохранить':'Добавить задачу'}</button></div></ModalFrame>; }
function GroupModal({group,onClose,onSave}) { const [title,setTitle]=useState(group?.title||'');const [icon,setIcon]=useState(group?.icon||'🌤️');const [color,setColor]=useState(group?.color||'mint');const [error,setError]=useState('');const emojis=['🌤️','🌙','🌿','💜','🧘','🏡','💪','✨','🍵','📚'];const save=e=>{e.preventDefault();if(!title.trim()){setError('Назови группу');return;}onSave({...group,title:title.trim(),icon,color});};return <ModalFrame label="ТВОЙ РИТМ" title={group?'Настроить группу':'Новая группа ритуалов'} onClose={onClose} onSubmit={save}><label className={`form-field ${error?'has-error':''}`}>Название группы<input autoFocus value={title} onChange={e=>{setTitle(e.target.value);setError('')}} placeholder="Например, спокойное утро" maxLength={38}/>{error&&<small>{error}</small>}</label><fieldset className="priority-field"><legend>Значок</legend><div className="emoji-picker">{emojis.map(x=><button type="button" className={icon===x?'selected':''} key={x} onClick={()=>setIcon(x)}>{x}</button>)}</div></fieldset><fieldset className="priority-field"><legend>Цвет карточки</legend><div className="group-color-picker">{['mint','lavender','peach','blue'].map(c=><button type="button" className={`color-choice ${c} ${color===c?'selected':''}`} key={c} onClick={()=>setColor(c)} aria-label={c}/>)}</div></fieldset><div className="modal-footer"><button type="button" className="secondary-button" onClick={onClose}>Отмена</button><button className="primary-button" type="submit"><Check size={17}/>{group?'Сохранить':'Создать группу'}</button></div></ModalFrame>; }
function ActionModal({action,groupId,groups,onClose,onSave}) { const [title,setTitle]=useState(action?.title||'');const [detail,setDetail]=useState(action?.detail||'');const [icon,setIcon]=useState(action?.icon||'✨');const [days,setDays]=useState(action?.days||[0,1,2,3,4,5,6]);const [selectedGroup,setSelectedGroup]=useState(groupId||groups[0]?.id||'');const [error,setError]=useState('');const icons=['🌿','💧','📖','🧘','☀️','🏃','✍️','🍵','🎧','🛏️','💊','🧹'];const save=e=>{e.preventDefault();if(!title.trim()){setError('Добавь действие');return;}if(!days.length){setError('Выбери хотя бы один день');return;}onSave({...action,title:title.trim(),detail:detail.trim(),icon,days,groupId:selectedGroup});};return <ModalFrame label="ДЕЙСТВИЕ РИТУАЛА" title={action?'Изменить действие':'Новое действие'} onClose={onClose} onSubmit={save}><label className={`form-field ${error?'has-error':''}`}>Название<input autoFocus value={title} onChange={e=>{setTitle(e.target.value);setError('')}} placeholder="Например, сделать растяжку" maxLength={45}/>{error&&<small>{error}</small>}</label><label className="form-field">Небольшая подсказка <span className="optional">необязательно</span><input value={detail} onChange={e=>setDetail(e.target.value)} placeholder="10 минут, без спешки" maxLength={90}/></label>{groups.length>1&&<label className="form-field">Группа<select value={selectedGroup} onChange={e=>setSelectedGroup(e.target.value)}>{groups.map(g=><option key={g.id} value={g.id}>{g.icon} {g.title}</option>)}</select></label>}<fieldset className="priority-field"><legend>Повторять</legend><div className="day-picker">{weekNames.map((label,i)=>{const d=(i+1)%7;return <button type="button" key={label} className={days.includes(d)?'selected':''} onClick={()=>setDays(current=>current.includes(d)?current.filter(x=>x!==d):[...current,d])}>{label}</button>})}</div></fieldset><fieldset className="priority-field"><legend>Значок действия</legend><div className="emoji-picker">{icons.map(x=><button type="button" className={icon===x?'selected':''} key={x} onClick={()=>setIcon(x)}>{x}</button>)}</div></fieldset><div className="modal-footer"><button type="button" className="secondary-button" onClick={onClose}>Отмена</button><button className="primary-button" type="submit"><Check size={17}/>{action?'Сохранить':'Добавить действие'}</button></div></ModalFrame>; }
function ProfileModal({profile,onClose,onSave}) { const [name,setName]=useState(profile.name);const [subtitle,setSubtitle]=useState(profile.subtitle);const [color,setColor]=useState(profile.color);const [error,setError]=useState('');const save=e=>{e.preventDefault();if(!name.trim()){setError('Имя не может быть пустым');return;}onSave({name:name.trim(),subtitle:subtitle.trim()||'Моё личное пространство',color});};return <ModalFrame label="ПРОФИЛЬ" title="Настроить профиль" onClose={onClose} onSubmit={save}><div className="profile-preview"><div className={`profile-avatar-large ${color}`}>{profileInitials(name)}</div><span>{name||'Твоё имя'}</span></div><label className={`form-field ${error?'has-error':''}`}>Как к тебе обращаться<input autoFocus value={name} onChange={e=>{setName(e.target.value);setError('')}} maxLength={30}/>{error&&<small>{error}</small>}</label><label className="form-field">Подпись профиля<input value={subtitle} onChange={e=>setSubtitle(e.target.value)} placeholder="Например, маленькие шаги каждый день" maxLength={56}/></label><fieldset className="priority-field"><legend>Цвет</legend><div className="group-color-picker">{['peach','blue','mint','lavender'].map(c=><button type="button" className={`color-choice ${c} ${color===c?'selected':''}`} key={c} aria-label={{peach:'Персиковый',blue:'Синий',mint:'Мятный',lavender:'Сиреневый'}[c]} aria-pressed={color===c} onClick={()=>setColor(c)}/>)}</div></fieldset><div className="modal-footer"><button type="button" className="secondary-button" onClick={onClose}>Отмена</button><button className="primary-button" type="submit"><Check size={17}/>Сохранить профиль</button></div></ModalFrame>; }
