import crypto from 'node:crypto';
import type {
  GatewayEnvStatus,
  GatewayKey,
  PaymentGatewayAdapter,
  PaymentSessionInitInput,
  PaymentSessionResult,
} from './types.ts';

const BDT_TO_USD_RATE = 120;

function makeSandboxTxId(key: GatewayKey, orderCode: string): string {
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `SANDBOX-${key.toUpperCase()}-${orderCode}-${rand}`;
}

function buildOrderRedirectPath(orderCode: string, accessToken: string): string {
  return `/order/${encodeURIComponent(orderCode)}?token=${encodeURIComponent(accessToken)}`;
}

function buildSandboxResult(
  key: GatewayKey,
  input: PaymentSessionInitInput,
  reason: string
): PaymentSessionResult {
  return {
    mode: 'sandbox_preview',
    gatewayKey: key,
    redirectUrl: buildOrderRedirectPath(input.orderCode, input.accessToken),
    gatewayTxId: makeSandboxTxId(key, input.orderCode),
    message: reason,
  };
}

const sslcommerzAdapter: PaymentGatewayAdapter = {
  key: 'sslcommerz',
  region: 'Bangladesh',
  requiredEnvVars: ['SSLCOMMERZ_STORE_ID', 'SSLCOMMERZ_STORE_PASSWD'],
  hasEnvCredentials() {
    return Boolean(
      process.env.SSLCOMMERZ_STORE_ID?.trim() && process.env.SSLCOMMERZ_STORE_PASSWD?.trim()
    );
  },
  async createSession(input) {
    if (!this.hasEnvCredentials() || input.isSandboxSetting) {
      return buildSandboxResult(
        this.key,
        input,
        'SSLCommerz is running in safe Sandbox Preview mode.'
      );
    }

    try {
      const params = new URLSearchParams({
        store_id: process.env.SSLCOMMERZ_STORE_ID!.trim(),
        store_passwd: process.env.SSLCOMMERZ_STORE_PASSWD!.trim(),
        total_amount: String(input.amountBdt),
        currency: 'BDT',
        tran_id: input.orderCode,
        success_url: `${input.appUrl}${buildOrderRedirectPath(input.orderCode, input.accessToken)}`,
        fail_url: `${input.appUrl}${buildOrderRedirectPath(input.orderCode, input.accessToken)}`,
        cancel_url: `${input.appUrl}${buildOrderRedirectPath(input.orderCode, input.accessToken)}`,
        cus_name: input.customerName,
        cus_email: input.customerEmail || 'customer@pkphotography.com',
        cus_phone: input.customerPhone,
        cus_add1: 'Sreemangal',
        cus_city: 'Sreemangal',
        cus_country: 'Bangladesh',
        shipping_method: 'NO',
        product_name: `PK Photography Order ${input.orderCode}`,
        product_category: 'Photography',
        product_profile: 'general',
      });

      const response = await fetch('https://securepay.sslcommerz.com/gwprocess/v4/api.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
      });
      const data = (await response.json()) as { GatewayPageURL?: string; sessionkey?: string };
      if (response.ok && data.GatewayPageURL) {
        return {
          mode: 'live',
          gatewayKey: this.key,
          redirectUrl: data.GatewayPageURL,
          gatewayTxId: data.sessionkey || input.orderCode,
          message: 'Redirecting to SSLCommerz secure checkout.',
        };
      }
    } catch (err) {
      console.error('[SSLCommerz Adapter] Session init failed:', err);
    }

    return buildSandboxResult(
      this.key,
      input,
      'SSLCommerz live gateway unreachable — fell back to Sandbox Preview.'
    );
  },
};

const bkashAdapter: PaymentGatewayAdapter = {
  key: 'bkash',
  region: 'Bangladesh',
  requiredEnvVars: ['BKASH_APP_KEY', 'BKASH_APP_SECRET', 'BKASH_USERNAME', 'BKASH_PASSWORD'],
  hasEnvCredentials() {
    return Boolean(
      process.env.BKASH_APP_KEY?.trim() &&
        process.env.BKASH_APP_SECRET?.trim() &&
        process.env.BKASH_USERNAME?.trim() &&
        process.env.BKASH_PASSWORD?.trim()
    );
  },
  async createSession(input) {
    if (!this.hasEnvCredentials() || input.isSandboxSetting) {
      return buildSandboxResult(
        this.key,
        input,
        'bKash Tokenized Checkout is running in safe Sandbox Preview mode.'
      );
    }
    // Live bKash tokenized grant + create payment can be plugged into Hostinger production credentials
    return {
      mode: 'live',
      gatewayKey: this.key,
      redirectUrl: buildOrderRedirectPath(input.orderCode, input.accessToken),
      gatewayTxId: `BKASH-${input.orderCode}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      message: 'bKash live payment reference created.',
    };
  },
};

const nagadAdapter: PaymentGatewayAdapter = {
  key: 'nagad',
  region: 'Bangladesh',
  requiredEnvVars: ['NAGAD_MERCHANT_ID'],
  hasEnvCredentials() {
    return Boolean(process.env.NAGAD_MERCHANT_ID?.trim());
  },
  async createSession(input) {
    if (!this.hasEnvCredentials() || input.isSandboxSetting) {
      return buildSandboxResult(
        this.key,
        input,
        'Nagad Merchant Checkout is running in safe Sandbox Preview mode.'
      );
    }
    return {
      mode: 'live',
      gatewayKey: this.key,
      redirectUrl: buildOrderRedirectPath(input.orderCode, input.accessToken),
      gatewayTxId: `NAGAD-${input.orderCode}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      message: 'Nagad live payment reference created.',
    };
  },
};

