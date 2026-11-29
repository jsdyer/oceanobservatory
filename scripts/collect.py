"""Download bounded public deployment samples from Ocean Networks Canada ERDDAP."""
import csv
from datetime import UTC, datetime
import io
import json
import math
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
ERDDAP = "https://dap.oceannetworks.ca/erddap/tabledap/"
DEPLOYMENTS = (
    {"id": "scalar_1214149", "name": "Saanich Inlet Sill", "start": "2024-01-10", "end": "2024-02-08",
     "depth": 73, "instrument": "Sea-Bird SBE 63 630493", "doi": "10.34943/132ebdee-d25b-4ee5-825f-d8fb9edf3c20"},
    {"id": "scalar_1209225", "name": "Patricia Bay", "start": "2021-03-29", "end": "2021-04-28",
     "depth": 89, "instrument": "Sea-Bird SBE 63 630638", "doi": "10.34943/63597526-0b16-4079-9e28-56a1f3b22355"},
)


def measurement(raw):
    try:
        value = float(raw)
    except (ValueError, TypeError):
        return None
    return round(value, 4) if math.isfinite(value) else None


def capture(deployment):
    address = ERDDAP + deployment["id"]
    query = f'time,oxygen_corrected,temperature&time>={deployment["start"]}T00:00:00Z&time<={deployment["end"]}T00:00:00Z'
    request = Request(address + ".csv?" + quote(query, safe=",=&"), headers={"User-Agent": "CoolCode Ocean Observatory"})
    with urlopen(request, timeout=40) as response:
        raw = response.read(2_000_000).decode("utf-8-sig")
    reader = csv.reader(io.StringIO(raw))
    if next(reader) != ["time", "oxygen_corrected", "temperature"] or next(reader) != ["UTC", "ml/l", "K"]:
        raise ValueError(f'Unexpected response fields for {deployment["id"]}')
    rows = []
    for timestamp, oxygen, temperature in reader:
        datetime.fromisoformat(timestamp)
        rows.append([timestamp, [measurement(oxygen), measurement(temperature)]])
    if not rows:
        raise ValueError(f'No authorized public observations for {deployment["id"]}')
    return {**deployment, "publisher": "Ocean Networks Canada", "source": address + ".html",
            "note": f'{deployment["depth"]} m below the surface · {deployment["instrument"]} · Date labels in UTC.',
            "columns": ["Corrected dissolved oxygen (mL/L)", "Water temperature (K)"], "rows": sorted(rows)}


def main():
    series = [capture(deployment) for deployment in DEPLOYMENTS]
    document = {"captured": datetime.now(UTC).isoformat(), "series": series}
    path = ROOT / "web/data/series.json"
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(document, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n")
    tmp.replace(path)
    print([(item["name"], len(item["rows"])) for item in series])


if __name__ == "__main__":
    main()
