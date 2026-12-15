import {getStorageItem} from "@/entrypoints/hooks/useStorage.ts";

export const STEAM_AUTO_AGE_CHECK_KEY = "steamAutoAgeCheck";
export const STEAM_AUTO_AGE_CHECK_DEFAULT = false;

export async function isSteamAutoAgeCheckOn(): Promise<boolean> {
    return (await getStorageItem<boolean>(STEAM_AUTO_AGE_CHECK_KEY)) === true;
}
