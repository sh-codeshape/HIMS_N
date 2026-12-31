import React, { useMemo, useRef, useState, useCallback, useEffect } from "react";
import UnifiedSlipSettingsTab from "./UnifiedSlipSettingsTab.jsx";
import printEngine from "../../services/printEngine.js";
import {
  DEFAULT_IPD_DISCHARGE_SETTINGS,
  SAMPLE_IPD_DISCHARGE,
} from "./ipdDischargePrintConfig.js";

export function IPDDischargePreview({ settings, data = SAMPLE_IPD_DISCHARGE }) {
  const iframeRef = useRef(null);
  const [iframeHeight, setIframeHeight] = useState(1100);

  const html = useMemo(() => {
    return printEngine.buildSlipHTML("ipd_discharge", data, settings, { isPreview: true });
  }, [settings, data]);

  const syncHeight = useCallback(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    try {
      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (!doc || !doc.body) return;
      const bodyHeight = doc.body.scrollHeight || 0;
      const docHeight = doc.documentElement?.scrollHeight || 0;
      const nextHeight = Math.max(bodyHeight, docHeight, 900);
      setIframeHeight(nextHeight);
    } catch {
      // ignore access errors
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(syncHeight, 150);
    return () => clearTimeout(timer);
  }, [html, syncHeight]);

  return (
    <div style={{ width: "100%", display: "flex", justifyContent: "center" }}>
      <div
        style={{
          width: "100%",
          maxWidth: "820px",
          margin: "0 auto",
          background: "#ffffff",
          borderRadius: "8px",
          border: "1px solid #cbd5e1",
          boxShadow: "0 4px 16px rgba(15, 23, 42, 0.1)",
          overflow: "hidden",
        }}
      >
        <iframe
          ref={iframeRef}
          title="Discharge Preview"
          srcDoc={html}
          onLoad={syncHeight}
          scrolling="no"
          style={{
            display: "block",
            width: "100%",
            height: `${iframeHeight}px`,
            border: "none",
            background: "#ffffff",
            overflow: "hidden",
          }}
        />
      </div>
    </div>
  );
}

export default function IPDDischargePrintSettings({ onOpenMaster }) {
  return <UnifiedSlipSettingsTab slipType="ipd_discharge" onOpenMaster={onOpenMaster} />;
}

export { DEFAULT_IPD_DISCHARGE_SETTINGS, SAMPLE_IPD_DISCHARGE };
