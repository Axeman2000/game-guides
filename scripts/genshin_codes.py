"""Refresh genshin/codes.json from the Genshin Impact Fandom wiki's "Promotional Code" page.
Runs daily from .github/workflows/genshin-codes.yml. Keeps the last good list if the page can't be read.
Wiki text is CC BY-SA; the page credits the wiki."""
import json, re, sys, urllib.request, datetime, pathlib

OUT = pathlib.Path(__file__).resolve().parent.parent / "genshin" / "codes.json"
API = "https://genshin-impact.fandom.com/api.php?action=parse&prop=wikitext&format=json&page=Promotional_Code"


def fetch():
    req = urllib.request.Request(API, headers={"User-Agent": "game-guides-codes/1.0 (github.com/Axeman2000/game-guides)"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)["parse"]["wikitext"]["*"]


def parse(w):
    w = re.sub(r"<!--.*?-->", "", w, flags=re.S)
    w = re.sub(r"<ref[^>]*?/>|<ref[^>]*>.*?</ref>", "", w, flags=re.S)
    rows = []
    for m in re.finditer(r"\{\{Code Row(?!/)(.*?)\n?\}\}", w, flags=re.S):
        parts = [p.strip() for p in m.group(1).split("|")]
        parts = [p for p in parts if p != ""]
        named = {k.strip(): v.strip() for k, _, v in (p.partition("=") for p in parts if "=" in p and not p.startswith("[") )}
        pos = [p for p in parts if "=" not in p or p.startswith("[")]
        if named.get("notacode", "no").lower() == "yes" or len(pos) < 3:
            continue
        codes = [c.strip() for c in pos[0].split(";") if re.fullmatch(r"[A-Za-z0-9]{6,24}", c.strip())]
        if not codes:
            continue
        server = pos[1]
        if server not in ("G", "A", "NA", "EU", "SEA", "SAR"):
            continue
        rewards = []
        for it in pos[2].split(";"):
            name, _, qty = it.partition("*")
            name = re.sub(r"\[\[|\]\]", "", name).strip()
            if name:
                rewards.append([name, int(qty) if qty.strip().isdigit() else 1])
        found = pos[3] if len(pos) > 3 else ""
        expiry = pos[4] if len(pos) > 4 else "unknown"
        rows.append({"codes": codes, "server": server, "rewards": rewards, "found": found, "expiry": expiry})
    return rows


def main():
    old = json.loads(OUT.read_text()) if OUT.exists() else None
    try:
        rows = parse(fetch())
    except Exception as e:  # network or layout trouble: keep the last good list
        print("could not read the wiki:", e)
        return 0
    today = datetime.date.today().isoformat()
    # drop codes whose stated expiry has passed
    rows = [r for r in rows if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", r["expiry"]) or r["expiry"] >= today]
    if not rows and old and old.get("codes"):
        print("parsed 0 codes; keeping the last good list")
        return 0
    if old and old.get("codes") == rows:
        print("no change"); return 0
    data = {"changed": today, "source": "Genshin Impact Wiki (Fandom), Promotional Code page, CC BY-SA",
            "source_url": "https://genshin-impact.fandom.com/wiki/Promotional_Code", "codes": rows}
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n")
    print(f"wrote {len(rows)} code rows")
    return 0


if __name__ == "__main__":
    sys.exit(main())
