"""Check story recovery, comparison, and exported SVG in a real studio session."""
import os
import re
import shutil
from pathlib import Path
from xml.etree import ElementTree as ET
from playwright.sync_api import sync_playwright,expect
ROOT = Path(__file__).resolve().parents[1]
URL = os.environ.get('STORY_URL','http://127.0.0.1:3000')
out = ROOT/'artifacts'
out.mkdir(exist_ok=True)

def exercise(b):
    page=b.new_page(viewport={"width":1440,"height":900})
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_default_timeout(6500)
    def loaded():
        expect(page.locator(".autosave")).to_have_text("Saved")
        expect(page.locator("[data-track]")).to_have_count(14)
        page.mouse.move(10,10)
        assert not errors,errors
    def save(name):
        page.get_by_role('button',name='Export',exact=True).click()
        with page.expect_download() as dl:
            page.get_by_role('button',name='Export SVG',exact=True).click()
        dl.value.save_as(out/name)
        svg=ET.parse(out/name)
        assert len(svg.findall(".//*[@data-track]"))==14
        contents=(out/name).read_text()
        assert 'NaN' not in contents
        assert not re.search(r'[\u3400-\u9fff]', contents), f'Untranslated label in {name}'
        return svg
    page.goto(URL+'/?example=jurassic-park')
    loaded()
    page.screenshot(path=out/'jurassic-studio.png')
    expect(page.locator('[data-endmark=solid]')).to_have_count(6)
    expect(page.locator('[data-endmark=open]')).to_have_count(1)
    expect(page.locator('[data-injury=malcolm]')).to_have_count(1)
    expect(page.locator('[data-highlight]')).to_have_count(11)
    expect(page.locator('[data-note]')).to_have_count(11)
    shot=page.locator('[data-track=trex]').get_attribute('d')
    page.get_by_title('View xkcd comparison').click()
    sheet=page.get_by_role('dialog',name='Jurassic Park · Layout comparison')
    expect(sheet).to_be_visible()
    poster=sheet.locator('img')
    poster.evaluate("el => el.decode()")
    assert poster.evaluate("el => [el.naturalWidth,el.naturalHeight]")==[1550,1680]
    assert 'compare=xkcd' in page.url
    sheet.get_by_title('Fit page').click()
    page.screenshot(path=out/'jurassic-xkcd-studio.png')
    sheet.get_by_title('Fit width').click()
    sheet.get_by_label('Zoom in on comparison').click()
    assert poster.evaluate('el=>el.clientWidth>el.parentElement.clientWidth')
    with page.expect_download() as pdf:
        sheet.get_by_text('PDF',exact=True).click()
    assert pdf.value.path().read_bytes()==(ROOT/'public/comparisons/jurassic-xkcd.pdf').read_bytes()
    page.keyboard.press('Escape')
    expect(sheet).not_to_be_visible()
    assert 'compare=xkcd' not in page.url
    assert page.locator('[data-track=trex]').get_attribute('d')==shot
    page.get_by_title('Hold to compare with automatic layout').hover()
    page.mouse.down()
    expect(page.locator('[data-note]')).to_have_count(0)
    auto=page.locator('[data-track=trex]').get_attribute('d')
    assert auto!=shot
    page.mouse.up()
    expect(page.locator('[data-note]')).to_have_count(11)
    page.set_viewport_size({'width':1870,'height':1070})
    page.wait_for_timeout(250)
    svg=save('jurassic-istoryline.svg')
    assert svg.find('.//*[@data-note="hall"]').text=='Visitor Center'
    page.locator('[data-note=hall]').click()
    expect(page.locator('.right-panel')).to_be_visible()
    page.get_by_role('button',name='History',exact=True).click()
    page.locator('.history-list > div').filter(has_text='Scene placement').get_by_title('Disable').click()
    loaded()
    expect(page.get_by_title('Enable',exact=True)).to_have_count(1)
    page.keyboard.press('Control+z')
    loaded()
    expect(page.get_by_title('Enable',exact=True)).to_have_count(0)
    page.goto(URL+'/?example=jurassic-park&view=auto')
    loaded()
    expect(page.locator('[data-note]')).to_have_count(0)
    page.screenshot(path=out/'jurassic-automatic.png')
    save('jurassic-storyflow.svg')
    page.goto(URL+'/?example=jurassic-park&compare=xkcd')
    page.set_viewport_size({'width':390,'height':820})
    expect(sheet).to_be_visible()
    poster.evaluate('el => el.decode()')
    sheet.get_by_title('Close comparison').click()
    page.get_by_title('Project menu').click()
    page.get_by_text('Compare with xkcd',exact=True).click()
    expect(sheet).to_be_visible()
    page.set_viewport_size({'width':1440,'height':900})
    page.goto(URL)
    expect(page.locator('[data-track]')).to_have_count(5)
    page.get_by_label('Import story').set_input_files(ROOT/'examples/jurassic-park.json')
    loaded()
    expect(page.locator('[data-note]')).to_have_count(11)
    page.keyboard.press("Control+z")
    expect(page.locator('[data-track]')).to_have_count(5)
    assert not errors,errors
    print("Jurassic Park: 14 actors, editable import, isolated drafts, compare, SVG export, undo OK")
    page.close()
if __name__=='__main__':
    with sync_playwright() as pw:
        b=pw.chromium.launch(executable_path=shutil.which('chromium'),headless=True,args=['--no-sandbox'])
        exercise(b)
        b.close()