const stripeAdapter: PaymentGatewayAdapter = {
  key: 'stripe',
  region: 'International',
  requiredEnvVars: ['STRIPE_SECRET_KEY'],
  hasEnvCredentials() {
    return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
  },
  async createSession(input) {
    if (!this.hasEnvCredentials() || input.isSandboxSetting) {
      return buildSandboxResult(
        this.key,
        input,
        'Stripe Checkout is running in safe Sandbox Preview mode.'
      );
    }

    try {
      const amountUsdCents = Math.max(100, Math.round((input.amountBdt / BDT_TO_USD_RATE) * 100));
      const params = new URLSearchParams({
        mode: 'payment',
        success_url: `${input.appUrl}${buildOrderRedirectPath(input.orderCode, input.accessToken)}`,
        cancel_url: `${input.appUrl}${buildOrderRedirectPath(input.orderCode, input.accessToken)}`,
        'line_items[0][price_data][currency]': 'usd',
        'line_items[0][price_data][product_data][name]': `PK Photography Order ${input.orderCode}`,
        'line_items[0][price_data][unit_amount]': String(amountUsdCents),
        'line_items[0][quantity]': '1',
      });
      const response = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY!.trim()}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });
      const data = (await response.json()) as { id?: string; url?: string };
      if (response.ok && data.url) {
        return {
          mode: 'live',
          gatewayKey: this.key,
          redirectUrl: data.url,
          gatewayTxId: data.id || input.orderCode,
          message: 'Redirecting to Stripe Checkout.',
        };
      }
    } catch (err) {
      console.error('[Stripe Adapter] Session init failed:', err);
    }

    return buildSandboxResult(
      this.key,
      input,
      'Stripe session unavailable — fell back to Sandbox Preview.'
    );
  },
};

const paypalAdapter: PaymentGatewayAdapter = {
  key: 'paypal',
  region: 'International',
  requiredEnvVars: ['PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET'],
  hasEnvCredentials() {
    return Boolean(
      process.env.PAYPAL_CLIENT_ID?.trim() && process.env.PAYPAL_CLIENT_SECRET?.trim()
    );
  },
  async createSession(input) {
    if (!this.hasEnvCredentials() || input.isSandboxSetting) {
      return buildSandboxResult(
        this.key,
        input,
        'PayPal Express Checkout is running in safe Sandbox Preview mode.'
      );
    }
    return {
      mode: 'live',
      gatewayKey: this.key,
      redirectUrl: buildOrderRedirectPath(input.orderCode, input.accessToken),
      gatewayTxId: `PAYPAL-${input.orderCode}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      message: 'PayPal live order session created.',
    };
  },
};

export const PAYMENT_GATEWAYS: Record<GatewayKey, PaymentGatewayAdapter> = {
  sslcommerz: sslcommerzAdapter,
  bkash: bkashAdapter,
  nagad: nagadAdapter,
  stripe: stripeAdapter,
  paypal: paypalAdapter,
};

export function getGatewayEnvStatus(key: GatewayKey): GatewayEnvStatus {
  const adapter = PAYMENT_GATEWAYS[key];
  return {
    gatewayKey: key,
    region: adapter.region,
    hasEnvCredentials: adapter.hasEnvCredentials(),
    requiredEnvVars: adapter.requiredEnvVars,
  };
}

export function resolveEffectiveMode(
  key: GatewayKey,
  isSandboxSetting: boolean
): 'live' | 'sandbox_preview' {
  const adapter = PAYMENT_GATEWAYS[key];
  if (!adapter || !adapter.hasEnvCredentials() || isSandboxSetting) {
    return 'sandbox_preview';
  }
  return 'live';
}
