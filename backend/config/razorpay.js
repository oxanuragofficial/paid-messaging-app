
import Razorpay from "razorpay";
import dotenv from "dotenv";

dotenv.config();

const keyId = process.env.RAZORPAY_KEY_ID;
const keySecret = process.env.RAZORPAY_KEY_SECRET;
if (
  typeof keyId !== "string" ||
  typeof keySecret !== "string" ||
  !keyId.trim() ||
  !keySecret.trim()
) {
  throw new Error("Razorpay credentials are missing or invalid.");
}

if (!/^rzp_(test|live)_[a-zA-Z0-9]+$/.test(keyId)) {
  throw new Error("Invalid Razorpay Key ID format.");
}

if (keySecret.length < 16) {
  throw new Error("Razorpay Key Secret format is invalid.");
}

const razorpay = new Razorpay({
  key_id: keyId,
  key_secret: keySecret,
});

export default razorpay;
