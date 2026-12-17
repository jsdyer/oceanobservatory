import json
from pathlib import Path
import sys
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'scripts'))
import plastics as p


class MarineSamples(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data=p.validate(p.OUT)

    def test_reconcile_full_edition(self):
        meta=json.loads((p.OUT/'index.json').read_bytes())
        self.assertEqual(meta['count'],sum(p.EXPECTED.values()))
        self.assertEqual(meta['accessions'],96)
        self.assertEqual(meta['zeros'],7150)
        self.assertEqual(meta['canadian_pellets'],377)
        self.assertEqual(sum(None not in r[19:] for r in self.data['rows']),14869)

    def test_bad_unit_and_double_counted_pellet(self):
        r=dict.fromkeys(p.FIELDS)
        r.update(Medium='Ocean sediment',Symbology='Ocean Sediment',Unit='pieces/m3')
        with self.assertRaisesRegex(ValueError,'unit'):
            p.convert([r])
        r.update(Medium='Nurdle Patrol',Symbology='Nurdle Patrol',Unit='pieces/10 mins',
                 Microplastics_measurement=0,Standardized_Nurdle__Amount='20')
        with self.assertRaisesRegex(ValueError,'Ambiguous'):
            p.convert([r])

    def test_invalid_or_duplicate_sample(self):
        a=self.data['rows'][0]
        for k,v in [(0,'bad'),(1,'2026-04-31'),(2,91),(5,None),(5,float('nan')),(6,-1),(10,-1)]:
            b=a.copy()
            b[k]=v
            with self.assertRaises(ValueError):
                p.inspect(dict(self.data,rows=[b]))
        with self.assertRaisesRegex(ValueError,'Duplicate'):
            p.inspect(dict(self.data,rows=[a,a]))
