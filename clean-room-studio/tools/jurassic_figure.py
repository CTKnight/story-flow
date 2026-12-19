"""Typeset the original xkcd panel and the two studio exports on one page."""
from base64 import b64encode
from hashlib import sha256
from pathlib import Path
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'artifacts'
PUBLIC = ROOT / 'public' / 'comparisons'
PUBLIC.mkdir(exist_ok=True)
NS = 'http://www.w3.org/2000/svg'
XLINK = 'http://www.w3.org/1999/xlink'
COMIC = 'https://xkcd.com/657/'
LICENSE = 'https://creativecommons.org/licenses/by-nc/2.5/'
ET.register_namespace('', NS)
ET.register_namespace('xlink', XLINK)
INK, RED, DIM, RULE = '#22272B', '#E03032', '#54616A', '#D7DEE1'
page = ET.Element('svg', {'width':'1550','height':'1680','viewBox':'0 0 1550 1680',
                          'font-family':'Liberation Sans, Arial, sans-serif'})
ET.SubElement(page, 'title').text = 'Jurassic Park · The xkcd original and two reconstructed layouts'
ET.SubElement(page, 'desc').text = (
    f'Jurassic Park panel from Movie Narrative Charts by Randall Munroe, xkcd #657, '
    f'{COMIC} CC BY-NC 2.5 {LICENSE} Panel shown in isolation. '
    'The two lower charts are independent reconstructions.'
)
ET.SubElement(page, 'rect', width='1550',height='1680',fill='white')


def text(x, y, string, size, weight=400, fill=INK, anchor='start'):
    item = ET.SubElement(page,'text',{'x':str(x),'y':str(y),'fill':fill,'font-size':str(size),
                                      'font-weight':str(weight),'text-anchor':anchor})
    item.text = string
    return item


def path(d, color, width=1):
    return ET.SubElement(page,'path',{'d':d,'stroke':color,'stroke-width':str(width),
                                      'fill':'none','stroke-linecap':'round'})

def source_panel():
    # Keep the original file intact. The viewport exposes the complete bottom-left
    # panel, with its hand lettering, borders and original aspect ratio.
    original = (ROOT / 'references/movie_narrative_charts_large.png').read_bytes()
    if sha256(original).hexdigest() != '6ae4d073fa930dc5d7fa611cdfdde0b94e735f2992a885703e406346f2e7220e':
        raise ValueError('Expected the official 3274 × 2067 large edition of xkcd #657')
    text(60,157,'01',18,700,RED)
    text(100,157,'Original drawing',22,700)
    text(305,157,'xkcd #657',17,500,DIM)
    text(1490,156,'Randall Munroe     /     Movie Narrative Charts     /     2009',16,500,DIM,'end')
    scale = 1430 / 1238
    viewport = ET.SubElement(page,'g',transform=f'translate(60 181) scale({scale})')
    clip = ET.SubElement(ET.SubElement(viewport,'defs'),'clipPath',id='jurassic-panel')
    ET.SubElement(clip,'rect',x='0',y='0',width='1238',height='326')
    link = ET.SubElement(viewport,'g',{'clip-path':'url(#jurassic-panel)'})
    ET.SubElement(link,'image',{
        'id':'xkcd-657', 'x':'0','y':'-1741','width':'3274','height':'2067',
        f'{{{XLINK}}}href':'data:image/png;base64,'+b64encode(original).decode('ascii')
    })
    text(60,585,'Jurassic Park panel from xkcd.com/657/. The original lettering and proportions are preserved.',14,400,DIM)
    text(1490,585,'CC BY-NC 2.5    /    creativecommons.org/licenses/by-nc/2.5/',14,400,DIM,'end')
    path('M60 608 H1490', RULE)


def section(name, n, heading, subtitle, description, top, center, low, high):
    text(60,top,n,18,700,RED)
    text(100,top,heading,22,700)
    text(305,top,subtitle,17,500,DIM)
    text(1490,top-1,description,16,400,DIM,'end')
    source = (OUT / f'jurassic-{name}.svg').read_text().replace('pause-',f'pause-{name}-')
    root = ET.fromstring(source)
    left, _, width, _ = map(float, root.get('viewBox').split())
    sx = 1430/width
    group = ET.SubElement(page,'g',transform=f'translate(60 {center}) scale({sx} 1) translate({-left} 0)')
    for el in root.iter():
        if el.tag == f'{{{NS}}}path' and el.get('vector-effect') == 'non-scaling-stroke':
            x = el.get('d').split(' ')[0]
            el.set('d', f'{x} {low-18} V{high+18}')
        if el.tag == f'{{{NS}}}text':
            if el.get('data-export'):
                el.set('y',str(top+42-center))
                el.set('font-size','14')
                el.set('font-weight','500')
                el.set('fill',DIM)
            elif el.attrib.pop('dominant-baseline',None):
                y = float(el.get('y','0'))
                el.set('y',str(y+float(el.get('font-size'))*.35))
                el.set('font-weight','700')
                if not el.get('data-note'):
                    el.set('font-family','Liberation Sans, sans-serif')
    for child in root:
        if child.tag == f'{{{NS}}}g' or child.get('data-highlight'):
            group.append(child)


text(60,42,'MOVIE NARRATIVE CHARTS    /    1993',15,700,RED).set('letter-spacing','2')
text(58,91,'Jurassic Park',38,700)
text(334,89,'The xkcd original and two reconstructions',17,400,DIM)
for x,color,label in [(742,INK,'Human'),(855,RED,'Dinosaur')]:
    path(f'M{x} 74 h27',color,3)
    text(x+38,80,label,16)
path('M1009 65 l2 5 5 -3 -3 5 6 2 -6 2 3 5 -5 -3 -2 5 -2 -5 -5 3 3 -5 -6 -2 6 -2 -3 -5 5 3 Z',INK,1.4)
text(1028,80,'Injury',16)
for x,fill,label in [(1103,INK,'Death'),(1198,'white','Lock / escape')]:
    ET.SubElement(page,'circle',cx=str(x),cy='74',r='5',fill=fill,stroke=INK,**{'stroke-width':'2'})
    text(x+16,80,label,16)
path('M1358 74 h36', RED,2.4).set('stroke-dasharray','1.4 4')
text(1406,80,'Trapped',16)
path('M60 118 H1490',INK,1.4)
source_panel()
section('istoryline','02','Authored layout','iStoryline',
        'The raptors flank the group. When T. rex intervenes, the survivors regroup at the bottom.',647,965,-240,240)
path('M60 1240 H1490',RULE)
section('storyflow','03','Automatic layout','StoryFlow',
        'With the same scene data, the automatic layout places both raptors on one side of the group.',1281,1488,-131,122)
path('M60 1641 H1490',RULE)
text(60,1667,'Both reconstructions use 14 tracks, 32 intervals and 9 chapters. Compare events in sequence. Their spacing varies by chart.',14,400,DIM)
text(1490,1667,'Sources   /   StoryFlow, Fig. 11    ·    iStoryline, Fig. 1 and §5',14,400,DIM,'end')
for directory in (OUT, PUBLIC):
    ET.ElementTree(page).write(directory / 'jurassic-xkcd.svg', encoding='utf-8',xml_declaration=True)
