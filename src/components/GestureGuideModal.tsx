"use client";

import React from "react";

interface GestureGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const GESTURES = [
  {
    icon: "☝️",
    title: "1 Finger (Index)",
    action: "Draw in Air",
    desc: "Extend your index finger with other fingers curled. Move smoothly to draw lines in the air.",
    badge: "Draw",
    badgeColor: "bg-emerald-500/20 text-emerald-400 border-emerald-500/40",
  },
  {
    icon: "✌️",
    title: "2 Fingers (Index + Middle)",
    action: "Eraser",
    desc: "Raise index and middle fingers together like a peace sign to erase drawings.",
    badge: "Erase",
    badgeColor: "bg-purple-500/20 text-purple-400 border-purple-500/40",
  },
  {
    icon: "🖐️",
    title: "Open Palm (5 Fingers)",
    action: "Clear All",
    desc: "Open all 5 fingers facing the camera to instantly wipe the entire whiteboard.",
    badge: "Clear",
    badgeColor: "bg-red-500/20 text-red-400 border-red-500/40",
  },
  {
    icon: "🤟",
    title: "4 Fingers (No Thumb)",
    action: "Pan Canvas",
    desc: "Keep thumb tucked into palm and 4 fingers up. Move hand to shift the canvas view.",
    badge: "Pan",
    badgeColor: "bg-amber-500/20 text-amber-400 border-amber-500/40",
  },
  {
    icon: "⏱️",
    title: "Air Dwell Click",
    action: "Click Any Button",
    desc: "Hover your index finger over any toolbar button. Hold for 1 second — watch the circle fill up to click!",
    badge: "Air Click",
    badgeColor: "bg-sky-500/20 text-sky-400 border-sky-500/40",
  },
  {
    icon: "🤲",
    title: "2-Hand Index Pinch",
    action: "Zoom In / Out",
    desc: "Raise index fingers on both hands. Spread hands apart to zoom in, bring together to zoom out.",
    badge: "Zoom",
    badgeColor: "bg-cyan-500/20 text-cyan-400 border-cyan-500/40",
  },
  {
    icon: "✊✊",
    title: "2 Fists",
    action: "Undo",
    desc: "Make fists with both hands simultaneously to undo your last action.",
    badge: "Undo",
    badgeColor: "bg-indigo-500/20 text-indigo-400 border-indigo-500/40",
  },
  {
    icon: "🖐️🖐️",
    title: "2 Open Palms",
    action: "2H Clear",
    desc: "Show both open palms to completely clear the whiteboard.",
    badge: "Clear",
    badgeColor: "bg-rose-500/20 text-rose-400 border-rose-500/40",
  },
];

export default function GestureGuideModal({
  isOpen,
  onClose,
}: GestureGuideModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-[#10101a] border border-cyan-500/30 rounded-2xl p-6 shadow-2xl text-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 mb-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <span className="text-3xl">🖐️</span>
            <div>
              <h2 className="text-xl font-bold text-white tracking-wide">
                Air Writing Pro — Gesture Guide
              </h2>
              <p className="text-xs text-slate-400">
                Control everything with your hands in the air or by touch/mouse.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-xl flex items-center justify-center bg-white/5 hover:bg-red-500/20 hover:text-red-400 border border-white/10 hover:border-red-500/40 transition-colors"
            title="Close"
          >
            ✕
          </button>
        </div>

        {/* Feature Highlight: Air Click */}
        <div className="mb-4 p-3.5 rounded-xl bg-gradient-to-r from-cyan-950/60 to-purple-950/60 border border-cyan-500/30 flex items-center gap-3">
          <span className="text-2xl animate-pulse">⏱️</span>
          <div className="text-xs text-slate-300">
            <strong className="text-cyan-300 block text-sm font-semibold mb-0.5">
              Air Click Anywhere!
            </strong>
            Point your index finger at any button or colour above and hold still for 1 second.
            A circular timer fills up around your fingertip and triggers the click!
          </div>
        </div>

        {/* Gestures Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
          {GESTURES.map((g) => (
            <div
              key={g.title}
              className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 hover:border-cyan-500/30 transition-all flex flex-col justify-between"
            >
              <div className="flex items-start justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-2xl">{g.icon}</span>
                  <span className="font-semibold text-sm text-white">
                    {g.title}
                  </span>
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${g.badgeColor}`}
                >
                  {g.badge}
                </span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                {g.desc}
              </p>
            </div>
          ))}
        </div>

        {/* Action Button (also air-clickable with dwell timer) */}
        <div className="flex justify-center">
          <button
            onClick={onClose}
            className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-purple-600 hover:from-cyan-400 hover:to-purple-500 text-white font-semibold text-sm shadow-lg shadow-cyan-500/20 hover:shadow-cyan-500/30 transition-all transform hover:-translate-y-0.5"
          >
            ✓ Got It, Let&apos;s Draw!
          </button>
        </div>
      </div>
    </div>
  );
}
