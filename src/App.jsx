
import { useEffect, useRef, useState } from "react";
import "./App.css";
import API_BASE_URL from "./api.js";
import backgroundVideo from "./assets/carrry.webm";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";

import AdminLogin from "./pages/AdminLogin.jsx";
import AdminDashboard from "./pages/AdminDashboard.jsx";
import ProtectedRoute from "./components/ProtectedRoute.jsx";
function PaymentPage() {
  const videoRef = useRef(null);
const checkBackend = async () => {
  try {
    const response = await fetch(`${API_BASE_URL}/api/health`);

    const data = await response.json();

    console.log("Backend response:", data);
  } catch (error) {
    console.error("Backend connection failed:", error);
  }
};
  // Form values
  const [amount, setAmount] = useState("");
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");

  // Validation state
  const [touched, setTouched] = useState({});
  const [submitted, setSubmitted] = useState(false);
const [isSubmitting, setIsSubmitting] = useState(false);
  // Background video autoplay
useEffect(() => {
  const video = videoRef.current;

  if (video) {
    video.muted = true;

    video.play().catch((error) => {
      console.error("Video autoplay failed:", error);
    });
  }

  checkBackend();
}, []);

  // Amount validation

// Amount is compulsory
const validateAmount = () => {
  if (!amount.trim()) {
    return "Please enter an amount.";
  }

  if (!/^\d+$/.test(amount)) {
    return "Enter a whole number without decimals.";
  }

  const value = Number(amount);

  if (value < 1) {
    return "Minimum contribution is ₹1.";
  }

  if (value > 1999) {
    return "Maximum contribution is ₹1,999.";
  }

  return "";
};

// Name is optional
const validateName = () => {
  if (!name.trim()) {
    return "";
  }

  if (name.trim().length < 2) {
    return "Name must contain at least 2 characters.";
  }

  return "";
};

// Message is optional
const validateMessage = () => {
  if (!message.trim()) {
    return "";
  }

  if (message.trim().length < 2) {
    return "Message must contain at least 2 characters.";
  }

  if (message.length > 200) {
    return "Message cannot exceed 200 characters.";
  }

  return "";
};


  // Collect validation errors
  const errors = {
    amount: validateAmount(),
    name: validateName(),
    message: validateMessage(),
  };

  // Check whether all fields are valid
  const isFormValid = Object.values(errors).every(
    (error) => error === ""
  );

  // Mark a field as touched
  const handleBlur = (field) => {
    setTouched((previous) => ({
      ...previous,
      [field]: true,
    }));
  };

  // Display validation errors
  const showError = (field) => {
    return touched[field] || submitted;
  };

  // Form submission


const handleSubmit = async (event) => {
  event.preventDefault();

  setSubmitted(true);

if (!isFormValid) {
  return;
}

  try {
    setIsSubmitting(true);

    // 1. Ask our backend to create a Razorpay order
    const orderResponse = await fetch(
      `${API_BASE_URL}/api/payments/create-order`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount: Number(amount),
          name: name.trim(),
          message: message.trim(),
        }),
      }
    );

    const orderData = await orderResponse.json();

    if (!orderResponse.ok || !orderData.success) {
      throw new Error(orderData.message || "Unable to create order.");
    }

    // 2. Configure Razorpay Checkout
    const options = {
      key: orderData.keyId,
      amount: orderData.order.amount,
      currency: orderData.order.currency,
      name: "Paid Message",
      description: "Send a paid message",
      order_id: orderData.order.id,

      prefill: {
        name: name.trim() || "Anonymous",
      },

      theme: {
        color: "#E6C99E",
      },

      // 3. Verify payment on our backend
      handler: async function (response) {
        try {
          const verifyResponse = await fetch(
           `${API_BASE_URL}/api/payments/verify-payment`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
              },
              body: JSON.stringify(response),
            }
          );

          const verifyData = await verifyResponse.json();

          if (!verifyResponse.ok || !verifyData.success) {
            throw new Error(
              verifyData.message || "Payment verification failed."
            );
          }

          alert("Payment successful and verified!");

          console.log("Verified payment:", verifyData.payment);

        } catch (error) {
  console.error("Verification error:", error);

  alert(
    `Payment was submitted, but verification failed.\n\nPayment ID: ${
      response.razorpay_payment_id || "Unavailable"
    }\n\nPlease contact support and provide this Payment ID. Do not pay again until the payment status is checked.`
  );
} finally {
          setIsSubmitting(false);
        }
      },

      modal: {
        ondismiss: function () {
          setIsSubmitting(false);
        },
      },
    };

    // 4. Open Razorpay Checkout
    // 4. Open Razorpay Checkout
