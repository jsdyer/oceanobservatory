import datetime
from pathlib import Path
import tempfile
import unittest

from scripts import marine


class MarineTest(unittest.TestCase):
    def test_merge_across_years_and_reject_truncated_frame(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            frames = {'2025-12': bytes(marine.FRAME)}
            today = datetime.date(2026, 3, 2)
            marine.save(root, frames, today)
            more = marine.read_archive(root)
            more.update({'2026-01': b'A' * marine.FRAME, '2026-02': b'B' * marine.FRAME})
            marine.save(root, more, today)
            self.assertEqual(marine.read_archive(root), more)
            self.assertEqual(more['2025-12'], frames['2025-12'])
            with self.assertRaises(ValueError):
                marine.save(root, {'2026-02': b'a'}, today)
            self.assertEqual(marine.read_archive(root), more)
