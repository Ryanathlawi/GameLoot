import http from "node:http";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import {spawn} from "node:child_process";
import {fileURLToPath} from "node:url";
import {createUpdater} from "./updater.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const APP_VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8")).version;
const EXTENSION_DIR = process.env.FGC_EXTENSION_DIR || path.join(ROOT, "extension");
const IS_WINDOWS = process.platform === "win32";
const DATA_DIR = process.env.FGC_DATA_DIR || (IS_WINDOWS
    ? path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "GamesCollect")
    : path.join(os.homedir(), ".gamescollect"));
const PROFILE_DIR = path.join(DATA_DIR, "profile");
const CONFIG_FILE = path.join(DATA_DIR, "app.json");
const LOCK_FILE = path.join(DATA_DIR, "instance.json");
const LOG_FILE = path.join(DATA_DIR, "app.log");
process.env.PLAYWRIGHT_BROWSERS_PATH ||= path.join(DATA_DIR, "browsers");

const EXTENSION_ID = JSON.parse(fs.readFileSync(path.join(EXTENSION_DIR, "desktop-id.json"), "utf8")).id;
const UI_URL = `chrome-extension://${EXTENSION_ID}/desktop.html`;
const LAUNCHED_MINIMIZED = process.argv.includes("--minimized");
const CHROME_LINK_PORT = 47615;
const HEADLESS = process.env.FGC_HEADLESS === "1";

fs.mkdirSync(DATA_DIR, {recursive: true});

function log(...parts) {
    const line = `${new Date().toISOString()} ${parts.map((p) => p instanceof Error ? (p.stack || p.message) : String(p)).join(" ")}\n`;
    try {
        if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > 1_000_000) fs.writeFileSync(LOG_FILE, "");
        fs.appendFileSync(LOG_FILE, line);
    } catch {
    }
    if (!IS_WINDOWS || process.env.FGC_DEBUG) process.stdout.write(line);
}

process.on("uncaughtException", (e) => log("uncaught", e));
process.on("unhandledRejection", (e) => log("unhandled", e));

const DEFAULT_CONFIG = {startMinimized: true, shortcutOffered: false, autoUpdate: true};

function readConfig() {
    try {
        return {...DEFAULT_CONFIG, ...JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"))};
    } catch {
        return {...DEFAULT_CONFIG};
    }
}

function writeConfig(patch) {
    const next = {...readConfig(), ...patch};
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(next, null, 2));
    return next;
}

const OLD_STARTUP_FILE = IS_WINDOWS && process.env.APPDATA
    ? path.join(process.env.APPDATA, "Microsoft", "Windows", "Start Menu", "Programs", "Startup", "GamesCollect.vbs")
    : null;
const LAUNCHER_EXE = path.join(ROOT, "GamesCollect.exe");
const RUN_KEY = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
const RUN_VALUE = "GamesCollect";
const INSTALLED = fs.existsSync(path.join(ROOT, "Uninstall.exe"));
const PACKAGED = fs.existsSync(LAUNCHER_EXE);

function run(command, args) {
    return new Promise((resolve) => {
        const child = spawn(command, args, {windowsHide: true});
        let out = "";
        child.stdout?.on("data", (d) => (out += d));
        child.on("exit", (code) => resolve({code, out}));
        child.on("error", () => resolve({code: -1, out}));
    });
}

async function startWithWindows() {
    if (!IS_WINDOWS) return false;
    const {code} = await run("reg.exe", ["query", RUN_KEY, "/v", RUN_VALUE]);
    return code === 0;
}

async function setStartWithWindows(on) {
    if (!IS_WINDOWS) return false;
    if (OLD_STARTUP_FILE && fs.existsSync(OLD_STARTUP_FILE)) fs.rmSync(OLD_STARTUP_FILE, {force: true});
    if (on) await run("reg.exe", ["add", RUN_KEY, "/v", RUN_VALUE, "/t", "REG_SZ", "/d", `"${LAUNCHER_EXE}" --minimized`, "/f"]);
    else await run("reg.exe", ["delete", RUN_KEY, "/v", RUN_VALUE, "/f"]);
    return startWithWindows();
}

