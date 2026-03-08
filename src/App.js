import React, { useMemo, useState } from "react";
import { PDFDocument } from "pdf-lib";
import JSZip from "jszip";
import { saveAs } from "file-saver";
import "./App.css";

/* =========================
   STATIC AUTH (NO STORAGE)
   - Refresh/close tab => logged out
========================= */
const AUTH_USER = "admin";
const AUTH_PASS = "ChangeMe!2026";

function BadgeRow() {
  return (
    <div className="badgeRow">
      <span className="badge">Client-side only</span>
      <span className="badge">Max 20 PDFs</span>
      <span className="badge">No uploads</span>
      <span className="badge">ZIP download</span>
    </div>
  );
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return "";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let v = bytes;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v.toFixed(v >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

/* =========================
   LOGIN VIEW
========================= */
function LoginView({ onLogin }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");

  const doLogin = () => {
    setErr("");
    const u = username.trim();
    const p = password;

    if (u === AUTH_USER && p === AUTH_PASS) {
      onLogin({ username: u });
    } else {
      setErr("Invalid username or password.");
    }
  };

  return (
    <div className="authWrap">
      <div className="bgGlow" aria-hidden="true" />

      <div className="authCard">
        <div className="authBrand">
          <div className="brandMark" aria-hidden="true">
            L
          </div>
          <div>
            <div className="brandTitle">Invoice Logo Tool</div>
            <div className="brandSub">Sign in to continue</div>
          </div>
        </div>

        <BadgeRow />

        <div className="authForm">
          <label className="field">
            <span>Username</span>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              placeholder="admin"
            />
          </label>

          <label className="field">
            <span>Password</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              placeholder="••••••••"
              onKeyDown={(e) => {
                if (e.key === "Enter") doLogin();
              }}
            />
          </label>

          <button className="primaryBtn" onClick={doLogin}>
            Sign in
          </button>

          {err && <div className="authError">{err}</div>}

          <div className="authHint">
            Static auth: closing or refreshing the page logs you out.
          </div>
        </div>
      </div>
    </div>
  );
}

/* =========================
   MAIN APP
========================= */
export default function App() {
  const [session, setSession] = useState(null);

  const [pdfFiles, setPdfFiles] = useState([]);
  const [logoFile, setLogoFile] = useState(null);

  const [applyToAllPages, setApplyToAllPages] = useState(true);

  // Pak më e vogël
  const [logoWidth, setLogoWidth] = useState(65);

  // Kontroll në UI, por pozicioni real më poshtë është fiksuar për këtë format fature
  const [margin, setMargin] = useState(25);

  const [prefix, setPrefix] = useState("LOGO_");

  const [isProcessing, setIsProcessing] = useState(false);
  const [progressText, setProgressText] = useState("");
  const [progressPct, setProgressPct] = useState(0);

  const totalPdfBytes = useMemo(
    () => pdfFiles.reduce((sum, f) => sum + (f?.size || 0), 0),
    [pdfFiles]
  );

  const logout = () => {
    setSession(null);
    setPdfFiles([]);
    setLogoFile(null);
    setProgressText("");
    setProgressPct(0);
  };

  const onPickPdfs = (filesList) => {
    const arr = Array.from(filesList || []);
    const onlyPdf = arr.filter((f) => f.type === "application/pdf");
    setPdfFiles(onlyPdf.slice(0, 20));
  };

  const onPickLogo = (filesList) => {
    const f = (filesList && filesList[0]) || null;
    if (!f) return setLogoFile(null);

    const ok = f.type === "image/png" || f.type === "image/jpeg";
    if (!ok) {
      alert("Logo must be PNG or JPG.");
      return;
    }

    setLogoFile(f);
  };

  const validate = () => {
    if (!logoFile) return "Upload a logo (PNG/JPG).";
    if (!pdfFiles.length) return "Upload at least 1 PDF.";
    if (pdfFiles.length > 20) return "Max 20 PDFs.";
    if (!Number.isFinite(margin) || margin < 0 || margin > 200) {
      return "Margin must be 0–200.";
    }
    if (!Number.isFinite(logoWidth) || logoWidth < 20 || logoWidth > 400) {
      return "Logo width must be 20–400.";
    }
    return null;
  };

  const embedLogo = async (pdfDoc, logoBytes, mime) => {
    if (mime === "image/png") return await pdfDoc.embedPng(logoBytes);
    if (mime === "image/jpeg") return await pdfDoc.embedJpg(logoBytes);
    throw new Error("Logo must be PNG or JPG.");
  };

  const processAll = async () => {
    const err = validate();
    if (err) {
      alert(err);
      return;
    }

    setIsProcessing(true);
    setProgressText("Preparing...");
    setProgressPct(0);

    try {
      const zip = new JSZip();
      const logoBytes = await logoFile.arrayBuffer();

      for (let i = 0; i < pdfFiles.length; i++) {
        const file = pdfFiles[i];
        setProgressText(`Processing: ${file.name}`);
        setProgressPct(Math.round((i / pdfFiles.length) * 100));

        const pdfBytes = await file.arrayBuffer();
        const pdfDoc = await PDFDocument.load(pdfBytes);

        const logoImg = await embedLogo(pdfDoc, logoBytes, logoFile.type);
        const computedLogoHeight = (logoImg.height / logoImg.width) * logoWidth;

        const pages = pdfDoc.getPages();
        const targetPages = applyToAllPages ? pages : [pages[0]];

        targetPages.forEach((page) => {
          const { height } = page.getSize();

          // Pozicion i ri:
          // - pak më sipër që të mos mbulojë numrin e faturës
          // - pak fare më djathtas
          // - i align me fillimin e kornizës së tabelës
          const fixedLeftOffset = 35;
          const fixedTopOffset = 14;

          const x = fixedLeftOffset;
          const y = height - computedLogoHeight - fixedTopOffset;

          page.drawImage(logoImg, {
            x: Math.max(0, x),
            y: Math.max(0, y),
            width: logoWidth,
            height: computedLogoHeight,
          });
        });

        const outBytes = await pdfDoc.save();
        zip.file(`${prefix}${file.name}`, outBytes);
      }

      setProgressText("Creating ZIP...");
      setProgressPct(98);

      const blob = await zip.generateAsync({ type: "blob" });
      saveAs(blob, "invoices_with_logo.zip");

      setProgressText("Downloaded ✅");
      setProgressPct(100);
    } catch (e) {
      console.error(e);
      alert(`Error: ${e?.message || "Processing failed."}`);
      setProgressText("");
      setProgressPct(0);
    } finally {
      setIsProcessing(false);
      setTimeout(() => {
        setProgressText("");
        setProgressPct(0);
      }, 1600);
    }
  };

  const removePdf = (name) => {
    setPdfFiles((prev) => prev.filter((f) => f.name !== name));
  };

  const clearAll = () => {
    setPdfFiles([]);
  };

  if (!session) {
    return <LoginView onLogin={setSession} />;
  }

  const canGenerate = !!logoFile && pdfFiles.length > 0 && !isProcessing;

  return (
    <div className="app">
      <div className="bgGlow" aria-hidden="true" />

      <header className="header">
        <div className="brand">
          <div className="brandMark" aria-hidden="true">
            L
          </div>
          <div>
            <div className="brandTitle">Invoice Logo Tool</div>
            <div className="brandSub">
              Signed in as <b>{session.username}</b> • Refresh/close tab logs
              out
            </div>
          </div>
        </div>

        <div className="headerRight">
          <BadgeRow />
          <button className="ghostBtn" onClick={logout} type="button">
            Logout
          </button>
        </div>
      </header>

      <main className="grid">
        <section className="card">
          <div className="cardHeader">
            <h2>1) Invoices (PDF)</h2>
            <div className="muted">
              {pdfFiles.length
                ? `${pdfFiles.length} PDFs • ${formatBytes(totalPdfBytes)}`
                : "No PDFs selected"}
            </div>
          </div>

          <div className="uploadBox">
            <input
              id="pdfInput"
              className="fileInput"
              type="file"
              accept="application/pdf"
              multiple
              disabled={isProcessing}
              onChange={(e) => onPickPdfs(e.target.files)}
            />
            <label
              className={`uploadCta ${isProcessing ? "disabled" : ""}`}
              htmlFor="pdfInput"
            >
              <div className="uploadIcon" aria-hidden="true">
                ⬆
              </div>
              <div>
                <div className="uploadTitle">Select PDFs (up to 20)</div>
                <div className="uploadHint">
                  Client-side processing. Nothing is uploaded.
                </div>
              </div>
            </label>
          </div>

          <div className="listWrap">
            <div className="listHeader">
              <div className="listTitle">Files</div>
              <button
                className="ghostBtn"
                type="button"
                onClick={clearAll}
                disabled={isProcessing || pdfFiles.length === 0}
              >
                Clear
              </button>
            </div>

            {pdfFiles.length === 0 ? (
              <div className="empty">
                Upload 1–20 PDF invoices to continue.
              </div>
            ) : (
              <ul className="fileList">
                {pdfFiles.map((f) => (
                  <li className="fileItem" key={f.name}>
                    <div className="fileMeta">
                      <div className="fileName" title={f.name}>
                        {f.name}
                      </div>
                      <div className="fileSize">{formatBytes(f.size)}</div>
                    </div>
                    <button
                      className="iconBtn"
                      type="button"
                      onClick={() => removePdf(f.name)}
                      disabled={isProcessing}
                      title="Remove"
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="note">
            PDFs are read in RAM only. Closing the tab clears everything.
          </div>
        </section>

        <section className="card">
          <div className="cardHeader">
            <h2>2) Logo + Settings</h2>
            <div className="muted">
              {logoFile
                ? `${logoFile.name} • ${formatBytes(logoFile.size)}`
                : "No logo selected"}
            </div>
          </div>

          <div className="uploadBox">
            <input
              id="logoInput"
              className="fileInput"
              type="file"
              accept="image/png,image/jpeg"
              disabled={isProcessing}
              onChange={(e) => onPickLogo(e.target.files)}
            />
            <label
              className={`uploadCta ${isProcessing ? "disabled" : ""}`}
              htmlFor="logoInput"
            >
              <div className="uploadIcon" aria-hidden="true">
                🖼
              </div>
              <div>
                <div className="uploadTitle">Upload Logo (PNG/JPG)</div>
                <div className="uploadHint">
                  Small logo positioned upper-left and aligned with the table
                </div>
              </div>
            </label>
          </div>

          <div className="controls">
            <label className="check">
              <input
                type="checkbox"
                checked={applyToAllPages}
                disabled={isProcessing}
                onChange={(e) => setApplyToAllPages(e.target.checked)}
              />
              <span>Apply to all pages (uncheck = first page only)</span>
            </label>

            <div className="twoCol">
              <label className="field">
                <span>Margin (px)</span>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={margin}
                  disabled={isProcessing}
                  onChange={(e) =>
                    setMargin(clamp(Number(e.target.value), 0, 200))
                  }
                />
              </label>

              <label className="field">
                <span>Logo width (px)</span>
                <input
                  type="number"
                  min={20}
                  max={400}
                  value={logoWidth}
                  disabled={isProcessing}
                  onChange={(e) =>
                    setLogoWidth(clamp(Number(e.target.value), 20, 400))
                  }
                />
              </label>
            </div>

            <label className="field">
              <span>Output prefix</span>
              <input
                type="text"
                value={prefix}
                disabled={isProcessing}
                onChange={(e) => setPrefix(e.target.value)}
              />
            </label>
          </div>

          <div className="actions">
            <button
              className="primaryBtn"
              onClick={processAll}
              disabled={!canGenerate}
            >
              {isProcessing ? "Processing..." : "Generate & Download ZIP"}
            </button>

            <div className="progress">
              <div
                className="progressBar"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="progressText">
              {progressText ||
                (canGenerate ? "Ready." : "Upload PDFs + logo to continue.")}
            </div>
          </div>

        </section>
      </main>

      <footer className="footer">
        Ready for production static hosting. No backend, no uploads, no
        database.
      </footer>
    </div>
  );
}