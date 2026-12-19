"""Build a clean-room, editable scene table from the published Jurassic Park case.

Times are normalized narrative beats, not film timecodes. Slot preferences represent
the desired vertical positions of *groups*, never sampled path coordinates.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BLACK, RED = '#22272B', '#E03032'
# Short codes are local to the scene notes below.
cast = {
    'T': ('trex','T. rex','T-REX'), 'a':('raptor1','Raptor 1','RAPTOR 1'),
    'b':('raptor2','Raptor 2','RAPTOR 2'), 'c':('raptor3','Raptor 3','RAPTOR 3'),
    'I':('malcolm','Ian Malcolm','MALCOLM'), 'G':('grant','Alan Grant','GRANT'),
    'E':('sattler','Ellie Sattler','SATTLER'), 'D':('gennaro','Donald Gennaro','GENNARO'),
    'H':('hammond','John Hammond','HAMMOND'), 'M':('muldoon','Robert Muldoon','MULDOON'),
    'A':('arnold','Ray Arnold','ARNOLD'), 'N':('nedry','Dennis Nedry','NEDRY'),
    'K':('kids','Lex and Tim','KIDS'), 'F':('dilophosaurus','Dilophosaurus','DILOPHOSAURUS')
}
# Time, story beat, preferred row and members per interaction. Events may
# change group position or membership. Leading code is the upper member.
beats = [
 (0, 'Field research', '3T 12abc 17I 21GE 30DH 32MAN'),
 (38, 'Gennaro arrives', '3T 12abc 17ID 21GE 31H 33MAN'),
 (64, 'Hammond invites the scientists', '3T 12abc 18ID 21GEH 33MAN'),
 (95, 'The children arrive', '3T 12abc 19ID 21GEH 30K 33MAN'),
 (145, 'Landing on Isla Nublar', '3T 12abc 25IDGEH 31K 33MAN'),
 (185, 'Lab tour', '3T 12abc 18IDGEH 31K 33MAN'),
 (220, 'Meeting at the visitor center', '3T 12abc 18IDGEH 24KM 33AN'),
 (245, 'Park tour', '3T 12abc 18IDGEK 25H 28M 33AN'),
 (282, 'Nedry shuts down security', '3T 12abc 18IDGEK 27HM 33A 40N'),
 (325, 'Examining the Triceratops', '3T 12abc 18IDGK 25E 31HM 33A 40N'),
 (363, 'The fence fails', '3T 14abc 18IDGK 29E 31HM 33A 40N'),
 (386, 'T. rex attacks the cars', '3TIDGK 14abc 29E 31HM 33A 40N'),
 (423, 'Grant rescues the children', '0GK 3T 6I 14abc 28EM 32HA 40N'),
 (457, 'The rescue team arrives', '0GK 3T 6IEM 14abc 32HA 40N'),
 (478, 'T. rex chases the Jeep', '0GK 5TIEM 14abc 32HA 39FN'),
 (506, 'Out of danger', '0GK 3T 6IEM 14abc 32HA'),
 (531, 'Gallimimus herd', '3TGK 13ab 17c 29IEM 32HA'),
 (563, 'System reboot', '3T 5GK 13ab 17c 29IEM 32HA'),
 (590, 'Heading to the maintenance shed', '3T 8GK 13ab 20cA 29IEM 32H'),
 (633, 'Crossing the electric fence', '3T 9KG 13ab 20cA 28EM 31IH'),
 (662, 'Arnold is killed', '3T 9KG 13ab 22cE 26M 31IH'),
 (680, 'Muldoon is ambushed', '3T 9KG 13abM 22cE 31IH'),
 (704, 'Locking the shed', '3T 9K 13ab 18G 22cE 31IH'),
 (738, 'Kitchen chase', '3T 13aKb 21GE 23.5c 31IH'),
 (772, 'A raptor is trapped in the freezer', '3T 13aKb 21GE 24c 31IH'),
 (797, 'Leaving the kitchen', '3T 13a 17K 21GE 24c 31IH'),
 (828, 'The third raptor escapes', '3T 13a 17K 19E 21G 26c 31IH'),
 (860, 'Surrounded by raptors', '3T 13a 20KGE 26c 31IH'),
 (895, 'Retreat to the lobby', '3T 18aKGEc 31IH'),
 (920, 'T. rex intervenes', '17TaKGEc 31IH'),
 (941, 'The raptors are killed', '10T 19KGE 31IH'),
 (960, 'Helicopter evacuation', '10T 28KGEIH')
]
chapters = {0:'Invitation',95:'Arrival',220:'Tour',363:'Attack',506:'Escape',590:'Reboot',738:'Kitchen',860:'Lobby',960:'Exit'}
line_ends={'D','N','M','A','a','c'}
def build():
    actors = []
    for k,(code,name,short) in cast.items():
        actor=dict(id=code,name=name,shortName=short,color=RED if k in 'TabcF' else BLACK)
        if k in line_ends: actor['endMark']='solid'
        if k=='b': actor['endMark']='open'
        if k=='I': actor['injuryAt']=406
        if k=='c': actor['interruption']={'start':704,'end':828}
        actors.append(actor)
    intervals, sessions, slots=[],[],{}
    rank='TIGEKDHMANcabF'
    for i,(t,name,grouping) in enumerate(beats):
        end=beats[i+1][0] if i+1<len(beats) else 1000
        span=dict(id=f't{i+1:02}',name=name,start=t,end=end)
        if t in chapters: span['chapter']=chapters[t]
        intervals.append(span)
        groups=[]
        for item in grouping.split():
            chars=item.lstrip('0123456789.')
            slot=float(item[:-len(chars)])
            groups.append((chars,slot))
        # Start the automatic baseline in deterministic cast order.
        for chars,slot in sorted(groups,key=lambda group:min(rank.index(ch) for ch in group[0])):
            ids=[cast[ch][0] for ch in chars]
            sid=f"t{i+1:02}-{ids[0]}"
            sessions.append(dict(id=sid,name=name,locationId='island',actorIds=ids,start=t,end=end))
            slots[sid]=slot-20
    story=dict(actors=actors,locations=[dict(id='island',name='Isla Nublar',parentId=None)],
               intervals=intervals,sessions=sessions)
    # Remind readers which line they are following after a large vertical move.
    repeats={'T':[316,705], 'G':[275,662], 'I':[486,794], 'E':[486],
             'M':[494], 'A':[450], 'K':[675], 'H':[731], 'c':[626]}
    edits=[dict(id='blocking',type='placement',slots=slots,
                nameTimes={cast[ch][0]:times for ch,times in repeats.items()})]
    def label(key,text,time,row,event,character):
        session=next(s for s in sessions if s['start']==event and cast[character][0] in s['actorIds'])
        edits.append(dict(id=key,type='label',text=text,sessionId=session['id'],
                          anchor=dict(type='point',time=time,y=(row-20)*12),size=13,color='#32383C'))
    label('attack','Attack on cars',370,0.7,386,'D')
    label('chase','Faster!',491,10.9,478,'E')
    label('flock','Gallimimus',575,0.35,531,'G')
    label('nedry-eaten','Nedry killed',554,40,478,'N')
    label('shed','Shed',628,23.5,633,'A')
    label('clever','“Clever girl”',648,11.43,680,'M')
    label('locked','Locked in',715,25.4,704,'c')
    label('kitchen','Kitchen chase',793,10.95,738,'K')
    label('freezer','Locked up',761,16.9,772,'b')
    label('escape','Escape',805,27.5,828,'c')
    label('hall','Visitor Center',992,16.7,920,'T')
    return dict(title='Jurassic Park',version=1,format='storyline-design-example',
                source='Independent reconstruction of the 1993 film based on StoryFlow Fig. 11 and iStoryline Fig. 1 and §5. Times denote narrative positions. The scene data and timing are estimates.',
                story=story,settings=dict(baseLineWidth=2,innerGapFactor=6,outerGapMinFactor=8,
                presentation='print'),edits=edits)

if __name__=='__main__':
    path=ROOT/'examples/jurassic-park.json'
    path.write_text(json.dumps(build(),ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
