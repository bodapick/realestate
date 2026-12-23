"""Shared price statistics for two independent snapshots of descending contracts."""
from collections import defaultdict
from statistics import median


def rank_rows(i, t, trades, months):
    starts = [int(months[-n]) * 100 for n in (3, 6, 12)]
    groups = defaultdict(list)
    for day, area, price, *_ in trades:
        if day < starts[-1]:
            break
        row = (day, area, price)
        groups[-1].append(row)
        groups[int(area)].append(row)
    for band, group in groups.items():
        values = []
        for first in starts:
            now = [r for r in group if r[0] >= first]
            if not now:
                values.append(None)
                continue
            mid = median(r[2] for r in now)
            change = None
            if first == starts[1] and band >= 0 and len(now) >= 3 and len(group)-len(now) >= 3:
                previous = median(r[2] for r in group if r[0] < first)
                change = round(10000*(mid/previous-1))
            values.append([len(now), mid, max(r[2] for r in now),
                           round(median(r[2]*3.3/r[1] for r in now)), change])
        yield [i, t, band, *group[0], *values]
