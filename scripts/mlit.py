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


def historical_pdf(path, stats, details=None):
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
                    if details is not None:
                        def value(header):
                            pos = axis(header)
                            found = {t for xx,t in line if pos and abs(xx-pos)<6}
                            return next(iter(found)) if len(found)==1 else ""
                        key = f"{path.name}|PDFページ|{page.number+1}|{modelcode}|{seats[0]}|{drives[0]}"
                        details[key].append(mechanics(value("車両重量"), value("総排"), value("変速装置")))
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


def mechanics(kg, disp, gear):
    if re.fullmatch(r"[1-9],\d{3}", kg):
        kg = kg.replace(",", "")
    facts = {}
    if kg.isdigit() and 350 <= int(kg) <= 4500:
        facts["車両重量kg"] = int(kg)
    elif re.fullmatch(r"(?:\d{3,4}|\d,\d{3})~(?:\d{3,4}|\d,\d{3})", kg):
        low, high = map(int, kg.replace(",", "").split("~"))
        if 350 <= low < high <= 4500:
            facts["車両重量範囲kg"] = f"{low}-{high}"
    if re.fullmatch(r"\d(?:[.]\d{1,3})?", disp) and 0.3 <= float(disp) <= 9:
        facts["排気量L"] = float(disp)
    if re.fullmatch(r"(?:(?:CVT|(?:10|[3-9])AT(?:×2)?)(?:[(](?:E|LTC|E[・,/ ]LTC)[)])?|[4-9]M?T|[5-9]DCT)", gear):
        facts["変速機"] = gear
    return facts


def comparison_snapshot(data, previous):
    """Refresh exact government rows only; preserve reviewed manufacturer evidence."""
    targets = defaultdict(dict)
    pdfs = defaultdict(set)
    for _, _, code, seats, drive, _, _, refs in data["specs"]:
        idx, sheet, number, variant = refs[-1]
        url = data["sources"][idx]["url"]
        if sheet == "PDFページ" and url.startswith("https://www.mlit.go.jp/") and url.endswith(".pdf"):
            pdfs[url].add(f"{Path(url).name}|PDFページ|{number}|{code}|{seats}|{drive}")
        if number and url.startswith("https://www.mlit.go.jp/") and url.endswith((".xls", ".xlsx")):
            targets[url][sheet, number] = (code, seats, drive, variant)
    readings = {}
    engineering = {}
    for url, keys in pdfs.items():
        details = defaultdict(list)
        for _ in historical_pdf(get(url), defaultdict(int), details):
            pass
        for key in sorted(keys):
            variants = details[key]
            if variants:
                # Do not infer a trim when a PDF contains multiple rows.
                common = {k:v for k,v in variants[0].items() if all(x.get(k)==v for x in variants)}
                if common:
                    engineering[key] = common
    for url, wanted in targets.items():
        path = get(url)
        for sheet, rows, merges in sheets(path):
            if not rows:
                continue
            headers = [
                "".join(norm(x) for x in col).replace(" ", "")
                for col in zip(*rows[:8])
            ]
            def column(label):
                return next((j for j, h in enumerate(headers) if label in h), None)
            # Take only single values on the same verified row as the fuel figure.
            mass, litres, gearbox = (column(k) for k in ("車両重量(kg)", "総排気量(L)", "変速装置"))
            seat, drive = column("乗車定員"), column("駆動")
            offset = int(len(headers) > 4 and "型式" not in headers[3] and "型式" in headers[4])
            metric = next(((cycle, j) for cycle in ("WLTC", "JC08")
                           for j,h in enumerate(headers)
                           if cycle+"モード" in h and "燃費" in h and "km/L" in h), None)
            if seat is None or drive is None:
                continue
            cycle, j = metric or (None, None)
            for top, end, col, right in merges:
                if col + 1 == right and col in (seat, drive, 3+offset, 4+offset, j, mass, litres, gearbox):
                    for n in range(top+1, end):
                        rows[n][col] = rows[top][col]
            for (tab, number), (code, count, axle, variant) in wanted.items():
                if tab != sheet:
                    continue
                row = rows[number-1]
                value = row[j] if metric else None
                if (norm(row[3+offset]).replace(" ", "") != code
                    or norm(row[seat]) != str(count) or norm(row[drive]) != axle
                    or (variant and norm(row[4]) != variant)
                    ):
                    continue
                key = f"{path.name}|{sheet}|{number}"
                if type(value) in (int, float) and 3 < value < 55:
                    readings[key] = [code, count, axle, value, cycle]
                def cell(col):
                    return norm(row[col]).replace(" ", "") if col is not None and col < seat else ""
                kg, disp, gear = cell(mass), cell(litres), cell(gearbox).upper()
                facts = mechanics(kg, disp, gear)
                if facts:
                    engineering[key if key in readings else f"{key}|{code}|{count}|{axle}"] = facts
    old = previous.get("fuel", previous.get("wltc", {}))
    if not readings or len(readings) < len(old):
        raise ValueError("comparison coverage decreased; keep previous snapshot")
    for key in old.keys() & readings.keys():
        if readings[key][:len(old[key])] != old[key]:
            raise ValueError("changed comparison row requires review: " + key)
    for key, old_values in previous.get("engineering", {}).items():
        if engineering.get(key) != old_values:
            raise ValueError("engineering data needs review: " + key)
    return {**{k:v for k,v in previous.items() if k != "wltc"}, "fuel": readings, "engineering": engineering}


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
    brochures = {}
    for maker, model, code, num, drive, kei, power, url in SUPPLEMENT:
        if url not in brochures:
            brochures[url] = len(sources)
            sources.append(
                dict(
                    year=None if url.startswith(CATALOG) else 2026,
                    url=url,
                    groups=0,
                    skipped={},
                    imported=model == "eビターラ",
                )
            )
        index = brochures[url]
        sources[index]["groups"] += 1
        specs.setdefault((maker, model, code, num, drive, kei, power), []).append([index, "カタログ" if url.startswith(CATALOG) else "主要諸元表", 0, ""])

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

