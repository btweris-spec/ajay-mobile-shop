const DAY = 86400000;
const IST = 330 * 60000;
export const localDay = (time: number) => new Date(time + IST).toISOString().slice(0, 10);

type Counts = { downloads: number; instagram: number; updates: number; opens: number };
type Daily = Counts & { day: string };
const blank = (): Counts => ({ downloads:0, instagram:0, updates:0, opens:0 });
const sum = (rows: Daily[]) => rows.reduce((counts, row) => {
  counts.downloads += row.downloads;
  counts.instagram += row.instagram;
  counts.updates += row.updates;
  counts.opens += row.opens;
  return counts;
}, blank());

export function timeline(rows: Daily[], started: number, now: number) {
  const since = localDay(started);
  const today = localDay(now);
  const points = (length: number, monthly: boolean) =>
    Array.from({ length }, (_, i) => {
      const back = length - i - 1;
      const period = monthly
        ? new Date(Date.UTC(+today.slice(0,4), +today.slice(5,7)-1-back, 1)).toISOString().slice(0,7)
        : localDay(now - back * DAY);
      const available = period >= since.slice(0, period.length);
      return {period, available, ...sum(rows.filter(r => r.day.startsWith(period)))};
    });
  return {since, started, now, totals:sum(rows), days:points(7,false), months:points(12,true)};
}

type Asset = { name: string; download_count: number };
export type ReleaseSummary = { checked: number; versions: {version:string; downloads:number}[] };
export function summarizeAssets(assets: Asset[]) {
  const versions = assets.flatMap(asset => {
    const match = asset.name.match(/-(\d+\.\d+\.\d+)\.apk$/i);
    if (!match || !Number.isSafeInteger(asset.download_count) || asset.download_count < 0) return [];
    return [{version:match[1], downloads:asset.download_count}];
  });
  return versions.sort((a,b) => b.version.localeCompare(a.version, "en", {numeric:true}));
}
