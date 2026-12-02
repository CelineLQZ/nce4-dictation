import json, sys
L = json.load(open(sys.argv[1] + '/data/lessons.json'))
bad = []
for l in L:
    for acc in l['audio']:
        S = l['sentences']
        for k, s in enumerate(S):
            a, b = s['t'][acc]
            words = len(s['en'].split())
            rate = words / max(b - a, 0.01)
            if b - a < 0.8 or rate > 5 or rate < 0.8:
                bad.append((l['n'], acc, k, a, b, words, s['en'][:50]))
for x in bad: print(x)
print(len(bad), 'suspicious')
