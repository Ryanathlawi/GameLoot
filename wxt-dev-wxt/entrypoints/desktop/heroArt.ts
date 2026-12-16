import type {FreeGame} from "@/entrypoints/types/freeGame.ts";

const found = new Map<string, string | null>();

export function plainTitle(title: string): string {
    return title.toLowerCase()
        .replace(/\b(standard|deluxe|ultimate|gold|premium|complete|definitive|game of the year|goty)\b(\s+edition)?|\bedition\b/g, " ")
        .replace(/[^\p{L}\p{N}]+/gu, "");
}

async function steamAppId(game: FreeGame): Promise<string | null> {
    const own = /store\.steampowered\.com\/app\/(\d+)/.exec(game.link)?.[1];
    if (own) return own;
    const term = game.title.replace(/\b(standard|deluxe|ultimate|gold|premium|complete|definitive)\s+edition\b/gi, "").trim();
    const response = await fetch(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(term)}&l=english&cc=US`, {credentials: "omit"});
    const {items} = await response.json() as {items?: {id: number; name: string}[]};
    const match = items?.find((item) => plainTitle(item.name) === plainTitle(game.title));
    return match ? String(match.id) : null;
}

async function lookUp(game: FreeGame): Promise<string | null> {
    const id = await steamAppId(game);
    if (!id) return null;
    const image = new Image();
    image.src = `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/library_hero_2x.jpg`;
    await image.decode();
    return image.src;
}

export function heroArt(game: FreeGame, onFound: () => void): string | null {
    const key = plainTitle(game.title);
    if (key && !found.has(key)) {
        found.set(key, null);
        lookUp(game).then((src) => {
            if (!src) return;
            found.set(key, src);
            onFound();
        }).catch(() => {});
    }
    return found.get(key) ?? (game.img || null);
}
