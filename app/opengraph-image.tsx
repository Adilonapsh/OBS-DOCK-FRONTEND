import { ImageResponse } from "next/og";
import { WIDGET_CATALOG } from "@/lib/auth/widgets";
import { SITE_TITLE } from "@/lib/seo";

export const alt = SITE_TITLE;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const CHIPS = [
  "Scene switcher",
  "Chat & poll overlay",
  `${WIDGET_CATALOG.length} widget`,
  "WebSocket privat",
];

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          position: "relative",
          overflow: "hidden",
          padding: "64px 72px",
          backgroundColor: "#05060b",
          backgroundImage:
            "linear-gradient(135deg, #0b1226 0%, #0a0f1d 48%, #061019 100%)",
          color: "#ffffff",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: -220,
            left: 700,
            width: 560,
            height: 560,
            borderRadius: 999,
            backgroundColor: "#3050d8",
            opacity: 0.25,
            display: "flex",
          }}
        />
        <div
          style={{
            position: "absolute",
            bottom: -260,
            left: -140,
            width: 480,
            height: 480,
            borderRadius: 999,
            backgroundColor: "#0ea5b7",
            opacity: 0.18,
            display: "flex",
          }}
        />

        <div style={{ display: "flex", alignItems: "center" }}>
          <div
            style={{
              width: 58,
              height: 58,
              borderRadius: 16,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              backgroundImage: "linear-gradient(135deg, #6d8cff 0%, #22d3ee 100%)",
              color: "#04060d",
              fontSize: 34,
              fontWeight: 800,
            }}
          >
            K
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              marginLeft: 18,
            }}
          >
            <div style={{ fontSize: 30, fontWeight: 800, letterSpacing: "-0.02em" }}>
              Keluno
            </div>
            <div style={{ fontSize: 16, color: "#8b93a7", marginTop: 2 }}>
              OBS control &amp; stream widgets
            </div>
          </div>
          <div
            style={{
              marginLeft: "auto",
              display: "flex",
              alignItems: "center",
              border: "1px solid rgba(255,255,255,0.14)",
              borderRadius: 999,
              padding: "9px 18px",
              fontSize: 16,
              color: "#c3c9d6",
            }}
          >
            <div
              style={{
                width: 8,
                height: 8,
                borderRadius: 999,
                backgroundColor: "#34d399",
                marginRight: 10,
                display: "flex",
              }}
            />
            app.obsdock.com
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              fontSize: 17,
              letterSpacing: "0.2em",
              color: "#7aa2ff",
              textTransform: "uppercase",
              marginBottom: 20,
            }}
          >
            Live stream toolkit
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 66,
              lineHeight: 1.1,
              fontWeight: 800,
              letterSpacing: "-0.03em",
              maxWidth: 960,
            }}
          >
            Kontrol OBS &amp; widget stream dari browser.
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 26,
              lineHeight: 1.4,
              color: "#9aa3b5",
              marginTop: 18,
              maxWidth: 880,
            }}
          >
            {WIDGET_CATALOG.length} overlay real-time, scene switcher, dan audio
            lewat WebSocket privat. Gratis, setup 60 detik.
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center" }}>
          {CHIPS.map((chip) => (
            <div
              key={chip}
              style={{
                display: "flex",
                border: "1px solid rgba(255,255,255,0.12)",
                backgroundColor: "rgba(255,255,255,0.04)",
                borderRadius: 999,
                padding: "10px 18px",
                fontSize: 18,
                color: "#cdd4e2",
                marginRight: 12,
              }}
            >
              {chip}
            </div>
          ))}
          <div
            style={{
              display: "flex",
              marginLeft: "auto",
              fontSize: 18,
              color: "#8b93a7",
            }}
          >
            obsdock.com
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
