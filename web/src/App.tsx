import { useEffect, useMemo, useRef, useState } from "react";
import { createLocalDropOffer, type VerifiedLocalDropChannel } from "./lib/webrtcPeer";
import { sendFileToAndroid, type TransferProgress } from "./lib/fileTransfer";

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
  const [pairing,setPairing]=useState(false);
  const [files,setFiles]=useState<File[]>([]);
  const [transferBusy,setTransferBusy]=useState(false);
  const [transferProgress,setTransferProgress]=useState<TransferProgress|null>(null);
  const [transferStatus,setTransferStatus]=useState("");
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
    const pairingCode=code.trim();
    if(!/^https?:\/\//i.test(base)||!/^\d{6}$/.test(pairingCode)){
      setMessage("Enter the six-digit pairing code shown on the Android phone.");
      return;
    }
    const peerId=browserPeerId();
    setPairing(true);
    setPaired(false);
    setMessage("Requesting permission from the Android phone…");
    try{
      const response=await fetch(`${base}/api/v1/pair`,{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({peerId,pairingCode,deviceName:"Browser device"})
      });
      const result=await response.json() as {status?:string;sessionId?:string};
      if(!response.ok){
        if(response.status===401) throw new Error("That six-digit code is incorrect. Check the code shown on Android.");
        if(response.status===410) throw new Error("The Android session has expired. Start Receive again on the phone.");
        throw new Error(`Pairing request failed (${response.status}).`);
      }
      if(!result.sessionId) throw new Error("The phone did not return a session. Restart Receive on Android and try again.");
      setSessionId(result.sessionId);
      if(result.status==="approved"){
        setPaired(true);
        setMessage("Approved by Android. Establishing the direct connection…");
        await establishSecureChannel(result.sessionId);
        return;
      }
      setMessage("Request sent. Approve this browser on Android; LocalDrop will detect approval automatically. You do not need to enter the code again.");
      for(let attempt=0;attempt<120;attempt++){
        await new Promise(resolve=>window.setTimeout(resolve,1000));
        const statusResponse=await fetch(
          `${base}/api/v1/session/${encodeURIComponent(result.sessionId)}/peer/${encodeURIComponent(peerId)}/status`
        );
        if(statusResponse.status===410) throw new Error("The Android session expired while waiting for approval. Start Receive again.");
        if(!statusResponse.ok) throw new Error(`Could not check approval status (${statusResponse.status}).`);
        const peerStatus=await statusResponse.json() as {status?:string};
        if(peerStatus.status==="approved"){
          setPaired(true);
          setMessage("Approved by Android. Establishing the direct connection…");
          await establishSecureChannel(result.sessionId);
          return;
        }
      }
      setMessage("Still waiting for Android approval. The request is retained; approve it on the phone without re-entering the code.");
    }catch(error){
      setMessage(error instanceof Error?error.message:"Could not reach the Android phone. Check that both devices are on the same Wi-Fi.");
    }finally{
      setPairing(false);
    }
  }

  async function establishSecureChannel(activeSessionId=sessionId){
    const base=host.trim().replace(/\/$/,"");
    const peerId=browserPeerId();
    const session=activeSessionId.trim();
    if(!session){setMessage("No active Android session. Start Receive on the phone and pair again.");return;}
    let offer: Awaited<ReturnType<typeof createLocalDropOffer>>|undefined;
    try{
      setMessage("Negotiating a direct LAN WebRTC connection…");
      offer=await createLocalDropOffer(peerId,session);
      const response=await fetch(`${base}/api/v1/session/${encodeURIComponent(session)}/webrtc/offer`,{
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
      setMessage("Safety number matched. The direct channel is ready; approve each incoming file on Android.");
    }catch(error){setMessage(error instanceof Error?error.message:"Safety number comparison failed.");}
  }
  function chooseFiles(list:FileList|null){setFiles(list?Array.from(list):[]);setTransferStatus("");setTransferProgress(null);}

  async function sendSelectedFiles(){
    const channel=channelRef.current;
    if(!channel||!identityVerified){setMessage("Connect and verify the safety number before sending.");return;}
    if(files.length===0)return;
    setTransferBusy(true);setTransferStatus("");
    try{
      for(const file of files){
        const destination=await sendFileToAndroid(channel,file,progress=>{
          setTransferProgress(progress);
          const percent=progress.totalBytes===0?100:Math.round(progress.sentBytes/progress.totalBytes*100);
          const label=progress.phase==="connecting"?"Checking the Android file receiver…":progress.phase==="hashing"?"Preparing file checksum…":progress.phase==="waiting-approval"?"Android received the offer. Waiting for approval…":progress.phase==="sending"?`Sending ${percent}%`:progress.phase==="verifying"?"Verifying file on Android…":"Transfer complete";
          setTransferStatus(`${file.name}: ${label}`);
        });
        setTransferStatus(`${file.name} saved on phone (${destination}).`);
      }
      setFiles([]);setMessage("All selected files were transferred and verified.");
    }catch(error){setTransferStatus(error instanceof Error?error.message:"File transfer failed.");}
    finally{setTransferBusy(false);}
  }

  return <>
    {showSplash&&<div className={`splash-screen${splashLeaving?" splash-leaving":""}`} role="dialog" aria-modal="true" aria-label="LocalDrop launch screen">
      <div className="splash-art" aria-hidden="true">
        <span className="splash-orbit splash-orbit-one"/>
        <span className="splash-orbit splash-orbit-two"/>
        <img className="splash-mark-image" src="/localdrop-icon.svg" alt="" />
      </div>
      <div className="splash-wordmark">LocalDrop</div>
      <p className="splash-tagline">A little closer. A little simpler.</p>
      <div className="splash-credit"><span>CREATED BY</span><strong>Ankit Singhal</strong></div>
      <button className="splash-skip" onClick={()=>setShowSplash(false)}>Skip intro</button>
    </div>}
    <main className="shell">
    <header className="topbar"><a className="brand" href="#" aria-label="LocalDrop home"><img className="brand-mark-icon" src="/localdrop-icon.svg" alt="" /> LocalDrop</a><span className="privacy"><i/> LAN PROTOTYPE</span></header>
    <section className="hero"><p className="eyebrow">MADE FOR NEARBY SHARING</p><h1>Share nearby.<br/><em>Stay in control.</em></h1><p className="intro">Connect devices on your local Wi-Fi and transfer files directly over the encrypted peer connection. No desktop app or cloud file relay is used.</p><div className="hero-accent"><span/> Soft by nature. Local by design.</div></section>
    <section className="mode-grid" aria-label="Choose transfer direction">
      <button type="button" className={`mode-card${mode==="send"?" selected":""}`} onClick={()=>setMode("send")} aria-pressed={mode==="send"}>
        <span className="mode-icon">↑</span>
        <strong>Send to phone</strong>
        <small>Choose files on this computer</small>
        <span className="mode-state">Browser → Android</span>
      </button>
      <button type="button" className={`mode-card${mode==="receive"?" selected":""}`} onClick={()=>setMode("receive")} aria-pressed={mode==="receive"}>
        <span className="mode-icon">↓</span>
        <strong>Receive from phone</strong>
        <small>Prepare this computer to receive</small>
        <span className="mode-state">Android → Browser · next milestone</span>
      </button>
    </section>
    <section className="panel"><div className="panel-heading"><div><p className="eyebrow">01 / CONNECT</p><h2>{mode==="send"?"Connect to send":"Connect to receive"}</h2></div><span className={paired?"status online":"status"}>{paired?"Paired":"Not connected"}</span></div>
      <label>Android phone<input value={host} onChange={e=>setHost(e.target.value)} placeholder="Phone address (filled automatically)"/><small className="field-hint">This is normally filled in automatically because the page is served by your phone.</small></label>
      <label>Six-digit pairing code<input value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="123456" inputMode="numeric" autoComplete="one-time-code" maxLength={6}/></label>
      <button className="primary" onClick={pair} disabled={pairing||paired}>{pairing?"Waiting for phone approval…":paired?"Phone approved":"Connect"} <span>→</span></button><p className="notice" role="status">{message}</p>
      <p className="footnote">Only the six-digit code is needed. The session ID is exchanged automatically.</p>
    </section>
    {paired&&<section className="panel"><div className="panel-heading"><div><p className="eyebrow">02 / VERIFY</p><h2>Authenticate this device</h2></div><span className={identityVerified?"status online":"status"}>{identityVerified?"Verified":"Not verified"}</span></div>
      {!safetyNumber?<button className="primary" onClick={()=>establishSecureChannel()}>Establish direct connection <span>→</span></button>:<><p className="notice">Compare this number with the Android host. Do not continue if any digit differs.</p><p className="safety-number">{safetyNumber}</p><label>Enter the number shown on Android<input value={peerNumber} onChange={e=>setPeerNumber(e.target.value)} placeholder="0000 0000" inputMode="numeric" autoComplete="off"/></label><button className="primary" onClick={confirmIdentity} disabled={identityVerified}>Confirm matching number</button></>}
    </section>}
    {mode==="send" ? <section className="panel"><div className="panel-heading"><div><p className="eyebrow">03 / SEND</p><h2>Choose files from this computer</h2></div><span className={identityVerified?"status online":"status"}>{identityVerified?"Ready to send":"Verify first"}</span></div>
      <label className="dropzone"><span className="upload-icon">↑</span><strong>Choose files from this device</strong><small>Files stay on this computer until you send them. Each file needs approval on Android.</small><input type="file" multiple onChange={e=>chooseFiles(e.target.files)}/></label>
      {files.length>0&&<div className="file-summary"><strong>{files.length} file(s) selected</strong><span>{formatBytes(totalBytes)}</span></div>}
      {files.map((file,index)=><div className="file-row" key={file.name+index}><span>{file.name}</span><small>{formatBytes(file.size)} · selected</small></div>)}
      {transferProgress&&<div className="transfer-progress"><div className="file-summary"><strong>{transferProgress.fileName}</strong><span>{transferProgress.totalBytes===0?100:Math.round(transferProgress.sentBytes/transferProgress.totalBytes*100)}%</span></div><div className="progress-track"><div className="progress-fill" style={{width:`${transferProgress.totalBytes===0?100:Math.round(transferProgress.sentBytes/transferProgress.totalBytes*100)}%`}}/></div></div>}
      {transferStatus&&<p className="notice" role="status">{transferStatus}</p>}
      <button className="primary" onClick={sendSelectedFiles} disabled={!identityVerified||files.length===0||transferBusy}>{transferBusy?"Transferring…":`Send ${files.length||""} file(s) to phone`} <span>↑</span></button>
    </section> : <section className="panel"><div className="panel-heading"><div><p className="eyebrow">03 / RECEIVE</p><h2>Receive files on this computer</h2></div><span className="muted">Next milestone</span></div>
      <div className="receive-preview"><span className="receive-preview-icon">↓</span><strong>Phone-to-computer transfer is next</strong><p>The direct connection is established. The next milestone adds Android file selection, browser-side approval, and saving received files on this computer.</p></div>
    </section>}
    <footer><span>LocalDrop · Early preview</span><span>Created by Ankit Singhal</span></footer>
    </main>
  </>;
}
