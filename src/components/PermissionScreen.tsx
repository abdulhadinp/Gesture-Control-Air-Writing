"use client";

import React from "react";

interface PermissionScreenProps {
  onGrant: () => void;
  error: string | null;
  loading: boolean;
}

const GESTURE_GUIDE = [
  { icon: "☝️", text: "Index only → Draw" },
  { icon: "✌️", text: "2 fingers → Erase" },
  { icon: "🖐️", text: "Open palm → Clear" },
  { icon: "🤟", text: "4 fingers → Pan" },
  { icon: "🤲", text: "2H pinch → Zoom" },
  { icon: "✊✊", text: "2 fists → Undo" },
];

export default function PermissionScreen({
  onGrant,
  error,
  loading,
}: PermissionScreenProps) {
  return (
    <div className="permission-overlay">
      <div className="permission-card">
        <div className="permission-icon">🖐️</div>
        <h1 className="permission-title">Air Writing Pro</h1>
        <p className="permission-desc">
          A gesture-controlled whiteboard powered by your camera.
          <br />
          Draw, erase, pan and zoom — just with your hand in the air.
        </p>

        {error && (
          <div className="error-banner" style={{ marginBottom: 20 }}>
            {error}
            <br />
            <small style={{ opacity: 0.7, marginTop: 6, display: "block" }}>
              Please allow camera access in your browser settings and reload.
            </small>
          </div>
        )}

        <button
          className="permission-btn"
          onClick={onGrant}
          disabled={loading}
        >
          {loading ? (
            <>
              <div className="loading-ring" style={{ width: 20, height: 20, borderWidth: 2 }} />
              Loading AI model…
            </>
          ) : (
            <>
              📷 Enable Camera &amp; Start
            </>
          )}
        </button>

        <div className="gesture-guide">
          {GESTURE_GUIDE.map((g) => (
            <div className="gesture-item" key={g.text}>
              <span>{g.icon}</span>
              <span>{g.text}</span>
            </div>
          ))}
        </div>

        <p
          style={{
            marginTop: 20,
            fontSize: 11,
            color: "#475569",
            lineHeight: 1.5,
          }}
        >
          Your camera feed is processed locally in your browser.
          <br />
          No video is ever uploaded or stored.
        </p>
      </div>

      <p style={{ fontSize: 12, color: "#334155" }}>
        Air Writing Pro — Open Source · MIT License
      </p>
    </div>
  );
}
