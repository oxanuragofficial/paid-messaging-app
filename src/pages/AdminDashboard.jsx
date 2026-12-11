import API_BASE_URL from "../api.js";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import "./Admin.css";

const API = `${API_BASE_URL}/api/admin/dashboard`;
const PAGE_SIZE = 10;

function formatRupees(paise) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(paise || 0) / 100);
}

function formatDate(date) {
  return new Date(date).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function downloadCsv(records, columns, filename) {
  const escapeCsv = (value) => {
    let text = String(value ?? "");

    // Prevent spreadsheet formula injection.
    if (/^[=+\-@\t\r]/.test(text)) {
      text = "'" + text;
    }

    return `"${text.replace(/"/g, '""')}"`;
  };

  const header = columns.map((column) => escapeCsv(column.label));

  const rows = records.map((record) =>
    columns.map((column) => escapeCsv(column.value(record)))
  );

  const csvContent = [header, ...rows]
    .map((row) => row.join(","))
    .join("\r\n");

  const blob = new Blob(["\uFEFF" + csvContent], {
    type: "text/csv;charset=utf-8;",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(url);
}


function Pagination({ data, onPageChange }) {
  const totalPages = Math.max(1, data?.totalPages || 1);
  const currentPage = data?.page || 1;

  return (
    <div className="admin-pagination">
      <span>
        Page {currentPage} of {totalPages}
        {" · "}
        {data?.total || 0} total records
      </span>

      <div className="admin-pagination-buttons">
        <button
          type="button"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
        >
          Previous
        </button>

        <button
          type="button"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}

function AdminDashboard() {
  const navigate = useNavigate();

  const [stats, setStats] = useState(null);
  const [payments, setPayments] = useState([]);
  const [messages, setMessages] = useState([]);

  const [paymentsPagination, setPaymentsPagination] = useState(null);
  const [messagesPagination, setMessagesPagination] = useState(null);

  const [paymentsPage, setPaymentsPage] = useState(1);
  const [messagesPage, setMessagesPage] = useState(1);

  const [paymentsSearch, setPaymentsSearch] = useState("");
  const [messagesSearch, setMessagesSearch] = useState("");

  const [paymentsFrom, setPaymentsFrom] = useState("");
  const [paymentsTo, setPaymentsTo] = useState("");
  const [messagesFrom, setMessagesFrom] = useState("");
  const [messagesTo, setMessagesTo] = useState("");

  const [debouncedPaymentsSearch, setDebouncedPaymentsSearch] = useState("");
  const [debouncedMessagesSearch, setDebouncedMessagesSearch] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Debounce payment search.
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedPaymentsSearch(paymentsSearch.trim());
    }, 400);

    return () => clearTimeout(timer);
  }, [paymentsSearch]);

  // Debounce message search.
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedMessagesSearch(messagesSearch.trim());
    }, 400);

    return () => clearTimeout(timer);
  }, [messagesSearch]);

  useEffect(() => {
    let active = true;

    const loadDashboard = async () => {
      try {
        setLoading(true);
        setError("");

        const paymentsParams = new URLSearchParams({
          page: String(paymentsPage),
          limit: String(PAGE_SIZE),
        });

        const messagesParams = new URLSearchParams({
          page: String(messagesPage),
          limit: String(PAGE_SIZE),
        });

        if (debouncedPaymentsSearch) {
          paymentsParams.set("search", debouncedPaymentsSearch);
        }

        if (paymentsFrom) {
          paymentsParams.set("from", paymentsFrom);
        }

        if (paymentsTo) {
          paymentsParams.set("to", paymentsTo);
        }

        if (debouncedMessagesSearch) {
          messagesParams.set("search", debouncedMessagesSearch);
        }

        if (messagesFrom) {
          messagesParams.set("from", messagesFrom);
        }

        if (messagesTo) {
          messagesParams.set("to", messagesTo);
        }

        const [statsResponse, paymentsResponse, messagesResponse] =
          await Promise.all([
            fetch(`${API}/stats`, {
              credentials: "include",
            }),
            fetch(`${API}/payments?${paymentsParams.toString()}`, {
              credentials: "include",
            }),
            fetch(`${API}/messages?${messagesParams.toString()}`, {
              credentials: "include",
            }),
          ]);

        if (
          statsResponse.status === 401 ||
          paymentsResponse.status === 401 ||
          messagesResponse.status === 401
        ) {
          navigate("/admin/login", { replace: true });
          return;
        }

const [statsData, paymentsData, messagesData] = await Promise.all([
  statsResponse.json().catch(() => null),
  paymentsResponse.json().catch(() => null),
  messagesResponse.json().catch(() => null),
]);

       if (!statsResponse.ok || !statsData?.success) {
  throw new Error(statsData?.message || "Unable to load statistics.");
}

if (!paymentsResponse.ok || !paymentsData?.success) {
  throw new Error(paymentsData?.message || "Unable to load payments.");
}

if (!messagesResponse.ok || !messagesData?.success) {
  throw new Error(messagesData?.message || "Unable to load messages.");
}

        if (active) {
          setStats(statsData.stats);

          setPayments(paymentsData.payments);
          setPaymentsPagination(paymentsData.pagination);

          setMessages(messagesData.messages);
          setMessagesPagination(messagesData.pagination);
        }
      } catch (err) {
  if (active) {
    setError(
      err instanceof TypeError
        ? "Unable to connect to the server. Please try again later."
        : err.message || "Unable to load the dashboard. Please try again."
    );
  }
} finally {
  if (active) {
    setLoading(false);
  }
}
    };

    loadDashboard();

    return () => {
      active = false;
    };
  }, [
    navigate,
    paymentsPage,
    messagesPage,
    debouncedPaymentsSearch,
    debouncedMessagesSearch,
    paymentsFrom,
    paymentsTo,
    messagesFrom,
    messagesTo,
  ]);

  const clearPaymentFilters = () => {
    setPaymentsSearch("");
    setPaymentsFrom("");
    setPaymentsTo("");
    setPaymentsPage(1);
  };

  const clearMessageFilters = () => {
    setMessagesSearch("");
    setMessagesFrom("");
    setMessagesTo("");
    setMessagesPage(1);
  };

  const handleExport = async (type) => {
    try {
      setError("");

      const isPayments = type === "payments";
      const search = isPayments ? paymentsSearch.trim() : messagesSearch.trim();
      const from = isPayments ? paymentsFrom : messagesFrom;
      const to = isPayments ? paymentsTo : messagesTo;

      const params = new URLSearchParams({
        page: "1",
        limit: "50",
      });

      if (search) params.set("search", search);
      if (from) params.set("from", from);
      if (to) params.set("to", to);

      const endpoint = isPayments ? "payments" : "messages";

      const firstResponse = await fetch(
        `${API}/${endpoint}?${params.toString()}`,
        { credentials: "include" }
      );

      if (firstResponse.status === 401) {
        navigate("/admin/login", { replace: true });
        return;
      }

      const firstData = await firstResponse.json().catch(() => null);

if (!firstResponse.ok || !firstData?.success) {
  throw new Error(firstData?.message || "Export failed.");
}

      let records = [...firstData[endpoint]];

      const totalPages = firstData.pagination.totalPages;

      if (totalPages > 1) {
  for (let page = 2; page <= totalPages; page++) {
    const pageParams = new URLSearchParams(params);
    pageParams.set("page", String(page));

    const response = await fetch(
      `${API}/${endpoint}?${pageParams.toString()}`,
      { credentials: "include" }
    );

    if (response.status === 401) {
      navigate("/admin/login", { replace: true });
      return;
    }

    const data = await response.json().catch(() => null);

    if (!response.ok || !data?.success) {
      throw new Error(
        data?.message || `Unable to export page ${page}.`
      );
    }

    records.push(...data[endpoint]);
  }
}

      if (isPayments) {
        downloadCsv(
          records,
          [
            { label: "Payment ID", value: (r) => r.payment_id },
            { label: "Order ID", value: (r) => r.order_id },
            { label: "Amount (INR)", value: (r) => (r.amount_paise / 100).toFixed(2) },
            { label: "Currency", value: (r) => r.currency },
            { label: "Status", value: (r) => r.status },
            { label: "Payment Method", value: (r) => r.payment_method },
            { label: "Date", value: (r) => formatDate(r.created_at) },
          ],
          "payments-export.csv"
        );
      } else {
        downloadCsv(
          records,
          [
            { label: "Message ID", value: (r) => r.id },
            { label: "Payment ID", value: (r) => r.payment_id },
            { label: "Sender", value: (r) => r.sender_name },
            { label: "Message", value: (r) => r.message_text },
            { label: "Amount (INR)", value: (r) => (r.amount_paise / 100).toFixed(2) },
            { label: "Currency", value: (r) => r.currency },
            { label: "Payment Method", value: (r) => r.payment_method },
            { label: "Date", value: (r) => formatDate(r.created_at) },
          ],
          "messages-export.csv"
        );
      }
   } catch (err) {
  setError(
    err instanceof TypeError
      ? "Unable to connect to the server. Please try again later."
      : err.message || "Unable to export records."
  );
}
  };

  const handleLogout = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/api/admin/logout`, {
        method: "POST",
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error("Logout failed. Please try again.");
      }

      navigate("/admin/login", { replace: true });
} catch (err) {
  setError(
    err instanceof TypeError
      ? "Unable to connect to the server. Please try again later."
      : err.message || "Logout failed. Please try again."
  );
}
  };

  if (loading) {
    return (
      <main className="admin-dashboard-page">
        <p className="admin-loading">Loading dashboard...</p>
      </main>
    );
  }

  return (
    <main className="admin-dashboard-page">
      <header className="admin-dashboard-header">
        <div>
          <span className="admin-eyebrow">ADMINISTRATION</span>
          <h1>Dashboard</h1>
          <p>Manage your payments and incoming messages.</p>
        </div>

        <button className="admin-logout-button" onClick={handleLogout}>
          Log out
        </button>
      </header>

      {error && (
        <p className="admin-error admin-dashboard-error" role="alert">
          {error}
        </p>
      )}

      {stats && (
        <section className="admin-stats-grid">
          <article className="admin-stat-card">
            <span>Total collected</span>
            <strong>{formatRupees(stats.totalCollectedPaise)}</strong>
            <small>All captured payments</small>
          </article>

          <article className="admin-stat-card">
            <span>Total payments</span>
            <strong>{stats.totalPayments}</strong>
            <small>Successful transactions</small>
          </article>

          <article className="admin-stat-card">
            <span>Total messages</span>
            <strong>{stats.totalMessages}</strong>
            <small>Received messages</small>
          </article>

          <article className="admin-stat-card">
            <span>Today's collection</span>
            <strong>{formatRupees(stats.collectedTodayPaise)}</strong>
            <small>
              {stats.paymentsToday}{" "}
              {stats.paymentsToday === 1 ? "payment" : "payments"} today
            </small>
          </article>
        </section>
      )}

      {/* Payments */}
      <section className="admin-data-section">

<div className="admin-section-heading">
  <h2>Recent payments</h2>
  <div className="admin-heading-actions">
    <span>{paymentsPagination?.total || 0} records</span>
    <button
      type="button"
      className="admin-export-button"
      onClick={() => handleExport("payments")}
    >
      Export CSV
    </button>
  </div>
</div>


        <div className="admin-filters">
          <input
            type="search"
            placeholder="Search payment ID, order ID or status..."
            value={paymentsSearch}
            onChange={(e) => {
              setPaymentsSearch(e.target.value);
              setPaymentsPage(1);
            }}
          />

          <input
            type="date"
            aria-label="Payments start date"
            value={paymentsFrom}
            onChange={(e) => {
              setPaymentsFrom(e.target.value);
              setPaymentsPage(1);
            }}
          />

          <input
            type="date"
            aria-label="Payments end date"
            value={paymentsTo}
            onChange={(e) => {
              setPaymentsTo(e.target.value);
              setPaymentsPage(1);
            }}
          />

          <button type="button" onClick={clearPaymentFilters}>
            Clear filters
          </button>
        </div>

        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Payment ID</th>
                <th>Amount</th>
                <th>Method</th>
                <th>Status</th>
                <th>Date</th>
              </tr>
            </thead>

            <tbody>
              {payments.length > 0 ? (
                payments.map((payment) => (
                  <tr key={payment.payment_id}>
                    <td>{payment.payment_id}</td>
                    <td>{formatRupees(payment.amount_paise)}</td>
                    <td>{payment.payment_method || "N/A"}</td>
                    <td>
                      <span className="admin-status">{payment.status}</span>
                    </td>
                    <td>{formatDate(payment.created_at)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="5">No payments found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          data={paymentsPagination}
          onPageChange={setPaymentsPage}
        />
      </section>

      {/* Messages */}
      <section className="admin-data-section">

<div className="admin-section-heading">
  <h2>Recent messages</h2>
  <div className="admin-heading-actions">
    <span>{messagesPagination?.total || 0} records</span>
    <button
      type="button"
      className="admin-export-button"
      onClick={() => handleExport("messages")}
    >
      Export CSV
    </button>
  </div>
</div>


        <div className="admin-filters">
          <input
            type="search"
            placeholder="Search sender, message or payment ID..."
            value={messagesSearch}
            onChange={(e) => {
              setMessagesSearch(e.target.value);
              setMessagesPage(1);
            }}
          />

          <input
            type="date"
            aria-label="Messages start date"
            value={messagesFrom}
            onChange={(e) => {
              setMessagesFrom(e.target.value);
              setMessagesPage(1);
            }}
          />

          <input
            type="date"
            aria-label="Messages end date"
            value={messagesTo}
            onChange={(e) => {
              setMessagesTo(e.target.value);
              setMessagesPage(1);
            }}
          />

          <button type="button" onClick={clearMessageFilters}>
            Clear filters
          </button>
        </div>

        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Sender</th>
                <th>Message</th>
                <th>Amount</th>
                <th>Payment ID</th>
                <th>Date</th>
              </tr>
            </thead>

            <tbody>
              {messages.length > 0 ? (
                messages.map((message) => (
                  <tr key={message.id}>
                    <td>{message.sender_name}</td>
                    <td>{message.message_text || "No message"}</td>
                    <td>{formatRupees(message.amount_paise)}</td>
                    <td>{message.payment_id}</td>
                    <td>{formatDate(message.created_at)}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="5">No messages found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          data={messagesPagination}
          onPageChange={setMessagesPage}
        />
      </section>
    </main>
  );
}

export default AdminDashboard;
