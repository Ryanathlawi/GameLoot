import "./fonts.css";
import "./switch.css";
import "./desktop.css";
import {browser} from "wxt/browser";
import {clear, h, morphChildren, svg, type Child} from "./dom.ts";
import {heroArt} from "./heroArt.ts";
import {describeLog} from "./logText.ts";
import {COIN, ICONS, type IconName} from "./icons.ts";
import {Platforms} from "@/entrypoints/enums/platforms.ts";
import type {FreeGame} from "@/entrypoints/types/freeGame.ts";
import {ClaimFrequency, ClaimFrequencyLabelKeys} from "@/entrypoints/enums/claimFrequency.ts";
import {formatLocale, t} from "@/entrypoints/utils/i18n.ts";
import {EPIC_CLAIMED_KEY, EPIC_UNAVAILABLE_KEY, withEpicClaimStatus} from "@/entrypoints/utils/epicGames.ts";
import {parseGameDate, withoutEnded} from "@/entrypoints/utils/gameDates.ts";
import {canRetryClaim, healthHelp, healthLabel, healthTooltip, pendingReasonText, platformLabel, runStatusLabel} from "@/entrypoints/utils/popupText.ts";
import {activeProblem, healthKey, type HealthError, type PlatformHealth} from "@/entrypoints/utils/health.ts";
import {LOGIN_STATE_KEYS} from "@/entrypoints/utils/loginState.ts";
import {storeLoginUrl} from "@/entrypoints/utils/loginUrls.ts";
import {PENDING_REDEMPTIONS_STORAGE_KEY, pendingRedemptionKey, readPendingRedemption, type PendingRedemption} from "@/entrypoints/utils/pendingRedemptions.ts";
import {armRedeemCode} from "@/entrypoints/utils/redeemHandoff.ts";
import {ACTIVITY_LOG_KEY, type ActivityEntry} from "@/entrypoints/utils/activityLog.ts";
import {ALARM_NAME, FIRST_CLAIM_ALARM} from "@/entrypoints/utils/scheduling.ts";
import {canClaimFromCard, isListOnly, isPickablePlatform, LIST_ONLY_KEY, type PickablePlatform} from "@/entrypoints/utils/listOnly.ts";
import {CHROME_LINK_KEY, CHROME_LINK_ON_KEY, isChromeLive, linkedStores, readChromeLink} from "@/entrypoints/utils/chromeLink.ts";
import {CLAIM_PROGRESS_KEY, readClaimProgress} from "@/entrypoints/utils/claimProgress.ts";
import {STEAM_REVIEW_TIERS} from "@/entrypoints/utils/steamReviews.ts";
import {EXTERNAL_PLATFORM_DEFAULTS, EXTERNAL_PLATFORM_STORAGE_KEYS, EXTERNAL_PLATFORM_STORE_NAMES, type ExternalPlatform} from "@/entrypoints/utils/primeGamingGiveaway.ts";
import {LEGACY_EMAIL_STORAGE_KEY} from "@/entrypoints/utils/legacyGamesRedeem.ts";
import {STEAM_AUTO_AGE_CHECK_KEY} from "@/entrypoints/utils/steamAgeSetting.ts";
import {gameKey, rememberSeen, SEEN_GAMES_KEY} from "@/entrypoints/utils/newGames.ts";
import {openProblemReport} from "@/entrypoints/utils/problemReport.ts";

type Store = Record<string, unknown>;
type Page = "home" | "library" | "codes" | "log" | "settings" | "about";
type LibView = "open" | "owned" | "upcoming" | "all";
type SettingsTab = "stores" | "schedule" | "look" | "alerts" | "windows" | "updates" | "help";
type SortBy = "ends" | "name" | "store";
type Theme = "night" | "gold" | "blue" | "emerald";

interface DesktopPrefs {
    sound: boolean;
    notify: boolean;
    reduceMotion: boolean;
    theme: Theme;
    onboarded: boolean;
}

interface NativeInfo {
    version: string;
    dataDir: string;
    startWithWindows: boolean;
    startMinimized: boolean;
    platform: string;
    autoUpdate?: boolean;
    installed?: boolean;
    packaged?: boolean;
    extensionDir?: string;
}

interface UpdateState {
    phase: "unconfigured" | "idle" | "checking" | "none" | "available" | "downloading" | "installing" | "error";
    current: string;
    latest: string | null;
    notes: string;
    releaseUrl: string | null;
    percent: number;
    error: string;
    canInstall: boolean;
}

type NativeBridge = (command: string, arg?: unknown) => Promise<unknown>;

const PREFS_KEY = "desktopPrefs";
const DEFAULT_PREFS: DesktopPrefs = {sound: true, notify: true, reduceMotion: false, theme: "night", onboarded: false};
const FALLBACK_ART = "/icon/128.png";

const THEMES: {id: Theme; name: string; hint: string; swatch: string; glass: string}[] = [
    {id: "night", name: "ليلي", hint: "داكن وأبيض", swatch: "#ffffff", glass: "#10121a"},
    {id: "gold", name: "ذهبي", hint: "دافئ وذهبي", swatch: "#e8c27a", glass: "#16110a"},
    {id: "blue", name: "أزرق", hint: "كحلي وأزرق", swatch: "#6aa5ff", glass: "#0a101e"},
    {id: "emerald", name: "زمردي", hint: "أخضر وزمردي", swatch: "#5fd3b0", glass: "#081412"},
];

let S: Store = {};
let loaded = false;
let page: Page = "home";
let libView: LibView = "open";
let libStore: Platforms | null = null;
let sortBy: SortBy = "ends";
let libSearch = "";
let logQuery = "";
let nextRunAt: number | null = null;
let nativeInfo: NativeInfo | null = null;
let seenAtOpen: Set<string> | null = null;
let lastCounter: number | null = null;
let renderQueued = false;
let selectedKey: string | null = null;
let onboardStep: number | null = null;
let bellOpen = false;
let settingsTab: SettingsTab = "stores";
let update: UpdateState | null = null;
let updateDialogOpen = false;

const STORES: {platform: Platforms; flag: string; byDefault: boolean; short: string; about: string}[] = [
    {platform: Platforms.Epic, flag: "epicCheck", byDefault: true, short: "EP", about: "اللعبة الأسبوعية والتخفيضات المجانية"},
    {platform: Platforms.Steam, flag: "steamCheck", byDefault: true, short: "ST", about: "ألعاب مجانية لفترة محدودة"},
    {platform: Platforms.GOG, flag: "gogCheck", byDefault: false, short: "GOG", about: "هدايا GOG المجانية"},
    {platform: Platforms.IndieGala, flag: "indieGalaCheck", byDefault: false, short: "IG", about: "ألعاب مجانية وعجلة الحظ"},
    {platform: Platforms.PrimeGaming, flag: "primeGamingCheck", byDefault: false, short: "PR", about: "عروض Prime (تحتاج اشتراك Prime)"},
];

const NAV: {page: Page; label: string; icon: IconName}[] = [
    {page: "home", label: "الرئيسية", icon: "home"},
    {page: "library", label: "المكتبة", icon: "library"},
    {page: "codes", label: "أكواد التفعيل", icon: "key"},
    {page: "log", label: "سجل النشاط", icon: "list"},
    {page: "settings", label: "الإعدادات", icon: "gear"},
    {page: "about", label: "الأمان والمطوّر", icon: "shield"},
];

function bool(key: string, fallback: boolean): boolean {
    const value = S[key];
    return typeof value === "boolean" ? value : fallback;
}

function list<T>(key: string): T[] {
    const value = S[key];
    return Array.isArray(value) ? (value as T[]) : [];
}

function prefs(): DesktopPrefs {
    const stored = S[PREFS_KEY];
    return {...DEFAULT_PREFS, ...(stored && typeof stored === "object" ? stored as Partial<DesktopPrefs> : {})};
}

function isLinked(platform: string): boolean {
    return linkedStores(S).includes(platform as Platforms);
}

function chromeSeen(): string {
    const at = readChromeLink(S)?.at ?? 0;
    return isChromeLive(at) ? "كروم متصل الآن" : `آخر اتصال بكروم ${relative(at)}`;
}

function currentGames(): FreeGame[] {
    const epic = withEpicClaimStatus(list<FreeGame>("epicGames"), list<string>(EPIC_CLAIMED_KEY), list<string>(EPIC_UNAVAILABLE_KEY));
    const local = [...epic, ...list<FreeGame>("primeGamingGames"), ...list<FreeGame>("steamGames"), ...list<FreeGame>("gogGames"), ...list<FreeGame>("indieGalaGames")];
    const fromChrome = (readChromeLink(S)?.games ?? []).filter((game) => isLinked(game.platform));
    const chromeKeys = new Set(fromChrome.map(gameKey));
    return withoutEnded([...fromChrome, ...local.filter((game) => !chromeKeys.has(gameKey(game)))]);
}

function upcomingGames(): FreeGame[] {
    return withoutEnded(list<FreeGame>("futureGames")).map((game) => ({...game, future: true}));
}

function allGames(): FreeGame[] {
    const current = currentGames();
    return [...current.filter((g) => !g.claimed), ...current.filter((g) => g.claimed), ...upcomingGames()];
}

function selectedGame(games: FreeGame[] = allGames()): FreeGame | null {
    return games.find((g) => gameKey(g) === selectedKey) ?? games[0] ?? null;
}

function isNew(game: FreeGame): boolean {
    return !game.future && !game.claimed && seenAtOpen !== null && !seenAtOpen.has(gameKey(game));
}

function pending(): PendingRedemption[] {
    return list<unknown>(PENDING_REDEMPTIONS_STORAGE_KEY).map(readPendingRedemption).filter((entry): entry is PendingRedemption => entry !== null);
}

function activity(): (ActivityEntry & {chrome?: boolean})[] {
    const own = list<ActivityEntry>(ACTIVITY_LOG_KEY).filter((entry) => entry && typeof entry.text === "string");
    const chrome = (readChromeLink(S)?.activity ?? []).map((entry) => ({...entry, chrome: true}));
    return [...own, ...chrome].sort((a, b) => b.at.localeCompare(a.at));
}

function storeInfo(platform: string) {
    return STORES.find((s) => s.platform === platform);
}

function storeOn(platform: Platforms): boolean {
    const store = storeInfo(platform)!;
    return isLinked(platform) || bool(store.flag, store.byDefault);
}

function storeProblem(platform: Platforms): HealthError | null {
    if (isLinked(platform)) return readChromeLink(S)!.stores[platform]!.problem ?? null;
    return activeProblem(S[healthKey(platform, "claim")] as PlatformHealth | null)
        ?? activeProblem(S[healthKey(platform, "check")] as PlatformHealth | null);
}

