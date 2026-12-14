import os
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from support import find_chrome  # noqa: E402

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROME_PATH') or find_chrome())
    page = browser.new_page()
    page.set_default_timeout(3500)
    page.route('http://localhost/', lambda r: r.fulfill(body='<html></html>', content_type='text/html'))
    page.goto('http://localhost/')
    page.set_content('''<div id="root"><div data-slot="main"><div data-slot-children="main">
        <main data-conversation-content data-conversation-session="A"><article data-chat-flow>
        <div data-slot-item><p>Public reply</p></div></article></main>
        <div data-conversation-content data-conversation-variant="embedded" data-conversation-session="B">Private reply</div>
        </div></div></div>''')
    page.evaluate('''() => {
        window.framesSent = []
        window.fetch = async (_, opts) => {
            const request = JSON.parse(opts.body)
            framesSent.push(request)
            return new Response(JSON.stringify({paused: request.action === 'pause', hotkey: true}), {status: 200, headers: {'content-type': 'application/json'}})
        }
        window.__ModuleLoader__ = {load(m){m.factory().apply({effect(fn){window.disposeMirror = fn()}})}}
    }''')
    page.add_script_tag(path=str(HERE.parent / 'client.js'))
    page.click('#open')
    page.click('#presetLive')
    page.click('#start')
    expect(page.locator('#label')).to_have_text('同步中')
    page.wait_for_function('framesSent.some(x=>x.action==="show")')
    frame = page.evaluate('framesSent.find(x=>x.action==="show").frame.markup')
    assert 'Public reply' in frame and 'Private reply' not in frame
    page.evaluate('document.querySelector("main").dataset.conversationSession="C"')
    expect(page.locator('#label')).to_have_text('已遮屏')
    page.evaluate('disposeMirror()')
    browser.close()
    print('PASS primary session, embedded privacy and switch guard')
