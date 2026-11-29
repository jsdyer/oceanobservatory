# Ocean Observatory

Explore corrected dissolved oxygen and water temperature from two Ocean Networks Canada deployments in Saanich Inlet. Inspect depth, time, source citation and the original measurements.

<!-- coolcode:guide -->
Start at Saanich Inlet Sill (73 m), choose a January 2024 date, then switch between oxygen and temperature. Patricia Bay (89 m) offers a different historical deployment and its own DOI. Each chart plots the original observation times and keeps missing readings out of the range.
Read daily oxygen ranges for the two Ocean Networks Canada deployments.
<!-- /coolcode:guide -->

First edition sources are [Saanich Inlet Sill, DOI 10.34943/132ebdee-d25b-4ee5-825f-d8fb9edf3c20](https://doi.org/10.34943/132ebdee-d25b-4ee5-825f-d8fb9edf3c20) and [Patricia Bay, DOI 10.34943/63597526-0b16-4079-9e28-56a1f3b22355](https://doi.org/10.34943/63597526-0b16-4079-9e28-56a1f3b22355). The public ERDDAP subsets cover 2024-01-10 through 2024-02-08 and 2021-03-29 through 2021-04-28 UTC respectively. The source’s corrected oxygen and Kelvin measurements are rounded to four decimals. Individual quality flags are unavailable in these public ERDDAP files. See the [Ocean Networks Canada data policy](https://www.oceannetworks.ca/data/data-policy/) for attribution and conditions.

## Expand or customize

Choose a public tabledap deployment with the same columns and units, add its ID, DOI and date interval to `DEPLOYMENTS` in `scripts/collect.py`, then run `python3 scripts/collect.py`. The first edition needs no ONC token. Run `node --test tests/*.test.mjs`, `python3 -m unittest discover -s tests -v` and `python3 scripts/build.py`. GitHub Actions publishes the checked-in capture. Date and metric filters run in the browser.

The offline build also publishes `/records/` and a project sitemap from the same saved data used by the browser. The index links to each reported result, the source and a preselected explorer.