function loginState(platform: Platforms): boolean | null {
    if (isLinked(platform)) return true;
    const value = S[LOGIN_STATE_KEYS[platform]];
    return typeof value === "boolean" ? value : null;
}

function isClaiming(): boolean {
    return S.isClaiming === true || readChromeLink(S)?.isClaiming === true;
}

function listOnly(): boolean {
    return isListOnly(S[LIST_ONLY_KEY]);
}

function counter(): number {
    const value = (Number(S.counter) || 0) + (readChromeLink(S)?.counter ?? 0);
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

function pickable(): ReadonlySet<PickablePlatform> {
    return new Set(STORES.filter((s) => storeOn(s.platform)).map((s) => s.platform).filter(isPickablePlatform));
}

interface Alert {
    kind: "bad" | "warn" | "info";
    text: string;
    action: () => void;
}

function alerts(): Alert[] {
    const out: Alert[] = [];
    for (const {platform} of STORES) {
        if (!storeOn(platform)) continue;
        const problem = storeProblem(platform);
        if (problem) out.push({kind: "bad", text: `${platform}: ${healthLabel(problem.problem)}`, action: () => openHealthDialog(platform, problem)});
        if (loginState(platform) === false) out.push({kind: "warn", text: `${platform}: سجّل الدخول ليُجمع منه`, action: () => openTab(storeLoginUrl(platform, S.primeGamingRegionalHost))});
    }
    if (linkedStores(S).length) {
        const link = readChromeLink(S)!;
        if (!link.auto) out.push({kind: "warn", text: "الجمع التلقائي متوقف في إضافة كروم", action: openSettingsStores});
        if (link.codes) out.push({kind: "info", text: "عندك كود ينتظرك في إضافة كروم", action: openSettingsStores});
    }
    const codes = pending().length;
    if (codes) out.push({kind: "info", text: codes === 1 ? "كود ينتظر تفعيلك" : `${codes} أكواد تنتظر تفعيلك`, action: () => go("codes")});
    return out;
}

async function send(action: string, data?: unknown): Promise<unknown> {
    try {
        return await browser.runtime.sendMessage({target: "background", action, data});
    } catch (error) {
        console.warn("[desktop] message failed:", action, error);
        return undefined;
    }
}

async function setKey(key: string, value: unknown): Promise<void> {
    S[key] = value;
    scheduleRender();
    await browser.storage.local.set({[key]: value});
    if (key === "claimFrequency" || key === "claimHour") {
        await send("updateFrequency");
        void refreshNextRun();
    }
    if (key === "active") {
        await send("updateActive");
        void refreshNextRun();
    }
}

async function setPrefs(patch: Partial<DesktopPrefs>): Promise<void> {
    await setKey(PREFS_KEY, {...prefs(), ...patch});
    applyPrefs();
}

function openSettingsStores(): void {
    settingsTab = "stores";
    go("settings");
}

function askChrome(command: "claim" | "retryEpicClaim"): void {
    void callNative("chromeCommand", command);
    if (isChromeLive(readChromeLink(S)?.at ?? 0)) toast("وصل الطلب لكروم", "يبدأ الجمع فيه خلال نصف دقيقة.", "bolt");
    else toast("افتح كروم", "متاجرك متصلة منه، ويبدأ الجمع أول ما تفتحه.", "external");
}

function claimNow(): void {
    if (isClaiming()) return;
    void send("claim");
    if (linkedStores(S).length) return askChrome("claim");
    toast(listOnly() ? "بدأ الفحص" : "بدأ الجمع", listOnly() ? "يفحص المتاجر ويعرض ألعابها." : "تُفتح صفحات المتاجر واحدة تلو الأخرى.", "bolt");
}

function claimOne(game: FreeGame): void {
    void send("claimListedGame", {platform: game.platform, link: game.link});
    toast("بدأ جمع اللعبة", game.title, "bolt");
}

function openTab(url: string): void {
    void browser.tabs.create({url, active: true});
}

function native(): NativeBridge | null {
    const bridge = (window as unknown as {fgcNative?: NativeBridge}).fgcNative;
    return typeof bridge === "function" ? bridge : null;
}

async function callNative(command: string, arg?: unknown): Promise<unknown> {
    const bridge = native();
    if (!bridge) return undefined;
    try {
        return await bridge(command, arg);
    } catch (error) {
        console.warn("[desktop] native call failed:", command, error);
        return undefined;
    }
}

async function refreshNextRun(): Promise<void> {
    try {
        const [main, first] = await Promise.all([browser.alarms.get(ALARM_NAME), browser.alarms.get(FIRST_CLAIM_ALARM)]);
        const times = [main?.scheduledTime, first?.scheduledTime].filter((v): v is number => typeof v === "number");
        nextRunAt = times.length ? Math.min(...times) : null;
    } catch {
        nextRunAt = null;
    }
    scheduleRender();
}

const LOCALE = formatLocale();
const relFmt = new Intl.RelativeTimeFormat("ar", {numeric: "auto"});

function relative(at: number, now = Date.now()): string {
    const diff = at - now;
    const abs = Math.abs(diff);
    if (abs < 45_000) return diff > 0 ? "خلال لحظات" : "الآن";
    if (abs < 3_600_000) return relFmt.format(Math.round(diff / 60_000), "minute");
    if (abs < 86_400_000) return relFmt.format(Math.round(diff / 3_600_000), "hour");
    return relFmt.format(Math.round(diff / 86_400_000), "day");
}

function clock(at: number): string {
    return new Date(at).toLocaleTimeString(LOCALE, {hour: "numeric", minute: "2-digit"});
}

function timeOf(iso: string): string {
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleTimeString(LOCALE, {hour: "numeric", minute: "2-digit"});
}

function dateOf(value: string | undefined): string | null {
    const date = parseGameDate(value);
    return date ? date.toLocaleDateString(LOCALE, {day: "numeric", month: "long"}) : null;
}

function dayOf(iso: string): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    if (date.toDateString() === new Date().toDateString()) return "اليوم";
    if (date.toDateString() === new Date(Date.now() - 86_400_000).toDateString()) return "أمس";
    return date.toLocaleDateString(LOCALE, {weekday: "long", day: "numeric", month: "long"});
}

function endsIn(game: FreeGame): {text: string; urgent: boolean} | null {
    const end = parseGameDate(game.endDate);
    if (!end || game.future) return null;
    const hours = (end.getTime() - Date.now()) / 3_600_000;
    if (hours <= 0) return null;
    return {text: `تنتهي ${relative(end.getTime())}`, urgent: hours < 48};
}

function greeting(): string {
    const hour = new Date().getHours();
    return hour >= 4 && hour < 12 ? "صباح الخير" : "مساء الخير";
}

function plural(n: number, one: string, two: string, few: string, many: string): string {
    if (n === 1) return one;
    if (n === 2) return two;
    if (n >= 3 && n <= 10) return `${n} ${few}`;
    return `${n} ${many}`;
}

function statusText(): string {
    if (isClaiming()) return runStatusLabel(listOnly(), readClaimProgress(S[CLAIM_PROGRESS_KEY]));
    if (!bool("active", true)) return linkedStores(S).length && readChromeLink(S)!.auto ? "كروم يجمع عنك" : "الجمع التلقائي متوقف";
    if (S.claimFrequency === ClaimFrequency.BROWSER_START) return "يفحص عند تشغيل البرنامج";
    return nextRunAt ? `الفحص القادم ${clock(nextRunAt)}` : "الجمع التلقائي يعمل";
}

function icon(name: IconName, className = "icon"): SVGElement {
    return svg(ICONS[name], className);
}

function coin(className: string): SVGElement {
    return svg(COIN, className);
}

function button(label: Child, onclick: () => void, kind = "btn-glass", extra: Record<string, unknown> = {}): HTMLButtonElement {
    return h("button", {type: "button", class: `btn ${kind}`, onclick, ...extra}, label);
}

function toggle(checked: boolean, onchange: (value: boolean) => void, label: string): HTMLInputElement {
    return h("input", {
        type: "checkbox", role: "switch", class: "switch", checked, "aria-label": label,
        onchange: (e: Event) => onchange((e.target as HTMLInputElement).checked),
    });
}

function select(value: string, options: [string, string][], onchange: (value: string) => void, label: string, cls = "field"): HTMLSelectElement {
    return h("select", {class: cls, "aria-label": label, onchange: (e: Event) => onchange((e.target as HTMLSelectElement).value)},
        options.map(([v, text]) => h("option", {value: v, selected: v === value}, text)));
}

function storeMark(platform: string): HTMLElement {
    return h("span", {class: "mark"}, storeInfo(platform)?.short ?? "?");
}

function art(game: FreeGame | null, className: string): HTMLElement {
    const box = h("div", {class: `art ${className}`, key: `${className} ${game?.img ?? ""}`, "data-keep": true});
    if (!game?.img) {
        box.classList.add("art-empty");
        return box;
    }
    const img = h("img", {
        loading: "lazy", decoding: "async", alt: "", src: game.img,
        onload: () => box.classList.add("ready"),
        onerror: () => {
            img.remove();
            box.classList.add("art-empty");
        },
    });
    box.append(img);
    return box;
}

function primaryAction(game: FreeGame): HTMLElement[] {
    const page = h("a", {class: "btn btn-glass", href: game.link, target: "_blank", rel: "noopener noreferrer"}, icon("external", "icon sm"), "صفحة اللعبة");
    if (game.claimed) {
        return [button([icon("check", "icon sm"), t(game.platform === Platforms.PrimeGaming ? "gameClaimedPrime" : "gameInLibrary")], () => {}, "btn-primary", {disabled: true}), page];
    }
    if (game.future) return [page];
    if (isClaiming()) {
        return [button([icon("bolt", "icon sm"), runStatusLabel(listOnly(), readClaimProgress(S[CLAIM_PROGRESS_KEY]))], () => {}, "btn-primary", {disabled: true}), page];
    }
    if (listOnly() && !isLinked(game.platform) && canClaimFromCard(game, true, pickable())) {
        return [button([icon("bolt", "icon sm"), "اجمعها الآن"], () => claimOne(game), "btn-primary"), page];
    }
    return [button([icon("bolt", "icon sm"), listOnly() ? t("checkNowButton") : t("claimNowButton")], claimNow, "btn-primary"), page];
}

