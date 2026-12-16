import {readFileSync} from "node:fs";
import {describe, expect, it} from "vitest";
import {Platforms} from "@/entrypoints/enums/platforms.ts";
import {buildChromeLink, CHROME_LINK_KEY, CHROME_LINK_ON_KEY, DESKTOP_EXTENSION_ID, linkedStores, readChromeLink} from "./chromeLink.ts";

const NOW = Date.UTC(2026, 11, 16);
const stored = {
    epicLoggedIn: true, steamLoggedIn: false, gogLoggedIn: true, counter: 4,
    epicGames: [{title: "A", platform: Platforms.Epic, link: "https://store.epicgames.com/en-US/p/a", img: "https://x/a.png"}],
    epicClaimed: ["p/a"], legacyGamesEmail: "someone@example.com",
    pendingRedemptions: [{code: "SECRET-CODE"}],
};

describe("chromeLink", () => {
    it("shares sign-in and results but no email or codes", () => {
        const link = buildChromeLink(stored, new Set(), NOW);
        expect(link.stores[Platforms.Epic]?.loggedIn).toBe(true);
        expect(link.stores[Platforms.Steam]?.loggedIn).toBe(false);
        expect(link.stores[Platforms.GOG]).toBeUndefined();
        expect(link.games[0].claimed).toBe(true);
        expect(link.codes).toBe(1);
        expect(JSON.stringify(link)).not.toMatch(/SECRET-CODE|someone@/);
    });

    it("links only signed-in stores, while on and recent", () => {
        const app = {[CHROME_LINK_KEY]: buildChromeLink(stored, new Set(), NOW)};
        expect(linkedStores(app, NOW)).toEqual([Platforms.Epic]);
        expect(linkedStores({...app, [CHROME_LINK_ON_KEY]: false}, NOW)).toEqual([]);
        expect(linkedStores(app, NOW + 4 * 86_400_000)).toEqual([]);
        expect(linkedStores({}, NOW)).toEqual([]);
    });

    it("drops unsafe links", () => {
        const link = {...buildChromeLink(stored, new Set(), NOW), games: [{title: "B", link: "javascript:alert(1)"}]};
        expect(readChromeLink({[CHROME_LINK_KEY]: link})?.games).toEqual([]);
    });

    it("knows the packaged extension's id", () => {
        expect(JSON.parse(readFileSync("../desktop/extension-key.json", "utf8")).id).toBe(DESKTOP_EXTENSION_ID);
    });
});
