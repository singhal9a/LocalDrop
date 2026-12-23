import { useMemo, useState } from "react";

type Transfer = { name: string; size: number };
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
  const [host,setHost]=useState("http://192.168.1.10:8765");
  const [sessionId,setSessionId]=useState("");
  const [code,setCode]=useState("");
  const [paired,setPaired]=useState(false);
  const [files,setFiles]=useState<File[]>([]);
  const [transfers,setTransfers]=useState<Transfer[]>([]);
  const [message,setMessage]=useState("Connect to an Android LocalDrop host on the same Wi-Fi network.");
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
  function chooseFiles(list:FileList|null){setFiles(list?Array.from(list):[]);}
  function prepareFiles(){setTransfers(files.map(file=>({name:file.name,size:file.size})));setMessage("Files are selected locally. Sending remains disabled until authenticated encryption and the transfer endpoint are implemented.");}

  return <main className="shell">
    <header className="topbar"><a className="brand" href="#" aria-label="LocalDrop home"><span className="brand-mark">L</span> LocalDrop</a><span className="privacy"><i/> No cloud relay</span></header>
    <section className="hero"><p className="eyebrow">PRIVATE BY DESIGN</p><h1>Your files.<br/><em>Your network.</em></h1><p className="intro">Move files directly between devices on the same Wi-Fi. No account, no upload to a cloud drive.</p></section>
    <section className="panel"><div className="panel-heading"><div><p className="eyebrow">01 / CONNECT</p><h2>Join a nearby device</h2></div><span className={paired?"status online":"status"}>{paired?"Paired":"Not connected"}</span></div>
      <label>Android host address<input value={host} onChange={e=>setHost(e.target.value)} placeholder="http://192.168.1.10:8765"/></label>
      <label>Session ID<input value={sessionId} onChange={e=>setSessionId(e.target.value)} placeholder="Session ID from the host"/></label>
      <label>Pairing code<input value={code} onChange={e=>setCode(e.target.value)} placeholder="Code shown on the host" inputMode="numeric" autoComplete="one-time-code"/></label>
      <button className="primary" onClick={pair}>Request pairing <span>→</span></button><p className="notice" role="status">{message}</p>
    </section>
    <section className="panel"><div className="panel-heading"><div><p className="eyebrow">02 / TRANSFER</p><h2>Choose files to send</h2></div><span className="muted">Preview</span></div>
      <label className="dropzone"><span className="upload-icon">↑</span><strong>Choose files from this device</strong><small>Files stay in this browser until you choose to send.</small><input type="file" multiple onChange={e=>chooseFiles(e.target.files)}/></label>
      {files.length>0&&<div className="file-summary"><strong>{files.length} file(s) selected</strong><span>{formatBytes(totalBytes)}</span></div>}
      {transfers.map((file,index)=><div className="file-row" key={file.name+index}><span>{file.name}</span><small>{formatBytes(file.size)} · ready</small></div>)}
      <button className="secondary" disabled={!paired||files.length===0} onClick={prepareFiles}>Prepare selected files</button>{!paired&&<p className="footnote">Pairing and host approval are required before sending.</p>}
    </section>
    <footer><span>LocalDrop · Early preview</span><span>Direct device-to-device transfer</span></footer>
  </main>;
}
