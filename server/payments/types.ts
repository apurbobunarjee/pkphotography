export type GatewayKey = 'sslcommerz' | 'bkash' | 'nagad' | 'stripe' | 'paypal';

export interface GatewayEnvStatus {
  gatewayKey: GatewayKey;
  region: 'Bangladesh' | 'International';
  hasEnvCredentials: boolean;
  requiredEnvVars: string[];
}

export interface PaymentSessionInitInput {
  orderCode: string;
  accessToken: string;
  amountBdt: number;
  currency: 'BDT' | 'USD';
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  appUrl: string;
  isSandboxSetting: boolean;
}

export interface PaymentSessionResult {
  mode: 'live' | 'sandbox_preview';
  gatewayKey: GatewayKey;
  redirectUrl: string;
  gatewayTxId: string;
  message: string;
}

export interface PaymentGatewayAdapter {
  key: GatewayKey;
  region: 'Bangladesh' | 'International';
  requiredEnvVars: string[];
  hasEnvCredentials(): boolean;
  createSession(input: PaymentSessionInitInput): Promise<PaymentSessionResult>;
}
