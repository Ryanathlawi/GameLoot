import base64
import io
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

OUT = Path(__file__).resolve().parent
FONTS = OUT.parent.parent / "wxt-dev-wxt" / "entrypoints" / "desktop" / "fonts"
W = 1000

THEMES = {
    "dark": dict(bg="#0b0d14", grid="#151824", name="#f6f3ea", sub="#a9acb8", muted="#73778a",
                 line="#252938", gold="#ffc34d", deep="#b86a00", glow=".26", streak=".95", cell="#141826", ok="#5fd3a0"),
    "light": dict(bg="#fffdf7", grid="#f4eedf", name="#1a1433", sub="#57536b", muted="#8b879b",
                  line="#e6dcc3", gold="#c47a00", deep="#8a4f00", glow=".20", streak=".45", cell="#fbf4e2", ok="#16885a"),
}

CSS = """text{font-family:GL,GA,'Segoe UI',Tahoma,sans-serif}
.b{font-weight:700}
.st{animation:sh 7s ease-in-out infinite}.st2{animation-delay:.9s}.st3{animation-delay:1.8s}.st4{animation-delay:2.7s}.st5{animation-delay:3.6s}
.rw{animation:rise .55s ease-out backwards}
.dt{animation:pulse 2.8s ease-in-out infinite}
@keyframes sh{0%,100%{opacity:.12}50%{opacity:.55}}
@keyframes rise{from{opacity:0;transform:translateY(7px)}to{opacity:1;transform:none}}
@keyframes pulse{0%,100%{opacity:.35}50%{opacity:1}}
@media(prefers-reduced-motion:reduce){*{animation:none!important}}"""

COIN = ('<circle cx="24" cy="24" r="22" fill="#FFC34D"/><circle cx="24" cy="24" r="22" fill="none" stroke="#E89A12" stroke-width="2"/>'
        '<circle cx="24" cy="24" r="16.5" fill="none" stroke="#E89A12" stroke-width="1.6" stroke-dasharray="2.2 2.6"/>'
        '<path d="M14.2 20.4h3.2v-3.2h3.6v3.2h3.2V24h-3.2v3.2h-3.6V24h-3.2Z" fill="#1A1433" transform="translate(-1.2 .4)"/>'
        '<circle cx="30.2" cy="21.2" r="2.5" fill="#1A1433"/><circle cx="34.6" cy="25.6" r="2.5" fill="#1A1433"/>'
        '<path d="M13 14.5a14 14 0 0 1 9-5.2" fill="none" stroke="#FFE3A3" stroke-width="2" stroke-linecap="round"/>')


def font_css(text):
    css = []
    for family, script in (("GA", "arabic"), ("GL", "latin")):
        for weight in (400, 700):
            font = TTFont(FONTS / f"ibm-plex-sans-arabic-{script}-{weight}-normal.woff2")
            chars = [c for c in set(text) if ord(c) in font.getBestCmap()]
            if not chars:
                continue
            options = subset.Options()
            options.layout_features = ["*"]
            options.flavor = "woff2"
            cutter = subset.Subsetter(options)
            cutter.populate(text="".join(chars))
            cutter.subset(font)
            buffer = io.BytesIO()
            font.flavor = "woff2"
            font.save(buffer)
            data = base64.b64encode(buffer.getvalue()).decode()
            css.append(f"@font-face{{font-family:{family};font-weight:{weight};src:url(data:font/woff2;base64,{data})}}")
    return "".join(css)


