"""Refresh the reviewed NCEI marine microplastics map. Standard library only."""
import argparse
from collections import Counter
from datetime import date, datetime, timezone
import gzip
from hashlib import sha256
import json
from math import isfinite, floor
from struct import unpack_from
from pathlib import Path
import re
import tempfile
from urllib.parse import urlencode
from urllib.request import Request, urlopen

OUT = Path(__file__).resolve().parents[1] / 'web/data/plastics'
SOURCE = ('https://services2.arcgis.com/C8EMgrsFcRFL6LrL/arcgis/rest/services/'
          'Hub_Microplastics_Replace/FeatureServer/0')
LAND = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_land.geojson'
LAND_HASH = 'e874b27a51d146452be360cafb3cc50c86001074a67d534113e6534682f9826b'
LAKES = LAND.replace('_land.geojson', '_lakes.geojson')
LAKES_HASH = 'd350b75978b26fe839b797c2c529b2fb8f47fb3983c03f4964e36d5df9378a52'
FIELDS = ['UniqueID', 'Date__MM_DD_YYYY_', 'Latitude__degree_', 'Longitude_degree_',
          'Location_Oceans', 'Location_Regions', 'Location_SubRegions', 'Country', 'State',
          'Beach_Location', 'Medium', 'Water_Sample_Depth__m_', 'Sediment_Sample_Depth__m_',
          'Sampling_Method', 'Mesh_size__mm_', 'Microplastics_measurement', 'Unit',
          'Short_Reference', 'DOI', 'NCEI_Accession_No', 'Study_Type', 'ObjectId', 'Symbology',
          'ORGANIZATION', 'Standardized_Nurdle__Amount', 'Collecting_Time__min_', 'Volunteers_Number']
TYPES = {
    'Ocean Surface': ('Ocean water', 'pieces/m3', 16183),
    'Ocean Subsurface': ('Ocean water', 'pieces/m3', 805),
    'Beach': ('Beach', 'pieces/m3', 893),
    'Ocean Sediment': ('Ocean sediment', 'pieces kg-1 d.w.', 580),
    'Nurdle Patrol': ('Nurdle Patrol', 'pieces/10 mins', 10615)
}
EXPECTED = {key: count for key, (_, _, count) in TYPES.items()}
STEP = 3000


def require(ok, message):
    if not ok:
        raise ValueError(message)


def encode(obj):
    return json.dumps(obj, separators=(',', ':'), ensure_ascii=False, allow_nan=False).encode()


def download(url):
    req = Request(url, headers={'User-Agent':'CoolCode.ca Ocean Observatory/1.0'})
    with urlopen(req, timeout=75) as r:
        data = r.read(16_000_001)
        require(r.status == 200 and len(data) <= 16_000_000, 'Partial or oversized response')
    return data


def query(**params):
    response = json.loads(download(SOURCE+'/query?'+urlencode(
        dict(where='1=1', returnGeometry='false', f='json', **params))))
    require('error' not in response, 'NOAA query failed')
    return response


def stamp():
    meta = json.loads(download(SOURCE+'?f=json'))
    require(meta['objectIdField']=='ObjectId' and set(FIELDS) <= {f['name'] for f in meta['fields']},
            'Source schema changed')
    return meta['editingInfo']['dataLastEditDate']


def get_source():
    edit = stamp()
    count = query(returnCountOnly='true')['count']
    require(count == sum(EXPECTED.values()), 'Review new NOAA coverage before replacing this edition')
    ids = query(returnIdsOnly='true')['objectIds']
    require(len(ids) == len(set(ids)) == count, 'Inconsistent object ID count')
    raw = []
    for offset in range(0, count, STEP):
        page = query(outFields=','.join(FIELDS), orderByFields='ObjectId ASC',
                     resultOffset=offset, resultRecordCount=STEP, resultType='standard')['features']
        require(len(page) == min(STEP, count-offset), 'Incomplete page')
        raw.extend(r['attributes'] for r in page)
    require([r['ObjectId'] for r in raw] == sorted(ids) and stamp() == edit, 'Data changed during import')
    return raw, edit


