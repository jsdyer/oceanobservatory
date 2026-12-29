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
        high_time, high_value = max(oxygen, key=lambda value: value[1])
        site, depth = deployment["name"], f'{deployment["depth"]:g}'
        title = f"Dissolved oxygen at {site}, {depth} m depth ({first})"
        intro = (f"The saved {site} sample contains {len(oxygen):,} corrected oxygen readings from {first} to {last} UTC. "
                 f"They ranged from {display(low_value)} to {display(high_value)} mL/L.")
        days = defaultdict(list)
        for timestamp, value in oxygen:
            days[timestamp[:10]].append(value)
        rows = ((date, len(values), display(min(values)), display(mean(values)), display(max(values))) for date, values in sorted(days.items()))
        def observation(when, label, value):
            params = urlencode(dict(series=deployment['id'], date=when[:10], at=when))
            return link(tool['url'] + '?' + params + '#inspect', f'{label} · {display(value)} mL/L · {when[:10]} at {when[11:19]} UTC')
        body = '<p>' + observation(low_time, 'Lowest', low_value) + '<br>' + observation(high_time, 'Highest', high_value) + '</p>'
        body += table("Corrected dissolved oxygen by date", ("Date UTC", "Readings", "Min mL/L", "Sample mean mL/L", "Max mL/L"), rows)
        if deployment["minutes"]:
            body += (f'<p>The sample keeps the first row in each occupied {deployment["minutes"]}-minute UTC interval '
                     f'from {deployment["sourceRows"]:,} source rows. Short peaks can be missed. The mean weights each saved reading equally.</p>')
        else:
            body += '<p>All returned rows are included. The mean weights each available reading equally.</p>'
        body += (f'<p>Ocean Networks Canada instrument {escape(deployment["instrument"])}. The sample uses the corrected oxygen field from ERDDAP. '
                 'Individual quality flags are not provided in this export. A missing day has no usable observations in this capture.</p>')
        body += '<p>' + link(tool["url"] + "?" + urlencode({"series": deployment["id"], "date": low_time[:10], "at": low_time}) + "#inspect", "Inspect the lowest-reading day") + ' · ' + link(deployment["raw"], "Original CSV") + " · " + link(deployment["source"], "Ocean Networks Canada ERDDAP source") + ' · ' + link("https://doi.org/" + deployment["doi"], "Cite this deployment") + '</p>'
        body += '<p>' + link("/tidereceipt/", "Compare separate Canadian tide gauge observations and predictions") + '</p>'
        records.append((slug(site), title, title, intro, body))
    publish(stage, tool, "records", "Canadian dissolved oxygen deployment summaries",
            "Compare saved oxygen measurements by deployment, depth and date. Samples span different years and depths. Each summary identifies the dates and source.", records)
