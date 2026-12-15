import {getStorageItem, setStorageItem} from "@/entrypoints/hooks/useStorage.ts";

export const REDEEM_HANDOFF_KEY = "redeemHandoffs";
export const REDEEM_HANDOFF_TTL_MS = 10 * 60 * 1000;

type Handoffs = Record<string, number>;

function fresh(handoffs: unknown, now: number): Handoffs {
    if (!handoffs || typeof handoffs !== "object") return {};
    return Object.fromEntries(
        Object.entries(handoffs as Record<string, unknown>)
            .filter(([, at]) => typeof at === "number" && now - at >= 0 && now - at < REDEEM_HANDOFF_TTL_MS),
    ) as Handoffs;
}

export async function armRedeemCode(code: string, now = Date.now()): Promise<void> {
    if (!code) return;
    const current = fresh(await getStorageItem<Handoffs>(REDEEM_HANDOFF_KEY), now);
    await setStorageItem(REDEEM_HANDOFF_KEY, {...current, [code]: now});
}

export async function consumeArmedRedeemCode(code: string, now = Date.now()): Promise<boolean> {
    if (!code) return false;
    const current = fresh(await getStorageItem<Handoffs>(REDEEM_HANDOFF_KEY), now);
    const armed = code in current;
    const {[code]: _used, ...rest} = current;
    await setStorageItem(REDEEM_HANDOFF_KEY, rest);
    return armed;
}