function gameState(game: FreeGame): {text: string; cls: string} {
    if (game.claimed) return {text: "في مكتبتك", cls: "ok"};
    if (game.future) return {text: "قريبًا", cls: "soon"};
    if (game.unavailable) return {text: t("gameUnavailableRegion"), cls: "muted"};
    if (!storeOn(game.platform as Platforms) && storeInfo(game.platform)) return {text: "المتجر متوقف", cls: "muted"};
    if (loginState(game.platform as Platforms) === false) return {text: "سجّل الدخول أولًا", cls: "warn"};
    return {text: "لم تُجمع بعد", cls: ""};
}

function storeStatus(platform: Platforms): HTMLElement {
    if (!storeOn(platform)) return h("button", {type: "button", class: "s-st off", onclick: () => void setKey(storeInfo(platform)!.flag, true)}, "شغّله");
    const problem = storeProblem(platform);
    if (problem) return h("button", {type: "button", class: "s-st bad", onclick: () => openHealthDialog(platform, problem)}, healthLabel(problem.problem));
    if (isLinked(platform)) return h("span", {class: "s-st ok", title: chromeSeen()}, "متصل من كروم");
    const state = loginState(platform);
    if (platform === Platforms.PrimeGaming && state === true && S.primeGamingHasPrime === false) return h("span", {class: "s-st warn", title: t("primeNoMembershipTooltip")}, t("primeNoMembership"));
    if (state === true) return h("span", {class: "s-st ok"}, "متصل");
    return h("button", {type: "button", class: `s-st ${state === false ? "warn" : "muted"}`, onclick: () => openTab(storeLoginUrl(platform, S.primeGamingRegionalHost))}, "سجّل الدخول");
}

function emptyState(iconName: IconName, title: string, body: string, action?: HTMLElement): HTMLElement {
    return h("div", {class: "empty glass"},
        h("div", {class: "empty-icon"}, icon(iconName, "icon lg")),
        h("h3", null, title),
        h("p", null, body),
        action ?? null,
    );
}

let backdropSrc: string | null | undefined;

function setBackdrop(src: string | null, mode: "full" | "soft"): void {
    const root = document.getElementById("backdrop")!;
    root.dataset.mode = mode;
    if (src === backdropSrc) return;
    backdropSrc = src;
    const layers = root.querySelectorAll<HTMLImageElement>(".bd-img");
    const [current, next] = layers[0].classList.contains("on") ? [layers[0], layers[1]] : [layers[1], layers[0]];
    if (!src) {
        current.classList.remove("on");
        root.classList.add("empty");
        return;
    }
    root.classList.remove("empty");
    next.onload = () => {
        next.classList.add("on");
        current.classList.remove("on");
    };
    next.onerror = () => root.classList.add("empty");
    next.src = src;
}

function vault(): HTMLElement {
    const count = counter();
    const label = count === 0 ? "خزنتك تنتظر أول لعبة" : count === 2 ? "لعبتان في خزنتك" : count >= 3 && count <= 10 ? "ألعاب في خزنتك" : "لعبة في خزنتك";
    return h("div", {class: "vault", title: "مجموع الألعاب التي جمعها البرنامج لك"},
        h("div", {class: "vault-coin"}, coin("coin-svg"), h("div", {class: "burst", id: "burst", key: "burst", "data-keep": true})),
        count > 0 ? h("div", {class: "digits", id: "total-count", dir: "ltr", "aria-label": String(count)}, [...String(count)].map((d) => h("b", null, d))) : null,
        h("p", null, label),
    );
}

function rail(): HTMLElement {
    const codes = pending().length;
    const groups: Partial<Record<Page, string>> = {home: "ألعابك", codes: "المتابعة", settings: "البرنامج"};
    return h("nav", {class: `rail${isClaiming() ? " is-working" : ""}`, "aria-label": "الأقسام"},
        h("button", {type: "button", class: "brand", onclick: () => go("home")}, coin("coin-svg"), h("b", {dir: "ltr"}, "GamesCollect")),
        ...NAV.map((n, i) => [
            groups[n.page] ? h("p", {class: "nav-group"}, groups[n.page]) : null,
            h("button", {
                type: "button", class: `nav${page === n.page ? " on" : ""}`, "aria-current": page === n.page ? "page" : undefined,
                title: `Ctrl+${i + 1}`, onclick: () => go(n.page),
            }, icon(n.icon), h("span", null, n.label), n.page === "codes" && codes ? h("i", {class: "nav-count"}, String(codes)) : null),
        ]),
        vault(),
    );
}

function topbar(title: Child, subtitle: Child): HTMLElement {
    const count = alerts().length;
    return h("header", {class: "top"},
        h("div", {class: "hello"}, h("h1", null, title), subtitle ? h("p", null, subtitle) : null),
        h("div", {class: "grow"}),
        update && ["available", "downloading", "installing"].includes(update.phase)
            ? h("button", {type: "button", class: "update-pill", onclick: openUpdateDialog}, h("i", null), update.phase === "available" ? `تحديث جديد ${update.latest ?? ""}` : `يتحدّث ${update.percent}%`)
            : null,
        h("button", {type: "button", class: "search glass", onclick: openPalette, "aria-label": "ابحث أو نفّذ أمرًا"},
            icon("search", "icon sm"), h("span", null, "ابحث عن لعبة أو أمر"), h("kbd", null, "Ctrl K")),
        h("div", {class: "bell-wrap"},
            h("button", {type: "button", class: `iconbtn glass${bellOpen ? " on" : ""}`, "aria-label": "التنبيهات", "aria-expanded": String(bellOpen), onclick: (e: Event) => {
                e.stopPropagation();
                bellOpen = !bellOpen;
                render();
            }}, icon("bell", "icon"), count ? h("i", {class: "bell-dot"}) : null),
            bellOpen ? bellPanel() : null,
        ),
    );
}

function bellPanel(): HTMLElement {
    const items = alerts();
    return h("div", {class: "bell-panel glass-strong", onclick: (e: Event) => e.stopPropagation()},
        h("p", {class: "bell-title"}, "يحتاجك"),
        items.length ? h("ul", null, items.map((a) => h("li", null, h("button", {type: "button", class: `alert ${a.kind}`, onclick: () => {
            bellOpen = false;
            a.action();
            render();
        }}, h("i", null), a.text)))) : h("p", {class: "bell-empty"}, icon("check", "icon sm"), "لا شيء يحتاجك الآن"),
    );
}

function homePage(): HTMLElement {
    const games = allGames();
    const sel = selectedGame(games);
    const open = currentGames().filter((g) => !g.claimed).length;
    const subtitle = open ? plural(open, "لعبة مجانية بانتظارك", "لعبتان مجانيتان بانتظارك", "ألعاب مجانية بانتظارك", "لعبة مجانية بانتظارك")
        : currentGames().length ? "كل الألعاب المجانية الآن في مكتبتك" : "لا ألعاب مجانية معروفة الآن";

    const tiles = h("div", {class: "tiles", role: "listbox", "aria-label": "ألعاب هذا الأسبوع"},
        games.slice(0, 14).map((g) => {
            const on = sel && gameKey(g) === gameKey(sel);
            return h("button", {
                type: "button", role: "option", "aria-selected": String(Boolean(on)), title: g.title,
                class: `tile${on ? " sel" : ""}${g.claimed ? " owned" : ""}${g.future ? " future" : ""}`,
                onclick: () => select_(g),
            }, art(g, "tile-art"), g.claimed ? h("span", {class: "tile-ok"}, icon("check", "icon xs")) : null,
                isNew(g) ? h("span", {class: "tile-new"}) : null, g.future ? h("span", {class: "tile-soon"}, "قريبًا") : null);
        }),
        games.length ? h("span", {class: "tiles-label"}, plural(games.length, "لعبة هذا الأسبوع", "لعبتان هذا الأسبوع", "ألعاب هذا الأسبوع", "لعبة هذا الأسبوع")) : null,
    );

    let hero: HTMLElement;
    if (sel) {
        const ends = endsIn(sel);
        const label = sel.future ? "قادمة" : sel.claimed ? "في مكتبتك" : isNew(sel) ? "جديدة" : "مجانية الآن";
        const date = sel.future ? (dateOf(sel.startDate) ? `مجانية من ${dateOf(sel.startDate)}` : "") : dateOf(sel.endDate) ? `مجانية حتى ${dateOf(sel.endDate)}` : "";
        hero = h("div", {class: "hero-copy", key: gameKey(sel)},
            h("span", {class: "tag glass"}, h("i", null), `${label} على ${platformLabel(sel)}`),
            h("h2", {dir: "auto"}, sel.title),
            h("div", {class: "line"},
                date ? h("span", null, date) : null,
                ends ? h("span", {class: ends.urgent ? "urgent" : ""}, icon("clock", "icon sm"), ends.text) : null,
                sel.future ? h("span", null, "تُجمع تلقائيًا حين تصير مجانية") : null,
            ),
            h("div", {class: "actions"}, ...primaryAction(sel)),
        );
    } else {
        hero = h("div", {class: "hero-copy"},
            h("span", {class: "tag glass"}, h("i", null), "GamesCollect"),
            h("h2", null, "لا ألعاب بعد"),
            h("div", {class: "line"}, h("span", null, "افحص المتاجر الآن، أو انتظر الفحص التلقائي.")),
            h("div", {class: "actions"}, button([icon("refresh", "icon sm"), t("checkNowButton")], claimNow, "btn-primary", {disabled: isClaiming()})),
        );
    }

    const stores = h("aside", {class: "stores glass"},
        h("h3", null, "متاجرك", h("button", {type: "button", class: "link", onclick: () => go("settings")}, "إدارة")),
        STORES.map(({platform}) => h("div", {class: `s-row${storeOn(platform) ? "" : " off"}`}, storeMark(platform), h("span", {class: "s-name"}, platform), storeStatus(platform))),
        h("div", {class: "s-foot"}, h("i", {class: `run-dot${isClaiming() ? " live" : bool("active", true) ? " on" : ""}`}), statusText()),
        linkedStores(S).length ? h("div", {class: "s-foot s-chrome"}, icon("external", "icon sm"), chromeSeen()) : null,
    );

    return h("main", {class: "main page-home"},
        topbar(greeting(), subtitle),
        tiles,
        h("section", {class: "hero"}, hero, stores),
    );
}

function select_(game: FreeGame): void {
    selectedKey = gameKey(game);
    render();
}

