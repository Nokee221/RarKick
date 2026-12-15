/**
 * How many more days the question stock lasts: each day takes one question
 * from each of `perDay` different categories (src/domain/dailySet.ts), so a
 * category counts for at most one question a day.
 */
export function daysCovered(stockByCategory: number[], perDay: number): number {
  let days = 0;
  while (stockByCategory.reduce((sum, s) => sum + Math.min(s, days + 1), 0) >= perDay * (days + 1)) days++;
  return days;
}
