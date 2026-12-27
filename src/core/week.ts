type WeekInfo = { weekend: number[] };

const SATURDAY_AND_SUNDAY = [6, 7];

export function weekendOf(locale: string): number[] {
  const known = new Intl.Locale(locale) as Intl.Locale & { getWeekInfo?: () => WeekInfo; weekInfo?: WeekInfo };
  const { weekend } = known.getWeekInfo?.() ?? known.weekInfo ?? { weekend: SATURDAY_AND_SUNDAY };
  return weekend.map((day) => day % 7);
}

export const WEEKEND = weekendOf(navigator.language);

export const workWeekStart = (weekend: number[]) => (weekend[weekend.length - 1] + 1) % 7;