function libraryPage(): HTMLElement {
    const all = allGames();
    const q = libSearch.trim().toLowerCase();
    const counts: Record<LibView, number> = {
        open: all.filter((g) => !g.future && !g.claimed).length,
        owned: all.filter((g) => g.claimed).length,
        upcoming: all.filter((g) => g.future).length,
        all: all.length,
    };
    const shown = all
        .filter((g) => libView === "all" || (libView === "open" ? !g.future && !g.claimed : libView === "owned" ? g.claimed : g.future))
        .filter((g) => !libStore || g.platform === libStore)
        .filter((g) => !q || g.title.toLowerCase().includes(q) || g.platform.toLowerCase().includes(q))
        .sort((a, b) => sortBy === "name" ? a.title.localeCompare(b.title)
            : sortBy === "store" ? a.platform.localeCompare(b.platform)
                : (parseGameDate(a.endDate ?? a.startDate)?.getTime() ?? Infinity) - (parseGameDate(b.endDate ?? b.startDate)?.getTime() ?? Infinity));

    const searchBox = h("label", {class: "search glass lib-search"}, icon("search", "icon sm"),
        h("input", {
            type: "search", placeholder: "ابحث في المكتبة", value: libSearch, "aria-label": "ابحث في المكتبة",
            oninput: (e: Event) => {
                const input = e.target as HTMLInputElement;
                libSearch = input.value;
                render();
            },
        }));

    const views: [LibView, string][] = [["open", "مجانية الآن"], ["owned", "في مكتبتي"], ["upcoming", "قادمة"], ["all", "الكل"]];
    const tabs = h("div", {class: "tabs", role: "tablist"},
        views.map(([v, label]) => h("button", {
            type: "button", role: "tab", "aria-selected": String(libView === v), class: libView === v ? "on" : "",
            onclick: () => {
                libView = v;
                render();
            },
        }, label, h("small", null, String(counts[v])))),
        h("div", {class: "grow"}),
        select(libStore ?? "", [["", "كل المتاجر"], ...STORES.map((s): [string, string] => [s.platform, s.platform])], (v) => {
            libStore = (v || null) as Platforms | null;
            render();
        }, "المتجر", "field field-sm"),
        select(sortBy, [["ends", "ينتهي أولًا"], ["name", "الاسم"], ["store", "المتجر"]], (v) => {
            sortBy = v as SortBy;
            render();
        }, "الترتيب", "field field-sm"),
    );

    const grid = shown.length
        ? h("div", {class: "covers"}, shown.map(flipCard))
        : emptyState("library", q ? "لا نتائج" : "لا ألعاب هنا", q ? `لا لعبة تطابق "${libSearch}".` : "جرّب تبويبًا آخر، أو افحص المتاجر الآن.", q ? undefined : button([icon("refresh", "icon sm"), t("checkNowButton")], claimNow, "btn-primary"));

    return h("main", {class: "main page-library"},
        topbar("المكتبة", "مرّر الماوس على أي لعبة تنقلب بطاقتها وتشوف معلوماتها"),
        h("div", {class: "lib-tools"}, searchBox),
        tabs,
        grid,
    );
}

function flipCard(game: FreeGame): HTMLElement {
    const ends = endsIn(game);
    const state = gameState(game);
    const facts: [string, string, string][] = [
        [game.future ? "تبدأ" : "مجانية حتى", dateOf(game.future ? game.startDate : game.endDate) ?? "غير محدد", ""],
        ...(ends ? [["الوقت", ends.text, ends.urgent ? "urgent" : ""] as [string, string, string]] : []),
        ["الحالة", state.text, state.cls],
        ["السعر", game.future ? "مجانًا في موعدها" : "مجانًا وتبقى لك", ""],
    ];
    return h("article", {class: `cover${game.claimed ? " owned" : ""}${game.future ? " future" : ""}`, key: gameKey(game)},
        h("div", {class: "flip"},
            h("div", {class: "face front"}, art(game, "cover-art"),
                isNew(game) ? h("span", {class: "chip chip-new"}, "جديدة") : game.claimed ? h("span", {class: "chip chip-ok"}, icon("check", "icon xs"), "في مكتبتك") : game.future ? h("span", {class: "chip"}, "قريبًا") : null,
                h("div", {class: "cover-cap"}, h("h4", {dir: "auto"}, game.title), h("p", null, h("span", null, game.platform), ends ? h("span", {class: ends.urgent ? "urgent" : ""}, ends.text) : null)),
            ),
            h("div", {class: "face back"},
                h("p", {class: "back-store"}, platformLabel(game)),
                h("h4", {dir: "auto"}, game.title),
                h("dl", null, facts.map(([label, value, cls]) => [h("dt", null, label), h("dd", {class: cls}, value)])),
                game.description && game.description !== game.title ? h("p", {class: "back-desc", dir: "auto"}, game.description) : null,
                h("div", {class: "back-actions"}, ...primaryAction(game)),
            ),
        ),
    );
}

function explainer(iconName: IconName, title: string, body: string, points: Child[]): HTMLElement {
    return h("section", {class: "explain"},
        h("div", {class: "explain-icon"}, icon(iconName, "icon lg")),
        h("div", {class: "explain-copy"}, h("h2", null, title), h("p", null, body), h("ul", null, points.map((point) => h("li", null, point)))),
    );
}

function codesPage(): HTMLElement {
    const entries = pending();
    const body = entries.length
        ? h("div", {class: "codes"}, entries.map((entry) => {
            const key = pendingRedemptionKey(entry);
            const reason = pendingReasonText(entry);
            return h("article", {class: "code glass", key},
                storeMark(entry.platform),
                h("div", {class: "code-info"},
                    h("p", {class: "code-title"}, entry.title, h("span", null, entry.platform)),
                    entry.code ? h("code", {dir: "ltr"}, entry.code) : h("p", {class: "muted"}, t(entry.platform === "Steam" ? "pendingIndieGalaKeyNotRead" : "pendingAmazonCodeNotRead")),
                    reason ? h("p", {class: "muted small"}, reason) : null,
                    h("p", {class: "faint small"}, `أُضيف ${relative(new Date(entry.addedAt).getTime())}`),
                ),
                h("div", {class: "code-actions"},
                    entry.code ? button([icon("copy", "icon sm"), t("pendingCopy")], () => {
                        void navigator.clipboard.writeText(entry.code).then(() => toast("تم النسخ", entry.title, "copy"));
                    }) : null,
                    button([icon("external", "icon sm"), entry.code ? t(entry.platform === "Steam" ? "pendingActivate" : "pendingTryAgain") : t("gameOpenButton")], () => {
                        if (entry.code) void armRedeemCode(entry.code);
                        openTab(entry.redeemUrl);
                    }, "btn-primary"),
                    h("button", {type: "button", class: "iconbtn plain", title: t("pendingDismiss"), "aria-label": t("pendingDismiss"), onclick: () => void send("pendingRedemption", {remove: key})}, icon("close", "icon sm")),
                ),
            );
        }))
        : emptyState("check", "ما عليك شيء الآن", "أول ما يوصلك كود يحتاج تفعيلك يظهر هنا مع زر التفعيل.");
    return h("main", {class: "main page-plain"}, topbar("أكواد التفعيل", entries.length ? plural(entries.length, "كود واحد ينتظرك", "كودان ينتظرانك", "أكواد تنتظرك", "كودًا ينتظرك") : null),
        explainer("key", "وش هي أكواد التفعيل؟", "بعض المتاجر ما تضيف اللعبة لحسابك مباشرة، تعطيك كود مثل بطاقة الشحن، البرنامج يحاول يفعّله عنك وإذا ما قدر يحفظه لك هنا.", [
            [h("b", null, "1"), "اضغط نسخ عشان تنسخ الكود"],
            [h("b", null, "2"), "اضغط فعّل وتفتح لك صفحة المتجر الرسمية"],
            [h("b", null, "3"), "الصق الكود وتنضاف اللعبة لحسابك"],
        ]),
        body);
}

function logPage(): HTMLElement {
    const q = logQuery.trim().toLowerCase();
    const entries = activity().filter((e) => !q || `${e.text} ${describeLog(e.text).text}`.toLowerCase().includes(q));
    const groups = new Map<string, ReturnType<typeof activity>>();
    for (const entry of entries) groups.set(dayOf(entry.at), [...(groups.get(dayOf(entry.at)) ?? []), entry]);
    const searchBox = h("label", {class: "search glass log-search"}, icon("search", "icon sm"), h("input", {
        type: "search", placeholder: "ابحث في السجل", value: logQuery, "aria-label": "ابحث في السجل",
        oninput: (e: Event) => {
            const input = e.target as HTMLInputElement;
            logQuery = input.value;
            render();
        },
    }));
    return h("main", {class: "main page-plain"},
        topbar("سجل النشاط", null),
        explainer("list", "وش هو سجل النشاط؟", "دفتر يكتب فيه البرنامج كل شيء سواه عنك، متى فحص المتاجر ووش جمع، وما يطلب منك شيء، بس عشان تتطمن.", [
            [h("i", {class: "dot ok"}), "أخضر يعني تم بنجاح"],
            [h("i", {class: "dot warn"}), "أصفر يعني يحتاج خطوة منك"],
            [h("i", {class: "dot bad"}), "أحمر يعني فيه مشكلة"],
        ]),
        h("div", {class: "toolbar"},
            searchBox,
            button([icon("download", "icon sm"), "تصدير"], exportLog),
            button([icon("copy", "icon sm"), "انسخ تقرير للمساعدة"], () => void openProblemReport().then(() => toast("نُسخ التقرير", "في الحافظة، بلا حسابات ولا أكواد.", "copy"))),
        ),
        entries.length ? [...groups].map(([day, items]) => h("section", {class: "log-day", key: day},
            h("h3", null, day),
            h("ol", {class: "log glass"}, items.map((entry) => {
                const line = describeLog(entry.text);
                return h("li", {key: entry.at + entry.text}, h("i", {class: `dot ${line.kind}`}), h("span", {title: entry.text}, line.text), entry.chrome ? h("small", {class: "log-chrome"}, "كروم") : null, h("time", null, timeOf(entry.at)));
            })),
        )) : emptyState("list", q ? "لا نتائج" : "السجل فارغ", q ? "جرّب كلمة أخرى." : "أول ما يفحص البرنامج المتاجر يكتب لك هنا وش صار."),
    );
}

