"""Build from MLIT passenger tables. Run from repository root."""

import concurrent.futures, json, re, sys, unicodedata, urllib.request
from pathlib import Path
from urllib.parse import urljoin

BASE = "https://www.mlit.go.jp/jidosha/"
CACHE = Path(sys.argv[1])
CACHE.mkdir(exist_ok=True)


def get(url):
    path = CACHE / url.split("/")[-1]
    if not path.exists():
        with urllib.request.urlopen(url, timeout=45) as response:
            data = response.read()
        path.write_bytes(data)
    return path


def discover(n):
    url = BASE + n
    html = get(url).read_text(errors="replace")
    html = html.replace("</A>", "</a>").replace("</a>", "\n")
    text = re.sub("<(?!a )[^>]+>", "", html)
    title = unicodedata.normalize("NFKC", text)
    era, year = re.search(r"自動車燃費一覧\((令和|平成)(元|\d+)年", title).groups()
    year = (2018 if era == "令和" else 1988) + int(year.replace("元", "1"))
    fuel = None
    for m in re.finditer(
        r'(ガソリン|ディーゼル|ＬＰガス|電気自動車|プラグイン)[^<\n]{0,5}乗用車|小型バス|貨物車|href="([^"]+\.(?:xlsx?|pdf))"([^<\n]*)',
        text,
    ):
        if not m[2]:
            fuel = m[1]
        elif (
            fuel
            and (year <= 2012 or not m[2].endswith(".pdf"))
            and ("普通" in m[3] or "軽自動車" in m[3] or "輸入" in m[3])
            and "貨物" not in m[3]
        ):
            link = urljoin(url, m[2])
            if link.startswith("https://www.mlit.go.jp/"):
                yield year, fuel, "軽" in m[3], "輸入" in m[3], link


def download(row):
    try:
        get(row[-1])
    except Exception as e:
        print(row[-1], e, flush=True)


import xlrd, openpyxl
from collections import defaultdict, Counter


def norm(x):
    if isinstance(x, float) and x.is_integer():
        x = int(x)
    return " ".join(unicodedata.normalize("NFKC", str(x or "")).split())


def sheets(path):
    if path.suffix == ".xls":
        book = xlrd.open_workbook(str(path), formatting_info=True)
        for w in book.sheets():
            yield w.name, [w.row_values(i) for i in range(w.nrows)], w.merged_cells
    else:
        book = openpyxl.load_workbook(path, data_only=True)
        for w in book:
            yield w.title, list(map(list, w.values)), [
                (r.min_row - 1, r.max_row, r.min_col - 1, r.max_col)
                for r in w.merged_cells.ranges
            ]


def historical_pdf(path, stats):
    # 2009–12. Require the model, code, seat count and drive on the same baseline.
    import pymupdf as pdf

    brands = {
        "トヨタ",
        "レクサス",
        "日産",
        "ニッサン",
        "スバル",
        "ホンダ",
        "マツダ",
        "スズキ",
        "ダイハツ",
        "三菱",
        "BMW",
        "アウディ",
        "ボルボ",
    }
    with pdf.open(path) as doc:
        for page in doc:
            words = set()
            for x in page.get_text("words"):
                rect = pdf.Rect(x[:4]) * page.rotation_matrix
                words.add(
                    (
                        round((rect.x0 + rect.x1) / 2),
                        round((rect.y0 + rect.y1) / 2),
                        norm(x[4]),
                    )
                )

            def axis(title):
                values = [x for x, y, w in words if w == title]
                return min(values) if values else None

            seat, drive, code = map(axis, ("乗車定員", "駆動", "型式"))
            if not (seat and drive and code and code < seat < drive):
                stats["schema"] += 1
                continue
            labels = [(y, x, w) for x, y, w in words if x < code * 0.55 and w in brands]
            for x, y, modelcode in sorted(words):
                if abs(x - code) > 20 or not re.fullmatch(
                    "[A-Z]{3}-[A-Z0-9]+", modelcode
                ):
                    continue
                makers = [a for a in labels if a[0] <= y + 2]
                if not makers:
                    stats["identity"] += 1
                    continue
                _, left, maker = max(makers)
                line = [(xx, t) for xx, yy, t in words if abs(yy - y) <= 2]
                names = [
                    t
                    for xx, t in line
                    if left + 10 < xx < x - 15 and t not in ("*", "※")
                ]
                seats = [
                    int(t)
                    for xx, t in line
                    if abs(xx - seat) < 6 and re.fullmatch("[1-9]", t)
                ]
                drives = [
                    t for xx, t in line if abs(xx - drive) < 6 and t in ("A", "F", "R")
                ]
                if len(names) == len(seats) == len(drives) == 1:
                    yield maker, names[0], modelcode, seats[0], drives[
                        0
                    ], "", "PDFページ", page.number + 1, False
                else:
                    stats["uncertain"] += 1


