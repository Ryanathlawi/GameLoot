export type Child = Node | string | number | null | undefined | false | Child[];

type Props = {
    class?: string | false | null;
    text?: string;
    style?: string;
    [key: string]: unknown;
};

type Handlers = Record<string, EventListener | undefined>;

const handlers = new WeakMap<Element, Handlers>();

function listen(el: Element, type: string, fn: EventListener): void {
    const own = handlers.get(el) ?? {};
    if (!(type in own)) el.addEventListener(type, (event) => handlers.get(el)?.[type]?.(event));
    own[type] = fn;
    handlers.set(el, own);
}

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
            listen(el, key.slice(2), value as EventListener);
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

function keyOf(node: Node): string | null {
    return node instanceof Element ? node.getAttribute("key") : null;
}

function same(a: Node, b: Node): boolean {
    return a.nodeName === b.nodeName && keyOf(a) === keyOf(b);
}

function morph(current: Element, next: Element): void {
    if (current.hasAttribute("data-keep")) return;
    for (const {name} of [...current.attributes]) if (!next.hasAttribute(name)) current.removeAttribute(name);
    for (const {name, value} of [...next.attributes]) if (current.getAttribute(name) !== value) current.setAttribute(name, value);

    const fresh = handlers.get(next) ?? {};
    for (const type of Object.keys(handlers.get(current) ?? {})) if (!fresh[type]) handlers.get(current)![type] = undefined;
    for (const [type, fn] of Object.entries(fresh)) if (fn) listen(current, type, fn);

    morphChildren(current, [...next.childNodes]);

    if (current instanceof HTMLInputElement && next instanceof HTMLInputElement) {
        if (current.checked !== next.checked) current.checked = next.checked;
        if (document.activeElement !== current && current.value !== next.value) current.value = next.value;
    } else if (current instanceof HTMLSelectElement && next instanceof HTMLSelectElement && current.value !== next.value) {
        current.value = next.value;
    }
}

export function morphChildren(parent: Element, next: Node[]): void {
    let cursor = parent.firstChild;
    for (const node of next) {
        let match: ChildNode | null = cursor;
        while (match && !same(match, node)) match = match.nextSibling;
        if (!match) {
            parent.insertBefore(node, cursor);
            continue;
        }
        if (match === cursor) cursor = cursor.nextSibling;
        else parent.insertBefore(match, cursor);
        if (match instanceof Element) morph(match, node as Element);
        else if (match.nodeValue !== node.nodeValue) match.nodeValue = node.nodeValue;
    }
    while (cursor) {
        const after: ChildNode | null = cursor.nextSibling;
        cursor.remove();
        cursor = after;
    }
}
