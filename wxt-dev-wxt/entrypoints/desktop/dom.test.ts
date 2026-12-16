import {describe, expect, it, vi} from "vitest";
import {h, morphChildren} from "./dom.ts";

describe("morphChildren", () => {
    it("keeps the same elements and swaps in the new handlers", () => {
        const host = document.createElement("div");
        const first = vi.fn();
        const second = vi.fn();
        morphChildren(host, [h("button", {onclick: first}, "0")]);
        const button = host.querySelector("button")!;
        morphChildren(host, [h("button", {onclick: second, class: "on"}, "1")]);
        button.click();
        expect(host.querySelector("button")).toBe(button);
        expect(button.textContent).toBe("1");
        expect(button.className).toBe("on");
        expect(first).not.toHaveBeenCalled();
        expect(second).toHaveBeenCalledOnce();
    });

    it("follows keys when the order changes and drops what left", () => {
        const host = document.createElement("div");
        const items = (keys: string[]) => keys.map((key) => h("p", {key}, key));
        morphChildren(host, items(["a", "b", "c"]));
        const c = host.children[2];
        morphChildren(host, items(["c", "a", "d"]));
        expect(host.children[0]).toBe(c);
        expect([...host.children].map((el) => el.textContent)).toEqual(["c", "a", "d"]);
    });

    it("leaves loaded artwork alone and updates switches", () => {
        const host = document.createElement("div");
        const view = (checked: boolean) => [h("div", {key: "x", "data-keep": true}), h("input", {type: "checkbox", checked})];
        morphChildren(host, view(false));
        host.firstElementChild!.classList.add("ready");
        morphChildren(host, view(true));
        expect(host.firstElementChild!.className).toBe("ready");
        expect(host.querySelector("input")!.checked).toBe(true);
    });
});
