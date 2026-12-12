"""Capture global monthly ISAS fields, called only by a trusted refresh job."""
import contextlib
import datetime as dt
import gzip
import json
import logging
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / 'web' / 'data' / 'world'
DATASET = 'cmems_obs-ins_glo_phy-temp-sal_nrt_oa_P1M'
DOI = 'https://doi.org/10.48670/moi-00037'
DEPTHS = [1, 100]
LATS, LONS = range(-77, 90), range(-180, 180)
SAMPLES = len(LATS) * len(LONS)
FRAME = SAMPLES * 4 * 2
STAGE = 'configuration'


def read_archive(root):
    index = root / 'index.json'
    if not index.is_file():
        return {}
    data = json.loads(index.read_text())
    if data['dataset'] != DATASET or data['depths'] != DEPTHS:
        raise ValueError('Source changed')
    frames = {}
    for year, months in data['years'].items():
        raw = gzip.decompress((root / f'{year}.bin').read_bytes())
        if len(raw) != len(months) * FRAME:
            raise ValueError('Truncated archive')
        for i, month in enumerate(months):
            frames[month] = raw[i * FRAME:(i + 1) * FRAME]
    return frames


def save(root, frames, today):
    if not frames or any(len(frame) != FRAME for frame in frames.values()):
        raise ValueError('Incomplete monthly frame')
    root.mkdir(exist_ok=True, parents=True)
    years = {}
    for month in sorted(frames):
        dt.datetime.strptime(month, '%Y-%m')
        years.setdefault(month[:4], []).append(month)
    for year, months in years.items():
        raw = b''.join(frames[month] for month in months)
        (root / f'{year}.bin').write_bytes(gzip.compress(raw, compresslevel=6, mtime=0))
    metadata = dict(dataset=DATASET, doi=DOI, depths=DEPTHS, years=years,
                    retrieved=today.isoformat(), credit='Generated using E.U. Copernicus Marine Service Information')
    (root / 'index.json').write_text(json.dumps(metadata, indent=2) + '\n')


def encode(grid):
    import numpy as np

    fields = []
    for key, low, high in [('TEMP', -5, 50), ('PSAL', 0, 50)]:
        values = grid[key].transpose('depth', 'latitude', 'longitude').values
        if values.shape != (2, len(LATS), len(LONS)):
            raise ValueError('Unexpected dimensions')
        good = np.isfinite(values)
        if (good.sum(axis=(1, 2)) < SAMPLES * 0.35).any():
            raise ValueError('Unexpectedly few ocean samples')
        if ((values[good] < low) | (values[good] > high)).any():
            raise ValueError('Outside physical bounds')
        # Signed hundredths, little endian. Preserve missing cells independently.
        fields.append(np.where(good, np.rint(values * 100), -32768).astype('<i2').tobytes())
    return b''.join(fields)


def capture(today, frames):
    global STAGE
    import copernicusmarine
    import numpy as np

    username = os.environ['COPERNICUS_MARINE_USERNAME'].strip()
    password = os.environ['COPERNICUS_MARINE_PASSWORD'].rstrip('\r\n')
    if not (username and password):
        raise ValueError('Missing credentials')
    STAGE = 'opening the authenticated Marine dataset'
    ds = copernicusmarine.open_dataset(
        dataset_id=DATASET, username=username, password=password, variables=['TEMP', 'PSAL'],
        maximum_depth=max(DEPTHS), vertical_axis='depth', service='geoseries',
    )
    STAGE = 'checking coordinates'
    with ds:
        selected = ds.sel(depth=DEPTHS, latitude=list(LATS), longitude=list(LONS), method='nearest')
        for coord, values in [('latitude', LATS), ('longitude', LONS), ('depth', DEPTHS)]:
            if not np.allclose(selected[coord], list(values), atol=0.001):
                raise ValueError('Grid no longer aligned')
        latest = max(frames, default='')
        updated = 0
        for i, time in enumerate(selected.time.values):
            month = str(time)[:7]
            if month >= today.strftime('%Y-%m') or (month in frames and month != latest):
                continue
            STAGE = f'loading {month}'
            grid = selected.isel(time=i).load()
            STAGE = f'validating {month}'
            if not np.isfinite(grid.TEMP.values).any() and not frames:
                # Some ARCO time axes include empty months before the first valid field.
                continue
            frames[month] = encode(grid)
            updated += 1
        if not updated or len(frames) < 12 or max(frames) < latest:
            raise ValueError('Incomplete series')


def main():
    global STAGE
    today = dt.datetime.now(dt.timezone.utc).date()
    frames = read_archive(ROOT)
    try:
        # Toolbox exceptions can contain signed requests. Emit only a safe diagnostic.
        logging.disable(logging.CRITICAL)
        with open(os.devnull, 'w') as sink, contextlib.redirect_stdout(sink), contextlib.redirect_stderr(sink):
            capture(today, frames)
    except BaseException as exc:
        raise SystemExit(f'::error::Copernicus Marine failed during {STAGE} ({type(exc).__name__})') from None
    save(ROOT, frames, today)
    print(f'Verified {len(frames)} months of temperature and salinity from {min(frames)} to {max(frames)}.')


if __name__ == '__main__':
    main()
