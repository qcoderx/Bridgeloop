// Minimal line-icon set (24px grid, 1.75 stroke).
const P: Record<string, string> = {
  overview: "M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z",
  globe: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm-9 9h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z",
  target: "M12 3a9 9 0 1 0 9 9M12 7.5a4.5 4.5 0 1 0 4.5 4.5M12 12l7-7M16 5h3v3",
  trend: "M3 17l5.5-5.5 4 4L21 7M15 7h6v6",
  route: "M6 19a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM18 10a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM8.5 16.5H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.5",
  loop: "M7.5 8.5a4.5 4.5 0 1 0 0 7h.3c1.7 0 3-1.2 4.2-3.5S14.5 8.5 16.2 8.5h.3a4.5 4.5 0 1 1 0 7",
  leaf: "M5 19c0-8 5-13 15-14-1 10-6 15-14 15M5 19l7-7",
  shield: "M12 3l7.5 3v5.5c0 4.5-3.2 8.2-7.5 9.5-4.3-1.3-7.5-5-7.5-9.5V6L12 3Zm-3.2 9.2 2.2 2.2 4.4-4.6",
  book: "M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5v-15ZM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-5v-4.5M12 8h.01",
  alert: "M12 4 2.8 19.5h18.4L12 4Zm0 6v4m0 3h.01",
  check: "M5 12.5l4.5 4.5L19 7.5",
  x: "M6 6l12 12M18 6 6 18",
  arrow: "M5 12h14M13 6l6 6-6 6",
  reset: "M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5",
  download: "M12 4v11M7 10.5l5 5 5-5M5 20h14",
  users: "M16 20v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 18.5V20M10 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM20 20v-1.5a3.5 3.5 0 0 0-2.6-3.4M15.5 4.2a3.5 3.5 0 0 1 0 6.6",
  school: "M3 9.5 12 5l9 4.5-9 4.5-9-4.5ZM7 11.5V16c1.4 1.4 3.1 2 5 2s3.6-.6 5-2v-4.5M21 9.5V15",
  coins: "M9 11c3.3 0 6-1.1 6-2.5S12.3 6 9 6 3 7.1 3 8.5 5.7 11 9 11ZM3 8.5v4C3 13.9 5.7 15 9 15s6-1.1 6-2.5v-4M9 19c3.3 0 6-1.1 6-2.5v-4M3 12.5v4C3 17.9 5.7 19 9 19M15 10.2c3.4.1 6 1.1 6 2.3v4c0 1.4-2.7 2.5-6 2.5",
  recycle: "M7 19H4.5a1.5 1.5 0 0 1-1.3-2.3L5.5 13M10 19h9.5a1.5 1.5 0 0 0 1.3-2.3l-1.4-2.4M8.5 8.5l2.2-3.8a1.5 1.5 0 0 1 2.6 0l1.4 2.4M7 16l-1.5-3L2.5 14.5M14 22l3-3-3-3M17.5 6.5 15 7.6l-1-3",
  co2: "M7 18a4 4 0 0 1-.6-8A6 6 0 0 1 18 9.5a4.3 4.3 0 0 1-.5 8.5H7Z",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm9 3-4-4",
  layers: "M12 3 3 8l9 5 9-5-9-5ZM3 13l9 5 9-5M3 17.5l9 5 9-5",
  spark: "M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8",
  scale: "M12 4v16M5 20h14M6 8h12M6 8l-3 6a3 3 0 0 0 6 0L6 8Zm12 0-3 6a3 3 0 0 0 6 0l-3-6Z",
  calendar: "M4 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7Zm0 3h16M8 3v4M16 3v4",
  map: "M9 4 3 6.5V20l6-2.5 6 2.5 6-2.5V4l-6 2.5L9 4Zm0 0v13.5m6-11V20",
  qr: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z",
};

export function Icon({ name, size = 18, className, stroke = 1.75 }: { name: string; size?: number; className?: string; stroke?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke}
      strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={P[name] ?? P.info} />
    </svg>
  );
}

export function Logo({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-label="BridgeLoop">
      <rect x="1" y="1" width="38" height="38" rx="11" fill="#001011" stroke="#FFFFFC" strokeWidth="2" />
      <path d="M11 20a5.6 5.6 0 1 1 8.6 4.7" stroke="#6CCFF6" strokeWidth="3.2" fill="none" strokeLinecap="round" />
      <path d="M29 20a5.6 5.6 0 1 1-8.6-4.7" stroke="#98CE00" strokeWidth="3.2" fill="none" strokeLinecap="round" />
      <circle cx="20" cy="20" r="2.3" fill="#FFFFFC" />
    </svg>
  );
}
