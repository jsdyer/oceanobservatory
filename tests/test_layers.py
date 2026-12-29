from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
from atlas import OUT
from layers import extract


class LayerExamples(unittest.TestCase):
    def test_cells_and_units(self):
        bundle = extract(OUT)
        self.assertEqual(len(bundle['periods']), 7)
        for site in bundle['sites'].values():
            for group in site['series'].values():
                self.assertEqual(set(group), {'0', '100', '500'})
                self.assertTrue(all(len(v) == 12 for v in group.values()))
        for key, z, march, august in [
                ('scotia', '100', [5940,10449], [20985,11887]),
                ('beaufort', '500', [-1540,720], [-641,722])]:
            layers = bundle['sites'][key]['series']['B5C2']
            self.assertEqual([layers[d][2] for d in ('0',z)], march)
            self.assertEqual([layers[d][7] for d in ('0',z)], august)
        self.assertEqual(bundle['sites']['breton']['series']['B5C2']['500'], [None]*12)
