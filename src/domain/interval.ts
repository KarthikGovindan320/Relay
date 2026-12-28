export interface Interval {
  start: number;
  end: number;
}
/** Half-open periods allow a handoff exactly at the previous end. */
export function overlaps(a: Interval, b: Interval): boolean {
  return a.start < b.end && b.start < a.end;
}