function psString(value) {
    return `'${String(value).replace(/'/g, "''")}'`;
}

async function createDesktopShortcut() {
    if (!IS_WINDOWS || !fs.existsSync(LAUNCHER_EXE)) return false;
    const script = [
        "$s = New-Object -ComObject WScript.Shell",
        `$l = $s.CreateShortcut([IO.Path]::Combine([Environment]::GetFolderPath('Desktop'), 'GamesCollect.lnk'))`,
        `$l.TargetPath = ${psString(LAUNCHER_EXE)}`,
        `$l.WorkingDirectory = ${psString(ROOT)}`,
        `$l.Description = 'GamesCollect'`,
        "$l.Save()",
    ].join("; ");
    const {code} = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script]);
    return code === 0;
}

function removeEverythingAfterExit() {
    const script = [
        `Wait-Process -Id ${process.pid} -Timeout 30 -ErrorAction SilentlyContinue`,
        "Start-Sleep -Seconds 2",
        INSTALLED ? `Start-Process -FilePath ${psString(path.join(ROOT, "Uninstall.exe"))} -ArgumentList '/S' -Wait` : "",
        "Remove-Item -LiteralPath ([IO.Path]::Combine([Environment]::GetFolderPath('Desktop'), 'GamesCollect.lnk')) -Force -ErrorAction SilentlyContinue",
        ...[DATA_DIR, ...(PACKAGED && !INSTALLED ? [ROOT] : [])].map((dir) =>
            `for ($i = 0; $i -lt 10 -and (Test-Path -LiteralPath ${psString(dir)}); $i++) { Remove-Item -LiteralPath ${psString(dir)} -Recurse -Force -ErrorAction SilentlyContinue; Start-Sleep -Seconds 1 }`),
    ].filter(Boolean).join("; ");
    const encoded = Buffer.from(script, "utf16le").toString("base64");
    return run("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command",
        `Start-Process powershell.exe -WindowStyle Hidden -WorkingDirectory ${psString(os.tmpdir())} -ArgumentList "-NoProfile","-NonInteractive","-ExecutionPolicy","Bypass","-EncodedCommand","${encoded}"`]);
}

function openUserBrowser() {
    const bases = [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA].filter(Boolean);
    const exe = ["Google\\Chrome\\Application\\chrome.exe", "Microsoft\\Edge\\Application\\msedge.exe"]
        .flatMap((file) => bases.map((base) => path.join(base, file))).find((file) => fs.existsSync(file));
    if (!exe) return false;
    spawn(exe, ["--new-window"], {detached: true, stdio: "ignore"}).unref();
    return true;
}

function openFolder(dir) {
    const command = IS_WINDOWS ? "explorer.exe" : process.platform === "darwin" ? "open" : "xdg-open";
    spawn(command, [dir], {detached: true, stdio: "ignore", windowsHide: false}).unref();
}

function openInDefaultBrowser(url) {
    if (IS_WINDOWS) spawn("cmd.exe", ["/c", "start", "", url], {detached: true, stdio: "ignore", windowsHide: true}).unref();
    else spawn(process.platform === "darwin" ? "open" : "xdg-open", [url], {detached: true, stdio: "ignore"}).unref();
}

const token = crypto.randomBytes(24).toString("hex");
let focusHandler = async () => {};
const setupClients = new Set();
let setupState = {phase: "idle", percent: 0, message: ""};

function sendSetup(patch) {
    setupState = {...setupState, ...patch};
    const data = `data: ${JSON.stringify(setupState)}\n\n`;
    for (const res of setupClients) res.write(data);
}

