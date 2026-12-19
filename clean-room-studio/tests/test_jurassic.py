"""Story, layout and publication checks for the reconstructed case."""
import base64
import hashlib
import json
import re
from xml.etree import ElementTree

import pytest

from backend.project import InputError, validate_project
from backend.solver import layout
from tools.jurassic import ROOT, build


def solve(p):
    data = validate_project(p)
    return layout(data['story'], data['edits'], data['settings'])


def test_editable_source_matches_story_table():
    project = json.loads((ROOT / 'examples/jurassic-park.json').read_text())
    assert validate_project(project) == build()
    story = project['story']
    assert (len(story['actors']), len(story['intervals']), len(story['sessions'])) == (14, 32, 171)
    assert sum('chapter' in t for t in story['intervals']) == 9
    assert set(project['edits'][0]['slots']) == {s['id'] for s in story['sessions']}


def test_sample_labels_match_the_english_comparison():
    project = build()
    assert project['title'] == 'Jurassic Park'
    sheet = (ROOT / 'public/comparisons/jurassic-xkcd.svg').read_text(encoding='utf-8')
    # This checks the English examples only. Any language is valid for imported stories.
    for source in [sheet, json.dumps(project, ensure_ascii=False)]:
        assert not re.search(r'[\u3400-\u9fff]', source)
    chart = ElementTree.fromstring(sheet)
    labels = {item.get('data-note'): item.text for item in chart.findall('.//*[@data-note]')}
    assert labels == {e['id']: e['text'] for e in project['edits'] if e['type'] == 'label'}
    assert labels['hall'] == 'Visitor Center'
    assert len(chart.findall('.//*[@data-track]')) == 28


def test_xkcd_artwork_is_byte_identical_to_the_official_png():
    chart = ElementTree.parse(ROOT / 'public/comparisons/jurassic-xkcd.svg')
    artwork = chart.find('.//*[@id="xkcd-657"]')
    uri = artwork.get('{http://www.w3.org/1999/xlink}href')
    assert uri.startswith('data:image/png;base64,')
    original = (ROOT / 'references/movie_narrative_charts_large.png').read_bytes()
    assert hashlib.sha256(original).hexdigest() == '6ae4d073fa930dc5d7fa611cdfdde0b94e735f2992a885703e406346f2e7220e'
    assert base64.b64decode(uri.split(',', 1)[1], validate=True) == original
    assert 'Randall Munroe' in ''.join(chart.getroot().itertext())
    assert 'CC BY-NC 2.5' in ''.join(chart.getroot().itertext())


def test_attack_kitchen_trap_and_escape():
    project = build()
    result = solve(project)
    rows = {t['start']: row for t, row in zip(project['story']['intervals'], result['y'])}
    assert rows[386]['trex'] < rows[386]['malcolm'] < rows[386]['gennaro']
    assert rows[423]['kids'] < rows[423]['trex'] < rows[423]['malcolm']
    assert rows[772]['raptor1'] < rows[772]['kids'] < rows[772]['raptor2']
    for t in [895, 920]:
        row = rows[t]
        assert row['raptor1'] < row['kids'] < row['grant'] < row['sattler'] < row['raptor3']
    assert rows[920]['trex'] < rows[920]['raptor1']
    assert set(rows[960]) == {'trex', 'grant', 'sattler', 'kids', 'malcolm', 'hammond'}
    assert rows[960]['kids'] - rows[960]['trex'] > 150
    for actor, end in [('gennaro', 423), ('nedry', 506), ('arnold', 662), ('muldoon', 704),
                       ('raptor2', 797), ('raptor1', 941), ('raptor3', 941)]:
        assert all(actor not in row for t, row in rows.items() if t >= end)


def test_placement_layer_and_manual_changes_are_reversible():
    p = build()
    placed = solve(p)
    p['edits'][0]['enabled'] = False
    auto = solve(p)
    assert auto['y'] == solve({**p, 'edits': []})['y']
    assert auto['order'] != placed['order']
    assert auto['metrics']['crossings'] < placed['metrics']['crossings']
    p['edits'][0]['enabled'] = True
    p['edits'].append({'id': 'group', 'type': 'bundle', 'sessionId': 't30-trex'})
    row = solve(p)['y'][29]
    assert row['trex'] == row['grant'] == row['raptor3']
    p['edits'].pop()
    assert solve(p)['y'] == placed['y']


@pytest.mark.parametrize('bad', ['unplaced', 'interruption', 'injury'])
def test_invalid_annotations_and_scene_constraints(bad):
    p = build()
    actors = {a['id']: a for a in p['story']['actors']}
    if bad == 'unplaced':
        p['edits'][0]['slots'].popitem()
    elif bad == 'interruption':
        actors['raptor3']['interruption']['end'] = 600
    else:
        actors['malcolm']['injuryAt'] = 1100
    with pytest.raises(InputError):
        validate_project(p)