# Maximum occupancy. Each pair is an observed configuration, never a cross product.
for maker, model, seats, kei, power, pairs, brochure in [
    (
        "ダイハツ",
        "ハイゼットトラック",
        2,
        True,
        "ガソリン",
        "3BD-S500P:R 3BD-S510P:A",
        "https://www.daihatsu.co.jp/lineup/truck/pdf/specifications.pdf",
    ),
    (
        "トヨタ",
        "ピクシストラック",
        2,
        True,
        "ガソリン",
        "3BD-S500U:R 3BD-S510U:A",
        "https://toyota.jp/pages/contents/pixistruck/002_b_008/4.0/pdf/spec/pixistruck_spec_202603.pdf",
    ),
    (
        "スズキ",
        "キャリイ",
        2,
        True,
        "ガソリン",
        "3BD-DA16T:R 3BD-DA16T:A",
        "https://www.suzuki.co.jp/car/carry/detail/pdf/detail.pdf",
    ),
    (
        "日産",
        "クリッパートラック",
        2,
        True,
        "ガソリン",
        "3BD-DR16T:R 3BD-DR16T:A",
        "https://www-asia.nissan-cdn.net/content/dam/Nissan/jp/vehicles/clippertruck/2601/pdf/clippertruck_specsheet_001.pdf",
    ),
    (
        "日産",
        "クリッパーバン",
        4,
        True,
        "ガソリン",
        "5BD-DR18V:R 5BD-DR18V:A",
        "https://www-asia.nissan-cdn.net/content/dam/Nissan/jp/vehicles/clippervan/2607/pdf/clippervan_2607_specsheet.pdf",
    ),
    (
        "ダイハツ",
        "ハイゼットカーゴ",
        4,
        True,
        "ガソリン",
        "5BD-S700V:R 5BD-S710V:A",
        "https://www.daihatsu.co.jp/lineup/cargo/pdf/specifications.pdf",
    ),
    (
        "スズキ",
        "エブリイ",
        4,
        True,
        "ガソリン",
        "5BD-DA18V:R",
        "https://www.suzuki.co.jp/car/every/detail/pdf/detail.pdf",
    ),
    (
        "ホンダ",
        "N-VAN",
        4,
        True,
        "ガソリン",
        "5BD-JJ1:F 5BD-JJ2:A",
        "https://www.honda.co.jp/N-VAN/common/pdf/nvan_spec_list.pdf",
    ),
    (
        "ホンダ",
        "N-VAN e:",
        4,
        True,
        "EV",
        "ZAB-JJ3:F",
        "https://www.honda.co.jp/N-VAN-e/common/pdf/nvan-e_spec_list.pdf",
    ),
    (
        "ホンダ",
        "N-ONE e:",
        4,
        True,
        "EV",
        "ZAA-JG5:F",
        "https://www.honda.co.jp/N-ONE-e/common/pdf/none-e_spec_list.pdf",
    ),
    (
        "トヨタ",
        "ハイエースバン",
        5,
        False,
        "ディーゼル",
        "3DF-GDH201V:R 3DF-GDH206V:A",
        "https://toyota.jp/pages/contents/hiacevan/005_b_023/4.0/pdf/spec/hiacevan_spec_202606.pdf",
    ),
    (
        "トヨタ",
        "プロボックス",
        5,
        False,
        "HV系",
        "6AE-NHP160V:F",
        "https://toyota.jp/pages/contents/probox/001_b_003/4.0/pdf/spec/probox_spec_202609.pdf",
    ),
    (
        "トヨタ",
        "プロボックス",
        5,
        False,
        "ガソリン",
        "5BE-NCP160V:F 3BE-NCP165V:A",
        "https://toyota.jp/pages/contents/probox/001_b_003/4.0/pdf/spec/probox_spec_202609.pdf",
    ),
    (
        "マツダ",
        "MX-30",
        5,
        False,
        "PHEV",
        "3LA-DR8V3R:F",
        "https://www.mazda.co.jp/content/dam/mazda/official/mazda-co-jp/cars/mx-30/common/pdf/mx-30_specification_202607.pdf",
    ),
    (
        "トヨタ",
        "bZ4Xツーリング",
        5,
        False,
        "EV",
        "ZAA-XEAM12:F ZAA-XEAM17:A",
        "https://toyota.jp/pages/contents/bz4xtouring/001_p_001/pdf/bz4xtouring_spec_202611.pdf",
    ),
    (
        "日産",
        "アリア",
        5,
        False,
        "EV",
        "ZAA-FE0:F ZAA-SNFE0:A",
        "https://www-asia.nissan-cdn.net/content/dam/Nissan/jp/vehicles/ariya/2612/pdf/ariya_specsheet.pdf",
    ),
    (
        "トヨタ",
        "アルファード",
        6,
        False,
        "PHEV",
        "6LA-AAHP45W:A",
        "https://toyota.jp/pages/contents/alphard/004_p_001/pdf/alphard_spec_202611.pdf",
    ),
    (
        "トヨタ",
        "RAV4",
        5,
        False,
        "PHEV",
        "6LA-AXAP64:A",
        "https://toyota.jp/pages/contents/rav4/003_p_001/pdf/rav4_spec_202611.pdf",
    ),
    (
        "トヨタ",
        "RAV4",
        5,
        False,
        "HV系",
        "6AA-AXAN64:A",
        "https://toyota.jp/pages/contents/rav4/003_p_001/pdf/rav4_spec_202611.pdf",
    ),
    (
        "スバル",
        "サンバートラック",
        2,
        True,
        "ガソリン",
        "3BD-S500J:R 3BD-S510J:A",
        "https://www.subaru.jp/sambar-truck/specification/docs/specifications.pdf",
    ),
    (
        "スバル",
        "サンバーバン",
        4,
        True,
        "ガソリン",
        "5BD-S700B:R 5BD-S710B:A",
        "https://www.subaru.jp/sambar-van/specification/docs/specifications.pdf",
    ),
    (
        "マツダ",
        "スクラムトラック",
        2,
        True,
        "ガソリン",
        "3BD-DG16T:R 3BD-DG16T:A",
        "https://www.mazda.co.jp/content/dam/mazda/official/mazda-co-jp/cars/commercial/mazda-scrum-truck/pdf/scrum-truck_specification_20260212_02.pdf",
    ),
    (
        "マツダ",
        "スクラムバン",
        4,
        True,
        "ガソリン",
        "5BD-DG18V:R 5BD-DG18V:A",
        "https://www.mazda.co.jp/content/dam/mazda/official/mazda-co-jp/cars/commercial/scrum-van/pdf/scrumvan_specification_202605.pdf",
    ),
    (
        "スズキ",
        "eビターラ",
        5,
        False,
        "EV",
        "ZAA-PA2AS:F ZAA-PB3AS:A",
        "https://www.suzuki.co.jp/car/evitara/detail/pdf/detail.pdf",
    ),
]:
    for pair in pairs.split():
        code, drive = pair.split(":")
        SUPPLEMENT.append((maker, model, code, seats, drive, kei, power, brochure))

