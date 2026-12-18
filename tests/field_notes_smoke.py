"""Offline browser smoke test. Set CHROMIUM_PATH to an existing Chromium binary.
A clean game gets the usual smoke pass; a second, unsaved copy gets test readers
and the promo's seeded clock so we can distinguish a tap from a cancelled tap.
Run: python -m pip install playwright && playwright install chromium
     python tests/field_notes_smoke.py
"""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
GAME = ROOT / "munyu.html"
ART = os.environ.get("MUNYU_SHOTS")
SOURCE = GAME.read_text(encoding="utf-8")
ORIGIN = "https://munyu.test/munyu.html"

PROBE = r"""
window.qa={
  el:id=>document.getElementById(id),
  get clock(){return clock}, get x(){return player.x},get y(){return player.y},
  get held(){return !!IN.holding},get pid(){return IN.pid},get tense(){return IN.tense},
  get rings(){return rings.filter(r=>r.src===player).length}, get ripple(){return player.ripples.length},
  get areaV(){return player.areaV},get time(){return GAME.t}, get fuel(){return player.fuel},
  get keyCarry(){return IN.keyCarry},get plants(){return GAME.plants},get hiddenClock(){return suspended()},
  rootForCancel(){this._flower.plant=6;this._flower.gen=2;this._flower.mine=true;},
  get state(){return GAME.state},get wet(){return growthHint?growthHint.wet:null},
  get seed(){return this._flower},get see(){return [...seenPlaces]},
  snap:()=>({x:player.x,y:player.y,fuel:player.fuel,clock,plants:GAME.plants,ring:rings.length}),
  locales:()=>Object.keys(T_TAB).every(k=>FIELD_TEXT[k]&&FIELD_TEXT[k].split('|').length===15&&FIELD_TEXT[k].split('|').slice(9).every(v=>v.split('~').length===2)),
  enterNeighborhood(wet){
    // Put the same game's body and flower in a quiet fixture; do not replace
    // the biome, input, steering, planting, clock, discovery or physics.
    const p=wet?nearestWater(START.x,START.y):{x:START.x,y:START.y};
    let x=p.x,y=p.y;if(!wet){for(let i=0;i<400&&nearWater(x,y);i++)x+=50;}
    moveBody(player,x,y);cam.x=player.x;cam.y=player.y;player.vx=player.vy=0;
    cells.slice(2).forEach((c,i)=>moveBody(c,x+4500+i*150,y+5000));
    GAME.tutorCool=1e6;
    flowers.splice(0,flowers.length);let f=makeFlower(x+75,y);flowers.push(f);this._flower=f;return {isWet:nearWater(f.x,f.y),screen:[W/2+75,H/2]};
  },
  get pointer(){return [IN.x,IN.y]},get flower(){let f=this._flower;return [f.x,f.y,f.plant,f.gen,f.held,f.mine];},
  worldFlower(){let f=this._flower;return [relX(f.x,cam.x)+W/2,relY(f.y,cam.y)+H/2];},
  setHidden(v){Object.defineProperty(document,'hidden',{configurable:true,get:()=>v});document.dispatchEvent(new Event('visibilitychange'));},
  death(){player.gone=true},credits(){endGame()},
};
"""
clock_js = (ROOT / "video/src/capture-hooks.js").read_text(encoding="utf-8")
# Preserve native pointer capture for the real CDP touch events.
clock_js = clock_js.split("  /* synthetic pointers")[0] + "})();"

def check(v, msg):
    assert v, msg
    print("PASS", msg, flush=True)

def shot(p, name):
    if ART:
        p.screenshot(path=str(Path(ART) / (name + ".png")), animations="disabled")

