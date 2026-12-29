"""Extract the same NOAA grid cells used in Ocean history for the opening comparison."""
import gzip
import hashlib
import json
from struct import unpack_from

from atlas import SIZE, EMPTY, PERIODS, FIELDS, cell, source

SITES = [
    ("scotia", "Off Nova Scotia", 42.5, -63.5),
    ("beaufort", "Beaufort Sea", 74.5, -137.5),
    ("tofino", "West of Tofino", 49.5, -128.5),
    ("labrador", "Labrador Sea", 57.5, -53.5),
    ("breton", "Off Cape Breton", 45.5, -59.5),
]


def extract(directory):
    index = json.loads((directory / 'index.json').read_text())
    if index['periods'] != list(map(list, PERIODS)) or index['fields'] != list(FIELDS):
        raise ValueError('Review atlas layout')
    sites = {key: dict(name=label, lat=lat, lon=lon, series={}) for key, label, lat, lon in SITES}
    for month in range(1, 13):
        files = index['months'][str(month)]['files']
        for depth in (0, 100, 500):
            entry = files[str(depth)]
            data = gzip.decompress((directory / f'{month:02}-{depth}.bin').read_bytes())
            if len(data) != SIZE * len(PERIODS) * len(FIELDS) * 2 or hashlib.sha256(data).hexdigest() != entry['sha256']:
                raise ValueError(f'Review atlas for month {month}, {depth} m')
            for site in sites.values():
                offset = cell(site['lat'], site['lon'])
                for i, (code, _, _) in enumerate(PERIODS):
                    pos = 2 * (SIZE * len(FIELDS) * i + offset)
                    value, = unpack_from('<H', data, pos)
                    layers = site['series'].setdefault(code, {})
                    layers.setdefault(str(depth), []).append(None if value == EMPTY else value - 5000)
    editions = [dict(code=code, label=f'{start}–{end}',
                     sources=[source(code, 'temperature', m) for m in range(1, 13)])
                for code, start, end in PERIODS]
    return dict(sites=sites, periods=editions)


def inject(page, directory):
    data = extract(directory)
    series = data['sites']['scotia']['series'][PERIODS[-1][0]]
    rows = []
    for name, month in [('March', 3), ('August', 8)]:
        a, b = [series[z][month-1] for z in ('0','100')]
        if a is None or b is None:
            raise ValueError('Opening layer comparison is incomplete')
        rows.append(f'<p>{name} · Surface {a/1000:g} °C · 100 m down {b/1000:g} °C</p>')
    inline = json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('<', r'\u003c')
    return page.replace('<!-- layers-static -->', ''.join(rows)).replace('<!-- layers-data -->', inline)