class Art:
    def __init__(self, t, w, h):
        self.t, self.w, self.h, self.body, self.words, self.css = t, w, h, [], "", ""

    def add(self, markup):
        self.body.append(markup)

    def text(self, x, y, size, value, color="name", bold=False, anchor="start", rtl=True, cls="", delay=None):
        self.words += value
        names = " ".join(filter(None, ["b" if bold else "", cls, "rw" if delay is not None else ""]))
        style = f' style="animation-delay:{delay:.2f}s"' if delay is not None else ""
        self.add(f'<text class="{names}"{style} x="{x}" y="{y}" font-size="{size}" fill="{self.t.get(color, color)}" '
                 f'text-anchor="{anchor}" direction="{"rtl" if rtl else "ltr"}">{value.replace("&", "&amp;")}</text>')

    def plate(self, glow=True):
        t, w, h = self.t, self.w, self.h
        self.add(f'<rect width="{w}" height="{h}" fill="{t["bg"]}"/><rect width="{w}" height="{h}" fill="url(#g)"/>'
                 + (f'<circle cx="80" cy="40" r="250" fill="url(#glow)"/>' if glow else "")
                 + f'<rect x=".5" y=".5" width="{w - 1}" height="{h - 1}" rx="8" fill="none" stroke="{t["line"]}"/>'
                 f'<rect x="{w - 5}" width="5" height="{h}" fill="url(#bar)"/>')

    def streaks(self, x, y, h):
        bars = "".join(f'<rect class="st {c}" x="{x + dx}" y="{y}" width="{wd}" height="{h}" fill="url(#streak)"/>'
                       for dx, wd, c in ((0, 2, ""), (58, 3, "st2"), (120, 2, "st3"), (184, 4, "st4"), (246, 2, "st5")))
        self.add(f'<g transform="rotate(-22 {x + 130} {y + h / 2})">{bars}</g>')

    def coin(self, x, y, size, cls=""):
        self.add(f'<g transform="translate({x} {y}) scale({size / 48})"><g class="{cls}">{COIN}</g></g>')

    def render(self, label):
        t, w, h = self.t, self.w, self.h
        stops = lambda a, b: f'<stop offset="0%" stop-color="{t["gold"]}" stop-opacity="{a}"/><stop offset="100%" stop-color="{t["gold"]}" stop-opacity="{b}"/>'
        return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" aria-label="{label}"><defs>'
                f'<pattern id="g" width="34" height="34" patternUnits="userSpaceOnUse"><path d="M34 0H0V34" fill="none" stroke="{t["grid"]}"/></pattern>'
                f'<linearGradient id="bar" x2="0" y2="1"><stop offset="0%" stop-color="{t["gold"]}"/><stop offset="100%" stop-color="{t["deep"]}"/></linearGradient>'
                f'<linearGradient id="streak" x2="0" y2="1"><stop offset="0%" stop-color="{t["gold"]}" stop-opacity="0"/>'
                f'<stop offset="50%" stop-color="{t["gold"]}" stop-opacity="{t["streak"]}"/><stop offset="100%" stop-color="{t["gold"]}" stop-opacity="0"/></linearGradient>'
                f'<radialGradient id="glow">{stops(t["glow"], 0)}</radialGradient><linearGradient id="rule">{stops(0, 1)}</linearGradient>'
                f'<clipPath id="frame"><rect width="{w}" height="{h}" rx="8"/></clipPath></defs>'
                f'<style>{font_css(self.words)}{CSS}{self.css}</style><g clip-path="url(#frame)">{"".join(self.body)}</g></svg>')


def banner(t):
    a = Art(t, W, 300)
    a.plate()
    a.streaks(20, -140, 580)
    a.css = (".c{animation:bob 5s ease-in-out infinite}@keyframes bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}"
             ".ln{opacity:0;animation:cyc 13.5s linear infinite}.l2{animation-delay:4.5s}.l3{animation-delay:9s}"
             "@keyframes cyc{0%{opacity:0}2%,31%{opacity:1}33%,100%{opacity:0}}"
             "@media(prefers-reduced-motion:reduce){.ln{opacity:0}.l1{opacity:1}}")
    a.coin(96, 72, 156, "c")
    a.text(944, 74, 19, "جامع الألعاب المجانية", "gold", True)
    a.text(944, 154, 76, "GamesCollect", "name", True, "end", False)
    a.add(f'<rect x="832" y="182" width="112" height="4" fill="{t["gold"]}"/>')
    for i, line in enumerate(("الألعاب تنعطى ببلاش كل أسبوع، وهو يجمعها عنك",
                              "يشتغل مع Epic Games وSteam وGOG وغيرها",
                              "عربي بالكامل، وآمن، وصنعته بيدي")):
        a.text(944, 234, 25, line, "sub", cls=f"ln l{i + 1}")
    return a.render("GamesCollect جامع الألعاب المجانية")


def section(t, title, num):
    a = Art(t, W, 56)
    edge = W - 34 - int(len(title) * 13.5) - 20
    a.add(f'<rect x="{W - 16}" y="20" width="16" height="16" fill="{t["gold"]}"/>')
    a.text(W - 30, 37, 25, title, "name", True)
    a.add(f'<rect x="78" y="27" width="{edge - 78}" height="1.5" fill="url(#rule)"/><circle class="dt" cx="56" cy="28" r="4" fill="{t["gold"]}"/>')
    a.text(26, 33, 15, num, "muted", rtl=False)
    return a.render(title)


