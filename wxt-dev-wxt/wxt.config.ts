import { defineConfig } from 'wxt';
import { copyFile, rm } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
// Relative imports: the config loads outside Vite, so the `@/` alias isn't set up yet.
import { withOptionalHostAccess } from './entrypoints/utils/optionalAccess.ts';
import { RUNTIME_CONTENT_SCRIPT_MATCHES } from './entrypoints/utils/runtimeContentScripts.ts';

// WXT's manifest type predates Mozilla's data_collection_permissions, so the
// gecko settings are typed here rather than checked against it.
interface GeckoSettings {
  id: string;
  strict_min_version: string;
  // Only 'none' for now: a data category added here must also be true of the code.
  data_collection_permissions: { required: Array<'none'> };
}

const GECKO_SETTINGS: GeckoSettings = {
  id: 'free-game-claimer-ar@local',
  // declarativeNetRequestWithHostAccess (the Luna lookup's Origin rewrite)
  // needs Firefox 113.
  strict_min_version: '113.0',
  // Firefox 140+ shows this at install. "none": FGC needs no data collected
  // for its operation. Two things do leave the browser, and the AMO reviewer
  // notes name them: a Legacy Games email the user typed, which goes only into
  // Legacy Games' own redeem form, and the version and browser in the uninstall
  // page's address. On Firefox the problem report copies its diagnostics to
  // the clipboard instead of putting them in the form's address
  // (utils/problemReport.ts).
  data_collection_permissions: {
    required: ['none'],
  },
};

export default defineConfig({
  outDir: "dist",
  modules: ['@wxt-dev/module-react'],
  // GPL-3.0 requires the license text to travel with every copy. The repo-root
  // LICENSE is the only one in git: the hooks below copy it into the extension
  // output, and briefly into this folder so the sources zip stores it as
  // LICENSE (a '../LICENSE' entry would climb out of the archive).
  zip: {
    includeSources: ['LICENSE'],
  },
  alias: {
    '@': '.',
  },
  // Vite 7.2+ drops license comments when it minifies; keep them inline (as
  // earlier builds did) so the bundles still carry React's MIT notices.
  vite: () => ({
    esbuild: { legalComments: 'inline' },
  }),
  manifest: {
    default_locale: 'ar',
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    permissions: ['storage', "tabs", "scripting", "alarms", "declarativeNetRequestWithHostAccess"],
    // Only the hosts 2.6.1 shipped with: Chrome disables an extension on update
    // until the user approves any new install-time host. Every other host is
    // optional, requested from the popup (see entrypoints/utils/optionalAccess.ts).
    host_permissions: [
      'https://store.steampowered.com/*',
      "https://store-site-backend-static-ipv4.ak.epicgames.com/*"
    ],
    browser_specific_settings: {
      gecko: GECKO_SETTINGS,
      // Lists FGC for Firefox for Android on AMO. 120 is the first release with
      // general extension support there.
      gecko_android: { strict_min_version: '120.0' },
    },
  },
  hooks: {
    'build:publicAssets': (_wxt, files) => {
      const keep = files.filter((file) => {
        const dest = file.relativeDest.replace(/\\/g, '/');
        return !dest.startsWith('_locales/') || dest.startsWith('_locales/ar/');
      });
      files.splice(0, files.length, ...keep);
    },
    'zip:sources:start': async (wxt) => {
      await copyFile(join(wxt.config.root, '..', 'LICENSE'), join(wxt.config.root, 'LICENSE'));
    },
    'zip:sources:done': async (wxt) => {
      await rm(join(wxt.config.root, 'LICENSE'), { force: true });
    },
    'build:done': async (wxt) => {
      // In the sources zip (where reviewers rebuild) LICENSE sits in the root;
      // in the repo it is one level up.
      const ownLicense = join(wxt.config.root, 'LICENSE');
      const license = existsSync(ownLicense) ? ownLicense : join(wxt.config.root, '..', 'LICENSE');
      await copyFile(license, join(wxt.config.outDir, 'LICENSE'));
    },
    // WXT adds every runtime content script's matches to host_permissions;
    // those and the optional groups' origins move to the optional list. The
    // hook's contract is to edit the manifest it's handed, hence the assign.
    'build:manifestGenerated': (wxt, manifest) => {
      Object.assign(manifest, withOptionalHostAccess(manifest, wxt.config.manifestVersion, RUNTIME_CONTENT_SCRIPT_MATCHES));
      if (process.env.FGC_DESKTOP === '1') {
        const m = manifest as Record<string, string[] | undefined>;
        const optional = [...(m.optional_host_permissions ?? []), ...(m.optional_permissions ?? []).filter((p) => p.includes('://'))];
        m.host_permissions = [...new Set([...(m.host_permissions ?? []), ...optional])];
        delete m.optional_host_permissions;
        if (m.optional_permissions) m.optional_permissions = m.optional_permissions.filter((p) => !p.includes('://'));
      }
      const keyFile = join(wxt.config.root, '..', 'desktop', 'extension-key.json');
      if (wxt.config.manifestVersion === 3 && existsSync(keyFile)) {
        (manifest as Record<string, unknown>).key = JSON.parse(readFileSync(keyFile, 'utf-8')).key;
      }
    },
  },
});
