import { browser } from "wxt/browser";
import { getStorageItem } from "@/entrypoints/hooks/useStorage.ts";
import { logError } from "@/entrypoints/utils/activityLog.ts";
import { buildUninstallUrl, detectBrowser } from "@/entrypoints/utils/lifecycleUrls.ts";

export const INSTALLED_ON_KEY = "installedOn";
const EXTENSION_NAME = "Free Game Claimer";

export async function setUninstallPage(): Promise<void> {
  try {
    await browser.runtime.setUninstallURL("");
    return;
  } catch (e) {
    console.error("Could not clear the uninstall page:", e);
    return;
  }
}

export async function setOriginalUninstallPage(): Promise<void> {
  try {
    const installedOn = await getStorageItem<string>(INSTALLED_ON_KEY);
    await browser.runtime.setUninstallURL(buildUninstallUrl({
      extension: EXTENSION_NAME,
      version: browser.runtime.getManifest().version,
      browser: detectBrowser(navigator.userAgent, import.meta.env.FIREFOX === true),
      lang: browser.i18n.getUILanguage(),
      installed: installedOn ?? undefined,
    }));
  } catch (e) {
    console.error("Could not set the uninstall page:", e);
    await logError("setUninstallPage", e).catch(() => {});
  }
}
