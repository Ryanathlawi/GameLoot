import {describe, expect, it} from "vitest";
import {describeLog} from "./logText.ts";

describe("describeLog", () => {
    it("reads a run and keeps its worst outcome", () => {
        expect(describeLog("run (scheduled): Epic Games OK, Steam signed out, GOG network; 2 claim tabs")).toEqual({
            text: "فحص المتاجر: Epic Games تمام، Steam يحتاج تسجيل دخولك، GOG المتجر لم يستجب، وفُتحت صفحات الألعاب للجمع (2)",
            kind: "bad",
        });
    });

    it("names the game a claim was for", () => {
        expect(describeLog("Epic Games claim store.epicgames.com/en-US/p/skull-and-bones-1a2b3c: OK")).toEqual({
            text: "Epic Games: انضافت skull and bones لمكتبتك", kind: "ok",
        });
        expect(describeLog("Steam claim store.steampowered.com/app/440/Team_Fortress_2/: captcha (note)").kind).toBe("warn");
    });

    it("never shows the raw English", () => {
        expect(describeLog("something new happened").text).not.toMatch(/[a-z]/);
        expect(describeLog("Steam: 2 games tried less than a day ago wait for their retry").text).toMatch(/^Steam: ألعاب/);
    });
});