function exportLog(): void {
    const text = activity().map((e) => `${e.at}  ${e.text}`).join("\n");
    const url = URL.createObjectURL(new Blob([text], {type: "text/plain;charset=utf-8"}));
    const a = h("a", {href: url, download: `gamescollect-log-${new Date().toISOString().slice(0, 10)}.txt`});
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function row(label: string, hint: string | null, control: Child): HTMLElement {
    return h("div", {class: "set-row"},
        h("div", {class: "set-text"}, h("p", {class: "set-label"}, label), hint ? h("p", {class: "set-hint"}, hint) : null),
        h("div", {class: "set-control"}, control),
    );
}

function frequencyControls(): HTMLElement[] {
    const frequency = (S.claimFrequency as ClaimFrequency) ?? ClaimFrequency.DAILY;
    const hour = typeof S.claimHour === "number" ? String(S.claimHour) : "any";
    const hours: [string, string][] = [["any", t("scheduleAnyTime")], ...Array.from({length: 24}, (_, h24): [string, string] =>
        [String(h24), new Date(2000, 0, 1, h24).toLocaleTimeString(LOCALE, {hour: "numeric", minute: "2-digit"})])];
    return [
        row(t("scheduleCheckLabel"), "كم مرة يفحص المتاجر", select(frequency, Object.values(ClaimFrequency).map((f) => [f, f === ClaimFrequency.BROWSER_START ? "عند تشغيل البرنامج" : t(ClaimFrequencyLabelKeys[f])]), (v) => void setKey("claimFrequency", v), t("scheduleCheckLabel"))),
        ...(frequency === ClaimFrequency.DAILY ? [row(t("scheduleAtLabel"), "إذا كان البرنامج مغلقًا وقتها يفحص أول ما تفتحه في نفس اليوم", select(hour, hours, (v) => void setKey("claimHour", v === "any" ? null : Number(v)), t("scheduleAtLabel")))] : []),
    ];
}

function themePicker(): HTMLElement {
    const current = prefs().theme;
    return h("div", {class: "themes", role: "radiogroup", "aria-label": "لون البرنامج"},
        THEMES.map((th) => h("button", {
            type: "button", role: "radio", "aria-checked": String(current === th.id), class: `theme${current === th.id ? " on" : ""}`,
            style: `--sw:${th.swatch};--gl:${th.glass}`, onclick: () => void setPrefs({theme: th.id}),
        }, h("span", {class: "theme-sw"}, h("i", null)), h("b", null, th.name), h("small", null, th.hint))),
    );
}

function settingsPage(): HTMLElement {
    const p = prefs();
    const minRating = typeof S.steamMinPositivePercent === "number" ? String(S.steamMinPositivePercent) : "";
    const primeTargets = (Object.keys(EXTERNAL_PLATFORM_STORAGE_KEYS) as ExternalPlatform[]).map((target) => {
        const key = EXTERNAL_PLATFORM_STORAGE_KEYS[target];
        return h("label", {class: "check"},
            h("input", {type: "checkbox", checked: bool(key, EXTERNAL_PLATFORM_DEFAULTS[target]), onchange: (e: Event) => void setKey(key, (e.target as HTMLInputElement).checked)}),
            EXTERNAL_PLATFORM_STORE_NAMES[target]);
    });
    const email = h("input", {
        type: "email", class: "field", dir: "ltr", placeholder: t("legacyEmailPlaceholder"), value: String(S[LEGACY_EMAIL_STORAGE_KEY] ?? ""),
        onchange: (e: Event) => void setKey(LEGACY_EMAIL_STORAGE_KEY, (e.target as HTMLInputElement).value.trim()),
    });
    const storeCard = (platform: Platforms, ...options: Child[]) => {
        const on = storeOn(platform);
        return h("section", {class: `store-card${on ? "" : " off"}`, key: platform},
            h("div", {class: "set-store"}, storeMark(platform), h("div", null, h("b", null, platform), h("small", null, storeInfo(platform)!.about)),
                h("div", {class: "grow"}), on ? storeStatus(platform) : null, isLinked(platform) ? null : toggle(on, (v) => void setKey(storeInfo(platform)!.flag, v), platform)),
            on && options.length && !isLinked(platform) ? h("div", {class: "set-sub"}, options) : null,
        );
    };
    const tabs: {id: SettingsTab; label: string; hint: string; icon: IconName; needsApp?: boolean; view: () => Child}[] = [
        {id: "stores", label: "المتاجر", hint: "شغّل متاجرك وسجّل دخولك", icon: "store", view: () => [
            chromeLinkRow() ?? chromeOffer(),
            storeCard(Platforms.Epic,
                row(t("epicSales"), "ألعاب صارت مجانية لفترة غير اللعبة الأسبوعية", toggle(bool("epicSalesCheck", true), (v) => void setKey("epicSalesCheck", v), t("epicSales"))),
                row(t("epicAndroid"), "تنضاف لحسابك وتحمّلها من تطبيق Epic على جوالك", toggle(bool("epicAndroidCheck", false), (v) => void setKey("epicAndroidCheck", v), t("epicAndroid"))),
                row(t("epicIos"), null, toggle(bool("epicIosCheck", false), (v) => void setKey("epicIosCheck", v), t("epicIos"))),
            ),
            storeCard(Platforms.Steam,
                row(t("steamMinRatingLabel"), t("steamMinRatingTooltip"), select(minRating, [["", t("steamMinRatingAny")], ...STEAM_REVIEW_TIERS.map((tier): [string, string] => [String(tier.threshold), t("steamMinRatingOption", [String(tier.threshold), t(tier.labelKey)])])],
                    (v) => void setKey("steamMinPositivePercent", v === "" ? null : Number(v)), t("steamMinRatingLabel"))),
                row(t("steamAutoAgeCheck"), "إذا شغّلته يدخل البرنامج تاريخ ميلاد لشخص بالغ نيابة عنك", toggle(bool(STEAM_AUTO_AGE_CHECK_KEY, false), (v) => void setKey(STEAM_AUTO_AGE_CHECK_KEY, v), t("steamAutoAgeCheck"))),
            ),
            storeCard(Platforms.GOG),
            storeCard(Platforms.IndieGala,
                row(t("indieGalaWheel"), "يدير العجلة اليومية ويفعّل مفاتيح Steam التي تربحها في حسابك", toggle(bool("indieGalaWheelCheck", false), (v) => void setKey("indieGalaWheelCheck", v), t("indieGalaWheel"))),
            ),
            storeCard(Platforms.PrimeGaming,
                row(t("primeClaimOffersFor"), t("primePickAtLeastOne"), h("div", {class: "check-grid"}, primeTargets)),
                row(t("legacyEmailLabel"), t("legacyEmailHint"), email),
            ),
            row("تأكد من تسجيل الدخول", "يفحص حالة دخولك في GOG وIndieGala وPrime Gaming", button([icon("refresh", "icon sm"), "افحص"], () => {
                void send("recheckLogins");
                toast("جارٍ الفحص", "تتحدث حالة الدخول خلال ثوانٍ.", "refresh");
            })),
        ]},
        {id: "schedule", label: "مواعيد الجمع", hint: "متى يفحص وكيف يجمع", icon: "clock", view: () => [
            row(t("autoClaimSwitch"), "إذا أطفأته ما يفحص من نفسه، ويبقى زر اجمع الآن يعمل", toggle(bool("active", true), (v) => void setKey("active", v), t("autoClaimSwitch"))),
            ...frequencyControls(),
            row(t("listOnlySwitch"), t("listOnlyHint"), toggle(listOnly(), (v) => void setKey(LIST_ONLY_KEY, v), t("listOnlySwitch"))),
        ]},
        {id: "look", label: "المظهر", hint: "اللون والحركة", icon: "palette", view: () => [
            themePicker(),
            row("تقليل الحركة", "يوقف الحركات والانتقالات", toggle(p.reduceMotion, (v) => void setPrefs({reduceMotion: v}), "تقليل الحركة")),
        ]},
        {id: "alerts", label: "التنبيهات والصوت", hint: "كيف يخبرك إذا جمع لعبة", icon: "bell", view: () => [
            row("إشعارات ويندوز", "يجيك إشعار إذا انضافت لعبة والبرنامج في الخلفية", toggle(p.notify, (v) => void enableNotify(v), "إشعارات ويندوز")),
            row("صوت العملة", "رنّة قصيرة مع كل لعبة تنضاف", toggle(p.sound, (v) => {
                void setPrefs({sound: v});
                if (v) playCoin();
            }, "صوت العملة")),
        ]},
        {id: "windows", label: "التشغيل مع ويندوز", hint: "يبدأ مع جهازك", icon: "play", needsApp: true, view: () => [
            row("شغّله مع ويندوز", "يبدأ تلقائيًا مع الجهاز عشان ما تفوتك لعبة", toggle(nativeInfo!.startWithWindows, (v) => void setNative("setStartWithWindows", v), "شغّله مع ويندوز")),
            row("ابدأ مصغّرًا", "يبقى في شريط المهام بدون ما يفتح قدامك", toggle(nativeInfo!.startMinimized, (v) => void setNative("setStartMinimized", v), "ابدأ مصغّرًا")),
        ]},
        {id: "updates", label: "التحديثات", hint: "خلّك على آخر إصدار", icon: "download", needsApp: true, view: () => [
            row(`الإصدار ${nativeInfo!.version}`, update?.phase === "none" ? "أنت على آخر إصدار" : update?.phase === "available" ? `متاح الإصدار ${update.latest}` : null,
                button([icon("refresh", "icon sm"), "ابحث عن تحديث"], () => void checkForUpdate(true))),
            row("تحقق تلقائيًا", "يخبرك داخل البرنامج إذا نزلت نسخة جديدة", toggle(nativeInfo!.autoUpdate !== false, (v) => void setNative("setAutoUpdate", v), "تحقق تلقائيًا")),
        ]},
        {id: "help", label: "بياناتك والحذف", hint: "ملفاتك والمساعدة وحذف البرنامج", icon: "folder", view: () => [
            nativeInfo ? row("مجلد بياناتك", nativeInfo.dataDir, button([icon("folder", "icon sm"), "افتح"], () => void callNative("openDataFolder"))) : null,
            row("جولة تعريفية", "اعرض خطوات البداية مرة ثانية", button([icon("sparkle", "icon sm"), "اعرض"], () => {
                onboardStep = 0;
                renderOnboarding();
            })),
            row("عندك مشكلة؟", "انسخ التقرير وأرسله للمطوّر، وما فيه حسابات ولا أكواد", button([icon("copy", "icon sm"), "انسخ التقرير"], () => void openProblemReport().then(() => toast("نُسخ التقرير", "في الحافظة.", "copy")))),
            nativeInfo ? h("div", {class: "danger"}, row("حذف البرنامج بالكامل", "يمسح البرنامج وبياناته وتسجيل دخولك من جهازك، وألعابك تبقى في حساباتك", button([icon("trash", "icon sm"), "احذف البرنامج"], openUninstallDialog, "btn-danger"))) : null,
        ]},
    ];
    const visible = tabs.filter((tab) => !tab.needsApp || nativeInfo);
    const current = visible.find((tab) => tab.id === settingsTab) ?? visible[0];

    return h("main", {class: "main page-plain page-settings"},
        topbar("الإعدادات", null),
        h("div", {class: "set-layout"},
            h("nav", {class: "set-nav", "aria-label": "أقسام الإعدادات"}, visible.map((tab) => h("button", {
                type: "button", class: tab === current ? "on" : "", "aria-current": tab === current ? "true" : undefined,
                onclick: () => {
                    settingsTab = tab.id;
                    render();
                },
            }, icon(tab.icon), h("span", null, h("b", null, tab.label), h("small", null, tab.hint))))),
            h("section", {class: "set-body", key: current.id}, h("header", null, h("h2", null, current.label), h("p", null, current.hint)), current.view()),
        ),
    );
}

function copyButton(label: string, text: string): HTMLElement {
    const el = button([icon("copy", "icon sm"), label], () => void navigator.clipboard.writeText(text).then(() => {
        el.replaceChildren(icon("check", "icon sm"), "تم النسخ");
        setTimeout(() => el.replaceChildren(icon("copy", "icon sm"), label), 2500);
    }));
    return el;
}

function openChromeDialog(): void {
    const dialog = document.getElementById("dialog") as HTMLDialogElement;
    clear(dialog);
    const step = (title: string, body: string, ...actions: Child[]) => h("li", null, h("div", null, h("b", null, title), h("p", null, body), actions.length ? h("div", {class: "chrome-acts"}, actions) : null));
    dialog.append(h("div", {class: "dialog-body"},
        h("h2", null, "اجمع من كروم حقك"),
        h("p", null, "تركّب إضافة GamesCollect في متصفحك مرة وحدة، وتستخدم حساباتك المسجّل دخولك فيها، وتشتغل ما دام متصفحك مفتوح."),
        h("ol", {class: "chrome-steps"},
            step("افتح صفحة الإضافات", "انسخ العنوان والصقه في شريط العنوان فوق، كروم ما يسمح لنا نفتحها عنك.",
                copyButton("انسخ العنوان", "chrome://extensions"),
                button([icon("external", "icon sm"), "افتح كروم"], () => void callNative("openUserBrowser").then((ok) => {
                    if (!ok) toast("ما لقينا كروم", "افتح متصفحك بنفسك وكمّل الخطوات.", "external");
                }))),
            step("شغّل وضع المطوّر", "زر صغير في أعلى الصفحة، واسمه بالإنجليزي Developer mode."),
            step("ركّب الإضافة", "اضغط \"تحميل غير مضغوط\" أو Load unpacked، والصق المسار في خانة المجلد ثم اختره.",
                copyButton("انسخ المسار", nativeInfo?.extensionDir ?? "")),
            step("خلاص، صارت في كروم", "اضغط علامة القطعة جنب شريط العنوان، ثم GamesCollect، ثم \"الواجهة الكاملة\"."),
        ),
        h("p", null, "المتجر اللي تسجّل دخولك فيه من كروم يظهر هنا «متصل من كروم»، ويوقف جمعه هنا عشان ما يتكرر."),
        h("p", {class: "dialog-detail"}, "لا تحذف البرنامج بعد التركيب، لأن كروم يقرأ الإضافة من مجلده."),
        h("div", {class: "dialog-actions"},
            button([icon("check", "icon sm"), "تم، ركّبتها"], () => {
                dialog.close();
                toast("باقي تسجيل الدخول", "أول ما تسجّل دخولك في كروم يظهر لك هنا.", "check");
            }, "btn-primary"),
            button("إغلاق", () => dialog.close()),
        ),
    ));
    dialog.showModal();
}

function chromeLinkRow(): HTMLElement | null {
    if (!S[CHROME_LINK_KEY]) return null;
    const on = bool(CHROME_LINK_ON_KEY, true);
    return h("div", {class: "chrome-offer"}, icon("external"),
        h("div", null, h("b", null, "مربوط بإضافة كروم"), h("small", null, on ? `${chromeSeen()}، وتوصل حالة الدخول والألعاب فقط` : "الربط متوقف")),
        toggle(on, (v) => void setKey(CHROME_LINK_ON_KEY, v), "الربط بإضافة كروم"));
}

function chromeOffer(): HTMLElement | null {
    if (!nativeInfo?.extensionDir) return null;
    return h("div", {class: "chrome-offer"}, icon("external"),
        h("div", null, h("b", null, "علّق تسجيل الدخول؟"), h("small", null, "اجمع من كروم حقك بحساباتك الجاهزة")),
        button("استخدم كروم", openChromeDialog));
}

function openUninstallDialog(): void {
    const dialog = document.getElementById("dialog") as HTMLDialogElement;
    clear(dialog);
    dialog.append(h("div", {class: "dialog-body"},
        h("div", {class: "dialog-icon"}, icon("trash", "icon lg")),
        h("h2", null, "تحذف البرنامج بالكامل؟"),
        h("p", null, "ينحذف البرنامج ومتصفحه الخاص وإعداداتك وإضافته في كروم إذا ركّبتها وتسجيل دخولك من هذا الجهاز، وما تقدر تتراجع بعدها."),
        h("p", null, "الألعاب التي جمعتها تبقى في حساباتك للأبد."),
        nativeInfo?.packaged === false ? h("p", {class: "dialog-detail"}, "هذه نسخة التطوير، فتنحذف بيانات البرنامج وتبقى ملفات الكود.") : null,
        h("div", {class: "dialog-actions"},
            button("لا، خلّه", () => dialog.close(), "btn-primary"),
            button([icon("trash", "icon sm"), "نعم، احذف كل شيء"], () => void callNative("uninstall"), "btn-danger"),
        ),
    ));
    dialog.showModal();
}

async function setNative(command: string, value: boolean): Promise<void> {
    await callNative(command, value);
    nativeInfo = ((await callNative("info")) as NativeInfo | null) ?? nativeInfo;
    render();
}

async function enableNotify(value: boolean): Promise<void> {
    if (value && "Notification" in window && Notification.permission === "default") {
        await Notification.requestPermission().catch(() => "denied");
    }
    await setPrefs({notify: value});
}

const TRUST: {icon: IconName; title: string; body: string}[] = [
    {icon: "lock", title: "كلمات مرورك ما يشوفها أحد", body: "تسجّل دخولك في صفحة المتجر الرسمية، والبرنامج ما يقرأ كلمة مرورك"},
    {icon: "folder", title: "بياناتك تبقى في جهازك", body: "ما يرسل لي أو لغيري أي شيء عنك، وتقدر تحذفها متى ما تبي"},
    {icon: "shield", title: "كل تحديث يتأكد من سلامته", body: "يطابق بصمة الملف قبل ما يثبّته، وإذا اختلفت يرفضه"},
];

function trustList(): HTMLElement {
    return h("ul", {class: "feat"}, TRUST.map((item) => h("li", null, icon(item.icon), h("div", null, item.title, h("small", null, item.body)))));
}

function signature(): HTMLElement {
    return h("div", {class: "signature"}, coin("sig-coin"), h("div", null, h("b", null, "ريان الأثلاوي"), h("small", null, "مطوّر البرنامج")));
}

function aboutPage(): HTMLElement {
    const version = browser.runtime.getManifest().version;
    return h("main", {class: "main page-plain page-about"},
        topbar("الأمان والمطوّر", `الإصدار ${nativeInfo?.version ?? version}`),
        h("div", {class: "about-grid"},
            h("section", {class: "set-panel glass"},
                h("header", null, h("h2", null, "برنامج آمن وصُنع بيدي")),
                h("p", {class: "prose"}, "أنا ريان الأثلاوي، طوّرت هذا البرنامج بنفسي عشان ما تفوتك لعبة مجانية، يتصل بمتاجر الألعاب فقط، ويسأل GitHub إذا فيه تحديث جديد."),
                trustList(),
                signature(),
            ),
            h("section", {class: "set-panel glass"},
                h("header", null, h("h2", null, "كيف يعمل")),
                h("ol", {class: "how"},
                    h("li", null, h("b", null, "سجّل دخولك"), " في متاجرك مرة واحدة، داخل البرنامج، تبقى الجلسة محفوظة على جهازك."),
                    h("li", null, h("b", null, "البرنامج يفحص"), " المتاجر حسب الجدول، ويفتح صفحة كل لعبة مجانية ويضيفها لحسابك كأنك أنت من ضغط."),
                    h("li", null, h("b", null, "إذا احتاجك"), " (كابتشا أو سؤال عمر) تظهر الصفحة أمامك، وما إن تنتهي يكمل وحده."),
                ),
            ),
            h("section", {class: "set-panel glass"},
                h("header", null, h("h2", null, "اختصارات لوحة المفاتيح")),
                h("dl", {class: "keys"},
                    ...[["Ctrl + K", "ابحث أو نفّذ أمرًا"], ["Ctrl + 1 إلى 6", "التنقل بين الأقسام"], ["Ctrl + Enter", "اجمع الآن"], ["← →", "التنقل بين الألعاب في الرئيسية"], ["Esc", "إغلاق"]]
                        .flatMap(([k, v]) => [h("dt", null, h("kbd", null, k)), h("dd", null, v)]),
                ),
            ),
            h("section", {class: "set-panel glass"},
                h("header", null, h("h2", null, "التطوير والترخيص")),
                h("p", {class: "prose"}, "تطوير ريان الأثلاوي (Ryanathlawi)."),
                h("p", {class: "prose"}, "مبني على الأداة المفتوحة المصدر Free Game Claimer للمطوّر Svit Spindler، بترخيص GPL-3.0، وهذه النسخة معرّبة ومعدّلة وغير رسمية، الخط: IBM Plex Sans Arabic (SIL OFL)."),
                h("div", {class: "row-actions"},
                    h("a", {class: "btn btn-glass", href: "https://github.com/Ryanathlawi/GamesCollect", target: "_blank", rel: "noopener noreferrer"}, icon("external", "icon sm"), "صفحة GamesCollect"),
                    h("a", {class: "btn btn-glass", href: "https://github.com/spin311/epic-free-games-claim", target: "_blank", rel: "noopener noreferrer"}, icon("external", "icon sm"), "المشروع الأصلي"),
                    h("a", {class: "btn btn-glass", href: "https://svitspindler.com/donate?src=epic-free-games-claim-popup", target: "_blank", rel: "noopener noreferrer"}, "ادعم المطوّر الأصلي"),
                ),
            ),
        ),
    );
}

function openHealthDialog(platform: Platforms, problem: HealthError): void {
    const dialog = document.getElementById("dialog") as HTMLDialogElement;
    clear(dialog);
    const close = () => dialog.close();
    const retry = canRetryClaim(platform, problem.problem, listOnly());
    dialog.append(h("div", {class: "dialog-body"},
        h("div", {class: "dialog-icon"}, icon("warning", "icon lg")),
        h("h2", null, `${platform}: ${healthLabel(problem.problem)}`),
        h("p", null, healthHelp(problem.problem, platform, listOnly())),
        h("p", {class: "dialog-detail", dir: "ltr"}, healthTooltip(problem)),
        h("div", {class: "dialog-actions"},
            retry ? button(t("healthRetry"), () => {
                if (isLinked(platform)) askChrome("retryEpicClaim");
                else void send("retryEpicClaim");
                close();
            }, "btn-primary") : button("انسخ تفاصيل المشكلة", () => {
                if (isLinked(platform)) void navigator.clipboard.writeText(`${platform} ${problem.problem} ${problem.detailKey ?? ""} ${problem.detail} ${problem.at}`).then(() => toast("نُسخت التفاصيل", "في الحافظة.", "copy"));
                else void openProblemReport({platform, problem: problem.problem}).then(() => toast("نُسخ التقرير", "في الحافظة.", "copy"));
            }, "btn-primary"),
            button(t("dialogClose"), close),
        ),
    ));
    dialog.showModal();
}

function renderOnboarding(): void {
    const host = document.getElementById("onboard")!;
    if (onboardStep === null) {
        clear(host);
        host.hidden = true;
        return;
    }
    host.hidden = false;
    const games = allGames();
    const finish = () => {
        onboardStep = null;
        void setPrefs({onboarded: true});
        renderOnboarding();
        toast("كل شيء جاهز", "البرنامج يتابع المتاجر عنك من الآن.", "sparkle", "accent");
    };
    const next = () => {
        onboardStep = Math.min(3, (onboardStep ?? 0) + 1);
        renderOnboarding();
    };
    const back = () => {
        onboardStep = Math.max(0, (onboardStep ?? 0) - 1);
        renderOnboarding();
    };
    const steps = h("div", {class: "steps", "aria-label": `الخطوة ${onboardStep + 1} من 4`}, [0, 1, 2, 3].map((i) => h("i", {class: i <= onboardStep! ? "on" : ""})));
    let copy: Child[];
    if (onboardStep === 0) {
        copy = [
            coin("onb-coin"),
            h("h2", null, "أهلًا في GamesCollect"),
            h("p", null, "المتاجر توزّع ألعابًا مدفوعة مجانًا كل أسبوع، وتبقى لك للأبد. GamesCollect يتابعها عنك ويضيفها لحسابك تلقائيًا، فلا تفوتك لعبة."),
            h("ul", {class: "feat"},
                h("li", null, icon("bolt"), h("div", null, "يجمع وحده", h("small", null, "من Epic وSteam وGOG وIndieGala وPrime Gaming"))),
                h("li", null, icon("clock"), h("div", null, "يفحص في الوقت الذي تختاره", h("small", null, "مرة يوميًا، أو كل بضع ساعات"))),
                h("li", null, icon("check"), h("div", null, "بدون كلمات مرور", h("small", null, "تسجّل دخولك في المتاجر مرة، داخل البرنامج نفسه"))),
            ),
            h("div", {class: "onb-foot"}, button("ابدأ", next, "btn-primary"), h("button", {type: "button", class: "skip", onclick: finish}, "تخطَّ التعريف")),
        ];
    } else if (onboardStep === 1) {
        copy = [
            h("h2", null, "تطمّن، برنامجك آمن"),
            h("p", null, "أنا ريان الأثلاوي، صنعت هذا البرنامج بيدي عشان ما تفوتني ولا تفوتك لعبة مجانية."),
            trustList(),
            signature(),
            h("div", {class: "onb-foot"}, button("تمام، كمّل", next, "btn-primary"), button("رجوع", back)),
        ];
    } else if (onboardStep === 2) {
        copy = [
            h("h2", null, "سجّل دخولك في متاجرك"),
            h("p", null, "شغّل المتاجر التي تريدها، واضغط \"سجّل الدخول\" لكل متجر، تفتح صفحته الرسمية وتسجّل كما في أي متصفح، مرة واحدة فقط."),
            h("div", {class: "picks"}, STORES.map(({platform, flag, byDefault, about}) => {
                const on = isLinked(platform) || bool(flag, byDefault);
                const state = loginState(platform);
                return h("div", {class: `pick${on ? "" : " off"}`},
                    storeMark(platform),
                    h("div", null, h("b", null, platform), h("small", null, about)),
                    h("div", {class: "grow"}),
                    on ? (state === true ? h("span", {class: "pick-done"}, icon("check", "icon sm"), "متصل")
                        : h("button", {type: "button", class: "pick-act", onclick: () => openTab(storeLoginUrl(platform, S.primeGamingRegionalHost))}, "سجّل الدخول")) : null,
                    isLinked(platform) ? null : toggle(on, (v) => void setKey(flag, v).then(renderOnboarding), platform),
                );
            })),
            chromeOffer(),
            h("div", {class: "onb-foot"}, button("التالي", next, "btn-primary"), button("رجوع", back), h("button", {type: "button", class: "skip", onclick: finish}, "لاحقًا")),
        ];
    } else {
        copy = [
            h("h2", null, "متى يفحص؟"),
            h("p", null, "اختر كم مرة يفحص المتاجر، الأفضل \"مرة يوميًا\"، الألعاب المجانية تبقى أيامًا."),
            h("div", {class: "onb-set"},
                ...frequencyControls(),
                nativeInfo ? row("التشغيل مع ويندوز", "حتى لا تفوتك لعبة وأنت ناسٍ البرنامج.", toggle(nativeInfo.startWithWindows, (v) => void setNative("setStartWithWindows", v).then(renderOnboarding), "التشغيل مع ويندوز")) : null,
                row("صوت العملة", "رنّة قصيرة مع كل لعبة تُجمع.", toggle(prefs().sound, (v) => void setPrefs({sound: v}).then(renderOnboarding), "صوت العملة")),
            ),
            h("div", {class: "onb-foot"}, button([icon("check", "icon sm"), "جاهز، ابدأ"], finish, "btn-primary"), button("رجوع", back)),
        ];
    }
    const pic = games[onboardStep % Math.max(1, games.length)] ?? null;
    morphChildren(host, [h("div", {class: "onb-card glass-strong", role: "dialog", "aria-modal": "true", "aria-label": "التعريف بالبرنامج"},
        h("div", {class: "onb-copy"}, steps, h("div", {class: "onb-step", key: onboardStep}, ...copy)),
        h("div", {class: "onb-pic"}, art(pic, "onb-art"),
            h("div", {class: "onb-stack"}, games.slice(0, 3).map((g) => art(g, "onb-mini")))),
    )]);
}

interface Command {
    label: string;
    hint?: string;
    icon: IconName;
    run: () => void;
}

function commands(): Command[] {
    const base: Command[] = [
        {label: listOnly() ? t("checkNowButton") : t("claimNowButton"), hint: "Ctrl+Enter", icon: "bolt", run: claimNow},
        ...NAV.map((n, i): Command => ({label: `اذهب إلى ${n.label}`, hint: `Ctrl+${i + 1}`, icon: n.icon, run: () => go(n.page)})),
        {label: bool("active", true) ? "أوقف الجمع التلقائي" : "شغّل الجمع التلقائي", icon: "play", run: () => void setKey("active", !bool("active", true))},
        {label: listOnly() ? "أطفئ \"اعرض الألعاب فقط\"" : "شغّل \"اعرض الألعاب فقط\"", icon: "library", run: () => void setKey(LIST_ONLY_KEY, !listOnly())},
        ...THEMES.map((th): Command => ({label: `اللون: ${th.name}`, icon: "palette", run: () => void setPrefs({theme: th.id})})),
        ...STORES.map((s): Command => ({label: `سجّل الدخول في ${s.platform}`, icon: "login", run: () => openTab(storeLoginUrl(s.platform, S.primeGamingRegionalHost))})),
        {label: "انسخ تقرير التشخيص", icon: "copy", run: () => void openProblemReport().then(() => toast("نُسخ التقرير", "في الحافظة.", "copy"))},
        {label: "صدّر السجل", icon: "download", run: exportLog},
        ...(native() ? [{label: "ابحث عن تحديث", icon: "refresh" as IconName, run: () => void checkForUpdate(true)}] : []),
        {label: "اعرض التعريف بالبرنامج", icon: "sparkle", run: () => {
            onboardStep = 0;
            renderOnboarding();
        }},
    ];
    const games = allGames().map((g): Command => ({label: g.title, hint: g.platform, icon: "ticket", run: () => {
        selectedKey = gameKey(g);
        go("home");
    }}));
    return [...base, ...games];
}

function openPalette(): void {
    const dialog = document.getElementById("palette") as HTMLDialogElement;
    clear(dialog);
    let selected = 0;
    let shown: Command[] = [];
    const input = h("input", {class: "palette-input", placeholder: "اكتب أمرًا أو اسم لعبة", "aria-label": "ابحث أو نفّذ أمرًا"});
    const results = h("ul", {class: "palette-list", role: "listbox"});
    const runAt = (i: number) => {
        const command = shown[i];
        if (!command) return;
        dialog.close();
        command.run();
    };
    const draw = () => {
        const q = input.value.trim().toLowerCase();
        shown = commands().filter((c) => !q || c.label.toLowerCase().includes(q) || (c.hint ?? "").toLowerCase().includes(q)).slice(0, 9);
        selected = Math.min(selected, Math.max(0, shown.length - 1));
        clear(results);
        shown.forEach((c, i) => results.append(h("li", {
            role: "option", "aria-selected": String(i === selected), class: i === selected ? "on" : "",
            onmousemove: () => {
                if (selected !== i) {
                    selected = i;
                    draw();
                }
            },
            onclick: () => runAt(i),
        }, icon(c.icon, "icon sm"), h("span", null, c.label), c.hint ? h("kbd", null, c.hint) : null)));
        if (!shown.length) results.append(h("li", {class: "palette-empty"}, "لا نتائج"));
    };
    input.addEventListener("input", () => {
        selected = 0;
        draw();
    });
    input.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown") {
            selected = (selected + 1) % Math.max(1, shown.length);
            draw();
            e.preventDefault();
        } else if (e.key === "ArrowUp") {
            selected = (selected - 1 + shown.length) % Math.max(1, shown.length);
            draw();
            e.preventDefault();
        } else if (e.key === "Enter") {
            runAt(selected);
            e.preventDefault();
        }
    });
    dialog.append(h("div", {class: "palette-head"}, icon("search", "icon"), input), results);
    draw();
    dialog.showModal();
    input.focus();
}

