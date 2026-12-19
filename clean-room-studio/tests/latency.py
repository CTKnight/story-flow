"""Measure 30 real scale drags on each story, ending after the updated SVG has had a paint opportunity."""
import json
import os
from pathlib import Path
import shutil
import numpy as np
from playwright.sync_api import sync_playwright,expect
from backend.benchmark import synthetic

URL = os.environ.get("STORY_URL","http://127.0.0.1:3000")
ROOT = Path(__file__).resolve().parents[1]

def run(browser,doc):
    p = browser.new_page(viewport={"width":1440,"height":900})
    p.set_default_timeout(5000)
    p.goto(URL)
    expect(p.locator('.autosave')).to_have_text("Saved")
    # Import a distinct title and setting so even the first layout is sent over HTTP.
    doc['settings']={'beta':1,**doc.get('settings',{})}
    doc['edits']=[]
    with p.expect_response('**/layout') as response:
        p.get_by_label('Import story').set_input_files({"name":"sample.json","mimeType":"application/json","buffer":json.dumps(doc).encode()})
    layout=response.value.json()
    expect(p.locator('.autosave')).to_have_text("Saved")
    p.get_by_role('button',name='Create',exact=True).click()
    p.locator('[data-tool="scaleGap"]').click()
    # The chart has 44 CSS pixel margins. Pick the largest open gap in the first interval.
    row=layout['order'][0]
    ys=layout['y'][0]
    upper,lower=max(zip(row,row[1:]),key=lambda ab:ys[ab[1]]-ys[ab[0]])
    box=p.locator("#drawing").bounding_box()
    x=box["x"]+44+(box['width']-88)*.5/len(layout["y"])
    y=p.locator("#drawing").evaluate("(el,h)=>new DOMPoint(0,h).matrixTransform(el.getScreenCTM()).y",(ys[upper]+ys[lower])/2)
    p.evaluate("""()=>{
      window.elapsed=[];
      document.querySelector('#drawing').addEventListener('pointerup',()=>{
        if(!document.querySelector('.floating-prompt'))return;
        const now=performance.now()
        const observer=new MutationObserver(()=>{
            observer.disconnect();
            requestAnimationFrame(()=>requestAnimationFrame(()=>window.elapsed.push(performance.now()-now)));
        })
        observer.observe(document.getElementById('drawing'),{subtree:true,attributes:true,attributeFilter:['d']})
      },true)
    }""")
    def drag(x0,y0,x1,y1):
        p.mouse.move(x0,y0)
        p.mouse.down()
        p.mouse.move(x1,y1,steps=2)
        p.mouse.up()
    for k in range(30):
        drag(x-4,y,x+4,y)
        expect(p.locator('.floating-prompt')).to_contain_text('Draw vertically')
        with p.expect_response('**/layout') as edited:
            drag(x,y-4,x,y+6+k*.6)
        assert edited.value.ok, edited.value.text()
        p.wait_for_function("n=>window.elapsed.length>=n",arg=k+1)
        p.keyboard.press("Control+z")
        expect(p.locator('.autosave')).to_have_text("Saved")
    times=p.evaluate('window.elapsed')
    p.close()
    assert len(times)==30
    return dict(medianMs=round(float(np.median(times)),2),p95Ms=round(float(np.percentile(times,95)),2),ms=[round(v,2) for v in times])

if __name__=="__main__":
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=shutil.which("chromium"),headless=True,args=['--no-sandbox'])
        reports={}
        for key,doc in [("fog",json.loads((ROOT/'fog-harbor.json').read_text())),("synthetic",{"story":synthetic()})]:
            reports[key]=run(browser,doc)
            print(key,reports[key],flush=True)
        browser.close()
    (ROOT/'artifacts').mkdir(exist_ok=True)
    (ROOT/'artifacts/latency.json').write_text(json.dumps(reports,indent=2))
