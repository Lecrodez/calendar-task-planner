export const DAY_MINUTES = 24 * 60;
export const HOUR_HEIGHT = 72;
export const EVENT_MIN_HEIGHT = 17;
const MIN_EVENT_MINUTES = Math.ceil(EVENT_MIN_HEIGHT * 60 / HOUR_HEIGHT);
export const RESIZE_STEP = 15;
const MAX_DURATION = 7 * DAY_MINUTES;
export const CATEGORIES = [
  { key: '', title: 'Входящие', color: 'inbox', defaultColor: '#a99cf1' },
  { key: 'important_urgent', title: 'Важные и срочные', color: 'rose', defaultColor: '#f694ad' },
  { key: 'important_not_urgent', title: 'Важные и несрочные', color: 'violet', defaultColor: '#bcabff' },
  { key: 'not_important_urgent', title: 'Неважные и срочные', color: 'amber', defaultColor: '#f0ca78' },
  { key: 'not_important_not_urgent', title: 'Неважные и несрочные', color: 'mint', defaultColor: '#84dfbc' },
];

const categoryMap = new Map(CATEGORIES.map((category) => [category.key, category]));
export const categoryFor = (key) => categoryMap.get(key) || CATEGORIES[0];
export const pad = (n) => String(n).padStart(2, '0');
export const timeLabel = (minutes) => pad(Math.floor(minutes / 60)) + ':' + pad(minutes % 60);
export const localDate = (date) => date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
export const minuteOfDay = (date) => date.getHours() * 60 + date.getMinutes();

export function timelineMinute(pixels) {
  const minute = Math.floor(pixels * 60 / HOUR_HEIGHT / RESIZE_STEP) * RESIZE_STEP;
  return Math.max(0, Math.min(DAY_MINUTES - RESIZE_STEP, minute));
}
export const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);
export const titleDate = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
export const shortDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' });
export const weekday = new Intl.DateTimeFormat('ru-RU', { weekday: 'long' });
export const zoneLabel = new Intl.DateTimeFormat('ru-RU', { timeZoneName: 'shortOffset' })
  .formatToParts(new Date()).find((part) => part.type === 'timeZoneName')?.value || 'Местное время';

export function dayStart(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function shiftDay(date, offset) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset);
}

export function atTime(day, time) {
  if (!day || !time) throw new Error('Выбери дату и время.');
  const [year, month, date] = day.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const result = new Date(year, month - 1, date, hour, minute);
  if (!Number.isFinite(+result) || localDate(result) !== day || timeLabel(minuteOfDay(result)) !== time) {
    throw new Error('Выбери существующие дату и время.');
  }
  return result;
}

export function durationOf(task) {
  if (!task.start_at || !task.end_at) return 60;
  return Math.max(1, Math.round((new Date(task.end_at) - new Date(task.start_at)) / 60000));
}

export function schedule(start, duration) {
  return { start_at: start.toISOString(), end_at: new Date(+start + duration * 60000).toISOString() };
}

export function* copyIntervals(start, duration, frequency, through) {
  if (!start) {
    yield undefined;
    return;
  }
  if (frequency === 'once') {
    yield schedule(start, duration);
    return;
  }
  const last = atTime(through, '23:59');
  if (last < start) throw new Error('Дата окончания повторов должна быть не раньше первой копии.');

  for (let index = 0; ; index++) {
    const next = new Date(start);
    if (frequency === 'monthly') {
      next.setDate(1);
      next.setMonth(start.getMonth() + index);
      const monthEnd = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
      next.setDate(Math.min(start.getDate(), monthEnd));
    } else {
      next.setDate(start.getDate() + index * (frequency === 'weekly' ? 7 : 1));
    }
    if (!Number.isFinite(+next) || next > last) return;
    yield schedule(next, duration);
  }
}

export function resizeEnd(task, minuteChange) {
  const duration = durationOf(task);
  const min = Math.min(duration, RESIZE_STEP);
  const max = Math.max(duration, MAX_DURATION);
  const desired = Math.min(max, Math.max(min, duration + minuteChange));
  if (desired === duration) return task.end_at;
  return new Date(+new Date(task.end_at) + (desired - duration) * 60000).toISOString();
}

export function dayEvents(tasks, day) {
  const next = shiftDay(day, 1);
  const events = [];
  for (const task of tasks) {
    if (!task.start_at || !task.end_at) continue;
    const start = new Date(task.start_at);
    const end = new Date(task.end_at);
    if (!(start < next && end > day)) continue;
    const from = start < day ? 0 : minuteOfDay(start);
    const to = end >= next ? DAY_MINUTES : minuteOfDay(end);
    events.push({ task, from, to: Math.max(from + 1, to),
      endsHere: end <= next, label: timeLabel(from) + '–' + timeLabel(to) });
  }
  events.sort((a, b) => a.from - b.from || b.to - a.to);

  // Each connected group of overlapping events shares the same column width.
  let group = [];
  let lanes = [];
  let groupEnd = -1;
  function finishGroup() {
    for (const event of group) event.columns = lanes.length;
    group = [];
    lanes = [];
  }
  for (const event of events) {
    event.layoutFrom = Math.min(event.from, DAY_MINUTES - MIN_EVENT_MINUTES);
    const visibleEnd = Math.max(event.to, event.layoutFrom + MIN_EVENT_MINUTES);
    if (event.layoutFrom >= groupEnd) {
      finishGroup();
      groupEnd = visibleEnd;
    } else {
      groupEnd = Math.max(groupEnd, visibleEnd);
    }
    let lane = lanes.findIndex((end) => end <= event.layoutFrom);
    if (lane === -1) lane = lanes.length;
    lanes[lane] = visibleEnd;
    event.lane = lane;
    group.push(event);
  }
  finishGroup();
  return events;
}