function toast(title: string, body: string, iconName: IconName = "sparkle", kind = ""): void {
    const host = document.getElementById("toasts")!;
    const el = h("div", {class: `toast glass-strong ${kind}`, role: "status"},
        h("span", {class: "toast-icon"}, icon(iconName, "icon")),
        h("div", null, h("b", null, title), h("p", null, body)),
    );
    host.append(el);
    setTimeout(() => {
        el.classList.add("out");
        setTimeout(() => el.remove(), 400);
    }, 4200);
}

let audio: AudioContext | null = null;

function playCoin(): void {
    try {
        audio ??= new AudioContext();
        const now = audio.currentTime;
        [[987.77, 0], [1318.51, 0.08]].forEach(([freq, at]) => {
            const osc = audio!.createOscillator();
            const gain = audio!.createGain();
            osc.type = "triangle";
            osc.frequency.value = freq;
            gain.gain.setValueAtTime(0.0001, now + at);
            gain.gain.exponentialRampToValueAtTime(0.18, now + at + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.35);
            osc.connect(gain).connect(audio!.destination);
            osc.start(now + at);
            osc.stop(now + at + 0.4);
        });
    } catch {
    }
}

function celebrate(gained: number): void {
    const p = prefs();
    toast(gained === 1 ? "لعبة جديدة في مكتبتك" : `${gained} ألعاب جديدة في مكتبتك`, "أُضيفت لحسابك مجانًا، وتبقى لك للأبد.", "sparkle", "accent");
    if (p.sound) playCoin();
    if (p.notify && document.hidden && "Notification" in window && Notification.permission === "granted") {
        new Notification("GamesCollect", {body: gained === 1 ? "أُضيفت لعبة مجانية لمكتبتك." : `أُضيفت ${gained} ألعاب مجانية لمكتبتك.`, icon: "/icon/128.png"});
    }
    const burst = document.getElementById("burst");
    if (burst && !p.reduceMotion) {
        for (let i = 0; i < 10; i++) {
            const angle = (Math.PI * 2 * i) / 10;
            const c = coin("burst-coin");
            c.setAttribute("style", `--x:${Math.cos(angle) * 60}px;--y:${Math.sin(angle) * 60}px;--d:${i * 25}ms`);
            burst.append(c);
            setTimeout(() => c.remove(), 1200);
        }
    }
    const count = document.getElementById("total-count");
    if (!p.reduceMotion) count?.animate([{transform: "scale(1)"}, {transform: "scale(1.3)"}, {transform: "scale(1)"}], {duration: 600, easing: "ease-out"});
}