if (typeof window.Razorpay !== "function") {
  throw new Error(
    "Payment service is unavailable. Please refresh the page and try again."
  );
}

const razorpayInstance = new window.Razorpay(options);

    razorpayInstance.on("payment.failed", function (response) {
      console.error("Payment failed:", response.error);
      alert("Payment failed. Please try again.");
      setIsSubmitting(false);
    });

    razorpayInstance.open();

} catch (error) {
  console.error("Checkout error:", error);

  alert(
    error instanceof TypeError
      ? "Unable to connect to the payment server. Please try again later."
      : error.message || "Something went wrong. Please try again."
  );

  setIsSubmitting(false);
}
};



  return (
    <main className="page-container">

      {/* Background video */}
      <video
        ref={videoRef}
        className="background-video"
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
      >
        <source src={backgroundVideo} type="video/webm" />
      </video>

      <div className="background-overlay"></div>

      {/* Payment card */}
      <section className="payment-card">

        <div className="card-header">
          <div className="card-label">SUPPORT & CONNECT</div>

          <h1>
            Send a <span>Paid Message</span>
          </h1>

          <p>
            Your support means a lot. Leave a message
            and make your contribution.
          </p>
        </div>

        <form
          className="payment-form"
          onSubmit={handleSubmit}
          noValidate
        >

          {/* Amount field */}
          <div className="form-group">

            <label htmlFor="amount">
              Your contribution
            </label>

            <div
              className={`amount-input-wrapper ${
                showError("amount") && errors.amount
                  ? "input-error"
                  : ""
              }`}
            >
              <span className="currency-symbol">₹</span>

              <input
                id="amount"
                type="number"
                placeholder="Enter amount"
                min="1"
                max="1999"
                step="1"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                onBlur={() => handleBlur("amount")}
                aria-invalid={Boolean(
                  showError("amount") && errors.amount
                )}
                required
              />
            </div>

            <small>Minimum ₹1 · Maximum ₹1,999</small>

            {showError("amount") && errors.amount && (
              <span className="error-message">
                {errors.amount}
              </span>
            )}

          </div>

          {/* Name field */}
          <div className="form-group">

            <label htmlFor="name">
              Your name
            </label>

            <input
  id="name"
  type="text"
  placeholder="Enter your name"
  maxLength="60"
  value={name}
  onChange={(e) => setName(e.target.value)}
  onBlur={() => handleBlur("name")}
  aria-invalid={Boolean(showError("name") && errors.name)}
/>

            {showError("name") && errors.name && (
              <span className="error-message">
                {errors.name}
              </span>
            )}

          </div>

          {/* Message field */}
          <div className="form-group">

            <div className="message-label">
              <label htmlFor="message">
                Your message
              </label>

              <span>{message.length}/200</span>
            </div>

            <textarea
  id="message"
  placeholder="Write a message"
  maxLength="200"
  rows="4"
  value={message}
  onChange={(e) => setMessage(e.target.value)}
  onBlur={() => handleBlur("message")}
  aria-invalid={Boolean(showError("message") && errors.message)}
/>

            {showError("message") && errors.message && (
              <span className="error-message">
                {errors.message}
              </span>
            )}

          </div>

          {/* Pay button */}
          <button
  className="pay-button"
  type="submit"
  disabled={isSubmitting}
>
  <span>{isSubmitting ? "Please wait..." : "Pay Now"}</span>
  <span className="button-arrow">→</span>
</button>

          <div className="secure-note">
            <span>🔒</span>
            <span>Secure payment experience</span>
          </div>

        </form>
      </section>
    </main>
  );
}

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<PaymentPage />} />

        <Route path="/admin/login" element={<AdminLogin />} />

        <Route element={<ProtectedRoute />}>
          <Route
            path="/admin/dashboard"
            element={<AdminDashboard />}
          />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
