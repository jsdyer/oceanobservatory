import gzip
import hashlib
import json
from pathlib import Path
import sys
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
import atlas


class AtlasTests(unittest.TestCase):
    def test_centre_and_units(self):
        self.assertEqual(atlas.cell(89.5,-179.5),0)
        self.assertEqual(atlas.cell(-89.5,179.5),atlas.SIZE-1)
        with self.assertRaises(ValueError):
            atlas.cell(-90,0)
        self.assertEqual(atlas.encode("", "temperature"),65535)
        self.assertEqual(atlas.encode("-2.100","temperature"),2900)
        self.assertEqual(atlas.encode("0","salinity"),5000)
        with self.assertRaises(ValueError):
            atlas.encode("nan","temperature")

    def test_complete_edition(self):
        m=json.loads((atlas.OUT/"index.json").read_text())
        self.assertEqual(m['periods'],list(map(list,atlas.PERIODS)))
        for i in range(13):
            row=m['months'][str(i)]
            self.assertEqual([r['url'] for r in row['sources']],
                [atlas.source(code, field, i) for code, _, _ in atlas.PERIODS for field in atlas.FIELDS])
            for depth in atlas.DEPTHS:
                f=row['files'][str(depth)]
                data=gzip.decompress((atlas.OUT/f['file']).read_bytes())
                self.assertEqual(len(data), 2*atlas.SIZE*len(atlas.PERIODS)*len(atlas.FIELDS))
                self.assertEqual(hashlib.sha256(data).hexdigest(), f['sha256'])
