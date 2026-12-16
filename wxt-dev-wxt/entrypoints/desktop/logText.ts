export type LogKind = "ok" | "warn" | "bad" | "info";

export interface LogLine {
    text: string;
    kind: LogKind;
}

const OUTCOMES: Record<string, LogLine> = {
    OK: {text: "تمام", kind: "ok"},
    "signed out": {text: "يحتاج تسجيل دخولك", kind: "warn"},
    network: {text: "المتجر لم يستجب", kind: "bad"},
    changed: {text: "المتجر غيّر صفحته", kind: "bad"},
    captcha: {text: "يطلب كابتشا منك", kind: "warn"},
    action: {text: "يحتاج خطوة منك", kind: "warn"},
    unfinished: {text: "لم يكتمل الجمع", kind: "warn"},
};

const RANK: Record<LogKind, number> = {info: 0, ok: 1, warn: 2, bad: 3};

const LEADING_STORE = /^(Epic Games|Steam|GOG|IndieGala|Prime Gaming)\b/;

function gameName(page: string): string {
    const slug = page.split("/").filter((part) => part && !/^\d+$/.test(part)).pop() ?? page;
    return slug.replace(/-[0-9a-f]{6}$/, "").replace(/[-_]+/g, " ").trim();
}

function describeRun(outcomes: string, listOnly: boolean): LogLine {
    const title = listOnly ? "فحص المتاجر بدون جمع" : "فحص المتاجر";
    const [stores, tabs] = outcomes.split("; ");
    if (stores === "no store checked") return {text: `${title}، ولا متجر يعمل حاليًا`, kind: "info"};
    let kind: LogKind = "ok";
    const parts = stores.split(", ").map((part) => {
        const key = Object.keys(OUTCOMES).find((name) => part.endsWith(` ${name}`));
        if (!key) return part;
        if (RANK[OUTCOMES[key].kind] > RANK[kind]) kind = OUTCOMES[key].kind;
        return `${part.slice(0, -key.length - 1)} ${OUTCOMES[key].text}`;
    });
    const opened = tabs ? `، وفُتحت صفحات الألعاب للجمع (${parseInt(tabs, 10)})` : "";
    return {text: `${title}: ${parts.join("، ")}${opened}`, kind};
}

export function describeLog(raw: string): LogLine {
    const run = /^run \(([^)]*)\): (.+)$/.exec(raw);
    if (run) return describeRun(run[2], run[1].includes("list only"));
    if (raw === "browser started") return {text: "اشتغل البرنامج", kind: "info"};
    if (raw.startsWith("installed ")) return {text: "تم تثبيت البرنامج، وأول جمع يبدأ قريبًا", kind: "info"};
    if (raw.startsWith("updated from ")) return {text: "تحدّث البرنامج لإصدار جديد", kind: "ok"};
    if (raw.startsWith("error in ")) return {text: "خطأ داخلي، والبرنامج يكمل عمله", kind: "bad"};
    if (raw.startsWith("list only: ")) return {text: "ظهرت ألعاب ولم تُجمع لأنك اخترت العرض فقط", kind: "info"};

    const store = LEADING_STORE.exec(raw)?.[1];
    if (!store) return {text: "حدث تقني من محرك الجمع", kind: "info"};
    if (/signed out/.test(raw)) return {text: `${store}: سجّل دخولك عشان يقدر يجمع`, kind: "warn"};

    const claim = /^.+? claim (\S+): (.+)$/.exec(raw);
    if (claim) {
        const game = gameName(claim[1]);
        const result = claim[2];
        if (/^(OK|claimed)\b/.test(result)) return {text: `${store}: انضافت ${game} لمكتبتك`, kind: "ok"};
        if (result.startsWith("already in library")) return {text: `${store}: ${game} موجودة في مكتبتك من قبل`, kind: "ok"};
        if (result.startsWith("not available")) return {text: `${store}: ${game} غير متاحة في منطقتك`, kind: "info"};
        if (result.startsWith("answered Steam's age check")) return {text: `${store}: أجاب عن سؤال العمر في ${game}`, kind: "info"};
        const problem = Object.keys(OUTCOMES).find((name) => result.startsWith(name));
        if (problem) return {text: `${store}: ${game}، ${OUTCOMES[problem].text}`, kind: OUTCOMES[problem].kind};
        return {text: `${store}: ${game} لم تُجمع، وسيحاول مرة ثانية`, kind: "warn"};
    }
    if (/tried less than a day ago/.test(raw)) return {text: `${store}: ألعاب جرّبها اليوم وسيحاول فيها لاحقًا`, kind: "info"};
    if (/claiming .+ picked in the popup/.test(raw)) return {text: `${store}: بدأ جمع لعبة اخترتها بنفسك`, kind: "info"};
    if (/list-only mode was switched on/.test(raw)) return {text: `${store}: توقف الجمع لأنك شغّلت العرض فقط`, kind: "info"};
    if (/not claimed/.test(raw)) return {text: `${store}: لعبة لم تُجمع`, kind: "warn"};
    return {text: `${store}: حدث تقني من محرك الجمع`, kind: "info"};
}
