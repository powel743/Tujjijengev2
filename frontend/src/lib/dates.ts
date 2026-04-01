import { format, formatDistanceToNow, isPast, isToday, isTomorrow, differenceInDays } from 'date-fns';
import { enUS } from 'date-fns/locale';

// Kenya timezone offset: EAT = UTC+3
// date-fns works with local time, so we rely on the browser's system timezone.
// In production, the app should be served to Kenyan users who have EAT set.

export function formatDate(date: string | Date): string {
  return format(new Date(date), 'd MMM yyyy', { locale: enUS });
}

export function formatDateTime(date: string | Date): string {
  return format(new Date(date), 'd MMM yyyy, HH:mm', { locale: enUS });
}

export function formatShortDate(date: string | Date): string {
  return format(new Date(date), 'dd/MM/yy', { locale: enUS });
}

export function formatTimeAgo(date: string | Date): string {
  return formatDistanceToNow(new Date(date), { addSuffix: true, locale: enUS });
}

/**
 * Friendly due date label — used in dashboard "Due in X days"
 */
export function formatDueDate(dueDate: string | Date): string {
  const d = new Date(dueDate);
  if (isPast(d)) return 'Overdue';
  if (isToday(d)) return 'Due today';
  if (isTomorrow(d)) return 'Due tomorrow';
  const days = differenceInDays(d, new Date());
  return `Due in ${days} days`;
}

export function daysUntil(dueDate: string | Date): number {
  return Math.max(0, differenceInDays(new Date(dueDate), new Date()));
}

export function isOverdue(dueDate: string | Date): boolean {
  return isPast(new Date(dueDate));
}