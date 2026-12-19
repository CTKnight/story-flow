from pathlib import Path
from playwright.sync_api import sync_playwright
import os, shutil

def shot():
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=shutil.which("chromium"),headless=True,args=['--no-sandbox'])
        p=browser.new_page(viewport={"width":1440,"height":900})
        p.on("pageerror",lambda exc:print("ERR",exc))
        p.on('console',lambda msg: print(msg.type,msg.text[:220]) if msg.type=='error' else None)
        p.goto(os.getenv("STORY_URL","http://127.0.0.1:3000"))
        p.wait_for_selector('[data-track]',state='attached',timeout=7000)
        p.mouse.move(12,12)
        Path('artifacts').mkdir(exist_ok=True)
        p.screenshot(path="artifacts/studio.png")
        p.get_by_role("button",name="Create",exact=True).click()
        p.locator('[data-tool=scaleGap]').click()
        for w,h in [(1280,760),(390,820)]:
            p.set_viewport_size({"width":w,"height":h})
            p.wait_for_timeout(200)
            p.screenshot(path=f"artifacts/studio-{w}.png")
        browser.close()
if __name__=="__main__": shot()
