import {SCATTER_DURATION,SCATTER_STILL_DURATION,RECALL_DURATION} from './story/star-scatter.js';

const asset = './vendor/hand-vision';
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const distance = (a, b, aspect) => Math.hypot((a.x-b.x)*aspect, a.y-b.y);
const PINCH_CLOSE=.32, PINCH_OPEN=.42;

export function readHand(points, aspect = 4/3) {
  if (points?.length !== 21) return null;
  const extent = Math.max(distance(points[0], points[9], aspect), distance(points[5], points[17],aspect)*.85, .001);
  let extended=0, folded=0, indexFolded=false;
  for (const [base,joint,tip] of [[5,6,8],[9,10,12],[13,14,16],[17,18,20]]) {
    const a=points[base], b=points[joint], c=points[tip];
    const chord=distance(a,c,aspect), path=distance(a,b,aspect)+distance(b,c,aspect);
    const reach=distance(points[0],c,aspect), knuckle=distance(points[0],b,aspect);
    if(chord>path*.84&&reach>knuckle+extent*.14) extended++;
    else if(path>extent*.23 && (chord<path*.73 || reach<knuckle*.94) && reach<extent*1.28) {
      folded++;
      if(base===5) indexFolded=true;
    }
  }
  // A thumb–index pinch can leave the other three fingers folded. Keep it
  // separate from a fist when the index tip is still out beyond the knuckles.
  const indexClear=distance(points[0],points[8],aspect)>extent*1.27 ||
    (!indexFolded && distance(points[5],points[8],aspect)>extent*.44);
  return {x:(points[0].x+points[5].x+points[9].x+points[13].x+points[17].x)/5,
    open:extended>=3, fist:extended<=1&&folded>=3&&!indexClear, gap:distance(points[4],points[8],aspect)/extent};
}

export function createPoseTracker({light,meteor,move,scatter=()=>{},armed=()=>{},recall=()=>false,pinchArmed=()=>{}}) {
  let openFrames=0, closedFrames=0, releasedFrames=0, pinchFrames=0, fistFrames=0;
  let palm=false, pinched=false, fistUntil=-Infinity, lastSeen=-Infinity, lastMeteor=-Infinity, lastLight=-Infinity, origin;
  let quietOpenUntil=-Infinity;
  function reset() {
    openFrames=closedFrames=releasedFrames=pinchFrames=fistFrames=0;
    palm=pinched=false; origin=undefined; fistUntil=-Infinity;
  }
  return (hand, now) => {
    if (now-lastSeen>380) reset();
    if (!hand) return false;
    lastSeen=now;
    if (hand.fist) {
      palm=false; origin=undefined;
      openFrames=closedFrames=releasedFrames=pinchFrames=0;
      if(++fistFrames>=3) {
        pinched=false;
        if (now>fistUntil && !recall()) armed();
        fistUntil=now+1800;
      }
      return true;
    }
    fistFrames=0;
    const close=hand.gap<=PINCH_CLOSE, release=hand.gap>=PINCH_OPEN;
    pinchFrames=close?pinchFrames+1:0;
    // Ignore a brief thumb–index crossing on the way out of a fist, but a
    // deliberate hold should still arm a meteor after a recent fist/recall.
    if (!pinched && pinchFrames>=(now<=fistUntil?4:2)) {
      pinched=true; fistUntil=-Infinity; pinchArmed();
    }
    releasedFrames=pinched&&release?releasedFrames+1:0;
    if (releasedFrames>=2) {
      pinched=false; releasedFrames=0; quietOpenUntil=now+700;
      if(now-lastMeteor>1200) { lastMeteor=now; meteor(); }
    }
    const open=hand.open&&!close&&!pinched;
    openFrames=open?openFrames+1:0;
    closedFrames=open?0:closedFrames+1;
    if (closedFrames>=2) { palm=false; origin=undefined; }
    if (openFrames>=3) {
      if (!palm) {
        palm=true; origin=hand.x;
        if (now<=fistUntil) {
          fistUntil=-Infinity;
          scatter();
        } else if (now>=quietOpenUntil && now-lastLight>2200) { lastLight=now; light(); }
      }
      move((origin-hand.x)*4, openFrames===3);
    }
    return true;
  };
}

let detectorPromise;
function loadDetector() {
  detectorPromise ??= import(`${asset}/vision_bundle.mjs`).then(async ({FilesetResolver,HandLandmarker}) => {
    const files = await FilesetResolver.forVisionTasks(`${asset}/wasm`);
    return HandLandmarker.createFromOptions(files,{
      baseOptions:{modelAssetPath:`${asset}/hand_landmarker.task`,delegate:'CPU'},runningMode:'VIDEO',numHands:1,
      minHandDetectionConfidence:.6,minHandPresenceConfidence:.55,minTrackingConfidence:.6,
    });
  }).catch(error=>{ detectorPromise=null; throw error; });
  return detectorPromise;
}

