
export function validatePaymentAmount(amount) {
  if (
    typeof amount !== "number" &&
    typeof amount !== "string"
  ) {
    return {
      valid: false,
      message: "Amount must be between Rs. 1 and Rs. 1999.",
    };
  }

  if (
    typeof amount === "string" &&
    !/^\d+$/.test(amount.trim())
  ) {
    return {
      valid: false,
      message: "Amount must be between Rs. 1 and Rs. 1999.",
    };
  }

  const numericAmount = Number(amount);

  if (
    !Number.isSafeInteger(numericAmount) ||
    numericAmount < 1 ||
    numericAmount > 1999
  ) {
    return {
      valid: false,
      message: "Amount must be between Rs. 1 and Rs. 1999.",
    };
  }

  return {
    valid: true,
    value: numericAmount,
  };
}

export function validatePaymentDetails(name, message) {
  if (
    (name !== undefined && typeof name !== "string") ||
    (message !== undefined && typeof message !== "string")
  ) {
    return {
      valid: false,
      message: "Invalid name or message.",
    };
  }

  const senderName = name?.trim() || "Anonymous";
  const messageText = message?.trim() || "";

  if (senderName.length > 60 || messageText.length > 200) {
    return {
      valid: false,
      message: "Name or message exceeds the allowed length.",
    };
  }

  return {
    valid: true,
    senderName,
    messageText,
  };
}