def real_smoke(b):
    for w,h,t,lang in [(390,844,True,"ja-JP"),(320,568,True,"ja-JP"),(568,320,True,"ja-JP"),(1100,690,False,"en"),(320,568,True,"ar")]:
        c=b.new_context(viewport={"width":w,"height":h},has_touch=t,is_mobile=t,locale=lang,
                        reduced_motion="reduce",device_scale_factor=1,offline=True)
        p=c.new_page();errors=[];p.on("pageerror",lambda e:errors.append(str(e)))
        p.goto(GAME.as_uri(),wait_until="domcontentloaded")
        check(p.evaluate("([w,h])=>innerWidth===w&&innerHeight===h&&document.compatMode==='CSS1Compat'",[w,h]),f"native layout {w}×{h} {lang}")
        check(p.locator("#bookOpen").bounding_box()["width"]>=44 and p.locator("#snd").bounding_box()["height"]>=44,"44px controls")
        if t:p.locator("#bookOpen").tap()
        else:p.locator("#bookOpen").focus();p.keyboard.press("Enter")
        check(p.locator("#fieldBook").evaluate("(e)=>e.open&&e.scrollWidth===e.clientWidth") and p.locator(".guide-line").count()==3,"book opens without horizontal clipping")
        if w==390:shot(p,"book-phone")
        p.locator("#nextLeaf").click();check(p.locator(".guide-plate use").last.get_attribute("href")=="#g-flower","second leaf shows planting")
        p.locator("#nextLeaf").click();check(p.locator("#stamps li").count()==1 and p.locator("#nextLeaf").is_disabled(),"only actual first place revealed")
        p.locator("#prevLeaf").click();p.keyboard.press("Escape");check(not p.locator("#fieldBook").evaluate("e=>e.open"),"Escape resumes")
        p.locator("#snd").focus();p.keyboard.press("Space");check(p.locator("#snd").get_attribute("aria-pressed")=="false","native button Space mutes")
        p.reload(wait_until="domcontentloaded");check(p.locator("#snd").get_attribute("aria-pressed")=="false" and not errors,"offline reload retains mute; no page errors")
        c.close()

def live_audio_and_storage(b):
    # Observe a native context's state, not the sound coming out of a phone.
    # Denied browser storage is allowed: notes remain usable in this walk.
    c=b.new_context(viewport={"width":820,"height":640},locale="en",offline=True)
    p=c.new_page();errors=[];p.on("pageerror",lambda e:errors.append(str(e)))
    p.add_init_script("""const Real=window.AudioContext;
      if(Real)window.AudioContext=class extends Real{constructor(...a){super(...a);window.qaAudio=this;}};
      Storage.prototype.getItem=Storage.prototype.setItem=function(){throw new DOMException('blocked','SecurityError');};""")
    p.goto(GAME.as_uri(),wait_until="domcontentloaded");p.mouse.click(180,370)
    p.wait_for_function("window.qaAudio && qaAudio.state==='running'")
    p.locator("#bookOpen").click();p.wait_for_function("qaAudio.state==='suspended'")
    p.locator("#bookClose").click();p.wait_for_function("qaAudio.state==='running'")
    check(True,"native audio context suspends for the book and resumes on closing")
    p.locator("#bookOpen").click();p.locator("#nextLeaf").click();p.locator("#nextLeaf").click()
    check(p.locator("#stamps li").count()>=1 and not errors,"denied local storage never prevents play or in-memory stamps")
    c.close()

