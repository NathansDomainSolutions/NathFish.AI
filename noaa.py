"""Build a compact, reproducible NOAA MRIP map layer from published estimates."""
import csv
import io
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

BASE = "https://apps-st.fisheries.noaa.gov/st1/recreational/MRIP_Estimate_Data/CSV/"
CODES = dict(zip("1 9 10 12 13 15 22 23 24 25 28 33 34 36 37 44 45 51".split(),
                 "AL CT DE FL GA HI LA ME MD MA MS NH NJ NY NC RI SC VA".split()))


def download(name):
    with urlopen(BASE + name, timeout=35) as response:
        return response.read(25_000_000)


def extract(name, regions):
    with ZipFile(io.BytesIO(download(name))) as archive:
        member = next(m for m in archive.infolist() if m.filename.lower().endswith(".csv"))
        if member.file_size > 80_000_000:
            raise ValueError("Unexpected MRIP file size")
        with archive.open(member) as src:
            rows = csv.DictReader(io.TextIOWrapper(src, encoding="cp1252"))
            for row in rows:
                # Level 3 already includes every mode and area. Never sum across levels.
                if row["LEVEL"] != "3" or row["MRIP_STD_TOT_CAT"] != "YES":
                    continue
                state = CODES[row["ST"]]
                if state == "FL":
                    state += "-G" if row["SUB_REG"] == "7" else "-A"
                region = regions.setdefault(state, {"state": row["ST_F"].title(),
                    "coast": row["SUB_REG_F"].title(), "periods": []})
                year = int(row["YEAR"])
                if not region["periods"] or region["periods"][-1]["year"] != year:
                    region["periods"].append({"year": year, "status": row["STATUS"].lower(),
                        "throughMonth": 2 * int(row["CUMUL_WV"].split()[-1]), "source": BASE + name, "catch": []})
                region["periods"][-1]["catch"].append({
                    "species": row["COMMON"].title(),
                    "fish": int(row["TOT_CAT"].replace(",", "")),
                    "pse": float(row["PSE_TC"]),
                    "low95": round(float(row["LOWER_TOT_CAT"].replace(",", ""))),
                    "high95": round(float(row["UPPER_TOT_CAT"].replace(",", "")))})


def main():
    names = re.findall(r'href="(mrip_catch_\d{4}(?:_PRELIMINARY)?_csv\.zip)"', download("").decode())
    final = max(n for n in names if "PRELIMINARY" not in n)
    files = [final] + [n for n in names if n[11:15] > final[11:15] and "PRELIMINARY" in n]
    regions = {}
    for name in sorted(files, reverse=True):
        extract(name, regions)
    if len(regions) < 10:
        raise ValueError("Unexpected MRIP coverage")
    for region in regions.values():
        for period in region["periods"]:
            period["catch"].sort(key=lambda r: -r["fish"])
    result = {"checked": datetime.now(timezone.utc).date().isoformat(), "regions": regions}
    Path("site/mrip.json").write_text(json.dumps(result, indent=1) + "\n", encoding="utf8")
    print(files, len(regions), "state/coast areas")


if __name__ == "__main__":
    main()
