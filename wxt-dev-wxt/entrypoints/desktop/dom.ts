export type Child = Node | string | number | null | undefined | false | Child[];

type Props = {
    class?: string | false | null;
    text?: string;
    style?: string;
    [key: string]: unknown;
};

function append(parent: Node, child: Child): void {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) {
        for (const c of child) append(parent, c);
        return;
    }
    parent.appendChild(child instanceof Node ? child : document.createTextNode(String(child)));
}

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | null, ...children: Child[]): HTMLElementTagNameMap[K] {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(props ?? {})) {
        if (value === undefined || value === null || value === false) continue;
        if (key === "class") el.className = String(value);
        else if (key === "text") el.textContent = String(value);
        else if (key === "style") el.setAttribute("style", String(value));
        else if (key.startsWith("on") && typeof value === "function") {
            el.addEventListener(key.slice(2), value as EventListener);
        } else if (key in el && !key.includes("-") && typeof value !== "string") {
            (el as unknown as Record<string, unknown>)[key] = value;
        } else if (value === true) el.setAttribute(key, "");
        else el.setAttribute(key, String(value));
    }
    append(el, children);
    return el;
}

export function svg(markup: string, className = "icon"): SVGElement {
    const template = document.createElement("template");
    template.innerHTML = markup.trim();
    const el = template.content.firstElementChild as SVGElement;
    el.setAttribute("class", className);
    el.setAttribute("aria-hidden", "true");
    el.setAttribute("focusable", "false");
    return el;
}

export function clear(el: Element): void {
    while (el.firstChild) el.removeChild(el.firstChild);
}