def scenario(b):
    c=b.new_context(viewport={"width":390,"height":844},device_scale_factor=1,is_mobile=True,has_touch=True)
    p=c.new_page();errors=[];p.on("pageerror",lambda e:errors.append(str(e)))
    p.add_init_script(clock_js)
    js=SOURCE.replace("\n})();\n</script>", "\n"+PROBE+"\n})();\n</script>")
    assert js != SOURCE
    p.route("**/*",lambda r:r.fulfill(status=200,content_type="text/html; charset=utf-8",body=js) if r.request.url==ORIGIN else r.abort())
    p.goto(ORIGIN,wait_until="load")
    cd=c.new_cdp_session(p)
    def step(n=1):p.evaluate("(n)=>{for(let i=0;i<n;i++)__step(1000/60);}",n)
    def send(kind,points):cd.send("Input.dispatchTouchEvent",{"type":kind,"touchPoints":[{"id":i,"x":x,"y":y} for i,x,y in points]})
    # Native modal APIs; force only skips Playwright's real-RAF stability wait on virtual time.
    def click(sel):p.locator(sel).click(force=True)
    step(2)
    check(p.evaluate("qa.locales()"),"original locale table fully covered")
    x=p.evaluate("qa.x");send("touchStart",[(1,45,410)]);send("touchMove",[(1,166,410)]);step(35)
    check(p.evaluate("qa.x")-x>15 and p.locator("#onboard").evaluate("e=>e.classList.contains('away')"),"native touch drags the real body and dismisses hint")
    primary=p.evaluate("qa.pid");send("touchStart",[(1,166,410),(2,335,430)]);send("touchMove",[(1,166,410),(2,300,460)]);step(1)
    check(p.evaluate("qa.pid")==primary and p.evaluate("qa.pointer")[0]<200,"second finger cannot steal steering")
    send("touchEnd",[]);step()
    rings=p.evaluate("qa.rings");send("touchStart",[(1,48,340)]);send("touchCancel",[]);step()
    check(p.evaluate("qa.rings")==rings,"OS cancellation does not pulse")
    send("touchStart",[(1,48,340)]);send("touchEnd",[]);step();check(p.evaluate("qa.rings")==rings+1,"normal tap emits one real player ripple")
    p.keyboard.down("Shift");step(40);check(p.evaluate("qa.tense")>.35,"keyboard contracts");before=p.evaluate("qa.areaV");p.keyboard.up("Shift");check(p.evaluate("qa.areaV")>before+.5,"Shift release springs back")
    # Enter from a keyboard held down. The paper must not cost food or move the world.
    p.keyboard.down("ArrowRight");step(5);p.keyboard.press("?");snap=p.evaluate("qa.snap()");step(180)
    check(p.evaluate("qa.snap()")==snap and p.locator("#fieldBook").evaluate("e=>e.open"),"book freezes simulation, hunger, effects and timers")
    p.keyboard.press("ArrowRight");check(p.locator(".guide-plate use").last.get_attribute("href")=="#g-flower","keyboard page navigation doesn't steer")
    p.keyboard.press("Escape");p.keyboard.up("ArrowRight");step(4);check(p.evaluate("qa.clock")>snap["clock"],"closing book resumes without catch-up")
    p.evaluate("qa.setHidden(true)");snap=p.evaluate("qa.snap()");step(100);check(p.evaluate("qa.snap()")==snap,"hidden page freezes world");p.evaluate("qa.setHidden(false)");step(2)
    # Transfer, cancel & plant at a real water tile using the same flowers as free play.
    wet=p.evaluate("qa.enterNeighborhood(true)");check(wet["isWet"],"wet fixture uses game terrain")
    fx,fy=wet["screen"];p.evaluate("qa.rootForCancel()");orig=p.evaluate("qa.flower")
    send("touchStart",[(1,fx,fy)]);send("touchMove",[(1,fx+40,fy+28)]);step(5)
    check(p.evaluate("qa.held&&qa.wet") and p.evaluate("qa.worldFlower()[1]")<fy+28-20,"sprout target is visible above a touch on wet ground")
    shot(p,"plant-phone")
    send("touchCancel",[]);check(p.evaluate("qa.flower")==orig,"cancel near the pickup restores the original location and six-second root timer");step()
    fx,fy=p.evaluate("qa.worldFlower()");send("touchStart",[(1,fx,fy)]);send("touchMove",[(1,fx+22,fy+18)]);step(2);send("touchEnd",[]);step()
    check(p.evaluate("!qa.held&&qa.seed.mine&&qa.seed.plant>9.8"),"normal drop starts full ten-second planting timer")
    before=p.evaluate("qa.plants");step(625);check(p.evaluate("qa.plants")==before+1,"real growth awards a planted patch once")
    dry=p.evaluate("qa.enterNeighborhood(false)");check(not dry["isWet"],"dry fixture uses game terrain")
    p.keyboard.press("f");step(1);check(p.evaluate("qa.keyCarry&&qa.held&&!qa.wet"),"F reaches a nearby flower, dry ground has no sprout")
    p.keyboard.down("ArrowRight");x=p.evaluate("qa.x");step(25);p.keyboard.up("ArrowRight");check(p.evaluate("qa.x")>x+5,"keyboard carrier walks with its blossom")
    p.keyboard.press("f");step();check(p.evaluate("!qa.held&&qa.seed.plant===0"),"dry keyboard drop does not start planting")
    p.keyboard.press("f");step();p.keyboard.down("ArrowRight");step(75);p.keyboard.up("ArrowRight");last_flower=p.evaluate("qa.flower")
    p.evaluate("window.dispatchEvent(new Event('blur'))")
    check(not p.evaluate("qa.held") and p.evaluate("qa.flower")[:2]==last_flower[:2],"after a long carry, blur leaves the blossom nearby instead of teleporting it back")
    p.evaluate("qa.enterNeighborhood(true)");step(13);click("#bookOpen")
    while not p.locator("#discovery").is_visible():click("#nextLeaf")
    check(p.locator("#stamps li").count()>=2,"actual water region earns an unspoiled journal mark")
    marks=p.evaluate("qa.see");p.reload(wait_until='load');step(2);check(set(marks)<=set(p.evaluate("qa.see")),"marks survive restart without saving the world")
    p.evaluate("qa.death()");step(2);check(p.locator("#over").is_visible() and p.locator("#restart").is_visible(),"existing game-over / restart still reachable")
    p.evaluate("qa.credits()");step(190);check(p.evaluate("qa.state")== "credits" and p.locator("#credits").is_visible(),"existing ending transitions into credits")
    check(not errors,"no uncaught game errors")
    c.close()

if __name__=="__main__":
    if ART:Path(ART).mkdir(parents=True,exist_ok=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH"),args=["--no-sandbox"])
        real_smoke(browser);live_audio_and_storage(browser);scenario(browser);browser.close()