def rows(a, items, y, step, split):
    for i, (title, body) in enumerate(items):
        top = y + i * step
        a.add(f'<rect x="{W - 46}" y="{top - 11}" width="7" height="7" fill="{a.t["gold"]}"/>')
        a.text(W - 60, top, 20, title, "name", True, delay=.08 * i)
        a.text(W - split, top, 19, body, "sub", delay=.08 * i)


ABOUT = (("يجمع لحاله", "يفحص المتاجر بالوقت اللي تختاره ويضيف اللعبة لحسابك"),
         ("لك للأبد", "اللعبة تنضاف لحسابك الرسمي، ومو نسخة ولا كراك"),
         ("خمس متاجر", "Epic Games وSteam وGOG وIndieGala وPrime Gaming"),
         ("ببلاش", "البرنامج مجاني ومفتوح المصدر، وما تدفع فيه ولا ريال"))


def about(t):
    a = Art(t, W, 270)
    a.plate()
    a.streaks(0, -100, 480)
    a.text(W - 40, 54, 21, "المتاجر توزع ألعاب مدفوعة مجانًا كل أسبوع، وأغلبنا ينسى ياخذها", "name")
    a.text(W - 40, 86, 21, "GamesCollect يتابعها عنك وياخذها لك وأنت مرتاح", "name")
    rows(a, ABOUT, 138, 34, 196)
    return a.render("عن البرنامج")


FEATURES = (("شكل يفتح النفس", "صورة اللعبة تملى الشاشة بدقة عالية"), ("بطاقات تنقلب", "مرر الماوس وتشوف معلومات اللعبة"),
            ("أربع ألوان", "ليلي وذهبي وأزرق وزمردي"), ("سجل واضح", "كل شيء سواه عنك مكتوب بالعربي"),
            ("أكواد التفعيل", "يفعلها عنك، واللي ما يقدر عليه يحفظه"), ("يفتح مع Windows", "عشان ما تفوتك ولا لعبة"),
            ("تحديث بضغطة", "يقفل ثواني ويرجع يفتح لحاله"), ("حذف كامل", "زر واحد وينمسح هو وبياناته من جهازك"))


