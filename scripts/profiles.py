"""Publish oxygen and temperature deployment results with their original ONC citations."""
from collections import defaultdict
from html import escape
import json
from statistics import mean
from urllib.parse import urlencode

from result_pages import link, publish, slug, table


def display(value):
    return f"{value:.3f}"


def publish_profiles(stage, tool):
    edition = json.loads((stage / "data/series.json").read_text())
    records = []
    for deployment in edition["series"]:
        oxygen = [(when, values[0]) for when, values in deployment["rows"] if isinstance(values[0], (int, float))]
        if not oxygen:
            continue
        first, last = oxygen[0][0][:10], oxygen[-1][0][:10]
        low_time, low_value = min(oxygen, key=lambda value: value[1])
        _, high_value = max(oxygen, key=lambda value: value[1])
        site, depth = deployment["name"], deployment["depth"]
        title = f"Dissolved oxygen at {site}, {depth} m depth"
        intro = (f"The saved {site} sample contains {len(oxygen):,} corrected oxygen readings from {first} to {last} UTC. "
                 f"They ranged from {display(low_value)} to {display(high_value)} mL/L.")
        days = defaultdict(list)
        for timestamp, value in oxygen:
            days[timestamp[:10]].append(value)
        rows = ((date, len(values), display(min(values)), display(mean(values)), display(max(values))) for date, values in sorted(days.items()))
        body = table("Corrected dissolved oxygen by date", ("Date UTC", "Readings", "Min mL/L", "Sample mean mL/L", "Max mL/L"), rows)
        body += (f'<p>Ocean Networks Canada instrument {escape(deployment["instrument"])}. The sample uses the corrected oxygen field from ERDDAP. '
                 'Individual quality flags are not provided in this export. A missing day has no usable observations in this capture.</p>')
        body += '<p>' + link(tool["url"] + "?" + urlencode({"series": deployment["id"], "date": low_time[:10]}), "Inspect the lowest-reading day and its water temperature") + ' · ' + link(deployment["source"], "Ocean Networks Canada ERDDAP source") + ' · ' + link("https://doi.org/" + deployment["doi"], "Cite this deployment") + '</p>'
        body += '<p>' + link("/tidereceipt/", "Compare separate Canadian tide gauge observations and predictions") + '</p>'
        records.append((slug(site), title, title, intro, body))
    publish(stage, tool, "records", "Saanich Inlet dissolved oxygen deployment summaries",
            "Compare saved oxygen measurements by deployment, depth and date. The available deployments come from different years and depths.", records)
