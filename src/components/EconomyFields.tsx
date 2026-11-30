import { useMemo } from 'react';
import { SelectField } from '@capra/core';
import { timeZoneLabel, timeZoneList, type RollCall } from '../lib/settings';

const pad = (n: number) => String(n).padStart(2, '0');
/** 00:00 to 23:45 in 15-minute steps; the id is the minute of the day (spec 046 D7). */
export const TIME_ITEMS = Array.from({ length: 96 }, (_, i) => ({ id: String(i * 15), label: `${pad(Math.floor(i / 4))}:${pad((i % 4) * 15)}` }));

/** Economy's two choices: the time of the roll call (15-minute steps) and the time zone (any IANA zone, searchable). */
export function EconomyFields({ rollCall, onChange }: { rollCall: RollCall; onChange: (r: RollCall) => void }) {
  const zoneItems = useMemo(() => {
    const zones = timeZoneList();
    if (!zones.includes(rollCall.tz)) zones.push(rollCall.tz);
    return zones.map((z) => ({ id: z, label: timeZoneLabel(z) }));
  }, [rollCall.tz]);
  return (
    <>
      <SelectField label="Send the roll call at" items={TIME_ITEMS} value={String(rollCall.hour * 60 + rollCall.minute)}
        onChange={(k) => { if (k == null) return; const m = Number(k); onChange({ ...rollCall, hour: Math.floor(m / 60), minute: (m % 60) as RollCall['minute'] }); }} />
      <SelectField label="Time zone" items={zoneItems} value={rollCall.tz} canSearch searchPlaceholder="Search time zones"
        onChange={(k) => k != null && onChange({ ...rollCall, tz: String(k) })} />
    </>
  );
}
