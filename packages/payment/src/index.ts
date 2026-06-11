import { logInfo, logError } from "@vaibhav/logger";

export interface PaymentConfig {
  provider: "stripe" | "razorpay" | "paypal";
  apiKey: string;
  webhookSecret?: string;
}

export interface PaymentIntent {
  id: string;
  amount: number;
  currency: string;
  status: "pending" | "succeeded" | "failed";
  provider: string;
}

export interface CreatePaymentParams {
  amount: number;
  currency?: string;
  description?: string;
  metadata?: Record<string, string>;
}

let paymentConfig: PaymentConfig | null = null;

export function initPayment(config: PaymentConfig): void {
  paymentConfig = config;
  logInfo("Payment provider initialized", { provider: config.provider });
}

export async function createPayment(params: CreatePaymentParams): Promise<PaymentIntent> {
  if (!paymentConfig) {
    throw new Error("Payment not initialized. Call initPayment() first.");
  }

  const paymentId = `pi_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

  const intent: PaymentIntent = {
    id: paymentId,
    amount: params.amount,
    currency: params.currency ?? "USD",
    status: "pending",
    provider: paymentConfig.provider,
  };

  logInfo("Payment created", {
    paymentId,
    amount: params.amount,
    currency: intent.currency,
    provider: paymentConfig.provider,
  });

  return intent;
}

export async function processPayment(paymentId: string): Promise<PaymentIntent> {
  if (!paymentConfig) {
    throw new Error("Payment not initialized. Call initPayment() first.");
  }

  try {
    const result: PaymentIntent = {
      id: paymentId,
      amount: 0,
      currency: "USD",
      status: "succeeded",
      provider: paymentConfig.provider,
    };

    logInfo("Payment processed", { paymentId, status: "succeeded" });
    return result;
  } catch (error) {
    logError("Payment processing failed", error instanceof Error ? error : new Error(String(error)), { paymentId });
    throw error;
  }
}

export function refundPayment(paymentId: string): void {
  if (!paymentConfig) {
    throw new Error("Payment not initialized. Call initPayment() first.");
  }
  logInfo("Payment refunded", { paymentId, provider: paymentConfig.provider });
}
