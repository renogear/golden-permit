"""Build public/authorities.json: every U.S. permit office in the Census Bureau's Building Permits Survey.

Source: https://www2.census.gov/econ/bps/Place/Combined%20Regions/pl26MMc.txt (monthly place files, current-year
cumulative). Rows are [name, state, new single-family units, two-family units] summed over the months given,
sorted by single-family units, most first (ties by state, then name).

  python3 scripts/build_authorities.py DIR_WITH_pl26MMc.txt > public/authorities.json

Download the monthly files yourself into DIR (Jan-Oct 2026 for the current list). Files that are HTML error
pages (the Nov/Dec 2025 links were) are skipped.
"""
import csv, json, os, sys

FIPS = {1:'AL',2:'AK',4:'AZ',5:'AR',6:'CA',8:'CO',9:'CT',10:'DE',11:'DC',12:'FL',13:'GA',15:'HI',16:'ID',17:'IL',18:'IN',19:'IA',20:'KS',21:'KY',22:'LA',23:'ME',24:'MD',25:'MA',26:'MI',27:'MN',28:'MS',29:'MO',30:'MT',31:'NE',32:'NV',33:'NH',34:'NJ',35:'NM',36:'NY',37:'NC',38:'ND',39:'OH',40:'OK',41:'OR',42:'PA',44:'RI',45:'SC',46:'SD',47:'TN',48:'TX',49:'UT',50:'VT',51:'VA',53:'WA',54:'WV',55:'WI',56:'WY'}

def main(d):
    offices = {}
    for f in sorted(os.listdir(d)):
        if not (f.startswith('pl') and f.endswith('c.txt')): continue
        raw = open(os.path.join(d, f), encoding='utf-8-sig', errors='replace').read()
        if raw.lstrip().startswith('<'): continue  # an error page, not data
        for row in csv.reader(raw.splitlines()[3:]):
            if len(row) < 22 or not row[1].strip().isdigit(): continue
            st = FIPS.get(int(row[1]))
            if not st: continue
            key = (row[1].strip().zfill(2), row[2].strip().zfill(6))
            o = offices.setdefault(key, {'n': row[16].strip(), 's': st, 'u1': 0, 'u2': 0})
            o['u1'] += int(row[18] or 0)
            o['u2'] += int(row[21] or 0)
    out = sorted(([o['n'], o['s'], o['u1'], o['u2']] for o in offices.values()), key=lambda r: (-r[2], r[1], r[0]))
    json.dump(out, sys.stdout, separators=(',', ':'), ensure_ascii=False)

if __name__ == '__main__':
    main(sys.argv[1])
