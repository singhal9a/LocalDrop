import { useEffect, useMemo, useRef, useState } from "react";
import { createLocalDropOffer, type VerifiedLocalDropChannel } from "./lib/webrtcPeer";

type Transfer = { name: string; size: number };
type BrowserMode = "send" | "receive";
const formatBytes = (n:number) => n < 1024 ? `${n} B` : n < 1048576 ? `${(n/1024).toFixed(1)} KB` : n < 1073741824 ? `${(n/1048576).toFixed(1)} MB` : `${(n/1073741824).toFixed(2)} GB`;

function browserPeerId() {
  const key = "localdrop-peer-id";
  let id = sessionStorage.getItem(key);
  if (!id) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    id = Array.from(bytes, value => value.toString(16).padStart(2,"0")).join("");
    sessionStorage.setItem(key,id);
  }
  return id;
}

export default function App() {
  const [host,setHost]=useState(()=>window.location.origin);
  const [mode,setMode]=useState<BrowserMode>("send");
  const [sessionId,setSessionId]=useState("");
  const [code,setCode]=useState("");
  const [paired,setPaired]=useState(false);
  const [files,setFiles]=useState<File[]>([]);
  const [transfers,setTransfers]=useState<Transfer[]>([]);
  const [safetyNumber,setSafetyNumber]=useState("");
  const [peerNumber,setPeerNumber]=useState("");
  const [identityVerified,setIdentityVerified]=useState(false);
  const channelRef=useRef<VerifiedLocalDropChannel|null>(null);
  const [message,setMessage]=useState("Connect to an Android LocalDrop host on the same Wi-Fi network.");
  const [showSplash,setShowSplash]=useState(true);
  const [splashLeaving,setSplashLeaving]=useState(false);
  useEffect(()=>{
    if(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches){
      setShowSplash(false);
      return;
    }
    const leaveTimer=window.setTimeout(()=>setSplashLeaving(true),1650);
    const splashTimer=window.setTimeout(()=>setShowSplash(false),2200);
    return ()=>{
      window.clearTimeout(leaveTimer);
      window.clearTimeout(splashTimer);
    };
  },[]);
  const totalBytes=useMemo(()=>files.reduce((sum,file)=>sum+file.size,0),[files]);

  async function pair(){
    const base=host.trim().replace(/\/$/,"");
    if(!/^https?:\/\//i.test(base)||!sessionId.trim()||!code.trim()){setMessage("Enter the host address, session ID, and pairing code shown on Android.");return;}
    try{
      const response=await fetch(`${base}/api/v1/session/${encodeURIComponent(sessionId.trim())}/pair`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({peerId:browserPeerId(),pairingCode:code.trim(),deviceName:"Browser device"})});
      if(!response.ok)throw new Error(`Pairing request failed (${response.status}).`);
      const result=await response.json() as {status?:string};
      setPaired(result.status==="approved");
      setMessage(result.status==="approved"?"Paired. The Android host approved this browser.":"Pairing request sent. Approve this browser on Android, then request pairing again.");
    }catch(error){setMessage(error instanceof Error?error.message:"Could not reach the Android host. Check that both devices are on the same Wi-Fi.");}
  }

  async function establishSecureChannel(){
    const base=host.trim().replace(/\/$/,"");
    const peerId=browserPeerId();
    let offer: Awaited<ReturnType<typeof createLocalDropOffer>>|undefined;
    try{
      setMessage("Negotiating a direct LAN WebRTC connection…");
      offer=await createLocalDropOffer(peerId,sessionId.trim());
      const response=await fetch(`${base}/api/v1/session/${encodeURIComponent(sessionId.trim())}/webrtc/offer`,{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({peerId,sessionNonce:offer.sessionNonce,initiatorPeerId:offer.initiatorPeerId,responderPeerId:offer.responderPeerId,offerSdp:offer.offerSdp})
      });
      if(!response.ok)throw new Error(`WebRTC signaling failed (${response.status}).`);
      const result=await response.json() as {answerSdp:string;safetyNumber:string};
      const channel=await offer.acceptAnswer(result.answerSdp);
      if(result.safetyNumber!==channel.safetyNumber){
        channel.close();
        throw new Error("Android and browser derived different safety numbers. The peer connection was closed.");
      }
      channelRef.current=channel;
      setSafetyNumber(channel.safetyNumber);
      setIdentityVerified(false);
      setMessage("Connection negotiated. Compare the full safety number on both devices before confirming.");
    }catch(error){
      offer?.close();
      setMessage(error instanceof Error?error.message:"Could not establish a direct connection.");
    }
  }
  function confirmIdentity(){
    try{
      if(!channelRef.current)throw new Error("No negotiated peer connection.");
      channelRef.current.confirmPeerSafetyNumber(peerNumber);
      setIdentityVerified(true);
      setMessage("Safety number matched. Identity comparison complete; file transfer is still disabled in this prototype.");
    }catch(error){setMessage(error instanceof Error?error.message:"Safety number comparison failed.");}
  }
  function chooseFiles(list:FileList|null){setFiles(list?Array.from(list):[]);}
  function prepareFiles(){setTransfers(files.map(file=>({name:file.name,size:file.size})));setMessage("Files are selected locally. Sending remains disabled until authenticated encryption and the transfer endpoint are implemented.");}

  return <>
    {showSplash&&<div className={`splash-screen${splashLeaving?" splash-leaving":""}`} role="dialog" aria-modal="true" aria-label="LocalDrop launch screen">
      <div className="splash-art" aria-hidden="true">
        <span className="splash-orbit splash-orbit-one"/>
        <span className="splash-orbit splash-orbit-two"/>
        <span className="splash-mark">L<span className="splash-sun"/></span>
      </div>
      <div className="splash-wordmark">LocalDrop</div>
      <p className="splash-tagline">A little closer. A little simpler.</p>
      <div className="splash-credit"><span>CREATED BY</span><strong>Ankit Singhal</strong></div>
      <button className="splash-skip" onClick={()=>setShowSplash(false)}>Skip intro</button>
    </div>}
    <main className="shell">
    <header className="topbar"><a className="brand" href="#" aria-label="LocalDrop home"><span className="brand-mark">L<span/></span> LocalDrop</a><span className="privacy"><i/> LAN PROTOTYPE</span></header>
    <section className="hero"><p className="eyebrow">MADE FOR NEARBY SHARING</p><h1>Share nearby.<br/><em>Stay in control.</em></h1><p className="intro">Connect devices on your local Wi-Fi. No desktop app is needed for the browser experience. File transfer is not enabled in this preview yet.</p><div className="hero-accent"><span/> Soft by nature. Local by design.</div></section>
    <section className="mode-grid" aria-label="Choose transfer direction">
      <button type="button" className={`mode-card${mode==="send"?" selected":""}`} onClick={()=>setMode("send")} aria-pressed={mode==="send"}>
        <span className="mode-icon">↑</span>
        <strong>Send to phone</strong>
        <small>Choose files on this computer</small>
        <span className="mode-state">Preview · transfer not enabled</span>
      </button>
      <button type="button" className={`mode-card${mode==="receive"?" selected":""}`} onClick={()=>setMode("receive")} aria-pressed={mode==="receive"}>
        <span className="mode-icon">↓</span>
        <strong>Receive from phone</strong>
        <small>Prepare this computer to receive</small>
        <span className="mode-state">Preview · transfer not enabled</span>
      </button>
    </section>
    <section className="panel"><div className="panel-heading"><div><p className="eyebrow">01 / CONNECT</p><h2>{mode==="send"?"Connect to send":"Connect to receive"}</h2></div><span className={paired?"status online":"status"}>{paired?"Paired":"Not connected"}</span></div>
      <label>Android host address<input value={host} onChange={e=>setHost(e.target.value)} placeholder="Phone address (filled automatically)"/><small className="field-hint">When this page is opened from your phone\u2019s LocalDrop address, this is filled automatically.</small></label>
      <label>Session ID<input value={sessionId} onChange={e=>setSessionId(e.target.value)} placeholder="Session ID from the host"/></label>
      <label>Pairing code<input value={code} onChange={e=>setCode(e.target.value)} placeholder="Code shown on the host" inputMode="numeric" autoComplete="one-time-code"/></label>
      <button className="primary" onClick={pair}>Request pairing <span>→</span></button><p className="notice" role="status">{message}</p>
    </section>
    {paired&&<section className="panel"><div className="panel-heading"><div><p className="eyebrow">02 / VERIFY</p><h2>Authenticate this device</h2></div><span className={identityVerified?"status online":"status"}>{identityVerified?"Verified":"Not verified"}</span></div>
      {!safetyNumber?<button className="primary" onClick={establishSecureChannel}>Establish direct connection <span>→</span></button>:<><p className="notice">Compare this number with the Android host. Do not continue if any digit differs.</p><p className="safety-number">{safetyNumber}</p><label>Enter the number shown on Android<input value={peerNumber} onChange={e=>setPeerNumber(e.target.value)} placeholder="0000 0000" inputMode="numeric" autoComplete="off"/></label><button className="primary" onClick={confirmIdentity} disabled={identityVerified}>Confirm matching number</button></>}
    </section>}
    {mode==="send" ? <section className="panel"><div className="panel-heading"><div><p className="eyebrow">03 / SEND</p><h2>Choose files from this computer</h2></div><span className="muted">Preview only</span></div>
      <label className="dropzone"><span className="upload-icon">↑</span><strong>Choose files from this device</strong><small>Selection stays local. Sending is not available in this prototype.</small><input type="file" multiple onChange={e=>chooseFiles(e.target.files)}/></label>
      {files.length>0&&<div className="file-summary"><strong>{files.length} file(s) selected</strong><span>{formatBytes(totalBytes)}</span></div>}
      {transfers.map((file,index)=><div className="file-row" key={file.name+index}><span>{file.name}</span><small>{formatBytes(file.size)} · preview</small></div>)}
      <button className="secondary" disabled>File transfer is not available yet</button>
    </section> : <section className="panel"><div className="panel-heading"><div><p className="eyebrow">03 / RECEIVE</p><h2>Receive files on this computer</h2></div><span className="muted">Coming soon</span></div>
      <div className="receive-preview"><span className="receive-preview-icon">↓</span><strong>Ready when receiving is implemented</strong><p>This mode is reserved for receiving files sent from your Android phone. The current prototype can pair and negotiate a connection, but it cannot transfer file data yet.</p></div>
    </section>}
    <footer><span>LocalDrop · Early preview</span><span>Created by Ankit Singhal</span></footer>
    </main>
  </>;
}
