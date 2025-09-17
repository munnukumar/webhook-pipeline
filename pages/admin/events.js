import { useState, useEffect } from "react";
import Head from "next/head";

export default function AdminEvents() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [metrics, setMetrics] = useState({});
  const [replayingEvent, setReplayingEvent] = useState(null);

  useEffect(() => {
    fetchEvents();
    fetchMetrics();

    const interval = setInterval(() => {
      fetchEvents();
      fetchMetrics();
    }, 5000);

    return () => clearInterval(interval);
  }, [search]);

  const fetchEvents = async () => {
    try {
      const params = new URLSearchParams();
      if (search) params.append("search", search);
      params.append("limit", "20");

      const response = await fetch(`/api/admin/events?${params}`);
      const data = await response.json();

      if (response.ok) {
        setEvents(data.events);
      }
    } catch (error) {
      console.error("Failed to fetch events:", error);
    } finally {
      setLoading(false);
    }
  };

  const fetchMetrics = async () => {
    try {
      const response = await fetch("/api/metrics");
      const data = await response.json();

      if (response.ok) {
        setMetrics(data);
      }
    } catch (error) {
      console.error("Failed to fetch metrics:", error);
    }
  };

  const handleReplay = async (eventId) => {
    setReplayingEvent(eventId);

    try {
      const response = await fetch("/api/admin/events", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "replay",
          event_id: eventId,
        }),
      });

      const data = await response.json();

      if (response.ok) {
        alert(`Event ${eventId} replayed successfully`);
        fetchEvents();
      } else {
        alert(`Failed to replay event: ${data.error}`);
      }
    } catch (error) {
      alert(`Error replaying event: ${error.message}`);
    } finally {
      setReplayingEvent(null);
    }
  };

  const getStatusStyle = (status) => {
    const base = {
      padding: "2px 6px",
      borderRadius: "4px",
      fontSize: "12px",
      fontWeight: "bold",
    };
    switch (status) {
      case "queued":
        return { ...base, backgroundColor: "#dbeafe", color: "#1e40af" };
      case "processing":
        return { ...base, backgroundColor: "#fef3c7", color: "#92400e" };
      case "sent":
        return { ...base, backgroundColor: "#dcfce7", color: "#166534" };
      case "failed":
        return { ...base, backgroundColor: "#fee2e2", color: "#991b1b" };
      default:
        return { ...base, backgroundColor: "#f3f4f6", color: "#374151" };
    }
  };

  const formatTimestamp = (timestamp) => {
    return new Date(timestamp).toLocaleString();
  };

  return (
    <>
      <Head>
        <title>Admin Events - Webhook Pipeline</title>
      </Head>

      <div style={{ minHeight: "100vh", backgroundColor: "#f9fafb", padding: "20px" }}>
        <div style={{ maxWidth: "1200px", margin: "0 auto" }}>
          <h1 style={{ fontSize: "24px", fontWeight: "bold", marginBottom: "10px" }}>
            Event Dashboard
          </h1>
          <p style={{ color: "#6b7280", marginBottom: "20px" }}>
            Monitor and manage webhook events
          </p>

          {/* Metrics */}
          <div style={{ display: "flex", gap: "10px", marginBottom: "20px" }}>
            {[
              { label: "Received", value: metrics.received || 0 },
              { label: "Sent", value: metrics.sent || 0 },
              { label: "Failed", value: metrics.failed || 0 },
              { label: "Dead Letter", value: metrics.dlq || 0 },
              { label: "Success Rate", value: `${metrics.successRate || 0}%` },
            ].map((m, idx) => (
              <div
                key={idx}
                style={{
                  flex: 1,
                  backgroundColor: "white",
                  padding: "12px",
                  borderRadius: "6px",
                  boxShadow: "0 1px 3px rgba(0,0,0,0.1)",
                  textAlign: "center",
                }}
              >
                <div style={{ fontSize: "18px", fontWeight: "bold" }}>{m.value}</div>
                <div style={{ fontSize: "12px", color: "#6b7280" }}>{m.label}</div>
              </div>
            ))}
          </div>

          {/* Search */}
          <input
            type="text"
            placeholder="Search by event ID..."
            style={{
              width: "100%",
              padding: "8px 12px",
              marginBottom: "20px",
              border: "1px solid #d1d5db",
              borderRadius: "6px",
            }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          {/* Events Table */}
          <div style={{ backgroundColor: "white", borderRadius: "6px", overflow: "hidden" }}>
            <div style={{ padding: "12px", borderBottom: "1px solid #e5e7eb" }}>
              <h2 style={{ fontSize: "16px", fontWeight: "bold" }}>Recent Events</h2>
              <p style={{ fontSize: "12px", color: "#6b7280" }}>
                Last 20 events processed by the system
              </p>
            </div>

            {loading ? (
              <div style={{ padding: "20px", textAlign: "center", color: "#6b7280" }}>
                Loading events...
              </div>
            ) : events.length === 0 ? (
              <div style={{ padding: "20px", textAlign: "center", color: "#6b7280" }}>
                No events found
              </div>
            ) : (
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ backgroundColor: "#f9fafb", textAlign: "left" }}>
                    {[
                      "Event ID",
                      "Status",
                      "Order ID",
                      "User ID",
                      "Amount",
                      "Timestamp",
                      "Retries",
                      "Actions",
                    ].map((h, i) => (
                      <th key={i} style={{ padding: "8px 12px", fontSize: "12px", color: "#6b7280" }}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {events.map((event) => (
                    <tr key={event.event_id} style={{ borderTop: "1px solid #e5e7eb" }}>
                      <td style={{ padding: "8px 12px", fontFamily: "monospace" }}>
                        {event.event_id}
                      </td>
                      <td style={{ padding: "8px 12px" }}>
                        <span style={getStatusStyle(event.status)}>{event.status}</span>
                      </td>
                      <td style={{ padding: "8px 12px" }}>{event.data?.order_id}</td>
                      <td style={{ padding: "8px 12px" }}>{event.data?.userId}</td>
                      <td style={{ padding: "8px 12px" }}>
                        ${(event.data?.amount / 100).toFixed(2)}
                      </td>
                      <td style={{ padding: "8px 12px" }}>{formatTimestamp(event.timestamp)}</td>
                      <td style={{ padding: "8px 12px" }}>{event.retryCount || 0}</td>
                      <td style={{ padding: "8px 12px" }}>
                        {event.status === "failed" && (
                          <button
                            onClick={() => handleReplay(event.event_id)}
                            disabled={replayingEvent === event.event_id}
                            style={{
                              padding: "4px 8px",
                              fontSize: "12px",
                              border: "none",
                              borderRadius: "4px",
                              backgroundColor:
                                replayingEvent === event.event_id ? "#93c5fd" : "#2563eb",
                              color: "white",
                              cursor: "pointer",
                            }}
                          >
                            {replayingEvent === event.event_id ? "Replaying..." : "Replay"}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Errors */}
          {events.some((e) => e.lastError) && (
            <div style={{ marginTop: "20px", backgroundColor: "white", borderRadius: "6px" }}>
              <div style={{ padding: "12px", borderBottom: "1px solid #e5e7eb" }}>
                <h2 style={{ fontSize: "16px", fontWeight: "bold" }}>Recent Errors</h2>
              </div>
              <div style={{ padding: "12px" }}>
                {events
                  .filter((e) => e.lastError)
                  .slice(0, 5)
                  .map((event) => (
                    <div
                      key={event.event_id}
                      style={{
                        marginBottom: "10px",
                        padding: "10px",
                        backgroundColor: "#fee2e2",
                        borderRadius: "6px",
                      }}
                    >
                      <div style={{ fontFamily: "monospace", fontSize: "12px", color: "#991b1b" }}>
                        {event.event_id}
                      </div>
                      <div style={{ fontSize: "12px", color: "#991b1b" }}>{event.lastError}</div>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