def convert(source):
    studies, rows = {}, []
    for r in source:
        code = r['Symbology'].split(',')[0]
        require(code in TYPES and (r['Medium'],r['Unit']) == TYPES[code][:2], 'Unexpected medium or unit')
        # The standardized count has its own column. Do not divide by time or volunteer count again.
        value, pellets = r['Microplastics_measurement'], r['Standardized_Nurdle__Amount']
        if code == 'Nurdle Patrol':
            require(value is None and pellets is not None, 'Ambiguous pellet record')
            value = float(pellets)
        else:
            require(pellets is None, 'Unexpected pellet column')
        study = (r['NCEI_Accession_No'], r['Short_Reference'], r['DOI'], r['Study_Type'], r['ORGANIZATION'])
        n = studies.setdefault(study, len(studies))
        day = datetime.fromtimestamp(r['Date__MM_DD_YYYY_']/1000, timezone.utc).date().isoformat()
        rows.append([r['UniqueID'],day,r['Latitude__degree_'],r['Longitude_degree_'],code,value,
                     r['Water_Sample_Depth__m_'],r['Sediment_Sample_Depth__m_'],r['Sampling_Method'],
                     r['Mesh_size__mm_'],n,r['Location_Oceans'],r['Location_Regions'],r['Location_SubRegions'],
                     r['Country'],r['State'],r['Beach_Location'],r['Collecting_Time__min_'],r['Volunteers_Number']])
    return {'studies':list(studies), 'rows':sorted(rows, key=lambda r:(r[1],r[0]), reverse=True)}


def coastline(raw, digest):
    require(sha256(raw).hexdigest() == digest, 'Review new Natural Earth edition')
    paths=[]
    for feature in json.loads(raw)['features']:
        geom=feature['geometry']
        require(geom['type'] in ('Polygon','MultiPolygon'), 'Unexpected geometry')
        for poly in (geom['coordinates'] if geom['type']=='MultiPolygon' else [geom['coordinates']]):
            for ring in poly:
                points=[]
                for lon,lat in ring:
                    pt=(round((lon+180)*100), round((90-lat)*100))
                    if not points or pt!=points[-1]:
                        points.append(pt)
                if len(points)>3:
                    paths.append('M'+' '.join(f'{x},{y}' for x,y in points)+'Z')
    return ''.join(paths)


def number(v):
    return type(v) in (int,float) and isfinite(v)


def regional_context(rows, folder):
    # Same 1-degree grid and little-endian thousandths as atlas-model.mjs.
    index = json.loads((folder/'index.json').read_bytes())
    require(index['edition']=='World Ocean Atlas 2023' and len(index['periods'])==7
            and index['periods'][0][1:]==[1955,1964] and index['periods'][-1][1:]==[2015,2022],
            'Unexpected ocean history edition')
    layers={}
    values=[]
    size=360*180
    for r in rows:
        month = str(int(r[1][5:7]))
        if month not in layers:
            info=index['months'][month]['files']['0']
            require(info['file']==f"{int(month):02d}-0.bin", 'Wrong temperature layer')
            raw=gzip.decompress((folder/info['file']).read_bytes())
            require(len(raw)==28*size and sha256(raw).hexdigest()==info['sha256'], 'Corrupt temperature layer')
            layers[month]=raw
        cell = min(179,floor(90-r[2]))*360+floor(r[3]+180)%360
        pair = [unpack_from('<H',layers[month],2*(offset+cell))[0] for offset in [0,12*size]]
        values.append([None if v==65535 else v-5000 for v in pair])
    return values


