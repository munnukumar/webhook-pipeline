import Head from "next/head";
import Link from "next/link";

export default function Home() {
  return (
    <>
      <Head>
        <title>Webhook Processing Pipeline</title>
        <meta
          name="description"
          content="Full-stack webhook processing with FCM notifications"
        />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>

      <div
        style={{
          minHeight: "100vh",
          backgroundColor: "#f9fafb",
          padding: "40px 20px",
        }}
      >
        <div style={{ maxWidth: "900px", margin: "0 auto", textAlign: "center" }}>
          <h1
            style={{
              fontSize: "32px",
              fontWeight: "bold",
              marginBottom: "15px",
              color: "#111827",
            }}
          >
            Webhook Processing Pipeline
          </h1>
          <p
            style={{
              fontSize: "16px",
              color: "#4b5563",
              marginBottom: "30px",
              lineHeight: "1.5",
            }}
          >
            A simple, scalable system to process third-party webhooks, queue
            events, and send instant notifications.
          </p>

          {/* Buttons */}
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "12px",
              justifyContent: "center",
              marginBottom: "40px",
            }}
          >
            <Link
              href="/admin/events"
              style={{
                backgroundColor: "#2563eb",
                color: "white",
                padding: "12px 20px",
                borderRadius: "6px",
                textDecoration: "none",
                fontWeight: "bold",
                fontSize: "14px",
              }}
            >
              View Event Dashboard
            </Link>
            <Link
              href="/api/health"
              style={{
                backgroundColor: "#16a34a",
                color: "white",
                padding: "12px 20px",
                borderRadius: "6px",
                textDecoration: "none",
                fontWeight: "bold",
                fontSize: "14px",
              }}
            >
              Check System Health
            </Link>
          </div>

          {/* Features */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr",
              gap: "20px",
              textAlign: "left",
              maxWidth: "700px",
              margin: "0 auto",
            }}
          >
        
          </div>

          {/* Quick Links */}
          <div style={{ marginTop: "50px" }}>
            <h2
              style={{
                fontSize: "20px",
                fontWeight: "bold",
                marginBottom: "15px",
                color: "#111827",
              }}
            >
              Quick Links
            </h2>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "center",
                gap: "12px",
              }}
            >
              <a href="/api/health" style={{ color: "#2563eb", textDecoration: "underline" }}>
                Health Check
              </a>
              <a href="/api/metrics" style={{ color: "#2563eb", textDecoration: "underline" }}>
                Metrics
              </a>
              <Link href="/admin/events" style={{ color: "#2563eb", textDecoration: "underline" }}>
                Event Dashboard
              </Link>
              <a href="https://github.com" style={{ color: "#2563eb", textDecoration: "underline" }}>
                Source Code
              </a>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
