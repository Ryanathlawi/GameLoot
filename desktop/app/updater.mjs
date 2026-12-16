import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import {spawn} from "node:child_process";

const SETUP_ASSET = "GamesCollect-Setup.exe";
const MANIFEST_ASSET = "latest.json";
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
const FIRST_CHECK_AFTER_MS = 20_000;
const ALLOWED_HOSTS = new Set(["github.com", "api.github.com", "objects.githubusercontent.com", "release-assets.githubusercontent.com", "github-releases.githubusercontent.com"]);

export function compareVersions(a, b) {
    const pa = String(a).replace(/^v/, "").split(/[.-]/).map((n) => Number.parseInt(n, 10) || 0);
    const pb = String(b).replace(/^v/, "").split(/[.-]/).map((n) => Number.parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
        const d = (pa[i] ?? 0) - (pb[i] ?? 0);
        if (d !== 0) return Math.sign(d);
    }
    return 0;
}

function allowed(url) {
    try {
        const u = new URL(url);
        return u.protocol === "https:" && ALLOWED_HOSTS.has(u.hostname);
    } catch {
        return false;
    }
}

export function createUpdater({root, version, isWindows, installed, log, quit, autoCheck}) {
    let repo = null;
    try {
        repo = JSON.parse(fs.readFileSync(path.join(root, "app", "update.json"), "utf8")).repo || null;
    } catch {
        repo = null;
    }
    if (repo && !/^[\w.-]+\/[\w.-]+$/.test(repo)) repo = null;

    const state = {
        phase: repo ? "idle" : "unconfigured",
        current: version,
        latest: null,
        notes: "",
        releaseUrl: repo ? `https://github.com/${repo}/releases/latest` : null,
        percent: 0,
        error: "",
        canInstall: Boolean(isWindows && installed),
        checkedAt: null,
    };
    let release = null;
    let busy = false;

    async function check() {
        if (!repo || busy) return state;
        if (["downloading", "installing"].includes(state.phase)) return state;
        busy = true;
        state.phase = "checking";
        state.error = "";
        try {
            const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
                headers: {"Accept": "application/vnd.github+json", "User-Agent": "GamesCollect-updater"},
                signal: AbortSignal.timeout(15_000),
            });
            if (res.status === 404) {
                state.phase = "none";
                return state;
            }
            if (!res.ok) throw new Error(`GitHub ${res.status}`);
            const json = await res.json();
            const latest = String(json.tag_name || "").replace(/^v/, "");
            state.checkedAt = new Date().toISOString();
            if (!latest || compareVersions(latest, version) <= 0) {
                state.phase = "none";
                state.latest = latest || null;
                return state;
            }
            const asset = (name) => (json.assets || []).find((a) => a.name === name);
            release = {
                setup: asset(SETUP_ASSET)?.browser_download_url ?? null,
                manifest: asset(MANIFEST_ASSET)?.browser_download_url ?? null,
            };
            if (!release.setup || !release.manifest) {
                state.phase = "none";
                return state;
            }
            state.latest = latest;
            state.notes = String(json.body || "").slice(0, 3000);
            if (json.html_url && allowed(json.html_url)) state.releaseUrl = json.html_url;
            state.canInstall = Boolean(isWindows && installed && release.setup && release.manifest);
            state.phase = "available";
            log(`update available: ${version} -> ${latest}`);
        } catch (e) {
            state.phase = "error";
            state.error = "تعذّر التحقق من التحديثات. تأكد من الاتصال بالإنترنت.";
            log("update check failed", e);
        } finally {
            busy = false;
        }
        return state;
    }

    async function download(url, file) {
        if (!allowed(url)) throw new Error("رابط تنزيل غير موثوق");
        const res = await fetch(url, {headers: {"User-Agent": "GamesCollect-updater"}, redirect: "follow", signal: AbortSignal.timeout(10 * 60_000)});
        if (!res.ok || !res.body) throw new Error(`تنزيل فشل (${res.status})`);
        if (!allowed(res.url)) throw new Error("تحويل إلى رابط غير موثوق");
        const total = Number(res.headers.get("content-length")) || 0;
        const hash = crypto.createHash("sha256");
        const out = fs.createWriteStream(file);
        let received = 0;
        for await (const chunk of res.body) {
            hash.update(chunk);
            received += chunk.length;
            if (!out.write(chunk)) await new Promise((r) => out.once("drain", r));
            if (total) state.percent = Math.min(99, Math.round((received / total) * 100));
        }
        await new Promise((resolve, reject) => out.end((e) => (e ? reject(e) : resolve())));
        return hash.digest("hex");
    }

    async function install() {
        if (state.phase !== "available" || !state.canInstall || !release) return state;
        state.phase = "downloading";
        state.percent = 0;
        state.error = "";
        try {
            const manifestRes = await fetch(release.manifest, {headers: {"User-Agent": "GamesCollect-updater"}, redirect: "follow", signal: AbortSignal.timeout(30_000)});
            if (!manifestRes.ok || !allowed(manifestRes.url)) throw new Error("تعذّر قراءة بيانات الإصدار");
            const manifest = await manifestRes.json();
            const expected = String(manifest?.sha256?.[SETUP_ASSET] || "").toLowerCase();
            if (!/^[0-9a-f]{64}$/.test(expected)) throw new Error("بيانات الإصدار ناقصة");

            const file = path.join(os.tmpdir(), `GamesCollect-Setup-${state.latest}.exe`);
            const actual = await download(release.setup, file);
            if (actual !== expected) {
                await fsp.rm(file, {force: true});
                throw new Error("بصمة الملف لا تطابق؛ أُلغي التحديث حفاظًا على جهازك");
            }
            state.percent = 100;
            state.phase = "installing";
            log(`update ${state.latest}: verified, starting installer`);
            spawn(file, ["/S", "/UPDATE"], {cwd: os.tmpdir(), detached: true, stdio: "ignore", windowsHide: true}).unref();
            setTimeout(quit, 800);
        } catch (e) {
            state.phase = "error";
            state.error = e instanceof Error ? e.message : String(e);
            log("update install failed", e);
            setTimeout(() => {
                if (state.phase === "error") state.phase = "available";
            }, 8000);
        }
        return state;
    }

    function start() {
        if (!repo) return;
        setTimeout(() => {
            if (autoCheck()) void check();
        }, FIRST_CHECK_AFTER_MS);
        setInterval(() => {
            if (autoCheck()) void check();
        }, CHECK_EVERY_MS).unref?.();
    }

    return {state, check, install, start};
}
