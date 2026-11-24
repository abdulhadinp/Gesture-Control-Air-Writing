import dynamic from "next/dynamic";

// Dynamically import the app (no SSR — needs browser APIs)
const AirWritingApp = dynamic(() => import("./AirWritingApp"), {
  ssr: false,
  loading: () => (
    <div
      style={{
        height: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#0d0d14",
        color: "#44b4ff",
        fontFamily: "monospace",
        gap: 16,
      }}
    >
      <div
        style={{
          width: 32,
          height: 32,
          borderRadius: "50%",
          border: "3px solid rgba(68,180,255,0.15)",
          borderTopColor: "#44b4ff",
          animation: "spin 0.9s linear infinite",
        }}
      />
      Loading Air Writing Pro…
    </div>
  ),
});

export default function HomePage() {
  return <AirWritingApp />;
}
