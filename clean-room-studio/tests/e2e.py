"""Real pointer and file round trips against a built studio and its solver."""
import json
import os
import shutil
from pathlib import Path
from xml.etree import ElementTree as ET
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "artifacts"
URL = os.getenv("STORY_URL","http://127.0.0.1:3000")
OUT.mkdir(exist_ok=True)
def test_studio(browser):
    ctx = browser.new_context(viewport={"width":1440,"height":900},accept_downloads=True)
    page = ctx.new_page()
    page.set_default_timeout(4600)
    errors, calls = [], []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.on("request",lambda r: calls.append(r.post_data_json) if r.url.endswith('/layout') else None)
    page.on("console",lambda msg: print(msg.text[:160]) if msg.type=='error' else None)
    def button(text):
        return page.get_by_role("button", name=text, exact=True).first
    def tool(value):
        page.locator(f'[data-tool="{value}"]').click()
    def saved():
        expect(page.locator(".autosave")).to_have_text("Saved")
        assert not page.locator('.toast.warn').count(), page.locator('.toast.warn').inner_text()
    def path(actor):
        return page.locator(f'[data-track="{actor}"]').get_attribute("d")
    def stroke(actor):
        return page.locator(f'[data-track="{actor}"]').get_attribute("stroke")
    def project(data):
        page.get_by_label("Import story").set_input_files({"name":"case.json","mimeType":"application/json","buffer":json.dumps(data,ensure_ascii=False).encode()})
    def point(actor,frac,dy=0):
        # Public SVG geometry only. Find track y at a fraction of the timeline.
        return page.locator('[data-track="'+actor+'"]').evaluate("""(el, args)=>{
            const [frac,dy]=args;
            const axis=el.ownerSVGElement.viewBox.baseVal;
            const x=(axis.width+2*axis.x)*frac;
            let lo=0,hi=el.getTotalLength();
            for(let i=0;i<32;i++){
                const m=(lo+hi)/2;
                if(el.getPointAtLength(m).x<x)lo=m;else hi=m;
            }
            const q=el.getPointAtLength(hi);
            const screen=new DOMPoint(x,q.y+dy).matrixTransform(el.getScreenCTM());
            return [screen.x,screen.y]
        }""",[frac,dy])
    def drag(*coords):
        page.mouse.move(*coords[0])
        page.mouse.down()
        for c in coords[1:]:
            page.mouse.move(*c,steps=5)
        page.mouse.up()
        page.mouse.move(7,7)
    def layout_result(fn):
        with page.expect_response("**/layout") as wait:
            fn()
        res=wait.value
        assert res.ok,res.text()
        saved()
        return res.json()
    def download(label,fn):
        button("Export").click()
        with page.expect_download() as dl:
            button(label).click()
        dl.value.save_as(OUT/fn)
        return (OUT/fn).read_text()
    def undo():
        page.keyboard.press("Control+z")
        saved()
    def redraw():
        page.keyboard.press("Control+Shift+z")
        saved()
    page.goto(URL)
    expect(page.locator('[data-track]')).to_have_count(5)
    saved()
    assert len(calls)==2
    orig=path("man")
    note=page.locator('[data-note]')
    expect(note).to_have_text('Radio silence')
    compare=page.get_by_title("Hold to compare with automatic layout")
    compare.hover()
    page.mouse.down()
    expect(note).to_have_count(0)
    assert path("man")!=orig
    page.mouse.up()
    expect(note).to_have_count(1)
    assert path("man")==orig
    page.get_by_title('Hide Man').click()
    expect(page.locator('[data-track]')).to_have_count(4)
    page.get_by_title('Show Man').click()
    page.get_by_title("Zoom in",exact=True).click()
    expect(page.locator('.percentage')).to_have_text("120%")
    page.get_by_title("Fit to canvas").click()
    expect(page.locator('.percentage')).to_have_text("100%")
    print("PASS open, compare, visibility, zoom")
    page.mouse.click(*point('qing',.09))
    page.get_by_title('#dc602c').click()
    saved()
    assert stroke("qing")=="#dc602c"
    undo()
    assert stroke("qing")=="#096557"
    redraw()
    assert stroke("qing")=="#dc602c"
    page.keyboard.press("Escape")
    button("History").click()
    page.get_by_title("Disable",exact=True).first.click()
    saved()
    assert path("man")!=orig
    undo()
    assert path("man")==orig
    assert len(calls)==2
    print("PASS style and history undo, redo without solver requests")
    button("Create").click()
    tool("label")
    note.click()
    page.get_by_label("Label text").fill("Radio restored")
    button("Update annotation").click()
    expect(note).to_have_text("Radio restored")
    saved()
    page.reload()
    expect(note).to_have_text("Radio restored")
    assert stroke("qing")=="#dc602c"
    svg=download("Export SVG","chart.svg")
    tree=ET.fromstring(svg)
    assert "Radio restored" in tree.itertext()
    assert [node.text for node in tree.findall('.//*[@data-export]')] == [
        "Standby", "Departure", "Fog", "Search", "Beacon", "Return"
    ]
    assert 'data-ui=' not in svg and 'data-actor=' not in svg
    data=json.loads(download("Download project JSON","session.json"))
    assert data['edits'][1]['text']=="Radio restored" and data["story"]["actors"][0]["color"]=="#dc602c"
    page.get_by_label("Import story").set_input_files(ROOT/'examples/fog-harbor.xml')
    expect(note).to_have_text("Radio silence")
    page.get_by_label("Import story").set_input_files(OUT/'session.json')
    expect(note).to_have_text("Radio restored")
    bad=json.loads(json.dumps(data))
    bad['story']['sessions'][5]['actorIds'].append('zhou')
    project(bad)
    expect(page.locator('.toast.warn')).to_contain_text('Zhou')
    expect(note).to_have_text("Radio restored")
    page.locator('.toast button').click()
    print("PASS reload, SVG, project download, XML / JSON import, invalid input recovery")
    # Straighten an actor who changes groups.
    tool("straighten")
    st=layout_result(lambda: page.mouse.click(*point('qing',.1)))
    assert len(set(row["qing"] for row in st["y"]))==1, st["y"]
    undo()
    tool("bundle")
    res=layout_result(lambda:page.mouse.click(*point('qing',.1)))
    assert res["metrics"]["bundles"]==1
    expect(page.locator('[data-bundle]')).to_have_count(1)
    tool("select")
    page.mouse.dblclick(*point('qing',.09))
    expect(page.locator('[data-bundle]')).to_have_count(0)
    print("PASS straighten and reversible bundling")
    button("Create").click()
    tool("scaleGap")
    a=point("qiao",.40,25)
    b=point("qiao",.60,25)
    drag(a,b)
    expect(page.locator('.floating-prompt')).to_contain_text("Draw vertically")
    r= layout_result(lambda:drag(point("qiao",.46,15),point("qiao",.46,45)))
    assert abs(r["y"][2]["man"]-r["y"][2]["qiao"]-138)<1
    assert r["metrics"]["outsideMovement"]<.001
    undo()
    tool("bend")
    r=layout_result(lambda:drag(point("qing",.1),point("qing",.1,-23)))
    assert max(r["y"][0].values())>=r["y"][0]["zhou"]
    assert max(r['y'][0][a] for a in ('qing','man','zhou'))<min(r['y'][1][a] for a in ('qing','man'))
    undo()
    print("PASS two-stroke gap scaling and event bending")
    sample={"title":"Three frames","story":{"actors":[{"id":a,"name":a,"color":c} for a,c in zip("abc",["#009688","#425987","#bf7309"])],
        "locations":[{"id":"root","name":"R","parentId":None},{"id":"room","name":"Room","parentId":"root"}],
        "intervals":[{"id":str(i),"name":"Interval "+str(i),"start":i,"end":i+1} for i in range(3)],
        "sessions":[{"id":"e"+str(i),"actorIds":["a","b","c"],"locationId":"room","start":i,"end":i+1} for i in range(3)]}}
    project(sample)
    expect(page.locator('[data-track]')).to_have_count(3)
    saved()
    button("Explore").click()
    tool("drag")
    r=layout_result(lambda:drag(point("a",.5),point("b",.5,5)))
    assert r["order"]==[list('abc'),list('bac'),list('abc')],r['order']
    undo()
    button("Create").click()
    tool("shift")
    drag(point("a",.5),point("b",.5,5))
    expect(button("Apply reorder")).to_be_visible()
    r=layout_result(lambda:button("Apply reorder").click())
    assert r["order"]==[list('bac')]*3,r['order']
    undo()
    print("PASS local drag vs. global shift including pending preview")
    tool("curve")
    before=path('a')
    fixed=path('b')
    requests=len(calls)
    drag(point("a",.13),point("a",.20,-18),point("a",.35))
    assert path('a')!=before and path('b')==fixed
    undo()
    tool('link')
    page.mouse.click(*point("a",.5))
    page.mouse.click(*point("b",.5))
    drag(point("b",.42,25),point("b",.61,25))
    assert path('a')!=before and path('b')!=fixed
    saved()
    assert len(calls)==requests
    linked=json.loads(download("Download project JSON","linked.json"))
    assert linked['edits'][-1]['type']=='twine'
    print("PASS freehand editing and twining, no layout requests")
    page.keyboard.press('Escape')
    button("Edit story data").click()
    dlg=page.get_by_role('dialog')
    expect(dlg).to_be_visible()
    dlg.get_by_text('Add character',exact=True).click()
    dlg.locator('input[placeholder="Enter name"]').last.fill("Star")
    dlg.get_by_label("Add Star to scene").select_option(index=1)
    dlg.get_by_text('Save changes',exact=True).click()
    expect(page.locator('[data-track]')).to_have_count(4)
    undo()
    expect(page.locator('[data-track]')).to_have_count(3)
    print("PASS structural change and undo")
    assert not errors,errors
    ctx.close()
if __name__=="__main__":
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=shutil.which("chromium"),headless=True,args=['--no-sandbox'])
        test_studio(browser)
        browser.close()
    print("All browser checks passed.")
