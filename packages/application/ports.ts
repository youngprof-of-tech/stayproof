export interface DatabaseReadiness {
  isReady(): Promise<boolean>;
}

export interface PrivateStorage {
  put(
    key: string,
    body: ReadableStream<Uint8Array> | ArrayBuffer,
    contentType: string,
  ): Promise<void>;
  get(
    key: string,
  ): Promise<{ body: ReadableStream<Uint8Array>; contentType: string } | null>;
  delete(key: string): Promise<void>;
}

export interface NotificationProvider {
  send(message: {
    recipient: string;
    subject: string;
    text: string;
  }): Promise<void>;
}

export interface HardwareProvider {
  readHealth(deviceId: string): Promise<{
    state: "online" | "offline" | "unknown";
    observedAt: string | null;
  }>;
}
