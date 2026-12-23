import { useMemo, useState } from "react";

type Transfer = { name: string; size: number; status: "ready" | "sending" };

const formatBytes = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
};

export default function App() {
  const [host, setHost] = useState("http://192.168.1.10:8765");
  const [code, setCode] = useState("");
  const [connected, setConnected] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [message, setMessage] = useState("Connect to an Android LocalDrop host on the same Wi-Fi network.");

  const totalBytes = useMemo(() => files.reduce((sum, file) => sum + file.size, 0), [files]);

  async function pair() {
    const base = host.trim().replace(/\/$/, "");
    if (!/^https?:\/\//i.test(base) || !code.trim()) {
      setMessage("Enter the host address and the pairing code shown on the Android device.");
      return;
    }
    try {
      const response = await fetch(`${base}/api/v1/session/pair`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pairingCode: code.trim(), deviceName: navigator.userAgent.includes("Windows") ? "Windows browser" : "Desktop browser" })
      });
      if (!response.ok) throw new Error(`Pairing request failed (${response.status}).`);
      const result = await response.json() as { status?: string };
      setConnected(result.status === "approved");
      setMessage(result.status === "approved"
        ? "Paired. The Android host approved this browser."
        : "Pairing request sent. Approve this browser on the Android host.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not reach the Android host.");
    }
  }

  function chooseFiles(list: FileList | null) {
    setFiles(list ? Array.from(list) : []);
  }

  async function sendFiles() {
    // Upload is intentionally disabled until the Android server's finalized API and
    // authenticated transport are implemented. Do not send file bytes over a guessed endpoint.
    setTransfers(files.map(file => ({ name: file.name, size: file.size, status: "ready" })));
    setMessage("Files selected locally. Sending will be enabled when the authenticated Android transfer endpoint is implemented.");
  }

  return (
    <main className="shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="LocalDrop home"><span className="brand-mark">L</span> LocalDrop</a>
        <span className="privacy"><i /> No cloud relay</span>
      </header>

      <section className="hero">
        <p className="eyebrow">PRIVATE BY DESIGN</p>
        <h1>Your files.<br /><em>Your network.</em></h1>
        <p className="intro">Move files directly between devices on the same Wi-Fi. No account, no upload to a cloud drive.</p>
      </section>

      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">01 / CONNECT</p><h2>Join a nearby device</h2></div><span className={connected ? "status online" : "status"}>{connected ? "Paired" : "Not connected"}</span></div>
        <label>Android host address<input value={host} onChange={event => setHost(event.target.value)} placeholder="http://192.168.1.10:8765" /></label>
        <label>Pairing code<input value={code} onChange={event => setCode(event.target.value)} placeholder="Code shown on the host" inputMode="numeric" autoComplete="one-time-code" /></label>
        <button className="primary" onClick={pair}>Request pairing <span>→</span></button>
        <p className="notice" role="status">{message}</p>
      </section>

      <section className="panel">
        <div className="panel-heading"><div><p className="eyebrow">02 / TRANSFER</p><h2>Choose files to send</h2></div><span className="muted">Sender preview</span></div>
        <label className="dropzone">
          <span className="upload-icon">↑</span>
          <strong>Choose files from this device</strong>
          <small>Files stay in this browser until you choose to send.</small>
          <input type="file" multiple onChange={event => chooseFiles(event.target.files)} />
        </label>
        {files.length > 0 && <div className="file-summary"><strong>{files.length} file(s) selected</strong><span>{formatBytes(totalBytes)}</span></div>}
        {transfers.map(file => <div className="file-row" key={file.name}><span>{file.name}</span><small>{formatBytes(file.size)} · {file.status}</small></div>)}
        <button className="secondary" disabled={!connected || files.length === 0} onClick={sendFiles}>Send selected files</button>
        {!connected && <p className="footnote">Pairing and host approval are required before sending.</p>}
      </section>

      <footer><span>LocalDrop · Early preview</span><span>Direct device-to-device transfer</span></footer>
    </main>
  );
}