export function createMagicTree({root,stage,zone,notes,redraw}) {
  const button=root.querySelector('[data-camera]'), view=root.querySelector('video'), status=root.querySelector('[role="status"]');
  const scatterButton=root.querySelector('[data-scatter]'), motion=matchMedia('(prefers-reduced-motion: reduce)');
  const state={active:false,turn:0,lightAt:-Infinity,meteorAt:-Infinity,scatterAt:-Infinity,recallAt:Infinity,panelClearance:168,frame:null,readingArea:null};
  let stream, run=0, frame=0, cameraOn=false, lastStatus='', goal=0, drag, flashTimer=0, scatterTimer=0;
  const idle='Drag the tree to turn it, or try the buttons.';
  function measureLayout() {
    // Keep the canvas crown aligned to its grid cell and clear of the controls.
    if(!root.hidden) {
      const clearance=Math.ceil(innerHeight-root.getBoundingClientRect().top);
      if(clearance!==state.panelClearance) {
        state.panelClearance=clearance;
        stage.style.setProperty('--magic-panel-clearance',`${clearance}px`);
      }
    }
    const tree=zone.getBoundingClientRect(), text=notes.getBoundingClientRect();
    const css=getComputedStyle(notes);
    const frame={x:tree.left+tree.width*.5, top:tree.top, bottom:tree.bottom, width:tree.width};
    const readingArea={left:text.left+parseFloat(css.paddingLeft), right:text.right-parseFloat(css.paddingRight),
      top:text.top+parseFloat(css.paddingTop), bottom:text.bottom-parseFloat(css.paddingBottom), strength:1};
    if(Object.keys(frame).every(k=>frame[k]===state.frame?.[k]) &&
      Object.keys(readingArea).every(k=>readingArea[k]===state.readingArea?.[k])) return;
    state.frame=frame; state.readingArea=readingArea;
    redraw();
  }
  const layoutObserver=new ResizeObserver(measureLayout);
  [root,zone,notes].forEach(el=>layoutObserver.observe(el));
  addEventListener('resize',measureLayout);
  const say=text=>{ if(text!==lastStatus) {lastStatus=text; status.textContent=text;} };
  const autoDuration=()=>motion.matches?SCATTER_STILL_DURATION:SCATTER_DURATION;
  const canRecall=(now=performance.now())=>state.active && state.recallAt===Infinity && now-state.scatterAt<autoDuration();
  function setScatterUI(phase) {
    if(phase==='tree') delete root.dataset.scatterState;
    else root.dataset.scatterState=phase;
    scatterButton.textContent={tree:'Scatter',scattered:'Gather',returning:'Gathering…'}[phase];
    scatterButton.setAttribute('aria-disabled',String(phase==='returning'));
  }
  function clearScatter() {
    clearTimeout(scatterTimer);
    state.scatterAt=-Infinity; state.recallAt=Infinity;
    setScatterUI('tree');
  }
  function finishScatter() {
    clearScatter();
    if(['scatter','recall'].includes(root.dataset.effect)) {
      delete root.dataset.effect;
      say('The stars are back on the tree.');
    }
    redraw();
  }
  function recall() {
    const now=performance.now();
    if(!canRecall(now)) return false;
    const remaining=autoDuration()-(now-state.scatterAt);
    clearTimeout(scatterTimer); clearTimeout(flashTimer);
    state.recallAt=now;
    setScatterUI('returning');
    root.dataset.effect='recall';
    say('The stars are flying back to the tree…');
    scatterTimer=setTimeout(finishScatter,Math.min(remaining,motion.matches?0:RECALL_DURATION)+40);
    redraw();
    return true;
  }
  function effect(kind) {
    if(!state.active || (kind==='scatter' && state.scatterAt!==-Infinity)) return;
    state[`${kind}At`]=performance.now();
    root.dataset.effect=kind;
    say({light:'The tree lit up! ✦',meteor:'Meteor launched! ✧',scatter:'The stars scattered! Make a fist again or select Gather.'}[kind]);
    clearTimeout(flashTimer);
    if(kind==='scatter') {
      setScatterUI('scattered');
      scatterTimer=setTimeout(finishScatter,autoDuration()+40);
    } else flashTimer=setTimeout(()=>{ delete root.dataset.effect; redraw(); },3200);
    redraw();
  }
  function rotate(turn) { goal=clamp(turn,-Math.PI*2,Math.PI*2); redraw(); }
  function stop(text=idle) {
    run++; cameraOn=false; cancelAnimationFrame(frame);
    stream?.getTracks().forEach(track=>track.stop()); stream=null;
    view.pause(); view.srcObject=null; view.hidden=true;
    button.textContent='Start Camera'; button.setAttribute('aria-pressed','false');
    root.dataset.camera='off'; say(text);
  }
  async function start() {
    if(!navigator.mediaDevices?.getUserMedia) { say('Camera access is unavailable in this browser. You can still drag the tree or use the buttons.'); return; }
    const current=++run;
    cameraOn=true; button.textContent='Cancel'; root.dataset.camera='loading'; say('Waiting for camera permission…');
    try {
      const requested=await navigator.mediaDevices.getUserMedia({audio:false,video:{width:{ideal:480},height:{ideal:360},facingMode:'user'}});
      if(current!==run||!state.active) { requested.getTracks().forEach(track=>track.stop()); return; }
      stream=requested;
      stream.getVideoTracks().forEach(track=>track.addEventListener('ended',()=>{if(current===run) stop('Camera disconnected. You can still drag the tree or use the buttons.');},{once:true}));
      view.srcObject=stream; await view.play();
      if(current!==run) return;
      say('Loading hand tracking…');
      const detector=await loadDetector();
      if(current!==run) return;
      view.hidden=false; button.textContent='Stop Camera'; button.setAttribute('aria-pressed','true');
      root.dataset.camera='on'; say('Show the camera one open hand.');
      let palmTurn=goal, lastScan=-Infinity,lastVideo=-1,lastHand=performance.now(), lastEffect=-Infinity;
      const trackPose=createPoseTracker({
        light:()=>{lastEffect=performance.now();effect('light');},
        meteor:()=>{lastEffect=performance.now();effect('meteor');},
        pinchArmed:()=>{lastEffect=performance.now();say('Pinch detected. Release your fingers to launch a meteor.');},
        scatter:()=>{lastEffect=performance.now();effect('scatter');},
        recall:()=>{
          if(!recall()) return false;
          lastEffect=performance.now();
          return true;
        },
        armed:()=>{lastEffect=performance.now();say('Fist detected. Open your hand to scatter the stars.');},
        move:(delta,began)=>{if(began) palmTurn=goal; rotate(palmTurn+delta);},
      });
      function scan(now) {
        if(current!==run) return;
        if(now-lastScan>=80 && view.readyState>=2 && view.currentTime!==lastVideo) {
          lastScan=now; lastVideo=view.currentTime;
          try {
            const result=detector.detectForVideo(view,now);
            root.dataset.scanned='true';
            const hand=readHand(result.landmarks[0],view.videoWidth/view.videoHeight);
            trackPose(hand,now);
            if(hand) {
              lastHand=now;
              if(canRecall(now)) {
                if(now-lastEffect>2500) say('Make a fist to bring the stars back to the tree.');
              } else if(now-lastEffect>2500 && state.recallAt===Infinity) say('Hand detected. Make a fist, then open your hand to scatter the stars.');
            }
            else if(now-lastHand>900) say('Keep one hand fully in view.');
          } catch(error) { console.warn('Hand tracking unavailable',error); stop('Hand tracking is unavailable. You can still drag the tree or use the buttons.'); return; }
        }
        frame=requestAnimationFrame(scan);
      }
      frame=requestAnimationFrame(scan);
    } catch(error) {
      if(current!==run) return;
      const denied=['NotAllowedError','SecurityError'].includes(error.name);
      stop(denied?'Camera permission was not granted. You can still drag the tree or use the buttons.':'Could not start the camera or hand tracking. You can still drag the tree or use the buttons.');
    }
  }
  button.addEventListener('click',()=>cameraOn?stop():start());
  root.querySelector('[data-light]').addEventListener('click',()=>effect('light'));
  root.querySelector('[data-meteor]').addEventListener('click',()=>effect('meteor'));
  scatterButton.addEventListener('click',()=>{
    if(canRecall()) recall();
    else if(state.recallAt===Infinity) effect('scatter');
  });
  root.querySelectorAll('[data-rotate]').forEach(b=>b.addEventListener('click',()=>rotate(goal+Number(b.dataset.rotate)*.54)));
  zone.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0||!state.active) return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,turn:goal,moved:false};
    zone.setPointerCapture(e.pointerId);
  });
  zone.addEventListener('pointermove',e=>{
    if(drag?.id!==e.pointerId) return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(Math.abs(dx)>8&&Math.abs(dx)>Math.abs(dy)) drag.moved=true;
    if(drag.moved) rotate(drag.turn+dx*.012);
  });
  zone.addEventListener('pointerup',e=>{
    if(drag?.id!==e.pointerId) return;
    if(!drag.moved&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<10) effect('light');
    drag=null;
  });
  zone.addEventListener('lostpointercapture',()=>{drag=null;});
  const stopIfOn=()=>{if(cameraOn) stop();};
  addEventListener('pagehide',stopIfOn);
  document.addEventListener('visibilitychange',()=>{if(document.hidden) stopIfOn();});
  return {
    update(active,dt,reduced) {
      if(active!==state.active) {
        state.active=active; root.hidden=stage.inert=!active;
        if(!active){stopIfOn(); clearTimeout(flashTimer); clearScatter(); delete root.dataset.effect;
          drag=null; goal=state.turn=0; state.lightAt=state.meteorAt=-Infinity;}
        else { say(idle); measureLayout(); }
      }
      state.turn=reduced?goal:state.turn+(goal-state.turn)*(1-Math.exp(-dt*10));
      return state;
    },
  };
}