# Reviewed Japanese-market catalog examples; keep independent tuples and source links.
CATALOG = "https://www.carsensor.net/catalog/"
SUPPLEMENT.extend([
    ("レクサス", "RZ", "ZAA-XEBM25", 5, "A", False, "EV", "https://lexus.jp/models/rz/pdf/specificationslist.pdf"),
    ("レクサス", "RZ", "ZAA-XEBM20", 5, "F", False, "EV", "https://lexus.jp/models/rz/pdf/specificationslist.pdf"),
    ("ホンダ", "Honda e", "ZAA-ZC7", 4, "R", False, "EV", CATALOG + "honda/honda_e/F001/M001G001/"),
    ("ホンダ", "ゼスト", "CBA-JE2", 4, "A", True, "ガソリン", CATALOG + "honda/zest/F001/M005G002/"),
    ("ホンダ", "ゼスト", "DBA-JE1", 4, "F", True, "ガソリン", CATALOG + "honda/zest/F001/M005G009/"),
    ("マツダ", "スクラムワゴン", "3BA-DG18W", 4, "R", True, "ガソリン", CATALOG + "mazda/scrum_wagon/F003/M008G003/"),
    ("マツダ", "スクラムワゴン", "3BA-DG18W", 4, "A", True, "ガソリン", CATALOG + "mazda/scrum_wagon/F003/M008G004/"),
    ("三菱", "eKクロスEV", "ZAA-B5AW", 4, "F", True, "EV", CATALOG + "mitsubishi/ek_x_ev/F001/M004G001/"),
    ("三菱", "ミニキャブバン", "3BD-DS18V", 4, "R", True, "ガソリン", CATALOG + "mitsubishi/minicab/F005/M009G001/"),
    ("三菱", "ミニキャブバン", "3BD-DS18V", 4, "A", True, "ガソリン", CATALOG + "mitsubishi/minicab/F005/M009G005/"),
    ("三菱", "ミニキャブトラック", "3BD-DS16T", 2, "R", True, "ガソリン", CATALOG + "mitsubishi/minicab_track/F004/M010G001/"),
    ("三菱", "ミニキャブトラック", "3BD-DS16T", 2, "A", True, "ガソリン", CATALOG + "mitsubishi/minicab_track/F004/M010G003/"),
    ("三菱", "アウトランダー", "5LA-GG3W", 5, "A", False, "PHEV", CATALOG + "mitsubishi/outlander_phev/F001/M008G003/"),
    ("三菱", "アウトランダー", "5LA-GN0W", 5, "A", False, "PHEV", CATALOG + "mitsubishi/outlander/F003/M002G001/"),
    ("日産", "キックス", "6AA-RP15", 5, "F", False, "HV系", CATALOG + "nissan/kix/F002/M002G001/"),
    ("日産", "キックス", "6AA-SNP15", 5, "A", False, "HV系", CATALOG + "nissan/kix/F002/M002G010/"),
    ("日産", "キックス", "6AA-P16", 5, "F", False, "HV系", CATALOG + "nissan/kix/F003/M001G002/"),
    ("日産", "キックス", "6AA-SNP16", 5, "A", False, "HV系", CATALOG + "nissan/kix/F003/M001G005/"),
    ("スバル", "ソルテラ", "ZAA-XEAM11X", 5, "F", False, "EV", CATALOG + "subaru/solterra/F001/M004G001/"),
    ("スバル", "ソルテラ", "ZAA-XEAM15X", 5, "A", False, "EV", CATALOG + "subaru/solterra/F001/M004G003/"),
    ("トヨタ", "ハリアー", "6LA-AXUP85", 5, "A", False, "PHEV", CATALOG + "toyota/harrier/F004/M002G001/"),
    ("トヨタ", "ハイラックス", "QDF-GUN125", 5, "A", False, "ディーゼル", CATALOG + "toyota/hilux/F003/M003G001/"),
    ("トヨタ", "ハイラックス", "3DF-GUN226", 5, "A", False, "ディーゼル", CATALOG + "toyota/hilux/F004/M001G001/"),
    ("トヨタ", "レジアスエース", "QDF-GDH201V", 5, "R", False, "ディーゼル", CATALOG + "toyota/regius_ace/F002/M012G001/"),
    ("トヨタ", "レジアスエース", "QDF-GDH206V", 5, "A", False, "ディーゼル", CATALOG + "toyota/regius_ace/F002/M012G003/"),
    ("トヨタ", "サクシード", "DBA-NCP59G", 5, "A", False, "ガソリン", CATALOG + "toyota/succeed/F001/M005G003/"),
    ("トヨタ", "サクシード", "DBA-NCP58G", 5, "F", False, "ガソリン", CATALOG + "toyota/succeed/F001/M005G005/"),
    ("トヨタ", "タウンエースバン", "5BF-S403M", 5, "R", False, "ガソリン", CATALOG + "toyota/townace_van/F003/M010G001/"),
    ("トヨタ", "タウンエースバン", "5BF-S413M", 5, "A", False, "ガソリン", CATALOG + "toyota/townace_van/F003/M010G004/"),
    ("レクサス", "UX", "ZAA-KMA10", 5, "F", False, "EV", CATALOG + "lexus/lexus_ux300e/F001/M001G001/"),
    ("マツダ", "MX-30", "ZAA-DRH3P", 5, "F", False, "EV", CATALOG + "mazda/mx_30_ev_model/F001/M001G002/"),
    ("日産", "リーフ", "ZAA-ZE1", 5, "F", False, "EV", CATALOG + "nissan/leaf/F002/M001G002/"),
    ("トヨタ", "プリウス", "6LA-ZVW52", 5, "F", False, "PHEV", CATALOG + "toyota/prius_phv/F002/M004G001/"),
    ("トヨタ", "RAV4", "6LA-AXAP54", 5, "A", False, "PHEV", CATALOG + "toyota/rav4_phv/F001/M001G001/"),
])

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
    comparisons = dest.with_name("comparison.json")
    updated = comparison_snapshot(data, json.loads(comparisons.read_text()))
    staged = comparisons.with_suffix(".tmp")
    staged.write_text(json.dumps(updated, ensure_ascii=False, separators=(",", ":")) + "\n")
    if json.loads(staged.read_text()) != updated:
        raise ValueError("invalid comparison snapshot")
    temp.replace(dest)
    staged.replace(comparisons)
