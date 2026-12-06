# Ocean Observatory

Explore historical Ocean Networks Canada (ONC) instrument readings from the Pacific, Arctic and Atlantic. The 5 December 2026 capture covers 16 fixed deployments. This is a historical comparison with selected UTC windows. It does not track current conditions.

<!-- coolcode:guide -->
Start at Endeavour South, where the sensor recorded oxygen about every 40 minutes. Follow the line, tap a dot or use Highest and Lowest to inspect the exact values. Turn off Connect readings for dots alone. Share a selected reading or compare sites on a common date.
<!-- /coolcode:guide -->

## Following the dots

- [Endeavour South](https://coolcode.ca/oceanobservatory/?series=scalar_1217928&date=2026-05-01#inspect) has 36 readings on May 1, 2026. [China Creek](https://coolcode.ca/oceanobservatory/?series=scalar_1217325&date=2026-10-01&at=2026-10-01T07%3A15%3A00.878Z#inspect) shows the highest saved oxygen reading for October 1. Try switching to temperature at the same timestamp.
- Straight segments join consecutive reported values. They guide the eye and add no values to the table, ranges, daily means or CSV. Tapping the chart picks the nearest saved reading in time. The slider steps through actual readings. Lowest and Highest choose the earliest tied reading. The link preserves the selected UTC timestamp (`at`) and dots-only mode (`line=0`).
- A missing measurement breaks the line for that measurement. A time step more than 1.5 times the usual spacing also breaks it. We use the lower median of positive steps over the entire deployment window so a day filter cannot erase a break. Full exports use elapsed time. For thinned exports we measure steps between UTC sampling intervals because consecutive intervals can have readings at different offsets. All dots keep their original times. This is a display rule. The reason for a gap can be unknown.
- For example, [Strait of Georgia Central](https://coolcode.ca/oceanobservatory/?series=scalar_1218784&date=2026-10-01#inspect) has a break between 17:55 and 18:09 UTC on October 1, 2026. Endeavour South has wider but regular spacing, so its line stays connected.

## Reading the samples

- Saanich Inlet Sill (73 m) and Patricia Bay (89 m) retain every row returned for their selected windows. Saanich observations stop on 31 January 2024 even though the query extends through 8 February. Patricia Bay covers 29 March through 28 April 2021. The original readings are preserved, with the full final UTC day now included.
- Each additional deployment shows a selected day. To keep high-frequency records practical to browse, the collector takes the first returned row in each occupied five-minute UTC interval, including any missing fields. Times are the actual timestamps. Ranges describe saved readings and can miss extremes. Daily means weight each reported sample equally. Use the original CSV link for all returned rows.
- Oxygen uses ONC's corrected field in mL/L. Source temperatures are in kelvin. Values are rounded to four decimals and Celsius display subtracts 273.15. Blank or NaN means unavailable. Zero is a reading. Some exports lack temperature entirely. No individual quality flags are available in these exports, so the checks cannot establish sensor accuracy.
- Each deployment links its ONC record, original query and DOI. Consult the [ONC data policy](https://www.oceannetworks.ca/data/data-policy/) when reusing data. Filtering and CSV creation run locally. Source links contact their publishers.
- The offline build publishes daily result pages under `/records/` and a project sitemap from the same saved data as the explorer.

## Expand or customize

In `scripts/collect.py`, append the numeric part of a public ONC scalar deployment ID, inclusive UTC start and end dates and the sampling interval in minutes to `DEPLOYMENTS`. Use zero for every returned row. Choose a distinct site name for each result route. Use bounded windows and review the instrument, reported location, units, returned time span and ranges. No token is required.

Run `python3 scripts/collect.py` to fetch metadata and data from ONC. It checks fixed coordinates and depth, DOI format, columns, units, numeric review bounds, ordered unique UTC timestamps and retention of prior readings before replacing the edition. Review exceptions against the publisher before changing these checks. Run `node --test tests/*.test.mjs`, `python3 -m unittest discover -s tests -v`, `python3 scripts/build.py` and `python3 tests/browser_smoke.py` with Playwright Chromium. Commit the reviewed capture and code on main for GitHub Actions to publish. Sync the guide and capture details in the CoolCode catalogue.