function startServer() {
    return new Promise((resolve, reject) => {
        const server = http.createServer(async (req, res) => {
            const url = new URL(req.url ?? "/", "http://127.0.0.1");
            const host = req.headers.host ?? "";
            if (!/^127\.0\.0\.1:\d+$/.test(host) || url.searchParams.get("t") !== token) {
                res.writeHead(403).end();
                return;
            }
            if (url.pathname === "/focus" && req.method === "POST") {
                await focusHandler().catch((e) => log("focus failed", e));
                res.writeHead(204).end();
            } else if (url.pathname === "/setup") {
                res.writeHead(200, {"content-type": "text/html; charset=utf-8", "cache-control": "no-store"});
                res.end(fs.readFileSync(path.join(ROOT, "app", "setup.html"), "utf8"));
            } else if (url.pathname === "/setup/events") {
                res.writeHead(200, {"content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive"});
                res.write(`data: ${JSON.stringify(setupState)}\n\n`);
                setupClients.add(res);
                req.on("close", () => setupClients.delete(res));
            } else {
                res.writeHead(404).end();
            }
        });
        server.on("error", reject);
        server.listen(0, "127.0.0.1", () => resolve(server.address().port));
    });
}

let chromeCommand = null;

function startChromeLinkServer(onSnapshot) {
    const origin = `chrome-extension://${EXTENSION_ID}`;
    const server = http.createServer(async (req, res) => {
        if (req.method !== "POST" || req.url !== "/link" || req.headers.origin !== origin || req.headers.host !== `127.0.0.1:${CHROME_LINK_PORT}`) {
            res.writeHead(403).end();
            return;
        }
        try {
            let body = "";
            req.setEncoding("utf8");
            for await (const chunk of req) {
                body += chunk;
                if (body.length > 500_000) throw new Error("too large");
            }
            await onSnapshot(JSON.parse(body));
            const command = chromeCommand && Date.now() - chromeCommand.at < 10 * 60_000 ? chromeCommand.name : undefined;
            chromeCommand = null;
            res.writeHead(200, {"content-type": "application/json", "access-control-allow-origin": origin}).end(JSON.stringify({command}));
        } catch (e) {
            log("chrome link failed", e);
            res.writeHead(400).end();
        }
    });
    server.on("error", (e) => log("chrome link unavailable", e));
    server.listen(CHROME_LINK_PORT, "127.0.0.1");
}

async function otherInstanceFocused() {
    try {
        const lock = JSON.parse(await fsp.readFile(LOCK_FILE, "utf8"));
        const res = await fetch(`http://127.0.0.1:${lock.port}/focus?t=${lock.token}`, {method: "POST", signal: AbortSignal.timeout(2500)});
        return res.status === 204;
    } catch {
        return false;
    }
}

async function loadPlaywright() {
    return import("playwright-core");
}

function chromiumPath(chromium) {
    if (process.env.FGC_CHROMIUM) return process.env.FGC_CHROMIUM;
    try {
        return chromium.executablePath();
    } catch {
        return "";
    }
}

async function installChromium(port) {
    const cli = path.join(ROOT, "node_modules", "playwright-core", "cli.js");
    sendSetup({phase: "download", percent: 0, message: "تجهيز لمرة واحدة فقط، وبعدها يفتح البرنامج على طول"});
    openInDefaultBrowser(`http://127.0.0.1:${port}/setup?t=${token}`);
    await new Promise((resolve, reject) => {
        const child = spawn(process.execPath, [cli, "install", "--no-shell", "chromium"], {env: process.env, windowsHide: true});
        const onData = (chunk) => {
            const text = chunk.toString();
            log("[install]", text.trim());
            const match = [...text.matchAll(/(\d{1,3})%/g)].pop();
            if (match) sendSetup({percent: Math.max(setupState.percent, Math.min(99, Number(match[1])))});
            const size = text.match(/of (\d{2,}(?:\.\d+)?) ?MiB/);
            if (setupState.percent >= 99) sendSetup({message: "آخر خطوة، نرتّب الملفات ونفتح البرنامج"});
            else if (size) sendSetup({message: `ننزّل متصفح البرنامج، حجمه ${size[1]} ميجا ولمرة واحدة فقط`});
        };
        child.stdout.on("data", onData);
        child.stderr.on("data", onData);
        child.on("error", reject);
        child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`تعذّر التنزيل (الرمز ${code})، تأكد من الاتصال بالإنترنت ثم شغّل البرنامج مرة أخرى.`))));
    });
    sendSetup({phase: "done", percent: 100, message: "تم، البرنامج يفتح الآن وتقدر تسكّر هذه الصفحة"});
}

