import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from collect import DEPLOYMENTS, parse_rows


class CollectionTests(unittest.TestCase):
    header = "time,oxygen_corrected,temperature\nUTC,ml/l,K\n"
    day = "2026-10-01"

    def parse(self, body):
        return parse_rows(self.header + body, self.day, self.day, 5, "temperature")

    def test_keeps_first_actual_row_in_occupied_bins_and_includes_end_day(self):
        rows, count = self.parse("2026-10-01T00:00:08Z,0,NaN\n2026-10-01T00:03:01Z,3,280\n2026-10-01T23:59:59Z,,281")
        self.assertEqual(count, 3)
        self.assertEqual(rows, [["2026-10-01T00:00:08Z", [0, None]], ["2026-10-01T23:59:59Z", [None,281]]])

    def test_source_field_case_is_preserved(self):
        raw = self.header.replace("temperature", "Temperature") + "2026-10-01T00:00:08Z,1,280"
        rows, _ = parse_rows(raw, self.day, self.day, 5, "Temperature")
        self.assertEqual(rows[0][1], [1, 280])

    def test_rejects_wrong_unit_invalid_values_and_duplicate_or_outside_time(self):
        good = "2026-10-01T00:00:08Z,2,280\n"
        for body in [good * 2, good + good.replace("10-01", "10-02"), good.replace("280", "9"),
                     good.replace(",2,", ",bad,"), good.replace(",2,", ",NaN,"), good.replace("Z", "")]:
            with self.assertRaises(ValueError):
                self.parse(body)
        self.header = self.header.replace("ml/l", "mg/l")
        with self.assertRaises(ValueError):
            self.parse(good)

    def test_edition_matches_windows_and_never_invents_temperature(self):
        series = json.loads((ROOT / "web/data/series.json").read_text())["series"]
        self.assertEqual([(s["id"], s["start"], s["end"], s["minutes"]) for s in series],
                         [("scalar_" + key, start, end, minutes) for key, start, end, minutes in DEPLOYMENTS])
        for item in series:
            self.assertIn(item["id"] + ".csv?", item["raw"])
            times = [t for t, values in item["rows"]]
            self.assertEqual(times, sorted(set(times)))
            self.assertLessEqual(len(times), item["sourceRows"])
            self.assertTrue(all(len(values) == len(item["columns"]) for t, values in item["rows"]))
        by_id = {s["id"]: s for s in series}
        self.assertEqual(by_id["scalar_1214149"]["rows"][-1][0][:10], "2024-01-31")
        self.assertTrue(all(v[1] is None for t, v in by_id["scalar_1218309"]["rows"]))
