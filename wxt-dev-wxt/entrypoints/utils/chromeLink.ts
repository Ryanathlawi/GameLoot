import {browser} from "wxt/browser";
import {Platforms} from "@/entrypoints/enums/platforms.ts";
import type {FreeGame} from "@/entrypoints/types/freeGame.ts";
import {ACTIVITY_LOG_KEY, type ActivityEntry} from "@/entrypoints/utils/activityLog.ts";
import {EPIC_CLAIMED_KEY, EPIC_UNAVAILABLE_KEY, readProductKeys, withEpicClaimStatus} from "@/entrypoints/utils/epicGames.ts";
import {activeProblem, healthKey, type HealthError, type PlatformHealth} from "@/entrypoints/utils/health.ts";
import {isListOnly, LIST_ONLY_KEY} from "@/entrypoints/utils/listOnly.ts";
import {LOGIN_STATE_KEYS} from "@/entrypoints/utils/loginState.ts";
import type {AccessGroup} from "@/entrypoints/utils/optionalAccess.ts";
import {PENDING_REDEMPTIONS_STORAGE_KEY} from "@/entrypoints/utils/pendingRedemptions.ts";
import {enabledStores} from "@/entrypoints/utils/platformToggles.ts";

export const DESKTOP_EXTENSION_ID = "fppeicdhjkmnmlbpimohcndinappgnhe";
export const CHROME_LINK_URL = "http://127.0.0.1:47615/link";
export const CHROME_LINK_KEY = "chromeLink";
export const CHROME_LINK_ON_KEY = "chromeLinkCheck";
export const CHROME_LINK_ALARM = "chromeLink";
export const IS_DESKTOP_APP_KEY = "isDesktopApp";
const LINK_MAX_AGE_MS = 3 * 24 * 60 * 60_000;
const LINK_LIVE_MS = 100_000;
const GAME_KEYS = ["epicGames", "primeGamingGames", "steamGames", "gogGames", "indieGalaGames"];
const COMMANDS = ["claim", "retryEpicClaim"];

type Stored = Record<string, unknown>;

export interface LinkedStore {
    loggedIn: boolean;
    problem: HealthError | null;
}

export interface ChromeLink {
    at: number;
    auto: boolean;
    isClaiming: boolean;
    counter: number;
    codes: number;
    stores: Partial<Record<Platforms, LinkedStore>>;
    games: FreeGame[];
    activity: ActivityEntry[];
}

function array<T>(value: unknown): T[] {
    return Array.isArray(value) ? value as T[] : [];
}

export function buildChromeLink(stored: Stored, granted: ReadonlySet<AccessGroup>, now = Date.now()): ChromeLink {
    const health = (platform: Platforms, stage: "claim" | "check") => activeProblem(stored[healthKey(platform, stage)] as PlatformHealth | null);
    return {
        at: now,
        auto: stored.active !== false && !isListOnly(stored[LIST_ONLY_KEY]),
        isClaiming: stored.isClaiming === true,
        counter: Number(stored.counter) || 0,
        codes: array(stored[PENDING_REDEMPTIONS_STORAGE_KEY]).length,
        stores: Object.fromEntries(enabledStores(stored, granted).map((platform) => [platform, {
            loggedIn: stored[LOGIN_STATE_KEYS[platform]] === true,
            problem: health(platform, "claim") ?? health(platform, "check"),
        }])),
        games: withEpicClaimStatus(GAME_KEYS.flatMap((key) => array<FreeGame>(stored[key])),
            readProductKeys(stored[EPIC_CLAIMED_KEY]), readProductKeys(stored[EPIC_UNAVAILABLE_KEY])),
        activity: array<ActivityEntry>(stored[ACTIVITY_LOG_KEY]),
    };
}

export function readChromeLink(stored: Stored): ChromeLink | null {
    const link = stored[CHROME_LINK_KEY] as Partial<ChromeLink> | null | undefined;
    if (stored[CHROME_LINK_ON_KEY] === false || !link || typeof link !== "object" || typeof link.at !== "number") return null;
    const isWeb = (url: unknown) => typeof url === "string" && url.startsWith("https://");
    return {
        at: link.at,
        auto: link.auto === true,
        isClaiming: link.isClaiming === true && isChromeLive(link.at),
        counter: Math.max(0, Math.floor(Number(link.counter) || 0)),
        codes: Math.max(0, Math.floor(Number(link.codes) || 0)),
        stores: link.stores && typeof link.stores === "object" ? link.stores : {},
        games: array<FreeGame>(link.games).filter((game) => typeof game?.title === "string" && isWeb(game.link))
            .map((game) => isWeb(game.img) ? game : {...game, img: ""}),
        activity: array<ActivityEntry>(link.activity).filter((entry) => typeof entry?.text === "string" && typeof entry.at === "string"),
    };
}

export function isChromeLive(at: number, now = Date.now()): boolean {
    return now - at < LINK_LIVE_MS;
}

export function linkedStores(stored: Stored, now = Date.now()): Platforms[] {
    const link = readChromeLink(stored);
    if (!link || now - link.at > LINK_MAX_AGE_MS) return [];
    return Object.values(Platforms).filter((platform) => link.stores[platform]?.loggedIn === true);
}

export async function startChromeLink(readAccess: () => Promise<ReadonlySet<AccessGroup>>, run: (action: string) => unknown): Promise<void> {
    if (browser.runtime.id !== DESKTOP_EXTENSION_ID) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sync = async () => {
        const stored = await browser.storage.local.get(null);
        if (stored[IS_DESKTOP_APP_KEY] === true) return;
        try {
            const response = await fetch(CHROME_LINK_URL, {
                method: "POST", body: JSON.stringify(buildChromeLink(stored, await readAccess())), signal: AbortSignal.timeout(5000),
            });
            const {command} = await response.json() as {command?: string};
            if (command && COMMANDS.includes(command)) void run(command);
        } catch {
            return;
        }
    };
    browser.alarms.onAlarm.addListener((alarm) => {
        if (alarm.name === CHROME_LINK_ALARM) void sync();
    });
    browser.storage.onChanged.addListener((_changes, area) => {
        if (area !== "local") return;
        clearTimeout(timer);
        timer = setTimeout(() => void sync(), 1000);
    });
    void sync();
    if (!(await browser.alarms.get(CHROME_LINK_ALARM))) await browser.alarms.create(CHROME_LINK_ALARM, {periodInMinutes: 0.5});
}