async function refreshUpdate(): Promise<void> {
    if (!native()) return;
    const next = (await callNative("updateStatus")) as UpdateState | undefined;
    if (!next) return;
    const becameAvailable = next.phase === "available" && update?.phase !== "available" && update?.latest !== next.latest;
    update = next;
    if (becameAvailable) toast(`تحديث جديد: ${next.latest}`, "اضغط \"تحديث جديد\" في الأعلى لتحدّث البرنامج.", "download", "accent");
    if (updateDialogOpen) renderUpdateDialog();
    scheduleRender();
}

async function checkForUpdate(manual: boolean): Promise<void> {
    if (manual) toast("جارٍ البحث عن تحديث", "لحظات", "refresh");
    update = ((await callNative("checkUpdate")) as UpdateState | undefined) ?? update;
    if (manual) {
        if (update?.phase === "available") openUpdateDialog();
        else if (update?.phase === "none") toast("أنت على آخر إصدار", `الإصدار ${update.current}`, "check");
        else if (update?.phase === "unconfigured") toast("التحديثات غير مفعّلة", "هذه النسخة لم تُربط بمستودع GitHub.", "info");
        else if (update?.phase === "error") toast("تعذّر التحقق", update.error, "warning");
    }
    render();
}

function openUpdateDialog(): void {
    const dialog = document.getElementById("dialog") as HTMLDialogElement;
    updateDialogOpen = true;
    renderUpdateDialog();
    if (!dialog.open) dialog.showModal();
    dialog.addEventListener("close", () => (updateDialogOpen = false), {once: true});
}

