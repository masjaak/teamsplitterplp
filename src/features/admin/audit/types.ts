export type AdminSessionLabelControlProps = {
  value: string;
};

export type AdminAuditLogPanelProps = {
  roomId: string;
  // Reactivity proxy: admin actions usually mutate the players array, so this
  // lets the panel re-fetch recent audit rows without a heavy live subscription.
  reloadSignal: unknown;
};
