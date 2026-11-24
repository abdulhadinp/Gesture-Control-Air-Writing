# 🖐️ Air Writing Pro — Web Edition

> A gesture-controlled virtual whiteboard that runs entirely in your browser.  
> No installation. No stylus. Just your hand and your camera.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/YOUR_USERNAME/air-writing-pro)
![Next.js](https://img.shields.io/badge/Next.js-14-black?logo=next.js)
![MediaPipe](https://img.shields.io/badge/MediaPipe-Hands-orange)
![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?logo=typescript)
![Vercel](https://img.shields.io/badge/Deployed-Vercel-black?logo=vercel)

---

## ✨ Features

| Gesture | Action |
|---------|--------|
| ☝️ Index finger only | Draw |
| ✌️ Index + Middle | Erase |
| 🖐️ Open palm | Clear canvas |
| 🤟 4 fingers (no thumb) | Pan canvas |
| 🤲 Both hands pinch (index tips) | Zoom in/out |
| ✊✊ Both fists | Undo |
| 🤲🤲 Both open palms | Clear canvas (2-hand) |

**Plus:**
- 🎨 8 colours with live swatch picker
- 🖌️ 5 brush sizes + 3 eraser sizes  
- ↩️ 50-step undo history
- 📐 Adaptive EMA cursor smoothing (slow = precise, fast = fluid)
- 💾 One-click PNG export
- 📊 Live FPS counter + gesture label HUD
- 🦴 Hand skeleton overlay (toggleable)
- 📷 Camera preview (toggleable)
- 🌐 Works in any modern browser — no install needed
- 🔒 All processing is local — no video uploaded

---

## 🚀 Run Locally

```bash
git clone https://github.com/YOUR_USERNAME/air-writing-pro.git
cd air-writing-pro
npm install
npm run dev
```

Then open **http://localhost:3000** and allow camera access.

---

## 🌐 Deploy to Vercel

1. Push this repo to GitHub
2. Go to [vercel.com](https://vercel.com) → **Add New Project**
3. Import your GitHub repo
4. Click **Deploy** — done!

The `vercel.json` already sets the correct `Permissions-Policy: camera=*` headers.

---

## ⌨️ Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `P` | Switch to Pen |
| `E` | Switch to Eraser |
| `C` | Clear canvas |
| `U` | Undo |
| `S` | Save PNG |
| `+` / `-` | Zoom in / out |
| `0` | Reset view |

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| Framework | **Next.js 14** (App Router) |
| Hand tracking | **MediaPipe Hands** (CDN, runs in-browser) |
| Drawing engine | **HTML5 Canvas 2D** (custom infinite canvas) |
| Styling | **Tailwind CSS** |
| Language | **TypeScript** |
| Deployment | **Vercel** |

---

## 📁 Project Structure

```
src/
├── app/
│   ├── layout.tsx          # HTML shell, metadata
│   ├── page.tsx            # SSR-safe entry (dynamic import)
│   ├── AirWritingApp.tsx   # Main client component
│   └── globals.css         # Design system CSS
├── components/
│   ├── Toolbar.tsx         # Top toolbar (tools, colours, actions)
│   ├── GestureHUD.tsx      # Overlay: gesture badge, FPS, cursor ring
│   └── PermissionScreen.tsx # Camera permission / splash screen
├── hooks/
│   └── useAirWriting.ts    # Main orchestration hook
└── lib/
    ├── drawingCanvas.ts    # Drawing engine (pan, zoom, undo, export)
    ├── gestureController.ts # Gesture classification (majority-vote)
    └── handTracker.ts      # MediaPipe landmark → finger states
```

---

## 🔮 Future Enhancements

- [ ] Text tool (type with keyboard while hovering)
- [ ] Shape recognition (draw circle/rect gestures)
- [ ] Multi-page / layers
- [ ] Real-time collaboration (via WebSockets)
- [ ] Dark/light theme toggle
- [ ] Mobile touch fallback
- [ ] Accessibility mode

---

## 📄 License

MIT — free to use, modify, and distribute.

---

> Originally built as a Python/OpenCV/MediaPipe desktop app.  
> This is the web port — same gestures, runs everywhere with zero install.