function renderUpdateDialog(): void {
    const dialog = document.getElementById("dialog") as HTMLDialogElement;
    if (!update) return;
    clear(dialog);
    const u = update;
    const busy = u.phase === "downloading" || u.phase === "installing";
    dialog.append(h("div", {class: "dialog-body"},
        h("div", {class: "dialog-icon accent"}, icon("download", "icon lg")),
        h("h2", null, `تحديث جديد: GamesCollect ${u.latest ?? ""}`),
        h("p", null, `عندك الإصدار ${u.current}. التحديث يحافظ على حساباتك وإعداداتك.`),
        u.notes ? h("div", {class: "release-notes", dir: "auto"}, u.notes) : null,
        busy ? h("div", {class: "progress"}, h("div", {class: "progress-bar", style: `width:${u.percent}%`})) : null,
        busy ? h("p", {class: "small"}, u.phase === "installing" ? "يُغلق البرنامج الآن، ويثبّت التحديث، ثم يرجع يشتغل وحده خلال ثوانٍ." : `جارٍ التنزيل ${u.percent}%`) : null,
        u.phase === "error" ? h("p", {class: "small bad-text"}, u.error) : null,
        h("div", {class: "dialog-actions"},
            u.canInstall
                ? button([icon("download", "icon sm"), busy ? "جارٍ التحديث" : "حدّث الآن"], () => {
                    void callNative("installUpdate").then(() => refreshUpdate());
                    update = {...u, phase: "downloading", percent: 0};
                    renderUpdateDialog();
                }, "btn-primary", {disabled: busy})
                : u.releaseUrl ? button([icon("external", "icon sm"), "افتح صفحة التحديث"], () => openTab(u.releaseUrl!), "btn-primary") : null,
            busy ? null : button("لاحقًا", () => dialog.close()),
        ),
    ));
}

function go(next: Page): void {
    bellOpen = false;
    if (page !== next) {
        page = next;
        if (next === "library") markSeen();
    }
    render();
}

function markSeen(): void {
    const next = rememberSeen(S[SEEN_GAMES_KEY], currentGames().map(gameKey));
    if (next) void browser.storage.local.set({[SEEN_GAMES_KEY]: next});
}

function applyPrefs(): void {
    const p = prefs();
    document.body.dataset.theme = p.theme;
    document.documentElement.classList.toggle("reduce-motion", p.reduceMotion);
}

function render(): void {
    renderQueued = false;
    if (!loaded) return;
    applyPrefs();
    const content = {home: homePage, library: libraryPage, codes: codesPage, log: logPage, settings: settingsPage, about: aboutPage}[page]();
    content.setAttribute("key", page);
    morphChildren(document.getElementById("app")!, [rail(), content]);

    const sel = selectedGame();
    setBackdrop(sel ? heroArt(sel, scheduleRender) : null, page === "home" ? "full" : "soft");
}

function scheduleRender(): void {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => render());
}

async function start(): Promise<void> {
    document.documentElement.lang = "ar";
    document.documentElement.dir = "rtl";
    S = await browser.storage.local.get(null);
    const seen = S[SEEN_GAMES_KEY];
    seenAtOpen = Array.isArray(seen) ? new Set(seen.filter((k): k is string => typeof k === "string")) : null;
    lastCounter = counter();
    loaded = true;
    applyPrefs();
    render();
    if (!prefs().onboarded) {
        onboardStep = 0;
        renderOnboarding();
    }

    browser.storage.onChanged.addListener((changes, area) => {
        if (area !== "local") return;
        for (const [key, change] of Object.entries(changes)) {
            if ("newValue" in change) S[key] = change.newValue;
            else delete S[key];
        }
        const now = counter();
        const linkJustStarted = CHROME_LINK_ON_KEY in changes || (CHROME_LINK_KEY in changes && !changes[CHROME_LINK_KEY].oldValue);
        if (!linkJustStarted && lastCounter !== null && now > lastCounter) celebrate(now - lastCounter);
        lastCounter = now;
        if ("isClaiming" in changes || "claimFrequency" in changes || "active" in changes) void refreshNextRun();
        scheduleRender();
        if (onboardStep !== null) renderOnboarding();
    });

    void refreshNextRun();
    void send("recheckLogins");
    setInterval(() => void refreshNextRun(), 30_000);
    setInterval(() => void send("recheckLogins"), 10 * 60_000);

    for (let i = 0; i < 40 && !native(); i++) await new Promise((r) => setTimeout(r, 150));
    if (native()) {
        nativeInfo = (await callNative("info")) as NativeInfo | null;
        void refreshUpdate();
        const poll = () => {
            const fast = update?.phase === "downloading" || update?.phase === "installing" || update?.phase === "checking";
            setTimeout(() => void refreshUpdate().finally(poll), fast ? 500 : 60_000);
        };
        poll();
        render();
        if (onboardStep !== null) renderOnboarding();
    }
}

document.addEventListener("click", () => {
    if (bellOpen) {
        bellOpen = false;
        render();
    }
});

document.addEventListener("keydown", (e) => {
    const palette = document.getElementById("palette") as HTMLDialogElement;
    const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (palette.open) palette.close();
        else openPalette();
    } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        claimNow();
    } else if ((e.ctrlKey || e.metaKey) && /^[1-6]$/.test(e.key)) {
        e.preventDefault();
        go(NAV[Number(e.key) - 1].page);
    } else if (e.key === "Escape" && bellOpen) {
        bellOpen = false;
        render();
    } else if (!typing && !palette.open && onboardStep === null && page === "home" && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        const games = allGames();
        const sel = selectedGame(games);
        if (!sel) return;
        const i = games.findIndex((g) => gameKey(g) === gameKey(sel));
        const nextIndex = (i + (e.key === "ArrowLeft" ? 1 : -1) + games.length) % games.length;
        selectedKey = gameKey(games[nextIndex]);
        e.preventDefault();
        render();
    } else if (e.key === "/" && !typing && !palette.open) {
        e.preventDefault();
        openPalette();
    }
});

void start();