def parse(path, stats):
    if path.suffix == ".pdf":
        yield from historical_pdf(path, stats)
        return
    for sheet, rows, merges in sheets(path):
        if not rows or len(rows[0]) < 6:
            stats["schema"] += 1
            continue
        headers = [
            norm("".join(norm(x) for x in col)).replace(" ", "")
            for col in zip(*rows[:8])
        ]
        seat = next((i for i, x in enumerate(headers) if "乗車定員" in x), None)
        drive = next((i for i, x in enumerate(headers) if "駆動" in x), None)
        offset = 1 if "型式" not in headers[3] and "型式" in headers[4] else 0
        if not (
            seat
            and drive
            and "車名" in headers[0]
            and "通称" in "".join(headers[1:3])
            and "型式" in headers[3 + offset]
        ):
            stats["schema"] += 1
            continue
        # Propagate only explicit merged ranges, never forward-fill across vehicles.
        for top, end, col, right in merges:
            if col == right - 1 and col in (0, 1, 2, 3, 4, 5, seat, drive):
                for j in range(top + 1, end):
                    rows[j][col] = rows[top][col]
        maker = model = ""
        for i, row in enumerate(rows[7:], 8):
            # MLIT prints group labels once per contiguous block.
            seats = norm(row[seat])
            d = norm(row[drive])
            row = row[offset:]
            if i == 8 and not re.search("[A-Z0-9]-", norm(row[3])):
                continue
            if not any(row):
                maker = model = ""
            if norm(row[0]) and norm(row[0]) != maker:
                maker, model = norm(row[0]), ""
            label = norm(row[2]) or norm(row[1])
            if label and label != "*":
                model = label
            code = norm(row[3]).replace(" ", "")
            if not code:
                continue
            if (
                not re.fullmatch("[A-Z0-9]{2,4}-[A-Z0-9]+", code)
                or not maker
                or not model
                or model == "*"
            ):
                stats["identity"] += 1
                continue
            if not re.fullmatch("[1-9]|10", seats) or d not in ("A", "R", "F"):
                stats["uncertain"] += 1
                continue
            variant = norm(row[4]) if "類別" in headers[4 + offset] else ""
            motor = norm(row[5 if "類別" in headers[4 + offset] else 4])
            hybrid = "電動機" in motor and "内燃機関" in motor
            yield maker, model, code, int(seats), d, variant, sheet, i, hybrid


def variants(text):
    # Compare overlapping type-designation subranges, including comma-separated groups.
    for a, b in re.findall(r"(?<!\d)(\d{4})(?:\s*[~〜-]\s*(\d{4}))?(?!\d)", text):
        if b and 0 <= int(b) - int(a) < 1000:
            yield from range(int(a), int(b) + 1)
        else:
            yield int(a)


