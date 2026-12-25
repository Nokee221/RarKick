/** Line icons, 24×24, one stroke width everywhere. */
const PATHS = {
  home: "M4 11l8-6 8 6v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z",
  cup: "M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3",
  gift: "M4 10h16v3H4zM5.5 13h13v7.5h-13zM12 10v10.5M12 10S7 9.8 7 6.8C7 4 11 4 12 10c1-6 5-6 5-3.2 0 3-5 3.2-5 3.2z",
  mountain: "M2.5 20 9.5 8l4 6.5 2-3L21.5 20zM9.5 8V3l4.5 1.8-4.5 1.8",
  versus: "M8 7a3 3 0 1 0 0 .01M16 7a3 3 0 1 0 0 .01M2.5 20v-2a4 4 0 0 1 4-4h2M21.5 20v-2a4 4 0 0 0-4-4h-2M12 11v9",
  bell: "M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4",
  clock: "M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
  phone: "M8 3h8a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM12 9v6M9 12h6",
  book: "M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5v13",
  exit: "M10 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M10 12h10M16.5 8.5 20 12l-3.5 3.5",
  pencil: "M5 19l1-4L16 5l3 3L9 18z",
  sound: "M4 10v4h3.5L12 18V6L7.5 10zM15.5 9.5a3.5 3.5 0 0 1 0 5M18 7a7 7 0 0 1 0 10",
  mute: "M4 10v4h3.5L12 18V6L7.5 10zM16 10l4 4M20 10l-4 4",
  share: "M12 15V4M8 7.5 12 3.5l4 4M6 12H5v8h14v-8h-1",
  mail: "M4 6h16v12H4zM4.500 6.500l7.500 6.500 7.500-6.500",
  check: "M5 12.500l4.500 4.500L19 7.500",
  back: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  close: "M6 6l12 12M18 6 6 18",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6zM12 15v2",
  medal: "M12 14a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM8.5 13 7 21l5-2.5 5 2.5-1.5-8",
  star: "M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.9z",
  retry: "M20 12a8 8 0 1 1-2.3-5.700M20 3v4h-4",
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 22, className = "" }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`flex-none ${className}`}>
      <path d={PATHS[name]} />
    </svg>
  );
}
