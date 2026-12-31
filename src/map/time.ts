// Times in answers and writes. D stands for https://docs.oracle.com/en/cloud/saas/netsuite/ns-online-help/
// D section_157305090645.html (2017-07-21T17:32:28Z, 2017-07-21, and a time of day such as 17:32:28)
// D section_4407050795.html (the time zones, among them GMT)
import { Instant, LocalDate } from '@gimble/core';

export const dayMs = 24 * 60 * 60 * 1000;
/** The time zone every time of day is written in. */
export const writtenZone = 'GMT';

/** The instant of a date and time, absent when it is empty or not one. */
export function instantOf(value: string | undefined): Instant | undefined {
  const time = Date.parse(value ?? '');
  return Number.isNaN(time) || value?.includes('T') !== true ? undefined : Instant.parse(new Date(time).toISOString());
}

export const dateOf = (value: string | undefined) => LocalDate.safeParse(value).data;

/** Midnight UTC of a date. */
export const midnightOf = (value: string | undefined): Instant | undefined => {
  const date = dateOf(value);
  return date === undefined ? undefined : instantOf(`${date}T00:00:00Z`);
};

export const dayOf = (instant: string) => new Date(instant).toISOString().slice(0, 10);
export const timeOf = (instant: string) => new Date(instant).toISOString().slice(11, 16);

/** What a clock in a time zone shows at a moment, as if it were UTC. Undefined for a zone that does not exist. */
function clockAt(time: number, timeZone: string): number | undefined {
  try {
    const shown = new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short', timeStyle: 'medium' }).format(time);
    return Date.parse(`${shown.replace(' ', 'T')}Z`);
  } catch {
    return undefined;
  }
}

/** The moment when a clock in a time zone shows this date and time of day. */
export function momentOf(date: string | undefined, time: string | undefined, zone: string): Instant | undefined {
  const shown = Date.parse(`${dateOf(date) ?? ''}T${time ?? ''}Z`);
  if (Number.isNaN(shown)) return undefined;
  let moment = shown;
  // The offset at the first guess can be that of before a change of the clocks. The second round corrects it.
  for (let round = 0; round < 2; round += 1) {
    const clock = clockAt(moment, zone);
    if (clock === undefined) return undefined;
    moment += shown - clock;
  }
  return Instant.parse(new Date(moment).toISOString());
}