def build(files):
    specs = defaultdict(list)
    sources = []
    conflicts = defaultdict(set)
    for idx, (year, fuel, kei, imported, url) in enumerate(files):
        stats = Counter()
        seen = set()
        for maker, model, code, seats, d, v, sheet, i, hybrid in parse(get(url), stats):
            brand = {"ベンツ": "メルセデス・ベンツ", "ニッサン": "日産"}.get(
                maker, maker
            )
            if (
                not model
                or brand in ("メルセデス・", "ニッサンMT")
                or model.startswith("(")
            ):
                stats["fragment"] += 1
                continue
            key = (
                brand,
                model,
                code,
                seats,
                d,
                kei,
                (
                    "HV系"
                    if fuel == "ガソリン"
                    and (
                        hybrid
                        or code.startswith(("DAA-", "6AA-", "5AA-", "4AA-", "3AA-"))
                    )
                    else fuel
                ),
            )
            for number in variants(v):
                conflicts[brand, code, number].add(key)
            if (key, v) not in seen:
                specs[key].append([idx, sheet, i, v])
                seen.add((key, v))
        sources.append(
            dict(year=year, imported=imported, url=url, groups=len(seen), skipped=stats)
        )
    bad = set()
    # Some published sheets repeat a different brand's model label. Keep these for audit only.
    for key in specs:
        brand, model = key[:2]
        if re.match(r"(?i)^mini\b", model) and brand not in ("BMW", "MINI"):
            bad.add(key)
    for group in conflicts.values():
        if len({k[3:5] for k in group}) > 1:
            bad.update(group)
    for maker, model, code, num, drive, kei, power, url in SUPPLEMENT:
        specs[maker, model, code, num, drive, kei, power] = [
            [len(sources), "主要諸元表", 0, ""]
        ]
        sources.append(dict(year=2026, url=url, groups=1, skipped={}))
    return dict(
        source="国土交通省 自動車燃費一覧を加工（年は公表年）",
        sources=sources,
        conflicts=sorted(bad),
        specs=[[*k, refs] for k, refs in sorted(specs.items()) if k not in bad],
    )


# Facts checked against manufacturer specification tables. No automatic PDF scraping.
NISSAN = "https://www-asia.nissan-cdn.net/content/dam/Nissan/jp/vehicles/"
TOYOTA = "https://toyota.jp/pages/contents/"
SUPPLEMENT = [
    (
        "日産",
        "リーフ",
        "ZAA-ZE2",
        5,
        "F",
        False,
        "EV",
        NISSAN + "leaf/2609/pdf/leaf_2609_specsheet_01.pdf",
    ),
    (
        "日産",
        "サクラ",
        "ZAA-B6AW",
        4,
        "F",
        True,
        "EV",
        NISSAN + "sakura/2606/pdf/sakura_2606_specsheet.pdf",
    ),
    (
        "トヨタ",
        "プリウス",
        "6LA-MXWH61",
        5,
        "F",
        False,
        "PHEV",
        TOYOTA + "prius/005_p_001/pdf/prius_spec_202610.pdf",
    ),
    *[
        (
            "トヨタ",
            "bZ4X",
            code,
            5,
            d,
            False,
            "EV",
            TOYOTA + "bz4x/001_p_003/pdf/bz4x_spec_202610.pdf",
        )
        for code, d in [("ZAA-XEAM11", "F"), ("ZAA-XEAM15", "A")]
    ],
]
if __name__ == "__main__":
    index = get(BASE + "jidosha_mn10_000002.html").read_text()
    pages = sorted(set(re.findall(r"jidosha_(?:fr|tk)10_\d{6}\.html", index)))
    files = [row for n in ["jidosha_mn10_000001.html", *pages] for row in discover(n)]
    files.sort(key=lambda row: row[0])
    with concurrent.futures.ThreadPoolExecutor(3) as pool:
        list(pool.map(download, files))
    data = build(files)
    if not any(
        s[2] == "6AA-AZSH21" and s[3:5] == (5, "A") for s in map(tuple, data["specs"])
    ):
        raise ValueError("Crown regression")
    dest = Path("data/vehicle-specs.json")
    if dest.exists():
        old = json.loads(dest.read_text())
        counts = {s["url"]: s["groups"] for s in data["sources"]}
        if any(counts.get(s["url"], -1) < s["groups"] for s in old["sources"]):
            raise ValueError("source missing or smaller, keep previous snapshot")
        if not {tuple(s[:7]) for s in old["specs"]} <= {
            tuple(s[:7]) for s in data["specs"]
        }:
            raise ValueError("review dropped rows")
    if len(data["specs"]) < 1000 or not set(range(2009, 2027)) <= {
        x["year"] for x in data["sources"] if x["groups"]
    }:
        raise ValueError("incomplete history")
    temp = dest.with_suffix(".tmp")
    temp.write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace(
            "],[", "],\n["
        )
        + "\n"
    )
    if json.loads(temp.read_text())["specs"] != data["specs"]:
        raise ValueError("serialization")
    temp.replace(dest)
