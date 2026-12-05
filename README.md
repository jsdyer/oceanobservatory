# Ocean Observatory

Explore historical Ocean Networks Canada (ONC) instrument readings from the Pacific, Arctic and Atlantic. The 5 December 2026 capture covers 16 fixed deployments. This is a historical comparison with selected UTC windows. It does not track current conditions.

<!-- coolcode:guide -->
Compare saved oxygen ranges from shallow to deep, or choose a shared date. On 1 October 2026, try China Creek at 113 m and Barkley Canyon Axis at 983 m. Select a site for the timestamped readings, source CSV and deployment DOI. Where available, switch temperature between Celsius and kelvin. Different sites, dates and instruments can all affect the comparison.
<!-- /coolcode:guide -->

## Reading the samples

- Saanich Inlet Sill (73 m) and Patricia Bay (89 m) retain every row returned for their selected windows. Saanich observations stop on 31 January 2024 even though the query extends through 8 February. Patricia Bay covers 29 March through 28 April 2021. The original readings are preserved, with the full final UTC day now included.
- Each additional deployment shows a selected day. To keep high-frequency records practical to browse, the collector takes the first returned row in each occupied five-minute UTC interval, including any missing fields. Times are the actual timestamps. Ranges describe saved readings and can miss extremes. Daily means weight each reported sample equally. Use the original CSV link for all returned rows.
- Oxygen uses ONC's corrected field in mL/L. Source temperatures are in kelvin. Values are rounded to four decimals and Celsius display subtracts 273.15. Blank or NaN means unavailable. Zero is a reading. Some exports lack temperature entirely. No individual quality flags are available in these exports, so the checks cannot establish sensor accuracy.
- Each deployment links its ONC record, original query and DOI. Consult the [ONC data policy](https://www.oceannetworks.ca/data/data-policy/) when reusing data. Filtering and CSV creation run locally. Source links contact their publishers.
- The offline build publishes daily result pages under `/records/` and a project sitemap from the same saved data as the explorer.

## Expand or customize

In `scripts/collect.py`, append the numeric part of a public ONC scalar deployment ID, inclusive UTC start and end dates and the sampling interval in minutes to `DEPLOYMENTS`. Use zero for every returned row. Choose a distinct site name for each result route. Use bounded windows and review the instrument, reported location, units, returned time span and ranges. No token is required.

Run `python3 scripts/collect.py` to fetch metadata and data from ONC. It checks fixed coordinates and depth, DOI format, columns, units, numeric review bounds, ordered unique UTC timestamps and retention of prior readings before replacing the edition. Review exceptions against the publisher before changing these checks. Run `node --test tests/*.test.mjs`, `python3 -m unittest discover -s tests -v`, `python3 scripts/build.py` and `python3 tests/browser_smoke.py` with Playwright Chromium. Commit the reviewed capture and code on main for GitHub Actions to publish. Sync the guide and capture details in the CoolCode catalogue.
