const wrap = (paths: string) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;

export const ICONS = {
    vault: wrap(`<rect x="3" y="4" width="18" height="15" rx="3"/><circle cx="12" cy="11.5" r="3.6"/><path d="M12 7.9v1.2M12 13.9v1.2M8.4 11.5h1.2M14.4 11.5h1.2M6 19v1.5M18 19v1.5"/>`),
    ticket: wrap(`<path d="M3 8a2 2 0 0 0 0 4v0a2 2 0 0 1 0 4v1a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-1a2 2 0 0 1 0-4 2 2 0 0 0 0-4V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2Z" transform="translate(0 -1)"/><path d="M9 6v2M9 11v2M9 16v2"/>`),
    key: wrap(`<circle cx="8" cy="15" r="4"/><path d="m11 12 8-8M16 7l2 2M14 9l2 2"/>`),
    scroll: wrap(`<path d="M7 4h11a2 2 0 0 1 2 2v1H9"/><path d="M7 4a2 2 0 0 0-2 2v12a2 2 0 0 1-2 0"/><path d="M5 18a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7"/><path d="M9 11h7M9 15h5"/>`),
    sliders: wrap(`<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>`),
    info: wrap(`<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.01"/>`),
    search: wrap(`<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>`),
    bolt: wrap(`<path d="M13 3 5 13h6l-1 8 8-10h-6Z"/>`),
    play: wrap(`<path d="M8 5.5v13l10.5-6.5Z"/>`),
    external: wrap(`<path d="M14 4h6v6M20 4l-8.5 8.5M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>`),
    copy: wrap(`<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>`),
    close: wrap(`<path d="M6 6l12 12M18 6 6 18"/>`),
    check: wrap(`<path d="m5 12.5 4.5 4.5L19 7.5"/>`),
    warning: wrap(`<path d="M12 4 21 19.5H3Z"/><path d="M12 10v4M12 17v.01"/>`),
    clock: wrap(`<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>`),
    download: wrap(`<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>`),
    login: wrap(`<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 16l4-4-4-4M14 12H4"/>`),
    refresh: wrap(`<path d="M20 11a8 8 0 0 0-14.6-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.6 4.5L20 16M20 20v-4h-4"/>`),
    folder: wrap(`<path d="M3.5 7a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/>`),
    command: wrap(`<path d="M9 6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3Z"/>`),
    home: wrap(`<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1Z"/>`),
    library: wrap(`<rect x="4" y="4" width="6" height="16" rx="1.5"/><rect x="12" y="4" width="8" height="7" rx="1.5"/><rect x="12" y="13" width="8" height="7" rx="1.5"/>`),
    bell: wrap(`<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15Z"/><path d="M10 20a2 2 0 0 0 4 0"/>`),
    gear: wrap(`<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.9H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 2.9-1.2V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>`),
    list: wrap(`<path d="M5 6h14M5 12h14M5 18h9"/>`),
    sort: wrap(`<path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/>`),
    arrowRight: wrap(`<path d="M5 12h14M13 6l6 6-6 6"/>`),
    arrowLeft: wrap(`<path d="M19 12H5M11 6l-6 6 6 6"/>`),
    palette: wrap(`<path d="M12 3a9 9 0 1 0 0 18c1 0 1.6-.8 1.6-1.6 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.7-1.6 1.6-1.6H16a5 5 0 0 0 5-5C21 6.6 17 3 12 3Z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="14.5" cy="7" r="1"/><circle cx="17" cy="10.5" r="1"/>`),
    shield: wrap(`<path d="M12 3.5 5 6v5.5c0 4.3 2.9 7.6 7 9 4.1-1.4 7-4.7 7-9V6Z"/><path d="m9 12 2.2 2.2L15.2 10"/>`),
    lock: wrap(`<rect x="5" y="11" width="14" height="9" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3M12 14.5v2"/>`),
    store: wrap(`<path d="M4.5 11v8a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-8M3 9l2-5h14l2 5a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0ZM10 20v-5h4v5"/>`),
    trash: wrap(`<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/>`),
    sparkle: wrap(`<path d="M12 3.5 13.8 10.2 20.5 12l-6.7 1.8L12 20.5l-1.8-6.7L3.5 12l6.7-1.8Z"/>`),
} as const;

export type IconName = keyof typeof ICONS;

export const COIN = `<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="22" fill="#FFC34D"/><circle cx="24" cy="24" r="22" fill="none" stroke="#E89A12" stroke-width="2"/><circle cx="24" cy="24" r="16.5" fill="none" stroke="#E89A12" stroke-width="1.6" stroke-dasharray="2.2 2.6"/><path d="M14.2 20.4h3.2v-3.2h3.6v3.2h3.2V24h-3.2v3.2h-3.6V24h-3.2Z" fill="#1A1433" transform="translate(-1.2 0.4)"/><circle cx="30.2" cy="21.2" r="2.5" fill="#1A1433"/><circle cx="34.6" cy="25.6" r="2.5" fill="#1A1433"/><path d="M13 14.5a14 14 0 0 1 9-5.2" fill="none" stroke="#FFE3A3" stroke-width="2" stroke-linecap="round"/></svg>`;
