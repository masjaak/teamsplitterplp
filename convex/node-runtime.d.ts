declare const process: {
  env: Record<string, string | undefined>;
};

declare module "web-push" {
  type PushSubscription = {
    endpoint: string;
    keys: {
      p256dh: string;
      auth: string;
    };
  };

  type PushOptions = {
    TTL?: number;
  };

  const webpush: {
    setVapidDetails(
      subject: string,
      publicKey: string,
      privateKey: string,
    ): void;
    sendNotification(
      subscription: PushSubscription,
      payload?: string,
      options?: PushOptions,
    ): Promise<unknown>;
  };

  export default webpush;
}
