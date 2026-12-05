"""Reproduce fixed historical windows from Ocean Networks Canada ERDDAP."""
import csv
from datetime import UTC, date, datetime, timedelta
import io
import json
import math
from pathlib import Path
import re
from urllib.parse import quote
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
ERDDAP = "https://dap.oceannetworks.ca/erddap/"
# Deployment number, first and last UTC calendar dates (inclusive), sampling bin in minutes.
# Zero retains every row. Check each candidate's location, coverage and values before release.
DEPLOYMENTS = [
    ("1214149", "2024-01-10", "2024-02-08", 0),
    ("1209225", "2021-03-29", "2021-04-28", 0),
    ("1215964", "2024-10-01", "2024-10-01", 5),
    ("1217699", "2025-10-01", "2025-10-01", 5),
    ("1216438", "2025-04-01", "2025-04-01", 5),
    ("1218743", "2026-04-01", "2026-04-01", 5),
    ("1218788", "2026-04-01", "2026-04-01", 5),
    ("1217928", "2026-05-01", "2026-05-01", 5),
    *[(key, "2026-10-01", "2026-10-01", 5) for key in (
        "1218309", "1219826", "1218784",
        "1215678", "1217325", "1218038", "1218080", "1218093",
    )],
]
COLUMNS = ["Corrected dissolved oxygen (mL/L)", "Water temperature (K)"]


def download(url):
    limit = 16_000_000
    with urlopen(Request(url, headers={"User-Agent": "CoolCode Ocean Observatory"}), timeout=180) as response:
        raw = response.read(limit + 1)
    if len(raw) > limit:
        raise ValueError("Source exceeds capture limit")
    return raw.decode("utf-8-sig")


def measurement(raw, low, high):
    if raw.strip().lower() in ("", "nan"):
        return None
    value = float(raw)
    if not math.isfinite(value) or not low <= value <= high:
        raise ValueError(f"Review unusual measurement {raw}")
    return round(value, 4)


def parse_rows(raw, start, end, minutes, temperature):
    reader = csv.reader(io.StringIO(raw), strict=True)
    fields = ["time", "oxygen_corrected"] + ([temperature] if temperature else [])
    units = ["UTC", "ml/l"] + (["K"] if temperature else [])
    if next(reader, None) != fields or next(reader, None) != units:
        raise ValueError("Unexpected source columns or units")
    rows = []
    previous = previous_bin = None
    count = 0
    for row in reader:
        if len(row) != len(fields) or not row[0].endswith("Z"):
            raise ValueError("Invalid source row")
        when = datetime.fromisoformat(row[0])
        if not start <= when.date().isoformat() <= end or (previous and when <= previous):
            raise ValueError(f"Unexpected time or duplicate at {when}")
        previous = when
        values = [measurement(row[1], 0, 30)]
        if temperature:
            values.append(measurement(row[2], 265, 320))
        count += 1
        if minutes:
            bucket = int(when.timestamp()) // (60 * minutes)
            if bucket == previous_bin:
                continue
            previous_bin = bucket
        rows.append([row[0], values])
    if not any(values[0] is not None for _, values in rows):
        raise ValueError("No usable corrected oxygen")
    return rows, count


def capture(key, start, end, minutes, fetch=download):
    dataset = "scalar_" + key
    metadata = fetch(ERDDAP + "info/" + dataset + "/index.csv")
    attrs = {(v, k): val for kind, v, k, _, val in csv.reader(io.StringIO(metadata)) if kind == "attribute"}
    def field(name):
        return attrs["NC_GLOBAL", name]
    def fixed(axis, low, high):
        value = float(field("geospatial_" + axis + "_min"))
        if value != float(field("geospatial_" + axis + "_max")) or not low <= value <= high:
            raise ValueError("Expected fixed deployment coordinates")
        return value
    doi = field("DOI").removeprefix("https://doi.org/")
    if (not re.fullmatch(r"10\.34943/[a-f0-9-]{36}", doi) or field("geospatial_vertical_units") != "m"
            or field("geospatial_vertical_positive") != "down" or attrs["oxygen_corrected", "units"] != "ml/l"):
        raise ValueError("Check citation, depth and oxygen units")
    temperature = next((name for name in ("temperature", "Temperature") if (name, "units") in attrs), None)
    if temperature and attrs[temperature, "units"] != "K":
        raise ValueError("Unexpected temperature units")
    address = ERDDAP + "tabledap/" + dataset
    until = date.fromisoformat(end) + timedelta(days=1)
    fields = "time,oxygen_corrected" + ("," + temperature if temperature else "")
    query = f"{fields}&time>={start}T00:00:00Z&time<{until}T00:00:00Z"
    raw_url = address + ".csv?" + quote(query, safe=",=&")
    rows, count = parse_rows(fetch(raw_url), start, end, minutes, temperature)
    return dict(id=dataset, name=field("title").split(" Oxygen Sensor Deployed ")[0],
                start=start, end=end, minutes=minutes, sourceRows=count,
                depth=fixed("vertical", 0, 11000), latitude=fixed("lat", -90, 90),
                longitude=fixed("lon", -180, 180), instrument=field("device_name"), doi=doi,
                publisher="Ocean Networks Canada", source=address + ".html", raw=raw_url,
                columns=COLUMNS if temperature else COLUMNS[:1], rows=rows)


def main():
    series = [capture(*deployment) for deployment in DEPLOYMENTS]
    document = {"captured": datetime.now(UTC).isoformat(), "series": series}
    path = ROOT / "web/data/series.json"
    old = json.loads(path.read_text())["series"]
    by_id = {item["id"]: item for item in series}
    if len(by_id) != len(series):
        raise ValueError("Duplicate deployment")
    for previous in old:
        current = by_id[previous["id"]]
        if previous["doi"] != current["doi"] or previous["depth"] != current["depth"]:
            raise ValueError("Deployment identity changed")
        readings = dict(current["rows"])
        if (current["columns"][:len(previous["columns"])] != previous["columns"] or
                any(readings.get(when, [])[:len(values)] != values for when, values in previous["rows"])):
            raise ValueError("Review changed or missing historical data before replacing this edition")
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(document, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n")
    tmp.replace(path)
    print([(item["name"], len(item["rows"])) for item in series])


if __name__ == "__main__":
    main()
