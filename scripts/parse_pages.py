"""Parse saved NCE4 lesson pages into raw/lessons_raw.json."""
import html, json, re, sys
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(sys.argv[1])

class Text(HTMLParser):
    def __init__(self):
        super().__init__(); self.out=[]; self.on=False; self.depth=0; self.audio=[]
    def handle_starttag(self, tag, attrs):
        a=dict(attrs)
        if tag=='div' and 'gh-content' in (a.get('class') or ''): self.on=True; self.depth=0
        if not self.on: return
        if tag=='div': self.depth+=1
        if tag=='source' and a.get('src','').endswith('.mp3'): self.audio.append(a['src'])
        if tag in ('br',): self.out.append('\n')
        if tag in ('p','h1','h2','h3','h4','li','figcaption','div'): self.out.append('\n\n')
    def handle_endtag(self, tag):
        if not self.on: return
        if tag=='div':
            self.depth-=1
            if self.depth<=0: self.on=False
        if tag in ('p','h1','h2','h3','h4','li','figcaption'): self.out.append('\n\n')
    def handle_data(self, d):
        if self.on: self.out.append(d)

lessons=[]
for f in sorted((ROOT/'raw/html').glob('nce4_*.html')):
    h=f.read_text()
    n=int(re.search(r'nce4_(\d+)',f.name).group(1))
    title=html.unescape(re.search(r'<title>(.*?)</title>',h,re.S).group(1)).strip()
    p=Text(); p.feed(h)
    txt=''.join(p.out).replace('\xa0',' ')
    txt=re.sub(r'[ \t]+\n','\n',txt); txt=re.sub(r'\n{3,}','\n\n',txt)
    lessons.append({'n':n,'title':title,'audio':p.audio,'text':txt.strip()})
(ROOT/'raw/lessons_raw.json').write_text(json.dumps(lessons,ensure_ascii=False,indent=1))
print(len(lessons), sum(1 for l in lessons if len(l['audio'])==2))
