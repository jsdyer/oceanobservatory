"""Prepare the fixed NOAA World Ocean Atlas 2023 edition. No run-time credentials."""
import argparse
from array import array
from concurrent.futures import ThreadPoolExecutor
import gzip
from hashlib import sha256
import json
from pathlib import Path
import shutil
import sys
import tempfile
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web/data/atlas"
SOURCE = "https://www.ncei.noaa.gov/data/oceans/woa/WOA23/DATA"
PERIODS = [("5564", 1955, 1964), ("6574", 1965, 1974), ("7584", 1975, 1984),
           ("8594", 1985, 1994), ("95A4", 1995, 2004), ("A5B4", 2005, 2014),
           ("B5C2", 2015, 2022)]
FIELDS = ("temperature", "salinity")
MONTHS = ("Annual January February March April May June July August September "
          "October November December").split()
DEPTHS = (0, 100, 500)
SIZE, EMPTY = 360 * 180, 65535


def source(period, field, month):
    key = f"woa23_{period}_{field[0]}{month:02d}an01.csv.gz"
    return f"{SOURCE}/{field}/csv/{period}/1.00/{key}"


def fetch(url, cache):
    path = cache / url.split("/")[-1]
    if not path.exists():
        with urlopen(url, timeout=90) as stream:
            data = stream.read()
        if not gzip.decompress(data).startswith(b"#WOA23"):
            raise ValueError(url)
        path.write_bytes(data)
    return path


def cell(lat, lon):
    x, y = float(lon) + 179.5, 89.5 - float(lat)
    if not (x.is_integer() and y.is_integer() and 0 <= x < 360 and 0 <= y < 180):
        raise ValueError((lat, lon))
    return int(x + y*360)


def encode(value, field):
    if value == "":
        return EMPTY
    measured = float(value)
    low, high = (-4, 48) if field == 'temperature' else (0, 55)
    if not low <= measured <= high:
        raise ValueError((value, field))
    return round(measured * 1000) + 5000


def read_fields(path, field, month):
    layers = [array('H', [EMPTY]) * SIZE for _ in DEPTHS]
    occupied = set()
    with gzip.open(path, 'rt', encoding='ascii') as stream:
        expected = f"#WOA23 one-degree {MONTHS[month].upper()} {field} Climatological mean"
        if next(stream).strip() != expected:
            raise ValueError("Unexpected field header " + str(path))
        depths = list(map(int, next(stream).strip().split(":")[-1].split(',')))
        cols = [depths.index(d) + 2 for d in DEPTHS]
        for line in stream:
            row = line.strip().split(',', cols[-1]+1)
            i = cell(row[0], row[1])
            if i in occupied:
                raise ValueError("Duplicate source cell")
            occupied.add(i)
            for layer, col in zip(layers, cols):
                if len(row)>col:
                    layer[i] = encode(row[col].strip(), field)
    for layer in layers:
        if not 25000 <= SIZE - layer.count(EMPTY) <= 51000:
            raise ValueError(f"Review spatial coverage in {path}")
        if sys.byteorder != 'little':
            layer.byteswap()
    return layers


def convert(cache, dest, month):
    paths = {}
    sources, payload = [], [bytearray() for _ in DEPTHS]
    for code, _, _ in PERIODS:
        for field in FIELDS:
            url = source(code, field, month)
            path = fetch(url, cache)
            for data, layer in zip(payload, read_fields(path, field, month)):
                data.extend(layer.tobytes())
            sources.append({"url": url, "sha256": sha256(path.read_bytes()).hexdigest()})
    for depth, data in zip(DEPTHS, payload):
        file = f"{month:02d}-{depth}.bin"
        (dest / file).write_bytes(gzip.compress(bytes(data), compresslevel=6, mtime=0))
        paths[str(depth)] = {"file": file, "sha256": sha256(data).hexdigest()}
    print(MONTHS[month], "verified", flush=True)
    return {"files": paths, "sources": sources}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('cache', type=Path, help="Download directory outside the repository")
    args = cli.parse_args()
    args.cache.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        dest = Path(tmp)
        results = {}
        for m in range(13):
            with ThreadPoolExecutor(3) as pool:
                urls = [source(period, f, m) for period, _, _ in PERIODS for f in FIELDS]
                list(pool.map(lambda u: fetch(u, args.cache), urls))
            results[str(m)] = convert(args.cache, dest, m)
        manifest = {"edition": "World Ocean Atlas 2023", "periods": PERIODS,
                    "fields": FIELDS, "depths": DEPTHS, "months": results}
        (dest / "index.json").write_text(json.dumps(manifest, indent=2) + "\n")
        shutil.copytree(dest, OUT, dirs_exist_ok=True)


if __name__ == "__main__":
    main()