async function minimize(page) {
    try {
        const cdp = await page.context().newCDPSession(page);
        const {windowId} = await cdp.send("Browser.getWindowForTarget");
        await cdp.send("Browser.setWindowBounds", {windowId, bounds: {windowState: "minimized"}});
        await cdp.detach();
    } catch (e) {
        log("minimize failed", e);
    }
}

async function restore(page) {
    try {
        const cdp = await page.context().newCDPSession(page);
        const {windowId} = await cdp.send("Browser.getWindowForTarget");
        await cdp.send("Browser.setWindowBounds", {windowId, bounds: {windowState: "normal"}});
        await cdp.detach();
    } catch (e) {
        log("restore failed", e);
    }
    await page.bringToFront().catch(() => {});
}

function disableTranslateBar() {
    const file = path.join(PROFILE_DIR, "Default", "Preferences");
    try {
        fs.mkdirSync(path.dirname(file), {recursive: true});
        const prefs = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
        prefs.translate = {...(prefs.translate ?? {}), enabled: false};
        prefs.translate_blocked_languages = [...new Set([...(prefs.translate_blocked_languages ?? []), "ar"])];
        fs.writeFileSync(file, JSON.stringify(prefs));
    } catch (e) {
        log("prefs failed", e);
    }
}

async function extensionWorker(context) {
    const isOurs = (w) => w.url().startsWith(`chrome-extension://${EXTENSION_ID}/`);
    return context.serviceWorkers().find(isOurs)
        ?? await context.waitForEvent("serviceworker", {predicate: isOurs, timeout: 20_000});
}

async function openUiWindow(context, config) {
    const worker = await extensionWorker(context);
    await worker.evaluate(async ({url, minimized}) => {
        const win = await chrome.windows.create({url, type: "popup", width: 1240, height: 800, focused: !minimized});
        if (minimized) await chrome.windows.update(win.id, {state: "minimized"});
    }, {url: UI_URL, minimized: LAUNCHED_MINIMIZED && config.startMinimized});
}