def inspect(data, expected=EXPECTED):
    rows, studies = data['rows'], data['studies']
    ids, used, groups = set(),set(),Counter()
    for r in rows:
        require(len(r)==21, 'Unexpected row width')
        key,day,lat,lon,code,value,water,sediment,method,mesh,n = r[:11]
        require(type(n) is int and 0 <= n < len(studies), 'Study index out of bounds')
        accession,ref,doi,kind,org = studies[n]
        require(key not in ids and re.fullmatch(fr'{accession:07d}-[0-9]{{7}}', key), 'Duplicate or mismatched UniqueID')
        require(ref and org and kind and doi.startswith('https://doi.org/10.'), 'Incomplete source reference')
        require(date.fromisoformat(day).isoformat()==day, 'Missing collection day')
        require(number(lat) and number(lon) and abs(lat)<=90 and abs(lon)<=180, 'Invalid coordinates')
        require(number(value) and value >= 0 and method, 'Invalid value or missing method')
        require((water is None or number(water) and water >= 0) and
                (mesh is None or number(mesh) and mesh > 0) and
                (sediment is None or number(float(sediment)) and float(sediment)>=0), 'Depth or mesh changed')
        ids.add(key)
        used.add(n)
        groups[code]+=1
    require(dict(groups)==expected and set(groups)==set(TYPES) and len(used)==len(studies), 'Study or group coverage changed')
    return dict(count=len(rows), groups=dict(sorted(groups.items())),
                first=min(r[1] for r in rows), last=max(r[1] for r in rows),
                accessions=len(set(s[0] for s in studies)), methods=len(set(r[8] for r in rows)),
                zeros=sum(r[5]==0 for r in rows), canadian_pellets=sum(
                    r[4]=='Nurdle Patrol' and r[14]=='Canada' for r in rows))


def validate(folder, previous=False):
    meta = json.loads((folder/'index.json').read_bytes())
    raw = gzip.decompress((folder/'records.gz').read_bytes())
    require(meta['schema']==1 and meta['source']==SOURCE and sha256(raw).hexdigest()==meta['sha256'],
            'Unexpected NOAA edition or hash mismatch')
    data = json.loads(raw)
    stats=inspect(data, meta['groups'] if previous else EXPECTED)
    if not previous:
        require([r[19:] for r in data['rows']]==regional_context(data['rows'],folder.parent/'atlas'),
                'Monthly ocean history disagrees with the saved grid')
    require(data['land'].startswith('M') and data['lakes'].startswith('M') and all(meta[k]==v for k,v in stats.items()), 'Index disagrees with records')
    require(stats['last']<=meta['edition']<=date.fromisoformat(meta['checked']).isoformat(), 'Date mismatch')
    return data


def publish(source, edit, land, lakes, folder=OUT):
    data = convert(source)
    data['land'] = coastline(land, LAND_HASH)
    data['lakes'] = coastline(lakes, LAKES_HASH)
    for row,pair in zip(data['rows'],regional_context(data['rows'],folder.parent/'atlas'),strict=True):
        row.extend(pair)
    raw = encode(data)
    edition = datetime.fromtimestamp(edit/1000,timezone.utc).date().isoformat()
    meta=dict(schema=1, checked=datetime.now(timezone.utc).date().isoformat(), edition=edition, source=SOURCE,
              doi='https://doi.org/10.25921/v8gj-k896', sha256=sha256(raw).hexdigest(), **inspect(data))
    if folder.exists():
        previous = validate(folder, previous=True)
        before = json.loads((folder/'index.json').read_bytes())
        require(before['edition'] <= edition and before['first'] >= meta['first'] and before['last'] <= meta['last']
                and {r[0] for r in previous['rows']} <= {r[0] for r in data['rows']}, 'Coverage regressed')
        require(edition != before['edition'] or before['sha256']==meta['sha256'], 'Same edition changed')
    folder.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=folder.parent) as tmp:
        stage=Path(tmp)
        (stage/'records.gz').write_bytes(gzip.compress(raw,compresslevel=9,mtime=0))
        (stage/'index.json').write_text(json.dumps(meta,indent=2)+'\n')
        validate(stage)
        folder.mkdir(exist_ok=True)
        for file in ['records.gz','index.json']:
            (stage/file).replace(folder/file)
    print(meta)


if __name__=='__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true', help='validate the saved files without a download')
    if parser.parse_args().check:
        validate(OUT)
    else:
        publish(*get_source(), download(LAND), download(LAKES))