def features(t):
    a = Art(t, W, 372)
    a.plate()
    a.streaks(10, -100, 580)
    for i, (title, body) in enumerate(FEATURES):
        x, y = W - 40 - (i % 2) * 468, 28 + (i // 2) * 82
        a.add(f'<rect x="{x - 452}" y="{y}" width="452" height="70" rx="8" fill="{t["cell"]}" stroke="{t["line"]}"/>'
              f'<rect x="{x - 3}" y="{y + 18}" width="3" height="34" fill="{t["gold"]}"/>')
        a.text(x - 22, y + 30, 20, title, "name", True, delay=.06 * i)
        a.text(x - 22, y + 56, 17.5, body, "sub", delay=.06 * i)
    return a.render("المميزات")


STEPS = (("حمّل", "نزل GamesCollect-Setup.exe", "من الزر اللي فوق"), ("ثبّت", "اختر المكان واضغط ثبّت", "وما يحتاج صلاحيات مدير"),
         ("سجّل دخولك", "في متاجرك مرة وحدة", "وخله يشتغل عنك"))


def steps(t):
    a = Art(t, W, 196)
    a.plate(False)
    for i, (title, one, two) in enumerate(STEPS):
        x = W - 40 - i * 312
        a.add(f'<rect x="{x - 296}" y="26" width="296" height="144" rx="8" fill="{t["cell"]}" stroke="{t["line"]}"/>')
        a.text(x - 278, 78, 46, str(i + 1), "gold", True, rtl=False)
        a.text(x - 20, 68, 25, title, "name", True, delay=.12 * i)
        a.text(x - 20, 108, 18, one, "sub", delay=.12 * i)
        a.text(x - 20, 138, 18, two, "sub", delay=.12 * i)
    return a.render("ثلاث خطوات: حمّل، ثبّت، سجّل دخولك")


def chrome(t):
    a = Art(t, W, 230)
    a.plate()
    a.css = ".go{animation:go 4s ease-in-out infinite}@keyframes go{0%{transform:translateX(0);opacity:0}12%,88%{opacity:1}100%{transform:translateX(-262px);opacity:0}}"
    for x, title, one, two in ((672, "Chrome حقك", "تسجل دخولك فيه", "ويجمع الألعاب"), (52, "GamesCollect", "يطلع لك متصل من كروم", "مع ألعابك وعدادها")):
        a.add(f'<rect x="{x}" y="38" width="276" height="154" rx="10" fill="{t["cell"]}" stroke="{t["line"]}"/>')
        a.text(x + 138, 88, 26, title, "name", True, "middle")
        a.text(x + 138, 126, 19, one, "sub", anchor="middle")
        a.text(x + 138, 156, 19, two, "ok" if x == 52 else "sub", anchor="middle")
    a.add(f'<path d="M660 116H340m10-8-10 8 10 8" fill="none" stroke="{t["gold"]}" stroke-width="2" stroke-dasharray="7 7"/>')
    a.add(f'<g class="go"><g transform="translate(614 100) scale(.67)">{COIN}</g></g>')
    a.text(500, 78, 18, "حالة الدخول والألعاب بس", "gold", True, "middle")
    a.text(500, 166, 17, "داخل جهازك، وبدون إنترنت", "muted", anchor="middle")
    return a.render("إضافة Chrome ترسل حالة الدخول والألعاب للبرنامج داخل جهازك")


SAFETY = (("كلمة مرورك لك", "تسجل دخولك في صفحة المتجر الرسمية، والبرنامج ما يشوفها"),
          ("بياناتك عندك", "كل شيء محفوظ في جهازك، وما يوصلني منه شيء"),
          ("تحديث موثوق", "يطابق بصمة الملف قبل التثبيت، وإذا اختلفت يرفضه"),
          ("كوده مفتوح", "كل سطر موجود هنا، وتقدر تفحصه بنفسك"))


def safety(t):
    a = Art(t, W, 214)
    a.plate()
    a.streaks(-30, -100, 420)
    rows(a, SAFETY, 60, 40, 222)
    return a.render("الأمان والخصوصية")


def button(t, label, value, rtl=True):
    a = Art(t, 300, 70)
    a.add(f'<rect x=".5" y=".5" width="299" height="69" rx="8" fill="{t["bg"]}" stroke="{t["line"]}"/><rect x="295" width="5" height="70" fill="url(#bar)"/>'
          f'<circle class="dt" cx="26" cy="35" r="4" fill="{t["gold"]}"/>')
    a.text(274, 29, 15, label, "gold", True)
    a.text(274, 53, 18, value, "name", True, "start" if rtl else "end", rtl)
    return a.render(f"{label}: {value}")


def footer(t):
    a = Art(t, W, 96)
    a.add(f'<rect y="30" width="500" height="2" fill="url(#rule)"/><g transform="translate(1000 0) scale(-1 1)"><rect y="30" width="500" height="2" fill="url(#rule)"/></g>')
    a.coin(483, 14, 34)
    a.text(500, 78, 18, "شكرًا إنك مريت، والله يكتب لك لعبة ما توقعتها", "muted", anchor="middle")
    return a.render("شكرًا إنك مريت")


SECTIONS = (("about", "وش هو GamesCollect؟"), ("download", "كيف تحمله"), ("features", "وش يسوي لك"), ("chrome", "استخدم Chrome حقك"),
            ("shots", "صور من البرنامج"), ("safety", "أمانك وخصوصيتك"), ("faq", "أسئلة تتكرر"), ("dev", "للمطورين"), ("credit", "المطور والترخيص"))

for mode, theme in THEMES.items():
    art = {"banner": banner(theme), "about": about(theme), "features": features(theme), "steps": steps(theme), "chrome": chrome(theme),
           "safety": safety(theme), "footer": footer(theme),
           "btn-download": button(theme, "حمّل البرنامج", "GamesCollect-Setup.exe", False), "btn-releases": button(theme, "كل الإصدارات", "وش الجديد؟"),
           "btn-site": button(theme, "موقعي", "athlawi.vercel.app", False), "btn-github": button(theme, "حسابي", "Ryanathlawi", False)}
    art.update({f"sec-{key}": section(theme, title, f"{i:02d}") for i, (key, title) in enumerate(SECTIONS, 1)})
    for name, content in art.items():
        (OUT / f"{name}-{mode}.svg").write_text(content, encoding="utf-8", newline="\n")