async function main() {
    log(`start v${APP_VERSION} ${process.platform} minimized=${LAUNCHED_MINIMIZED}`);

    if (await otherInstanceFocused()) {
        log("another instance is running; focused it");
        return;
    }

    const port = await startServer();
    await fsp.writeFile(LOCK_FILE, JSON.stringify({pid: process.pid, port, token}));

    const {chromium} = await loadPlaywright();
    let executable = chromiumPath(chromium);
    if (!executable || !fs.existsSync(executable)) {
        try {
            await installChromium(port);
        } catch (e) {
            log("install failed", e);
            sendSetup({phase: "error", message: e.message});
            await new Promise((r) => setTimeout(r, 60_000));
            process.exit(1);
        }
        executable = chromiumPath(chromium);
    }

    const config = readConfig();
    disableTranslateBar();
    const args = [
        `--disable-extensions-except=${EXTENSION_DIR}`,
        `--load-extension=${EXTENSION_DIR}`,
        "--window-size=1240,800",
        "--no-default-browser-check",
        "--disable-features=Translate,TranslateUI",
    ];

    const context = await chromium.launchPersistentContext(PROFILE_DIR, {
        executablePath: process.env.FGC_CHROMIUM || undefined,
        headless: HEADLESS,
        chromiumSandbox: true,
        viewport: null,
        ignoreDefaultArgs: ["--enable-automation"],
        args,
    });
    log("browser started");

    let uiPage = null;
    let quitting = false;

    const quit = async () => {
        if (quitting) return;
        quitting = true;
        log("quit");
        await context.close().catch(() => {});
        await fsp.rm(LOCK_FILE, {force: true}).catch(() => {});
        process.exit(0);
    };

    const updater = createUpdater({
        root: ROOT, version: APP_VERSION, isWindows: IS_WINDOWS, installed: INSTALLED, log, quit,
        autoCheck: () => readConfig().autoUpdate !== false,
    });

    const nativeBridge = async (command, arg) => {
        switch (command) {
            case "info":
                return {
                    version: APP_VERSION, dataDir: DATA_DIR, platform: process.platform,
                    startWithWindows: await startWithWindows(), startMinimized: readConfig().startMinimized,
                    autoUpdate: readConfig().autoUpdate, installed: INSTALLED, packaged: PACKAGED,
                    extensionDir: EXTENSION_DIR,
                };
            case "setStartWithWindows":
                return setStartWithWindows(Boolean(arg));
            case "setStartMinimized":
                return writeConfig({startMinimized: Boolean(arg)}).startMinimized;
            case "createShortcut":
                return createDesktopShortcut();
            case "updateStatus":
                return {...updater.state};
            case "checkUpdate":
                return {...(await updater.check())};
            case "installUpdate":
                return {...(await updater.install())};
            case "setAutoUpdate":
                return writeConfig({autoUpdate: Boolean(arg)}).autoUpdate;
            case "openUserBrowser":
                return openUserBrowser();
            case "chromeCommand":
                chromeCommand = ["claim", "retryEpicClaim"].includes(arg) ? {name: arg, at: Date.now()} : null;
                return chromeCommand !== null;
            case "openDataFolder":
                openFolder(DATA_DIR);
                return true;
            case "uninstall":
                if (!IS_WINDOWS) return false;
                await setStartWithWindows(false);
                if ((await removeEverythingAfterExit()).code !== 0) return false;
                setTimeout(quit, 50);
                return true;
            case "quit":
                setTimeout(quit, 50);
                return true;
            default:
                throw new Error(`unknown command ${command}`);
        }
    };

    const attach = async (page) => {
        if (!page.url().startsWith(`chrome-extension://${EXTENSION_ID}/desktop.html`)) return;
        if (uiPage === page) return;
        uiPage = page;
        await page.exposeFunction("fgcNative", nativeBridge).catch((e) => log("expose failed", e));
        page.on("close", () => {
            log("ui closed");
            void quit();
        });
    };

    focusHandler = async () => {
        if (uiPage && !uiPage.isClosed()) await restore(uiPage);
    };

    context.on("page", (page) => {
        page.once("domcontentloaded", () => void attach(page));
        void attach(page);
    });
    context.on("close", () => {
        if (!quitting) {
            log("browser closed");
            void fsp.rm(LOCK_FILE, {force: true}).finally(() => process.exit(0));
        }
    });

    const blanks = context.pages();
    await openUiWindow(context, config).catch(async (e) => {
        log("ui window failed, using a tab", e);
        const page = await context.newPage();
        await page.goto(UI_URL);
    });
    const deadline = Date.now() + 8000;
    while (!uiPage && Date.now() < deadline) {
        for (const page of context.pages()) await attach(page);
        await new Promise((r) => setTimeout(r, 150));
    }
    for (const page of blanks) if (page !== uiPage) await page.close().catch(() => {});

    if (IS_WINDOWS && !INSTALLED && !config.shortcutOffered) {
        writeConfig({shortcutOffered: true});
        await createDesktopShortcut().catch((e) => log("shortcut failed", e));
    }
    if (uiPage) {
        await uiPage.evaluate(() => chrome.storage.local.set({isDesktopApp: true}))
            .then(() => startChromeLinkServer((snapshot) => uiPage.evaluate((chromeLink) => chrome.storage.local.set({chromeLink}), snapshot)))
            .catch((e) => log("chrome link not started", e));
    }
    updater.start();
    log("ready");
}

main().catch((e) => {
    log("fatal", e);
    process.exit(1);
});
